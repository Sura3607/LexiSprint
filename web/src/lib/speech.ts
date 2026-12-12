export interface SpeakOptions {
  rate?: 1.0 | 0.8;
  onStart?: () => void;
  onEnd?: () => void;
}

const PREFERRED_NAME_RE = /enhanced|natural|premium|neural|siri/i;

// Keep a module-level reference so Chromium/Edge GC does not collect the active utterance mid-speech.
let activeUtterance: SpeechSynthesisUtterance | null = null;
let cachedVoices: SpeechSynthesisVoice[] = [];
let listenerBoundTo: SpeechSynthesis | null = null;

function ensureVoicesLoaded(synth: SpeechSynthesis): SpeechSynthesisVoice[] {
  const live = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
  if (live.length > 0) {
    cachedVoices = live;
  }

  if (listenerBoundTo !== synth && typeof synth.addEventListener === 'function') {
    listenerBoundTo = synth;
    synth.addEventListener('voiceschanged', () => {
      if (typeof synth.getVoices === 'function') {
        const updated = synth.getVoices();
        if (updated.length > 0) {
          cachedVoices = updated;
        }
      }
    });
  }

  return live.length > 0 ? live : cachedVoices;
}

function selectFromPool(pool: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!pool.length) {
    return null;
  }

  const enUS = pool.filter((v) => v.lang.toLowerCase().startsWith('en-us'));
  const enGB = pool.filter((v) => v.lang.toLowerCase().startsWith('en-gb'));
  const anyEn = pool.filter((v) => v.lang.toLowerCase().startsWith('en'));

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
 * Picks the best English voice.
 * Prefers local OS voices (`localService === true`) over remote/online voices,
 * because Microsoft Edge's Online (Natural) voices frequently fail silently on Windows.
 */
function pickEnglishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices.length) {
    return null;
  }

  const localVoices = voices.filter((v) => v.localService);
  return selectFromPool(localVoices) ?? selectFromPool(voices);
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

  const voices = ensureVoicesLoaded(synth);
  const voice = pickEnglishVoice(voices);
  const utterance = new SpeechSynthesisUtterance(trimmed);

  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  } else {
    utterance.lang = 'en-US';
  }

  utterance.rate = opts.rate ?? 1.0;

  let finished = false;
  let started = false;
  const handleEnd = () => {
    if (finished) {
      return;
    }
    finished = true;
    if (activeUtterance === utterance) {
      activeUtterance = null;
    }
    opts.onEnd?.();
  };

  utterance.onstart = () => {
    started = true;
    opts.onStart?.();
  };
  utterance.onend = handleEnd;
  utterance.onerror = () => {
    // If a remote/online voice errored before starting, fall back once to default OS voice.
    if (!started && voice && !voice.localService) {
      const fallback = new SpeechSynthesisUtterance(trimmed);
      fallback.lang = 'en-US';
      fallback.rate = opts.rate ?? 1.0;
      fallback.onstart = () => {
        started = true;
        opts.onStart?.();
      };
      fallback.onend = handleEnd;
      fallback.onerror = handleEnd;
      activeUtterance = fallback;
      try {
        synth.speak(fallback);
        if (typeof synth.resume === 'function') {
          synth.resume();
        }
        return;
      } catch {
        // Fall through to handleEnd
      }
    }
    handleEnd();
  };

  activeUtterance = utterance;

  try {
    synth.speak(utterance);
    // Workaround for Chromium/Edge pausing the speech engine after cancel().
    if (typeof synth.resume === 'function') {
      synth.resume();
    }
    return true;
  } catch {
    handleEnd();
    return false;
  }
}

/** Cancels any active or queued Web Speech synthesis. */
export function stop(): void {
  activeUtterance = null;
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    return;
  }
  window.speechSynthesis.cancel();
}

export const speech = {
  speak,
  stop,
};
