import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/cn';
import { APPLE_EASE, SPRING_SNAPPY } from '../lib/motion';
import { ChevronDownIcon, LightbulbIcon } from './Icons';

export interface NoteDrawerProps {
  note?: string;
  label?: string;
  defaultOpen?: boolean;
  className?: string;
}

export function NoteDrawer({
  note,
  label,
  defaultOpen = false,
  className,
}: NoteDrawerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultOpen);

  if (!note || !note.trim()) {
    return null;
  }

  return (
    <div className={cn('w-full', className)}>
      <motion.button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        whileTap={{ scale: 0.96 }}
        transition={SPRING_SNAPPY}
        className="mat-ios-glass mat-ios-glass-hover inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-[#475569] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
      >
        <LightbulbIcon size={17} className="text-[#007AFF]" />
        <span>{label ?? t('note.memoryTip')}</span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.22, ease: APPLE_EASE }}
          className="inline-flex items-center"
        >
          <ChevronDownIcon size={16} />
        </motion.span>
      </motion.button>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            key="note-content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: APPLE_EASE }}
            className="overflow-hidden"
          >
            <div className="mat-ios-glass mt-2.5 rounded-[22px] px-4 py-3 text-left text-sm leading-relaxed text-[#475569]">
              {note}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
