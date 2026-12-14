import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NavChrome } from '../components/NavChrome';
import type { StatsSummary } from '../lib/api';
import { HomeScreen } from './HomeScreen';

const sampleStats: StatsSummary = {
  local_date: '2026-12-10',
  current_streak: 7,
  longest_streak: 14,
  completed_today: false,
  due_counts: {
    new: 3,
    unmastered: 5,
    retention_check: 2,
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
  last_sync: null,
};

describe('HomeScreen & NavChrome', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders radial count, 3 queue pills, streak, box distribution, and triggers onStartSprint', () => {
    const onStartSprint = vi.fn();
    const onTriggerSync = vi.fn();

    render(
      <HomeScreen
        stats={sampleStats}
        loading={false}
        onStartSprint={onStartSprint}
        onTriggerSync={onTriggerSync}
      />
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('LexiSprint');
    expect(screen.getByText('10 từ')).toBeInTheDocument();
    expect(screen.getByText('3 mới')).toBeInTheDocument();
    expect(screen.getByText('5 ôn')).toBeInTheDocument();
    expect(screen.getByText('2 chống quên')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText(/14/)).toBeInTheDocument();

    for (const stage of ['Mới', 'Chớm nhớ', 'Quen mặt', 'Nhớ khá', 'Vững', 'Thành thạo']) {
      expect(screen.getAllByText(stage).length).toBeGreaterThan(0);
    }

    const startBtn = screen.getByRole('button', { name: /Bắt đầu ngay/i });
    expect(startBtn).toBeEnabled();
    expect(startBtn.className).toContain('min-h-[52px]');

    fireEvent.click(startBtn);
    expect(onStartSprint).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /Sync Google Sheet/i })).not.toBeInTheDocument();
  });

  it('disables CTA and shows Sync Google Sheet button when total_words < 4', () => {
    const onStartSprint = vi.fn();
    const onTriggerSync = vi.fn();

    const lowWordStats: StatsSummary = {
      ...sampleStats,
      due_counts: {
        new: 2,
        unmastered: 0,
        retention_check: 0,
        total_words: 2,
      },
    };

    render(
      <HomeScreen
        stats={lowWordStats}
        loading={false}
        onStartSprint={onStartSprint}
        onTriggerSync={onTriggerSync}
      />
    );

    const startBtn = screen.getByRole('button', { name: /Bắt đầu ngay/i });
    expect(startBtn).toBeDisabled();
    expect(screen.getByText(/ít nhất 4 từ/i)).toBeInTheDocument();

    const syncBtn = screen.getByRole('button', { name: /Sync Google Sheet/i });
    expect(syncBtn.className).toContain('min-h-[48px]');
    fireEvent.click(syncBtn);
    expect(onTriggerSync).toHaveBeenCalledTimes(1);
    expect(onStartSprint).not.toHaveBeenCalled();
  });

  it('shows completed today indicator when completed_today is true', () => {
    render(
      <HomeScreen
        stats={{ ...sampleStats, completed_today: true }}
        loading={false}
        onStartSprint={vi.fn()}
        onTriggerSync={vi.fn()}
      />
    );

    expect(screen.getByText(/Đã hoàn thành hôm nay/i)).toBeInTheDocument();
  });

  it('NavChrome hides completely when hidden={true} and renders mobile, tablet, and desktop layouts', () => {
    const onSelect = vi.fn();
    const { container, rerender } = render(
      <NavChrome activeTab="today" onSelect={onSelect} hidden={true} deviceMode="desktop" />
    );

    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();

    rerender(
      <NavChrome activeTab="today" onSelect={onSelect} hidden={false} deviceMode="desktop" />
    );

    const desktopNav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    expect(desktopNav).toBeInTheDocument();
    expect(desktopNav.className).toContain('top-5');
    expect(desktopNav.className).not.toContain('1200px');

    const todayBtn = screen.getByRole('button', { name: 'Hôm nay' });
    const wordsBtn = screen.getByRole('button', { name: 'Kho từ' });
    const progressBtn = screen.getByRole('button', { name: 'Tiến độ' });

    expect(todayBtn).toHaveAttribute('aria-current', 'page');
    expect(wordsBtn).not.toHaveAttribute('aria-current');
    expect(progressBtn).not.toHaveAttribute('aria-current');

    for (const btn of [todayBtn, wordsBtn, progressBtn]) {
      expect(btn.className).toContain('min-h-[48px]');
      expect(btn.className).toContain('min-w-[48px]');
    }

    fireEvent.click(wordsBtn);
    expect(onSelect).toHaveBeenCalledWith('words');

    fireEvent.click(progressBtn);
    expect(onSelect).toHaveBeenCalledWith('progress');

    rerender(
      <NavChrome activeTab="words" onSelect={onSelect} hidden={false} deviceMode="tablet" />
    );
    const tabletNav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    expect(tabletNav.className).toContain('w-[68px]');
    expect(tabletNav.className).toContain('rounded-[28px]');
    expect(tabletNav.className).toContain('left-4');
    expect(screen.getByText('Hôm nay').className).toContain('sr-only');
    expect(screen.getByRole('button', { name: 'Kho từ' })).toHaveAttribute(
      'aria-current',
      'page'
    );

    rerender(
      <NavChrome activeTab="progress" onSelect={onSelect} hidden={false} deviceMode="mobile" />
    );
    const mobileNav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    expect(mobileNav.className).toContain('bottom-[max(16px,env(safe-area-inset-bottom))]');
    expect(screen.getByText('Tiến độ').className).not.toContain('sr-only');
    expect(screen.getByRole('button', { name: 'Tiến độ' })).toHaveAttribute(
      'aria-current',
      'page'
    );
  });

  it('honors prefers-reduced-motion on progress ring, Leitner bars, and sync spinner', () => {
    const { container } = render(
      <HomeScreen
        stats={{
          ...sampleStats,
          due_counts: { ...sampleStats.due_counts, total_words: 2 },
        }}
        loading={false}
        syncing={true}
        onStartSprint={vi.fn()}
        onTriggerSync={vi.fn()}
      />
    );

    const animatedCircle = container.querySelector('circle[stroke-dashoffset]');
    expect(animatedCircle?.getAttribute('class')).toContain('motion-reduce:transition-none');

    const spinIcon = container.querySelector('svg.animate-spin');
    expect(spinIcon?.getAttribute('class')).toContain('motion-reduce:animate-none');

    const barFills = container.querySelectorAll('[data-testid^="mastery-bar-"]');
    expect(barFills.length).toBe(6);
    for (const bar of barFills) {
      expect(bar.className).toContain('motion-reduce:transition-none');
    }
  });

  it('renders desktop Bento Grid with 4-round stepper, estimated time, MasteryChart, and 4-week StreakHeatmap', () => {
    const onStartSprint = vi.fn();
    const onInspectStage = vi.fn();
    const statsWithDates: StatsSummary = {
      ...sampleStats,
      completed_dates: ['2026-12-08', '2026-12-09', '2026-12-10'],
    };

    const { container } = render(
      <HomeScreen
        stats={statsWithDates}
        loading={false}
        onStartSprint={onStartSprint}
        onTriggerSync={vi.fn()}
        onInspectStage={onInspectStage}
        deviceMode="desktop"
      />
    );

    const desktopRoot = screen.getByTestId('home-desktop-layout');
    expect(desktopRoot).toBeInTheDocument();
    expect(desktopRoot.className).toContain('max-w-[1040px]');

    for (const step of ['Nhận diện', 'Điền từ', 'Tình huống', 'Ghép câu']) {
      expect(screen.getByText(step)).toBeInTheDocument();
    }
    expect(screen.getByText('~3–5 phút')).toBeInTheDocument();
    expect(screen.getByText('4 tuần gần nhất')).toBeInTheDocument();

    for (const stage of ['Mới', 'Chớm nhớ', 'Quen mặt', 'Nhớ khá', 'Vững', 'Thành thạo']) {
      expect(screen.getAllByText(stage).length).toBeGreaterThan(0);
    }

    const heatmapGrid = screen.getByRole('grid', {
      name: /Lịch nhiệt chuỗi ngày học/i,
    });
    const dayButtons = heatmapGrid.querySelectorAll('button');
    expect(dayButtons).toHaveLength(28);

    // Non-compact MasteryChart on desktop uses h-[104px]
    expect(container.querySelector('.h-\\[104px\\]')).toBeInTheDocument();

    const startBtn = screen.getByRole('button', { name: /Bắt đầu ngay/i });
    expect(startBtn).toBeEnabled();
    expect(startBtn.className).toContain('min-h-[52px]');
    fireEvent.click(startBtn);
    expect(onStartSprint).toHaveBeenCalledTimes(1);
  });

  it('renders mobile compact vertical stack without heatmap', () => {
    const { container } = render(
      <HomeScreen
        stats={sampleStats}
        loading={false}
        onStartSprint={vi.fn()}
        onTriggerSync={vi.fn()}
        deviceMode="mobile"
      />
    );

    expect(screen.getByTestId('home-mobile-layout')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Bắt đầu ngay/i })).toBeEnabled();
    expect(screen.getByText('Chuỗi ngày học')).toBeInTheDocument();
    for (const stage of ['Mới', 'Chớm nhớ', 'Quen mặt', 'Nhớ khá', 'Vững', 'Thành thạo']) {
      expect(screen.getAllByText(stage).length).toBeGreaterThan(0);
    }
    expect(container.querySelector('.h-\\[76px\\]')).toBeInTheDocument();
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
  });

  it('renders tablet balanced layout with disabled CTA and clickable Sync when total_words < 4', () => {
    const onStartSprint = vi.fn();
    const onTriggerSync = vi.fn();

    render(
      <HomeScreen
        stats={{
          ...sampleStats,
          due_counts: {
            new: 2,
            unmastered: 0,
            retention_check: 0,
            total_words: 2,
          },
        }}
        loading={false}
        onStartSprint={onStartSprint}
        onTriggerSync={onTriggerSync}
        deviceMode="tablet"
      />
    );

    const tabletRoot = screen.getByTestId('home-tablet-layout');
    expect(tabletRoot).toBeInTheDocument();
    expect(tabletRoot.className).toContain('max-w-[920px]');
    const tabletBottomGrid = tabletRoot.lastElementChild;
    expect(tabletBottomGrid?.className).toContain('grid-cols-1');
    expect(tabletBottomGrid?.className).toContain('lg:grid-cols-2');

    const startBtn = screen.getByRole('button', { name: /Bắt đầu ngay/i });
    expect(startBtn).toBeDisabled();

    const syncBtn = screen.getByRole('button', { name: /Sync Google Sheet/i });
    expect(syncBtn.className).toContain('min-h-[48px]');
    fireEvent.click(syncBtn);
    expect(onTriggerSync).toHaveBeenCalledTimes(1);
    expect(onStartSprint).not.toHaveBeenCalled();
  });

  it('omits freeze pill and recent-freeze notice when freeze fields are absent, and renders them when present', () => {
    const { rerender } = render(
      <HomeScreen
        stats={sampleStats}
        loading={false}
        onStartSprint={vi.fn()}
        onTriggerSync={vi.fn()}
        deviceMode="desktop"
      />
    );

    expect(screen.queryByTestId('streak-freeze-pill')).not.toBeInTheDocument();
    expect(screen.queryByTestId('recent-freeze-notice')).not.toBeInTheDocument();

    const statsWithFreeze: StatsSummary = {
      ...sampleStats,
      streak_freezes: 1,
      max_streak_freezes: 2,
      frozen_dates: ['2026-12-09'],
      recent_freeze_date: '2026-12-09',
      completed_dates: ['2026-12-08', '2026-12-10'],
    };

    rerender(
      <HomeScreen
        stats={statsWithFreeze}
        loading={false}
        onStartSprint={vi.fn()}
        onTriggerSync={vi.fn()}
        deviceMode="desktop"
      />
    );

    expect(screen.getByTestId('streak-freeze-pill')).toHaveTextContent(
      '❄️ 1/2 thẻ giữ chuỗi'
    );
    expect(screen.getByTestId('recent-freeze-notice')).toHaveTextContent(
      'Đã tự động dùng 1 thẻ giữ chuỗi cho hôm qua'
    );
    expect(
      screen.getByRole('button', { name: '2026-12-09 — Đã giữ chuỗi ❄️' })
    ).toBeInTheDocument();

    // Mobile layout also displays freeze pill and recent notice
    rerender(
      <HomeScreen
        stats={statsWithFreeze}
        loading={false}
        onStartSprint={vi.fn()}
        onTriggerSync={vi.fn()}
        deviceMode="mobile"
      />
    );

    expect(screen.getByTestId('streak-freeze-pill')).toHaveTextContent(
      '❄️ 1/2 thẻ giữ chuỗi'
    );
    expect(screen.getByTestId('recent-freeze-notice')).toHaveTextContent(
      'Đã tự động dùng 1 thẻ giữ chuỗi cho hôm qua'
    );

    // Zero freezes with max_streak_freezes present and empty recent_freeze_date hides notice
    rerender(
      <HomeScreen
        stats={{
          ...sampleStats,
          streak_freezes: 0,
          max_streak_freezes: 2,
          frozen_dates: [],
          recent_freeze_date: '',
        }}
        loading={false}
        onStartSprint={vi.fn()}
        onTriggerSync={vi.fn()}
        deviceMode="tablet"
      />
    );

    expect(screen.getByTestId('streak-freeze-pill')).toHaveTextContent(
      '❄️ 0/2 thẻ giữ chuỗi'
    );
    expect(screen.queryByTestId('recent-freeze-notice')).not.toBeInTheDocument();
  });

  it.each(['desktop', 'tablet', 'mobile'] as const)(
    'uses sprint_plan counts, dynamic time, ring ratio, and tappable pace pill on %s (never showing 108 new words on Day 1)',
    (mode) => {
      const onOpenSettings = vi.fn();
      const day1LowStats: StatsSummary = {
        ...sampleStats,
        due_counts: {
          new: 108,
          unmastered: 0,
          retention_check: 0,
          total_words: 108,
        },
        sprint_plan: {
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
      };

      const { container } = render(
        <HomeScreen
          stats={day1LowStats}
          loading={false}
          onStartSprint={vi.fn()}
          onTriggerSync={vi.fn()}
          onOpenSettings={onOpenSettings}
          deviceMode={mode}
        />
      );

      expect(screen.getByText('3 từ')).toBeInTheDocument();
      expect(screen.queryByText('108 từ')).not.toBeInTheDocument();
      expect(screen.queryByText('108 mới')).not.toBeInTheDocument();
      expect(screen.getByText('3 mới')).toBeInTheDocument();
      expect(screen.getByText('0 ôn')).toBeInTheDocument();
      expect(screen.getByText('0 chống quên')).toBeInTheDocument();
      expect(screen.getByText('~2–3 phút')).toBeInTheDocument();

      const pacePill = screen.getByRole('button', { name: /Mức:\s*Nhẹ/i });
      expect(pacePill).toBeInTheDocument();
      expect(pacePill.className).toContain('min-h-[48px]');
      fireEvent.click(pacePill);
      expect(onOpenSettings).toHaveBeenCalledTimes(1);

      // Ring ratio = planned_total / (new_limit + review_limit + retention_limit) = 3 / 9 = 1/3
      const expectedCircumference = 2 * Math.PI * 54;
      const expectedOffset = expectedCircumference * (1 - 3 / 9);
      const progressCircle = container.querySelector('circle[stroke-dashoffset]');
      const actualOffset = Number(progressCircle?.getAttribute('stroke-dashoffset'));
      expect(actualOffset).toBeCloseTo(expectedOffset, 2);
    }
  );
});
