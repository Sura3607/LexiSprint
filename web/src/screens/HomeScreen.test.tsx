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
});
