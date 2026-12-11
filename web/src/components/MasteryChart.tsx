import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import type { BoxDistribution } from '../lib/api';
import { cn } from '../lib/cn';
import { MEMORY_STAGES } from '../lib/memoryStages';
import { APPLE_EASE, SPRING_SNAPPY } from '../lib/motion';
import { ArrowRightIcon } from './Icons';

export interface MasteryChartProps {
  distribution?: BoxDistribution | null;
  totalWords: number;
  compact?: boolean;
  onInspectStage?: (box: number) => void;
}

export function MasteryChart({
  distribution,
  totalWords,
  compact = false,
  onInspectStage,
}: MasteryChartProps) {
  const { t } = useTranslation();

  const counts = useMemo(
    () => MEMORY_STAGES.map((stage) => distribution?.[stage.key] ?? 0),
    [distribution]
  );

  // Default to the first non-empty stage (or stage 0 if all empty)
  const defaultStage = useMemo(() => {
    const firstNonEmpty = counts.findIndex((c) => c > 0);
    return firstNonEmpty >= 0 ? firstNonEmpty : 0;
  }, [counts]);

  const [selectedBox, setSelectedBox] = useState<number | null>(null);
  const activeBox = selectedBox ?? defaultStage;
  const activeStage = MEMORY_STAGES[activeBox] ?? MEMORY_STAGES[0];
  const activeCount = counts[activeBox] ?? 0;
  const activePercent =
    totalWords > 0 ? Math.round((activeCount / totalWords) * 100) : 0;
  const maxCount = Math.max(1, ...counts);

  return (
    <div className="flex flex-col gap-3.5" aria-label={t('stages.chartAria')}>
      <div
        role="group"
        aria-label={t('stages.chartAria')}
        className={cn(
          'grid grid-cols-6 items-end gap-1.5 sm:gap-2.5',
          compact ? 'pt-1' : 'pt-2'
        )}
      >
        {MEMORY_STAGES.map((stage, idx) => {
          const count = counts[idx] ?? 0;
          const isSelected = activeBox === stage.box;
          const heightPercent =
            count === 0 ? 10 : Math.max(18, Math.round((count / maxCount) * 100));
          const stageLabel = t(stage.labelKey);

          return (
            <motion.button
              key={stage.key}
              type="button"
              aria-pressed={isSelected}
              aria-label={`${stageLabel}: ${t('common.wordsCount', { count })}`}
              onClick={() => setSelectedBox(stage.box)}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.96 }}
              transition={SPRING_SNAPPY}
              className={cn(
                'group flex cursor-pointer flex-col items-center gap-1.5 rounded-[18px] px-1 py-2 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]',
                isSelected
                  ? 'bg-white/75 shadow-[0_8px_20px_-10px_rgba(0,122,255,0.35)] ring-1 ring-[#007AFF]/35'
                  : 'hover:bg-white/45'
              )}
            >
              <span
                className={cn(
                  'text-xs font-bold tabular-nums transition-colors',
                  isSelected ? 'text-[#007AFF]' : 'text-[#0F172A]'
                )}
              >
                {count}
              </span>

              <div
                className={cn(
                  'relative flex w-full max-w-[34px] items-end overflow-hidden rounded-full bg-white/70 p-0.5 shadow-[inset_0_1px_3px_rgba(15,23,42,0.06)]',
                  compact ? 'h-[76px]' : 'h-[104px]'
                )}
              >
                <motion.div
                  data-testid={`mastery-bar-${stage.box}`}
                  className={cn(
                    'w-full origin-bottom rounded-full bg-gradient-to-t transition-opacity motion-reduce:transition-none',
                    stage.barGradient,
                    count === 0 ? 'opacity-35' : 'opacity-100'
                  )}
                  style={{ height: `${heightPercent}%` }}
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ duration: 0.45, delay: idx * 0.04, ease: APPLE_EASE }}
                />
              </div>

              <span
                className={cn(
                  'w-full text-center text-[10px] font-semibold leading-tight sm:text-[11px]',
                  compact ? 'min-h-[24px] break-words' : 'truncate',
                  isSelected ? 'text-[#0F172A]' : 'text-[#64748B]'
                )}
              >
                {stageLabel}
              </span>
            </motion.button>
          );
        })}
      </div>

      <motion.div
        key={`stage-detail-${activeStage.box}`}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: APPLE_EASE }}
        className="flex flex-col gap-2.5 rounded-[20px] border border-white/85 bg-white/60 p-3.5"
      >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold',
                  activeStage.badgeClass
                )}
              >
                <span className={cn('h-1.5 w-1.5 rounded-full', activeStage.dotClass)} />
                <span>{t(activeStage.labelKey)}</span>
              </span>
              <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-[#475569] tabular-nums">
                {t(activeStage.intervalKey)}
              </span>
            </div>

            <span className="text-xs font-semibold text-[#475569] tabular-nums">
              {t('common.wordsCount', { count: activeCount })}
              {totalWords > 0
                ? ` · ${t('stages.percentOfTotal', { percent: activePercent })}`
                : ''}
            </span>
          </div>

          <p className="text-xs leading-relaxed text-[#475569]">
            {t(activeStage.descKey)}
          </p>

          {onInspectStage && activeCount > 0 ? (
            <motion.button
              type="button"
              onClick={() => onInspectStage(activeStage.box)}
              whileTap={{ scale: 0.97 }}
              transition={SPRING_SNAPPY}
              className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 self-start rounded-full bg-[#007AFF]/10 px-3.5 py-1.5 text-xs font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/18 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
            >
              <span>{t('stages.viewWordsInStage', { count: activeCount })}</span>
              <ArrowRightIcon size={14} />
            </motion.button>
          ) : null}
      </motion.div>
    </div>
  );
}
