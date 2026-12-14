import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../../i18n';
import type { DailyPace, StatsSummary } from '../../lib/api';
import { cn } from '../../lib/cn';
import { APPLE_EASE, SPRING_SNAPPY } from '../../lib/motion';
import { GlassCard } from '../../components/GlassCard';
import {
  ArrowRightIcon,
  CheckCircleIcon,
  FlameIcon,
  RefreshIcon,
  SettingsIcon,
} from '../../components/Icons';
import { MasteryChart } from '../../components/MasteryChart';
import {
  RecentFreezeNotice,
  StreakFreezePill,
} from '../../components/StreakFreezeBadges';
import { StreakHeatmap } from '../../components/StreakHeatmap';

export interface HomeViewModel {
  pace: DailyPace;
  estimatedMinutes?: string;
  newCount: number;
  unmasteredCount: number;
  retentionCount: number;
  totalWords: number;
  dueTotal: number;
  currentStreak: number;
  longestStreak: number;
  completedToday: boolean;
  streakFreezes?: number;
  maxStreakFreezes?: number;
  frozenDates?: string[];
  recentFreezeDate?: string;
  hasInsufficientWords: boolean;
  canStart: boolean;
  strokeDashoffset: number;
  ringCircumference: number;
  ringRadius: number;
  stats: StatsSummary | null;
  loading: boolean;
  syncing: boolean;
  error: string | null;
  onStartSprint: () => void;
  onTriggerSync: () => void;
  onInspectStage?: (box: number) => void;
  onOpenSettings?: () => void;
}

export function HomeHeader({ localDate }: { localDate?: string }) {
  const { t } = useTranslation();

  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <img
          src="/icons/icon-192.png"
          alt=""
          aria-hidden="true"
          width={42}
          height={42}
          className="h-[42px] w-[42px] shrink-0 rounded-[12px] shadow-[0_8px_18px_-6px_rgba(0,122,255,0.45)] ring-1 ring-white/80"
        />
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            {t('brand.name')}
          </h1>
          <p className="mt-0.5 text-sm text-[#475569]">{t('brand.subtitle')}</p>
        </div>
      </div>

      {localDate && (
        <span className="mat-ios-glass rounded-full px-3.5 py-1.5 text-xs font-medium text-[#475569] tabular-nums">
          {localDate}
        </span>
      )}
    </header>
  );
}

export function SprintRing({
  vm,
  sizeClassName = 'h-[152px] w-[152px]',
}: {
  vm: HomeViewModel;
  sizeClassName?: string;
}) {
  const { t } = useTranslation();

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center',
        sizeClassName
      )}
    >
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
          r={vm.ringRadius}
          fill="none"
          stroke="rgba(255, 255, 255, 0.72)"
          strokeWidth="10"
        />
        <motion.circle
          cx="66"
          cy="66"
          r={vm.ringRadius}
          fill="none"
          stroke="url(#lexisprint-ring-grad)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={vm.ringCircumference}
          initial={false}
          animate={{ strokeDashoffset: vm.strokeDashoffset }}
          transition={{ duration: 0.6, ease: APPLE_EASE }}
          transform="rotate(-90 66 66)"
          className="transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center px-2 text-center">
        <span className="text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
          {vm.loading && !vm.stats
            ? '—'
            : t('common.wordsCount', { count: vm.dueTotal })}
        </span>
        <span className="mt-0.5 text-xs font-medium text-[#64748B]">
          {vm.completedToday && vm.dueTotal === 0
            ? t('home.doneToday')
            : t('home.todaySprint')}
        </span>
      </div>
    </div>
  );
}

export function QueuePills({
  vm,
  align = 'center',
}: {
  vm: HomeViewModel;
  align?: 'center' | 'start';
}) {
  const { t } = useTranslation();

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2',
        align === 'center' ? 'justify-center' : 'justify-start'
      )}
    >
      <span className="rounded-full border border-white/85 bg-white/65 px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] tabular-nums">
        {t('home.newCount', { count: vm.newCount })}
      </span>
      <span className="rounded-full border border-white/85 bg-white/65 px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] tabular-nums">
        {t('home.reviewCount', { count: vm.unmasteredCount })}
      </span>
      <span className="rounded-full border border-white/85 bg-white/65 px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] tabular-nums">
        {t('home.retentionCount', { count: vm.retentionCount })}
      </span>
    </div>
  );
}

export function SprintMiniStepper({
  compact = false,
  align = 'start',
}: {
  compact?: boolean;
  align?: 'center' | 'start';
}) {
  const { t } = useTranslation();
  const rawSteps = t('home.sprintSteps', { returnObjects: true });
  const steps = Array.isArray(rawSteps) ? rawSteps.map(String) : [];

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-1.5',
        align === 'center' ? 'justify-center' : 'justify-start'
      )}
    >
      {steps.map((label, idx) => (
        <span
          key={label}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/55 font-medium text-[#475569]',
            compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1 text-xs'
          )}
        >
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#007AFF]/12 text-[10px] font-bold text-[#007AFF] tabular-nums">
            {idx + 1}
          </span>
          <span>{label}</span>
        </span>
      ))}
    </div>
  );
}

export function HomeErrorAlert({ error }: { error: string | null }) {
  if (!error) return null;

  return (
    <div
      role="alert"
      className="w-full rounded-2xl border border-rose-200/90 bg-rose-50/85 px-4 py-2.5 text-xs font-medium text-[#E11D48]"
    >
      {error}
    </div>
  );
}

export function InsufficientWordsCard({ vm }: { vm: HomeViewModel }) {
  const { t } = useTranslation();

  if (!vm.hasInsufficientWords) return null;

  return (
    <div className="flex w-full flex-col items-center gap-3 rounded-2xl border border-white/85 bg-white/60 p-4 text-center">
      <p className="text-xs leading-relaxed text-[#475569]">
        {t('home.insufficientPrefix')}{' '}
        <span className="font-semibold text-[#0F172A] tabular-nums">
          {vm.totalWords}
        </span>{' '}
        {t('home.insufficientSuffix')}
      </p>
      <motion.button
        type="button"
        onClick={vm.onTriggerSync}
        disabled={vm.syncing}
        whileTap={vm.syncing ? undefined : { scale: 0.96 }}
        transition={SPRING_SNAPPY}
        className="mat-ios-glass mat-ios-glass-hover inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold text-[#007AFF] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <RefreshIcon
          size={16}
          className={cn(vm.syncing && 'animate-spin motion-reduce:animate-none')}
        />
        <span>{vm.syncing ? t('common.syncing') : t('common.syncSheet')}</span>
      </motion.button>
    </div>
  );
}

export function StartSprintButton({
  vm,
  className,
}: {
  vm: HomeViewModel;
  className?: string;
}) {
  const { t } = useTranslation();

  return (
    <motion.button
      type="button"
      onClick={vm.onStartSprint}
      disabled={!vm.canStart}
      whileHover={vm.canStart ? { y: -1 } : undefined}
      whileTap={vm.canStart ? { scale: 0.965 } : undefined}
      transition={SPRING_SNAPPY}
      className={cn(
        'cta-pill inline-flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-45',
        className
      )}
    >
      <span>
        {vm.loading && !vm.stats ? t('common.loading') : t('home.startNow')}
      </span>
      <ArrowRightIcon size={18} />
    </motion.button>
  );
}

export function PaceBadgeButton({ vm }: { vm: HomeViewModel }) {
  const { t } = useTranslation();
  const paceLabel = t(`home.paceLabels.${vm.pace}`);

  return (
    <motion.button
      type="button"
      onClick={vm.onOpenSettings}
      whileTap={{ scale: 0.96 }}
      transition={SPRING_SNAPPY}
      className="mat-ios-glass mat-ios-glass-hover inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full border border-white/85 px-3.5 py-1.5 text-xs font-semibold text-[#007AFF] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
    >
      <SettingsIcon size={14} />
      <span>{t('home.pacePill', { label: paceLabel })}</span>
    </motion.button>
  );
}

export function EstimatedTimeLabel({ vm }: { vm: HomeViewModel }) {
  const { t } = useTranslation();
  return (
    <span className="text-xs font-medium text-[#64748B] tabular-nums">
      {vm.estimatedMinutes
        ? t('home.estimatedTimeDynamic', { minutes: vm.estimatedMinutes })
        : t('home.estimatedTime')}
    </span>
  );
}

export function StreakSummaryCard({
  vm,
  showHeatmap = false,
  className,
}: {
  vm: HomeViewModel;
  showHeatmap?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();

  return (
    <GlassCard
      variant="secondary"
      className={cn('flex flex-col gap-4 p-5 sm:p-6', className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#475569]">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-sky-100/80 text-[#007AFF]">
            <FlameIcon size={18} />
          </span>
          <span>{t('home.streakTitle')}</span>
        </div>
        {vm.completedToday && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100/85 px-2.5 py-1 text-xs font-semibold text-[#059669]">
            <CheckCircleIcon size={14} />
            <span>{t('common.completedToday')}</span>
          </span>
        )}
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-1.5">
          <span className="text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
            {vm.currentStreak}
          </span>
          <span className="text-sm font-medium text-[#475569]">
            {t('common.days')}
          </span>
        </div>
        <span className="text-xs font-medium text-[#64748B] tabular-nums">
          {t('common.recordDays', { count: vm.longestStreak })}
        </span>
      </div>

      <StreakFreezePill
        count={vm.streakFreezes}
        max={vm.maxStreakFreezes}
      />

      <RecentFreezeNotice recentFreezeDate={vm.recentFreezeDate} />

      {showHeatmap && (
        <div className="flex flex-col gap-2.5 border-t border-white/75 pt-3.5">
          <span className="text-xs font-semibold text-[#475569]">
            {t('home.recentActivity')}
          </span>
          <StreakHeatmap
            completedDates={vm.stats?.completed_dates}
            frozenDates={vm.frozenDates}
            localDate={vm.stats?.local_date}
            weeks={4}
          />
        </div>
      )}
    </GlassCard>
  );
}

export function MasterySummaryCard({
  vm,
  compact = false,
  className,
}: {
  vm: HomeViewModel;
  compact?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();

  return (
    <GlassCard
      variant="secondary"
      className={cn('flex flex-col gap-4 p-5 sm:p-6', className)}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[#0F172A]">
          {t('home.leitnerTitle')}
        </h2>
        <span className="text-xs font-medium text-[#64748B] tabular-nums">
          {t('common.totalWords', { count: vm.totalWords })}
        </span>
      </div>

      <MasteryChart
        distribution={vm.stats?.box_distribution}
        totalWords={vm.totalWords}
        compact={compact}
        onInspectStage={vm.onInspectStage}
      />
    </GlassCard>
  );
}
