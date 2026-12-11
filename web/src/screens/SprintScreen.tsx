import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { GlassCard } from '../components/GlassCard';
import { CloseIcon, RefreshIcon } from '../components/Icons';
import {
  completeSession,
  submitAnswer,
  type AnswerRequest,
  type AnswerResponse,
  type FillBlankQuestion,
  type IntroWord,
  type MCQQuestion,
  type PairMatchBoard,
  type PairMatchItem,
  type QuestionType,
  type ScenarioQuestion,
  type SessionCompleteResponse,
  type SessionStartResponse,
  type WordTilesQuestion,
} from '../lib/api';
import { APPLE_EASE, SPRING_SNAPPY, cardStageVariants } from '../lib/motion';
import { speak, stop } from '../lib/speech';
import { Round1IntroCard, Round1MCQCard } from './Round1View';
import { Round2FillBlankView, Round2PairMatchView } from './Round2View';
import { Round3View } from './Round3View';
import { Round4View } from './Round4View';
import { SummaryView } from './SummaryView';

export type SprintStep =
  | { kind: 'intro'; word: IntroWord; introIndex: number; introTotal: number }
  | { kind: 'round1_mcq'; question: MCQQuestion }
  | { kind: 'round2_fill_blank'; question: FillBlankQuestion }
  | { kind: 'round2_pair_match'; board: PairMatchBoard }
  | { kind: 'round3_scenario'; question: ScenarioQuestion }
  | { kind: 'round4_word_tiles'; question: WordTilesQuestion };

export interface MistakeItem {
  word_id: number;
  round: number;
  question_type: QuestionType;
  attempt?: number;
  mcq?: MCQQuestion;
  fillBlank?: FillBlankQuestion;
  scenario?: ScenarioQuestion;
  wordTiles?: WordTilesQuestion;
}

export interface SprintScreenProps {
  session: SessionStartResponse;
  onExit: () => void;
  onComplete?: (res: SessionCompleteResponse) => void;
  submitAnswerFn?: (sessionId: string, req: AnswerRequest) => Promise<AnswerResponse>;
  completeSessionFn?: (
    sessionId: string,
    durationSeconds: number
  ) => Promise<SessionCompleteResponse>;
}

type SprintPhase = 'rounds' | 'mistake_review' | 'completing' | 'summary';

type ResolvedMistakeQuestion =
  | { kind: 'mcq'; question: MCQQuestion }
  | { kind: 'fill_blank'; question: FillBlankQuestion }
  | { kind: 'scenario'; question: ScenarioQuestion }
  | { kind: 'word_tiles'; question: WordTilesQuestion };

/**
 * Builds the ordered sprint step list for Rounds 1–4, skipping intro cards
 * on resume and filtering out questions already logged in `session.answered_logs`.
 */
export function buildInitialSteps(session: SessionStartResponse): SprintStep[] {
  const steps: SprintStep[] = [];
  const isResume = session.answered_logs.length > 0;

  if (!isResume) {
    const introTotal = session.intro_words.length;
    session.intro_words.forEach((word, introIndex) => {
      steps.push({ kind: 'intro', word, introIndex, introTotal });
    });
  }

  const answeredRound1 = new Set<number>();
  const answeredFillBlank = new Set<number>();
  const answeredPairMatch = new Set<number>();
  const answeredRound3 = new Set<number>();
  const answeredRound4 = new Set<number>();

  for (const log of session.answered_logs) {
    if (log.round === 1 && log.question_type === 'mcq_vi') {
      answeredRound1.add(log.word_id);
    } else if (log.round === 2 && log.question_type === 'fill_blank') {
      answeredFillBlank.add(log.word_id);
    } else if (log.round === 2 && log.question_type === 'pair_match') {
      answeredPairMatch.add(log.word_id);
    } else if (log.round === 3 && log.question_type === 'scenario') {
      answeredRound3.add(log.word_id);
    } else if (log.round === 4 && log.question_type === 'word_tiles') {
      answeredRound4.add(log.word_id);
    }
  }

  for (const question of session.rounds.round1_mcq) {
    if (!answeredRound1.has(question.word_id)) {
      steps.push({ kind: 'round1_mcq', question });
    }
  }

  for (const question of session.rounds.round2_fill_blank) {
    if (!answeredFillBlank.has(question.word_id)) {
      steps.push({ kind: 'round2_fill_blank', question });
    }
  }

  for (const board of session.rounds.round2_pair_match) {
    const allPairsAnswered = board.pairs.every((pair) =>
      answeredPairMatch.has(pair.word_id)
    );
    if (!allPairsAnswered) {
      steps.push({ kind: 'round2_pair_match', board });
    }
  }

  for (const question of session.rounds.round3_scenarios) {
    if (!answeredRound3.has(question.word_id)) {
      steps.push({ kind: 'round3_scenario', question });
    }
  }

  for (const question of session.rounds.round4_word_tiles) {
    if (!answeredRound4.has(question.word_id)) {
      steps.push({ kind: 'round4_word_tiles', question });
    }
  }

  return steps;
}

export function buildInitialMistakeQueue(session: SessionStartResponse): MistakeItem[] {
  const queue: MistakeItem[] = [];

  for (const log of session.answered_logs) {
    if (log.round <= 4 && !log.is_correct) {
      const exists = queue.some(
        (item) =>
          item.word_id === log.word_id &&
          item.round === log.round &&
          item.question_type === log.question_type
      );
      if (!exists) {
        queue.push({
          word_id: log.word_id,
          round: log.round,
          question_type: log.question_type,
          attempt: 0,
          mcq:
            log.question_type === 'mcq_vi' || log.question_type === 'pair_match'
              ? session.rounds.round1_mcq.find((q) => q.word_id === log.word_id)
              : undefined,
          fillBlank:
            log.question_type === 'fill_blank'
              ? session.rounds.round2_fill_blank.find((q) => q.word_id === log.word_id)
              : undefined,
          scenario:
            log.question_type === 'scenario'
              ? session.rounds.round3_scenarios.find((q) => q.word_id === log.word_id)
              : undefined,
          wordTiles:
            log.question_type === 'word_tiles'
              ? session.rounds.round4_word_tiles.find((q) => q.word_id === log.word_id)
              : undefined,
        });
      }
    } else if (log.round === 5 && log.is_correct) {
      let idx = queue.findIndex(
        (item) =>
          item.word_id === log.word_id &&
          item.question_type === log.question_type
      );
      if (idx === -1 && log.question_type === 'mcq_vi') {
        idx = queue.findIndex(
          (item) =>
            item.word_id === log.word_id &&
            item.question_type === 'pair_match'
        );
      }
      if (idx !== -1) {
        queue.splice(idx, 1);
      }
    }
  }

  return queue;
}

function resolveMistakeQuestion(
  session: SessionStartResponse,
  item: MistakeItem | undefined
): ResolvedMistakeQuestion | null {
  if (!item) {
    return null;
  }

  const findMcq = () =>
    item.mcq ?? session.rounds.round1_mcq.find((q) => q.word_id === item.word_id);
  const findFill = () =>
    item.fillBlank ??
    session.rounds.round2_fill_blank.find((q) => q.word_id === item.word_id);
  const findScenario = () =>
    item.scenario ??
    session.rounds.round3_scenarios.find((q) => q.word_id === item.word_id);
  const findTiles = () =>
    item.wordTiles ??
    session.rounds.round4_word_tiles.find((q) => q.word_id === item.word_id);

  switch (item.question_type) {
    case 'mcq_vi':
    case 'pair_match': {
      const mcq = findMcq();
      if (mcq) return { kind: 'mcq', question: mcq };
      break;
    }
    case 'fill_blank': {
      const fill = findFill();
      if (fill) return { kind: 'fill_blank', question: fill };
      break;
    }
    case 'scenario': {
      const scenario = findScenario();
      if (scenario) return { kind: 'scenario', question: scenario };
      break;
    }
    case 'word_tiles': {
      const tiles = findTiles();
      if (tiles) return { kind: 'word_tiles', question: tiles };
      break;
    }
  }

  const fallbackMcq = findMcq();
  if (fallbackMcq) return { kind: 'mcq', question: fallbackMcq };
  const fallbackFill = findFill();
  if (fallbackFill) return { kind: 'fill_blank', question: fallbackFill };
  const fallbackScenario = findScenario();
  if (fallbackScenario) return { kind: 'scenario', question: fallbackScenario };
  const fallbackTiles = findTiles();
  if (fallbackTiles) return { kind: 'word_tiles', question: fallbackTiles };

  return null;
}

function getStepAudioText(step: SprintStep | undefined): string | null {
  if (!step) {
    return null;
  }
  switch (step.kind) {
    case 'intro':
      return step.word.term;
    case 'round1_mcq':
      return step.question.term;
    case 'round4_word_tiles':
      return step.question.example_en.trim() || null;
    case 'round2_fill_blank':
    case 'round2_pair_match':
    case 'round3_scenario':
      return null;
  }
}

function getMistakeAudioText(resolved: ResolvedMistakeQuestion | null): string | null {
  if (!resolved) {
    return null;
  }
  switch (resolved.kind) {
    case 'mcq':
      return resolved.question.term;
    case 'word_tiles':
      return resolved.question.example_en.trim() || null;
    case 'fill_blank':
    case 'scenario':
      return null;
  }
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function SprintScreen({
  session,
  onExit,
  onComplete,
  submitAnswerFn = submitAnswer,
  completeSessionFn = completeSession,
}: SprintScreenProps) {
  const { t } = useTranslation();
  const steps = useMemo(() => buildInitialSteps(session), [session]);
  const answeredPairMatchIds = useMemo(() => {
    const ids = new Set<number>();
    for (const log of session.answered_logs) {
      if (log.round === 2 && log.question_type === 'pair_match') {
        ids.add(log.word_id);
      }
    }
    return ids;
  }, [session.answered_logs]);

  const [stepIndex, setStepIndex] = useState(0);
  const [mistakeQueue, setMistakeQueue] = useState<MistakeItem[]>(() =>
    buildInitialMistakeQueue(session)
  );
  const [phase, setPhase] = useState<SprintPhase>(() => {
    const initialSteps = buildInitialSteps(session);
    if (initialSteps.length > 0) {
      return 'rounds';
    }
    const initialMistakes = buildInitialMistakeQueue(session);
    return initialMistakes.length > 0 ? 'mistake_review' : 'completing';
  });
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [completionSummary, setCompletionSummary] =
    useState<SessionCompleteResponse | null>(null);
  const [completeError, setCompleteError] = useState<string | null>(null);

  const elapsedSecondsRef = useRef(0);
  elapsedSecondsRef.current = elapsedSeconds;
  const completingRef = useRef(false);
  const lastMistakeCorrectRef = useRef<boolean | null>(null);
  const pendingAnswersRef = useRef<Set<Promise<unknown>>>(new Set());

  const currentStep = phase === 'rounds' ? steps[stepIndex] : undefined;
  const activeMistake = phase === 'mistake_review' ? mistakeQueue[0] : undefined;
  const resolvedMistake = useMemo(
    () => (phase === 'mistake_review' ? resolveMistakeQuestion(session, activeMistake) : null),
    [activeMistake, phase, session]
  );

  const isTimerActive = phase === 'rounds' || phase === 'mistake_review';

  useEffect(() => {
    if (!isTimerActive) {
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isTimerActive]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, []);

  const triggerComplete = useCallback(async () => {
    if (completingRef.current || completionSummary) {
      return;
    }
    completingRef.current = true;
    setCompleteError(null);
    try {
      if (pendingAnswersRef.current.size > 0) {
        await Promise.allSettled(Array.from(pendingAnswersRef.current));
      }
      const res = await completeSessionFn(
        session.session_id,
        elapsedSecondsRef.current
      );
      setCompletionSummary(res);
      setPhase('summary');
    } catch (err) {
      completingRef.current = false;
      setCompleteError(
        err instanceof Error ? err.message : 'Không thể hoàn tất phiên học.'
      );
    }
  }, [completeSessionFn, completionSummary, session.session_id]);

  useEffect(() => {
    if (phase === 'completing' && !completionSummary && !completeError) {
      void triggerComplete();
    }
  }, [completeError, completionSummary, phase, triggerComplete]);

  // Transition to completing automatically once Mistake Review queue drains,
  // and skip any unresolvable mistake items safely.
  useEffect(() => {
    if (phase !== 'mistake_review') {
      return;
    }
    if (mistakeQueue.length === 0) {
      setPhase('completing');
      return;
    }
    if (activeMistake && !resolvedMistake) {
      setMistakeQueue((prev) => prev.slice(1));
    }
  }, [activeMistake, mistakeQueue.length, phase, resolvedMistake]);

  const handleSummaryGoHome = useCallback(() => {
    if (completionSummary) {
      onComplete?.(completionSummary);
    }
    onExit();
  }, [completionSummary, onComplete, onExit]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (phase === 'summary') {
          handleSummaryGoHome();
        } else {
          onExit();
        }
        return;
      }
      if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        const audioText =
          phase === 'rounds'
            ? getStepAudioText(currentStep)
            : phase === 'mistake_review'
              ? getMistakeAudioText(resolvedMistake)
              : null;
        if (audioText) {
          e.preventDefault();
          speak(audioText, { rate: 1.0 });
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentStep, handleSummaryGoHome, onExit, phase, resolvedMistake]);

  const handleNext = useCallback(() => {
    stop();
    if (phase !== 'rounds') {
      return;
    }
    const nextIdx = stepIndex + 1;
    if (nextIdx < steps.length) {
      setStepIndex(nextIdx);
    } else if (mistakeQueue.length > 0) {
      setPhase('mistake_review');
    } else {
      setPhase('completing');
    }
  }, [mistakeQueue.length, phase, stepIndex, steps.length]);

  const handleAnswer = useCallback(
    async (req: AnswerRequest) => {
      setSubmitError(null);
      const promise = Promise.resolve(submitAnswerFn(session.session_id, req));
      pendingAnswersRef.current.add(promise);
      try {
        await promise;
      } catch (err) {
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'Không thể lưu câu trả lời lên máy chủ.'
        );
      } finally {
        pendingAnswersRef.current.delete(promise);
      }
    },
    [session.session_id, submitAnswerFn]
  );

  const handleMistakeAnswer = useCallback(
    async (req: AnswerRequest) => {
      lastMistakeCorrectRef.current = req.is_correct;
      await handleAnswer(req);
    },
    [handleAnswer]
  );

  const handleMistakeNext = useCallback(() => {
    stop();
    if (phase !== 'mistake_review' || lastMistakeCorrectRef.current === null) {
      return;
    }
    const wasCorrect = lastMistakeCorrectRef.current === true;
    lastMistakeCorrectRef.current = null;

    setMistakeQueue((prev) => {
      if (prev.length === 0) {
        return prev;
      }
      if (wasCorrect) {
        return prev.slice(1);
      }
      const [head, ...rest] = prev;
      return [...rest, { ...head, attempt: (head.attempt ?? 0) + 1 }];
    });
  }, [phase]);

  const enqueueMistake = useCallback((nextItem: MistakeItem) => {
    setMistakeQueue((prev) => {
      const exists = prev.some(
        (item) =>
          item.word_id === nextItem.word_id &&
          item.round === nextItem.round &&
          item.question_type === nextItem.question_type
      );
      return exists ? prev : [...prev, { ...nextItem, attempt: 0 }];
    });
  }, []);

  const handleRound1Mistake = useCallback(
    (question: MCQQuestion) => {
      enqueueMistake({
        word_id: question.word_id,
        round: 1,
        question_type: 'mcq_vi',
        mcq: question,
      });
    },
    [enqueueMistake]
  );

  const handleRound2FillBlankMistake = useCallback(
    (question: FillBlankQuestion) => {
      enqueueMistake({
        word_id: question.word_id,
        round: 2,
        question_type: 'fill_blank',
        fillBlank: question,
      });
    },
    [enqueueMistake]
  );

  const handleRound2PairMatchMistake = useCallback(
    (item: PairMatchItem) => {
      enqueueMistake({
        word_id: item.word_id,
        round: 2,
        question_type: 'pair_match',
        mcq: session.rounds.round1_mcq.find((q) => q.word_id === item.word_id),
      });
    },
    [enqueueMistake, session.rounds.round1_mcq]
  );

  const handleRound3Mistake = useCallback(
    (question: ScenarioQuestion) => {
      enqueueMistake({
        word_id: question.word_id,
        round: 3,
        question_type: 'scenario',
        scenario: question,
      });
    },
    [enqueueMistake]
  );

  const handleRound4Mistake = useCallback(
    (question: WordTilesQuestion) => {
      enqueueMistake({
        word_id: question.word_id,
        round: 4,
        question_type: 'word_tiles',
        wordTiles: question,
      });
    },
    [enqueueMistake]
  );

  const noopMistake = useCallback(() => {}, []);

  const totalSteps = steps.length;
  const displayedStep =
    totalSteps === 0 ? 0 : phase === 'rounds' ? stepIndex + 1 : totalSteps;
  const progressPercent =
    totalSteps === 0 || phase !== 'rounds'
      ? 100
      : Math.round(((stepIndex + 1) / totalSteps) * 100);

  const stageKey =
    phase === 'rounds' && currentStep
      ? currentStep.kind === 'intro'
        ? `intro-${currentStep.word.word_id}`
        : currentStep.kind === 'round1_mcq'
          ? `r1-${currentStep.question.word_id}`
          : currentStep.kind === 'round2_fill_blank'
            ? `r2-fill-${currentStep.question.word_id}`
            : currentStep.kind === 'round2_pair_match'
              ? `r2-pair-${currentStep.board.board_index}`
              : currentStep.kind === 'round3_scenario'
                ? `r3-${currentStep.question.word_id}`
                : `r4-${currentStep.question.word_id}`
      : phase === 'mistake_review' && activeMistake
        ? `mr-${activeMistake.word_id}-${activeMistake.question_type}-${activeMistake.attempt ?? 0}`
        : phase;

  return (
    <section
      aria-label={t('sprint.ariaLabel')}
      className="mx-auto flex w-full max-w-[660px] flex-col gap-5"
    >
      {phase !== 'summary' ? (
        <header className="flex items-center gap-3">
          <motion.button
            type="button"
            onClick={onExit}
            aria-label={t('sprint.exitAria')}
            whileTap={{ scale: 0.92 }}
            transition={SPRING_SNAPPY}
            className="mat-ios-glass mat-ios-glass-hover inline-flex min-h-[48px] min-w-[48px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
          >
            <CloseIcon size={20} />
          </motion.button>

          <div className="mat-ios-glass flex min-h-[48px] flex-1 items-center gap-3 rounded-full px-4">
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/75">
              <motion.div
                data-testid="sprint-progress-fill"
                className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#38BDF8] to-[#007AFF] motion-reduce:transition-none"
                initial={false}
                animate={{ scaleX: Math.max(0, Math.min(1, progressPercent / 100)) }}
                transition={{ duration: 0.35, ease: APPLE_EASE }}
              />
            </div>
            <span className="text-xs font-semibold text-[#0F172A] tabular-nums">
              {`${displayedStep}/${totalSteps}`}
            </span>
          </div>

          {mistakeQueue.length > 0 ? (
            <motion.span
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={SPRING_SNAPPY}
              className="inline-flex min-h-[40px] shrink-0 items-center rounded-full border border-rose-200/80 bg-rose-50/85 px-3 text-xs font-semibold text-[#E11D48] tabular-nums"
            >
              {t('sprint.mistakesCount', { count: mistakeQueue.length })}
            </motion.span>
          ) : null}

          <span className="hidden text-xs font-medium text-[#64748B] tabular-nums sm:inline">
            {formatDuration(elapsedSeconds)}
          </span>
        </header>
      ) : null}

      {submitError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200/90 bg-rose-50/85 px-4 py-2.5 text-xs font-medium text-[#E11D48]"
        >
          <span>{submitError}</span>
          <button
            type="button"
            onClick={() => setSubmitError(null)}
            className="min-h-[48px] min-w-[48px] cursor-pointer rounded-full px-3 font-semibold hover:bg-rose-100/70"
          >
            {t('common.close')}
          </button>
        </div>
      ) : null}

      <motion.div
        key={stageKey}
        variants={cardStageVariants}
        initial="initial"
        animate="animate"
      >
          {phase === 'rounds' && currentStep ? (
            currentStep.kind === 'intro' ? (
              <Round1IntroCard
                key={`intro-${currentStep.word.word_id}`}
                word={currentStep.word}
                index={currentStep.introIndex}
                total={currentStep.introTotal}
                onNext={handleNext}
              />
            ) : currentStep.kind === 'round1_mcq' ? (
              <Round1MCQCard
                key={`r1-${currentStep.question.word_id}`}
                question={currentStep.question}
                onAnswer={handleAnswer}
                onMistake={handleRound1Mistake}
                onNext={handleNext}
              />
            ) : currentStep.kind === 'round2_fill_blank' ? (
              <Round2FillBlankView
                key={`r2-fill-${currentStep.question.word_id}`}
                question={currentStep.question}
                onAnswer={handleAnswer}
                onMistake={handleRound2FillBlankMistake}
                onNext={handleNext}
              />
            ) : currentStep.kind === 'round2_pair_match' ? (
              <Round2PairMatchView
                key={`r2-pair-${currentStep.board.board_index}`}
                board={currentStep.board}
                initialClearedIds={currentStep.board.pairs
                  .filter((p) => answeredPairMatchIds.has(p.word_id))
                  .map((p) => p.word_id)}
                onAnswer={handleAnswer}
                onMistake={handleRound2PairMatchMistake}
                onNext={handleNext}
              />
            ) : currentStep.kind === 'round3_scenario' ? (
              <Round3View
                key={`r3-${currentStep.question.word_id}`}
                question={currentStep.question}
                onAnswer={handleAnswer}
                onMistake={() => handleRound3Mistake(currentStep.question)}
                onNext={handleNext}
              />
            ) : currentStep.kind === 'round4_word_tiles' ? (
              <Round4View
                key={`r4-${currentStep.question.word_id}`}
                question={currentStep.question}
                onAnswer={handleAnswer}
                onMistake={() => handleRound4Mistake(currentStep.question)}
                onNext={handleNext}
              />
            ) : null
          ) : null}

          {phase === 'mistake_review' && activeMistake && resolvedMistake ? (
            <div className="flex flex-col gap-4">
              <div
                role="status"
                className="mat-ios-glass flex flex-wrap items-center justify-between gap-2 rounded-[22px] border border-rose-200/80 bg-rose-50/70 px-4 py-3"
              >
                <span className="text-sm font-bold text-[#9F1239]">
                  {t('sprint.mistakeReviewTitle')}
                </span>
                <span className="text-xs font-semibold text-[#E11D48] tabular-nums">
                  {t('sprint.mistakeReviewRemaining', { count: mistakeQueue.length })}
                </span>
              </div>

              {resolvedMistake.kind === 'mcq' ? (
                <Round1MCQCard
                  key={`mr-${activeMistake.word_id}-${activeMistake.question_type}-${activeMistake.attempt ?? 0}`}
                  question={resolvedMistake.question}
                  round={5}
                  onAnswer={handleMistakeAnswer}
                  onMistake={noopMistake}
                  onNext={handleMistakeNext}
                />
              ) : resolvedMistake.kind === 'fill_blank' ? (
                <Round2FillBlankView
                  key={`mr-${activeMistake.word_id}-${activeMistake.question_type}-${activeMistake.attempt ?? 0}`}
                  question={resolvedMistake.question}
                  round={5}
                  onAnswer={handleMistakeAnswer}
                  onMistake={noopMistake}
                  onNext={handleMistakeNext}
                />
              ) : resolvedMistake.kind === 'scenario' ? (
                <Round3View
                  key={`mr-${activeMistake.word_id}-${activeMistake.question_type}-${activeMistake.attempt ?? 0}`}
                  question={resolvedMistake.question}
                  round={5}
                  onAnswer={handleMistakeAnswer}
                  onMistake={noopMistake}
                  onNext={handleMistakeNext}
                />
              ) : (
                <Round4View
                  key={`mr-${activeMistake.word_id}-${activeMistake.question_type}-${activeMistake.attempt ?? 0}`}
                  question={resolvedMistake.question}
                  round={5}
                  onAnswer={handleMistakeAnswer}
                  onMistake={noopMistake}
                  onNext={handleMistakeNext}
                />
              )}
            </div>
          ) : null}

          {phase === 'completing' ? (
            <GlassCard
              variant="hero"
              className="flex flex-col items-center gap-4 p-6 text-center sm:p-8"
            >
              {completeError ? (
                <>
                  <p role="alert" className="text-sm font-semibold text-[#E11D48]">
                    {completeError}
                  </p>
                  <motion.button
                    type="button"
                    onClick={() => void triggerComplete()}
                    whileTap={{ scale: 0.96 }}
                    transition={SPRING_SNAPPY}
                    className="cta-pill inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
                  >
                    <RefreshIcon size={18} />
                    <span>{t('common.retry')}</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    onClick={onExit}
                    whileTap={{ scale: 0.96 }}
                    transition={SPRING_SNAPPY}
                    className="mat-ios-glass mat-ios-glass-hover inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center rounded-full px-6 text-sm font-semibold text-[#475569] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
                  >
                    {t('common.backHome')}
                  </motion.button>
                </>
              ) : (
                <p className="text-base font-semibold text-[#0F172A]">
                  {t('sprint.completing')}
                </p>
              )}
            </GlassCard>
          ) : null}

          {phase === 'summary' && completionSummary ? (
            <SummaryView summary={completionSummary} onGoHome={handleSummaryGoHome} />
          ) : null}
      </motion.div>
    </section>
  );
}
