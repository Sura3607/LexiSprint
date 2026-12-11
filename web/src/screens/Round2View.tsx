import { useCallback, useEffect, useRef, useState } from 'react';
import { GlassCard } from '../components/GlassCard';
import { ArrowRightIcon, CheckCircleIcon, XCircleIcon } from '../components/Icons';
import type {
  AnswerRequest,
  FillBlankQuestion,
  PairMatchBoard,
  PairMatchItem,
} from '../lib/api';
import { initPairBoard, selectPairTile, type PairBoardState } from '../lib/pairMatch';

export interface Round2FillBlankViewProps {
  question: FillBlankQuestion;
  round?: number;
  onAnswer: (req: AnswerRequest) => void | Promise<void>;
  onMistake: (question: FillBlankQuestion) => void;
  onNext: () => void;
}

function renderBlankedSentence(
  sentence: string,
  chosenWord: string | null,
  isCorrect: boolean
) {
  const parts = sentence.split(/(__{3,})/);
  return parts.map((part, idx) => {
    if (!/^__{3,}$/.test(part)) {
      return <span key={`seg-${idx}`}>{part}</span>;
    }

    if (chosenWord === null) {
      return (
        <span
          key={`seg-${idx}`}
          className="mx-1 inline-flex items-center rounded-full border border-[#38BDF8]/70 bg-[#007AFF]/10 px-3 py-0.5 font-semibold text-[#007AFF]"
        >
          {part}
        </span>
      );
    }

    return (
      <span
        key={`seg-${idx}`}
        className={`mx-1 inline-flex items-center rounded-full border px-3 py-0.5 font-semibold ${
          isCorrect
            ? 'border-[#10B981] bg-emerald-50/90 text-[#065F46]'
            : 'border-[#F43F5E] bg-rose-50/90 text-[#9F1239]'
        }`}
      >
        {chosenWord}
      </span>
    );
  });
}

export function Round2FillBlankView({
  question,
  round = 2,
  onAnswer,
  onMistake,
  onNext,
}: Round2FillBlankViewProps) {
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
        question_type: 'fill_blank',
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
  const chosenWord = isAnswered ? (question.options[selectedIndex] ?? null) : null;
  const isPickedCorrect = selectedIndex === question.answer_index;

  return (
    <GlassCard variant="hero" className="flex flex-col gap-5 p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center rounded-full bg-[#007AFF]/12 px-3.5 py-1 text-xs font-semibold text-[#007AFF]">
          {round === 5 ? 'Ôn lại · Điền từ vào chỗ trống' : 'Vòng 2 · Điền từ vào chỗ trống'}
        </span>
      </div>

      <div className="flex flex-col gap-3">
        <p className="text-lg font-semibold leading-relaxed text-[#0F172A] sm:text-xl">
          {renderBlankedSentence(question.sentence_blanked, chosenWord, isPickedCorrect)}
        </p>

        <GlassCard variant="secondary" className="bg-white/45 px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-[#64748B]">
            Gợi ý nghĩa
          </p>
          <p className="mt-0.5 text-sm font-semibold text-[#475569] sm:text-base">
            {question.meaning_vi}
          </p>
        </GlassCard>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {question.options.map((option, idx) => {
          const isCorrectOption = idx === question.answer_index;
          const isWrongPicked = isAnswered && selectedIndex === idx && !isCorrectOption;
          const isCorrectHighlight = isAnswered && isCorrectOption;

          let stateClass =
            'mat-ios-glass border-white/85 text-[#0F172A] hover:border-[#38BDF8]/80';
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
            <button
              key={`${question.word_id}-fill-${idx}`}
              type="button"
              disabled={isAnswered}
              onClick={() => handleSelect(idx)}
              className={`spring-btn flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 rounded-[22px] border px-4 py-3.5 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-default sm:text-base ${stateClass}`}
            >
              <span className="flex items-center gap-3">
                <span className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-300/80 bg-white/80 text-xs font-semibold text-[#475569] tabular-nums desktop:inline-flex">
                  {idx + 1}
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
        <button
          type="button"
          data-next-cta="true"
          onClick={onNext}
          className="cta-pill spring-btn animate-pop-in inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
        >
          <span>Tiếp</span>
          <ArrowRightIcon size={18} />
        </button>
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

export interface Round2PairMatchViewProps {
  board: PairMatchBoard;
  initialClearedIds?: number[];
  onAnswer: (req: AnswerRequest) => void | Promise<void>;
  onMistake: (item: PairMatchItem) => void;
  onNext: () => void;
}

function buildInitialBoardState(
  board: PairMatchBoard,
  initialClearedIds?: number[]
): PairBoardState {
  const base = initPairBoard(board.pairs);
  if (!initialClearedIds || initialClearedIds.length === 0) {
    return base;
  }
  const validIds = new Set(board.pairs.map((p) => p.word_id));
  const clearedIds = Array.from(new Set(initialClearedIds.filter((id) => validIds.has(id))));
  return {
    ...base,
    clearedIds,
    completed: clearedIds.length === board.pairs.length,
  };
}

function getPairTileClass(
  isCleared: boolean,
  isWrong: boolean,
  isSelected: boolean
): string {
  if (isCleared) {
    return 'border-[#10B981] bg-emerald-50/90 text-[#065F46] opacity-70';
  }
  if (isWrong) {
    return 'animate-shake-x border-[#F43F5E] bg-rose-50/90 text-[#9F1239] shadow-[0_8px_20px_-8px_rgba(244,63,94,0.4)]';
  }
  if (isSelected) {
    return 'border-[#007AFF] bg-[#007AFF]/12 text-[#007AFF] shadow-[0_8px_20px_-8px_rgba(0,122,255,0.35)]';
  }
  return 'mat-ios-glass border-white/85 text-[#0F172A] hover:border-[#38BDF8]/80';
}

export function Round2PairMatchView({
  board,
  initialClearedIds,
  onAnswer,
  onMistake,
  onNext,
}: Round2PairMatchViewProps) {
  const [boardState, setBoardState] = useState<PairBoardState>(() =>
    buildInitialBoardState(board, initialClearedIds)
  );
  const loggedWordIdsRef = useRef<Set<number>>(new Set(boardState.clearedIds));
  const lastEventRef = useRef<number>(Date.now());
  const isFirstRenderRef = useRef<boolean>(true);
  const initialClearedKey = (initialClearedIds ?? []).join(',');

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    const nextState = buildInitialBoardState(board, initialClearedIds);
    setBoardState(nextState);
    loggedWordIdsRef.current = new Set(nextState.clearedIds);
    lastEventRef.current = Date.now();
  }, [board, initialClearedKey]);

  const handleTileClick = useCallback(
    (side: 'en' | 'vi', id: number) => {
      const result = selectPairTile(boardState, side, id);
      setBoardState(result.state);

      if (result.outcome === 'matched' && result.matchedWordID !== undefined) {
        const wordId = result.matchedWordID;
        if (!loggedWordIdsRef.current.has(wordId)) {
          loggedWordIdsRef.current.add(wordId);
          const responseMs = Math.max(0, Date.now() - lastEventRef.current);
          lastEventRef.current = Date.now();
          void onAnswer({
            word_id: wordId,
            round: 2,
            question_type: 'pair_match',
            is_correct: true,
            response_ms: responseMs,
          });
        }
      } else if (result.outcome === 'mismatch' && result.wrongWordID !== undefined) {
        const wordId = result.wrongWordID;
        if (!loggedWordIdsRef.current.has(wordId)) {
          loggedWordIdsRef.current.add(wordId);
          const responseMs = Math.max(0, Date.now() - lastEventRef.current);
          lastEventRef.current = Date.now();
          void onAnswer({
            word_id: wordId,
            round: 2,
            question_type: 'pair_match',
            is_correct: false,
            response_ms: responseMs,
          });
          const wrongItem = board.pairs.find((p) => p.word_id === wordId);
          if (wrongItem) {
            onMistake(wrongItem);
          }
        }
      }
    },
    [board.pairs, boardState, onAnswer, onMistake]
  );

  useEffect(() => {
    if (!boardState.completed) {
      return;
    }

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
      onNext();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [boardState.completed, onNext]);

  return (
    <GlassCard variant="hero" className="flex flex-col gap-5 p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center rounded-full bg-[#007AFF]/12 px-3.5 py-1 text-xs font-semibold text-[#007AFF]">
          Vòng 2 · Ghép cặp nhanh
        </span>
        <span className="rounded-full border border-white/85 bg-white/65 px-3 py-1 text-xs font-semibold text-[#475569] tabular-nums">
          {`${boardState.clearedIds.length}/${boardState.enItems.length} cặp`}
        </span>
      </div>

      <p className="text-sm font-medium text-[#475569]">
        Chạm 1 từ tiếng Anh và 1 nghĩa tiếng Việt tương ứng để ghép cặp.
      </p>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-3" aria-label="Cột tiếng Anh">
          {boardState.enItems.map((item) => {
            const isCleared = boardState.clearedIds.includes(item.word_id);
            const isWrong = boardState.wrongPair?.enId === item.word_id;
            const isSelected = boardState.selectedEnId === item.word_id;

            return (
              <button
                key={`en-${item.word_id}`}
                type="button"
                disabled={isCleared}
                aria-pressed={isCleared ? undefined : isSelected}
                onClick={() => handleTileClick('en', item.word_id)}
                className={`spring-btn flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-2 rounded-[20px] border px-3.5 py-3 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-default sm:text-base ${getPairTileClass(isCleared, isWrong, isSelected)}`}
              >
                <span>{item.term}</span>
                {isCleared ? (
                  <CheckCircleIcon size={18} className="shrink-0 text-[#10B981]" />
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-3" aria-label="Cột tiếng Việt">
          {boardState.viItems.map((item) => {
            const isCleared = boardState.clearedIds.includes(item.word_id);
            const isWrong = boardState.wrongPair?.viId === item.word_id;
            const isSelected = boardState.selectedViId === item.word_id;

            return (
              <button
                key={`vi-${item.word_id}`}
                type="button"
                disabled={isCleared}
                aria-pressed={isCleared ? undefined : isSelected}
                onClick={() => handleTileClick('vi', item.word_id)}
                className={`spring-btn flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-2 rounded-[20px] border px-3.5 py-3 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-default sm:text-base ${getPairTileClass(isCleared, isWrong, isSelected)}`}
              >
                <span>{item.meaning_vi}</span>
                {isCleared ? (
                  <CheckCircleIcon size={18} className="shrink-0 text-[#10B981]" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {boardState.completed ? (
        <button
          type="button"
          data-next-cta="true"
          onClick={onNext}
          className="cta-pill spring-btn animate-pop-in inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
        >
          <span>Tiếp</span>
          <ArrowRightIcon size={18} />
        </button>
      ) : null}

      <div className="hidden items-center justify-center gap-4 text-xs text-[#64748B] desktop:inline-flex">
        {boardState.completed ? (
          <span className="inline-flex items-center gap-1.5">
            <kbd className="rounded-md border border-white/85 bg-white/75 px-1.5 py-0.5 font-sans font-semibold text-[#475569]">
              Enter
            </kbd>
            <span>Tiếp</span>
          </span>
        ) : null}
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
