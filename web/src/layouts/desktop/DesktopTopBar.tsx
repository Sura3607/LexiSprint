import { NavBarBase, type NavLayoutProps } from '../NavBarBase';

export type { NavLayoutProps };

/** Top centered floating glass capsule bar for desktop viewports. */
export function DesktopTopBar({ activeTab, onSelect }: NavLayoutProps) {
  return (
    <NavBarBase
      activeTab={activeTab}
      onSelect={onSelect}
      navClassName="mat-ios-glass fixed left-1/2 top-5 z-30 flex -translate-x-1/2 flex-row items-center gap-1.5 rounded-full p-1.5"
      buttonClassName="gap-1.5 px-4 py-2 text-sm"
      labelClassName="relative z-10"
    />
  );
}
