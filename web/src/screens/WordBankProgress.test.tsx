import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StatsSummary, WordItem, WordListResponse } from '../lib/api';
import { ProgressScreen } from './ProgressScreen';
import { WordBankScreen } from './WordBankScreen';

const sampleWords: WordItem[] = [
  {
    id: 1,
    term: 'push back on',
    phonetic: '/pʊʃ bæk ɒn/',
    part_of_speech: 'phrasal verb',
    cefr_level: 'B2',
    category: 'workplace',
    meaning_vi: 'thương lượng giảm bớt / phản hồi lại yêu cầu',
    example_en: 'We should push back on the scope before committing.',
    example_vi: 'Chúng ta nên thương lượng lại phạm vi trước khi chốt.',
    note_vi: 'Dùng lịch sự hơn reject.',
    box: 1,
    next_review_at: '2026-12-11',
    last_reviewed_at: '2026-12-10 09:00:00',
    correct_count: 1,
    mistake_count: 0,
  },
  {
    id: 2,
    term: 'trade-off',
    phonetic: '/ˈtreɪd.ɒf/',
    part_of_speech: 'noun',
    cefr_level: 'B2',
    category: 'developer',
    meaning_vi: 'sự đánh đổi',
    example_en: 'Every architecture decision has a trade-off.',
    example_vi: 'Mọi quyết định kiến trúc đều có sự đánh đổi.',
    note_vi: '',
    box: 3,
    next_review_at: '2026-12-17',
    last_reviewed_at: '2026-12-10 09:05:00',
    correct_count: 3,
    mistake_count: 0,
  },
];

const sampleStats: StatsSummary = {
  local_date: '2026-12-10',
  current_streak: 7,
  longest_streak: 14,
  completed_today: true,
  due_counts: {
    new: 0,
    unmastered: 0,
    retention_check: 0,
    total_words: 124,
  },
  box_distribution: {
    '0': 18,
    '1': 22,
    '2': 30,
    '3': 25,
    '4': 19,
    '5': 10,
  },
  last_sync: {
    status: 'success',
    finished_at: '2026-12-10T06:00:00+07:00',
    rows_inserted: 5,
    rows_updated: 1,
    rows_skipped: 0,
    error_message: '',
  },
};

function makeListResponse(words: WordItem[]): WordListResponse {
  return {
    words,
    total: words.length,
    limit: 24,
    offset: 0,
  };
}

describe('WordBankScreen', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('fetches initial words, renders glass word cards, and toggles Mẹo nhớ', async () => {
    const listWordsFn = vi.fn().mockResolvedValue(makeListResponse(sampleWords));
    const onTriggerSync = vi.fn();

    render(
      <WordBankScreen
        onTriggerSync={onTriggerSync}
        listWordsFn={listWordsFn}
      />
    );

    await waitFor(() => {
      expect(listWordsFn).toHaveBeenCalledWith({
        box: undefined,
        category: '',
        limit: 24,
      });
    });

    expect(await screen.findByText('push back on')).toBeInTheDocument();
    expect(screen.getByText('/pʊʃ bæk ɒn/')).toBeInTheDocument();
    expect(screen.getByText('phrasal verb')).toBeInTheDocument();
    expect(screen.getByText('thương lượng giảm bớt / phản hồi lại yêu cầu')).toBeInTheDocument();
    expect(
      screen.getByText('We should push back on the scope before committing.')
    ).toBeInTheDocument();

    // AudioButton (1.0x)
    expect(
      screen.getByRole('button', { name: 'Phát âm "push back on"' })
    ).toBeInTheDocument();

    // Collapsible NoteDrawer only shown for non-empty note_vi (1 out of 2 words)
    const noteToggles = screen.getAllByRole('button', { name: /Mẹo nhớ/i });
    expect(noteToggles).toHaveLength(1);
    expect(screen.queryByText('Dùng lịch sự hơn reject.')).not.toBeInTheDocument();

    fireEvent.click(noteToggles[0]);
    expect(screen.getByText('Dùng lịch sự hơn reject.')).toBeInTheDocument();
  });

  it('filters by Box and Category tap chips and refreshes on syncVersion change', async () => {
    const listWordsFn = vi
      .fn()
      .mockResolvedValueOnce(makeListResponse(sampleWords))
      .mockResolvedValueOnce(makeListResponse([sampleWords[0]]))
      .mockResolvedValueOnce(makeListResponse([sampleWords[1]]))
      .mockResolvedValueOnce(makeListResponse([sampleWords[1]]));

    const onTriggerSync = vi.fn();

    const { rerender } = render(
      <WordBankScreen
        syncVersion={0}
        onTriggerSync={onTriggerSync}
        listWordsFn={listWordsFn}
      />
    );

    await screen.findByText('push back on');

    const boxGroup = screen.getByRole('group', { name: /Lọc theo bậc trí nhớ/i });
    const categoryGroup = screen.getByRole('group', { name: /Lọc theo chủ đề/i });

    const b1Chip = within(boxGroup).getByRole('button', { name: /1 · Chớm nhớ/i });
    expect(b1Chip.className).toContain('min-h-[48px]');
    expect(b1Chip.className).toContain('min-w-[48px]');

    fireEvent.click(b1Chip);

    await waitFor(() => {
      expect(listWordsFn).toHaveBeenLastCalledWith({
        box: 1,
        category: '',
        limit: 24,
      });
    });
    expect(b1Chip).toHaveAttribute('aria-pressed', 'true');

    const devChip = within(categoryGroup).getByRole('button', { name: 'developer' });
    expect(devChip.className).toContain('min-h-[48px]');
    expect(devChip.className).toContain('min-w-[48px]');

    fireEvent.click(devChip);

    await waitFor(() => {
      expect(listWordsFn).toHaveBeenLastCalledWith({
        box: 1,
        category: 'developer',
        limit: 24,
      });
    });
    expect(devChip).toHaveAttribute('aria-pressed', 'true');

    // Manual Sync button triggers callback
    const syncBtn = screen.getByRole('button', { name: /Sync Google Sheet/i });
    expect(syncBtn.className).toContain('min-h-[48px]');
    fireEvent.click(syncBtn);
    expect(onTriggerSync).toHaveBeenCalledTimes(1);

    // Syncing spinner respects reduced motion
    rerender(
      <WordBankScreen
        syncing={true}
        syncVersion={1}
        onTriggerSync={onTriggerSync}
        listWordsFn={listWordsFn}
      />
    );

    await waitFor(() => {
      expect(listWordsFn).toHaveBeenCalledTimes(4);
    });
    const spinSvg = document.querySelector('svg.animate-spin');
    expect(spinSvg?.getAttribute('class')).toContain('motion-reduce:animate-none');
  });

  it('displays syncError in a role="alert" banner when sync fails', async () => {
    const listWordsFn = vi.fn().mockResolvedValue(makeListResponse(sampleWords));

    render(
      <WordBankScreen
        syncError="Google Sheets sync is not configured"
        onTriggerSync={vi.fn()}
        listWordsFn={listWordsFn}
      />
    );

    expect(await screen.findByText('push back on')).toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Google Sheets sync is not configured');
  });

  it('supports load-more pagination with deduplication when words.length < total', async () => {
    const listWordsFn = vi
      .fn()
      .mockResolvedValueOnce({
        words: [sampleWords[0]],
        total: 2,
        limit: 24,
        offset: 0,
      })
      .mockResolvedValueOnce({
        words: [sampleWords[0], sampleWords[1]],
        total: 2,
        limit: 24,
        offset: 1,
      });

    render(
      <WordBankScreen
        onTriggerSync={vi.fn()}
        listWordsFn={listWordsFn}
      />
    );

    expect(await screen.findByText('push back on')).toBeInTheDocument();
    expect(screen.getByText('Hiển thị 1/2 từ')).toBeInTheDocument();

    const loadMoreBtn = screen.getByRole('button', { name: /Tải thêm/i });
    expect(loadMoreBtn.className).toContain('min-h-[48px]');

    fireEvent.click(loadMoreBtn);

    await waitFor(() => {
      expect(listWordsFn).toHaveBeenLastCalledWith({
        box: undefined,
        category: '',
        limit: 24,
        offset: 1,
      });
    });

    expect(await screen.findByText('trade-off')).toBeInTheDocument();
    expect(screen.getAllByText('push back on')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Tải thêm/i })).not.toBeInTheDocument();
  });

  it('clears stale rows when a filter fetch fails', async () => {
    const listWordsFn = vi
      .fn()
      .mockResolvedValueOnce(makeListResponse(sampleWords))
      .mockRejectedValueOnce(new Error('Network down'));

    render(
      <WordBankScreen
        onTriggerSync={vi.fn()}
        listWordsFn={listWordsFn}
      />
    );

    expect(await screen.findByText('push back on')).toBeInTheDocument();

    const boxGroup = screen.getByRole('group', { name: /Lọc theo bậc trí nhớ/i });
    fireEvent.click(within(boxGroup).getByRole('button', { name: /1 · Chớm nhớ/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Network down');
    expect(screen.queryByText('push back on')).not.toBeInTheDocument();
    expect(screen.queryByText('trade-off')).not.toBeInTheDocument();
  });

  it('renders a 2-column grid on desktop and a vertical stack on mobile/tablet', async () => {
    const listWordsFn = vi.fn().mockResolvedValue(makeListResponse(sampleWords));

    const { rerender } = render(
      <WordBankScreen
        deviceMode="desktop"
        onTriggerSync={vi.fn()}
        listWordsFn={listWordsFn}
      />
    );

    expect(await screen.findByText('push back on')).toBeInTheDocument();
    const section = screen.getByRole('region', { name: /Kho từ/i });
    expect(section.className).toContain('max-w-[1040px]');

    const desktopList = screen.getByRole('list');
    expect(desktopList.className).toContain('grid-cols-2');
    expect(desktopList.className).not.toContain('flex-col');

    rerender(
      <WordBankScreen
        deviceMode="tablet"
        onTriggerSync={vi.fn()}
        listWordsFn={listWordsFn}
      />
    );

    expect(section.className).toContain('max-w-[920px]');
    expect(screen.getByRole('list').className).toContain('flex-col');

    rerender(
      <WordBankScreen
        deviceMode="mobile"
        onTriggerSync={vi.fn()}
        listWordsFn={listWordsFn}
      />
    );

    expect(section.className).not.toContain('max-w-[1040px]');
    expect(section.className).not.toContain('max-w-[920px]');
    const mobileList = screen.getByRole('list');
    expect(mobileList.className).toContain('flex-col');
    expect(mobileList.className).not.toContain('grid-cols-2');
  });

  it('honors initialBox by pre-selecting the stage chip and filtering initial fetch', async () => {
    const listWordsFn = vi.fn().mockResolvedValue(makeListResponse([sampleWords[0]]));

    render(
      <WordBankScreen
        initialBox={1}
        onTriggerSync={vi.fn()}
        listWordsFn={listWordsFn}
      />
    );

    await waitFor(() => {
      expect(listWordsFn).toHaveBeenCalledWith({
        box: 1,
        category: '',
        limit: 24,
      });
    });

    const boxGroup = screen.getByRole('group', { name: /Lọc theo bậc trí nhớ/i });
    const b1Chip = within(boxGroup).getByRole('button', { name: /1 · Chớm nhớ/i });
    expect(b1Chip).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('ProgressScreen', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders streak cards, today completion badge, B0-B5 bars, and last sync info', () => {
    const onTriggerSync = vi.fn();
    const onInspectStage = vi.fn();
    const { container } = render(
      <ProgressScreen
        stats={{ ...sampleStats, completed_dates: ['2026-12-10', '2026-12-09'] }}
        loading={false}
        onTriggerSync={onTriggerSync}
        onInspectStage={onInspectStage}
      />
    );

    expect(screen.getAllByText('7').length).toBeGreaterThan(0);
    expect(screen.getByText('14')).toBeInTheDocument();
    expect(screen.getByText(/Đã hoàn thành hôm nay/i)).toBeInTheDocument();

    for (const stage of ['Mới', 'Chớm nhớ', 'Quen mặt', 'Nhớ khá', 'Vững', 'Thành thạo']) {
      expect(screen.getAllByText(stage).length).toBeGreaterThan(0);
    }

    const barFills = container.querySelectorAll('[data-testid^="mastery-bar-"]');
    expect(barFills).toHaveLength(6);
    for (const bar of barFills) {
      expect(bar.className).toContain('motion-reduce:transition-none');
    }

    // Interactive MasteryChart: tap stage 1 column and click drill-down CTA
    fireEvent.click(screen.getByRole('button', { name: /Chớm nhớ: 22 từ/i }));
    fireEvent.click(screen.getByRole('button', { name: /Xem 22 từ ở bậc này/i }));
    expect(onInspectStage).toHaveBeenCalledWith(1);

    // Interactive 7-week StreakHeatmap renders 49 day cells
    const heatmapGrid = screen.getByRole('grid', { name: /Lịch nhiệt/i });
    expect(within(heatmapGrid).getAllByRole('button')).toHaveLength(49);

    expect(screen.getByText(/success/i)).toBeInTheDocument();
    expect(screen.queryByText(/2026-12-10T06:00:00\+07:00/)).not.toBeInTheDocument();
    const syncTime = screen.getByTestId('last-sync-time');
    expect(syncTime.textContent?.trim()).not.toBe('');
    expect(syncTime.textContent).not.toContain('T06:00:00');
    const insertedRow = screen.getByText(/Thêm mới:/i);
    expect(insertedRow).toHaveTextContent('Thêm mới: 5');

    const syncBtn = screen.getByRole('button', { name: /Sync Google Sheet/i });
    expect(syncBtn.className).toContain('min-h-[48px]');
    fireEvent.click(syncBtn);
    expect(onTriggerSync).toHaveBeenCalledTimes(1);
  });

  it('renders empty state when last_sync is null and shows error_message when failed', () => {
    const { rerender } = render(
      <ProgressScreen
        stats={{ ...sampleStats, completed_today: false, last_sync: null }}
        loading={false}
        onTriggerSync={vi.fn()}
      />
    );

    expect(screen.getByText(/Chưa hoàn thành hôm nay/i)).toBeInTheDocument();
    expect(screen.getByText(/Chưa có lần đồng bộ nào/i)).toBeInTheDocument();

    rerender(
      <ProgressScreen
        stats={{
          ...sampleStats,
          last_sync: {
            status: 'failed',
            finished_at: '2026-12-10T07:00:00+07:00',
            rows_inserted: 0,
            rows_updated: 0,
            rows_skipped: 0,
            error_message: 'Google Sheets timeout',
          },
        }}
        loading={false}
        syncing={true}
        onTriggerSync={vi.fn()}
      />
    );

    expect(screen.getByText(/failed/i)).toBeInTheDocument();
    expect(screen.getByText('Google Sheets timeout')).toBeInTheDocument();
    const spinSvg = document.querySelector('svg.animate-spin');
    expect(spinSvg?.getAttribute('class')).toContain('motion-reduce:animate-none');
  });

  it('renders MasteryChart and StreakHeatmap side-by-side on desktop/tablet and stacked on mobile', () => {
    const { rerender } = render(
      <ProgressScreen
        deviceMode="desktop"
        stats={{ ...sampleStats, completed_dates: ['2026-12-10'] }}
        loading={false}
        onTriggerSync={vi.fn()}
      />
    );

    const section = screen.getByRole('region', { name: /Tiến độ/i });
    expect(section.className).toContain('max-w-[1040px]');

    const chartsGrid = screen.getByTestId('progress-charts-grid');
    expect(chartsGrid.className).toContain('grid-cols-2');
    expect(chartsGrid.className).not.toContain('flex-col');
    expect(within(chartsGrid).getByText(/Hành trình trí nhớ/i)).toBeInTheDocument();
    expect(within(chartsGrid).getByText(/Lịch luyện tập 7 tuần/i)).toBeInTheDocument();

    rerender(
      <ProgressScreen
        deviceMode="tablet"
        stats={{ ...sampleStats, completed_dates: ['2026-12-10'] }}
        loading={false}
        onTriggerSync={vi.fn()}
      />
    );

    expect(section.className).toContain('max-w-[920px]');
    const tabletCharts = screen.getByTestId('progress-charts-grid');
    expect(tabletCharts.className).toContain('grid-cols-1');
    expect(tabletCharts.className).toContain('lg:grid-cols-2');

    rerender(
      <ProgressScreen
        deviceMode="mobile"
        stats={{ ...sampleStats, completed_dates: ['2026-12-10'] }}
        loading={false}
        onTriggerSync={vi.fn()}
      />
    );

    expect(section.className).not.toContain('max-w-[1040px]');
    expect(section.className).not.toContain('max-w-[920px]');
    const mobileCharts = screen.getByTestId('progress-charts-grid');
    expect(mobileCharts.className).toContain('flex-col');
    expect(mobileCharts.className).not.toContain('grid-cols-2');
    expect(mobileCharts.querySelector('.h-\\[76px\\]')).toBeInTheDocument();
  });

  it('formats last_sync timestamp instead of showing raw ISO string, and keeps MasteryChart labels non-truncated with 48px inspect button', () => {
    render(
      <ProgressScreen
        deviceMode="tablet"
        stats={{
          ...sampleStats,
          last_sync: {
            status: 'success',
            finished_at: '2026-12-13T15:33:29Z',
            rows_inserted: 10,
            rows_updated: 0,
            rows_skipped: 0,
            error_message: '',
          },
        }}
        loading={false}
        onTriggerSync={vi.fn()}
        onInspectStage={vi.fn()}
      />
    );

    expect(screen.queryByText('2026-12-13T15:33:29Z')).not.toBeInTheDocument();
    const stageLabel = screen.getAllByText('Thành thạo')[0];
    expect(stageLabel.className).not.toContain('truncate');
    expect(stageLabel.className).toContain('break-words');
    const inspectBtn = screen.getByRole('button', { name: /Xem \d+ từ ở bậc này/i });
    expect(inspectBtn.className).toContain('min-h-[48px]');
  });

  it('omits freeze pill and notice when absent, and renders freeze pill, recent notice, and frozen heatmap cells when present', () => {
    const { rerender } = render(
      <ProgressScreen
        stats={sampleStats}
        loading={false}
        onTriggerSync={vi.fn()}
      />
    );

    expect(screen.queryByTestId('progress-freeze-pill')).not.toBeInTheDocument();
    expect(screen.queryByTestId('recent-freeze-notice')).not.toBeInTheDocument();

    rerender(
      <ProgressScreen
        stats={{
          ...sampleStats,
          streak_freezes: 2,
          max_streak_freezes: 2,
          frozen_dates: ['2026-12-09'],
          recent_freeze_date: '2026-12-09',
          completed_dates: ['2026-12-08', '2026-12-10'],
        }}
        loading={false}
        onTriggerSync={vi.fn()}
      />
    );

    expect(screen.getByTestId('progress-freeze-pill')).toHaveTextContent(
      '❄️ 2/2 thẻ giữ chuỗi'
    );
    expect(screen.getByTestId('recent-freeze-notice')).toHaveTextContent(
      'Đã tự động dùng 1 thẻ giữ chuỗi cho hôm qua'
    );
    expect(
      screen.getByRole('button', { name: '2026-12-09 — Đã giữ chuỗi ❄️' })
    ).toBeInTheDocument();
  });
});
