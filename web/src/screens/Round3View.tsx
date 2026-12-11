import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { GlassCard } from '../components/GlassCard';
import {
  ArrowRightIcon,
  CheckCircleIcon,
  XCircleIcon,
} from '../components/Icons';
import { NoteDrawer } from '../components/NoteDrawer';
import type { AnswerRequest, ScenarioQuestion } from '../lib/api';
import { cn } from '../lib/cn';
import {
  APPLE_EASE,
  CORRECT_PULSE_TRANSITION,
  SPRING_GENTLE,
  SPRING_SNAPPY,
  WRONG_SHAKE_TRANSITION,
  WRONG_SHAKE_X,
} from '../lib/motion';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export interface Round3ViewProps {
  question: ScenarioQuestion;
  round?: number;
  onAnswer: (req: AnswerRequest) => void | Promise<void>;
  onMistake?: () => void;
  onNext: () => void;
}

export function Round3View({
  question,
  round = 3,
  onAnswer,
  onMistake,
  onNext,
}: Round3ViewProps) {
  const { t } = useTranslation();
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const questionStartRef = useRef<number>(Date.now());

  useEffect(() => {
    setSelectedIndex(null);
    questionStartRef.current = Date.now();
  }, [question]);

  const handleSelect = useCallback(
    (idx: number) => {
      if (selectedIndex !== null) {
        return;
      }

      const isCorrect = idx === question.answer_index;
      const responseMs = Math.max(0, Date.now() - questionStartRef.current);

      setSelectedIndex(idx);
      void onAnswer({
        word_id: question.word_id,
        round,
        question_type: 'scenario',
        is_correct: isCorrect,
        response_ms: responseMs,
      });

      if (!isCorrect) {
        onMistake?.();
      }
    },
    [onAnswer, onMistake, question, round, selectedIndex]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }

      if (selectedIndex === null && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < question.options.length) {
          e.preventDefault();
          handleSelect(idx);
        }
        return;
      }

      if (selectedIndex !== null && e.key === 'Enter') {
        if (
          e.target instanceof HTMLButtonElement &&
          e.target.dataset.nextCta !== 'true' &&
          !e.target.disabled
        ) {
          return;
        }
        e.preventDefault();
        onNext();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSelect, onNext, question.options.length, selectedIndex]);

  const isAnswered = selectedIndex !== null;
  const isPickedCorrect = selectedIndex === question.answer_index;
  const contextLabel = question.context.trim() || t('round3.defaultContext');

  return (
    <GlassCard variant="hero" className="flex flex-col gap-5 p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center rounded-full bg-[#007AFF]/12 px-3.5 py-1 text-xs font-semibold text-[#007AFF]">
          {round === 5 ? t('round3.reviewBadge') : t('round3.badge')}
        </span>
        <span className="rounded-full border border-white/85 bg-white/75 px-3 py-1 text-xs font-semibold text-[#0F172A]">
          {contextLabel}
        </span>
      </div>

      <GlassCard variant="secondary" className="bg-white/45 p-4 sm:p-5">
        <p className="text-base font-semibold leading-relaxed text-[#0F172A] sm:text-lg">
          {question.prompt}
        </p>
      </GlassCard>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {question.options.map((option, idx) => {
          const isCorrectOption = idx === question.answer_index;
          const isWrongPicked =
            isAnswered && selectedIndex === idx && !isCorrectOption;
          const isCorrectHighlight = isAnswered && isCorrectOption;

          let stateClass =
            'mat-ios-glass mat-ios-glass-hover border-white/85 text-[#0F172A] hover:border-[#38BDF8]/80';
          if (isCorrectHighlight) {
            stateClass =
              'border-[#10B981] bg-emerald-50/90 text-[#065F46] shadow-[0_8px_20px_-8px_rgba(16,185,129,0.45)]';
          } else if (isWrongPicked) {
            stateClass =
              'animate-shake-x border-[#F43F5E] bg-rose-50/90 text-[#9F1239] shadow-[0_8px_20px_-8px_rgba(244,63,94,0.4)]';
          } else if (isAnswered) {
            stateClass = 'mat-ios-glass border-white/60 text-[#64748B] opacity-60';
          }

          return (
            <motion.button
              key={`${question.word_id}-scn-${idx}`}
              type="button"
              disabled={isAnswered}
              onClick={() => handleSelect(idx)}
              whileHover={!isAnswered ? { y: -1.5 } : undefined}
              whileTap={!isAnswered ? { scale: 0.965 } : undefined}
              animate={
                isWrongPicked
                  ? { x: WRONG_SHAKE_X }
                  : isCorrectHighlight && selectedIndex === idx
                    ? { scale: [1, 1.025, 1] }
                    : { x: 0, scale: 1 }
              }
              transition={
                isWrongPicked
                  ? WRONG_SHAKE_TRANSITION
                  : isCorrectHighlight && selectedIndex === idx
                    ? CORRECT_PULSE_TRANSITION
                    : SPRING_SNAPPY
              }
              className={cn(
                'flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 rounded-[22px] border px-4 py-3.5 text-left text-sm font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-default sm:text-base',
                stateClass
              )}
            >
              <span className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-300/80 bg-white/85 text-xs font-bold text-[#0F172A]">
                  {OPTION_LETTERS[idx] ?? String(idx + 1)}
                </span>
                <span>{option}</span>
              </span>

              {isCorrectHighlight ? (
                <motion.span
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={SPRING_GENTLE}
                  className="shrink-0"
                >
                  <CheckCircleIcon size={20} className="text-[#10B981]" />
                </motion.span>
              ) : isWrongPicked ? (
                <motion.span
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={SPRING_GENTLE}
                  className="shrink-0"
                >
                  <XCircleIcon size={20} className="text-[#F43F5E]" />
                </motion.span>
              ) : null}
            </motion.button>
          );
        })}
      </div>

      <AnimatePresence>
        {isAnswered ? (
          <motion.div
            key="scenario-feedback"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: APPLE_EASE }}
            className="flex flex-col gap-3"
          >
            <div
              className={cn(
                'rounded-2xl border px-4 py-2.5 text-sm font-semibold',
                isPickedCorrect
                  ? 'border-emerald-200 bg-emerald-50/85 text-[#065F46]'
                  : 'border-rose-200 bg-rose-50/85 text-[#9F1239]'
              )}
            >
              {isPickedCorrect
                ? t('round3.correctFeedback')
                : t('round3.wrongFeedback')}
            </div>

            <NoteDrawer note={question.explanation} label={t('note.explanation')} />

            <motion.button
              type="button"
              data-next-cta="true"
              onClick={onNext}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.965 }}
              transition={SPRING_SNAPPY}
              className="cta-pill inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
            >
              <span>{t('common.next')}</span>
              <ArrowRightIcon size={18} />
            </motion.button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="hidden items-center justify-center gap-4 text-xs text-[#64748B] desktop:inline-flex">
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded-md border border-white/85 bg-white/75 px-1.5 py-0.5 font-sans font-semibold text-[#475569]">
            1–4
          </kbd>
          <span>{t('common.shortcuts.choose')}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded-md border border-white/85 bg-white/75 px-1.5 py-0.5 font-sans font-semibold text-[#475569]">
            Enter
          </kbd>
          <span>{t('common.shortcuts.next')}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded-md border border-white/85 bg-white/75 px-1.5 py-0.5 font-sans font-semibold text-[#475569]">
            ESC
          </kbd>
          <span>{t('common.shortcuts.exit')}</span>
        </span>
      </div>
    </GlassCard>
  );
}
