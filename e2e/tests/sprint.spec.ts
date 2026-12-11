import { expect, test, type Page } from '@playwright/test';

const FIXTURE_WORDS = [
  {
    id: 101,
    term: 'push back on',
    phonetic: '/pʊʃ bæk ɒn/',
    part_of_speech: 'phrasal verb',
    cefr_level: 'B2',
    category: 'workplace',
    meaning_vi: 'thương lượng lại phạm vi',
    example_en: 'We push back on scope.',
    example_vi: 'Chúng tôi thương lượng lại phạm vi.',
    note_vi: 'Dùng lịch sự hơn reject.',
    box: 0,
    next_review_at: '2026-12-10',
    last_reviewed_at: '',
    correct_count: 0,
    mistake_count: 0,
  },
  {
    id: 102,
    term: 'trade-off',
    phonetic: '/ˈtreɪd.ɒf/',
    part_of_speech: 'noun',
    cefr_level: 'B2',
    category: 'developer',
    meaning_vi: 'sự đánh đổi kỹ thuật',
    example_en: 'Every design has a trade-off.',
    example_vi: 'Mọi thiết kế đều có sự đánh đổi.',
    note_vi: 'Thường đi với accept hoặc balance.',
    box: 1,
    next_review_at: '2026-12-10',
    last_reviewed_at: '2026-12-09 10:00:00',
    correct_count: 1,
    mistake_count: 0,
  },
  {
    id: 103,
    term: 'follow up',
    phonetic: '/ˈfɒl.əʊ ʌp/',
    part_of_speech: 'phrasal verb',
    cefr_level: 'B1',
    category: 'daily',
    meaning_vi: 'theo dõi tiếp sau cuộc họp',
    example_en: 'I will follow up with the team tomorrow.',
    example_vi: 'Tôi sẽ theo dõi tiếp với nhóm vào ngày mai.',
    note_vi: '',
    box: 2,
    next_review_at: '2026-12-10',
    last_reviewed_at: '2026-12-08 10:00:00',
    correct_count: 2,
    mistake_count: 0,
  },
  {
    id: 104,
    term: 'bottleneck',
    phonetic: '/ˈbɒt.əl.nek/',
    part_of_speech: 'noun',
    cefr_level: 'B2',
    category: 'developer',
    meaning_vi: 'điểm nghẽn hiệu năng',
    example_en: 'Database I/O is our main bottleneck.',
    example_vi: 'I/O cơ sở dữ liệu là điểm nghẽn chính.',
    note_vi: '',
    box: 5,
    next_review_at: '2026-12-24',
    last_reviewed_at: '2026-12-05 10:00:00',
    correct_count: 6,
    mistake_count: 0,
  },
];

const SESSION_FIXTURE = {
  session_id: 'sess_e2e_001',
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
      note_vi: 'Dùng lịch sự hơn reject.',
    },
  ],
  rounds: {
    round1_mcq: [
      {
        word_id: 101,
        term: 'push back on',
        phonetic: '/pʊʃ bæk ɒn/',
        part_of_speech: 'phrasal verb',
        note_vi: 'Dùng lịch sự hơn reject.',
        source: 'new',
        options: [
          'thương lượng lại phạm vi',
          'triển khai máy chủ ngay',
          'từ chối thẳng không lý do',
          'xóa toàn bộ dữ liệu cũ',
        ],
        answer_index: 0,
      },
      {
        word_id: 102,
        term: 'trade-off',
        phonetic: '/ˈtreɪd.ɒf/',
        part_of_speech: 'noun',
        note_vi: '',
        source: 'unmastered',
        options: [
          'lỗi biên dịch nghiêm trọng',
          'sự đánh đổi kỹ thuật',
          'quy trình kiểm thử tự động',
          'bản vá bảo mật khẩn cấp',
        ],
        answer_index: 1,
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
        prompt: 'A teammate asks why you chose SQLite over distributed Postgres for a personal app. How do you explain the balance?',
        options: [
          'Let us delete the database schema right away.',
          'We should push the server offline until Friday.',
          'It is an intentional trade-off for simpler deployment.',
          'The CSS bundle needs another gradient token.',
        ],
        answer_index: 2,
        explanation: 'Dùng "trade-off" để nêu rõ sự cân bằng giữa độ đơn giản và khả năng mở rộng.',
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

test.describe('LexiSprint 3-Device Full Sprint E2E', () => {
  test('completes full 4-round sprint with mistake review, summary, Word Bank, and Progress', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let completedToday = false;
    let currentStreak = 7;
    let completeCalls = 0;
    let syncCalls = 0;
    const recordedAnswers: Array<{ word_id: number; round: number; question_type: string; is_correct: boolean }> = [];

    const wordsState = FIXTURE_WORDS.map((w) => ({ ...w }));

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
            due_counts: {
              new: completedToday ? 0 : 1,
              unmastered: completedToday ? 0 : 2,
              retention_check: completedToday ? 0 : 1,
              total_words: wordsState.length,
            },
            box_distribution: {
              '0': wordsState.filter((w) => w.box === 0).length,
              '1': wordsState.filter((w) => w.box === 1).length,
              '2': wordsState.filter((w) => w.box === 2).length,
              '3': wordsState.filter((w) => w.box === 3).length,
              '4': wordsState.filter((w) => w.box === 4).length,
              '5': wordsState.filter((w) => w.box === 5).length,
            },
            last_sync: {
              status: 'success',
              finished_at: '2026-12-10T06:00:00+07:00',
              rows_inserted: 4,
              rows_updated: 0,
              rows_skipped: 0,
              error_message: '',
            },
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

      if (path === '/api/session/sess_e2e_001/answer' && method === 'POST') {
        const body = route.request().postDataJSON() as {
          word_id: number;
          round: number;
          question_type: string;
          is_correct: boolean;
        };
        recordedAnswers.push(body);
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

      if (path === '/api/session/sess_e2e_001/complete' && method === 'POST') {
        completeCalls += 1;
        completedToday = true;
        currentStreak = 8;
        wordsState[0].box = 1;
        wordsState[1].box = 2;

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            session_id: 'sess_e2e_001',
            score: 145,
            accuracy_percent: 90,
            correct_count: 9,
            mistake_count: 1,
            duration_seconds: 120,
            current_streak: currentStreak,
            longest_streak: 14,
            word_updates: [
              {
                word_id: 101,
                term: 'push back on',
                old_box: 0,
                new_box: 1,
                next_review_at: '2026-12-11',
              },
              {
                word_id: 102,
                term: 'trade-off',
                old_box: 1,
                new_box: 2,
                next_review_at: '2026-12-13',
              },
            ],
          }),
        });
        return;
      }

      if (path === '/api/words' && method === 'GET') {
        const boxParam = url.searchParams.get('box');
        const categoryParam = url.searchParams.get('category');
        const filtered = wordsState.filter((w) => {
          if (boxParam !== null && boxParam !== '' && w.box !== Number(boxParam)) {
            return false;
          }
          if (categoryParam && w.category !== categoryParam) {
            return false;
          }
          return true;
        });

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            words: filtered,
            total: filtered.length,
            limit: 100,
            offset: 0,
          }),
        });
        return;
      }

      if (path === '/api/sync/trigger' && method === 'POST') {
        syncCalls += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'success',
            rows_read: 4,
            rows_inserted: 0,
            rows_updated: 1,
            rows_skipped: 0,
          }),
        });
        return;
      }

      await route.fallback();
    });

    // 1. Open `/` -> verify Home renders radial dial, streak, zero horizontal overflow, CTA >= 48px
    await page.goto('/');
    await expect(page.locator('h1')).toContainText('LexiSprint');
    await expect(page.getByText('4 từ', { exact: true })).toBeVisible();
    await expect(page.getByText('7', { exact: true })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const startBtn = page.getByRole('button', { name: /Bắt đầu ngay/i });
    await expect(startBtn).toBeEnabled();
    const startBox = await startBtn.boundingBox();
    expect(startBox).not.toBeNull();
    expect(startBox!.height).toBeGreaterThanOrEqual(48);

    // 2. Tap `Bắt đầu ngay` -> top-level nav chrome hidden, Progress Bar + Exit visible
    await startBtn.click();
    await expect(page.locator('nav[aria-label="Điều hướng chính"]')).toHaveCount(0);
    await expect(page.getByTestId('sprint-progress-fill')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Thoát sprint' })).toBeVisible();

    // 3. Zero <input type="text"> during sprint
    await expect(page.locator('input[type="text"]')).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    // 4a. Round 1 Intro
    await expect(page.getByText('Từ mới · 1/1')).toBeVisible();
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();

    // 4b. Round 1 MCQ — intentionally miss Q1 (`push back on`) to exercise Mistake Review
    await expect(page.getByText('Vòng 1 · Nhận diện EN → VI')).toBeVisible();
    await page.getByRole('button', { name: 'triển khai máy chủ ngay' }).click();
    await expect(page.getByText('1 lỗi')).toBeVisible();
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();

    // Q2 (`trade-off`) — answer correctly
    await page.getByRole('button', { name: 'sự đánh đổi kỹ thuật' }).click();
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();

    // 4c. Round 2 Fill-in-the-Blank
    await expect(page.getByText('Vòng 2 · Điền từ vào chỗ trống')).toBeVisible();
    await expect(page.locator('input[type="text"]')).toHaveCount(0);
    await page.getByRole('button', { name: 'push back on' }).click();
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();

    // 4d. Round 2 Pair Match
    await expect(page.getByText('Vòng 2 · Ghép cặp nhanh')).toBeVisible();
    const enCol = page.getByLabel('Cột tiếng Anh');
    const viCol = page.getByLabel('Cột tiếng Việt');
    for (const pair of SESSION_FIXTURE.rounds.round2_pair_match[0].pairs) {
      await enCol.getByRole('button', { name: pair.term, exact: true }).click();
      await viCol.getByRole('button', { name: pair.meaning_vi, exact: true }).click();
    }
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();

    // 4e. Round 3 Scenario
    await expect(page.getByText('Vòng 3 · Tình huống thực tế')).toBeVisible();
    await page
      .getByRole('button', { name: 'It is an intentional trade-off for simpler deployment.' })
      .click();
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();

    // 4f. Round 4 Word Tiles
    await expect(page.getByText('Vòng 4 · Sắp xếp câu')).toBeVisible();
    await expect(page.locator('input[type="text"]')).toHaveCount(0);
    const tileBank = page.getByRole('group', { name: 'Ngân hàng từ' });
    for (const token of SESSION_FIXTURE.rounds.round4_word_tiles[0].expected_tiles) {
      await tileBank.getByRole('button', { name: token, exact: true }).click();
    }
    await page.getByRole('button', { name: 'Kiểm tra câu' }).click();
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();

    // 4g. Mistake Review (`round: 5`)
    await expect(page.getByText('Ôn lại lỗi sai')).toBeVisible();
    await expect(page.getByText('Ôn lại · Nhận diện EN → VI')).toBeVisible();
    await page.getByRole('button', { name: 'thương lượng lại phạm vi' }).click();
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();

    // 5. Sprint Summary & Go Home
    await expect(page.getByText('Tổng kết phiên học')).toBeVisible();
    await expect
      .poll(() => recordedAnswers.some((a) => a.round === 5 && a.is_correct === true))
      .toBe(true);
    expect(completeCalls).toBe(1);
    await expect(page.getByText('145')).toBeVisible();
    await expect(page.getByText('90%')).toBeVisible();
    await expect(page.getByText('8 ngày')).toBeVisible();
    await expect(page.getByText('Mới → Chớm nhớ')).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await expect(page.locator('nav[aria-label="Điều hướng chính"]')).toBeVisible();
    await expect(page.getByText('Đã hoàn thành hôm nay')).toBeVisible();

    // 6. Navigate to `Kho từ` (filter by Box) & `Tiến độ` (verify Leitner bars & Sync button)
    const nav = page.locator('nav[aria-label="Điều hướng chính"]');
    await nav.getByRole('button', { name: 'Kho từ' }).click();
    await expect(page.getByRole('heading', { name: /Kho từ/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'push back on' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'bottleneck' })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const boxGroup = page.getByRole('group', { name: /Lọc theo bậc trí nhớ/i });
    await boxGroup.getByRole('button', { name: /5 · Thành thạo/i }).click();
    await expect(page.getByRole('heading', { name: 'bottleneck' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'push back on' })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    await nav.getByRole('button', { name: 'Tiến độ' }).click();
    await expect(page.getByRole('heading', { name: /Tiến độ/i })).toBeVisible();
    const chartGroup = page.getByRole('group', { name: /Biểu đồ 6 bậc trí nhớ/i });
    for (const stage of ['Mới', 'Chớm nhớ', 'Quen mặt', 'Nhớ khá', 'Vững', 'Thành thạo']) {
      await expect(chartGroup.getByText(stage, { exact: true })).toBeVisible();
    }
    const syncBtn = page.getByRole('button', { name: /Sync Google Sheet/i });
    await expect(syncBtn).toBeVisible();
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/sync/trigger') && res.request().method() === 'POST'
      ),
      syncBtn.click(),
    ]);
    expect(syncCalls).toBe(1);
    await expect(syncBtn).toBeEnabled();

    await assertNoHorizontalOverflow(page);
    expect(pageErrors).toEqual([]);
  });
});
