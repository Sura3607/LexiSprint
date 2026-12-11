import { useState } from 'react';
import { ChevronDownIcon, LightbulbIcon } from './Icons';

export interface NoteDrawerProps {
  note?: string;
  defaultOpen?: boolean;
  className?: string;
}

export function NoteDrawer({
  note,
  defaultOpen = false,
  className = '',
}: NoteDrawerProps) {
  const [open, setOpen] = useState(defaultOpen);

  if (!note || !note.trim()) {
    return null;
  }

  return (
    <div className={`w-full ${className}`.trim()}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="spring-btn mat-ios-glass inline-flex min-h-[48px] items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-[#475569] hover:bg-white/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
      >
        <LightbulbIcon size={17} className="text-[#007AFF]" />
        <span>Mẹo nhớ</span>
        <ChevronDownIcon
          size={16}
          className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open ? (
        <div className="animate-pop-in mat-ios-glass mt-2.5 rounded-[22px] px-4 py-3 text-left text-sm leading-relaxed text-[#475569]">
          {note}
        </div>
      ) : null}
    </div>
  );
}
