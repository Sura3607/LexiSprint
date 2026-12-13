import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/cn';
import { SPRING_SNAPPY } from '../lib/motion';
import { SnowflakeIcon } from './Icons';

export interface StreakHeatmapProps {
  completedDates?: string[];
  frozenDates?: string[];
  localDate?: string;
  weeks?: number;
}

interface DayCell {
  date: string;
  completed: boolean;
  frozen: boolean;
  isToday: boolean;
}

function parseISODateUTC(iso: string): Date {
  const parts = iso.split('-').map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  }
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function formatISODateUTC(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function StreakHeatmap({
  completedDates = [],
  frozenDates = [],
  localDate,
  weeks = 7,
}: StreakHeatmapProps) {
  const { t } = useTranslation();

  const { days, activeCount, todayISO } = useMemo(() => {
    const endDate = parseISODateUTC(localDate ?? formatISODateUTC(new Date()));
    const todayStr = formatISODateUTC(endDate);
    const completedSet = new Set(completedDates);
    const frozenSet = new Set(frozenDates);
    const totalDays = Math.max(7, weeks * 7);
    const result: DayCell[] = [];

    for (let i = totalDays - 1; i >= 0; i--) {
      const d = new Date(endDate.getTime() - i * 86_400_000);
      const iso = formatISODateUTC(d);
      const completed = completedSet.has(iso);
      // Completed beats frozen when a date appears in both lists.
      const frozen = !completed && frozenSet.has(iso);
      result.push({
        date: iso,
        completed,
        frozen,
        isToday: iso === todayStr,
      });
    }

    const active = result.filter((c) => c.completed).length;
    return { days: result, activeCount: active, todayISO: todayStr };
  }, [completedDates, frozenDates, localDate, weeks]);

  const [selectedDate, setSelectedDate] = useState<string>(todayISO);
  const selectedCell =
    days.find((d) => d.date === selectedDate) ?? days[days.length - 1];

  const getStatusLabel = (cell: DayCell) =>
    cell.completed
      ? t('heatmap.completed')
      : cell.frozen
        ? t('heatmap.frozen')
        : t('heatmap.missed');

  return (
    <div className="flex flex-col gap-3.5" aria-label={t('heatmap.ariaLabel')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#475569] tabular-nums">
          {t('heatmap.activeDays', { count: activeCount })}
        </span>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
          <span>{t('heatmap.less')}</span>
          <span className="h-3 w-3 rounded-[4px] border border-white/85 bg-white/60" />
          <span
            data-testid="heatmap-legend-frozen"
            title={t('heatmap.frozen')}
            className="inline-flex h-3 w-3 items-center justify-center rounded-[4px] border border-cyan-300/80 bg-gradient-to-br from-[#E0F2FE] via-[#BAE6FD] to-[#7DD3FC] text-[#0369A1]"
          >
            <SnowflakeIcon size={8} />
          </span>
          <span>{t('heatmap.frozenLegend')}</span>
          <span className="h-3 w-3 rounded-[4px] bg-gradient-to-br from-[#38BDF8] to-[#007AFF] shadow-[0_2px_6px_rgba(0,122,255,0.35)]" />
          <span>{t('heatmap.more')}</span>
        </div>
      </div>

      <div
        role="grid"
        aria-label={t('heatmap.ariaLabel')}
        className="grid grid-cols-7 gap-1.5 sm:gap-2"
      >
        {days.map((cell) => {
          const isSelected = selectedCell?.date === cell.date;
          const status = cell.completed ? 'completed' : cell.frozen ? 'frozen' : 'missed';
          return (
            <motion.button
              key={cell.date}
              type="button"
              data-status={status}
              aria-pressed={isSelected}
              aria-label={`${cell.date} — ${getStatusLabel(cell)}`}
              onClick={() => setSelectedDate(cell.date)}
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.92 }}
              transition={SPRING_SNAPPY}
              className={cn(
                'flex aspect-square min-h-[28px] w-full cursor-pointer items-center justify-center rounded-[10px] border transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]',
                cell.completed
                  ? 'border-[#38BDF8]/70 bg-gradient-to-br from-[#38BDF8] to-[#007AFF] shadow-[0_4px_12px_-4px_rgba(0,122,255,0.5)]'
                  : cell.frozen
                    ? 'border-cyan-300/80 bg-gradient-to-br from-[#E0F2FE] via-[#BAE6FD] to-[#7DD3FC] text-[#0369A1] shadow-[0_4px_12px_-4px_rgba(56,189,248,0.45)]'
                    : 'border-white/85 bg-white/55 hover:bg-white/80',
                cell.isToday && 'ring-2 ring-[#007AFF]/50 ring-offset-1 ring-offset-sky-50',
                isSelected && !cell.isToday && 'ring-2 ring-slate-400/60'
              )}
            >
              {cell.frozen ? (
                <SnowflakeIcon size={12} data-testid={`freeze-marker-${cell.date}`} />
              ) : null}
            </motion.button>
          );
        })}
      </div>

      {selectedCell ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-white/80 bg-white/55 px-3.5 py-2 text-xs">
          <span className="font-semibold text-[#0F172A] tabular-nums">
            {selectedCell.date}
            {selectedCell.isToday ? ` · ${t('heatmap.today')}` : ''}
          </span>
          <span
            className={cn(
              'rounded-full px-2.5 py-0.5 font-semibold',
              selectedCell.completed
                ? 'bg-emerald-100/90 text-[#059669]'
                : selectedCell.frozen
                  ? 'bg-sky-100/90 text-[#0284C7]'
                  : 'bg-slate-100/90 text-[#64748B]'
            )}
          >
            {getStatusLabel(selectedCell)}
          </span>
        </div>
      ) : null}
    </div>
  );
}
