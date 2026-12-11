import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { AudioButton } from '../components/AudioButton';
import { GlassCard } from '../components/GlassCard';
import { ArrowRightIcon, CheckCircleIcon, XCircleIcon } from '../components/Icons';
import { NoteDrawer } from '../components/NoteDrawer';
import type { AnswerRequest, IntroWord, MCQQuestion } from '../lib/api';
import { cn } from '../lib/cn';
import {
  CORRECT_PULSE_TRANSITION,
  SPRING_GENTLE,
  SPRING_SNAPPY,
  WRONG_SHAKE_TRANSITION,
  WRONG_SHAKE_X,
} from '../lib/motion';

export interface Round1IntroCardProps {
  word: IntroWord;
  /** Zero-based index within the intro list. */
  index: number;
  total: number;
  onNext: () => void;
}

export function Round1IntroCard({
  word,
  index,
  total,
  onNext,
}: Round1IntroCardProps) {
  const { t } = useTranslation();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.altKey) {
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
      onNext();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onNext]);

  return (
    <GlassCard variant="hero" className="flex flex-col gap-5 p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center rounded-full bg-[#007AFF]/12 px-3.5 py-1 text-xs font-semibold text-[#007AFF] tabular-nums">
          {t('round1.newWordBadge', { index: index + 1, total })}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {word.part_of_speech ? (
            <span className="rounded-full border border-white/85 bg-white/65 px-3 py-1 text-xs font-medium text-[#475569]">
              {word.part_of_speech}
            </span>
          ) : null}
          {word.category ? (
            <span className="rounded-full border border-white/85 bg-white/65 px-3 py-1 text-xs font-medium text-[#64748B]">
              {word.category}
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
          {word.term}
        </h2>
        {word.phonetic ? (
          <p className="text-sm font-medium text-[#64748B]">{word.phonetic}</p>
        ) : null}
        <div className="pt-1">
          <AudioButton text={word.term} label={t('audio.listen')} showSlowToggle />
        </div>
      </div>

      <GlassCard variant="secondary" className="flex flex-col gap-2 bg-white/45 p-4 sm:p-5">
        <p className="text-lg font-semibold leading-snug text-[#0F172A]">
          {word.meaning_vi}
        </p>
        {word.example_en ? (
          <p className="text-sm leading-relaxed text-[#0F172A] sm:text-base">
            {word.example_en}
          </p>
        ) : null}
        {word.example_vi ? (
          <p className="text-sm leading-relaxed text-[#475569]">
            {word.example_vi}
          </p>
        ) : null}
      </GlassCard>

      <NoteDrawer note={word.note_vi} />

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

      <div className="hidden items-center justify-center gap-4 text-xs text-[#64748B] desktop:inline-flex">
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded-md border border-white/85 bg-white/75 px-1.5 py-0.5 font-sans font-semibold text-[#475569]">
            Space
          </kbd>
          <span>{t('common.shortcuts.listen')}</span>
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

export interface Round1MCQCardProps {
  question: MCQQuestion;
  round?: number;
  onAnswer: (req: AnswerRequest) => void | Promise<void>;
  onMistake: (question: MCQQuestion) => void;
  onNext: () => void;
}

export function Round1MCQCard({
  question,
  round = 1,
  onAnswer,
  onMistake,
  onNext,
}: Round1MCQCardProps) {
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
        question_type: 'mcq_vi',
        is_correct: isCorrect,
        response_ms: responseMs,
      });

      if (!isCorrect) {
        onMistake(question);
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

  return (
    <GlassCard variant="hero" className="flex flex-col gap-5 p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center rounded-full bg-[#007AFF]/12 px-3.5 py-1 text-xs font-semibold text-[#007AFF]">
          {round === 5 ? t('round1.mcqReviewBadge') : t('round1.mcqBadge')}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {question.source === 'retention_check' ? (
            <span className="rounded-full bg-amber-100/85 px-3 py-1 text-xs font-semibold text-amber-800">
              {t('round1.retentionBadge')}
            </span>
          ) : null}
          {question.part_of_speech ? (
            <span className="rounded-full border border-white/85 bg-white/65 px-3 py-1 text-xs font-medium text-[#475569]">
              {question.part_of_speech}
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
          {question.term}
        </h2>
        {question.phonetic ? (
          <p className="text-sm font-medium text-[#64748B]">{question.phonetic}</p>
        ) : null}
        <div className="pt-1">
          <AudioButton text={question.term} label={t('audio.listen')} />
        </div>
      </div>

      <NoteDrawer note={question.note_vi} />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {question.options.map((option, idx) => {
          const isCorrectOption = idx === question.answer_index;
          const isWrongPicked = isAnswered && selectedIndex === idx && !isCorrectOption;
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
              key={`${question.word_id}-opt-${idx}`}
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
              <span className="flex items-center gap-3">
                <span className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-300/80 bg-white/80 text-xs font-semibold text-[#475569] tabular-nums desktop:inline-flex">
                  {idx + 1}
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
          <motion.button
            key="next-cta"
            type="button"
            data-next-cta="true"
            onClick={onNext}
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.965 }}
            transition={SPRING_SNAPPY}
            className="cta-pill inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
          >
            <span>{t('common.next')}</span>
            <ArrowRightIcon size={18} />
          </motion.button>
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
            Space
          </kbd>
          <span>{t('common.shortcuts.listen')}</span>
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
