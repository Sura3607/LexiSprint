import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import {
  clearStoredAuthToken,
  getStoredAuthToken,
  setStoredAuthToken,
  type StatsSummary,
} from './lib/api';

const sampleStats: StatsSummary = {
  local_date: '2026-12-11',
  current_streak: 4,
  longest_streak: 10,
  completed_today: false,
  due_counts: {
    new: 3,
    unmastered: 5,
    retention_check: 2,
    total_words: 40,
  },
  box_distribution: {
    '0': 10,
    '1': 10,
    '2': 8,
    '3': 6,
    '4': 4,
    '5': 2,
  },
  last_sync: null,
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('App auth unlock flow & sync error stats refresh', () => {
  const originalInnerWidth = window.innerWidth;
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    cleanup();
    clearStoredAuthToken();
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
    vi.unstubAllGlobals();
  });

  it('renders passcode unlock card and clears invalid stored token on 401', async () => {
    setStoredAuthToken('stale-bad-token');

    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBe('Bearer stale-bad-token');
      return jsonResponse(401, {
        error: { code: 'UNAUTHORIZED', message: 'missing or invalid authentication token' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    const unlockBtn = await screen.findByRole('button', { name: /Mở khóa/i });
    expect(unlockBtn.className).toContain('min-h-[52px]');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('LexiSprint');
    expect(screen.getByLabelText(/Mã truy cập/i)).toHaveAttribute('type', 'password');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(getStoredAuthToken()).toBe('');
  });

  it('saves entered passcode, sends Authorization: Bearer header, and loads Home', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const headers = new Headers(init?.headers);
      const auth = headers.get('Authorization');

      if (url === '/api/stats/summary') {
        if (auth === 'Bearer my-secret-passcode') {
          return jsonResponse(200, sampleStats);
        }
        return jsonResponse(401, {
          error: { code: 'UNAUTHORIZED', message: 'missing or invalid authentication token' },
        });
      }
      return jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'not found' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    const input = await screen.findByLabelText(/Mã truy cập/i);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: '  my-secret-passcode  ' } });
    fireEvent.click(screen.getByRole('button', { name: /Mở khóa/i }));

    expect(await screen.findByText('10 từ')).toBeInTheDocument();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
    expect(getStoredAuthToken()).toBe('my-secret-passcode');

    const authorizedCalls = fetchMock.mock.calls.filter(([, init]) => {
      const h = new Headers(init?.headers);
      return h.get('Authorization') === 'Bearer my-secret-passcode';
    });
    expect(authorizedCalls.length).toBeGreaterThanOrEqual(1);
  });

  it('handles 401 returned during handleStartSprint or handleTriggerSync outside sprint', async () => {
    setStoredAuthToken('good-token');
    let rejectWith401 = false;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/stats/summary') {
        return jsonResponse(200, sampleStats);
      }
      if (url === '/api/session/start' && rejectWith401) {
        return jsonResponse(401, {
          error: { code: 'UNAUTHORIZED', message: 'missing or invalid authentication token' },
        });
      }
      return jsonResponse(404, {});
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    const startBtn = await screen.findByRole('button', { name: /Bắt đầu ngay/i });

    rejectWith401 = true;
    fireEvent.click(startBtn);

    expect(await screen.findByRole('button', { name: /Mở khóa/i })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(getStoredAuthToken()).toBe('');
  });

  it('refreshes stats last_sync after a failed non-401 manual sync while keeping error banner', async () => {
    let statsCall = 0;
    const failedSyncStats: StatsSummary = {
      ...sampleStats,
      last_sync: {
        status: 'failed',
        finished_at: '2026-12-11T05:10:00+07:00',
        rows_inserted: 0,
        rows_updated: 0,
        rows_skipped: 0,
        error_message: 'Google Sheets upstream 500',
      },
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/stats/summary') {
        statsCall++;
        return jsonResponse(200, statsCall === 1 ? sampleStats : failedSyncStats);
      }
      if (url === '/api/sync/trigger') {
        return jsonResponse(502, {
          error: { code: 'SYNC_FAILED', message: 'Google Sheets upstream 500' },
        });
      }
      return jsonResponse(404, {});
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await screen.findByText('10 từ');

    fireEvent.click(screen.getByRole('button', { name: /Tiến độ/i }));
    expect(screen.getByText(/Chưa có lần đồng bộ nào/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Sync Google Sheet/i }));

    await waitFor(() => {
      expect(screen.getByText(/failed/i)).toBeInTheDocument();
    });
    const alerts = screen.getAllByRole('alert');
    expect(alerts.some((el) => el.textContent?.includes('Google Sheets upstream 500'))).toBe(true);
  });

  it('handles throwing localStorage gracefully without crashing', () => {
    const storageSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const removeSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    expect(getStoredAuthToken()).toBe('');
    expect(() => setStoredAuthToken('secret')).not.toThrow();
    expect(() => clearStoredAuthToken()).not.toThrow();
    expect(storageSpy).toHaveBeenCalled();
    expect(setSpy).toHaveBeenCalled();
    expect(removeSpy).toHaveBeenCalled();
  });

  it.each([
    { width: 428, mode: 'mobile', mainMaxWidth: null, shellHas: 'pb-[calc(6rem+env(safe-area-inset-bottom))]' },
    { width: 1024, mode: 'tablet', mainMaxWidth: 'max-w-[920px]', shellHas: 'pl-[96px]' },
    { width: 1280, mode: 'desktop', mainMaxWidth: 'max-w-[1040px]', shellHas: 'pt-24' },
  ])(
    'applies $mode shell padding and main max-width at width $width',
    async ({ width, mainMaxWidth, shellHas }) => {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: undefined,
      });
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: width,
      });

      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/stats/summary') {
          return jsonResponse(200, sampleStats);
        }
        return jsonResponse(404, {});
      });
      vi.stubGlobal('fetch', fetchMock);

      const { container } = render(<App />);
      await screen.findByText('10 từ');

      const shell = container.querySelector('.sky-shell');
      expect(shell?.className).toContain(shellHas);

      const main = screen.getByRole('main');
      if (mainMaxWidth) {
        expect(main.className).toContain(mainMaxWidth);
      } else {
        expect(main.className).not.toContain('max-w-[880px]');
        expect(main.className).not.toContain('max-w-[920px]');
        expect(main.className).not.toContain('max-w-[1040px]');
      }
    }
  );

  it('opens Settings from Home pace pill, changes pace, and refreshes Home sprint_plan', async () => {
    let currentPace: 'medium' | 'high' = 'medium';

    const makeStats = (): StatsSummary => ({
      ...sampleStats,
      due_counts: {
        new: 50,
        unmastered: 0,
        retention_check: 0,
        total_words: 50,
      },
      sprint_plan:
        currentPace === 'high'
          ? {
              pace: 'high',
              new_limit: 8,
              review_limit: 8,
              retention_limit: 2,
              planned_new: 8,
              planned_unmastered: 0,
              planned_retention: 0,
              planned_total: 8,
              estimated_minutes: '6–8',
            }
          : {
              pace: 'medium',
              new_limit: 5,
              review_limit: 6,
              retention_limit: 2,
              planned_new: 5,
              planned_unmastered: 0,
              planned_retention: 0,
              planned_total: 5,
              estimated_minutes: '4–5',
            },
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/auth/me') {
        return jsonResponse(200, {
          auth_mode: 'local',
          authenticated: true,
          user: {
            id: 1,
            email: 'local@lexisprint',
            name: 'Local',
            avatar_url: '',
            sheet_url: '',
            sheet_tab: 'Inbox',
            daily_pace: currentPace,
          },
        });
      }
      if (url === '/api/stats/summary') {
        return jsonResponse(200, makeStats());
      }
      if (url === '/api/settings' && (!init?.method || init.method === 'GET')) {
        return jsonResponse(200, {
          sheet_url: '',
          sheet_tab: 'Inbox',
          normalized_csv_url: '',
          daily_pace: currentPace,
          last_sync: null,
        });
      }
      if (url === '/api/settings' && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as { daily_pace?: 'high' };
        if (body.daily_pace) {
          currentPace = body.daily_pace;
        }
        return jsonResponse(200, {
          sheet_url: '',
          sheet_tab: 'Inbox',
          normalized_csv_url: '',
          daily_pace: currentPace,
        });
      }
      return jsonResponse(404, {});
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    expect(await screen.findByText('5 từ')).toBeInTheDocument();
    const pacePill = screen.getByRole('button', { name: /Mức:\s*Vừa/i });
    fireEvent.click(pacePill);

    const highBtn = await screen.findByRole('button', { name: /Tăng tốc/i });
    fireEvent.click(highBtn);

    await waitFor(() => {
      expect(highBtn).toHaveAttribute('aria-pressed', 'true');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Hôm nay' }));
    expect(await screen.findByText('8 từ')).toBeInTheDocument();
    expect(screen.getByText('~6–8 phút')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Mức:\s*Tăng tốc/i })).toBeInTheDocument();
  });
});
