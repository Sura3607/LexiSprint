import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDeviceModeForWidth, useDeviceMode } from './useDeviceMode';

describe('getDeviceModeForWidth', () => {
  it.each([
    [428, 'mobile'],
    [767, 'mobile'],
    [768, 'tablet'],
    [1024, 'tablet'],
    [1199, 'tablet'],
    [1200, 'desktop'],
    [1920, 'desktop'],
  ] as const)('maps width %i to %s', (width, expected) => {
    expect(getDeviceModeForWidth(width)).toBe(expected);
  });
});

describe('useDeviceMode', () => {
  const originalInnerWidth = window.innerWidth;
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: originalMatchMedia,
    });
    vi.restoreAllMocks();
  });

  it('falls back to window.innerWidth when window.matchMedia is undefined and updates on resize', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: undefined,
    });
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 428,
    });

    const { result, unmount } = renderHook(() => useDeviceMode());
    expect(result.current).toBe('mobile');

    act(() => {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: 1024,
      });
      window.dispatchEvent(new Event('resize'));
    });
    expect(result.current).toBe('tablet');

    act(() => {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: 1280,
      });
      window.dispatchEvent(new Event('resize'));
    });
    expect(result.current).toBe('desktop');

    unmount();
  });

  it('uses matchMedia listeners for (min-width: 1200px) and (min-width: 768px) when available', () => {
    let width = 428;
    const listeners = new Map<string, Set<() => void>>();

    const matchMediaMock = vi.fn((query: string) => {
      if (!listeners.has(query)) {
        listeners.set(query, new Set());
      }
      const queryListeners = listeners.get(query)!;
      const getMatches = () => {
        if (query === '(min-width: 1200px)') return width >= 1200;
        if (query === '(min-width: 768px)') return width >= 768;
        return false;
      };
      return {
        media: query,
        get matches() {
          return getMatches();
        },
        onchange: null,
        addEventListener: (_event: string, cb: () => void) => {
          queryListeners.add(cb);
        },
        removeEventListener: (_event: string, cb: () => void) => {
          queryListeners.delete(cb);
        },
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as MediaQueryList;
    });

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: matchMediaMock,
    });

    const { result, unmount } = renderHook(() => useDeviceMode());
    expect(result.current).toBe('mobile');
    expect(matchMediaMock).toHaveBeenCalledWith('(min-width: 1200px)');
    expect(matchMediaMock).toHaveBeenCalledWith('(min-width: 768px)');

    act(() => {
      width = 1024;
      listeners.get('(min-width: 768px)')?.forEach((cb) => cb());
    });
    expect(result.current).toBe('tablet');

    act(() => {
      width = 1440;
      listeners.get('(min-width: 1200px)')?.forEach((cb) => cb());
    });
    expect(result.current).toBe('desktop');

    unmount();
    expect(listeners.get('(min-width: 1200px)')?.size).toBe(0);
    expect(listeners.get('(min-width: 768px)')?.size).toBe(0);
  });
});
