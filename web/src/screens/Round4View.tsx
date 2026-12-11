import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioButton } from '../components/AudioButton';
import { GlassCard } from '../components/GlassCard';
import { ArrowRightIcon, CheckCircleIcon, XCircleIcon } from '../components/Icons';
import type { AnswerRequest, WordTilesQuestion } from '../lib/api';
import {
  checkTilesAnswer,
  initTilesState,
  tapBankTile,
  tapTrayTile,
  type WordTilesState,
} from '../lib/wordTiles';

export interface Round4ViewProps {
  question: WordTilesQuestion;
  round?: number;
  onAnswer: (req: AnswerRequest) => void | Promise<void>;
  onMistake?: () => void;
  onNext: () => void;
}

export function Round4View({
  question,
  round = 4,
  onAnswer,
  onMistake,
  onNext,
}: Round4ViewProps) {
  const [tilesState, setTilesState] = useState<WordTilesState>(() =>
    initTilesState(question.tiles, question.expected_tiles)
  );
  const [checkedResult, setCheckedResult] = useState<boolean | null>(null);
  const questionStartRef = useRef<number>(Date.now());
  const isFirstRenderRef = useRef(true);

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    setTilesState(initTilesState(question.tiles, question.expected_tiles));
    setCheckedResult(null);
    questionStartRef.current = Date.now();
  }, [question]);

  const isChecked = checkedResult !== null;

  const handleBankTap = useCallback(
    (tileId: string) => {
      if (isChecked) {
        return;
      }
      setTilesState((prev) => tapBankTile(prev, tileId));
    },
    [isChecked]
  );

  const handleTrayTap = useCallback(
    (tileId: string) => {
      if (isChecked) {
        return;
      }
      setTilesState((prev) => tapTrayTile(prev, tileId));
    },
    [isChecked]
  );

  const handleCheck = useCallback(() => {
    if (isChecked || tilesState.tray.length === 0) {
      return;
    }

    const isCorrect = checkTilesAnswer(tilesState);
    const responseMs = Math.max(0, Date.now() - questionStartRef.current);

    setCheckedResult(isCorrect);
    void onAnswer({
      word_id: question.word_id,
      round,
      question_type: 'word_tiles',
      is_correct: isCorrect,
      response_ms: responseMs,
    });

    if (!isCorrect) {
      onMistake?.();
    }
  }, [isChecked, onAnswer, onMistake, question.word_id, round, tilesState]);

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
      if (!isChecked && tilesState.tray.length > 0) {
        e.preventDefault();
        handleCheck();
      } else if (isChecked) {
        e.preventDefault();
        onNext();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleCheck, isChecked, onNext, tilesState.tray.length]);

  const expectedSentence =
    question.expected_tiles.join(' ').trim() || question.example_en;

  let trayToneClass = 'border-white/80 bg-white/45';
  if (checkedResult === true) {
    trayToneClass =
      'border-[#10B981] bg-emerald-50/85 shadow-[0_8px_20px_-8px_rgba(16,185,129,0.35)]';
  } else if (checkedResult === false) {
    trayToneClass =
      'animate-shake-x motion-reduce:animate-none border-[#F43F5E] bg-rose-50/85 shadow-[0_8px_20px_-8px_rgba(244,63,94,0.35)]';
  }

  return (
    <GlassCard variant="hero" className="flex flex-col gap-5 p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center rounded-full bg-[#007AFF]/12 px-3.5 py-1 text-xs font-semibold text-[#007AFF]">
          {round === 5 ? 'Ôn lại · Sắp xếp câu' : 'Vòng 4 · Sắp xếp câu'}
        </span>
      </div>

      <div className="flex flex-col gap-3">
        <GlassCard variant="secondary" className="bg-white/45 p-4 sm:p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-[#64748B]">
            Diễn đạt lại sang tiếng Anh
          </p>
          <p className="mt-1 text-lg font-semibold leading-snug text-[#0F172A]">
            {question.meaning_vi}
          </p>
        </GlassCard>

        {question.example_en.trim() ? (
          <div>
            <AudioButton text={question.example_en} label="Nghe gợi ý" showSlowToggle />
          </div>
        ) : null}
      </div>

      <div
        role="group"
        aria-label="Khay câu trả lời"
        className={`flex min-h-[80px] flex-wrap items-center gap-2 rounded-[24px] border p-3.5 shadow-[inset_0_2px_6px_rgba(15,23,42,0.06)] transition-colors ${trayToneClass}`}
      >
        {tilesState.tray.length === 0 ? (
          <span className="px-1 text-sm text-[#64748B]">
            Chạm các thẻ từ bên dưới theo đúng thứ tự để ghép câu.
          </span>
        ) : (
          tilesState.tray.map((tile) => (
            <button
              key={`tray-${tile.tileId}`}
              type="button"
              disabled={isChecked}
              onClick={() => handleTrayTap(tile.tileId)}
              className="spring-btn animate-pop-in motion-reduce:animate-none mat-ios-glass inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-[18px] border border-white/90 px-4 py-2 text-sm font-semibold text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-default sm:text-base"
            >
              {tile.text}
            </button>
          ))
        )}
      </div>

      <div
        role="group"
        aria-label="Ngân hàng từ"
        className="flex flex-wrap items-center gap-2.5"
      >
        {tilesState.bank.map((tile) => {
          const isUsed = tilesState.usedIds.includes(tile.tileId);
          return (
            <button
              key={`bank-${tile.tileId}`}
              type="button"
              disabled={isUsed || isChecked}
              onClick={() => handleBankTap(tile.tileId)}
              className={`spring-btn inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-[18px] border px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-default sm:text-base ${
                isUsed
                  ? 'border-white/50 bg-white/30 text-[#94A3B8] opacity-40'
                  : 'mat-ios-glass border-white/85 text-[#0F172A] hover:border-[#38BDF8]/80'
              }`}
            >
              {tile.text}
            </button>
          );
        })}
      </div>

      {checkedResult === true ? (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/85 px-4 py-3 text-sm font-semibold text-[#065F46]">
          <CheckCircleIcon size={20} className="shrink-0 text-[#10B981]" />
          <span>Chính xác! Câu hoàn chỉnh tự nhiên.</span>
        </div>
      ) : checkedResult === false ? (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50/85 px-4 py-3 text-sm text-[#9F1239]">
          <XCircleIcon size={20} className="mt-0.5 shrink-0 text-[#F43F5E]" />
          <div>
            <p className="font-semibold">Chưa đúng thứ tự. Đáp án chuẩn:</p>
            <p className="mt-0.5 font-bold text-[#0F172A]">{expectedSentence}</p>
          </div>
        </div>
      ) : null}

      {!isChecked ? (
        <button
          type="button"
          data-next-cta="true"
          disabled={tilesState.tray.length === 0}
          onClick={handleCheck}
          className={`spring-btn inline-flex min-h-[52px] w-full items-center justify-center rounded-full px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] ${
            tilesState.tray.length > 0
              ? 'cta-pill cursor-pointer'
              : 'cursor-not-allowed border border-white/70 bg-white/50 text-[#94A3B8]'
          }`}
        >
          Kiểm tra câu
        </button>
      ) : (
        <button
          type="button"
          data-next-cta="true"
          onClick={onNext}
          className="cta-pill spring-btn animate-pop-in motion-reduce:animate-none inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
        >
          <span>Tiếp</span>
          <ArrowRightIcon size={18} />
        </button>
      )}

      <div className="hidden items-center justify-center gap-4 text-xs text-[#64748B] desktop:inline-flex">
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded-md border border-white/85 bg-white/75 px-1.5 py-0.5 font-sans font-semibold text-[#475569]">
            Enter
          </kbd>
          <span>{isChecked ? 'Tiếp' : 'Kiểm tra'}</span>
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
