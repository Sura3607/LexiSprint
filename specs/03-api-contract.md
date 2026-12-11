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
- **Auth (Optional):** If `APP_AUTH_TOKEN` is set in the environment, API endpoints (except `GET /api/health`) require `Authorization: Bearer <token>` or an `HttpOnly` session cookie.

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
Dashboard overview shown on the Home screen.

**Response `200 OK`:**
```json
{
  "local_date": "2026-12-10",
  "current_streak": 7,
  "longest_streak": 14,
  "completed_today": false,
  "due_counts": {
    "new": 3,
    "unmastered": 5,
    "retention_check": 2,
    "total_words": 124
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
    "rows_inserted": 5
  }
}
```

---

### 3. `POST /api/session/start`
Creates a new 4-round sprint session (or resumes an existing `in_progress` session for today if `resume=true`).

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
  }
}
```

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

**Response `200 OK`:**
```json
{
  "recorded": true,
  "added_to_mistake_queue": false
}
```

---

### 5. `POST /api/session/{id}/complete`
Finalizes the sprint, applies Leitner SRS Box transitions, updates `daily_stats`, and recalculates `current_streak`.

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

---

### 6. `GET /api/words`
Optional lightweight word bank list for browsing / searching synced words and SRS boxes.

- Query params: `box` (optional), `category` (optional), `q` (optional search), `limit` (default 50), `offset` (default 0).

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
