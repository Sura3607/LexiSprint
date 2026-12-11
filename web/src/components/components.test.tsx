import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioButton } from './AudioButton';
import { GlassCard } from './GlassCard';
import { NoteDrawer } from './NoteDrawer';

interface MockUtterance {
  text: string;
  lang: string;
  rate: number;
  voice: SpeechSynthesisVoice | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

function setupMockSpeech() {
  const utterances: MockUtterance[] = [];
  const cancel = vi.fn();
  const speak = vi.fn();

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
      utterances.push(this);
    }
  }

  Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
    configurable: true,
    writable: true,
    value: FakeUtterance,
  });
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    writable: true,
    value: {
      cancel,
      speak,
      getVoices: () => [],
    },
  });

  return { utterances, cancel, speak };
}

describe('shared Style 01 components', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('GlassCard applies variant glass classes', () => {
    const { container } = render(
      <GlassCard variant="hero">
        <span>Hero Content</span>
      </GlassCard>
    );
    const card = container.firstElementChild;
    expect(card).toHaveClass('mat-ios-glass', 'rounded-[34px]');
    expect(screen.getByText('Hero Content')).toBeInTheDocument();
  });

  it('AudioButton enforces 48px tap targets and toggles slow mode', () => {
    const { speak } = setupMockSpeech();

    render(<AudioButton text="push back on" label="Nghe" showSlowToggle />);
    const primaryBtn = screen.getByRole('button', { name: /Nghe \(1x\)/i });
    const slowBtn = screen.getByRole('button', { name: /Nghe chậm/i });

    expect(primaryBtn.className).toContain('min-w-[48px]');
    expect(primaryBtn.className).toContain('min-h-[48px]');
    expect(slowBtn.className).toContain('min-w-[48px]');
    expect(slowBtn.className).toContain('min-h-[48px]');

    fireEvent.click(primaryBtn);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(primaryBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(slowBtn);
    expect(speak).toHaveBeenCalledTimes(2);
    expect(slowBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('AudioButton ignores stale onEnd/onError from superseded utterance and idle unmount does not call stop()', () => {
    const { utterances, cancel } = setupMockSpeech();

    const { unmount: unmountIdle } = render(<AudioButton text="idle button" label="Idle" />);
    unmountIdle();
    expect(cancel).not.toHaveBeenCalled();

    const { unmount: unmountActive } = render(
      <AudioButton text="push back on" label="Nghe" showSlowToggle />
    );
    const primaryBtn = screen.getByRole('button', { name: /Nghe \(1x\)/i });
    const slowBtn = screen.getByRole('button', { name: /Nghe chậm/i });

    // Start 1.0x
    fireEvent.click(primaryBtn);
    expect(utterances).toHaveLength(1);
    act(() => {
      utterances[0].onstart?.();
    });
    expect(primaryBtn).toHaveAttribute('aria-pressed', 'true');

    // Switch immediately to 0.8x (cancels first utterance)
    fireEvent.click(slowBtn);
    expect(utterances).toHaveLength(2);
    expect(slowBtn).toHaveAttribute('aria-pressed', 'true');

    // Superseded first utterance fires async onerror/onend — must NOT clear 0.8x active state
    act(() => {
      utterances[0].onerror?.();
      utterances[0].onend?.();
    });
    expect(slowBtn).toHaveAttribute('aria-pressed', 'true');
    expect(primaryBtn).toHaveAttribute('aria-pressed', 'false');

    // Second utterance completes — clears speaking state
    act(() => {
      utterances[1].onstart?.();
      utterances[1].onend?.();
    });
    expect(slowBtn).toHaveAttribute('aria-pressed', 'false');

    // Unmounting after speaking ended must not call stop()
    const cancelCountBeforeUnmount = cancel.mock.calls.length;
    unmountActive();
    expect(cancel).toHaveBeenCalledTimes(cancelCountBeforeUnmount);
  });

  it('NoteDrawer hides when empty and toggles note_vi when clicked', () => {
    const { container, rerender } = render(<NoteDrawer note="   " />);
    expect(container.firstChild).toBeNull();

    rerender(<NoteDrawer note="Dùng lịch sự hơn reject." />);
    const toggleBtn = screen.getByRole('button', { name: /Mẹo nhớ/i });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Dùng lịch sự hơn reject.')).not.toBeInTheDocument();

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Dùng lịch sự hơn reject.')).toBeInTheDocument();
  });
});
