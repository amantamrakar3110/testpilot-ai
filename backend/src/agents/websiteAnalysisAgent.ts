import { z } from 'zod';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { IAnalyzedPage } from '../models';
import { AppError } from '../utils/appError';
import { assertSafeExternalUrl } from '../utils/ssrfGuard';
import { launchIsolatedBrowser } from './browserLauncher';
import { isGeminiConfigured, runStructuredAgent } from './geminiClient';

const journeySummarySchema = z.object({
  summary: z.string(),
  userJourneys: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      priority: z.enum(['critical', 'high', 'medium', 'low']),
      pagesInvolved: z.array(z.string())
    })
  ),
  testableFunctionalities: z.array(z.string())
});

export interface WebsiteAnalysisResult {
  status: 'completed' | 'failed';
  analyzedAt: Date;
  summary: string;
  pagesDiscovered: IAnalyzedPage[];
  userJourneys: Array<{
    name: string;
    description: string;
    priority: 'critical' | 'high' | 'medium' | 'low';
    pagesInvolved: string[];
  }>;
  testableFunctionalities: string[];
  warnings: string[];
}

function classifyPageType(urlPath: string, title: string, formsCount: number): string {
  const combined = `${urlPath} ${title}`.toLowerCase();
  if (/login|sign-in|signin/.test(combined)) return 'Authentication / Login';
  if (/signup|sign-up|register/.test(combined)) return 'Registration / Signup';
  if (/cart|basket/.test(combined)) return 'Shopping Cart';
  if (/checkout|payment/.test(combined)) return 'Checkout';
  if (/product|item|catalog|shop/.test(combined)) return 'Product / Catalog';
  if (/contact|support|help/.test(combined)) return 'Contact / Support';
  if (/pricing|plans/.test(combined)) return 'Pricing';
  if (/dashboard|account|profile/.test(combined)) return 'Account / Dashboard';
  if (urlPath === '/' || urlPath === '') return 'Homepage';
  if (formsCount > 0) return 'Form / Interactive Page';
  return 'Content / Navigation Page';
}

export async function runWebsiteAnalysisAgent(
  targetUrl: string,
  abortSignal?: AbortSignal
): Promise<WebsiteAnalysisResult> {
  const safeBaseUrl = await assertSafeExternalUrl(targetUrl);
  const origin = safeBaseUrl.origin;
  const warnings: string[] = [];
  const pagesDiscovered: IAnalyzedPage[] = [];
  const visited = new Set<string>();
  const queue: string[] = [safeBaseUrl.href];

  const browser = await launchIsolatedBrowser();

  try {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 768 },
      userAgent: 'TestPilotAI-Analyzer/1.0 (+authorized-qa-crawl)'
    });

    // Enforce SSRF protection on all sub-requests and redirects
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

    while (queue.length > 0 && pagesDiscovered.length < env.MAX_PAGES_TO_ANALYZE) {
      if (abortSignal?.aborted) {
        throw new AppError('Website analysis was cancelled by user', 499, 'JOB_CANCELLED');
      }

      const nextUrl = queue.shift()!;
      const normalized = nextUrl.split('#')[0];
      if (visited.has(normalized)) continue;
      visited.add(normalized);

      try {
        await assertSafeExternalUrl(normalized);
        const response = await page.goto(normalized, {
          waitUntil: 'domcontentloaded',
          timeout: env.PLAYWRIGHT_TIMEOUT_MS
        });
        await page.waitForTimeout(500);

        const statusCode = response?.status() ?? 0;
        const title = (await page.title()).slice(0, 140);

        const inspection = await page.evaluate((baseOrigin) => {
          const buildSelector = (el: Element): string => {
            if (el.id) return `#${CSS.escape(el.id)}`;
            const testId = el.getAttribute('data-testid');
            if (testId) return `[data-testid="${testId}"]`;
            const nameAttr = el.getAttribute('name');
            if (nameAttr) return `${el.tagName.toLowerCase()}[name="${nameAttr}"]`;
            const aria = el.getAttribute('aria-label');
            if (aria) return `[aria-label="${aria}"]`;
            const type = el.getAttribute('type');
            if (type && el.tagName.toLowerCase() === 'input') return `input[type="${type}"]`;
            return el.tagName.toLowerCase();
          };

          const forms = Array.from(document.querySelectorAll('form')).slice(0, 10).map((form) => {
            const fields = Array.from(form.querySelectorAll('input, textarea, select'))
              .slice(0, 15)
              .map((field) => ({
                name: field.getAttribute('name') || field.getAttribute('id') || field.getAttribute('placeholder') || 'unnamed',
                type: field.getAttribute('type') || field.tagName.toLowerCase(),
                placeholder: field.getAttribute('placeholder') || undefined,
                required: field.hasAttribute('required'),
                selector: buildSelector(field)
              }));
            return {
              action: form.getAttribute('action') || '',
              method: (form.getAttribute('method') || 'GET').toUpperCase(),
              fields
            };
          });

          const inputsCount = document.querySelectorAll('input, textarea, select').length;
          const buttons = Array.from(document.querySelectorAll('button, [role="button"], input[type="submit"]')).slice(0, 20);
          const links = Array.from(document.querySelectorAll('a[href]')).slice(0, 40);

          const interactiveElements = [
            ...buttons.map((b) => ({
              tag: b.tagName.toLowerCase(),
              text: (b.textContent || b.getAttribute('value') || b.getAttribute('aria-label') || '').trim().slice(0, 80),
              selector: buildSelector(b),
              role: b.getAttribute('role') || 'button'
            })),
            ...links.slice(0, 15).map((a) => ({
              tag: 'a',
              text: (a.textContent || a.getAttribute('aria-label') || '').trim().slice(0, 80),
              selector: buildSelector(a),
              role: 'link',
              href: a.getAttribute('href') || ''
            }))
          ];

          const discoveredLinks = links
            .map((a) => a.getAttribute('href') || '')
            .filter((href) => href && !href.startsWith('#') && !href.startsWith('mailto:') && !href.startsWith('tel:') && !href.startsWith('javascript:'))
            .map((href) => {
              try {
                return new URL(href, window.location.href).href;
              } catch {
                return null;
              }
            })
            .filter((u): u is string => Boolean(u && u.startsWith(baseOrigin)));

          const bodyTextSample = (document.body?.innerText || '').slice(0, 500);
          const hasCaptchaOrPaywall = /captcha|verify you are human|cloudflare|subscribe to continue/i.test(bodyTextSample);

          return {
            forms,
            inputsCount,
            buttonsCount: buttons.length,
            linksCount: links.length,
            interactiveElements,
            discoveredLinks: Array.from(new Set(discoveredLinks)).slice(0, 20),
            hasCaptchaOrPaywall
          };
        }, origin);

        if (inspection.hasCaptchaOrPaywall) {
          warnings.push(`Detected potential anti-bot/CAPTCHA or gated wall on ${normalized}; skipped bypassing.`);
        }

        const parsedCurrent = new URL(page.url());
        pagesDiscovered.push({
          url: page.url(),
          path: parsedCurrent.pathname,
          title: title || parsedCurrent.pathname,
          statusCode,
          pageType: classifyPageType(parsedCurrent.pathname, title, inspection.forms.length),
          formsCount: inspection.forms.length,
          inputsCount: inspection.inputsCount,
          buttonsCount: inspection.buttonsCount,
          linksCount: inspection.linksCount,
          forms: inspection.forms,
          interactiveElements: inspection.interactiveElements
        });

        for (const nextHref of inspection.discoveredLinks) {
          const clean = nextHref.split('#')[0];
          if (!visited.has(clean) && !queue.includes(clean)) {
            queue.push(clean);
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Page inspection error';
        warnings.push(`Could not inspect ${normalized}: ${msg}`);
      }
    }

    await context.close();
  } finally {
    await browser.close();
  }

  if (pagesDiscovered.length === 0) {
    throw new AppError(
      `Failed to inspect any accessible page on ${targetUrl}. ${warnings.join(' ')}`,
      422,
      'WEBSITE_ANALYSIS_FAILED'
    );
  }

  // Synthesize journeys via Gemini Agent if configured, otherwise deterministic structural summary + explicit warning
  if (!isGeminiConfigured()) {
    warnings.push('GEMINI_API_KEY is not configured. Returned deterministic DOM structure analysis without AI journey synthesis.');
    return {
      status: 'completed',
      analyzedAt: new Date(),
      summary: `Inspected ${pagesDiscovered.length} page(s) on ${origin}. Configure GEMINI_API_KEY for AI-enriched journey synthesis.`,
      pagesDiscovered,
      userJourneys: pagesDiscovered.map((p) => ({
        name: `${p.pageType} Interaction`,
        description: `Inspect and verify ${p.title} (${p.path}) with ${p.formsCount} form(s) and ${p.buttonsCount} button(s).`,
        priority: p.formsCount > 0 ? 'high' : 'medium',
        pagesInvolved: [p.path]
      })),
      testableFunctionalities: pagesDiscovered.flatMap((p) =>
        p.formsCount > 0 ? [`${p.pageType} form submission & validation on ${p.path}`] : [`Navigation & rendering check on ${p.path}`]
      ),
      warnings
    };
  }

  const sanitizedSitePayload = JSON.stringify({
    targetOrigin: origin,
    pages: pagesDiscovered.map((p) => ({
      path: p.path,
      title: p.title,
      pageType: p.pageType,
      statusCode: p.statusCode,
      forms: p.forms,
      interactiveElements: p.interactiveElements.slice(0, 15)
    }))
  });

  logger.info('Sending inspected DOM inventory to AI Website Analysis summarizer', {
    pagesCount: pagesDiscovered.length
  });

  const aiSummary = await runStructuredAgent({
    name: 'Website Analysis Agent',
    instructions:
      'You are an expert QA Architect. Given a sanitized structural inventory of inspected web pages (URLs, titles, forms, buttons, links), synthesize a concise architecture summary, identify critical user journeys, and list concrete testable functionalities.',
    input: `Analyze this inspected website structure:\n${sanitizedSitePayload}`,
    outputSchema: journeySummarySchema
  });

  return {
    status: 'completed',
    analyzedAt: new Date(),
    summary: aiSummary.summary,
    pagesDiscovered,
    userJourneys: aiSummary.userJourneys,
    testableFunctionalities: aiSummary.testableFunctionalities,
    warnings
  };
}
