import { useEffect, useRef, useState } from 'react';
import { speak, stop } from '../lib/speech';
import { EqualizerIcon, VolumeIcon } from './Icons';

export interface AudioButtonProps {
  text: string;
  rate?: 1.0 | 0.8;
  label?: string;
  showSlowToggle?: boolean;
  className?: string;
}

export function AudioButton({
  text,
  rate = 1.0,
  label,
  showSlowToggle = false,
  className = '',
}: AudioButtonProps) {
  const [activeRate, setActiveRate] = useState<1.0 | 0.8 | null>(null);
  const mountedRef = useRef(true);
  const playIdRef = useRef(0);
  const isSpeakingRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (isSpeakingRef.current) {
        playIdRef.current += 1;
        isSpeakingRef.current = false;
        stop();
      }
    };
  }, []);

  const handlePlay = (targetRate: 1.0 | 0.8) => {
    if (!text.trim()) {
      return;
    }

    if (activeRate === targetRate) {
      playIdRef.current += 1;
      isSpeakingRef.current = false;
      stop();
      setActiveRate(null);
      return;
    }

    const playId = ++playIdRef.current;
    isSpeakingRef.current = true;
    setActiveRate(targetRate);

    const started = speak(text, {
      rate: targetRate,
      onStart: () => {
        if (mountedRef.current && playIdRef.current === playId) {
          isSpeakingRef.current = true;
          setActiveRate(targetRate);
        }
      },
      onEnd: () => {
        if (mountedRef.current && playIdRef.current === playId) {
          isSpeakingRef.current = false;
          setActiveRate(null);
        }
      },
    });

    if (!started && mountedRef.current && playIdRef.current === playId) {
      isSpeakingRef.current = false;
      setActiveRate(null);
    }
  };

  const isPrimarySpeaking = activeRate === rate;
  const isSlowSpeaking = activeRate === 0.8;

  return (
    <div className={`inline-flex items-center gap-2 ${className}`.trim()}>
      <button
        type="button"
        onClick={() => handlePlay(rate)}
        aria-label={label ? `${label} (${rate}x)` : `Phát âm "${text}"`}
        aria-pressed={isPrimarySpeaking}
        className={`spring-btn mat-ios-glass inline-flex min-h-[48px] min-w-[48px] items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-[#007AFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] ${
          isPrimarySpeaking ? 'ring-2 ring-[#007AFF]/35' : ''
        }`.trim()}
      >
        {isPrimarySpeaking ? (
          <EqualizerIcon size={18} animated />
        ) : (
          <VolumeIcon size={18} />
        )}
        {label ? <span>{label}</span> : null}
      </button>

      {showSlowToggle ? (
        <button
          type="button"
          onClick={() => handlePlay(0.8)}
          aria-label={`Nghe chậm "${text}" (0.8x)`}
          aria-pressed={isSlowSpeaking}
          className={`spring-btn mat-ios-glass inline-flex min-h-[48px] min-w-[48px] items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-semibold tabular-nums text-[#475569] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] ${
            isSlowSpeaking ? 'text-[#007AFF] ring-2 ring-[#007AFF]/35' : ''
          }`.trim()}
        >
          {isSlowSpeaking ? <EqualizerIcon size={15} animated /> : null}
          <span>0.8x</span>
        </button>
      ) : null}
    </div>
  );
}
