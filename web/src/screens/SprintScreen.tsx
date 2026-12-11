import { useCallback, useEffect, useMemo, useState } from 'react';
import { GlassCard } from '../components/GlassCard';
import { CheckCircleIcon, CloseIcon } from '../components/Icons';
import {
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
import { speak, stop } from '../lib/speech';
import { Round1IntroCard, Round1MCQCard } from './Round1View';
import { Round2FillBlankView, Round2PairMatchView } from './Round2View';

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
}

/**
 * Builds the ordered sprint step list for the current session, skipping intro
 * cards on resume and filtering out any questions already logged in
 * `session.answered_logs`.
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
  for (const log of session.answered_logs) {
    if (log.round === 1 && log.question_type === 'mcq_vi') {
      answeredRound1.add(log.word_id);
    }
  }

  for (const question of session.rounds.round1_mcq) {
    if (!answeredRound1.has(question.word_id)) {
      steps.push({ kind: 'round1_mcq', question });
    }
  }

  const answeredFillBlank = new Set<number>();
  const answeredPairMatch = new Set<number>();
  for (const log of session.answered_logs) {
    if (log.round === 2 && log.question_type === 'fill_blank') {
      answeredFillBlank.add(log.word_id);
    } else if (log.round === 2 && log.question_type === 'pair_match') {
      answeredPairMatch.add(log.word_id);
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

  // Round 3 (scenarios) and Round 4 (word_tiles) steps will be appended
  // here when their views land in Task 11.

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
          mcq:
            log.question_type === 'mcq_vi'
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
      const idx = queue.findIndex(
        (item) =>
          item.word_id === log.word_id &&
          item.question_type === log.question_type
      );
      if (idx !== -1) {
        queue.splice(idx, 1);
      }
    }
  }

  return queue;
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
    case 'round2_fill_blank':
    case 'round2_pair_match':
    case 'round3_scenario':
    case 'round4_word_tiles':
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
  submitAnswerFn = submitAnswer,
}: SprintScreenProps) {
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
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const currentStep = steps[stepIndex];
  const isFinished =
    stepIndex >= steps.length ||
    (currentStep !== undefined &&
      currentStep.kind !== 'intro' &&
      currentStep.kind !== 'round1_mcq' &&
      currentStep.kind !== 'round2_fill_blank' &&
      currentStep.kind !== 'round2_pair_match');

  useEffect(() => {
    if (isFinished) {
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isFinished]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onExit();
        return;
      }
      if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        const audioText = getStepAudioText(currentStep);
        if (audioText) {
          e.preventDefault();
          speak(audioText, { rate: 1.0 });
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentStep, onExit]);

  const handleNext = useCallback(() => {
    stop();
    setStepIndex((prev) => prev + 1);
  }, []);

  const handleAnswer = useCallback(
    async (req: AnswerRequest) => {
      setSubmitError(null);
      try {
        await submitAnswerFn(session.session_id, req);
      } catch (err) {
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'Không thể lưu câu trả lời lên máy chủ.'
        );
      }
    },
    [session.session_id, submitAnswerFn]
  );

  const enqueueMistake = useCallback((nextItem: MistakeItem) => {
    setMistakeQueue((prev) => {
      const exists = prev.some(
        (item) =>
          item.word_id === nextItem.word_id &&
          item.round === nextItem.round &&
          item.question_type === nextItem.question_type
      );
      return exists ? prev : [...prev, nextItem];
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
      });
    },
    [enqueueMistake]
  );

  const totalSteps = steps.length;
  const displayedStep =
    totalSteps === 0 ? 0 : isFinished ? totalSteps : stepIndex + 1;
  const progressPercent =
    totalSteps === 0
      ? 100
      : Math.round(((isFinished ? totalSteps : stepIndex + 1) / totalSteps) * 100);

  return (
    <section
      aria-label="Phiên học Sprint"
      className="mx-auto flex w-full max-w-[660px] flex-col gap-5"
    >
      <header className="flex items-center gap-3">
        <button
          type="button"
          onClick={onExit}
          aria-label="Thoát sprint"
          className="mat-ios-glass spring-btn inline-flex min-h-[48px] min-w-[48px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
        >
          <CloseIcon size={20} />
        </button>

        <div className="mat-ios-glass flex min-h-[48px] flex-1 items-center gap-3 rounded-full px-4">
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/75">
            <div
              data-testid="sprint-progress-fill"
              className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#007AFF] transition-[width] duration-300 ease-out motion-reduce:transition-none"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="text-xs font-semibold text-[#0F172A] tabular-nums">
            {`${displayedStep}/${totalSteps}`}
          </span>
        </div>

        {mistakeQueue.length > 0 ? (
          <span className="inline-flex min-h-[40px] shrink-0 items-center rounded-full border border-rose-200/80 bg-rose-50/85 px-3 text-xs font-semibold text-[#E11D48] tabular-nums">
            {`${mistakeQueue.length} lỗi`}
          </span>
        ) : null}

        <span className="hidden text-xs font-medium text-[#64748B] tabular-nums sm:inline">
          {formatDuration(elapsedSeconds)}
        </span>
      </header>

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
            Đóng
          </button>
        </div>
      ) : null}

      {!isFinished && currentStep ? (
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
        ) : null
      ) : (
        <GlassCard
          variant="hero"
          className="flex flex-col items-center gap-5 p-6 text-center sm:p-8"
        >
          <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100/85 text-[#10B981]">
            <CheckCircleIcon size={34} />
          </span>
          <div className="flex flex-col gap-2">
            <h2 className="text-2xl font-bold tracking-tight text-[#0F172A]">
              Hoàn thành Vòng 2
            </h2>
            <p className="text-sm leading-relaxed text-[#475569] tabular-nums">
              {`Đã hoàn tất ${totalSteps} thẻ trong ${formatDuration(elapsedSeconds)}${
                mistakeQueue.length > 0
                  ? ` · ${mistakeQueue.length} từ cần ôn lại`
                  : ''
              }.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="cta-pill spring-btn inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center rounded-full px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
          >
            Về trang chủ
          </button>
        </GlassCard>
      )}
    </section>
  );
}
