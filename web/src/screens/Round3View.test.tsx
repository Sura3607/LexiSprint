import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScenarioQuestion } from '../lib/api';
import { Round3View } from './Round3View';

const sampleScenario: ScenarioQuestion = {
  word_id: 21,
  context: 'Code Review',
  prompt: 'Your teammate opened a huge PR before Friday deploy. How do you politely ask to split it?',
  options: [
    'Could we push back on the extra refactoring and ship the fix first?',
    'Delete half of your PR now.',
    'This code is bad and too big.',
    'I will ignore this PR until next month.',
  ],
  answer_index: 0,
  explanation: '"Push back on" sounds collaborative and constructive in a code review.',
};

describe('Round3View', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders context pill, prompt, 4 A/B/C/D cards, submits scenario answer, shows feedback & expandable explanation, and advances on Tiếp', () => {
    const onAnswer = vi.fn();
    const onMistake = vi.fn();
    const onNext = vi.fn();

    const { container } = render(
      <Round3View
        question={sampleScenario}
        onAnswer={onAnswer}
        onMistake={onMistake}
        onNext={onNext}
      />
    );

    expect(container.querySelector('input[type="text"]')).toBeNull();
    expect(screen.getByText('Code Review')).toBeInTheDocument();
    expect(screen.getByText(sampleScenario.prompt)).toBeInTheDocument();
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(screen.getByText('C')).toBeInTheDocument();
    expect(screen.getByText('D')).toBeInTheDocument();

    const correctBtn = screen.getByRole('button', {
      name: /Could we push back on the extra refactoring/i,
    });
    expect(correctBtn.className).toContain('rounded-[22px]');
    expect(correctBtn.className).toContain('min-h-[56px]');

    // Explanation is collapsed until answered and expanded
    expect(
      screen.queryByText(sampleScenario.explanation)
    ).not.toBeInTheDocument();

    fireEvent.click(correctBtn);

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({
      word_id: 21,
      round: 3,
      question_type: 'scenario',
      is_correct: true,
      response_ms: expect.any(Number),
    });
    expect(onMistake).not.toHaveBeenCalled();
    expect(correctBtn.className).toContain('#10B981');

    // Expand explanation drawer
    const explainBtn = screen.getByRole('button', { name: /Giải thích/i });
    expect(explainBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(explainBtn);
    expect(explainBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(sampleScenario.explanation)).toBeInTheDocument();

    // Advance with Tiếp
    const nextBtn = screen.getByRole('button', { name: /Tiếp/i });
    expect(nextBtn.className).toContain('min-h-[52px]');
    fireEvent.click(nextBtn);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('handles wrong tap with rose highlight, shake, onMistake, custom round prop, and keyboard shortcuts with repeat guard', () => {
    const onAnswer = vi.fn();
    const onMistake = vi.fn();
    const onNext = vi.fn();

    render(
      <Round3View
        question={{ ...sampleScenario, context: '', explanation: '' }}
        round={5}
        onAnswer={onAnswer}
        onMistake={onMistake}
        onNext={onNext}
      />
    );

    // Defaults empty context to Daily
    expect(screen.getByText('Daily')).toBeInTheDocument();

    // Repeat keydown ignored
    fireEvent.keyDown(window, { key: '2', repeat: true });
    expect(onAnswer).not.toHaveBeenCalled();

    // Select option 2 (index 1, wrong)
    fireEvent.keyDown(window, { key: '2', repeat: false });
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({
      word_id: 21,
      round: 5,
      question_type: 'scenario',
      is_correct: false,
      response_ms: expect.any(Number),
    });
    expect(onMistake).toHaveBeenCalledTimes(1);

    const wrongBtn = screen.getByRole('button', {
      name: /Delete half of your PR now/i,
    });
    const correctBtn = screen.getByRole('button', {
      name: /Could we push back on the extra refactoring/i,
    });
    expect(wrongBtn.className).toContain('#F43F5E');
    expect(wrongBtn.className).toContain('animate-shake-x');
    expect(correctBtn.className).toContain('#10B981');
    expect(screen.queryByRole('button', { name: /Giải thích/i })).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Enter', repeat: false });
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
