export type DailyPace = 'low' | 'medium' | 'high';

export interface SprintPlan {
  pace: DailyPace;
  new_limit: number;
  review_limit: number;
  retention_limit: number;
  planned_new: number;
  planned_unmastered: number;
  planned_retention: number;
  planned_total: number;
  estimated_minutes: string;
}

export interface DueCounts {
  new: number;
  unmastered: number;
  retention_check: number;
  total_words: number;
}

export type BoxDistribution = Record<'0' | '1' | '2' | '3' | '4' | '5', number>;

export interface LastSyncInfo {
  status: string;
  finished_at: string;
  rows_inserted: number;
  rows_updated: number;
  rows_skipped: number;
  error_message: string;
}

export interface StatsSummary {
  local_date: string;
  current_streak: number;
  longest_streak: number;
  completed_today: boolean;
  completed_dates?: string[];
  frozen_dates?: string[];
  streak_freezes?: number;
  max_streak_freezes?: number;
  recent_freeze_date?: string;
  due_counts: DueCounts;
  sprint_plan?: SprintPlan;
  box_distribution: BoxDistribution;
  last_sync: LastSyncInfo | null;
}

export interface IntroWord {
  word_id: number;
  term: string;
  phonetic: string;
  part_of_speech: string;
  category: string;
  meaning_vi: string;
  example_en: string;
  example_vi: string;
  note_vi: string;
}

export interface MCQQuestion {
  word_id: number;
  term: string;
  phonetic: string;
  part_of_speech: string;
  note_vi: string;
  source: string;
  options: string[];
  answer_index: number;
}

export interface FillBlankQuestion {
  word_id: number;
  sentence_blanked: string;
  meaning_vi: string;
  options: string[];
  answer_index: number;
}

export interface PairMatchItem {
  word_id: number;
  term: string;
  meaning_vi: string;
}

export interface PairMatchBoard {
  board_index: number;
  pairs: PairMatchItem[];
}

export interface ScenarioQuestion {
  word_id: number;
  context: string;
  prompt: string;
  options: string[];
  answer_index: number;
  explanation: string;
}

export interface WordTilesQuestion {
  word_id: number;
  meaning_vi: string;
  example_en: string;
  tiles: string[];
  expected_tiles: string[];
}

export interface RoundsPayload {
  round1_mcq: MCQQuestion[];
  round2_fill_blank: FillBlankQuestion[];
  round2_pair_match: PairMatchBoard[];
  round3_scenarios: ScenarioQuestion[];
  round4_word_tiles: WordTilesQuestion[];
}

export type QuestionType =
  | 'mcq_vi'
  | 'fill_blank'
  | 'pair_match'
  | 'scenario'
  | 'word_tiles';

export interface AnsweredLog {
  word_id: number;
  round: number;
  question_type: QuestionType;
  is_correct: boolean;
}

export interface SessionStartResponse {
  session_id: string;
  local_date: string;
  status: string;
  intro_words: IntroWord[];
  rounds: RoundsPayload;
  answered_logs: AnsweredLog[];
}

export interface AnswerRequest {
  word_id: number;
  round: number;
  question_type: QuestionType;
  is_correct: boolean;
  response_ms: number;
}

export interface AnswerResponse {
  recorded: boolean;
  added_to_mistake_queue: boolean;
}

export interface WordUpdate {
  word_id: number;
  term: string;
  old_box: number;
  new_box: number;
  next_review_at: string;
}

export interface SessionCompleteResponse {
  session_id: string;
  score: number;
  accuracy_percent: number;
  correct_count: number;
  mistake_count: number;
  duration_seconds: number;
  current_streak: number;
  longest_streak: number;
  streak_freezes?: number;
  max_streak_freezes?: number;
  freeze_earned_today?: boolean;
  word_updates: WordUpdate[];
}

export interface WordItem {
  id: number;
  term: string;
  phonetic: string;
  part_of_speech: string;
  cefr_level: string;
  category: string;
  meaning_vi: string;
  example_en: string;
  example_vi: string;
  note_vi: string;
  box: number;
  next_review_at: string;
  last_reviewed_at: string;
  correct_count: number;
  mistake_count: number;
}

export interface WordListResponse {
  words: WordItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface ListWordsParams {
  box?: number;
  category?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export interface SyncTriggerResponse {
  status: string;
  rows_read: number;
  rows_inserted: number;
  rows_updated: number;
  rows_skipped: number;
}

export type AuthMode = 'google' | 'token' | 'local';

export interface UserProfile {
  id: number;
  email: string;
  name: string;
  avatar_url: string;
  sheet_url: string;
  sheet_tab: string;
  daily_pace?: DailyPace;
}

export interface AuthMeResponse {
  auth_mode: AuthMode;
  authenticated: boolean;
  user: UserProfile | null;
}

export interface UserSettings {
  sheet_url: string;
  sheet_tab: string;
  normalized_csv_url: string;
  daily_pace?: DailyPace;
  last_sync?: LastSyncInfo | null;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const AUTH_TOKEN_STORAGE_KEY = 'lexisprint_auth_token';

export function getStoredAuthToken(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return '';
    }
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function setStoredAuthToken(token: string): void {
  const trimmed = token.trim();
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    if (trimmed === '') {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, trimmed);
  } catch {
    // Ignore storage errors (e.g. Safari private browsing or restricted sandbox).
  }
}

export function clearStoredAuthToken(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

async function requestJSON<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Authorization')) {
    const token = getStoredAuthToken();
    if (token !== '') {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const errObj =
      parsed && typeof parsed === 'object' && 'error' in parsed
        ? (parsed as { error?: { code?: string; message?: string } }).error
        : undefined;
    throw new ApiError(
      res.status,
      errObj?.code ?? 'HTTP_ERROR',
      errObj?.message ?? (res.statusText || `Request failed with status ${res.status}`)
    );
  }

  return parsed as T;
}

export function getStatsSummary(): Promise<StatsSummary> {
  return requestJSON<StatsSummary>('/api/stats/summary');
}

export function startSession(resume = true): Promise<SessionStartResponse> {
  return requestJSON<SessionStartResponse>('/api/session/start', {
    method: 'POST',
    body: JSON.stringify({ resume }),
  });
}

export function submitAnswer(
  sessionId: string,
  req: AnswerRequest
): Promise<AnswerResponse> {
  return requestJSON<AnswerResponse>(
    `/api/session/${encodeURIComponent(sessionId)}/answer`,
    {
      method: 'POST',
      body: JSON.stringify(req),
    }
  );
}

export function completeSession(
  sessionId: string,
  durationSeconds: number
): Promise<SessionCompleteResponse> {
  return requestJSON<SessionCompleteResponse>(
    `/api/session/${encodeURIComponent(sessionId)}/complete`,
    {
      method: 'POST',
      body: JSON.stringify({ duration_seconds: durationSeconds }),
    }
  );
}

export function listWords(params: ListWordsParams = {}): Promise<WordListResponse> {
  const search = new URLSearchParams();
  if (params.box !== undefined) {
    search.set('box', String(params.box));
  }
  if (params.category) {
    search.set('category', params.category);
  }
  if (params.q) {
    search.set('q', params.q);
  }
  if (params.limit !== undefined) {
    search.set('limit', String(params.limit));
  }
  if (params.offset !== undefined) {
    search.set('offset', String(params.offset));
  }

  const query = search.toString();
  return requestJSON<WordListResponse>(query ? `/api/words?${query}` : '/api/words');
}

export function triggerSync(): Promise<SyncTriggerResponse> {
  return requestJSON<SyncTriggerResponse>('/api/sync/trigger', {
    method: 'POST',
  });
}

export function getAuthMe(): Promise<AuthMeResponse> {
  return requestJSON<AuthMeResponse>('/api/auth/me');
}

export function logout(): Promise<{ logged_out: boolean }> {
  return requestJSON<{ logged_out: boolean }>('/api/auth/logout', {
    method: 'POST',
  });
}

export function getSettings(): Promise<UserSettings> {
  return requestJSON<UserSettings>('/api/settings');
}

export function updateSettings(
  sheetUrl: string,
  sheetTab = 'Inbox',
  dailyPace?: DailyPace
): Promise<UserSettings> {
  const payload: {
    sheet_url: string;
    sheet_tab: string;
    daily_pace?: DailyPace;
  } = {
    sheet_url: sheetUrl,
    sheet_tab: sheetTab,
  };
  if (dailyPace !== undefined) {
    payload.daily_pace = dailyPace;
  }
  return requestJSON<UserSettings>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function updateDailyPace(pace: DailyPace): Promise<UserSettings> {
  return requestJSON<UserSettings>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify({ daily_pace: pace }),
  });
}
