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

    fireEvent.click(screen.getByRole('button', { name: /Đăng xuất/i }));
    await waitFor(() => {
      expect(onLogout).toHaveBeenCalledTimes(1);
    });
  });
});
