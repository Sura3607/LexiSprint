import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { speak, speech, stop } from './speech';

interface MockUtterance {
  text: string;
  lang: string;
  rate: number;
  voice: SpeechSynthesisVoice | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

function makeVoice(name: string, lang: string): SpeechSynthesisVoice {
  return {
    name,
    lang,
    default: false,
    localService: true,
    voiceURI: name,
  };
}

describe('speech module', () => {
  const originalSpeechSynthesis = window.speechSynthesis;
  const originalUtterance = globalThis.SpeechSynthesisUtterance;

  let createdUtterances: MockUtterance[];
  let mockCancel: ReturnType<typeof vi.fn>;
  let mockSpeak: ReturnType<typeof vi.fn>;
  let mockVoices: SpeechSynthesisVoice[];

  beforeEach(() => {
    createdUtterances = [];
    mockCancel = vi.fn();
    mockSpeak = vi.fn();
    mockVoices = [
      makeVoice('Vietnamese', 'vi-VN'),
      makeVoice('Daniel', 'en-GB'),
      makeVoice('Samantha (Enhanced)', 'en-US'),
      makeVoice('Fred', 'en-US'),
    ];

    class FakeSpeechSynthesisUtterance {
      text: string;
      lang = '';
      rate = 1;
      voice: SpeechSynthesisVoice | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;

      constructor(text: string) {
        this.text = text;
        createdUtterances.push(this);
      }
    }

    Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
      configurable: true,
      writable: true,
      value: FakeSpeechSynthesisUtterance,
    });

    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: {
        cancel: mockCancel,
        speak: mockSpeak,
        getVoices: () => mockVoices,
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: originalSpeechSynthesis,
    });
    Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
      configurable: true,
      writable: true,
      value: originalUtterance,
    });
    vi.restoreAllMocks();
  });

  it('cancels any in-flight utterance before speaking a new one', () => {
    const ok = speak('push back on');
    expect(ok).toBe(true);
    expect(mockCancel).toHaveBeenCalledTimes(1);
    expect(mockSpeak).toHaveBeenCalledTimes(1);

    const cancelOrder = mockCancel.mock.invocationCallOrder[0];
    const speakOrder = mockSpeak.mock.invocationCallOrder[0];
    expect(cancelOrder).toBeLessThan(speakOrder);
  });

  it('selects preferred enhanced en-US / en-GB voice and applies rate 0.8 or 1.0', () => {
    speak('trade-off', { rate: 0.8 });
    expect(createdUtterances).toHaveLength(1);
    expect(createdUtterances[0].voice?.name).toBe('Samantha (Enhanced)');
    expect(createdUtterances[0].lang).toBe('en-US');
    expect(createdUtterances[0].rate).toBe(0.8);

    // Falls back to en-GB or any en voice if no enhanced en-US voice exists
    mockVoices = [
      makeVoice('Vietnamese', 'vi-VN'),
      makeVoice('Arthur', 'en-GB'),
      makeVoice('Generic English', 'en-AU'),
    ];
    speech.speak('follow up');
    expect(createdUtterances).toHaveLength(2);
    expect(createdUtterances[1].voice?.name).toBe('Arthur');
    expect(createdUtterances[1].rate).toBe(1.0);
  });

  it('falls back to any en voice when neither en-US nor en-GB is available', () => {
    mockVoices = [
      makeVoice('Vietnamese', 'vi-VN'),
      makeVoice('Karen', 'en-AU'),
    ];

    const ok = speak('align on');
    expect(ok).toBe(true);
    expect(createdUtterances[0].voice?.name).toBe('Karen');
  });

  it('triggers onStart and onEnd callbacks on utterance lifecycle and errors', () => {
    const onStart = vi.fn();
    const onEnd = vi.fn();

    speak('bottleneck', { onStart, onEnd });
    const utterance = createdUtterances[0];

    utterance.onstart?.();
    expect(onStart).toHaveBeenCalledTimes(1);

    utterance.onend?.();
    expect(onEnd).toHaveBeenCalledTimes(1);

    // Also invoke onEnd on error so UI speaking state does not get stuck
    const onEndErr = vi.fn();
    speak('rollback', { onEnd: onEndErr });
    createdUtterances[1].onerror?.();
    expect(onEndErr).toHaveBeenCalledTimes(1);
  });

  it('gracefully returns false without throwing when speechSynthesis is undefined', () => {
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: undefined,
    });

    expect(() => speak('resilient')).not.toThrow();
    expect(speak('resilient')).toBe(false);
    expect(() => stop()).not.toThrow();
  });

  it('stops active synthesis when stop() is called', () => {
    stop();
    expect(mockCancel).toHaveBeenCalledTimes(1);
  });

  it('prefers local OS English voice over remote Online (Natural) voices on Edge/Chrome', () => {
    mockVoices = [
      {
        name: 'Microsoft Aria Online (Natural) - English (United States)',
        lang: 'en-US',
        default: false,
        localService: false,
        voiceURI: 'Microsoft Aria Online',
      },
      makeVoice('Microsoft Zira - English (United States)', 'en-US'),
    ];

    const ok = speak('push back on');
    expect(ok).toBe(true);
    expect(createdUtterances[0].voice?.name).toBe(
      'Microsoft Zira - English (United States)'
    );
  });
});
