import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/cn';
import { SPRING_SNAPPY } from '../lib/motion';

export interface StreakHeatmapProps {
  completedDates?: string[];
  localDate?: string;
  weeks?: number;
}

interface DayCell {
  date: string;
  completed: boolean;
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
  localDate,
  weeks = 7,
}: StreakHeatmapProps) {
  const { t } = useTranslation();

  const { days, activeCount, todayISO } = useMemo(() => {
    const endDate = parseISODateUTC(localDate ?? formatISODateUTC(new Date()));
    const todayStr = formatISODateUTC(endDate);
    const completedSet = new Set(completedDates);
    const totalDays = Math.max(7, weeks * 7);
    const result: DayCell[] = [];

    for (let i = totalDays - 1; i >= 0; i--) {
      const d = new Date(endDate.getTime() - i * 86_400_000);
      const iso = formatISODateUTC(d);
      result.push({
        date: iso,
        completed: completedSet.has(iso),
        isToday: iso === todayStr,
      });
    }

    const active = result.filter((c) => c.completed).length;
    return { days: result, activeCount: active, todayISO: todayStr };
  }, [completedDates, localDate, weeks]);

  const [selectedDate, setSelectedDate] = useState<string>(todayISO);
  const selectedCell =
    days.find((d) => d.date === selectedDate) ?? days[days.length - 1];

  return (
    <div className="flex flex-col gap-3.5" aria-label={t('heatmap.ariaLabel')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#475569] tabular-nums">
          {t('heatmap.activeDays', { count: activeCount })}
        </span>
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
          <span>{t('heatmap.less')}</span>
          <span className="h-3 w-3 rounded-[4px] border border-white/85 bg-white/60" />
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
          return (
            <motion.button
              key={cell.date}
              type="button"
              aria-pressed={isSelected}
              aria-label={`${cell.date} — ${
                cell.completed ? t('heatmap.completed') : t('heatmap.missed')
              }`}
              onClick={() => setSelectedDate(cell.date)}
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.92 }}
              transition={SPRING_SNAPPY}
              className={cn(
                'aspect-square min-h-[28px] w-full cursor-pointer rounded-[10px] border transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]',
                cell.completed
                  ? 'border-[#38BDF8]/70 bg-gradient-to-br from-[#38BDF8] to-[#007AFF] shadow-[0_4px_12px_-4px_rgba(0,122,255,0.5)]'
                  : 'border-white/85 bg-white/55 hover:bg-white/80',
                cell.isToday && 'ring-2 ring-[#007AFF]/50 ring-offset-1 ring-offset-sky-50',
                isSelected && !cell.isToday && 'ring-2 ring-slate-400/60'
              )}
            />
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
                : 'bg-slate-100/90 text-[#64748B]'
            )}
          >
            {selectedCell.completed ? t('heatmap.completed') : t('heatmap.missed')}
          </span>
        </div>
      ) : null}
    </div>
  );
}
