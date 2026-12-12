import type { ComponentType } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/cn';
import { SPRING_SNAPPY } from '../lib/motion';
import { BookIcon, ChartIcon, HomeIcon, SettingsIcon, type IconProps } from '../components/Icons';

export type NavTab = 'today' | 'words' | 'progress' | 'settings';

export interface NavLayoutProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
}

interface NavItem {
  id: NavTab;
  labelKey: 'nav.today' | 'nav.words' | 'nav.progress' | 'nav.settings';
  Icon: ComponentType<IconProps>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'today', labelKey: 'nav.today', Icon: HomeIcon },
  { id: 'words', labelKey: 'nav.words', Icon: BookIcon },
  { id: 'progress', labelKey: 'nav.progress', Icon: ChartIcon },
  { id: 'settings', labelKey: 'nav.settings', Icon: SettingsIcon },
];

interface NavBarBaseProps extends NavLayoutProps {
  navClassName: string;
  buttonClassName?: string;
  labelClassName?: string;
}

/** Shared Liquid Glass navigation container used by MobileDock, TabletRail, and DesktopTopBar. */
export function NavBarBase({
  activeTab,
  onSelect,
  navClassName,
  buttonClassName,
  labelClassName = 'relative z-10',
}: NavBarBaseProps) {
  const { t } = useTranslation();

  return (
    <nav aria-label={t('nav.ariaLabel')} className={navClassName}>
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
              'relative inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-full font-semibold whitespace-nowrap transition-colors duration-200',
              buttonClassName,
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
            <span className={labelClassName}>{label}</span>
          </motion.button>
        );
      })}
    </nav>
  );
}
