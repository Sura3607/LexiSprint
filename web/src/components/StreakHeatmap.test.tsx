import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StreakHeatmap } from './StreakHeatmap';

describe('StreakHeatmap', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders completed, frozen (ice-blue with snowflake marker), and missed cells, and prioritizes completed over frozen', () => {
    render(
      <StreakHeatmap
        localDate="2026-12-10"
        completedDates={['2026-12-10', '2026-12-08']}
        frozenDates={['2026-12-09', '2026-12-08']}
        weeks={4}
      />
    );

    const todayBtn = screen.getByRole('button', {
      name: '2026-12-10 — Đã hoàn thành Sprint',
    });
    expect(todayBtn).toHaveAttribute('data-status', 'completed');

    // Completed beats frozen when a date appears in both lists
    const bothBtn = screen.getByRole('button', {
      name: '2026-12-08 — Đã hoàn thành Sprint',
    });
    expect(bothBtn).toHaveAttribute('data-status', 'completed');
    expect(screen.queryByTestId('freeze-marker-2026-12-08')).not.toBeInTheDocument();

    // Frozen-only day renders ice-blue gradient, snowflake marker, and frozen aria-label
    const frozenBtn = screen.getByRole('button', {
      name: '2026-12-09 — Đã giữ chuỗi ❄️',
    });
    expect(frozenBtn).toHaveAttribute('data-status', 'frozen');
    expect(frozenBtn.className).toContain('from-[#E0F2FE]');
    expect(screen.getByTestId('freeze-marker-2026-12-09')).toBeInTheDocument();

    // Legend includes frozen swatch
    expect(screen.getByTestId('heatmap-legend-frozen')).toBeInTheDocument();
    expect(screen.getByText('Giữ chuỗi')).toBeInTheDocument();

    // Selecting the frozen day displays "Đã giữ chuỗi ❄️" badge
    fireEvent.click(frozenBtn);
    expect(screen.getByText('Đã giữ chuỗi ❄️')).toBeInTheDocument();
  });

  it('renders without frozen cells when frozenDates is omitted', () => {
    render(
      <StreakHeatmap
        localDate="2026-12-10"
        completedDates={['2026-12-10']}
        weeks={4}
      />
    );

    expect(screen.getByText('1 ngày đã học')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-status="frozen"]')).toHaveLength(0);
    expect(
      screen.getByRole('button', { name: '2026-12-09 — Chưa học' })
    ).toHaveAttribute('data-status', 'missed');
  });
});
