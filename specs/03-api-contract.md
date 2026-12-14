# 03 — REST API Contract

All API endpoints are served under `/api/*` by the Go backend. Responses use `application/json`.

## Conventions

- **Error Shape:**
  ```json
  {
    "error": {
      "code": "INVALID_REQUEST",
      "message": "Human-readable error description"
    }
  }
  ```
- **Auth (Optional):** If `APP_AUTH_TOKEN` is set in the environment, API endpoints (except `GET /api/health`) require `Authorization: Bearer <token>` or the `lexisprint_token=<token>` cookie. Missing or invalid credentials return `401 Unauthorized` with code `UNAUTHORIZED`.
- **Error Codes:** `UNAUTHORIZED` (`401`), `INVALID_REQUEST` (`400`), `INVALID_JSON` (`400`), `INVALID_SHEET_URL` (`400`), `INVALID_DAILY_PACE` (`400`), `NOT_FOUND` (`404`), `USER_NOT_FOUND` (`404`), `SESSION_NOT_FOUND` (`404`), `SESSION_ALREADY_COMPLETED` (`409`), `INSUFFICIENT_WORDS` (`422`), `SYNC_NOT_CONFIGURED` (`503`), `SYNC_FAILED` (`502`), `INTERNAL_ERROR` (`500`). Unknown `/api/*` paths return `404 NOT_FOUND`.

---

## Endpoints

### 1. `GET /api/health`
Health check for Fly.io / Docker / Caddy probes.

**Response `200 OK`:**
```json
{
  "status": "ok",
  "service": "lexisprint",
  "version": "0.1.0",
  "time": "2026-12-10T23:06:26+07:00"
}
```

---

### 2. `GET /api/stats/summary`
Dashboard overview shown on the Home and Progress screens. Runs lazy streak-freeze settlement before computing streaks.

**Response `200 OK`:**
```json
{
  "local_date": "2026-12-10",
  "current_streak": 7,
  "longest_streak": 14,
  "completed_today": false,
  "completed_dates": ["2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08"],
  "frozen_dates": ["2026-12-09"],
  "streak_freezes": 1,
  "max_streak_freezes": 2,
  "recent_freeze_date": "2026-12-09",
  "due_counts": {
    "new": 18,
    "unmastered": 5,
    "retention_check": 2,
    "total_words": 124
  },
  "sprint_plan": {
    "pace": "medium",
    "new_limit": 5,
    "review_limit": 6,
    "retention_limit": 2,
    "planned_new": 5,
    "planned_unmastered": 5,
    "planned_retention": 2,
    "planned_total": 12,
    "estimated_minutes": "4–5"
  },
  "box_distribution": {
    "0": 18,
    "1": 22,
    "2": 30,
    "3": 25,
    "4": 19,
    "5": 10
  },
  "last_sync": {
    "status": "success",
    "finished_at": "2026-12-10T06:00:00+07:00",
    "rows_inserted": 5,
    "rows_updated": 1,
    "rows_skipped": 0,
    "error_message": ""
  }
}
```
- `sprint_plan` reflects `srs.SelectPoolWithConfig` using the user's configured `daily_pace` (`low` | `medium` | `high`). When the user has fewer than 4 words total, `planned_*` counts are `0` while limits and `estimated_minutes` reflect the configured preset.
- `due_counts` reports raw database counts (`new`, `unmastered`, `retention_check`, `total_words`) unchanged.
- `completed_dates` and `frozen_dates` are always arrays (`[]` when empty). `recent_freeze_date` is yesterday's `YYYY-MM-DD` if yesterday is frozen, otherwise `""`.
- `last_sync` is `null` if no sync runs have occurred yet.

---

### 3. `POST /api/session/start`
Creates a new 4-round sprint session (or resumes an existing `in_progress` session for today if `resume=true`) using the user's configured `daily_pace` preset (`low` | `medium` | `high`). An empty request body defaults to `{"resume": true}`.

**Request:**
```json
{
  "resume": true
}
```

**Response `200 OK`:**
```json
{
  "session_id": "sess_01J...",
  "local_date": "2026-12-10",
  "status": "in_progress",
  "intro_words": [
    {
      "word_id": 42,
      "term": "push back on",
      "phonetic": "/pʊʃ bæk ɒn/",
      "part_of_speech": "phrasal verb",
      "category": "workplace",
      "meaning_vi": "thương lượng giảm bớt / phản hồi lại yêu cầu",
      "example_en": "We should push back on the scope before committing.",
      "example_vi": "Chúng ta nên thương lượng lại phạm vi trước khi chốt.",
      "note_vi": "Dùng lịch sự hơn reject."
    }
  ],
  "rounds": {
    "round1_mcq": [],
    "round2_fill_blank": [],
    "round2_pair_match": [],
    "round3_scenarios": [],
    "round4_word_tiles": []
  },
  "answered_logs": [
    {
      "word_id": 42,
      "round": 1,
      "question_type": "mcq_vi",
      "is_correct": true
    }
  ]
}
```
- `answered_logs` is always an array (`[]` for newly created sessions, or chronological recorded answers when resuming an `in_progress` session).
- **Errors:** `400 INVALID_REQUEST`, `422 INSUFFICIENT_WORDS` (fewer than 4 words synced).

---

### 4. `POST /api/session/{id}/answer`
Records a single graded answer (called immediately on tap/check so progress is synced across devices).

**Request:**
```json
{
  "word_id": 42,
  "round": 1,
  "question_type": "mcq_vi",
  "is_correct": true,
  "response_ms": 1850
}
```
- `question_type` must be one of `mcq_vi`, `fill_blank`, `pair_match`, `scenario`, `word_tiles`; `round` must be `1..5`; `word_id > 0`; `response_ms >= 0`.

**Response `200 OK`:**
```json
{
  "recorded": true,
  "added_to_mistake_queue": false
}
```
- **Errors:** `400 INVALID_REQUEST`, `404 SESSION_NOT_FOUND`, `409 SESSION_ALREADY_COMPLETED`.

---

### 5. `POST /api/session/{id}/complete`
Finalizes the sprint, runs lazy streak-freeze settlement, applies Leitner SRS Box transitions, updates `daily_stats`, recalculates `current_streak` (accounting for frozen bridge days), and evaluates 7-day streak-freeze milestones.

**Request:**
```json
{
  "duration_seconds": 215
}
```

**Response `200 OK`:**
```json
{
  "session_id": "sess_01J...",
  "score": 145,
  "accuracy_percent": 92,
  "correct_count": 11,
  "mistake_count": 1,
  "duration_seconds": 215,
  "current_streak": 8,
  "longest_streak": 14,
  "streak_freezes": 1,
  "max_streak_freezes": 2,
  "freeze_earned_today": false,
  "word_updates": [
    {
      "word_id": 42,
      "term": "push back on",
      "old_box": 0,
      "new_box": 1,
      "next_review_at": "2026-12-11"
    }
  ]
}
```
- **Errors:** `400 INVALID_REQUEST`, `404 SESSION_NOT_FOUND`, `409 SESSION_ALREADY_COMPLETED`.

---

### 6. `GET /api/words`
Lightweight word bank list for browsing / searching synced words and SRS boxes.

- Query params: `box` (optional `0..5`), `category` (optional), `q` (optional search), `limit` (default `50`, capped at `200`), `offset` (default `0`).

**Response `200 OK`:**
```json
{
  "words": [
    {
      "id": 42,
      "term": "push back on",
      "phonetic": "/pʊʃ bæk ɒn/",
      "part_of_speech": "phrasal verb",
      "cefr_level": "B2",
      "category": "workplace",
      "meaning_vi": "thương lượng giảm bớt / phản hồi lại yêu cầu",
      "example_en": "We should push back on the scope before committing.",
      "example_vi": "Chúng ta nên thương lượng lại phạm vi trước khi chốt.",
      "note_vi": "Dùng lịch sự hơn reject.",
      "box": 1,
      "next_review_at": "2026-12-11",
      "last_reviewed_at": "2026-12-10 09:00:00",
      "correct_count": 1,
      "mistake_count": 0
    }
  ],
  "total": 1,
  "limit": 50,
  "offset": 0
}
```
- **Errors:** `400 INVALID_REQUEST`.

---

### 7. `POST /api/sync/trigger`
Manually triggers a 1-way sync from Google Sheets into SQLite.

**Response `200 OK`:**
```json
{
  "status": "success",
  "rows_read": 15,
  "rows_inserted": 3,
  "rows_updated": 1,
  "rows_skipped": 0
}
```
- **Errors:** `503 SYNC_NOT_CONFIGURED`, `502 SYNC_FAILED`.

---

### 8. `GET /api/auth/me`
Returns the current auth mode (`google` | `token` | `local`), authentication status, and user profile (`id`, `email`, `name`, `avatar_url`, `sheet_url`, `sheet_tab`, `daily_pace`).

---

### 9. `GET /api/settings`
Returns the user's Google Sheet settings and daily sprint pace.

**Response `200 OK`:**
```json
{
  "sheet_url": "https://docs.google.com/spreadsheets/d/.../edit",
  "sheet_tab": "Inbox",
  "normalized_csv_url": "https://docs.google.com/spreadsheets/d/.../gviz/tq?tqx=out:csv&sheet=Inbox",
  "daily_pace": "medium",
  "last_sync": null
}
```

---

### 10. `PUT /api/settings`
Updates the user's Google Sheet link, daily sprint pace, or both.

**Request:**
```json
{
  "sheet_url": "https://docs.google.com/spreadsheets/d/.../edit",
  "sheet_tab": "Inbox",
  "daily_pace": "low"
}
```
- All fields are optional, but at least one of `sheet_url` or `daily_pace` must be provided (`400 INVALID_REQUEST` otherwise).
- `daily_pace` must be one of `low`, `medium`, or `high`; any other value returns `400 INVALID_DAILY_PACE`.
- **Pace-only update:** When `daily_pace` is provided and `sheet_url` is omitted or empty (`""`), only `daily_pace` is updated; `sheet_url`, `sheet_tab`, and `sync_state` are left untouched.

**Response `200 OK`:**
```json
{
  "sheet_url": "https://docs.google.com/spreadsheets/d/.../edit",
  "sheet_tab": "Inbox",
  "normalized_csv_url": "https://docs.google.com/spreadsheets/d/.../gviz/tq?tqx=out:csv&sheet=Inbox",
  "daily_pace": "low"
}
```
- **Errors:** `400 INVALID_JSON`, `400 INVALID_REQUEST`, `400 INVALID_SHEET_URL`, `400 INVALID_DAILY_PACE`, `404 USER_NOT_FOUND`.
