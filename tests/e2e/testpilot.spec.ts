import { expect, test } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5173';

test.describe('TestPilot AI Core User Journey', () => {
  test('registers a new account, lands on empty dashboard, and creates a project', async ({ page }) => {
    const uniqueEmail = `e2e_${Date.now()}@testpilot.local`;

    await page.goto(`${BASE_URL}/register`);
    await page.fill('input[placeholder="Aman Tamrakar"]', 'E2E Test Engineer');
    await page.fill('input[placeholder="aman@company.com"]', uniqueEmail);
    await page.fill('input[type="password"]', 'Password123');
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText(/Welcome to TestPilot AI/i)).toBeVisible();

    await page.click('text=Create First Project');
    await expect(page).toHaveURL(/\/projects/);

    await page.click('button:has-text("New Project")');
    await page.fill('input[placeholder="Acme Storefront Staging"]', 'E2E Example Project');
    await page.fill('input[placeholder="https://staging.example.com"]', 'https://example.com');
    await page.check('input[type="checkbox"]');
    await page.click('button:has-text("Create Project")');

    await expect(page.getByText('E2E Example Project')).toBeVisible();
  });
});
