export interface SpeakOptions {
  rate?: 1.0 | 0.8;
  onStart?: () => void;
  onEnd?: () => void;
}

const PREFERRED_NAME_RE = /enhanced|natural|premium|neural|siri/i;

function pickEnglishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices.length) {
    return null;
  }

  const enUS = voices.filter((v) => v.lang.toLowerCase().startsWith('en-us'));
  const enGB = voices.filter((v) => v.lang.toLowerCase().startsWith('en-gb'));
  const anyEn = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));

  return (
    enUS.find((v) => PREFERRED_NAME_RE.test(v.name)) ??
    enGB.find((v) => PREFERRED_NAME_RE.test(v.name)) ??
    enUS[0] ??
    enGB[0] ??
    anyEn[0] ??
    null
  );
}

/**
 * Speaks an English word or sentence using the browser Web Speech API.
 * Returns true if synthesis started/queued, or false if unavailable.
 */
export function speak(text: string, opts: SpeakOptions = {}): boolean {
  if (
    typeof window === 'undefined' ||
    !window.speechSynthesis ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    return false;
  }

  const trimmed = text.trim();
  if (!trimmed) {
    return false;
  }

  const synth = window.speechSynthesis;
  synth.cancel();

  const utterance = new SpeechSynthesisUtterance(trimmed);
  const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
  const voice = pickEnglishVoice(voices);

  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  } else {
    utterance.lang = 'en-US';
  }

  utterance.rate = opts.rate ?? 1.0;

  let finished = false;
  const handleEnd = () => {
    if (finished) {
      return;
    }
    finished = true;
    opts.onEnd?.();
  };

  utterance.onstart = () => {
    opts.onStart?.();
  };
  utterance.onend = handleEnd;
  utterance.onerror = handleEnd;

  try {
    synth.speak(utterance);
    return true;
  } catch {
    handleEnd();
    return false;
  }
}

/** Cancels any active or queued Web Speech synthesis. */
export function stop(): void {
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    return;
  }
  window.speechSynthesis.cancel();
}

export const speech = {
  speak,
  stop,
};
