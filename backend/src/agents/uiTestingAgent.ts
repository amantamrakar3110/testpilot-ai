import { Browser, Page } from 'playwright';
import { z } from 'zod';
import { env } from '../config/env';
import { DbClient } from '../config/supabase';
import { IProject, ITestCase, ITestStep } from '../models';
import { uploadScreenshotBuffer } from '../services/storageService';
import { assertSafeExternalUrl } from '../utils/ssrfGuard';
import { launchIsolatedBrowser } from './browserLauncher';
import { defineTool, isGeminiConfigured, runStructuredAgent } from './geminiClient';

const selfHealSchema = z.object({
  suggestedSelector: z.string(),
  reason: z.string()
});

export interface UiExecutionResult {
  status: 'passed' | 'failed' | 'skipped' | 'error';
  durationMs: number;
  stepLogs: Array<{
    stepNumber: number;
    action: string;
    status: 'passed' | 'failed' | 'skipped';
    message: string;
    durationMs: number;
  }>;
  consoleErrors: string[];
  networkFailures: Array<{
    url: string;
    method: string;
    status?: number;
    errorText: string;
  }>;
  screenshots: Array<{
    label: string;
    filename: string;
    capturedAt: Date;
  }>;
  selfHealingProposal?: {
    stepNumber: number;
    failedSelector: string;
    suggestedSelector: string;
    reason: string;
    validated: boolean;
    status: 'pending';
  };
  errorSummary?: string;
}

async function capturePageDomCandidates(page: Page): Promise<string> {
  const candidates = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('a, button, input, textarea, select, [role="button"], h1, h2'));
    return els.slice(0, 40).map((el) => ({
      tag: el.tagName.toLowerCase(),
      id: el.id || undefined,
      name: el.getAttribute('name') || undefined,
      type: el.getAttribute('type') || undefined,
      placeholder: el.getAttribute('placeholder') || undefined,
      ariaLabel: el.getAttribute('aria-label') || undefined,
      testId: el.getAttribute('data-testid') || undefined,
      text: (el.textContent || '').trim().slice(0, 60)
    }));
  });
  return JSON.stringify(candidates);
}

async function resolveLocatorWithOptionalFallback(
  page: Page,
  step: ITestStep,
  timeoutMs: number
): Promise<{ selectorUsed: string }> {
  if (!step.targetSelector) {
    throw new Error(`Step ${step.stepNumber} (${step.action}) requires a targetSelector`);
  }

  try {
    const loc = page.locator(step.targetSelector).first();
    await loc.waitFor({ state: 'visible', timeout: Math.min(timeoutMs, 7000) });
    return { selectorUsed: step.targetSelector };
  } catch (primaryErr) {
    if (step.fallbackSelector) {
      const fbLoc = page.locator(step.fallbackSelector).first();
      await fbLoc.waitFor({ state: 'visible', timeout: Math.min(timeoutMs, 5000) });
      return { selectorUsed: step.fallbackSelector };
    }
    throw primaryErr;
  }
}

async function attemptControlledSelfHeal(
  page: Page,
  step: ITestStep,
  failureMessage: string
): Promise<UiExecutionResult['selfHealingProposal'] | undefined> {
  if (!step.targetSelector || !isGeminiConfigured()) return undefined;

  try {
    const domCandidates = await capturePageDomCandidates(page);
    const verifyLocatorTool = defineTool({
      name: 'verify_locator_on_page',
      description: 'Test a candidate Playwright selector on the currently open live page and check if it is visible.',
      parameters: z.object({
        selector: z.string().describe('Candidate CSS or Playwright selector')
      }),
      execute: async ({ selector }) => {
        try {
          const loc = page.locator(selector);
          const count = await loc.count();
          const visible = count > 0 ? await loc.first().isVisible() : false;
          return JSON.stringify({ selector, count, visible });
        } catch (err) {
          return JSON.stringify({
            selector,
            count: 0,
            visible: false,
            error: err instanceof Error ? err.message : 'Invalid locator'
          });
        }
      }
    });

    const suggestion = await runStructuredAgent({
      name: 'Self-Healing Locator Advisor',
      instructions:
        'You suggest an updated Playwright CSS or text locator when an existing selector breaks. Use `verify_locator_on_page` to deterministically test candidate locators on the live page before returning your suggestion. Only propose selectors verified on the live DOM.',
      input: JSON.stringify({
        failedAction: step.action,
        failedSelector: step.targetSelector,
        stepDescription: step.description,
        error: failureMessage,
        domCandidates
      }),
      outputSchema: selfHealSchema,
      tools: [verifyLocatorTool],
      maxTurns: 6
    });

    if (!suggestion.suggestedSelector || suggestion.suggestedSelector === step.targetSelector) {
      return undefined;
    }

    let validated = false;
    try {
      const testLoc = page.locator(suggestion.suggestedSelector).first();
      await testLoc.waitFor({ state: 'visible', timeout: 4000 });
      validated = true;
    } catch {
      validated = false;
    }

    return {
      stepNumber: step.stepNumber,
      failedSelector: step.targetSelector,
      suggestedSelector: suggestion.suggestedSelector,
      reason: suggestion.reason,
      validated,
      status: 'pending'
    };
  } catch {
    return undefined;
  }
}

async function saveScreenshotToStorage(params: {
  db?: DbClient;
  userId: string;
  page: Page;
  filename: string;
  fullPage: boolean;
  label: string;
  screenshots: UiExecutionResult['screenshots'];
}): Promise<void> {
  if (!params.db) return;
  try {
    const buffer = await params.page.screenshot({ fullPage: params.fullPage });
    const storedName = await uploadScreenshotBuffer({
      db: params.db,
      userId: params.userId,
      filename: params.filename,
      buffer
    });
    params.screenshots.push({
      label: params.label,
      filename: storedName,
      capturedAt: new Date()
    });
  } catch {
    // Non-fatal if page closed or storage unavailable
  }
}

export async function runUiTestingAgent(params: {
  db?: DbClient;
  testCase: ITestCase;
  project: IProject;
  runCode: string;
  abortSignal?: AbortSignal;
  sharedBrowser?: Browser;
}): Promise<UiExecutionResult> {
  const { db, testCase, project, runCode, abortSignal, sharedBrowser } = params;
  const start = Date.now();
  await assertSafeExternalUrl(project.websiteUrl);

  const stepLogs: UiExecutionResult['stepLogs'] = [];
  const consoleErrors: string[] = [];
  const networkFailures: UiExecutionResult['networkFailures'] = [];
  const screenshots: UiExecutionResult['screenshots'] = [];
  let selfHealingProposal: UiExecutionResult['selfHealingProposal'];

  if (!testCase.steps || testCase.steps.length === 0) {
    return {
      status: 'skipped',
      durationMs: Date.now() - start,
      stepLogs: [{ stepNumber: 1, action: 'skip', status: 'skipped', message: 'Test case has no steps', durationMs: 0 }],
      consoleErrors,
      networkFailures,
      screenshots,
      errorSummary: 'Skipped: no executable steps defined.'
    };
  }

  const ownsBrowser = !sharedBrowser;
  const browser = sharedBrowser || (await launchIsolatedBrowser());

  try {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 768 },
      userAgent: 'TestPilotAI-Runner/1.0'
    });

    await context.route('**/*', async (route) => {
      const reqUrl = route.request().url();
      if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')) {
        await route.continue();
        return;
      }
      try {
        await assertSafeExternalUrl(reqUrl);
        await route.continue();
      } catch {
        await route.abort('blockedbyclient');
      }
    });

    const page = await context.newPage();
    page.setDefaultTimeout(env.PLAYWRIGHT_TIMEOUT_MS);

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text().slice(0, 300));
      }
    });

    page.on('response', (res) => {
      if (res.status() >= 400) {
        networkFailures.push({
          url: res.url().slice(0, 300),
          method: res.request().method(),
          status: res.status(),
          errorText: res.statusText()
        });
      }
    });

    page.on('requestfailed', (req) => {
      networkFailures.push({
        url: req.url().slice(0, 300),
        method: req.method(),
        errorText: req.failure()?.errorText || 'Request failed'
      });
    });

    let allPassed = true;
    let failureReason: string | undefined;

    for (const step of testCase.steps) {
      if (abortSignal?.aborted) {
        return {
          status: 'skipped',
          durationMs: Date.now() - start,
          stepLogs,
          consoleErrors,
          networkFailures,
          screenshots,
          errorSummary: 'Execution stopped by user'
        };
      }

      const stepStart = Date.now();
      try {
        switch (step.action) {
          case 'navigate': {
            const target = step.inputValue
              ? new URL(step.inputValue, project.websiteUrl).href
              : project.websiteUrl;
            await assertSafeExternalUrl(target);
            const resp = await page.goto(target, { waitUntil: 'domcontentloaded', timeout: env.PLAYWRIGHT_TIMEOUT_MS });
            if (resp && resp.status() >= 400) {
              throw new Error(`Navigation returned HTTP ${resp.status()}`);
            }
            break;
          }
          case 'click': {
            const { selectorUsed } = await resolveLocatorWithOptionalFallback(page, step, env.PLAYWRIGHT_TIMEOUT_MS);
            await page.locator(selectorUsed).first().click();
            break;
          }
          case 'fill': {
            const { selectorUsed } = await resolveLocatorWithOptionalFallback(page, step, env.PLAYWRIGHT_TIMEOUT_MS);
            await page.locator(selectorUsed).first().fill(step.inputValue || '');
            break;
          }
          case 'select': {
            const { selectorUsed } = await resolveLocatorWithOptionalFallback(page, step, env.PLAYWRIGHT_TIMEOUT_MS);
            await page.locator(selectorUsed).first().selectOption(step.inputValue || '');
            break;
          }
          case 'press': {
            const { selectorUsed } = await resolveLocatorWithOptionalFallback(page, step, env.PLAYWRIGHT_TIMEOUT_MS);
            await page.locator(selectorUsed).first().press(step.inputValue || 'Enter');
            break;
          }
          case 'wait': {
            const ms = Math.min(5000, Math.max(100, Number(step.inputValue) || 500));
            await page.waitForTimeout(ms);
            break;
          }
          case 'assert_visible': {
            const { selectorUsed } = await resolveLocatorWithOptionalFallback(page, step, env.PLAYWRIGHT_TIMEOUT_MS);
            const visible = await page.locator(selectorUsed).first().isVisible();
            if (!visible) throw new Error(`Element "${selectorUsed}" is not visible`);
            break;
          }
          case 'assert_text': {
            const { selectorUsed } = await resolveLocatorWithOptionalFallback(page, step, env.PLAYWRIGHT_TIMEOUT_MS);
            const text = (await page.locator(selectorUsed).first().innerText()).trim();
            const expected = (step.expectedValue || '').trim();
            if (expected && !text.toLowerCase().includes(expected.toLowerCase())) {
              throw new Error(`Expected text containing "${expected}", got "${text.slice(0, 120)}"`);
            }
            break;
          }
          case 'assert_url': {
            const expectedUrl = step.expectedValue || '';
            const currentUrl = page.url();
            if (!currentUrl.includes(expectedUrl)) {
              throw new Error(`Expected URL containing "${expectedUrl}", got "${currentUrl}"`);
            }
            break;
          }
          case 'assert_title': {
            const expectedTitle = step.expectedValue || '';
            const title = await page.title();
            if (!title.toLowerCase().includes(expectedTitle.toLowerCase())) {
              throw new Error(`Expected title containing "${expectedTitle}", got "${title}"`);
            }
            break;
          }
        }

        stepLogs.push({
          stepNumber: step.stepNumber,
          action: step.action,
          status: 'passed',
          message: step.description || `${step.action} succeeded`,
          durationMs: Date.now() - stepStart
        });
      } catch (err) {
        allPassed = false;
        const msg = err instanceof Error ? err.message : 'Step execution failed';
        failureReason = `Step ${step.stepNumber} (${step.action}): ${msg}`;

        stepLogs.push({
          stepNumber: step.stepNumber,
          action: step.action,
          status: 'failed',
          message: msg,
          durationMs: Date.now() - stepStart
        });

        const failFilename = `${runCode}_${testCase.caseCode}_step${step.stepNumber}_fail.png`.replace(/[^a-zA-Z0-9._-]/g, '_');
        await saveScreenshotToStorage({
          db,
          userId: project.userId,
          page,
          filename: failFilename,
          fullPage: true,
          label: `Failure at Step ${step.stepNumber}`,
          screenshots
        });

        if (!selfHealingProposal && step.targetSelector && step.action !== 'navigate') {
          selfHealingProposal = await attemptControlledSelfHeal(page, step, msg);
        }
        break;
      }
    }

    if (allPassed) {
      const passFilename = `${runCode}_${testCase.caseCode}_final.png`.replace(/[^a-zA-Z0-9._-]/g, '_');
      await saveScreenshotToStorage({
        db,
        userId: project.userId,
        page,
        filename: passFilename,
        fullPage: false,
        label: 'Final State',
        screenshots
      });
    }

    await context.close();

    return {
      status: allPassed ? 'passed' : 'failed',
      durationMs: Date.now() - start,
      stepLogs,
      consoleErrors,
      networkFailures,
      screenshots,
      ...(selfHealingProposal ? { selfHealingProposal } : {}),
      ...(failureReason ? { errorSummary: failureReason } : {})
    };
  } finally {
    if (ownsBrowser) {
      await browser.close();
    }
  }
}
