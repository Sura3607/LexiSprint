import { useEffect, useState } from 'react';

export type DeviceMode = 'mobile' | 'tablet' | 'desktop';

const TABLET_MIN_WIDTH = 768;
const DESKTOP_MIN_WIDTH = 1200;
const DESKTOP_QUERY = `(min-width: ${DESKTOP_MIN_WIDTH}px)`;
const TABLET_QUERY = `(min-width: ${TABLET_MIN_WIDTH}px)`;

/** Maps a viewport width in pixels to the corresponding LexiSprint device mode. */
export function getDeviceModeForWidth(width: number): DeviceMode {
  if (width >= DESKTOP_MIN_WIDTH) {
    return 'desktop';
  }
  if (width >= TABLET_MIN_WIDTH) {
    return 'tablet';
  }
  return 'mobile';
}

function getMediaQueryLists(): {
  desktopMq: MediaQueryList;
  tabletMq: MediaQueryList;
} | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null;
  }
  const desktopMq = window.matchMedia(DESKTOP_QUERY);
  const tabletMq = window.matchMedia(TABLET_QUERY);
  if (!desktopMq || !tabletMq) {
    return null;
  }
  return { desktopMq, tabletMq };
}

function readCurrentDeviceMode(): DeviceMode {
  if (typeof window === 'undefined') {
    return 'mobile';
  }
  const mqls = getMediaQueryLists();
  if (mqls) {
    if (mqls.desktopMq.matches) return 'desktop';
    if (mqls.tabletMq.matches) return 'tablet';
    return 'mobile';
  }
  return getDeviceModeForWidth(window.innerWidth);
}

function subscribeMediaQuery(mql: MediaQueryList, onChange: () => void): () => void {
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }
  // Fallback for legacy Safari versions without MediaQueryList.addEventListener.
  mql.addListener(onChange);
  return () => mql.removeListener(onChange);
}

/**
 * React hook returning the active DeviceMode ('mobile' | 'tablet' | 'desktop').
 * Uses matchMedia listeners when available and falls back to window.innerWidth + resize.
 */
export function useDeviceMode(): DeviceMode {
  const [mode, setMode] = useState<DeviceMode>(readCurrentDeviceMode);

  useEffect(() => {
    const sync = () => {
      setMode(readCurrentDeviceMode());
    };

    sync();

    const mqls = getMediaQueryLists();
    if (mqls) {
      const unsubDesktop = subscribeMediaQuery(mqls.desktopMq, sync);
      const unsubTablet = subscribeMediaQuery(mqls.tabletMq, sync);
      return () => {
        unsubDesktop();
        unsubTablet();
      };
    }

    window.addEventListener('resize', sync);
    return () => {
      window.removeEventListener('resize', sync);
    };
  }, []);

  return mode;
}
