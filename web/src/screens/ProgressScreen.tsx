import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { useDeviceMode, type DeviceMode } from '../hooks/useDeviceMode';
import type { StatsSummary } from '../lib/api';
import { cn } from '../lib/cn';
import { SPRING_SNAPPY } from '../lib/motion';
import { GlassCard } from '../components/GlassCard';
import { MasteryChart } from '../components/MasteryChart';
import {
  RecentFreezeNotice,
  StreakFreezePill,
} from '../components/StreakFreezeBadges';
import { StreakHeatmap } from '../components/StreakHeatmap';
import {
  ChartIcon,
  CheckCircleIcon,
  FlameIcon,
  RefreshIcon,
} from '../components/Icons';

export interface ProgressScreenProps {
  stats: StatsSummary | null;
  loading: boolean;
  syncing?: boolean;
  error?: string | null;
  onTriggerSync: () => Promise<void> | void;
  onInspectStage?: (box: number) => void;
  deviceMode?: DeviceMode;
}

const SECTION_MAX_WIDTH: Record<DeviceMode, string> = {
  mobile: '',
  tablet: 'max-w-[920px]',
  desktop: 'max-w-[1040px]',
};

function formatSyncTimestamp(iso: string): string {
  const trimmed = iso.trim();
  if (!trimmed) return trimmed;
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) return trimmed;
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(ms));
}

export function ProgressScreen({
  stats,
  loading,
  syncing = false,
  error = null,
  onTriggerSync,
  onInspectStage,
  deviceMode,
}: ProgressScreenProps) {
  const { t } = useTranslation();
  const detectedMode = useDeviceMode();
  const mode = deviceMode ?? detectedMode;

  const currentStreak = stats?.current_streak ?? 0;
  const longestStreak = stats?.longest_streak ?? 0;
  const completedToday = stats?.completed_today ?? false;
  const totalWords = stats?.due_counts.total_words ?? 0;
  const lastSync = stats?.last_sync ?? null;

  return (
    <section
      aria-label={t('progress.ariaLabel')}
      className={cn('mx-auto flex w-full flex-col gap-5', SECTION_MAX_WIDTH[mode])}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1 text-xs font-semibold text-[#007AFF]">
            <ChartIcon size={14} />
            <span>{t('progress.badge')}</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            {t('progress.title')}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {completedToday ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100/90 px-3.5 py-1.5 text-xs font-semibold text-[#059669]">
              <CheckCircleIcon size={14} />
              <span>{t('common.completedToday')}</span>
            </span>
          ) : (
            <span className="mat-ios-glass rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#475569]">
              {t('common.notCompletedToday')}
            </span>
          )}
          {stats?.local_date ? (
            <span className="mat-ios-glass rounded-full px-3.5 py-1.5 text-xs font-medium text-[#475569] tabular-nums">
              {stats.local_date}
            </span>
          ) : null}
        </div>
      </header>

      {error ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200/90 bg-rose-50/85 px-4 py-3 text-sm font-medium text-[#E11D48]"
        >
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <GlassCard variant="secondary" className="flex flex-col gap-3 p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#475569]">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-sky-100/80 text-[#007AFF]">
              <FlameIcon size={18} />
            </span>
            <span>{t('progress.currentStreak')}</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
              {loading && !stats ? '—' : currentStreak}
            </span>
            <span className="text-sm font-medium text-[#475569]">
              {t('common.days')}
            </span>
          </div>
          <StreakFreezePill
            count={stats?.streak_freezes}
            max={stats?.max_streak_freezes}
            testId="progress-freeze-pill"
          />
        </GlassCard>

        <GlassCard variant="secondary" className="flex flex-col gap-3 p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#475569]">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-amber-100/85 text-amber-600">
              <FlameIcon size={18} />
            </span>
            <span>{t('progress.longestStreak')}</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
              {loading && !stats ? '—' : longestStreak}
            </span>
            <span className="text-sm font-medium text-[#475569]">
              {t('common.days')}
            </span>
          </div>
        </GlassCard>
      </div>

      <RecentFreezeNotice
        recentFreezeDate={stats?.recent_freeze_date}
        className="mat-ios-glass rounded-[20px] px-4 py-3"
      />

      <div
        data-testid="progress-charts-grid"
        className={
          mode === 'desktop'
            ? 'grid grid-cols-2 items-stretch gap-5'
            : mode === 'tablet'
              ? 'grid grid-cols-1 items-stretch gap-5 lg:grid-cols-2'
              : 'flex flex-col gap-4'
        }
      >
        <GlassCard variant="secondary" className="flex flex-col gap-4 p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0F172A]">
              {t('progress.leitnerTitle')}
            </h2>
            <span className="text-xs font-semibold text-[#64748B] tabular-nums">
              {t('common.totalWords', { count: totalWords })}
            </span>
          </div>

          <MasteryChart
            distribution={stats?.box_distribution}
            totalWords={totalWords}
            compact={mode === 'mobile'}
            onInspectStage={onInspectStage}
          />
        </GlassCard>

        <GlassCard variant="secondary" className="flex flex-col gap-4 p-6">
          <h2 className="text-base font-bold text-[#0F172A]">{t('heatmap.title')}</h2>
          <StreakHeatmap
            completedDates={stats?.completed_dates}
            frozenDates={stats?.frozen_dates}
            localDate={stats?.local_date}
          />
        </GlassCard>
      </div>

      <GlassCard variant="secondary" className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">
              {t('progress.syncTitle')}
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">{t('progress.syncDesc')}</p>
          </div>

          <motion.button
            type="button"
            onClick={() => void onTriggerSync()}
            disabled={syncing}
            whileTap={syncing ? undefined : { scale: 0.96 }}
            transition={SPRING_SNAPPY}
            className="mat-ios-glass mat-ios-glass-hover inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold text-[#007AFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshIcon
              size={16}
              className={cn(syncing && 'animate-spin motion-reduce:animate-none')}
            />
            <span>{syncing ? t('common.syncing') : t('common.syncSheet')}</span>
          </motion.button>
        </div>

        {lastSync ? (
          <div className="flex flex-col gap-2 rounded-[20px] border border-white/80 bg-white/55 p-4 text-xs text-[#475569]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#0F172A]">
                {t('progress.lastStatus')}
              </span>
              <span
                className={cn(
                  'rounded-full px-2.5 py-0.5 text-xs font-bold uppercase',
                  lastSync.status === 'success'
                    ? 'bg-emerald-100/90 text-[#059669]'
                    : 'bg-rose-100/90 text-[#E11D48]'
                )}
              >
                {lastSync.status}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{t('progress.lastTime')}</span>
              <span
                data-testid="last-sync-time"
                className="font-medium text-[#0F172A] tabular-nums"
              >
                {formatSyncTimestamp(lastSync.finished_at)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-4 tabular-nums">
              <span>
                {t('progress.inserted')}{' '}
                <strong className="text-[#0F172A]">{lastSync.rows_inserted}</strong>
              </span>
              <span>
                {t('progress.updated')}{' '}
                <strong className="text-[#0F172A]">{lastSync.rows_updated}</strong>
              </span>
              <span>
                {t('progress.skipped')}{' '}
                <strong className="text-[#0F172A]">{lastSync.rows_skipped}</strong>
              </span>
            </div>

            {lastSync.error_message ? (
              <p
                role="alert"
                className="mt-1 rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs font-medium text-[#E11D48]"
              >
                {lastSync.error_message}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="rounded-[20px] border border-white/80 bg-white/50 px-4 py-3 text-xs text-[#64748B]">
            {t('progress.noSyncYet')}
          </p>
        )}
      </GlassCard>
    </section>
  );
}
