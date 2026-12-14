import { useEffect } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { GlassCard } from '../components/GlassCard';
import {
  ArrowRightIcon,
  CheckCircleIcon,
  FlameIcon,
  SparklesIcon,
} from '../components/Icons';
import type { SessionCompleteResponse } from '../lib/api';
import { cn } from '../lib/cn';
import { getMemoryStage, MEMORY_STAGES } from '../lib/memoryStages';
import {
  APPLE_EASE,
  SPRING_GENTLE,
  SPRING_SNAPPY,
  staggerContainerVariants,
  staggerItemVariants,
} from '../lib/motion';

export interface SummaryViewProps {
  summary: SessionCompleteResponse;
  onGoHome: () => void;
}

function formatDurationMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function SummaryView({ summary, onGoHome }: SummaryViewProps) {
  const { t } = useTranslation();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.key !== 'Enter') {
        return;
      }
      if (
        e.target instanceof HTMLButtonElement &&
        e.target.dataset.nextCta !== 'true' &&
        !e.target.disabled
      ) {
        return;
      }
      e.preventDefault();
      onGoHome();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onGoHome]);

  return (
    <GlassCard variant="hero" className="flex flex-col gap-6 p-6 sm:p-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <motion.span
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={SPRING_GENTLE}
          className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100/90 text-[#10B981] shadow-[0_10px_24px_-8px_rgba(16,185,129,0.4)]"
        >
          <CheckCircleIcon size={34} />
        </motion.span>
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08, ...SPRING_GENTLE }}
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#007AFF]/12 px-3.5 py-1 text-xs font-semibold text-[#007AFF]">
            <SparklesIcon size={14} />
            <span>{t('summary.badge')}</span>
          </span>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            {t('summary.title')}
          </h2>
        </motion.div>
      </div>

      <motion.div
        variants={staggerContainerVariants}
        initial="initial"
        animate="animate"
        className="grid grid-cols-3 gap-3"
      >
        <motion.div variants={staggerItemVariants}>
          <GlassCard variant="secondary" className="bg-white/50 p-3.5 text-center">
            <p className="text-xs font-medium text-[#64748B]">{t('summary.score')}</p>
            <p className="mt-1 text-2xl font-bold text-[#007AFF] tabular-nums">
              {summary.score}
            </p>
          </GlassCard>
        </motion.div>

        <motion.div variants={staggerItemVariants}>
          <GlassCard variant="secondary" className="bg-white/50 p-3.5 text-center">
            <p className="text-xs font-medium text-[#64748B]">{t('summary.accuracy')}</p>
            <p className="mt-1 text-2xl font-bold text-[#10B981] tabular-nums">
              {`${summary.accuracy_percent}%`}
            </p>
          </GlassCard>
        </motion.div>

        <motion.div variants={staggerItemVariants}>
          <GlassCard variant="secondary" className="bg-white/50 p-3.5 text-center">
            <p className="text-xs font-medium text-[#64748B]">{t('summary.duration')}</p>
            <p className="mt-1 text-2xl font-bold text-[#0F172A] tabular-nums">
              {formatDurationMMSS(summary.duration_seconds)}
            </p>
          </GlassCard>
        </motion.div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.16, ...SPRING_GENTLE }}
      >
        <GlassCard
          variant="secondary"
          className="flex flex-wrap items-center justify-between gap-3 bg-white/50 px-4 py-3.5"
        >
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-amber-100/90 text-amber-600">
              <FlameIcon size={20} />
            </span>
            <div>
              <p className="text-xs font-medium text-[#64748B]">{t('summary.streak')}</p>
              <p className="text-base font-bold text-[#0F172A] tabular-nums">
                {t('summary.streakValue', { count: summary.current_streak })}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {summary.freeze_earned_today ? (
              <span
                data-testid="summary-freeze-earned"
                className="rounded-full border border-cyan-200/90 bg-gradient-to-r from-[#E0F2FE]/95 to-[#BAE6FD]/90 px-3 py-1 text-xs font-semibold text-[#0369A1] shadow-[0_2px_8px_-4px_rgba(56,189,248,0.45)]"
              >
                {t('streakFreeze.earnedToday')}
              </span>
            ) : null}
            <span className="rounded-full border border-white/85 bg-white/75 px-3 py-1 text-xs font-semibold text-[#475569] tabular-nums">
              {t('common.recordDays', { count: summary.longest_streak })}
            </span>
          </div>
        </GlassCard>
      </motion.div>

      {summary.word_updates.length > 0 ? (
        <div className="flex flex-col gap-2.5">
          <h3 className="text-sm font-semibold text-[#475569]">
            {t('summary.leitnerUpdates')}
          </h3>
          <motion.ul
            variants={staggerContainerVariants}
            initial="initial"
            animate="animate"
            className="flex flex-col gap-2"
          >
            {summary.word_updates.map((item) => {
              const upgraded = item.new_box > item.old_box;
              const demoted = item.new_box < item.old_box;
              const oldStage = getMemoryStage(item.old_box);
              const newStage = getMemoryStage(item.new_box);
              const badgeTone = upgraded
                ? 'border-emerald-200 bg-emerald-50/90 text-[#10B981]'
                : demoted
                  ? 'border-rose-200 bg-rose-50/90 text-[#F43F5E]'
                  : 'border-white/85 bg-white/75 text-[#475569]';
              const meterTrackTone = upgraded
                ? 'from-emerald-400 to-[#10B981]'
                : demoted
                  ? 'from-rose-400 to-[#F43F5E]'
                  : 'from-[#38BDF8] to-[#007AFF]';
              const oldPercent = (oldStage.box / 5) * 100;
              const newPercent = (newStage.box / 5) * 100;

              return (
                <motion.li
                  key={item.word_id}
                  variants={staggerItemVariants}
                  className="mat-ios-glass flex flex-col gap-2.5 rounded-[22px] px-4 py-3.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#0F172A]">
                        {item.term}
                      </p>
                      <p className="text-xs text-[#64748B] tabular-nums">
                        {t('summary.nextReview', { date: item.next_review_at })}
                      </p>
                    </div>

                    <span
                      className={cn(
                        'shrink-0 rounded-full border px-3 py-1 text-xs font-bold',
                        badgeTone
                      )}
                    >
                      {`${t(oldStage.labelKey)} → ${t(newStage.labelKey)}`}
                    </span>
                  </div>

                  <div className="flex items-center gap-2" aria-hidden="true">
                    <div className="relative h-2 flex-1 rounded-full bg-white/75">
                      <motion.div
                        className={cn(
                          'h-full rounded-full bg-gradient-to-r',
                          meterTrackTone
                        )}
                        initial={{ width: `${Math.max(8, oldPercent)}%` }}
                        animate={{ width: `${Math.max(8, newPercent)}%` }}
                        transition={{ duration: 0.65, delay: 0.18, ease: APPLE_EASE }}
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      {MEMORY_STAGES.map((stage) => (
                        <span
                          key={stage.key}
                          className={cn(
                            'h-1.5 w-1.5 rounded-full transition-colors',
                            stage.box <= newStage.box
                              ? upgraded
                                ? 'bg-[#10B981]'
                                : demoted
                                  ? 'bg-[#F43F5E]'
                                  : 'bg-[#007AFF]'
                              : 'bg-slate-300/70'
                          )}
                        />
                      ))}
                    </div>
                  </div>
                </motion.li>
              );
            })}
          </motion.ul>
        </div>
      ) : null}

      <motion.button
        type="button"
        data-next-cta="true"
        onClick={onGoHome}
        whileHover={{ y: -1 }}
        whileTap={{ scale: 0.965 }}
        transition={SPRING_SNAPPY}
        className="cta-pill inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
      >
        <span>{t('common.backHome')}</span>
        <ArrowRightIcon size={18} />
      </motion.button>
    </GlassCard>
  );
}
