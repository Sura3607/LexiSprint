import { expect, test, type Page } from '@playwright/test';

type Pace = 'low' | 'medium' | 'high';

const PACE_PLANS: Record<
  Pace,
  {
    pace: Pace;
    new_limit: number;
    review_limit: number;
    retention_limit: number;
    planned_new: number;
    planned_unmastered: number;
    planned_retention: number;
    planned_total: number;
    estimated_minutes: string;
  }
> = {
  low: {
    pace: 'low',
    new_limit: 3,
    review_limit: 5,
    retention_limit: 1,
    planned_new: 3,
    planned_unmastered: 0,
    planned_retention: 0,
    planned_total: 3,
    estimated_minutes: '2–3',
  },
  medium: {
    pace: 'medium',
    new_limit: 5,
    review_limit: 6,
    retention_limit: 2,
    planned_new: 5,
    planned_unmastered: 0,
    planned_retention: 0,
    planned_total: 5,
    estimated_minutes: '4–5',
  },
  high: {
    pace: 'high',
    new_limit: 8,
    review_limit: 8,
    retention_limit: 2,
    planned_new: 8,
    planned_unmastered: 0,
    planned_retention: 0,
    planned_total: 8,
    estimated_minutes: '6–8',
  },
};

async function assertNoHorizontalOverflow(page: Page) {
  const hasOverflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth;
  });
  expect(hasOverflow).toBe(false);
}

test.describe('Daily Sprint Pace E2E', () => {
  test('displays sprint_plan on Home, navigates to Settings via pace pill, updates pace, and refreshes Home plan', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let currentPace: Pace = 'medium';
    const settingsUpdates: Array<Record<string, unknown>> = [];

    await page.route('**/api/**', async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      const method = route.request().method();

      if (path === '/api/auth/me' && method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            auth_mode: 'local',
            authenticated: true,
            user: {
              id: 1,
              email: 'local@lexisprint',
              name: 'Local User',
              avatar_url: '',
              sheet_url: 'https://docs.google.com/spreadsheets/d/demo/edit',
              sheet_tab: 'Inbox',
              daily_pace: currentPace,
            },
          }),
        });
        return;
      }

      if (path === '/api/stats/summary' && method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            local_date: '2026-12-10',
            current_streak: 5,
            longest_streak: 12,
            completed_today: false,
            completed_dates: ['2026-12-09'],
            due_counts: {
              new: 108,
              unmastered: 12,
              retention_check: 4,
              total_words: 124,
            },
            sprint_plan: PACE_PLANS[currentPace],
            box_distribution: {
              '0': 108,
              '1': 6,
              '2': 6,
              '3': 2,
              '4': 1,
              '5': 1,
            },
            last_sync: null,
          }),
        });
        return;
      }

      if (path === '/api/settings' && method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            sheet_url: 'https://docs.google.com/spreadsheets/d/demo/edit',
            sheet_tab: 'Inbox',
            normalized_csv_url:
              'https://docs.google.com/spreadsheets/d/demo/gviz/tq?tqx=out:csv&sheet=Inbox',
            daily_pace: currentPace,
            last_sync: null,
          }),
        });
        return;
      }

      if (path === '/api/settings' && method === 'PUT') {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        settingsUpdates.push(body);
        if (
          body.daily_pace === 'low' ||
          body.daily_pace === 'medium' ||
          body.daily_pace === 'high'
        ) {
          currentPace = body.daily_pace;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            sheet_url: 'https://docs.google.com/spreadsheets/d/demo/edit',
            sheet_tab: 'Inbox',
            normalized_csv_url:
              'https://docs.google.com/spreadsheets/d/demo/gviz/tq?tqx=out:csv&sheet=Inbox',
            daily_pace: currentPace,
          }),
        });
        return;
      }

      await route.fallback();
    });

    // 1. Open Home -> verify sprint_plan counts are displayed instead of due_counts
    await page.goto('/');
    await expect(page.locator('h1')).toContainText('LexiSprint');
    await expect(page.getByText('5 từ', { exact: true })).toBeVisible();
    await expect(page.getByText('5 mới', { exact: true })).toBeVisible();
    await expect(page.getByText('0 ôn', { exact: true })).toBeVisible();
    await expect(page.getByText('0 chống quên', { exact: true })).toBeVisible();
    await expect(page.getByText('~4–5 phút', { exact: true })).toBeVisible();

    // Verify raw due_counts (108 new / 124 total) do not replace the sprint plan
    await expect(page.getByText('108 mới')).toHaveCount(0);
    await expect(page.getByText('124 từ', { exact: true })).toHaveCount(0);

    const pacePill = page.getByRole('button', { name: 'Mức: Vừa' });
    await expect(pacePill).toBeVisible();
    const pillBox = await pacePill.boundingBox();
    expect(pillBox).not.toBeNull();
    expect(pillBox!.height).toBeGreaterThanOrEqual(44);
    await assertNoHorizontalOverflow(page);

    // 2. Tap pace pill -> opens Settings
    await pacePill.click();
    await expect(page.getByRole('heading', { name: 'Kế hoạch học' })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const paceGroup = page.getByRole('group', { name: 'Chọn kế hoạch học mỗi ngày' });
    const mediumBtn = paceGroup.getByRole('button', { name: /Vừa/ });
    const lowBtn = paceGroup.getByRole('button', { name: /Nhẹ/ });
    await expect(mediumBtn).toHaveAttribute('aria-pressed', 'true');

    // 3. Select Low pace -> calls PUT /api/settings and refreshes stats
    const [putRes, statsRes] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/settings') && res.request().method() === 'PUT'
      ),
      page.waitForResponse(
        (res) => res.url().includes('/api/stats/summary') && res.request().method() === 'GET'
      ),
      lowBtn.click(),
    ]);
    expect(putRes.ok()).toBeTruthy();
    expect(statsRes.ok()).toBeTruthy();
    expect(settingsUpdates).toEqual([{ daily_pace: 'low' }]);
    await expect(lowBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Đã cập nhật kế hoạch học.')).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 4. Navigate back to Home -> reflects the updated Low sprint_plan
    const nav = page.locator('nav[aria-label="Điều hướng chính"]');
    await nav.getByRole('button', { name: 'Hôm nay' }).click();

    await expect(page.getByText('3 từ', { exact: true })).toBeVisible();
    await expect(page.getByText('3 mới', { exact: true })).toBeVisible();
    await expect(page.getByText('0 ôn', { exact: true })).toBeVisible();
    await expect(page.getByText('0 chống quên', { exact: true })).toBeVisible();
    await expect(page.getByText('~2–3 phút', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mức: Nhẹ' })).toBeVisible();

    await assertNoHorizontalOverflow(page);
    expect(pageErrors).toEqual([]);
  });
});
