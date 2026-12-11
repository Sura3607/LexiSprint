import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WordTilesQuestion } from '../lib/api';
import { Round4View } from './Round4View';

const sampleTilesQuestion: WordTilesQuestion = {
  word_id: 31,
  meaning_vi: 'Chúng ta cần thống nhất về phạm vi trước khi bắt đầu.',
  example_en: 'We need to align on the scope first.',
  tiles: ['scope first.', 'We need', 'the', 'to align on'],
  expected_tiles: ['We need', 'to align on', 'the', 'scope first.'],
};

describe('Round4View', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('assembles tiles from bank to tray, allows returning tiles to bank, submits correct word_tiles answer, and advances on Tiếp', () => {
    const onAnswer = vi.fn();
    const onMistake = vi.fn();
    const onNext = vi.fn();

    const { container } = render(
      <Round4View
        question={sampleTilesQuestion}
        onAnswer={onAnswer}
        onMistake={onMistake}
        onNext={onNext}
      />
    );

    expect(container.querySelector('input[type="text"]')).toBeNull();
    expect(screen.getByText(sampleTilesQuestion.meaning_vi)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /0\.8x|Nghe chậm/i })).toBeInTheDocument();

    const checkBtn = screen.getByRole('button', { name: /Kiểm tra câu/i });
    expect(checkBtn).toBeDisabled();
    expect(checkBtn.className).toContain('min-h-[52px]');

    const bank = screen.getByRole('group', { name: 'Ngân hàng từ' });
    const tray = screen.getByRole('group', { name: 'Khay câu trả lời' });

    // Tap wrong tile first, then return it from tray back to bank
    const bankTile = within(bank).getByRole('button', { name: 'scope first.' });
    expect(bankTile.className).toContain('min-h-[48px]');
    expect(bankTile.className).toContain('min-w-[48px]');
    fireEvent.click(bankTile);
    expect(checkBtn).toBeEnabled();
    expect(within(bank).getByRole('button', { name: 'scope first.' })).toBeDisabled();
    const trayTile = within(tray).getByRole('button', { name: 'scope first.' });
    expect(trayTile.className).toContain('min-h-[48px]');
    expect(trayTile.className).toContain('min-w-[48px]');
    expect(trayTile.className).toContain('animate-pop-in');
    expect(trayTile.className).toContain('motion-reduce:animate-none');
    fireEvent.click(trayTile);

    expect(checkBtn).toBeDisabled();
    expect(within(bank).getByRole('button', { name: 'scope first.' })).toBeEnabled();

    // Tap tiles in exact expected order
    fireEvent.click(within(bank).getByRole('button', { name: 'We need' }));
    fireEvent.click(within(bank).getByRole('button', { name: 'to align on' }));
    fireEvent.click(within(bank).getByRole('button', { name: 'the' }));
    fireEvent.click(within(bank).getByRole('button', { name: 'scope first.' }));

    fireEvent.click(checkBtn);

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({
      word_id: 31,
      round: 4,
      question_type: 'word_tiles',
      is_correct: true,
      response_ms: expect.any(Number),
    });
    expect(onMistake).not.toHaveBeenCalled();
    expect(tray.className).toContain('#10B981');

    // Tiles in tray are locked after check
    expect(within(tray).getByRole('button', { name: 'We need' })).toBeDisabled();

    const nextBtn = screen.getByRole('button', { name: /Tiếp/i });
    fireEvent.click(nextBtn);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('marks wrong assembly with rose highlight, shake, expected sentence, onMistake, round=5 support, and Enter repeat guard', () => {
    const onAnswer = vi.fn();
    const onMistake = vi.fn();
    const onNext = vi.fn();

    render(
      <Round4View
        question={sampleTilesQuestion}
        round={5}
        onAnswer={onAnswer}
        onMistake={onMistake}
        onNext={onNext}
      />
    );

    const bank = screen.getByRole('group', { name: 'Ngân hàng từ' });
    const tray = screen.getByRole('group', { name: 'Khay câu trả lời' });

    fireEvent.click(within(bank).getByRole('button', { name: 'scope first.' }));
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra câu/i }));

    expect(onAnswer).toHaveBeenCalledWith({
      word_id: 31,
      round: 5,
      question_type: 'word_tiles',
      is_correct: false,
      response_ms: expect.any(Number),
    });
    expect(onMistake).toHaveBeenCalledTimes(1);
    expect(tray.className).toContain('#F43F5E');
    expect(tray.className).toContain('animate-shake-x');
    expect(screen.getByText('We need to align on the scope first.')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Enter', repeat: false });
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
