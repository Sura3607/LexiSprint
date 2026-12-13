# 02 — Data Model & Google Sheets Sync Contract

## 1. SQLite Configuration

- Mode: **WAL** (`PRAGMA journal_mode = WAL;`)
- Integrity: `PRAGMA foreign_keys = ON;`
- Concurrency: `PRAGMA busy_timeout = 5000;`
- Synchronous: `PRAGMA synchronous = NORMAL;` (safe & fast with WAL)

---

## 2. Database Tables

Canonical schema and additive migrations live under `internal/db/migrations/` (`001_initial.sql`, `002_sync_optimization.sql`, `003_multi_user_google_auth.sql`, `004_daily_sprint_pace.sql`).

### 2.1 `words`
Stores vocabulary items synced from Google Sheets (1-way).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | Internal ID |
| `source_key` | `TEXT NOT NULL UNIQUE` | Deduplication key (normalized lowercase `term` or Sheet row ID) |
| `term` | `TEXT NOT NULL` | English word or phrase (e.g., `"push back on"`) |
| `phonetic` | `TEXT DEFAULT ''` | IPA or pronunciation hint |
| `part_of_speech` | `TEXT DEFAULT ''` | `verb`, `noun`, `adj`, `phrasal verb`, `idiom`, `phrase` |
| `cefr_level` | `TEXT DEFAULT 'B2'` | `B1+`, `B2`, etc. |
| `category` | `TEXT DEFAULT 'general'` | `workplace`, `developer`, `daily`, `general` |
| `meaning_vi` | `TEXT NOT NULL` | Concise Vietnamese meaning (shown on cards) |
| `example_en` | `TEXT NOT NULL` | Short natural English sentence containing `term` |
| `example_vi` | `TEXT DEFAULT ''` | Vietnamese translation of `example_en` |
| `scenario_json` | `TEXT DEFAULT ''` | Optional JSON for Round 3 scenario (`{context, prompt, options[], answer_index, explanation}`) |
| `tiles_json` | `TEXT DEFAULT ''` | Optional JSON array of phrase chunks for Round 4 (`["Let's", "push back on", "that deadline."]`) |
| `note_vi` | `TEXT DEFAULT ''` | Collapsible explanation, nuance, or memory tip |
| `sheet_row_num` | `INTEGER` | Last known row number in Google Sheet |
| `sheet_updated_at` | `TEXT NOT NULL DEFAULT ''` | Optional ISO-8601 timestamp from Sheet column `N` (`updated_at`) |
| `created_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | First synced timestamp |
| `updated_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | Last updated timestamp |

### 2.2 `srs_state`
1-to-1 with `words`. Tracks Leitner SRS progress.

| Column | Type | Notes |
| --- | --- | --- |
| `word_id` | `INTEGER PRIMARY KEY` | FK → `words(id)` ON DELETE CASCADE |
| `box` | `INTEGER NOT NULL DEFAULT 0` | `0` to `5` |
| `next_review_at` | `TEXT NOT NULL` | Local date `YYYY-MM-DD` (in `APP_TIMEZONE`) |
| `last_reviewed_at` | `DATETIME` | Timestamp of last review |
| `correct_count` | `INTEGER NOT NULL DEFAULT 0` | Lifetime correct sprints |
| `mistake_count` | `INTEGER NOT NULL DEFAULT 0` | Lifetime missed count (used for priority) |
| `updated_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |

### 2.8 `users`
Multi-user account & preferences table (added in `003_multi_user_google_auth.sql`, extended in `004_daily_sprint_pace.sql`). Local/single-user mode uses the seeded row `id = 1` (`google_sub = 'local'`).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | Internal user ID (`1` for default local user) |
| `google_sub` | `TEXT NOT NULL UNIQUE` | Google OAuth `sub` or `'local'` |
| `email` | `TEXT NOT NULL DEFAULT ''` | User email |
| `name` | `TEXT NOT NULL DEFAULT ''` | Display name |
| `avatar_url` | `TEXT NOT NULL DEFAULT ''` | Profile image URL |
| `sheet_url` | `TEXT NOT NULL DEFAULT ''` | User-configured Google Sheet URL |
| `sheet_tab` | `TEXT NOT NULL DEFAULT 'Inbox'` | Target Sheet tab name |
| `daily_pace` | `TEXT NOT NULL DEFAULT 'medium'` | Daily sprint pace preset: `'low'`, `'medium'`, or `'high'` (added in `004_daily_sprint_pace.sql`) |
| `created_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |
| `updated_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |

### 2.3 `sessions`
Tracks each daily sprint session.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `TEXT PRIMARY KEY` | UUID or random token |
| `local_date` | `TEXT NOT NULL` | `YYYY-MM-DD` in `APP_TIMEZONE` |
| `status` | `TEXT NOT NULL` | `in_progress`, `completed`, `abandoned` |
| `payload_json` | `TEXT NOT NULL` | Serialized 4-round session plan (so reload/device switch resumes seamlessly!) |
| `total_questions` | `INTEGER NOT NULL DEFAULT 0` | |
| `correct_count` | `INTEGER NOT NULL DEFAULT 0` | |
| `mistake_count` | `INTEGER NOT NULL DEFAULT 0` | |
| `score` | `INTEGER NOT NULL DEFAULT 0` | |
| `duration_seconds` | `INTEGER NOT NULL DEFAULT 0` | |
| `started_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |
| `completed_at` | `DATETIME` | |

### 2.4 `review_logs`
Append-only log of every graded question answer.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | |
| `session_id` | `TEXT NOT NULL` | FK → `sessions(id)` ON DELETE CASCADE |
| `word_id` | `INTEGER NOT NULL` | FK → `words(id)` ON DELETE CASCADE |
| `round` | `INTEGER NOT NULL` | `1`, `2`, `3`, `4`, or `5` (Mistake Review) |
| `question_type` | `TEXT NOT NULL` | `mcq_vi`, `fill_blank`, `pair_match`, `scenario`, `word_tiles` |
| `is_correct` | `INTEGER NOT NULL` | `1` or `0` |
| `response_ms` | `INTEGER NOT NULL DEFAULT 0` | Client-measured tap latency |
| `created_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |

### 2.5 `daily_stats`
Aggregated per local calendar day for fast streak & dashboard queries.

| Column | Type | Notes |
| --- | --- | --- |
| `local_date` | `TEXT PRIMARY KEY` | `YYYY-MM-DD` in `APP_TIMEZONE` |
| `sprints_completed` | `INTEGER NOT NULL DEFAULT 0` | |
| `words_reviewed` | `INTEGER NOT NULL DEFAULT 0` | |
| `total_score` | `INTEGER NOT NULL DEFAULT 0` | |
| `total_duration_seconds` | `INTEGER NOT NULL DEFAULT 0` | |
| `updated_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |

### 2.8 `users`
Multi-user account & preferences table (added in `003_multi_user_google_auth.sql`, extended in `004_daily_sprint_pace.sql`). Local/single-user mode uses the seeded row `id = 1` (`google_sub = 'local'`).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | Internal user ID (`1` for default local user) |
| `google_sub` | `TEXT NOT NULL UNIQUE` | Google OAuth `sub` or `'local'` |
| `email` | `TEXT NOT NULL DEFAULT ''` | User email |
| `name` | `TEXT NOT NULL DEFAULT ''` | Display name |
| `avatar_url` | `TEXT NOT NULL DEFAULT ''` | Profile image URL |
| `sheet_url` | `TEXT NOT NULL DEFAULT ''` | User-configured Google Sheet URL |
| `sheet_tab` | `TEXT NOT NULL DEFAULT 'Inbox'` | Target Sheet tab name |
| `daily_pace` | `TEXT NOT NULL DEFAULT 'medium'` | Daily sprint pace preset: `'low'`, `'medium'`, or `'high'` (added in `004_daily_sprint_pace.sql`) |
| `created_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |
| `updated_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |

### 2.6 `sync_runs`
Audit log of Google Sheets 1-way sync executions.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | |
| `status` | `TEXT NOT NULL` | `success`, `failed` |
| `rows_read` | `INTEGER NOT NULL DEFAULT 0` | |
| `rows_inserted` | `INTEGER NOT NULL DEFAULT 0` | |
| `rows_updated` | `INTEGER NOT NULL DEFAULT 0` | |
| `rows_skipped` | `INTEGER NOT NULL DEFAULT 0` | |
| `error_message` | `TEXT DEFAULT ''` | |
| `started_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |
| `finished_at` | `DATETIME` | |

### 2.7 `sync_state`
Singleton checkpoint table (`id = 1`, added in `002_sync_optimization.sql`) used to avoid redundant CSV parsing and full-sheet scans.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `INTEGER PRIMARY KEY CHECK (id = 1)` | Singleton row |
| `last_csv_hash` | `TEXT NOT NULL DEFAULT ''` | SHA-256 hex digest of the last successfully synced CSV payload |
| `last_query_key` | `TEXT NOT NULL DEFAULT ''` | Query identifier (`full` or `tq:<query>`) matching `last_csv_hash` |
| `last_sheet_updated_at` | `TEXT NOT NULL DEFAULT ''` | High-watermark ISO-8601 `updated_at` seen in Sheet column `N` |
| `last_synced_row_count` | `INTEGER NOT NULL DEFAULT 0` | Data row count from last full/offset sync for `gviz/tq` offset fallback |
| `last_full_sync_at` | `DATETIME NOT NULL DEFAULT ''` | RFC3339 UTC timestamp of the last full sync (triggers weekly full sync) |
| `updated_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |

### 2.8 `users`
Multi-user account & preferences table (added in `003_multi_user_google_auth.sql`, extended in `004_daily_sprint_pace.sql`). Local/single-user mode uses the seeded row `id = 1` (`google_sub = 'local'`).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | Internal user ID (`1` for default local user) |
| `google_sub` | `TEXT NOT NULL UNIQUE` | Google OAuth `sub` or `'local'` |
| `email` | `TEXT NOT NULL DEFAULT ''` | User email |
| `name` | `TEXT NOT NULL DEFAULT ''` | Display name |
| `avatar_url` | `TEXT NOT NULL DEFAULT ''` | Profile image URL |
| `sheet_url` | `TEXT NOT NULL DEFAULT ''` | User-configured Google Sheet URL |
| `sheet_tab` | `TEXT NOT NULL DEFAULT 'Inbox'` | Target Sheet tab name |
| `daily_pace` | `TEXT NOT NULL DEFAULT 'medium'` | Daily sprint pace preset: `'low'`, `'medium'`, or `'high'` (added in `004_daily_sprint_pace.sql`) |
| `created_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |
| `updated_at` | `DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP` | |

---

## 3. Google Sheets 1-Way Sync Contract

Gemini's scheduled automation appends rows to a sheet tab named `Inbox` (columns `A:N`).

| Col | Header | Required | Example |
| --- | --- | --- | --- |
| `A` | `term` | Yes | `push back on` |
| `B` | `phonetic` | No | `/pʊʃ bæk ɒn/` |
| `C` | `part_of_speech` | No | `phrasal verb` |
| `D` | `cefr_level` | No | `B2` |
| `E` | `category` | No | `workplace` |
| `F` | `meaning_vi` | Yes | `phản hồi lại / thương lượng giảm bớt yêu cầu` |
| `G` | `example_en` | Yes | `We should push back on the scope before committing.` |
| `H` | `example_vi` | No | `Chúng ta nên thương lượng lại phạm vi trước khi chốt.` |
| `I` | `scenario_context` | No | `Sprint Planning` |
| `J` | `scenario_prompt` | No | `PM adds 3 extra features mid-sprint. How do you suggest negotiating?` |
| `K` | `scenario_options` | No | Pipe-separated `opt1\|opt2\|opt3\|opt4` (first option is correct; backend shuffles at runtime) |
| `L` | `word_tiles` | No | Pipe-separated chunks `We should\|push back on\|the scope\|before committing.` |
| `M` | `note_vi` | No | `Dùng lịch sự hơn "reject"; hay đi với scope, deadline, timeline.` |
| `N` | `updated_at` | No | `2026-12-11T08:40:00Z` (ISO-8601 UTC plain text for incremental `gviz/tq` filtering) |

### Sync Rules
1. **1-Way Only:** Go backend only reads from the Sheet and never modifies it.
2. **Idempotency & Single-Transaction Batching:** `source_key = strings.ToLower(strings.TrimSpace(term))`.
   - All upserts in a sync pass execute inside **one SQLite transaction**.
   - New `source_key` → `INSERT INTO words` + `INSERT INTO srs_state (box=0, next_review_at=today)`.
   - Existing `source_key` → update metadata columns if changed, **never** reset `srs_state`.
3. **SHA-256 Change Detection:** Before parsing CSV or touching SQLite, the worker hashes the raw CSV payload (SHA-256). If both hash and query key match `sync_state`, parsing and DB writes are skipped.
4. **Incremental `gviz/tq` Query + Periodic Full Sync:**
   - When `GOOGLE_SHEETS_CSV_URL` targets `/gviz/tq` and a full sync completed within the last 7 days:
     - If `last_sheet_updated_at` is set, query `select * where N >= '<last_sheet_updated_at>'`.
     - Otherwise, if `last_synced_row_count > 0`, query `select * offset <last_synced_row_count>`.
   - Every 7 days (or on first sync), run a full sync without `tq` filtering to catch any manual edits to older rows.
5. **Graceful Fallbacks:**
   - If `word_tiles` is empty, the session engine auto-chunks `example_en` into 4–7 tiles.
   - If `scenario_prompt` is empty, Round 3 prefers words that have scenario data (and falls back to context-based MCQ if needed).
6. **Validation:** Rows missing `term`, `meaning_vi`, or `example_en` are counted as `rows_skipped` and logged without aborting the sync batch.
