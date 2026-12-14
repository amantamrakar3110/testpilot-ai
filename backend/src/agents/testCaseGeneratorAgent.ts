import { z } from 'zod';
import { env } from '../config/env';
import { DbClient } from '../config/supabase';
import { IProject, ITestCase, ITestPlan } from '../models';
import { testCaseRepo } from '../repositories';
import { assertSafeExternalUrl } from '../utils/ssrfGuard';
import { launchIsolatedBrowser } from './browserLauncher';
import { defineTool, runStructuredAgent } from './geminiClient';

const generatedCasesSchema = z.object({
  testCases: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      preconditions: z.array(z.string()),
      category: z.enum(['positive', 'negative', 'boundary', 'form_validation', 'navigation']),
      priority: z.enum(['critical', 'high', 'medium', 'low']),
      steps: z.array(
        z.object({
          stepNumber: z.number().int().positive(),
          action: z.enum([
            'navigate',
            'click',
            'fill',
            'select',
            'press',
            'wait',
            'assert_visible',
            'assert_text',
            'assert_url',
            'assert_title'
          ]),
          targetSelector: z.string().optional(),
          fallbackSelector: z.string().optional(),
          inputValue: z.string().optional(),
          expectedValue: z.string().optional(),
          description: z.string()
        })
      ),
      expectedResult: z.string()
    })
  )
});

export function buildTestCaseGeneratorTools(project: IProject) {
  const inspectPageSelectors = defineTool({
    name: 'inspect_page_selectors',
    description: 'Get observed form field selectors and interactive element selectors for a page path.',
    parameters: z.object({
      pagePath: z.string().describe('Discovered path, e.g., "/" or "/contact"')
    }),
    execute: async ({ pagePath }) => {
      const pages = project.latestAnalysis?.pagesDiscovered || [];
      const found = pages.find((p) => p.path === pagePath) || pages[0];
      if (!found) return JSON.stringify({ found: false });
      return JSON.stringify({
        url: found.url,
        path: found.path,
        forms: found.forms,
        interactiveElements: found.interactiveElements
      });
    }
  });

  const probeLiveSelector = defineTool({
    name: 'probe_live_selector',
    description:
      'Deterministically verify using Playwright Chromium whether a candidate CSS/Playwright selector exists and is visible on an authorized page.',
    parameters: z.object({
      pageUrl: z.string().describe('Target page URL or relative path'),
      selector: z.string().describe('Candidate CSS or Playwright locator string')
    }),
    execute: async ({ pageUrl, selector }) => {
      const resolvedUrl = new URL(pageUrl, project.websiteUrl).href;
      await assertSafeExternalUrl(resolvedUrl);

      const browser = await launchIsolatedBrowser();
      try {
        const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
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
        await page.goto(resolvedUrl, { waitUntil: 'domcontentloaded', timeout: env.PLAYWRIGHT_TIMEOUT_MS });
        const loc = page.locator(selector);
        const count = await loc.count();
        const visible = count > 0 ? await loc.first().isVisible().catch(() => false) : false;
        await context.close();
        return JSON.stringify({ url: resolvedUrl, selector, count, visible });
      } catch (err) {
        return JSON.stringify({
          url: resolvedUrl,
          selector,
          count: 0,
          visible: false,
          error: err instanceof Error ? err.message : 'Probe error'
        });
      } finally {
        await browser.close();
      }
    }
  });

  return [inspectPageSelectors, probeLiveSelector] as const;
}

export async function runTestCaseGeneratorAgent(params: {
  db: DbClient;
  project: IProject;
  testPlan: ITestPlan;
  userId: string;
}): Promise<ITestCase[]> {
  const { db, project, testPlan, userId } = params;
  const analysis = project.latestAnalysis;

  const contextPayload = JSON.stringify({
    baseUrl: project.websiteUrl,
    planTitle: testPlan.title,
    scenarios: testPlan.scenarios,
    availablePages: (analysis?.pagesDiscovered || []).map((p) => ({
      url: p.url,
      path: p.path,
      title: p.title,
      formsCount: p.formsCount
    }))
  });

  const aiResult = await runStructuredAgent({
    name: 'Test Case Generator Agent',
    instructions: [
      'You are an expert QA Automation Engineer generating Playwright-executable test cases.',
      'Use `inspect_page_selectors` to read selectors for each target page, and optionally `probe_live_selector` to validate key selectors against the live page.',
      'Generate comprehensive test cases covering positive, negative, boundary, form_validation, and navigation categories.',
      'Rules for steps:',
      '- Start each test with a "navigate" step whose inputValue is a valid URL on the target site.',
      '- Include at least one deterministic assertion step (assert_visible, assert_text, assert_url, or assert_title).',
      '- Every generated test case starts in pending_review status for human approval.'
    ].join('\n'),
    input: `Generate detailed executable test cases from this Test Plan:\n${contextPayload}`,
    outputSchema: generatedCasesSchema,
    tools: buildTestCaseGeneratorTools(project),
    maxTurns: 12
  });

  const existingCount = await testCaseRepo.countByProject(db, project._id);
  const createdCases: ITestCase[] = [];

  for (let i = 0; i < aiResult.testCases.length; i++) {
    const tc = aiResult.testCases[i];
    const codeNum = String(existingCount + i + 1).padStart(3, '0');
    const caseCode = `TC-${codeNum}`;

    const doc = await testCaseRepo.create(db, {
      userId,
      projectId: project._id,
      testPlanId: testPlan._id,
      caseCode,
      title: tc.title,
      description: tc.description,
      preconditions: tc.preconditions,
      testType: 'ui',
      category: tc.category,
      priority: tc.priority,
      steps: tc.steps,
      expectedResult: tc.expectedResult,
      approvalStatus: 'pending_review',
      source: 'ai_generated'
    });
    createdCases.push(doc);
  }

  return createdCases;
}
