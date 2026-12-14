import fs from 'fs';
import { Browser, chromium } from 'playwright';
import { env } from '../config/env';
import { AppError } from '../utils/appError';

const LAUNCH_ARGS = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'];

export async function launchIsolatedBrowser(): Promise<Browser> {
  const bundledPath = chromium.executablePath();
  if (bundledPath && fs.existsSync(bundledPath)) {
    return chromium.launch({
      headless: env.playwrightHeadless,
      args: LAUNCH_ARGS
    });
  }

  for (const channel of ['msedge', 'chrome'] as const) {
    try {
      return await chromium.launch({
        channel,
        headless: env.playwrightHeadless,
        args: LAUNCH_ARGS
      });
    } catch {
      // Try next available Chromium channel
    }
  }

  throw new AppError(
    'Playwright Chromium browser binary is not installed. Run "npx playwright install chromium" inside the backend directory.',
    503,
    'PLAYWRIGHT_BROWSER_MISSING'
  );
}
