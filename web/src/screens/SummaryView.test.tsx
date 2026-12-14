import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionCompleteResponse, SessionStartResponse } from '../lib/api';
import { SprintScreen, buildInitialSteps } from './SprintScreen';
import { SummaryView } from './SummaryView';

const sampleSummary: SessionCompleteResponse = {
  session_id: 'sess_complete_1',
  score: 145,
  accuracy_percent: 88,
  correct_count: 7,
  mistake_count: 1,
  duration_seconds: 185,
  current_streak: 4,
  longest_streak: 7,
  word_updates: [
    {
      word_id: 1,
      term: 'align on',
      old_box: 1,
      new_box: 2,
      next_review_at: '2026-12-14',
    },
    {
      word_id: 2,
      term: 'mitigate',
      old_box: 3,
      new_box: 1,
      next_review_at: '2026-12-12',
    },
  ],
};

function makeFullSession(
  overrides: Partial<SessionStartResponse> = {}
): SessionStartResponse {
  return {
    session_id: 'sess_full_1',
    local_date: '2026-12-11',
    status: 'in_progress',
    intro_words: [],
    rounds: {
      round1_mcq: [
        {
          word_id: 1,
          term: 'align on',
          phonetic: '',
          part_of_speech: 'phrasal verb',
          note_vi: '',
          source: 'new',
          options: ['thống nhất về', 'trì hoãn', 'từ chối', 'bàn giao'],
          answer_index: 0,
        },
        {
          word_id: 2,
          term: 'mitigate',
          phonetic: '',
          part_of_speech: 'verb',
          note_vi: '',
          source: 'unmastered',
          options: ['tăng cường', 'giảm thiểu', 'phát hành', 'mở rộng'],
          answer_index: 1,
        },
      ],
      round2_fill_blank: [],
      round2_pair_match: [],
      round3_scenarios: [
        {
          word_id: 1,
          context: 'Slack',
          prompt: 'Before kicking off, what should the team do?',
          options: [
            'Let us align on the acceptance criteria.',
            'Let us cancel the repo.',
            'Ignore all tickets.',
            'Ship without tests.',
          ],
          answer_index: 0,
          explanation: 'Align on means agree on a shared plan.',
        },
      ],
      round4_word_tiles: [
        {
          word_id: 2,
          meaning_vi: 'Chúng ta cần giảm thiểu rủi ro.',
          example_en: 'We must mitigate risks.',
          tiles: ['risks.', 'We must', 'mitigate'],
          expected_tiles: ['We must', 'mitigate', 'risks.'],
        },
      ],
    },
    answered_logs: [],
    ...overrides,
  };
}

describe('SummaryView & SprintScreen Round 3–4, Mistake Review, and Completion', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('SummaryView renders score, accuracy, mm:ss elapsed time, streak, box upgrades/demotions, and Về trang chủ CTA', () => {
    const onGoHome = vi.fn();
    render(<SummaryView summary={sampleSummary} onGoHome={onGoHome} />);

    expect(screen.getByText('145')).toBeInTheDocument();
    expect(screen.getByText('88%')).toBeInTheDocument();
    expect(screen.getByText('03:05')).toBeInTheDocument();
    expect(screen.getByText(/4 ngày/i)).toBeInTheDocument();
    expect(screen.getByText(/Kỷ lục: 7/i)).toBeInTheDocument();

    expect(screen.getByText('align on')).toBeInTheDocument();
    expect(screen.getByText('Chớm nhớ → Quen mặt')).toBeInTheDocument();
    expect(screen.getByText('mitigate')).toBeInTheDocument();
    expect(screen.getByText('Nhớ khá → Chớm nhớ')).toBeInTheDocument();

    const homeBtn = screen.getByRole('button', { name: /Về trang chủ/i });
    expect(homeBtn.className).toContain('min-h-[52px]');
    fireEvent.click(homeBtn);
    expect(onGoHome).toHaveBeenCalledTimes(1);
  });

  it('SummaryView omits freeze-earned badge when absent/false and renders "+1 thẻ giữ chuỗi ❄️" when freeze_earned_today is true', () => {
    const { rerender } = render(
      <SummaryView summary={sampleSummary} onGoHome={vi.fn()} />
    );

    expect(screen.queryByTestId('summary-freeze-earned')).not.toBeInTheDocument();
    expect(screen.queryByText(/\+1 thẻ giữ chuỗi/)).not.toBeInTheDocument();

    rerender(
      <SummaryView
        summary={{
          ...sampleSummary,
          streak_freezes: 1,
          max_streak_freezes: 2,
          freeze_earned_today: true,
        }}
        onGoHome={vi.fn()}
      />
    );

    expect(screen.getByTestId('summary-freeze-earned')).toHaveTextContent(
      '+1 thẻ giữ chuỗi ❄️'
    );
  });

  it('buildInitialSteps appends Round 3 scenarios and Round 4 word_tiles and skips answered logs on resume', () => {
    const resumed = makeFullSession({
      answered_logs: [
        { word_id: 1, round: 1, question_type: 'mcq_vi', is_correct: true },
        { word_id: 2, round: 1, question_type: 'mcq_vi', is_correct: true },
        { word_id: 1, round: 3, question_type: 'scenario', is_correct: true },
      ],
    });

    const steps = buildInitialSteps(resumed);
    expect(steps.map((s) => s.kind)).toEqual(['round4_word_tiles']);
  });

  it('skips Mistake Review when zero mistakes and calls completeSession exactly once (guarded against duplicate calls)', async () => {
    const session = makeFullSession({
      answered_logs: [
        { word_id: 1, round: 1, question_type: 'mcq_vi', is_correct: true },
        { word_id: 2, round: 1, question_type: 'mcq_vi', is_correct: true },
        { word_id: 1, round: 3, question_type: 'scenario', is_correct: true },
      ],
    });

    const submitAnswerFn = vi.fn().mockResolvedValue({
      recorded: true,
      added_to_mistake_queue: false,
    });
    const completeSessionFn = vi.fn().mockResolvedValue(sampleSummary);
    const onComplete = vi.fn();
    const onExit = vi.fn();

    render(
      <SprintScreen
        session={session}
        onExit={onExit}
        onComplete={onComplete}
        submitAnswerFn={submitAnswerFn}
        completeSessionFn={completeSessionFn}
      />
    );

    const bank = screen.getByRole('group', { name: 'Ngân hàng từ' });
    fireEvent.click(within(bank).getByRole('button', { name: 'We must' }));
    fireEvent.click(within(bank).getByRole('button', { name: 'mitigate' }));
    fireEvent.click(within(bank).getByRole('button', { name: 'risks.' }));
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra câu/i }));

    // Rapid double-click on Tiếp must never trigger completeSessionFn twice
    const nextBtn = screen.getByRole('button', { name: /Tiếp/i });
    fireEvent.click(nextBtn);
    fireEvent.click(nextBtn);

    await waitFor(() => expect(screen.getByText('145')).toBeInTheDocument());
    expect(completeSessionFn).toHaveBeenCalledTimes(1);
    expect(completeSessionFn).toHaveBeenCalledWith('sess_full_1', expect.any(Number));
    expect(screen.queryByRole('button', { name: 'Thoát sprint' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Về trang chủ/i }));
    expect(onComplete).toHaveBeenCalledWith(sampleSummary);
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('runs Mistake Review (round: 5) for missed items including pair_match fallback and re-queues wrong retries until answered right', async () => {
    const session = makeFullSession({
      rounds: {
        ...makeFullSession().rounds,
        round2_pair_match: [
          {
            board_index: 0,
            pairs: [
              { word_id: 1, term: 'align on', meaning_vi: 'thống nhất về' },
              { word_id: 2, term: 'mitigate', meaning_vi: 'giảm thiểu' },
            ],
          },
        ],
      },
      answered_logs: [
        { word_id: 1, round: 1, question_type: 'mcq_vi', is_correct: true },
        { word_id: 2, round: 1, question_type: 'mcq_vi', is_correct: true },
        { word_id: 1, round: 2, question_type: 'pair_match', is_correct: false },
        { word_id: 2, round: 2, question_type: 'pair_match', is_correct: true },
        { word_id: 1, round: 3, question_type: 'scenario', is_correct: false },
        { word_id: 2, round: 4, question_type: 'word_tiles', is_correct: true },
      ],
    });

    const submitAnswerFn = vi.fn().mockResolvedValue({
      recorded: true,
      added_to_mistake_queue: false,
    });
    const completeSessionFn = vi.fn().mockResolvedValue(sampleSummary);

    render(
      <SprintScreen
        session={session}
        onExit={vi.fn()}
        submitAnswerFn={submitAnswerFn}
        completeSessionFn={completeSessionFn}
      />
    );

    // Should land straight into Mistake Review with pair_match fallback -> Round1MCQCard for word_id 1
    expect(screen.getByText(/Ôn lại lỗi sai/i)).toBeInTheDocument();
    expect(screen.getByText('align on')).toBeInTheDocument();

    // Answer word_id 1 WRONG again in Mistake Review -> re-appended to queue
    fireEvent.click(screen.getByRole('button', { name: /trì hoãn/i }));
    expect(submitAnswerFn).toHaveBeenLastCalledWith('sess_full_1', {
      word_id: 1,
      round: 5,
      question_type: 'mcq_vi',
      is_correct: false,
      response_ms: expect.any(Number),
    });
    fireEvent.click(screen.getByRole('button', { name: /Tiếp/i }));

    // Next up: scenario mistake for word_id 1 -> answer CORRECT
    expect(screen.getByText('Slack')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: /Let us align on the acceptance criteria/i,
      })
    );
    expect(submitAnswerFn).toHaveBeenLastCalledWith('sess_full_1', {
      word_id: 1,
      round: 5,
      question_type: 'scenario',
      is_correct: true,
      response_ms: expect.any(Number),
    });
    fireEvent.click(screen.getByRole('button', { name: /Tiếp/i }));

    // Re-queued word_id 1 MCQ returns with fresh state -> answer CORRECT
    expect(screen.getByText('align on')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /thống nhất về/i }));
    expect(submitAnswerFn).toHaveBeenLastCalledWith('sess_full_1', {
      word_id: 1,
      round: 5,
      question_type: 'mcq_vi',
      is_correct: true,
      response_ms: expect.any(Number),
    });
    fireEvent.click(screen.getByRole('button', { name: /Tiếp/i }));

    // Now all mistakes cleared -> completeSession called once and SummaryView shown
    await waitFor(() => expect(screen.getByText('145')).toBeInTheDocument());
    expect(completeSessionFn).toHaveBeenCalledTimes(1);
  });

  it('shows retry button when completeSession fails and allows retrying cleanly', async () => {
    const session = makeFullSession({
      answered_logs: [
        { word_id: 1, round: 1, question_type: 'mcq_vi', is_correct: true },
        { word_id: 2, round: 1, question_type: 'mcq_vi', is_correct: true },
        { word_id: 1, round: 3, question_type: 'scenario', is_correct: true },
        { word_id: 2, round: 4, question_type: 'word_tiles', is_correct: true },
      ],
    });

    const completeSessionFn = vi
      .fn()
      .mockRejectedValueOnce(new Error('Mạng tạm gián đoạn'))
      .mockResolvedValueOnce(sampleSummary);

    render(
      <SprintScreen
        session={session}
        onExit={vi.fn()}
        submitAnswerFn={vi.fn()}
        completeSessionFn={completeSessionFn}
      />
    );

    const retryBtn = await screen.findByRole('button', { name: /Thử lại/i });
    expect(screen.getByText('Mạng tạm gián đoạn')).toBeInTheDocument();

    fireEvent.click(retryBtn);
    await waitFor(() => expect(screen.getByText('145')).toBeInTheDocument());
    expect(completeSessionFn).toHaveBeenCalledTimes(2);
  });

  it('waits for pending in-flight submitAnswer before calling completeSession', async () => {
    const session = makeFullSession({
      answered_logs: [
        { word_id: 1, round: 1, question_type: 'mcq_vi', is_correct: true },
        { word_id: 2, round: 1, question_type: 'mcq_vi', is_correct: true },
        { word_id: 1, round: 3, question_type: 'scenario', is_correct: true },
      ],
    });

    let resolveAnswer!: (val: { recorded: boolean; added_to_mistake_queue: boolean }) => void;
    const deferredAnswer = new Promise<{
      recorded: boolean;
      added_to_mistake_queue: boolean;
    }>((resolve) => {
      resolveAnswer = resolve;
    });

    const submitAnswerFn = vi.fn().mockReturnValue(deferredAnswer);
    const completeSessionFn = vi.fn().mockResolvedValue(sampleSummary);

    render(
      <SprintScreen
        session={session}
        onExit={vi.fn()}
        submitAnswerFn={submitAnswerFn}
        completeSessionFn={completeSessionFn}
      />
    );

    const bank = screen.getByRole('group', { name: 'Ngân hàng từ' });
    fireEvent.click(within(bank).getByRole('button', { name: 'We must' }));
    fireEvent.click(within(bank).getByRole('button', { name: 'mitigate' }));
    fireEvent.click(within(bank).getByRole('button', { name: 'risks.' }));
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra câu/i }));
    fireEvent.click(screen.getByRole('button', { name: /Tiếp/i }));

    // Flush microtasks; completeSessionFn must still wait for deferred submitAnswerFn
    await Promise.resolve();
    expect(submitAnswerFn).toHaveBeenCalledTimes(1);
    expect(completeSessionFn).not.toHaveBeenCalled();

    resolveAnswer({ recorded: true, added_to_mistake_queue: false });

    await waitFor(() => expect(screen.getByText('145')).toBeInTheDocument());
    expect(completeSessionFn).toHaveBeenCalledTimes(1);
  });

  it('ignores rapid double-tap on Tiếp during Mistake Review so the next mistake item is not rotated', async () => {
    const session = makeFullSession({
      answered_logs: [
        { word_id: 1, round: 1, question_type: 'mcq_vi', is_correct: false },
        { word_id: 2, round: 1, question_type: 'mcq_vi', is_correct: false },
        { word_id: 1, round: 3, question_type: 'scenario', is_correct: true },
        { word_id: 2, round: 4, question_type: 'word_tiles', is_correct: true },
      ],
    });

    const submitAnswerFn = vi.fn().mockResolvedValue({
      recorded: true,
      added_to_mistake_queue: false,
    });
    const completeSessionFn = vi.fn().mockResolvedValue(sampleSummary);

    render(
      <SprintScreen
        session={session}
        onExit={vi.fn()}
        submitAnswerFn={submitAnswerFn}
        completeSessionFn={completeSessionFn}
      />
    );

    // First mistake item: align on -> answer correctly, then double-click Tiếp rapidly
    expect(screen.getByText('align on')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /thống nhất về/i }));
    const nextBtn = screen.getByRole('button', { name: /Tiếp/i });
    fireEvent.click(nextBtn);
    fireEvent.click(nextBtn);

    // Second mistake item (mitigate) must appear right away (not skipped or rotated)
    expect(screen.getByText('mitigate')).toBeInTheDocument();
    expect(screen.getByText(/Còn 1 câu cần trả lời đúng/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /giảm thiểu/i }));
    fireEvent.click(screen.getByRole('button', { name: /Tiếp/i }));

    await waitFor(() => expect(screen.getByText('145')).toBeInTheDocument());
    expect(completeSessionFn).toHaveBeenCalledTimes(1);
  });
});
