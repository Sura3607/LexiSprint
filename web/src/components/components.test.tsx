import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioButton } from './AudioButton';
import { GlassCard } from './GlassCard';
import { NoteDrawer } from './NoteDrawer';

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
