import { useDeviceMode, type DeviceMode } from '../hooks/useDeviceMode';
import type { NavLayoutProps, NavTab } from '../layouts/NavBarBase';
import { DesktopTopBar } from '../layouts/desktop/DesktopTopBar';
import { MobileDock } from '../layouts/mobile/MobileDock';
import { TabletRail } from '../layouts/tablet/TabletRail';

export type { NavLayoutProps, NavTab };

export interface NavChromeProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  hidden?: boolean;
  deviceMode?: DeviceMode;
}

/** Renders the adaptive navigation chrome matching the active device mode. */
export function NavChrome({
  activeTab,
  onSelect,
  hidden = false,
  deviceMode,
}: NavChromeProps) {
  const detectedMode = useDeviceMode();
  const mode = deviceMode ?? detectedMode;

  if (hidden) {
    return null;
  }

  switch (mode) {
    case 'mobile':
      return <MobileDock activeTab={activeTab} onSelect={onSelect} />;
    case 'tablet':
      return <TabletRail activeTab={activeTab} onSelect={onSelect} />;
    case 'desktop':
      return <DesktopTopBar activeTab={activeTab} onSelect={onSelect} />;
  }
}
