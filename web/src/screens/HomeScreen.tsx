import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import type { StatsSummary } from '../lib/api';
import { cn } from '../lib/cn';
import { APPLE_EASE, SPRING_SNAPPY } from '../lib/motion';
import { GlassCard } from '../components/GlassCard';
import { MasteryChart } from '../components/MasteryChart';
import {
  ArrowRightIcon,
  CheckCircleIcon,
  FlameIcon,
  RefreshIcon,
} from '../components/Icons';

export interface HomeScreenProps {
  stats: StatsSummary | null;
  loading: boolean;
  syncing?: boolean;
  error?: string | null;
  onStartSprint: () => void;
  onTriggerSync: () => void;
  onInspectStage?: (box: number) => void;
}

const RING_RADIUS = 54;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function HomeScreen({
  stats,
  loading,
  syncing = false,
  error = null,
  onStartSprint,
  onTriggerSync,
  onInspectStage,
}: HomeScreenProps) {
  const { t } = useTranslation();

  const newCount = stats?.due_counts.new ?? 0;
  const unmasteredCount = stats?.due_counts.unmastered ?? 0;
  const retentionCount = stats?.due_counts.retention_check ?? 0;
  const totalWords = stats?.due_counts.total_words ?? 0;
  const dueTotal = newCount + unmasteredCount + retentionCount;

  const currentStreak = stats?.current_streak ?? 0;
  const longestStreak = stats?.longest_streak ?? 0;
  const completedToday = stats?.completed_today ?? false;

  const hasInsufficientWords = stats !== null && totalWords < 4;
  const canStart = !loading && stats !== null && !hasInsufficientWords;

  const ringRatio =
    completedToday && dueTotal === 0
      ? 1
      : dueTotal > 0
        ? Math.min(1, Math.max(0.12, dueTotal / 10))
        : 0;
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - ringRatio);

  return (
    <section aria-label={t('home.ariaLabel')} className="mx-auto w-full max-w-[880px]">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            {t('brand.name')}
          </h1>
          <p className="mt-0.5 text-sm text-[#475569]">{t('brand.subtitle')}</p>
        </div>

        {stats?.local_date && (
          <span className="mat-ios-glass rounded-full px-3.5 py-1.5 text-xs font-medium text-[#475569] tabular-nums">
            {stats.local_date}
          </span>
        )}
      </header>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-12 md:items-stretch">
        <div className="flex md:col-span-7">
          <GlassCard
            variant="hero"
            className="flex w-full flex-col items-center justify-between gap-6 p-6 text-center sm:p-8"
          >
            <div className="relative flex h-[152px] w-[152px] items-center justify-center">
              <svg viewBox="0 0 132 132" className="h-full w-full" aria-hidden="true">
                <defs>
                  <linearGradient
                    id="lexisprint-ring-grad"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#38BDF8" />
                    <stop offset="100%" stopColor="#007AFF" />
                  </linearGradient>
                </defs>
                <circle
                  cx="66"
                  cy="66"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.72)"
                  strokeWidth="10"
                />
                <motion.circle
                  cx="66"
                  cy="66"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="url(#lexisprint-ring-grad)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  initial={false}
                  animate={{ strokeDashoffset }}
                  transition={{ duration: 0.6, ease: APPLE_EASE }}
                  transform="rotate(-90 66 66)"
                  className="transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
                  {loading && !stats
                    ? '—'
                    : t('common.wordsCount', { count: dueTotal })}
                </span>
                <span className="mt-0.5 text-xs font-medium text-[#64748B]">
                  {completedToday && dueTotal === 0
                    ? t('home.doneToday')
                    : t('home.todaySprint')}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="rounded-full border border-white/85 bg-white/65 px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] tabular-nums">
                {t('home.newCount', { count: newCount })}
              </span>
              <span className="rounded-full border border-white/85 bg-white/65 px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] tabular-nums">
                {t('home.reviewCount', { count: unmasteredCount })}
              </span>
              <span className="rounded-full border border-white/85 bg-white/65 px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] tabular-nums">
                {t('home.retentionCount', { count: retentionCount })}
              </span>
            </div>

            {error && (
              <div
                role="alert"
                className="w-full rounded-2xl border border-rose-200/90 bg-rose-50/85 px-4 py-2.5 text-xs font-medium text-[#E11D48]"
              >
                {error}
              </div>
            )}

            {hasInsufficientWords && (
              <div className="flex w-full flex-col items-center gap-3 rounded-2xl border border-white/85 bg-white/60 p-4 text-center">
                <p className="text-xs leading-relaxed text-[#475569]">
                  {t('home.insufficientPrefix')}{' '}
                  <span className="font-semibold text-[#0F172A] tabular-nums">
                    {totalWords}
                  </span>{' '}
                  {t('home.insufficientSuffix')}
                </p>
                <motion.button
                  type="button"
                  onClick={onTriggerSync}
                  disabled={syncing}
                  whileTap={syncing ? undefined : { scale: 0.96 }}
                  transition={SPRING_SNAPPY}
                  className="mat-ios-glass mat-ios-glass-hover inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold text-[#007AFF] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RefreshIcon
                    size={16}
                    className={cn(syncing && 'animate-spin motion-reduce:animate-none')}
                  />
                  <span>{syncing ? t('common.syncing') : t('common.syncSheet')}</span>
                </motion.button>
              </div>
            )}

            <motion.button
              type="button"
              onClick={onStartSprint}
              disabled={!canStart}
              whileHover={canStart ? { y: -1 } : undefined}
              whileTap={canStart ? { scale: 0.965 } : undefined}
              transition={SPRING_SNAPPY}
              className="cta-pill inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>
                {loading && !stats ? t('common.loading') : t('home.startNow')}
              </span>
              <ArrowRightIcon size={18} />
            </motion.button>
          </GlassCard>
        </div>

        <div className="flex flex-col gap-4 md:col-span-5">
          <GlassCard
            variant="secondary"
            className="flex flex-col justify-between gap-4 p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#475569]">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-sky-100/80 text-[#007AFF]">
                  <FlameIcon size={18} />
                </span>
                <span>{t('home.streakTitle')}</span>
              </div>
              {completedToday && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100/85 px-2.5 py-1 text-xs font-semibold text-[#059669]">
                  <CheckCircleIcon size={14} />
                  <span>{t('common.completedToday')}</span>
                </span>
              )}
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
                  {currentStreak}
                </span>
                <span className="text-sm font-medium text-[#475569]">
                  {t('common.days')}
                </span>
              </div>
              <span className="text-xs font-medium text-[#64748B] tabular-nums">
                {t('common.recordDays', { count: longestStreak })}
              </span>
            </div>
          </GlassCard>

          <GlassCard
            variant="secondary"
            className="flex flex-1 flex-col justify-between gap-4 p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                {t('home.leitnerTitle')}
              </h2>
              <span className="text-xs font-medium text-[#64748B] tabular-nums">
                {t('common.totalWords', { count: totalWords })}
              </span>
            </div>

            <MasteryChart
              distribution={stats?.box_distribution}
              totalWords={totalWords}
              compact
              onInspectStage={onInspectStage}
            />
          </GlassCard>
        </div>
      </div>
    </section>
  );
}
