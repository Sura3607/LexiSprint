import { useCallback, useEffect, useRef, useState } from 'react';
import { GlassCard } from '../components/GlassCard';
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  LightbulbIcon,
  XCircleIcon,
} from '../components/Icons';
import type { AnswerRequest, ScenarioQuestion } from '../lib/api';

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
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [explanationOpen, setExplanationOpen] = useState(false);
  const questionStartRef = useRef<number>(Date.now());

  useEffect(() => {
    setSelectedIndex(null);
    setExplanationOpen(false);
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
  const contextLabel = question.context.trim() || 'Daily';
  const hasExplanation = question.explanation.trim().length > 0;

  return (
    <GlassCard variant="hero" className="flex flex-col gap-5 p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center rounded-full bg-[#007AFF]/12 px-3.5 py-1 text-xs font-semibold text-[#007AFF]">
          {round === 5 ? 'Ôn lại · Tình huống thực tế' : 'Vòng 3 · Tình huống thực tế'}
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
            'mat-ios-glass border-white/85 text-[#0F172A] hover:border-[#38BDF8]/80';
          if (isCorrectHighlight) {
            stateClass =
              'border-[#10B981] bg-emerald-50/90 text-[#065F46] shadow-[0_8px_20px_-8px_rgba(16,185,129,0.45)]';
          } else if (isWrongPicked) {
            stateClass =
              'animate-shake-x motion-reduce:animate-none border-[#F43F5E] bg-rose-50/90 text-[#9F1239] shadow-[0_8px_20px_-8px_rgba(244,63,94,0.4)]';
          } else if (isAnswered) {
            stateClass = 'mat-ios-glass border-white/60 text-[#64748B] opacity-60';
          }

          return (
            <button
              key={`${question.word_id}-scn-${idx}`}
              type="button"
              disabled={isAnswered}
              onClick={() => handleSelect(idx)}
              className={`spring-btn flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 rounded-[22px] border px-4 py-3.5 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-default sm:text-base ${stateClass}`}
            >
              <span className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-300/80 bg-white/85 text-xs font-bold text-[#0F172A]">
                  {OPTION_LETTERS[idx] ?? String(idx + 1)}
                </span>
                <span>{option}</span>
              </span>

              {isCorrectHighlight ? (
                <CheckCircleIcon size={20} className="shrink-0 text-[#10B981]" />
              ) : isWrongPicked ? (
                <XCircleIcon size={20} className="shrink-0 text-[#F43F5E]" />
              ) : null}
            </button>
          );
        })}
      </div>

      {isAnswered ? (
        <div className="flex flex-col gap-3">
          <div
            className={`rounded-2xl border px-4 py-2.5 text-sm font-semibold ${
              isPickedCorrect
                ? 'border-emerald-200 bg-emerald-50/85 text-[#065F46]'
                : 'border-rose-200 bg-rose-50/85 text-[#9F1239]'
            }`}
          >
            {isPickedCorrect
              ? 'Chính xác! Diễn đạt tự nhiên cho ngữ cảnh này.'
              : 'Chưa tự nhiên lắm — xem đáp án đúng được tô xanh.'}
          </div>

          {hasExplanation ? (
            <div className="w-full">
              <button
                type="button"
                onClick={() => setExplanationOpen((prev) => !prev)}
                aria-expanded={explanationOpen}
                className="spring-btn mat-ios-glass inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-[#475569] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
              >
                <LightbulbIcon size={17} className="text-[#007AFF]" />
                <span>Giải thích</span>
                <ChevronDownIcon
                  size={16}
                  className={`transition-transform duration-200 motion-reduce:transition-none ${
                    explanationOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {explanationOpen ? (
                <div className="animate-pop-in motion-reduce:animate-none mat-ios-glass mt-2.5 rounded-[22px] px-4 py-3 text-left text-sm leading-relaxed text-[#475569]">
                  {question.explanation}
                </div>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            data-next-cta="true"
            onClick={onNext}
            className="cta-pill spring-btn animate-pop-in motion-reduce:animate-none inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
          >
            <span>Tiếp</span>
            <ArrowRightIcon size={18} />
          </button>
        </div>
      ) : null}

      <div className="hidden items-center justify-center gap-4 text-xs text-[#64748B] desktop:inline-flex">
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded-md border border-white/85 bg-white/75 px-1.5 py-0.5 font-sans font-semibold text-[#475569]">
            1–4
          </kbd>
          <span>Chọn</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded-md border border-white/85 bg-white/75 px-1.5 py-0.5 font-sans font-semibold text-[#475569]">
            Enter
          </kbd>
          <span>Tiếp</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded-md border border-white/85 bg-white/75 px-1.5 py-0.5 font-sans font-semibold text-[#475569]">
            ESC
          </kbd>
          <span>Thoát</span>
        </span>
      </div>
    </GlassCard>
  );
}
