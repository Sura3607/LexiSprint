import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { AudioButton } from '../components/AudioButton';
import { GlassCard } from '../components/GlassCard';
import { ArrowRightIcon, CheckCircleIcon, XCircleIcon } from '../components/Icons';
import type { AnswerRequest, WordTilesQuestion } from '../lib/api';
import { cn } from '../lib/cn';
import {
  APPLE_EASE,
  CORRECT_PULSE_TRANSITION,
  SPRING_SNAPPY,
  WRONG_SHAKE_TRANSITION,
  WRONG_SHAKE_X,
} from '../lib/motion';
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
  const { t } = useTranslation();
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
          {round === 5 ? t('round4.reviewBadge') : t('round4.badge')}
        </span>
      </div>

      <div className="flex flex-col gap-3">
        <GlassCard variant="secondary" className="bg-white/45 p-4 sm:p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-[#64748B]">
            {t('round4.promptLabel')}
          </p>
          <p className="mt-1 text-lg font-semibold leading-snug text-[#0F172A]">
            {question.meaning_vi}
          </p>
        </GlassCard>

        {question.example_en.trim() ? (
          <div>
            <AudioButton
              text={question.example_en}
              label={t('round4.listenHint')}
              showSlowToggle
            />
          </div>
        ) : null}
      </div>

      <motion.div
        role="group"
        aria-label={t('round4.trayAria')}
        animate={
          checkedResult === false
            ? { x: WRONG_SHAKE_X }
            : checkedResult === true
              ? { scale: [1, 1.015, 1] }
              : { x: 0, scale: 1 }
        }
        transition={
          checkedResult === false
            ? WRONG_SHAKE_TRANSITION
            : checkedResult === true
              ? CORRECT_PULSE_TRANSITION
              : SPRING_SNAPPY
        }
        className={cn(
          'flex min-h-[80px] flex-wrap items-center gap-2 rounded-[24px] border p-3.5 shadow-[inset_0_2px_6px_rgba(15,23,42,0.06)] transition-colors duration-200',
          trayToneClass
        )}
      >
        {tilesState.tray.length === 0 ? (
          <span className="px-1 text-sm text-[#64748B]">
            {t('round4.trayPlaceholder')}
          </span>
        ) : (
          <AnimatePresence mode="popLayout">
            {tilesState.tray.map((tile) => (
              <motion.button
                key={`tray-${tile.tileId}`}
                layout
                type="button"
                disabled={isChecked}
                onClick={() => handleTrayTap(tile.tileId)}
                initial={{ opacity: 0, scale: 0.85, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.85, y: 6 }}
                whileTap={!isChecked ? { scale: 0.94 } : undefined}
                transition={SPRING_SNAPPY}
                className="animate-pop-in motion-reduce:animate-none mat-ios-glass mat-ios-glass-hover inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-[18px] border border-white/90 px-4 py-2 text-sm font-semibold text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-default sm:text-base"
              >
                {tile.text}
              </motion.button>
            ))}
          </AnimatePresence>
        )}
      </motion.div>

      <div
        role="group"
        aria-label={t('round4.bankAria')}
        className="flex flex-wrap items-center gap-2.5"
      >
        {tilesState.bank.map((tile) => {
          const isUsed = tilesState.usedIds.includes(tile.tileId);
          return (
            <motion.button
              key={`bank-${tile.tileId}`}
              type="button"
              disabled={isUsed || isChecked}
              onClick={() => handleBankTap(tile.tileId)}
              whileHover={!isUsed && !isChecked ? { y: -1.5 } : undefined}
              whileTap={!isUsed && !isChecked ? { scale: 0.94 } : undefined}
              animate={{ opacity: isUsed ? 0.38 : 1, scale: isUsed ? 0.96 : 1 }}
              transition={SPRING_SNAPPY}
              className={cn(
                'inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-[18px] border px-4 py-2 text-sm font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-default sm:text-base',
                isUsed
                  ? 'border-white/50 bg-white/30 text-[#94A3B8]'
                  : 'mat-ios-glass mat-ios-glass-hover border-white/85 text-[#0F172A] hover:border-[#38BDF8]/80'
              )}
            >
              {tile.text}
            </motion.button>
          );
        })}
      </div>

      <AnimatePresence>
        {checkedResult === true ? (
          <motion.div
            key="r4-correct"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: APPLE_EASE }}
            className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/85 px-4 py-3 text-sm font-semibold text-[#065F46]"
          >
            <CheckCircleIcon size={20} className="shrink-0 text-[#10B981]" />
            <span>{t('round4.correctFeedback')}</span>
          </motion.div>
        ) : checkedResult === false ? (
          <motion.div
            key="r4-wrong"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: APPLE_EASE }}
            className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50/85 px-4 py-3 text-sm text-[#9F1239]"
          >
            <XCircleIcon size={20} className="mt-0.5 shrink-0 text-[#F43F5E]" />
            <div>
              <p className="font-semibold">{t('round4.wrongFeedbackTitle')}</p>
              <p className="mt-0.5 font-bold text-[#0F172A]">{expectedSentence}</p>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {!isChecked ? (
        <motion.button
          type="button"
          data-next-cta="true"
          disabled={tilesState.tray.length === 0}
          onClick={handleCheck}
          whileHover={tilesState.tray.length > 0 ? { y: -1 } : undefined}
          whileTap={tilesState.tray.length > 0 ? { scale: 0.965 } : undefined}
          transition={SPRING_SNAPPY}
          className={cn(
            'inline-flex min-h-[52px] w-full items-center justify-center rounded-full px-6 text-base font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]',
            tilesState.tray.length > 0
              ? 'cta-pill cursor-pointer'
              : 'cursor-not-allowed border border-white/70 bg-white/50 text-[#94A3B8]'
          )}
        >
          {t('round4.checkSentence')}
        </motion.button>
      ) : (
        <motion.button
          type="button"
          data-next-cta="true"
          onClick={onNext}
          initial={{ opacity: 0, y: 8, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.965 }}
          transition={SPRING_SNAPPY}
          className="cta-pill inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
        >
          <span>{t('common.next')}</span>
          <ArrowRightIcon size={18} />
        </motion.button>
      )}

      <div className="hidden items-center justify-center gap-4 text-xs text-[#64748B] desktop:inline-flex">
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded-md border border-white/85 bg-white/75 px-1.5 py-0.5 font-sans font-semibold text-[#475569]">
            Enter
          </kbd>
          <span>
            {isChecked ? t('common.shortcuts.next') : t('common.shortcuts.check')}
          </span>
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
