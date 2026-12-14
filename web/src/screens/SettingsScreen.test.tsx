import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsScreen } from './SettingsScreen';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SettingsScreen', () => {
  it('loads settings, saves Google Sheet link, triggers sync, and renders 4-step guide', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      (input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/settings' && (!init?.method || init.method === 'GET')) {
          return Promise.resolve(
            jsonResponse({
              sheet_url: '',
              sheet_tab: 'Inbox',
              normalized_csv_url: '',
              last_sync: null,
            })
          );
        }
        if (url === '/api/settings' && init?.method === 'PUT') {
          const parsed = JSON.parse(String(init.body)) as {
            sheet_url: string;
            sheet_tab: string;
          };
          return Promise.resolve(
            jsonResponse({
              sheet_url: parsed.sheet_url,
              sheet_tab: parsed.sheet_tab,
              normalized_csv_url:
                'https://docs.google.com/spreadsheets/d/abc123/gviz/tq?sheet=Inbox&tqx=out%3Acsv',
            })
          );
        }
        return Promise.resolve(jsonResponse({}));
      }
    );

    const onTriggerSync = vi.fn().mockResolvedValue(undefined);
    const onLogout = vi.fn().mockResolvedValue(undefined);

    render(
      <SettingsScreen
        authMode="google"
        user={{
          id: 2,
          email: 'alice@gmail.com',
          name: 'Alice Nguyen',
          avatar_url: '',
          sheet_url: '',
          sheet_tab: 'Inbox',
        }}
        syncing={false}
        onTriggerSync={onTriggerSync}
        onLogout={onLogout}
      />
    );

    expect(screen.getByText('Alice Nguyen')).toBeInTheDocument();
    expect(screen.getByText('alice@gmail.com')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tải Template/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Sao chép Prompt Gemini/i })
    ).toBeInTheDocument();

    const urlInput = screen.getByLabelText(/Link Google Sheet/i);
    fireEvent.change(urlInput, {
      target: {
        value: 'https://docs.google.com/spreadsheets/d/abc123/edit?usp=sharing',
      },
    });

    fireEvent.click(screen.getByRole('button', { name: /Lưu & Đồng bộ ngay/i }));

    await waitFor(() => {
      expect(onTriggerSync).toHaveBeenCalledTimes(1);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/settings',
      expect.objectContaining({ method: 'PUT' })
    );
    expect(
      await screen.findByText(/Đã lưu link Google Sheet và đồng bộ xong/i)
    ).toBeInTheDocument();

    expect(screen.queryByText(/ô bên cạnh/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Dán link vào mục Liên kết Google Sheet & Đồng bộ/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Đăng xuất/i }));
    await waitFor(() => {
      expect(onLogout).toHaveBeenCalledTimes(1);
    });
  });

  it('renders Kế hoạch học card with 3 tap-only pace capsules, persists immediately on tap, and calls onPaceChanged', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      (input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/settings' && (!init?.method || init.method === 'GET')) {
          return Promise.resolve(
            jsonResponse({
              sheet_url: 'https://docs.google.com/spreadsheets/d/abc/edit',
              sheet_tab: 'Inbox',
              normalized_csv_url: '',
              daily_pace: 'medium',
              last_sync: null,
            })
          );
        }
        if (url === '/api/settings' && init?.method === 'PUT') {
          const parsed = JSON.parse(String(init.body)) as { daily_pace?: string };
          return Promise.resolve(
            jsonResponse({
              sheet_url: 'https://docs.google.com/spreadsheets/d/abc/edit',
              sheet_tab: 'Inbox',
              normalized_csv_url: '',
              daily_pace: parsed.daily_pace ?? 'medium',
            })
          );
        }
        return Promise.resolve(jsonResponse({}));
      }
    );

    const onPaceChanged = vi.fn().mockResolvedValue(undefined);

    render(
      <SettingsScreen
        authMode="local"
        user={{
          id: 1,
          email: 'local@lexisprint',
          name: 'Local',
          avatar_url: '',
          sheet_url: 'https://docs.google.com/spreadsheets/d/abc/edit',
          sheet_tab: 'Inbox',
          daily_pace: 'medium',
        }}
        syncing={false}
        onTriggerSync={vi.fn().mockResolvedValue(undefined)}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        onPaceChanged={onPaceChanged}
      />
    );

    expect(screen.getByRole('heading', { name: 'Kế hoạch học' })).toBeInTheDocument();

    const lowBtn = screen.getByRole('button', { name: /Nhẹ/i });
    const mediumBtn = screen.getByRole('button', { name: /Vừa/i });
    const highBtn = screen.getByRole('button', { name: /Tăng tốc/i });

    expect(lowBtn).toHaveTextContent('3 mới · 5 ôn · 1 chống quên · ~2–3 phút');
    expect(mediumBtn).toHaveTextContent('5 mới · 6 ôn · 2 chống quên · ~4–5 phút');
    expect(highBtn).toHaveTextContent('8 mới · 8 ôn · 2 chống quên · ~6–8 phút');

    for (const btn of [lowBtn, mediumBtn, highBtn]) {
      expect(btn.className).toMatch(/min-h-\[(4[4-9]|[5-9]\d)px\]/);
    }

    await waitFor(() => {
      expect(mediumBtn).toHaveAttribute('aria-pressed', 'true');
    });
    expect(lowBtn).toHaveAttribute('aria-pressed', 'false');
    expect(highBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(lowBtn);

    await waitFor(() => {
      expect(onPaceChanged).toHaveBeenCalledWith('low');
    });

    const putCall = fetchMock.mock.calls.find(
      ([url, init]) => url === '/api/settings' && init?.method === 'PUT'
    );
    expect(putCall).toBeDefined();
    expect(JSON.parse(String(putCall?.[1]?.body))).toEqual({ daily_pace: 'low' });

    expect(lowBtn).toHaveAttribute('aria-pressed', 'true');
    expect(mediumBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('reverts pace selection and shows error alert when updating daily_pace fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/settings' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(
          jsonResponse({
            sheet_url: '',
            sheet_tab: 'Inbox',
            normalized_csv_url: '',
            daily_pace: 'medium',
            last_sync: null,
          })
        );
      }
      if (url === '/api/settings' && init?.method === 'PUT') {
        return Promise.resolve(
          jsonResponse(
            { error: { code: 'INVALID_DAILY_PACE', message: 'invalid pace' } },
            400
          )
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    const onPaceChanged = vi.fn();

    render(
      <SettingsScreen
        authMode="local"
        user={null}
        syncing={false}
        onTriggerSync={vi.fn().mockResolvedValue(undefined)}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        onPaceChanged={onPaceChanged}
      />
    );

    const mediumBtn = screen.getByRole('button', { name: /Vừa/i });
    const highBtn = screen.getByRole('button', { name: /Tăng tốc/i });

    await waitFor(() => {
      expect(mediumBtn).toHaveAttribute('aria-pressed', 'true');
    });

    fireEvent.click(highBtn);

    expect(await screen.findByRole('alert')).toHaveTextContent('invalid pace');
    expect(mediumBtn).toHaveAttribute('aria-pressed', 'true');
    expect(highBtn).toHaveAttribute('aria-pressed', 'false');
    expect(onPaceChanged).not.toHaveBeenCalled();
  });
});
