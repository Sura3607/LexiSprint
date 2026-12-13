import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  FillBlankQuestion,
  PairMatchBoard,
  SessionStartResponse,
} from '../lib/api';
import { Round2FillBlankView, Round2PairMatchView } from './Round2View';
import { SprintScreen, buildInitialSteps } from './SprintScreen';

const sampleFillBlank: FillBlankQuestion = {
  word_id: 10,
  sentence_blanked: 'We should _____ the scope before committing.',
  meaning_vi: 'thương lượng giảm bớt',
  options: ['push back on', 'align on', 'mitigate', 'roll out'],
  answer_index: 0,
};

const sampleBoard: PairMatchBoard = {
  board_index: 0,
  pairs: [
    { word_id: 1, term: 'align on', meaning_vi: 'thống nhất về' },
    { word_id: 2, term: 'mitigate', meaning_vi: 'giảm thiểu' },
    { word_id: 3, term: 'bottleneck', meaning_vi: 'nút thắt cổ chai' },
    { word_id: 4, term: 'trade-off', meaning_vi: 'sự đánh đổi' },
  ],
};

function makeRound2Session(
  overrides: Partial<SessionStartResponse> = {}
): SessionStartResponse {
  return {
    session_id: 'sess_r2_test',
    local_date: '2026-12-11',
    status: 'in_progress',
    intro_words: [],
    rounds: {
      round1_mcq: [],
      round2_fill_blank: [
        sampleFillBlank,
        {
          word_id: 11,
          sentence_blanked: 'This step helps _____ deployment risks.',
          meaning_vi: 'giảm thiểu',
          options: ['deploy', 'mitigate', 'defer', 'escalate'],
          answer_index: 1,
        },
      ],
      round2_pair_match: [sampleBoard],
      round3_scenarios: [],
      round4_word_tiles: [],
    },
    answered_logs: [],
    ...overrides,
  };
}

describe('Round2View & SprintScreen Round 2 integration', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('Round2FillBlankView highlights blank, submits fill_blank answer on tap, replaces blank with chosen word, and advances on Tiếp', () => {
    const onAnswer = vi.fn();
    const onMistake = vi.fn();
    const onNext = vi.fn();

    const { container } = render(
      <Round2FillBlankView
        question={sampleFillBlank}
        onAnswer={onAnswer}
        onMistake={onMistake}
        onNext={onNext}
      />
    );

    expect(container.querySelector('input[type="text"]')).toBeNull();
    expect(screen.getByText('_____')).toBeInTheDocument();
    expect(screen.getByText('thương lượng giảm bớt')).toBeInTheDocument();

    const correctBtn = screen.getByRole('button', { name: /push back on/i });
    expect(correctBtn.className).toContain('rounded-[22px]');
    expect(correctBtn.className).toContain('min-h-[56px]');

    fireEvent.click(correctBtn);

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({
      word_id: 10,
      round: 2,
      question_type: 'fill_blank',
      is_correct: true,
      response_ms: expect.any(Number),
    });
    expect(onMistake).not.toHaveBeenCalled();
    expect(correctBtn.className).toContain('#10B981');
    expect(screen.queryByText('_____')).not.toBeInTheDocument();

    const nextBtn = screen.getByRole('button', { name: /Tiếp/i });
    fireEvent.click(nextBtn);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('Round2FillBlankView handles wrong tap with shake & rose highlight, invokes onMistake, and guards repeat keydown', () => {
    const onAnswer = vi.fn();
    const onMistake = vi.fn();
    const onNext = vi.fn();

    render(
      <Round2FillBlankView
        question={sampleFillBlank}
        onAnswer={onAnswer}
        onMistake={onMistake}
        onNext={onNext}
      />
    );

    // Repeat keydown should be ignored
    fireEvent.keyDown(window, { key: '2', repeat: true });
    expect(onAnswer).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: '2', repeat: false });
    expect(onAnswer).toHaveBeenCalledWith({
      word_id: 10,
      round: 2,
      question_type: 'fill_blank',
      is_correct: false,
      response_ms: expect.any(Number),
    });
    expect(onMistake).toHaveBeenCalledWith(sampleFillBlank);

    const wrongBtn = screen.getByRole('button', { name: /align on/i });
    const correctBtn = screen.getByRole('button', { name: /push back on/i });
    expect(wrongBtn.className).toContain('#F43F5E');
    expect(wrongBtn.className).toContain('animate-shake-x');
    expect(correctBtn.className).toContain('#10B981');

    fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Enter', repeat: false });
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('Round2PairMatchView logs first-attempt outcome once per pair, shakes on mismatch, still lets user clear all 4 pairs, and advances on Tiếp', () => {
    const onAnswer = vi.fn();
    const onMistake = vi.fn();
    const onNext = vi.fn();

    const { container } = render(
      <Round2PairMatchView
        board={sampleBoard}
        onAnswer={onAnswer}
        onMistake={onMistake}
        onNext={onNext}
      />
    );

    expect(container.querySelector('input[type="text"]')).toBeNull();
    const en1 = screen.getByRole('button', { name: 'align on' });
    expect(en1.className).toContain('min-h-[56px]');
    expect(en1.className).toContain('rounded-[20px]');

    // Mismatch on word_id 1: EN "align on" + VI "giảm thiểu" (word_id 2)
    fireEvent.click(en1);
    fireEvent.click(screen.getByRole('button', { name: 'giảm thiểu' }));

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({
      word_id: 1,
      round: 2,
      question_type: 'pair_match',
      is_correct: false,
      response_ms: expect.any(Number),
    });
    expect(onMistake).toHaveBeenCalledTimes(1);
    expect(onMistake).toHaveBeenCalledWith(sampleBoard.pairs[0]);
    expect(en1.className).toContain('animate-shake-x');
    expect(en1.className).toContain('#F43F5E');

    // Now match word_id 1 correctly -> should clear tile without re-logging word_id 1
    fireEvent.click(en1);
    fireEvent.click(screen.getByRole('button', { name: 'thống nhất về' }));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(en1).toBeDisabled();
    expect(en1.className).toContain('#10B981');

    // Match remaining 3 pairs cleanly
    fireEvent.click(screen.getByRole('button', { name: 'mitigate' }));
    fireEvent.click(screen.getByRole('button', { name: 'giảm thiểu' }));
    fireEvent.click(screen.getByRole('button', { name: 'bottleneck' }));
    fireEvent.click(screen.getByRole('button', { name: 'nút thắt cổ chai' }));
    fireEvent.click(screen.getByRole('button', { name: 'trade-off' }));
    fireEvent.click(screen.getByRole('button', { name: 'sự đánh đổi' }));

    expect(onAnswer).toHaveBeenCalledTimes(4);
    expect(onAnswer).toHaveBeenNthCalledWith(2, {
      word_id: 2,
      round: 2,
      question_type: 'pair_match',
      is_correct: true,
      response_ms: expect.any(Number),
    });
    expect(onAnswer).toHaveBeenNthCalledWith(3, {
      word_id: 3,
      round: 2,
      question_type: 'pair_match',
      is_correct: true,
      response_ms: expect.any(Number),
    });
    expect(onAnswer).toHaveBeenNthCalledWith(4, {
      word_id: 4,
      round: 2,
      question_type: 'pair_match',
      is_correct: true,
      response_ms: expect.any(Number),
    });

    const nextBtn = screen.getByRole('button', { name: /Tiếp/i });
    fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.click(nextBtn);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('SprintScreen wires Round 2 fill_blank and pair_match steps, skips answered logs on resume, and stops TTS on handleNext', () => {
    const cancelMock = vi.fn();
    class FakeUtterance {
      text: string;
      lang = '';
      rate = 1;
      voice: SpeechSynthesisVoice | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: { cancel: cancelMock, speak: vi.fn(), getVoices: () => [] },
    });

    // Resume skipping first fill_blank (word_id 10), keeping word_id 11 and pair_match board 0
    const resumed = makeRound2Session({
      answered_logs: [
        { word_id: 10, round: 2, question_type: 'fill_blank', is_correct: true },
      ],
    });

    const steps = buildInitialSteps(resumed);
    expect(steps.map((s) => s.kind)).toEqual(['round2_fill_blank', 'round2_pair_match']);

    const submitAnswerFn = vi.fn().mockResolvedValue({
      recorded: true,
      added_to_mistake_queue: false,
    });

    render(
      <SprintScreen
        session={resumed}
        onExit={vi.fn()}
        submitAnswerFn={submitAnswerFn}
      />
    );

    // Should land directly on second fill_blank question
    expect(screen.getByText('giảm thiểu')).toBeInTheDocument();
    expect(screen.getByText('1/2')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /deploy$/i }));
    expect(screen.getByText(/1 lỗi/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Tiếp/i }));
    expect(cancelMock).toHaveBeenCalled();

    // Now on Pair Match board
    expect(screen.getByText('align on')).toBeInTheDocument();
    expect(screen.getByText('2/2')).toBeInTheDocument();
  });

  it('buildInitialSteps skips pair_match board when all board pairs are already logged', () => {
    const allLoggedSession = makeRound2Session({
      answered_logs: [
        { word_id: 10, round: 2, question_type: 'fill_blank', is_correct: true },
        { word_id: 11, round: 2, question_type: 'fill_blank', is_correct: true },
        { word_id: 1, round: 2, question_type: 'pair_match', is_correct: true },
        { word_id: 2, round: 2, question_type: 'pair_match', is_correct: true },
        { word_id: 3, round: 2, question_type: 'pair_match', is_correct: false },
        { word_id: 4, round: 2, question_type: 'pair_match', is_correct: true },
      ],
    });

    expect(buildInitialSteps(allLoggedSession)).toEqual([]);
  });

  it('Round2PairMatchView supports a 3-pair board, clears all 3 pairs, and advances on Tiếp', () => {
    const threePairBoard: PairMatchBoard = {
      board_index: 0,
      pairs: [
        { word_id: 1, term: 'align on', meaning_vi: 'thống nhất về' },
        { word_id: 2, term: 'mitigate', meaning_vi: 'giảm thiểu' },
        { word_id: 3, term: 'bottleneck', meaning_vi: 'nút thắt cổ chai' },
      ],
    };

    const onAnswer = vi.fn();
    const onMistake = vi.fn();
    const onNext = vi.fn();

    render(
      <Round2PairMatchView
        board={threePairBoard}
        onAnswer={onAnswer}
        onMistake={onMistake}
        onNext={onNext}
      />
    );

    expect(screen.getByText('0/3 cặp')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'align on' }));
    fireEvent.click(screen.getByRole('button', { name: 'thống nhất về' }));
    expect(screen.getByText('1/3 cặp')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'mitigate' }));
    fireEvent.click(screen.getByRole('button', { name: 'giảm thiểu' }));
    fireEvent.click(screen.getByRole('button', { name: 'bottleneck' }));
    fireEvent.click(screen.getByRole('button', { name: 'nút thắt cổ chai' }));

    expect(screen.getByText('3/3 cặp')).toBeInTheDocument();
    expect(onAnswer).toHaveBeenCalledTimes(3);
    expect(onMistake).not.toHaveBeenCalled();

    const nextBtn = screen.getByRole('button', { name: /Tiếp/i });
    fireEvent.click(nextBtn);
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
