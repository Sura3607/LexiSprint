import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/cn';
import { SPRING_SNAPPY } from '../lib/motion';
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
  className,
}: AudioButtonProps) {
  const { t } = useTranslation();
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
    <div className={cn('inline-flex items-center gap-2', className)}>
      <motion.button
        type="button"
        onClick={() => handlePlay(rate)}
        aria-label={
          label
            ? t('audio.playWithRate', { label, rate })
            : t('audio.pronounce', { text })
        }
        aria-pressed={isPrimarySpeaking}
        whileTap={{ scale: 0.94 }}
        transition={SPRING_SNAPPY}
        className={cn(
          'mat-ios-glass mat-ios-glass-hover inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-[#007AFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]',
          isPrimarySpeaking && 'ring-2 ring-[#007AFF]/35'
        )}
      >
        {isPrimarySpeaking ? (
          <EqualizerIcon size={18} animated />
        ) : (
          <VolumeIcon size={18} />
        )}
        {label ? <span>{label}</span> : null}
      </motion.button>

      {showSlowToggle ? (
        <motion.button
          type="button"
          onClick={() => handlePlay(0.8)}
          aria-label={t('audio.playSlow', { text })}
          aria-pressed={isSlowSpeaking}
          whileTap={{ scale: 0.94 }}
          transition={SPRING_SNAPPY}
          className={cn(
            'mat-ios-glass mat-ios-glass-hover inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-semibold tabular-nums text-[#475569] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]',
            isSlowSpeaking && 'text-[#007AFF] ring-2 ring-[#007AFF]/35'
          )}
        >
          {isSlowSpeaking ? <EqualizerIcon size={15} animated /> : null}
          <span>{t('audio.slowRate')}</span>
        </motion.button>
      ) : null}
    </div>
  );
}
