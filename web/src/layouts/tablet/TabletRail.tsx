import { NavBarBase, type NavLayoutProps } from '../NavBarBase';

export type { NavLayoutProps };

/** Left floating 68px glass rail for tablet viewports. */
export function TabletRail({ activeTab, onSelect }: NavLayoutProps) {
  return (
    <NavBarBase
      activeTab={activeTab}
      onSelect={onSelect}
      navClassName="mat-ios-glass fixed left-4 top-1/2 z-30 flex w-[68px] -translate-y-1/2 flex-col items-center gap-2 rounded-[28px] px-1.5 py-2.5"
      buttonClassName="w-full px-0 py-2 text-xs"
      labelClassName="sr-only"
    />
  );
}
