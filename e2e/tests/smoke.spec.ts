import { expect, test } from '@playwright/test';

test.describe('LexiSprint PWA Smoke & Responsive Checks', () => {
  test('health API returns ok', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.ok()).toBeTruthy();

    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.service).toBe('lexisprint');
  });

  test('renders cleanly with PWA meta and zero horizontal overflow', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page).toHaveTitle(/LexiSprint/);
    await expect(page.locator('h1')).toContainText('LexiSprint');

    // Verify iOS/iPadOS Add-to-Home-Screen & safe-area meta tags
    const viewportMeta = await page.locator('meta[name="viewport"]').getAttribute('content');
    expect(viewportMeta).toContain('viewport-fit=cover');

    const appleCapable = await page.locator('meta[name="apple-mobile-web-app-capable"]').getAttribute('content');
    expect(appleCapable).toBe('yes');

    // Verify manifest.webmanifest is reachable and standalone
    const manifestRes = await page.request.get('/manifest.webmanifest');
    expect(manifestRes.ok()).toBeTruthy();
    const manifest = await manifestRes.json();
    expect(manifest.display).toBe('standalone');

    // Verify no horizontal overflow on Web / iPhone 12 Pro Max / iPad Landscape
    const hasHorizontalOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });
    expect(hasHorizontalOverflow).toBe(false);
    expect(pageErrors).toEqual([]);
  });
});
