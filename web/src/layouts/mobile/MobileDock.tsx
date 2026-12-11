import { NavBarBase, type NavLayoutProps } from '../NavBarBase';

export type { NavLayoutProps };

/** Bottom floating glass capsule dock for mobile viewports. */
export function MobileDock({ activeTab, onSelect }: NavLayoutProps) {
  return (
    <NavBarBase
      activeTab={activeTab}
      onSelect={onSelect}
      navClassName="mat-ios-glass fixed bottom-[max(16px,env(safe-area-inset-bottom))] left-1/2 z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 flex-row items-center gap-1 rounded-full p-1.5"
      buttonClassName="gap-1.5 px-3.5 py-2 text-xs"
      labelClassName="relative z-10"
    />
  );
}
