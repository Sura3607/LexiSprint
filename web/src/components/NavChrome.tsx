import type { ComponentType } from 'react';
import { BookIcon, ChartIcon, HomeIcon, type IconProps } from './Icons';

export type NavTab = 'today' | 'words' | 'progress';

export interface NavChromeProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  hidden?: boolean;
}

interface NavItem {
  id: NavTab;
  label: string;
  Icon: ComponentType<IconProps>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'today', label: 'Hôm nay', Icon: HomeIcon },
  { id: 'words', label: 'Kho từ', Icon: BookIcon },
  { id: 'progress', label: 'Tiến độ', Icon: ChartIcon },
];

export function NavChrome({ activeTab, onSelect, hidden = false }: NavChromeProps) {
  if (hidden) {
    return null;
  }

  return (
    <nav
      aria-label="Điều hướng chính"
      className="mat-ios-glass fixed bottom-[max(16px,env(safe-area-inset-bottom))] left-1/2 z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 flex-row items-center gap-1 rounded-full p-1.5 md:bottom-auto md:left-4 md:top-1/2 md:w-[68px] md:translate-x-0 md:-translate-y-1/2 md:flex-col md:gap-2 md:rounded-[28px] md:px-1.5 md:py-2.5 min-[1200px]:left-1/2 min-[1200px]:top-5 min-[1200px]:w-auto min-[1200px]:-translate-x-1/2 min-[1200px]:translate-y-0 min-[1200px]:flex-row min-[1200px]:gap-1.5 min-[1200px]:rounded-full min-[1200px]:p-1.5"
    >
      {NAV_ITEMS.map(({ id, label, Icon }) => {
        const isActive = activeTab === id;
        return (
          <button
            key={id}
            type="button"
            title={label}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onSelect(id)}
            className={`spring-btn inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold whitespace-nowrap md:w-full md:px-0 min-[1200px]:w-auto min-[1200px]:px-4 min-[1200px]:text-sm ${
              isActive
                ? 'bg-[#007AFF] text-white shadow-[0_8px_18px_-6px_rgba(0,122,255,0.55)]'
                : 'text-[#475569] hover:bg-white/60 hover:text-[#0F172A]'
            }`}
          >
            <Icon size={18} />
            <span className="md:sr-only min-[1200px]:not-sr-only">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
