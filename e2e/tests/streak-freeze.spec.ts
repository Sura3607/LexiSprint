import { expect, test, type Page } from '@playwright/test';

const SESSION_FIXTURE = {
  session_id: 'sess_freeze_001',
  local_date: '2026-12-10',
  status: 'in_progress',
  intro_words: [
    {
      word_id: 101,
      term: 'push back on',
      phonetic: '/pʊʃ bæk ɒn/',
      part_of_speech: 'phrasal verb',
      category: 'workplace',
      meaning_vi: 'thương lượng lại phạm vi',
      example_en: 'We push back on scope.',
      example_vi: 'Chúng tôi thương lượng lại phạm vi.',
      note_vi: '',
    },
  ],
  rounds: {
    round1_mcq: [
      {
        word_id: 101,
        term: 'push back on',
        phonetic: '/pʊʃ bæk ɒn/',
        part_of_speech: 'phrasal verb',
        note_vi: '',
        source: 'new',
        options: [
          'thương lượng lại phạm vi',
          'triển khai máy chủ ngay',
          'từ chối thẳng không lý do',
          'xóa toàn bộ dữ liệu cũ',
        ],
        answer_index: 0,
      },
    ],
    round2_fill_blank: [
      {
        word_id: 101,
        sentence_blanked: 'We should ___ the unrealistic deadline.',
        meaning_vi: 'thương lượng lại phạm vi',
        options: ['push back on', 'boot up', 'break down', 'roll out'],
        answer_index: 0,
      },
    ],
    round2_pair_match: [
      {
        board_index: 0,
        pairs: [
          { word_id: 101, term: 'push back on', meaning_vi: 'thương lượng lại phạm vi' },
          { word_id: 102, term: 'trade-off', meaning_vi: 'sự đánh đổi kỹ thuật' },
          { word_id: 103, term: 'follow up', meaning_vi: 'theo dõi tiếp sau cuộc họp' },
          { word_id: 104, term: 'bottleneck', meaning_vi: 'điểm nghẽn hiệu năng' },
        ],
      },
    ],
    round3_scenarios: [
      {
        word_id: 102,
        context: 'Code Review',
        prompt: 'How do you explain choosing SQLite for a personal app?',
        options: [
          'It is an intentional trade-off for simpler deployment.',
          'Let us delete the schema right away.',
          'Push the server offline until Friday.',
          'The CSS bundle needs another gradient.',
        ],
        answer_index: 0,
        explanation: 'Dùng "trade-off" để nêu rõ sự cân bằng.',
      },
    ],
    round4_word_tiles: [
      {
        word_id: 101,
        meaning_vi: 'Chúng ta thương lượng lại về phạm vi.',
        example_en: 'We push back on scope',
        tiles: ['scope', 'We', 'on', 'push', 'back'],
        expected_tiles: ['We', 'push', 'back', 'on', 'scope'],
      },
    ],
  },
  answered_logs: [],
};

async function assertNoHorizontalOverflow(page: Page) {
  const hasOverflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth;
  });
  expect(hasOverflow).toBe(false);
}

test.describe('LexiSprint Streak Freeze E2E', () => {
  test('shows frozen day on heatmap, freeze pills on Home & Progress, and +1 earned notice on Summary', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let completedToday = false;
    let currentStreak = 6;
    let streakFreezes = 1;
    const completedDates = [
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
    ];
    const frozenDates = ['2026-12-09'];

    await page.route('**/api/**', async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      const method = route.request().method();

      if (path === '/api/stats/summary' && method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            local_date: '2026-12-10',
            current_streak: currentStreak,
            longest_streak: 14,
            completed_today: completedToday,
            completed_dates: completedToday
              ? [...completedDates, '2026-12-10']
              : completedDates,
            frozen_dates: frozenDates,
            streak_freezes: streakFreezes,
            max_streak_freezes: 2,
            recent_freeze_date: '2026-12-09',
            due_counts: {
              new: completedToday ? 0 : 1,
              unmastered: completedToday ? 0 : 2,
              retention_check: completedToday ? 0 : 1,
              total_words: 4,
            },
            box_distribution: { '0': 1, '1': 1, '2': 1, '3': 0, '4': 0, '5': 1 },
            last_sync: null,
          }),
        });
        return;
      }

      if (path === '/api/session/start' && method === 'POST') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(SESSION_FIXTURE),
        });
        return;
      }

      if (path === '/api/session/sess_freeze_001/answer' && method === 'POST') {
        const body = route.request().postDataJSON() as {
          round: number;
          is_correct: boolean;
        };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            recorded: true,
            added_to_mistake_queue: !body.is_correct && body.round <= 4,
          }),
        });
        return;
      }

      if (path === '/api/session/sess_freeze_001/complete' && method === 'POST') {
        completedToday = true;
        currentStreak = 7;
        streakFreezes = 2;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            session_id: 'sess_freeze_001',
            score: 120,
            accuracy_percent: 100,
            correct_count: 8,
            mistake_count: 0,
            duration_seconds: 95,
            current_streak: 7,
            longest_streak: 14,
            streak_freezes: 2,
            max_streak_freezes: 2,
            freeze_earned_today: true,
            word_updates: [
              {
                word_id: 101,
                term: 'push back on',
                old_box: 0,
                new_box: 1,
                next_review_at: '2026-12-11',
              },
            ],
          }),
        });
        return;
      }

      await route.fallback();
    });

    // 1. Home: freeze pill & recent freeze notice, no horizontal overflow
    await page.goto('/');
    await expect(page.getByTestId('streak-freeze-pill')).toHaveText('❄️ 1/2 thẻ giữ chuỗi');
    await expect(page.getByTestId('recent-freeze-notice')).toContainText(
      'Đã tự động dùng 1 thẻ giữ chuỗi cho hôm qua'
    );
    await assertNoHorizontalOverflow(page);

    // 2. Progress: freeze pill, frozen day on heatmap with ice-blue styling & label
    const nav = page.locator('nav[aria-label="Điều hướng chính"]');
    await nav.getByRole('button', { name: 'Tiến độ' }).click();
    await expect(page.getByTestId('progress-freeze-pill')).toHaveText('❄️ 1/2 thẻ giữ chuỗi');
    await expect(page.getByTestId('recent-freeze-notice')).toContainText(
      'Đã tự động dùng 1 thẻ giữ chuỗi cho hôm qua'
    );
    await expect(page.getByTestId('heatmap-legend-frozen')).toBeVisible();

    const frozenCell = page.getByRole('button', {
      name: '2026-12-09 — Đã giữ chuỗi ❄️',
    });
    await expect(frozenCell).toBeVisible();
    await expect(frozenCell).toHaveAttribute('data-status', 'frozen');
    await expect(frozenCell).toHaveClass(/from-\[#E0F2FE\]/);
    await expect(frozenCell).toHaveClass(/to-\[#7DD3FC\]/);
    await expect(page.getByTestId('freeze-marker-2026-12-09')).toBeVisible();

    await frozenCell.click();
    await expect(page.getByText('Đã giữ chuỗi ❄️')).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 3. Complete sprint -> Summary shows "+1 thẻ giữ chuỗi ❄️"
    await nav.getByRole('button', { name: 'Hôm nay' }).click();
    await page.getByRole('button', { name: /Bắt đầu ngay/i }).click();

    // Intro
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();
    // Round 1 MCQ
    await page.getByRole('button', { name: 'thương lượng lại phạm vi' }).click();
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();
    // Round 2 Fill-in-the-blank
    await page.getByRole('button', { name: 'push back on' }).click();
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();
    // Round 2 Pair match
    const enCol = page.getByLabel('Cột tiếng Anh');
    const viCol = page.getByLabel('Cột tiếng Việt');
    for (const pair of SESSION_FIXTURE.rounds.round2_pair_match[0].pairs) {
      await enCol.getByRole('button', { name: pair.term, exact: true }).click();
      await viCol.getByRole('button', { name: pair.meaning_vi, exact: true }).click();
    }
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();
    // Round 3 Scenario
    await page
      .getByRole('button', { name: 'It is an intentional trade-off for simpler deployment.' })
      .click();
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();
    // Round 4 Word tiles
    const tileBank = page.getByRole('group', { name: 'Ngân hàng từ' });
    for (const token of SESSION_FIXTURE.rounds.round4_word_tiles[0].expected_tiles) {
      await tileBank.getByRole('button', { name: token, exact: true }).click();
    }
    await page.getByRole('button', { name: 'Kiểm tra câu' }).click();
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();

    await expect(page.getByText('Tổng kết phiên học')).toBeVisible();
    await expect(page.getByTestId('summary-freeze-earned')).toHaveText('+1 thẻ giữ chuỗi ❄️');
    await expect(page.getByText('7 ngày')).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 4. Back Home -> updated 2/2 freeze pill
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await expect(page.getByTestId('streak-freeze-pill')).toHaveText('❄️ 2/2 thẻ giữ chuỗi');
    await assertNoHorizontalOverflow(page);

    expect(pageErrors).toEqual([]);
  });
});
