import type { ComponentType } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/cn';
import { SPRING_SNAPPY } from '../lib/motion';
import { BookIcon, ChartIcon, HomeIcon, type IconProps } from './Icons';

export type NavTab = 'today' | 'words' | 'progress';

export interface NavChromeProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  hidden?: boolean;
}

interface NavItem {
  id: NavTab;
  labelKey: 'nav.today' | 'nav.words' | 'nav.progress';
  Icon: ComponentType<IconProps>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'today', labelKey: 'nav.today', Icon: HomeIcon },
  { id: 'words', labelKey: 'nav.words', Icon: BookIcon },
  { id: 'progress', labelKey: 'nav.progress', Icon: ChartIcon },
];

export function NavChrome({ activeTab, onSelect, hidden = false }: NavChromeProps) {
  const { t } = useTranslation();

  if (hidden) {
    return null;
  }

  return (
    <nav
      aria-label={t('nav.ariaLabel')}
      className="mat-ios-glass fixed bottom-[max(16px,env(safe-area-inset-bottom))] left-1/2 z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 flex-row items-center gap-1 rounded-full p-1.5 md:bottom-auto md:left-4 md:top-1/2 md:w-[68px] md:translate-x-0 md:-translate-y-1/2 md:flex-col md:gap-2 md:rounded-[28px] md:px-1.5 md:py-2.5 desktop:left-1/2 desktop:top-5 desktop:w-auto desktop:-translate-x-1/2 desktop:translate-y-0 desktop:flex-row desktop:gap-1.5 desktop:rounded-full desktop:p-1.5"
    >
      {NAV_ITEMS.map(({ id, labelKey, Icon }) => {
        const isActive = activeTab === id;
        const label = t(labelKey);
        return (
          <motion.button
            key={id}
            type="button"
            title={label}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onSelect(id)}
            whileTap={{ scale: 0.94 }}
            transition={SPRING_SNAPPY}
            className={cn(
              'relative inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors duration-200 md:w-full md:px-0 desktop:w-auto desktop:px-4 desktop:text-sm',
              isActive
                ? 'text-white'
                : 'text-[#475569] hover:bg-white/60 hover:text-[#0F172A]'
            )}
          >
            {isActive ? (
              <motion.span
                layoutId="lexisprint-nav-pill"
                transition={SPRING_SNAPPY}
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-[#007AFF] shadow-[0_8px_18px_-6px_rgba(0,122,255,0.55)]"
              />
            ) : null}
            <Icon size={18} className="relative z-10" />
            <span className="relative z-10 md:sr-only desktop:not-sr-only">{label}</span>
          </motion.button>
        );
      })}
    </nav>
  );
}
