import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import type { IntroWord, MCQQuestion, SessionStartResponse, StatsSummary } from '../lib/api';
import { Round1IntroCard, Round1MCQCard } from './Round1View';
import { SprintScreen } from './SprintScreen';

const sampleIntroWord: IntroWord = {
  word_id: 42,
  term: 'push back on',
  phonetic: '/pʊʃ bæk ɒn/',
  part_of_speech: 'phrasal verb',
  category: 'workplace',
  meaning_vi: 'thương lượng giảm bớt / phản hồi lại yêu cầu',
  example_en: 'We should push back on the scope before committing.',
  example_vi: 'Chúng ta nên thương lượng lại phạm vi trước khi chốt.',
  note_vi: 'Dùng lịch sự hơn reject.',
};

const sampleMCQ: MCQQuestion = {
  word_id: 101,
  term: 'trade-off',
  phonetic: '/ˈtreɪd.ɒf/',
  part_of_speech: 'noun',
  note_vi: 'Thường đi với accept a trade-off.',
  source: 'unmastered',
  options: [
    'sự đánh đổi',
    'bàn giao nhiệm vụ',
    'tăng tốc triển khai',
    'phân tích nguyên nhân gốc',
  ],
  answer_index: 0,
};

function makeSession(overrides: Partial<SessionStartResponse> = {}): SessionStartResponse {
  return {
    session_id: 'sess_test_1',
    local_date: '2026-12-11',
    status: 'in_progress',
    intro_words: [sampleIntroWord],
    rounds: {
      round1_mcq: [
        {
          word_id: 1,
          term: 'align on',
          phonetic: '/əˈlaɪn ɒn/',
          part_of_speech: 'phrasal verb',
          note_vi: '',
          source: 'new',
          options: ['thống nhất về', 'trì hoãn', 'từ chối', 'bàn giao'],
          answer_index: 0,
        },
        {
          word_id: 2,
          term: 'mitigate',
          phonetic: '/ˈmɪt.ɪ.ɡeɪt/',
          part_of_speech: 'verb',
          note_vi: '',
          source: 'unmastered',
          options: ['tăng cường', 'giảm thiểu', 'phát hành', 'mở rộng'],
          answer_index: 1,
        },
        {
          word_id: 3,
          term: 'bottleneck',
          phonetic: '/ˈbɒt.əl.nek/',
          part_of_speech: 'noun',
          note_vi: '',
          source: 'retention_check',
          options: ['nút thắt cổ chai', 'lộ trình', 'ngân sách', 'biên bản'],
          answer_index: 0,
        },
      ],
      round2_fill_blank: [],
      round2_pair_match: [],
      round3_scenarios: [],
      round4_word_tiles: [],
    },
    answered_logs: [],
    ...overrides,
  };
}

describe('Round1View & SprintScreen', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('Intro card displays term and meaning_vi, hides note_vi until Mẹo nhớ is tapped, and advances inside SprintScreen without calling submitAnswer', () => {
    const submitAnswerSpy = vi.fn().mockResolvedValue({
      recorded: true,
      added_to_mistake_queue: false,
    });

    const { container } = render(
      <SprintScreen
        session={makeSession()}
        onExit={vi.fn()}
        submitAnswerFn={submitAnswerSpy}
      />
    );

    expect(container.querySelector('input[type="text"]')).toBeNull();
    expect(screen.getByText('push back on')).toBeInTheDocument();
    expect(screen.getByText('/pʊʃ bæk ɒn/')).toBeInTheDocument();
    expect(screen.getByText('phrasal verb')).toBeInTheDocument();
    expect(
      screen.getByText('thương lượng giảm bớt / phản hồi lại yêu cầu')
    ).toBeInTheDocument();
    expect(
      screen.getByText('We should push back on the scope before committing.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Chúng ta nên thương lượng lại phạm vi trước khi chốt.')
    ).toBeInTheDocument();

    // AudioButton with 0.8x slow toggle
    expect(screen.getByRole('button', { name: /0\.8x|Nghe chậm/i })).toBeInTheDocument();

    // Note is hidden until Mẹo nhớ is tapped
    expect(screen.queryByText('Dùng lịch sự hơn reject.')).not.toBeInTheDocument();
    const noteBtn = screen.getByRole('button', { name: /Mẹo nhớ/i });
    fireEvent.click(noteBtn);
    expect(screen.getByText('Dùng lịch sự hơn reject.')).toBeInTheDocument();

    const nextBtn = screen.getByRole('button', { name: /Tiếp/i });
    expect(nextBtn.className).toContain('min-h-[52px]');
    fireEvent.click(nextBtn);

    // Advances to first Round 1 MCQ without submitting an answer for the ungraded Intro card
    expect(screen.queryByText('push back on')).not.toBeInTheDocument();
    expect(screen.getByText('align on')).toBeInTheDocument();
    expect(submitAnswerSpy).not.toHaveBeenCalled();
  });

  it('MCQ card submits is_correct: true on correct tap, locks selection, and advances on Tiếp', () => {
    const onAnswer = vi.fn();
    const onMistake = vi.fn();
    const onNext = vi.fn();

    const { container } = render(
      <Round1MCQCard
        question={sampleMCQ}
        onAnswer={onAnswer}
        onMistake={onMistake}
        onNext={onNext}
      />
    );

    expect(container.querySelector('input[type="text"]')).toBeNull();
    expect(screen.getByText('trade-off')).toBeInTheDocument();
    expect(screen.queryByText('Thường đi với accept a trade-off.')).not.toBeInTheDocument();

    const correctOption = screen.getByRole('button', { name: /sự đánh đổi/i });
    const wrongOption = screen.getByRole('button', { name: /bàn giao nhiệm vụ/i });
    expect(correctOption.className).toContain('rounded-[22px]');
    expect(correctOption.className).toContain('min-h-[56px]');

    fireEvent.click(correctOption);

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({
      word_id: 101,
      round: 1,
      question_type: 'mcq_vi',
      is_correct: true,
      response_ms: expect.any(Number),
    });
    expect(onMistake).not.toHaveBeenCalled();
    expect(correctOption.className).toContain('#10B981');

    // Locked after first selection
    fireEvent.click(wrongOption);
    expect(onAnswer).toHaveBeenCalledTimes(1);

    const nextBtn = screen.getByRole('button', { name: /Tiếp/i });
    fireEvent.click(nextBtn);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('MCQ card submits is_correct: false, invokes onMistake, applies shake & rose highlight, and supports 1-4 keyboard shortcuts', () => {
    const onAnswer = vi.fn();
    const onMistake = vi.fn();
    const onNext = vi.fn();

    render(
      <Round1MCQCard
        question={sampleMCQ}
        onAnswer={onAnswer}
        onMistake={onMistake}
        onNext={onNext}
      />
    );

    // Press key '2' -> option index 1 (wrong answer)
    fireEvent.keyDown(window, { key: '2' });

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({
      word_id: 101,
      round: 1,
      question_type: 'mcq_vi',
      is_correct: false,
      response_ms: expect.any(Number),
    });
    expect(onMistake).toHaveBeenCalledTimes(1);
    expect(onMistake).toHaveBeenCalledWith(sampleMCQ);

    const wrongOption = screen.getByRole('button', { name: /bàn giao nhiệm vụ/i });
    const correctOption = screen.getByRole('button', { name: /sự đánh đổi/i });
    expect(wrongOption.className).toContain('#F43F5E');
    expect(wrongOption.className).toContain('animate-shake-x');
    expect(correctOption.className).toContain('#10B981');

    // Enter advances once answer is revealed
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('SprintScreen skips intro_words and 2 already-answered Round 1 items on resume, rendering the 3rd question directly', async () => {
    const onExit = vi.fn();
    const submitAnswerFn = vi.fn().mockResolvedValue({
      recorded: true,
      added_to_mistake_queue: false,
    });
    const completeSessionFn = vi.fn().mockResolvedValue({
      session_id: 'sess_test_1',
      score: 95,
      accuracy_percent: 67,
      correct_count: 2,
      mistake_count: 1,
      duration_seconds: 60,
      current_streak: 1,
      longest_streak: 1,
      word_updates: [],
    });

    const resumedSession = makeSession({
      answered_logs: [
        { word_id: 1, round: 1, question_type: 'mcq_vi', is_correct: true },
        { word_id: 2, round: 1, question_type: 'mcq_vi', is_correct: false },
      ],
    });

    render(
      <SprintScreen
        session={resumedSession}
        onExit={onExit}
        submitAnswerFn={submitAnswerFn}
        completeSessionFn={completeSessionFn}
      />
    );

    // Intro word and first 2 MCQs should be skipped
    expect(screen.queryByText('push back on')).not.toBeInTheDocument();
    expect(screen.queryByText('align on')).not.toBeInTheDocument();
    expect(screen.queryByText('mitigate')).not.toBeInTheDocument();

    // 3rd MCQ is rendered directly
    expect(screen.getByText('bottleneck')).toBeInTheDocument();
    expect(screen.getByText('1/1')).toBeInTheDocument();

    // Mistake queue initialized from unanswered round 1 mistake (word_id 2)
    expect(screen.getByText(/1 lỗi/i)).toBeInTheDocument();

    // Answer the 3rd question and advance to Mistake Review for word_id 2
    fireEvent.click(screen.getByRole('button', { name: /nút thắt cổ chai/i }));
    expect(submitAnswerFn).toHaveBeenCalledWith('sess_test_1', {
      word_id: 3,
      round: 1,
      question_type: 'mcq_vi',
      is_correct: true,
      response_ms: expect.any(Number),
    });

    fireEvent.click(screen.getByRole('button', { name: /Tiếp/i }));
    expect(screen.getByText(/Ôn lại lỗi sai/i)).toBeInTheDocument();
    expect(screen.getByText('mitigate')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /giảm thiểu/i }));
    fireEvent.click(screen.getByRole('button', { name: /Tiếp/i }));

    expect(await screen.findByText(/Hoàn thành Sprint/i)).toBeInTheDocument();
    expect(completeSessionFn).toHaveBeenCalledTimes(1);

    const homeBtn = screen.getByRole('button', { name: /Về trang chủ/i });
    fireEvent.click(homeBtn);
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('SprintScreen exit button and ESC key call onExit and progress bar respects reduced motion', () => {
    const onExit = vi.fn();
    const { container } = render(
      <SprintScreen session={makeSession()} onExit={onExit} submitAnswerFn={vi.fn()} />
    );

    const exitBtn = screen.getByRole('button', { name: 'Thoát sprint' });
    expect(exitBtn.className).toContain('min-h-[48px]');
    expect(exitBtn.className).toContain('min-w-[48px]');

    const progressFill = container.querySelector('[data-testid="sprint-progress-fill"]');
    expect(progressFill?.className).toContain('motion-reduce:transition-none');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onExit).toHaveBeenCalledTimes(1);

    fireEvent.click(exitBtn);
    expect(onExit).toHaveBeenCalledTimes(2);
  });

  it('SprintScreen replays audio on Space key when not focused on a button', () => {
    const speakMock = vi.fn();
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
      value: {
        cancel: cancelMock,
        speak: speakMock,
        getVoices: () => [],
      },
    });

    render(
      <SprintScreen session={makeSession()} onExit={vi.fn()} submitAnswerFn={vi.fn()} />
    );

    fireEvent.keyDown(document.body, { key: ' ' });
    expect(speakMock).toHaveBeenCalledTimes(1);
    expect(speakMock.mock.calls[0][0].text).toBe('push back on');
    expect(speakMock.mock.calls[0][0].rate).toBe(1);
  });

  it('ignores repeated keydown events (e.repeat === true) across Intro, MCQ, and SprintScreen shortcuts', () => {
    const onIntroNext = vi.fn();
    const onExit = vi.fn();
    const onAnswer = vi.fn();
    const onNext = vi.fn();
    const speakMock = vi.fn();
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
      value: { cancel: vi.fn(), speak: speakMock, getVoices: () => [] },
    });

    const { unmount } = render(
      <Round1IntroCard word={sampleIntroWord} index={0} total={3} onNext={onIntroNext} />
    );
    fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    expect(onIntroNext).not.toHaveBeenCalled();
    unmount();

    const { unmount: unmountMCQ } = render(
      <Round1MCQCard
        question={sampleMCQ}
        onAnswer={onAnswer}
        onMistake={vi.fn()}
        onNext={onNext}
      />
    );
    fireEvent.keyDown(window, { key: '1', repeat: true });
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: '1', repeat: false });
    expect(onAnswer).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    expect(onNext).not.toHaveBeenCalled();
    unmountMCQ();

    render(
      <SprintScreen session={makeSession()} onExit={onExit} submitAnswerFn={vi.fn()} />
    );
    fireEvent.keyDown(document.body, { key: ' ', repeat: true });
    fireEvent.keyDown(window, { key: 'Escape', repeat: true });
    expect(speakMock).not.toHaveBeenCalled();
    expect(onExit).not.toHaveBeenCalled();
  });

  it('App starts sprint, hides NavChrome, refreshes stats on exit, and surfaces ApiError on start failure', async () => {
    const summary: StatsSummary = {
      local_date: '2026-12-11',
      current_streak: 3,
      longest_streak: 5,
      completed_today: false,
      due_counts: { new: 1, unmastered: 2, retention_check: 1, total_words: 12 },
      box_distribution: { '0': 4, '1': 3, '2': 2, '3': 1, '4': 1, '5': 1 },
      last_sync: null,
    };

    let startCalls = 0;
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/auth/me') {
        return Promise.resolve(
          new Response(
            JSON.stringify({ auth_mode: 'local', authenticated: true, user: null }),
            { status: 200 }
          )
        );
      }
      if (url === '/api/stats/summary') {
        return Promise.resolve(new Response(JSON.stringify(summary), { status: 200 }));
      }
      if (url === '/api/session/start') {
        startCalls += 1;
        if (startCalls === 1) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                error: { code: 'INSUFFICIENT_WORDS', message: 'Cần ít nhất 4 từ để học.' },
              }),
              { status: 422 }
            )
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify(makeSession()), { status: 200 })
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    const startBtn = await screen.findByRole('button', { name: /Bắt đầu ngay/i });
    await waitFor(() => expect(startBtn).toBeEnabled());

    // First click fails with 422 -> shows error banner on Home
    fireEvent.click(startBtn);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cần ít nhất 4 từ để học.'
    );
    expect(screen.getByRole('navigation', { name: 'Điều hướng chính' })).toBeInTheDocument();

    // Second click succeeds -> hides NavChrome and renders SprintScreen
    fireEvent.click(startBtn);
    expect(await screen.findByText('push back on')).toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: 'Điều hướng chính' })
    ).not.toBeInTheDocument();

    // Exiting sprint restores NavChrome and re-fetches /api/stats/summary
    fireEvent.click(screen.getByRole('button', { name: 'Thoát sprint' }));
    expect(
      await screen.findByRole('navigation', { name: 'Điều hướng chính' })
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/stats/summary',
      expect.anything()
    );
    expect(startCalls).toBe(2);
  });
});
