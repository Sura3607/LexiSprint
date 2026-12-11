# LexiSprint MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the complete LexiSprint v1 personal English B1+→B2 micro-learning PWA — Go single-binary backend with SQLite WAL, 1-way Google Sheets sync, Leitner SRS 4-round sprint engine, REST API, and Style 01 (iOS 26 Pure Capsule Glass) 3-device responsive PWA.

**Architecture:** A single CGO-free Go 1.24 binary (`cmd/lexisprint`) embeds the built Vite/React/TypeScript PWA from `web/dist` (`web/embed.go`), stores all state in local SQLite WAL (`modernc.org/sqlite`) via `internal/db`, pulls vocabulary 1-way from Google Sheets CSV via `internal/sync`, runs pure deterministic Leitner SRS & 4-round session generation in `internal/srs`, and exposes `/api/*` + SPA static fallback via `internal/httpapi`.

**Tech Stack:** Go 1.24 (`net/http`, `log/slog`, `embed`), `modernc.org/sqlite`, Vite + React 19 + TypeScript + Tailwind CSS v4, Vitest, Playwright (`web`, `iphone`, `ipad`).

**Spec:** `specs/00-product-spec.md`, `specs/01-learning-engine.md`, `specs/02-data-model.md`, `specs/03-api-contract.md`, `specs/04-ui-design-brief.md`, `docs/develop.md`, `docs/architecture.md`.

## Global Constraints

- Single self-contained CGO-free Go binary (`CGO_ENABLED=0 go build ./cmd/lexisprint`) embedding `web/dist/*` via `web/embed.go`.
- SQLite in WAL mode with `PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;` and `SetMaxOpenConns(1)`.
- All date boundaries (`local_date`, `next_review_at`, Daily Streak) MUST use `APP_TIMEZONE` (default `Asia/Ho_Chi_Minh`), never raw server UTC.
- Google Sheets sync is strictly 1-way (Sheet → SQLite), idempotent on `source_key = strings.ToLower(strings.TrimSpace(term))`, and NEVER resets `srs_state`.
- 100% tap-only learning flow (no `<input type="text">` during sprints); minimum tap target `48 × 48 px`; desktop keyboard shortcuts (`1–4`, `Space`, `Enter`, `ESC`) are optional enhancements.
- Visual design strictly follows Style 01 (iOS 26 Pure Capsule Glass): morning sky backdrop mesh, `.mat-ios-glass` (`backdrop-filter: blur(28px) saturate(190%)` with `rgba(255,255,255,0.94)` reduced-transparency fallback), `tabular-nums`, inline SVG icons only (no emojis as UI icons), `prefers-reduced-motion: reduce` support.
- Responsive chrome: 3 top-level tabs (`Hôm nay`, `Kho từ`, `Tiến độ`), hidden during active sprints; iPhone floating bottom capsule above `env(safe-area-inset-bottom)`, iPad `68px` left glass rail, Desktop floating top capsule nav; zero horizontal overflow on all 3 Playwright projects (`web` 1280×800, `iphone` 428×926, `ipad` 1024×768).
- Never log secrets or `APP_AUTH_TOKEN`. Never commit `.env`, `*.db*`, or service account JSON.

## Review Focus

1. **Timezone midnight boundary (`APP_TIMEZONE` vs UTC):** Completing or starting a sprint at `00:30+07:00` (previous day in UTC) must compute `local_date`, `next_review_at`, and `current_streak` in `Asia/Ho_Chi_Minh`, never UTC. *(Pinned in Tasks 2 & 5)*
2. **Duplicate `POST /api/session/{id}/complete` (mobile double-tap):** Calling complete twice on the same session must not double-increment `box`, `correct_count`, or `daily_stats.sprints_completed`; it must return `409 Conflict` with `SESSION_ALREADY_COMPLETED`. *(Pinned in Task 6)*
3. **Malformed/partial Google Sheet rows & casing/whitespace duplicates:** Rows with `"  Push Back On  "`, fewer than 13 columns, missing `term`/`meaning_vi`/`example_en`, or `< 4` pipe-separated `scenario_options` must normalize, skip safely (`rows_skipped++`), or drop invalid `scenario_json` without aborting the batch or resetting existing `srs_state`. *(Pinned in Task 3)*
4. **Low word count (< 4 words) & missing optional `scenario_json`/`tiles_json`:** `POST /api/session/start` with `< 4` words must return `422 Unprocessable Entity` (`INSUFFICIENT_WORDS`) instead of panicking; with `>= 4` words and empty `scenario_json`/`tiles_json`, Round 3 falls back to context MCQ and Round 4 auto-chunks `example_en` into 4–7 tiles. *(Pinned in Tasks 4 & 6)*
5. **Cross-device session resume with existing `review_logs`:** Calling `POST /api/session/start` with `{"resume": true}` when Round 1 answers are already logged must return the persisted `payload_json` plus `answered_count` / `completed_steps` so the UI resumes cleanly without re-logging duplicate answers. *(Pinned in Tasks 6 & 9)*

---

## File Structure

### Backend (Go)
- `internal/db/db.go` — `Open(path string) (*Store, error)`, WAL pragmas, migration runner tracking `schema_migrations`.
- `internal/db/models.go` — Domain persistence structs (`Word`, `SRSState`, `WordWithSRS`, `Session`, `ReviewLog`, `DailyStat`, `SyncRun`, `StatsSummary`, `WordFilter`).
- `internal/db/words_repo.go` — `UpsertWord`, `ListWords`, `GetWordByID`, `ListAllWordsWithSRS`, `GetStatsSummary`.
- `internal/db/sessions_repo.go` — `CreateSession`, `GetActiveSession`, `GetSession`, `InsertReviewLog`, `ListSessionReviewLogs`, `CompleteSessionTx`, `ListCompletedDates`, `RecordSyncRun`, `GetLastSyncRun`.
- `internal/sync/parser.go` — `SheetRow`, `ParseCSV(r io.Reader) ([]ParsedWord, int, error)` (normalizes `source_key`, validates required cols, builds `scenario_json` & `tiles_json`).
- `internal/sync/sheets.go` — `RowSource` interface, `CSVSource` HTTP fetcher, `Worker` (`RunOnce(ctx)`, `Start(ctx)` periodic scheduler).
- `internal/srs/session.go` — `SelectPool`, `BuildSessionPayload`, `AutoChunkSentence`, `SessionPayload`, round question structs.
- `internal/srs/finalize.go` — `FinalizeSession(words, logs, completedDates, durationSec, today) FinalizeResult`.
- `internal/httpapi/middleware.go` — `AuthMiddleware(token string)`, `writeError(w, status, code, msg)`.
- `internal/httpapi/handlers.go` — Handlers for `/api/stats/summary`, `/api/session/start`, `/api/session/{id}/answer`, `/api/session/{id}/complete`, `/api/words`, `/api/sync/trigger`.
- `internal/httpapi/router.go` — Route wiring + SPA fallback serving `index.html` for non-`/api/*` paths.
- `cmd/lexisprint/main.go` — Full wiring: `config.Load`, `db.Open`, `sync.Worker`, `httpapi.NewRouter`, graceful shutdown.

### Frontend (PWA under `web/`)
- `web/package.json`, `web/vite.config.ts`, `web/tsconfig.json`, `web/index.html` — Vite + React 19 + TS + Tailwind v4 + Vitest, outputting to `web/dist/`.
- `web/public/manifest.webmanifest`, `web/public/sw.js` — Standalone PWA manifest + static shell cache Service Worker.
- `web/src/styles/glass.css` — Style 01 tokens, morning sky backdrop, `.mat-ios-glass`, spring/shake/popIn/equalizer keyframes, reduced-motion & reduced-transparency rules.
- `web/src/lib/api.ts` — Typed REST client matching `specs/03-api-contract.md`.
- `web/src/lib/speech.ts` — Web Speech API wrapper (`speak(text, rate)`, `stop()`, voice selection, speaking state).
- `web/src/lib/pairMatch.ts` — Pure reducer for Round 2B 4×4 EN–VI pair matching board.
- `web/src/lib/wordTiles.ts` — Pure reducer for Round 4 word-tile bank & answer tray.
- `web/src/components/Icons.tsx` — Crisp inline SVG icon set (no emojis).
- `web/src/components/NavChrome.tsx` — Responsive 3-device navigation (`Hôm nay`, `Kho từ`, `Tiến độ`), hidden during active Sprint.
- `web/src/components/GlassCard.tsx`, `web/src/components/AudioButton.tsx`, `web/src/components/NoteDrawer.tsx` — Shared UI primitives.
- `web/src/screens/HomeScreen.tsx` — Radial sprint dial, 3-pill queue breakdown, Streak capsule, Leitner B0–B5 bars, `Bắt đầu ngay` CTA.
- `web/src/screens/SprintScreen.tsx` — Active sprint state machine (Progress bar + Exit `×`, Rounds 1A/1B/2A/2B/3/4, Mistake Review Queue, desktop shortcuts).
- `web/src/screens/Round1View.tsx`, `web/src/screens/Round2View.tsx`, `web/src/screens/Round3View.tsx`, `web/src/screens/Round4View.tsx`, `web/src/screens/SummaryView.tsx`.
- `web/src/screens/WordBankScreen.tsx` & `web/src/screens/ProgressScreen.tsx` — Filterable word bank, Leitner bars, manual `Sync Google Sheet` trigger.
- `e2e/tests/sprint.spec.ts` — Full 3-device (`web`, `iphone`, `ipad`) E2E acceptance suite.

---

### Task 1: SQLite WAL Connection & Migration Runner (`internal/db`)

**Files:**
- Modify: `go.mod` (add `modernc.org/sqlite`)
- Modify: `internal/db/db.go`
- Test: `internal/db/db_test.go`

**Interfaces:**
- Consumes: `internal/db/migrations/001_initial.sql` via `Migrations embed.FS`
- Produces:
  - `type Store struct` with `DB() *sql.DB` and `Close() error`
  - `func Open(dbPath string) (*Store, error)` — creates parent dirs, opens SQLite with WAL pragmas, `SetMaxOpenConns(1)`, runs embedded migrations idempotently.

- [ ] **Step 1: Add `modernc.org/sqlite` dependency**

Run: `go get modernc.org/sqlite`
Expected: `go.mod` and `go.sum` updated with `modernc.org/sqlite`.

- [ ] **Step 2: Write the failing test in `internal/db/db_test.go`**

```go
func TestOpen_WALPragmasAndIdempotentMigrations(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "nested", "lexisprint.db")
	store, err := Open(dbPath)
	if err != nil {
		t.Fatalf("Open failed: %v", err)
	}
	defer store.Close()

	// Verify WAL mode and foreign_keys=1
	var journalMode string
	_ = store.DB().QueryRow("PRAGMA journal_mode;").Scan(&journalMode)
	if strings.ToLower(journalMode) != "wal" {
		t.Fatalf("expected journal_mode=wal, got %q", journalMode)
	}
	var fk int
	_ = store.DB().QueryRow("PRAGMA foreign_keys;").Scan(&fk)
	if fk != 1 {
		t.Fatalf("expected foreign_keys=1, got %d", fk)
	}

	// Verify all 6 tables exist
	for _, tbl := range []string{"words", "srs_state", "sessions", "review_logs", "daily_stats", "sync_runs"} {
		var name string
		err := store.DB().QueryRow("SELECT name FROM sqlite_master WHERE type='table' AND name=?", tbl).Scan(&name)
		if err != nil {
			t.Fatalf("expected table %s to exist: %v", tbl, err)
		}
	}

	// Re-opening must run migrations idempotently
	store.Close()
	store2, err := Open(dbPath)
	if err != nil {
		t.Fatalf("second Open failed: %v", err)
	}
	defer store2.Close()
}
```

- [ ] **Step 3: Run test to verify it fails**

Run: `go test -v ./internal/db/...`
Expected: FAIL (`undefined: Open`).

- [ ] **Step 4: Implement `Open`, `Store`, and migration runner in `internal/db/db.go`**

Implement `Open(dbPath string) (*Store, error)` using driver `"sqlite"` (`_ "modernc.org/sqlite"`):
- `os.MkdirAll(filepath.Dir(dbPath), 0o755)`
- `sql.Open("sqlite", dbPath)` + `db.SetMaxOpenConns(1)`
- Execute `PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;`
- Create `schema_migrations (filename TEXT PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`
- Read sorted `migrations/*.sql` from `Migrations`, skip already-applied filenames, execute inside a transaction and insert filename.

- [ ] **Step 5: Run tests to verify pass**

Run: `go test -race -v ./internal/db/...`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add go.mod go.sum internal/db/db.go internal/db/db_test.go
git commit -m "feat(db): open SQLite in WAL mode and run embedded migrations"
```

---

### Task 2: Database Repositories — Words, SRS State, Sessions, Logs & Stats (`internal/db`)

**Files:**
- Create: `internal/db/models.go`
- Create: `internal/db/words_repo.go`
- Create: `internal/db/sessions_repo.go`
- Test: `internal/db/repo_test.go`

**Interfaces:**
- Consumes: `Store` from Task 1
- Produces:
  - `Word`, `SRSState`, `WordWithSRS`, `Session`, `ReviewLog`, `DailyStat`, `SyncRun`, `StatsSummary`, `WordFilter`, `UpsertOutcome` (`"inserted" | "updated" | "unchanged"`)
  - `(s *Store) UpsertWord(ctx context.Context, w Word, todayLocal string) (wordID int64, outcome UpsertOutcome, err error)` — inserts `words` + `srs_state (box=0, next_review_at=todayLocal)` if new; updates metadata only if changed, NEVER touches `srs_state`.
  - `(s *Store) ListWords(ctx context.Context, f WordFilter) ([]WordWithSRS, int, error)`
  - `(s *Store) ListAllWordsWithSRS(ctx context.Context) ([]WordWithSRS, error)`
  - `(s *Store) GetStatsSummary(ctx context.Context, todayLocal string) (StatsSummary, error)` — returns `due_counts` (`new`, `unmastered`, `retention_check`, `total_words`), `box_distribution` (`0..5`), `completed_today`, `completed_dates`, `last_sync`.
  - `(s *Store) CreateSession(ctx context.Context, sess Session) error`
  - `(s *Store) GetActiveSession(ctx context.Context, localDate string) (*Session, error)` (returns `nil, nil` if none)
  - `(s *Store) GetSession(ctx context.Context, id string) (*Session, error)` (`sql.ErrNoRows` if missing)
  - `(s *Store) InsertReviewLog(ctx context.Context, log ReviewLog) error`
  - `(s *Store) ListSessionReviewLogs(ctx context.Context, sessionID string) ([]ReviewLog, error)`
  - `(s *Store) CompleteSessionTx(ctx context.Context, sessionID string, stats SessionCompletion, srsUpdates []SRSState, localDate string) error` — atomically marks session `completed` (rejects with `ErrSessionAlreadyCompleted` if status != `in_progress`), updates `srs_state` rows, and upserts `daily_stats` for `localDate`.
  - `(s *Store) ListCompletedDates(ctx context.Context) ([]string, error)`
  - `(s *Store) RecordSyncRun(ctx context.Context, run SyncRun) error`

- [ ] **Step 1: Write failing repository tests in `internal/db/repo_test.go`**

Include table-driven tests for:
- `TestUpsertWord_IdempotentAndPreservesSRS`: insert word with `todayLocal="2026-12-10"` → outcome `"inserted"`, `box=0`, `next_review_at="2026-12-10"`; promote `srs_state` to `box=3`; re-upsert same `source_key` with updated `meaning_vi` → outcome `"updated"`, `meaning_vi` updated, `box` remains `3`; re-upsert identical → outcome `"unchanged"`.
- `TestListWords_FiltersAndPagination`: filter by `Box`, `Category`, `Query` (case-insensitive match on `term` or `meaning_vi`), `Limit`/`Offset`.
- `TestSessionLifecycleAndCompleteTx_TimezoneLocalDate`: create session on `local_date="2026-12-11"` (simulating `00:30+07:00` when UTC is `2026-12-10`), insert review logs, call `CompleteSessionTx` → verify `sessions.status="completed"`, `srs_state` updated, `daily_stats.local_date="2026-12-11"` has `sprints_completed=1`, and a second `CompleteSessionTx` returns `ErrSessionAlreadyCompleted` without mutating `daily_stats`.
- `TestGetStatsSummary`: seed words across boxes 0–5 with due and future dates + 1 `sync_runs` row → assert exact `due_counts`, `box_distribution`, and `last_sync`.

- [ ] **Step 2: Run test to verify it fails**

Run: `go test -v ./internal/db/...`
Expected: FAIL (undefined types/methods).

- [ ] **Step 3: Implement `models.go`, `words_repo.go`, and `sessions_repo.go`**

Use parameterized SQL queries, `COALESCE` for nullable timestamps, and a single `db.BeginTx` in `CompleteSessionTx` checking `UPDATE sessions SET status='completed', ... WHERE id=? AND status='in_progress'` via `RowsAffected() == 0` to guarantee atomic idempotency.

- [ ] **Step 4: Run tests to verify pass**

Run: `go test -race -cover -v ./internal/db/...`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add internal/db/models.go internal/db/words_repo.go internal/db/sessions_repo.go internal/db/repo_test.go
git commit -m "feat(db): add repositories for words, srs state, sessions, logs, and stats"
```

---

### Task 3: 1-Way Google Sheets CSV Sync Engine & Scheduler (`internal/sync`)

**Files:**
- Create: `internal/sync/parser.go`
- Modify: `internal/sync/sheets.go`
- Test: `internal/sync/sync_test.go`

**Interfaces:**
- Consumes: `db.Store` (`UpsertWord`, `RecordSyncRun`) from Task 2
- Produces:
  - `type RowSource interface { FetchCSV(ctx context.Context) (io.ReadCloser, error) }`
  - `type CSVSource struct { URL string; Client *http.Client }`
  - `type SyncResult struct { Status string; RowsRead, RowsInserted, RowsUpdated, RowsSkipped int; ErrorMessage string }`
  - `type Worker struct` with `NewWorker(store *db.Store, source RowSource, tz string, now func() time.Time, logger *slog.Logger) *Worker`
  - `(w *Worker) RunOnce(ctx context.Context) (SyncResult, error)`
  - `(w *Worker) Start(ctx context.Context, interval time.Duration, syncOnStartup bool)`

- [ ] **Step 1: Write failing tests in `internal/sync/sync_test.go`**

Test cases:
- `TestParseCSV_ValidAndMalformedRows`:
  - Valid 13-column row (`A:M`) normalizes `source_key = "push back on"` from `"  Push Back On  "`, builds `scenario_json` with 4 options and `answer_index: 0`, builds `tiles_json` JSON array from pipe-separated `word_tiles`.
  - Row missing `term`, `meaning_vi`, or `example_en` is skipped (`rowsSkipped++`) without error.
  - Short row (only 7 columns `A:G`) succeeds with empty optional fields.
  - Row with `scenario_options` having `< 4` pipe-separated parts drops `scenario_json` to `""` instead of failing the row.
- `TestWorkerRunOnce_IdempotentAndLogsSyncRun`:
  - Uses `httptest.NewServer` serving CSV to `CSVSource`.
  - First `RunOnce`: `RowsRead=3, RowsInserted=2, RowsSkipped=1`, `sync_runs` row has `status="success"`.
  - Modify `srs_state` of inserted word to `box=2`, re-run `RunOnce` with updated `note_vi`: `RowsUpdated=1`, `box` remains `2`.
  - Fetch error (HTTP 500): returns error and records `sync_runs` row with `status="failed"`.

- [ ] **Step 2: Run test to verify it fails**

Run: `go test -v ./internal/sync/...`
Expected: FAIL (undefined symbols).

- [ ] **Step 3: Implement `internal/sync/parser.go` and `internal/sync/sheets.go`**

- `ParseCSV` uses `encoding/csv` with `FieldsPerRecord = -1` (tolerates short rows), skips header row (`row 1` when col 0 equals `"term"` case-insensitively), trims whitespace, builds `scenario_json` (`{"context":...,"prompt":...,"options":[...],"answer_index":0,"explanation":...}`) only when `scenario_prompt != ""` and `len(options) == 4`, and builds `tiles_json` JSON array when `word_tiles != ""`.
- `Worker.RunOnce` uses `now().In(loc).Format("2006-01-02")` for `todayLocal`, guards concurrent runs with a `sync.Mutex`, upserts each valid word, and always records a `db.SyncRun`.

- [ ] **Step 4: Run tests to verify pass**

Run: `go test -race -cover -v ./internal/sync/...`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add internal/sync/parser.go internal/sync/sheets.go internal/sync/sync_test.go
git commit -m "feat(sync): implement 1-way Google Sheets CSV parser, worker, and scheduler"
```

---

### Task 4: Session Pool Selection & 4-Round Generator (`internal/srs`)

**Files:**
- Create: `internal/srs/session.go`
- Test: `internal/srs/session_test.go`

**Interfaces:**
- Consumes: `srs.State` from `internal/srs/leitner.go`
- Produces:
  - `var ErrInsufficientWords = errors.New("at least 4 words are required to start a sprint")`
  - `type WordItem struct` (pure domain mirror of word + SRS fields: `ID`, `Term`, `Phonetic`, `PartOfSpeech`, `Category`, `MeaningVI`, `ExampleEN`, `ExampleVI`, `ScenarioJSON`, `TilesJSON`, `NoteVI`, `Box`, `NextReviewAt`, `LastReviewedAt`, `MistakeCount`)
  - `type PoolSelection struct { NewWords, UnmasteredWords, RetentionWords []WordItem }`
  - `type SessionPayload struct { IntroWords []IntroWord; Rounds RoundsPayload; PoolWordIDs []int64 }`
  - `type RoundsPayload struct { Round1MCQ []MCQQuestion; Round2FillBlank []FillBlankQuestion; Round2PairMatch []PairMatchBoard; Round3Scenarios []ScenarioQuestion; Round4WordTiles []WordTilesQuestion }`
  - `func SelectPool(all []WordItem, todayLocal string, rng *rand.Rand) (PoolSelection, error)`
  - `func AutoChunkSentence(sentence string, targetTerm string) []string`
  - `func BuildSessionPayload(all []WordItem, todayLocal string, rng *rand.Rand) (SessionPayload, error)`

- [ ] **Step 1: Write failing tests in `internal/srs/session_test.go`**

Test cases (using deterministic `rand.New(rand.NewSource(42))`):
- `TestSelectPool_FailsUnder4Words`: 3 words → returns `ErrInsufficientWords`.
- `TestSelectPool_ExactComposition`: 15 words (5 new `box=0`, 6 unmastered due `box 1–2` with varying `mistake_count`, 4 retention `box>=3` due) → selects 3 oldest new, 5 unmastered ordered by `mistake_count DESC, next_review_at ASC`, 2 retention (total 10).
- `TestSelectPool_BackfillAndRetentionFallback`: 1 new word + 6 unmastered + 2 mastered reviewed 10 days ago (not due yet) → backfills pool to 8–10 words and picks 1 retention fallback (`>= 7` days since `LastReviewedAt`).
- `TestAutoChunkSentence`: `"We should push back on the scope before committing."` with target `"push back on"` → returns 4–7 chunks keeping `"push back on"` intact as a single tile, and `strings.Join(chunks, " ")` equals the original sentence.
- `TestBuildSessionPayload_AllFourRounds`:
  - `IntroWords` matches selected new words.
  - `Round1MCQ` has `len == len(pool)`, each has 4 unique VI choices with 1 correct `answer_index` and prefers distractors from same `Category`/`PartOfSpeech`.
  - `Round2FillBlank` has 3–4 questions, `sentence_blanked` replaces `term` case-insensitively with `"_____"`, 4 unique EN choices.
  - `Round2PairMatch` has 1–2 boards of exactly 4 pairs each.
  - `Round3Scenarios` has 3–4 questions, shuffles options while keeping `answer_index` pointing to the original correct option, and falls back to context MCQ when words lack `ScenarioJSON`.
  - `Round4WordTiles` has 2–3 questions with 4–8 shuffled `tiles` and `expected_tiles` matching `TilesJSON` or `AutoChunkSentence`.

- [ ] **Step 2: Run test to verify it fails**

Run: `go test -v ./internal/srs/...`
Expected: FAIL (undefined symbols).

- [ ] **Step 3: Implement `internal/srs/session.go`**

Keep `internal/srs` free of `database/sql` and `net/http`. Ensure all JSON tags match `specs/03-api-contract.md` (`word_id`, `term`, `meaning_vi`, `round1_mcq`, `round2_fill_blank`, `round2_pair_match`, `round3_scenarios`, `round4_word_tiles`).

- [ ] **Step 4: Run tests to verify pass**

Run: `go test -race -cover -v ./internal/srs/...`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add internal/srs/session.go internal/srs/session_test.go
git commit -m "feat(srs): implement pool selection, auto-chunking, and 4-round session generator"
```

---

### Task 5: Session Finalization & SRS/Streak Settlement (`internal/srs`)

**Files:**
- Create: `internal/srs/finalize.go`
- Test: `internal/srs/finalize_test.go`

**Interfaces:**
- Consumes: `EvaluateSprintResult`, `CalculateScore`, `CalculateStreak` from `internal/srs/leitner.go`
- Produces:
  - `type AttemptLog struct { WordID int64; Round int; IsCorrect bool }`
  - `type WordUpdate struct { WordID int64; Term string; OldBox int; NewBox int; NextReviewAt string; CorrectCount int; MistakeCount int }`
  - `type FinalizeResult struct { TotalQuestions, CorrectCount, MistakeCount, MistakesCleared, AccuracyPercent, Score, CurrentStreak, LongestStreak int; WordUpdates []WordUpdate }`
  - `func FinalizeSession(poolWords []WordItem, logs []AttemptLog, priorCompletedDates []string, durationSeconds int, today time.Time) FinalizeResult`

- [ ] **Step 1: Write failing tests in `internal/srs/finalize_test.go`**

Test cases:
- `TestFinalizeSession_AllCorrectPromotesAndAddsTimeBonus`: 2 words (`box=0`, `box=2`), all Rounds 1–4 logs `is_correct=true`, `durationSeconds=200`, `today=2026-12-11` (`Asia/Ho_Chi_Minh`) with prior completed date `2026-12-10` → boxes become `1` (`2026-12-12`) and `3` (`2026-12-18`), accuracy `100`, speed bonus `+20`, `CurrentStreak=2`.
- `TestFinalizeSession_MistakeDemotesEvenIfClearedInRound5`: word (`box=4`) fails once in Round 2, then passes in Round 5 (Mistake Review) → `NewBox=1`, `NextReviewAt=today+1d`, `MistakeCount+1`, `MistakesCleared=1` (`+3 pts` added to score).
- `TestFinalizeSession_TimezoneMidnightBoundary`: `today = time.Date(2026, 12, 11, 0, 30, 0, 0, hcmLoc)` (UTC is still `2026-12-10 17:30`) → `NextReviewAt` for Box 1 is `"2026-12-12"`, and streak counts `"2026-12-11"` as today.

- [ ] **Step 2: Run test to verify it fails**

Run: `go test -v ./internal/srs/...`
Expected: FAIL (`undefined: FinalizeSession`).

- [ ] **Step 3: Implement `FinalizeSession` in `internal/srs/finalize.go`**

Separate logs into `round <= 4` (graded attempts for accuracy & `hadMistake` per word) and `round == 5` (Mistake Review: count `is_correct == true` as `MistakesCleared`, never clear `hadMistake`). Call `EvaluateSprintResult`, `CalculateScore`, and `CalculateStreak(append(priorCompletedDates, todayStr), todayStr)`.

- [ ] **Step 4: Run tests to verify pass**

Run: `go test -race -cover -v ./internal/srs/...`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add internal/srs/finalize.go internal/srs/finalize_test.go
git commit -m "feat(srs): add deterministic session finalization for SRS and streak settlement"
```

---

### Task 6: REST API Handlers, Auth Middleware & Server Wiring (`internal/httpapi`, `cmd/lexisprint`)

**Files:**
- Create: `internal/httpapi/middleware.go`
- Create: `internal/httpapi/handlers.go`
- Modify: `internal/httpapi/router.go`
- Modify: `internal/httpapi/router_test.go`
- Modify: `cmd/lexisprint/main.go`
- Test: `internal/httpapi/handlers_test.go`

**Interfaces:**
- Consumes: `db.Store` (Tasks 1–2), `sync.Worker` (Task 3), `srs.BuildSessionPayload` & `srs.FinalizeSession` (Tasks 4–5)
- Produces:
  - `Dependencies` struct expanded with `Store *db.Store`, `Syncer SyncTrigger`, `AuthToken string`, `Now func() time.Time`
  - REST endpoints per `specs/03-api-contract.md`:
    - `GET /api/health` (always public)
    - `GET /api/stats/summary`
    - `POST /api/session/start` (returns `session_id`, `local_date`, `status`, `intro_words`, `rounds`, `answered_logs`)
    - `POST /api/session/{id}/answer`
    - `POST /api/session/{id}/complete`
    - `GET /api/words` (`box`, `category`, `q`, `limit`, `offset`)
    - `POST /api/sync/trigger`
  - SPA fallback: unknown non-`/api/*` paths serve `index.html`; unknown `/api/*` paths return `404` JSON error envelope.

- [ ] **Step 1: Write failing API contract tests in `internal/httpapi/handlers_test.go`**

Test cases using `httptest` + temp SQLite `db.Open(t.TempDir()+"/test.db")`:
- `TestAuthMiddleware`: when `AuthToken="secret"`, `GET /api/health` returns `200`, `GET /api/stats/summary` without header/cookie returns `401` with `{"error":{"code":"UNAUTHORIZED",...}}`, with `Authorization: Bearer secret` or `Cookie: lexisprint_token=secret` returns `200`.
- `TestSessionStart_InsufficientWords`: with 2 words in DB, `POST /api/session/start` returns `422` with `code="INSUFFICIENT_WORDS"`.
- `TestFullSprintAPIFlowAndResumeAndDoubleComplete`:
  1. Seed 8 words → `GET /api/stats/summary` returns `due_counts.total_words == 8`.
  2. `POST /api/session/start` (`{"resume":true}`) returns `200` with `session_id`, `intro_words`, `rounds`.
  3. `POST /api/session/{id}/answer` for a Round 1 correct answer → `{"recorded":true,"added_to_mistake_queue":false}`; for a Round 2 wrong answer → `{"recorded":true,"added_to_mistake_queue":true}`; invalid `round=9` → `400 INVALID_REQUEST`.
  4. Re-call `POST /api/session/start` (`{"resume":true}`) → returns the SAME `session_id` and `answered_logs` containing the 2 recorded logs.
  5. `POST /api/session/{id}/complete` (`{"duration_seconds":180}`) → returns `200` with `score`, `accuracy_percent`, `current_streak == 1`, `word_updates`.
  6. Re-call `POST /api/session/{id}/complete` → returns `409` with `code="SESSION_ALREADY_COMPLETED"`.
- `TestWordsAndSyncTriggerEndpoints`: `GET /api/words?box=0&q=push` returns matching words; `POST /api/sync/trigger` returns sync counts JSON (or `503 SYNC_NOT_CONFIGURED` if no sync source configured).
- `TestSPAFallback`: `GET /words` returns `200` with `index.html`; `GET /api/unknown` returns `404` JSON.

- [ ] **Step 2: Run test to verify it fails**

Run: `go test -v ./internal/httpapi/...`
Expected: FAIL.

- [ ] **Step 3: Implement `middleware.go`, `handlers.go`, update `router.go` and `cmd/lexisprint/main.go`**

- Use `crypto/subtle.ConstantTimeCompare` for `APP_AUTH_TOKEN`.
- Generate session IDs as `"sess_" + hex(12 random bytes)`.
- In `cmd/lexisprint/main.go`: open `db.Open(cfg.SQLitePath)`, defer `store.Close()`, create `sync.Worker` when `cfg.GoogleSheetsCSVURL != ""` and run `go worker.Start(ctx, ...)` with context cancelled on shutdown.

- [ ] **Step 4: Run full Go verification**

Run: `go vet ./... && go test -race -cover ./... && go build ./...`
Expected: PASS with zero warnings/errors.

- [ ] **Step 5: Commit**

```bash
git add internal/httpapi/ cmd/lexisprint/main.go
git commit -m "feat(api): implement REST endpoints, auth middleware, SPA fallback, and server wiring"
```

---

### Task 7: Frontend PWA Scaffold, Style 01 Glass System & Web Speech Module (`web/`)

**Files:**
- Create: `web/package.json`, `web/vite.config.ts`, `web/tsconfig.json`, `web/index.html`
- Create: `web/public/manifest.webmanifest`, `web/public/sw.js`
- Create: `web/src/styles/glass.css`, `web/src/main.tsx`, `web/src/App.tsx`
- Create: `web/src/lib/api.ts`, `web/src/lib/speech.ts`
- Create: `web/src/components/Icons.tsx`, `web/src/components/GlassCard.tsx`, `web/src/components/AudioButton.tsx`, `web/src/components/NoteDrawer.tsx`
- Test: `web/src/lib/speech.test.ts`

**Interfaces:**
- Consumes: REST API from Task 6
- Produces:
  - `npm --prefix web run test` (Vitest) and `npm --prefix web run build` (outputs to `web/dist/` embedded by `web/embed.go`)
  - `speech.speak(text: string, opts?: { rate?: 1.0 | 0.8; onStart?: () => void; onEnd?: () => void }): boolean`
  - `speech.stop(): void`
  - Typed API client in `web/src/lib/api.ts`: `getStatsSummary`, `startSession`, `submitAnswer`, `completeSession`, `listWords`, `triggerSync`
  - Reusable Style 01 components (`GlassCard`, `AudioButton` with 3-bar equalizer wave, `NoteDrawer` collapsible `Mẹo nhớ`, inline SVG `Icons`).

- [ ] **Step 1: Scaffold Vite + React + TypeScript + Tailwind v4 + Vitest in `web/`**

Create `web/package.json` (`react`, `react-dom`, `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `typescript`, `vitest`, `jsdom`, `@testing-library/react`), `web/vite.config.ts` (build `outDir: 'dist'`, dev proxy `/api` → `http://127.0.0.1:8080`), `web/index.html` (with `viewport-fit=cover`, `apple-mobile-web-app-capable="yes"`, `apple-mobile-web-app-status-bar-style="default"`, manifest link, title `LexiSprint`), and `web/public/manifest.webmanifest` (`display: "standalone"`).
Run: `npm --prefix web install`

- [ ] **Step 2: Write failing unit tests in `web/src/lib/speech.test.ts`**

Test cases:
- Cancels any in-flight utterance (`window.speechSynthesis.cancel()`) before calling `speak()`.
- Selects preferred `en-US` / `en-GB` voice and applies `rate: 0.8` or `1.0`.
- Triggers `onStart` and `onEnd` callbacks.
- Gracefully returns `false` without throwing when `window.speechSynthesis` is undefined.

- [ ] **Step 3: Run Vitest to verify it fails**

Run: `npm --prefix web run test`
Expected: FAIL (`Cannot find module './speech'`).

- [ ] **Step 4: Implement `speech.ts`, `api.ts`, `glass.css`, `sw.js`, and shared UI primitives**

- `glass.css` defines exact Style 01 tokens from `specs/04-ui-design-brief.md` (`#007AFF`, `#38BDF8`, `#0F172A`, `#475569`, `#64748B`, `#10B981`, `#F43F5E`, morning sky radial gradient, `.mat-ios-glass`, `.spring-btn`, `@keyframes shake-x` 300ms, `@keyframes pop-in` 220ms, `@keyframes eq-bar`, `@media (prefers-reduced-motion: reduce)`, `@media (prefers-reduced-transparency: reduce)`).
- `AudioButton` enforces `min-w-[48px] min-h-[48px]` tap target and renders 3-bar animated SVG wave while speaking.

- [ ] **Step 5: Run Vitest, build `web/dist`, and verify Go build + smoke E2E**

Run: `npm --prefix web run test && npm --prefix web run build && go build ./cmd/lexisprint`
Expected: All unit tests PASS, `web/dist` generated, Go single binary compiles with embedded assets.

- [ ] **Step 6: Commit**

```bash
git add web/
git commit -m "feat(web): scaffold Vite PWA, Style 01 glass tokens, API client, and speech module"
```

---

### Task 8: Responsive Navigation Chrome & Home Screen (`Hôm nay`)

**Files:**
- Create: `web/src/components/NavChrome.tsx`
- Create: `web/src/screens/HomeScreen.tsx`
- Modify: `web/src/App.tsx`
- Test: `web/src/screens/HomeScreen.test.tsx`

**Interfaces:**
- Consumes: `api.getStatsSummary`, `GlassCard`, `Icons` from Task 7
- Produces:
  - `NavChrome({ activeTab, onSelect, hidden })` — 3 tabs (`Hôm nay`, `Kho từ`, `Tiến độ`): bottom floating capsule on `<768px` (with `env(safe-area-inset-bottom)`), `68px` left rail on `768px–1199px`, top floating capsule on `>=1200px`; returns `null` when `hidden=true`.
  - `HomeScreen({ stats, loading, onStartSprint, onTriggerSync })` — Brand `<h1>` containing `LexiSprint` (keeps `e2e/tests/smoke.spec.ts` green), Radial SVG progress ring (`tabular-nums`), 3-pill queue breakdown (`mới / ôn / chống quên`), Streak capsule, Leitner B0–B5 bar card (visible on iPad/Desktop), primary pill CTA `Bắt đầu ngay` (or empty-state guidance + `Sync Google Sheet` button if `total_words < 4`).

- [ ] **Step 1: Write failing tests in `web/src/screens/HomeScreen.test.tsx`**

Test cases:
- Renders radial count (`10 từ`), 3 queue pills (`3 mới`, `5 ôn`, `2 chống quên`), streak (`7`), and enabled `Bắt đầu ngay` CTA; clicking CTA invokes `onStartSprint`.
- When `due_counts.total_words < 4`, disables `Bắt đầu ngay` and renders `Sync Google Sheet` button invoking `onTriggerSync`.
- `NavChrome` hides completely when `hidden={true}` and renders all 3 destinations (`Hôm nay`, `Kho từ`, `Tiến độ`) when `hidden={false}`.

- [ ] **Step 2: Run Vitest to verify it fails**

Run: `npm --prefix web run test`
Expected: FAIL.

- [ ] **Step 3: Implement `NavChrome.tsx`, `HomeScreen.tsx`, and wire in `App.tsx`**

Follow `specs/04-ui-design-brief.md` Section 5 & 6: aligned 2-column grid (`items-stretch`, 7 cols Hero Ring + CTA, 5 cols Streak + Leitner B0–B5) on iPad/Desktop; centered single Hero Glass Card on iPhone.

- [ ] **Step 4: Run Vitest and build `web/dist`**

Run: `npm --prefix web run test && npm --prefix web run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/components/NavChrome.tsx web/src/screens/HomeScreen.tsx web/src/screens/HomeScreen.test.tsx web/src/App.tsx web/dist/
git commit -m "feat(web): add 3-device glass navigation chrome and Home screen"
```

---

### Task 9: Sprint Engine Shell & Round 1 (Intro Cards + EN→VI MCQ)

**Files:**
- Create: `web/src/screens/SprintScreen.tsx`
- Create: `web/src/screens/Round1View.tsx`
- Modify: `web/src/App.tsx`
- Test: `web/src/screens/Round1View.test.tsx`

**Interfaces:**
- Consumes: `api.startSession`, `api.submitAnswer`, `speech`, `AudioButton`, `NoteDrawer`, `GlassCard`
- Produces:
  - `SprintScreen({ session, onExit, onComplete })` — top Sprint Progress Bar + Exit (`×`) button, step cursor resuming past `session.answered_logs`, Mistake Review queue state, elapsed timer, desktop keyboard listener (`1–4`, `Space`, `Enter`, `ESC`).
  - `Round1IntroCard` (shows word, phonetic, POS, `meaning_vi`, `example_en`, `1.0x`/`0.8x` audio, collapsible `Mẹo nhớ`, `Tiếp` pill) and `Round1MCQCard` (word + audio + collapsible `Mẹo nhớ` + 4 Vietnamese option cards, immediate `POST /api/session/{id}/answer`, green `#10B981` on correct, rose `#F43F5E` + shake on wrong + push to Mistake Queue).

- [ ] **Step 1: Write failing tests in `web/src/screens/Round1View.test.tsx`**

Test cases:
- Intro card displays term, `meaning_vi`, hides `note_vi` until `Mẹo nhớ` is tapped, and advances on `Tiếp` tap without calling `submitAnswer`.
- MCQ card submits `{ word_id, round: 1, question_type: 'mcq_vi', is_correct: true }` on correct option tap; submits `is_correct: false` and invokes `onMistake` on wrong option tap; supports desktop key `1`–`4` selection.
- Resume check: given `session.answered_logs` already containing 2 Round 1 answers, `SprintScreen` skips those 2 answered items and renders the 3rd question directly.

- [ ] **Step 2: Run Vitest to verify it fails**

Run: `npm --prefix web run test`
Expected: FAIL.

- [ ] **Step 3: Implement `Round1View.tsx`, `SprintScreen.tsx` shell, and wire `Bắt đầu ngay` in `App.tsx`**

Ensure zero `<input type="text">` elements, all option cards `>= 48px` height (`rounded-[22px]`), 1-column stack on iPhone and 2×2 grid on iPad/Desktop.

- [ ] **Step 4: Run Vitest and build `web/dist`**

Run: `npm --prefix web run test && npm --prefix web run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/screens/SprintScreen.tsx web/src/screens/Round1View.tsx web/src/screens/Round1View.test.tsx web/src/App.tsx web/dist/
git commit -m "feat(web): implement sprint shell, resume cursor, and Round 1 (Intro + MCQ)"
```

---

### Task 10: Round 2 (Tap Fill-in-the-Blank + Fast Pair Matching)

**Files:**
- Create: `web/src/lib/pairMatch.ts`
- Create: `web/src/screens/Round2View.tsx`
- Modify: `web/src/screens/SprintScreen.tsx`
- Test: `web/src/lib/pairMatch.test.ts`

**Interfaces:**
- Consumes: `SprintScreen` answer/mistake callbacks from Task 9
- Produces:
  - `initPairBoard(pairs)` & `selectPairTile(state, side: 'en' | 'vi', id: number)` pure state reducer returning `{ state, outcome: 'pending' | 'matched' | 'mismatch', matchedWordID?, wrongWordID? }`
  - `Round2FillBlankView` (sentence with highlighted `_____` blank + 4 English word pills, `question_type: 'fill_blank'`)
  - `Round2PairMatchView` (2-column 4 EN vs 4 VI tap chips, shakes & logs mistake on mismatch, clears matched pairs, advances board when all 4 cleared, `question_type: 'pair_match'`).

- [ ] **Step 1: Write failing unit tests in `web/src/lib/pairMatch.test.ts`**

Test cases:
- Tapping EN then matching VI returns `outcome: 'matched'` and adds `word_id` to `clearedIds`.
- Tapping EN then non-matching VI returns `outcome: 'mismatch'`, sets `wrongPair`, and records `wrongWordID` without clearing either tile.
- Tapping a second EN tile replaces the active EN selection cleanly.
- Clearing all 4 pairs sets `completed: true`.

- [ ] **Step 2: Run Vitest to verify it fails**

Run: `npm --prefix web run test`
Expected: FAIL.

- [ ] **Step 3: Implement `pairMatch.ts`, `Round2View.tsx`, and wire Round 2 into `SprintScreen.tsx`**

- [ ] **Step 4: Run Vitest and build `web/dist`**

Run: `npm --prefix web run test && npm --prefix web run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/lib/pairMatch.ts web/src/lib/pairMatch.test.ts web/src/screens/Round2View.tsx web/src/screens/SprintScreen.tsx web/dist/
git commit -m "feat(web): add Round 2 Fill-in-the-Blank and Fast Pair Matching"
```

---

### Task 11: Round 3 (Scenarios), Round 4 (Word Tiles), Mistake Review & Summary

**Files:**
- Create: `web/src/lib/wordTiles.ts`
- Create: `web/src/screens/Round3View.tsx`
- Create: `web/src/screens/Round4View.tsx`
- Create: `web/src/screens/SummaryView.tsx`
- Modify: `web/src/screens/SprintScreen.tsx`
- Test: `web/src/lib/wordTiles.test.ts`

**Interfaces:**
- Consumes: `api.completeSession`, `SprintScreen` from Tasks 7 & 9
- Produces:
  - `initTilesState(shuffledTiles, expectedTiles)`, `tapBankTile(state, tileId)`, `tapTrayTile(state, tileId)`, `checkTilesAnswer(state)` pure reducer
  - `Round3View` — Context pill (`Slack`, `Code Review`, `Sprint Demo`, `Daily`) + prompt + 4 tappable A/B/C/D cards + 1-line feedback & expandable explanation (`question_type: 'scenario'`)
  - `Round4View` — Vietnamese prompt + audio + recessed answer tray + shuffled glass word tiles (`popIn` 220ms) + `Kiểm tra câu` pill CTA (`question_type: 'word_tiles'`)
  - Mistake Review phase in `SprintScreen` — replays every missed item from Rounds 1–4 with `round: 5` until answered correctly once (skipped automatically if zero mistakes)
  - `SummaryView` — Score, accuracy %, elapsed time (`tabular-nums`), updated Daily Streak, Box upgrades list, `Về trang chủ` pill CTA.

- [ ] **Step 1: Write failing unit tests in `web/src/lib/wordTiles.test.ts`**

Test cases:
- `tapBankTile` moves tile into `tray` preserving tap order and disables it in `bank` (handles duplicate tile strings via unique `tileId`).
- `tapTrayTile` removes tile from `tray` and re-enables it in `bank`.
- `checkTilesAnswer` returns `true` when tray strings match `expectedTiles` in order, `false` otherwise.

- [ ] **Step 2: Run Vitest to verify it fails**

Run: `npm --prefix web run test`
Expected: FAIL.

- [ ] **Step 3: Implement `wordTiles.ts`, `Round3View.tsx`, `Round4View.tsx`, `SummaryView.tsx`, and complete `SprintScreen.tsx` flow**

Guard `completeSession` call with a ref/state flag so rapid double-taps cannot fire duplicate `POST /api/session/{id}/complete` requests.

- [ ] **Step 4: Run Vitest and build `web/dist`**

Run: `npm --prefix web run test && npm --prefix web run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/lib/wordTiles.ts web/src/lib/wordTiles.test.ts web/src/screens/Round3View.tsx web/src/screens/Round4View.tsx web/src/screens/SummaryView.tsx web/src/screens/SprintScreen.tsx web/dist/
git commit -m "feat(web): implement Round 3, Round 4 Word Tiles, Mistake Review, and Summary"
```

---

### Task 12: Word Bank (`Kho từ`), Progress (`Tiến độ`), Manual Sync & 3-Device E2E Gate

**Files:**
- Create: `web/src/screens/WordBankScreen.tsx`
- Create: `web/src/screens/ProgressScreen.tsx`
- Modify: `web/src/App.tsx`
- Create: `e2e/tests/sprint.spec.ts`
- Modify: `e2e/tests/smoke.spec.ts` (if title/heading selector needs alignment)

**Interfaces:**
- Consumes: `api.listWords`, `api.getStatsSummary`, `api.triggerSync`, `AudioButton`, `GlassCard`
- Produces:
  - `WordBankScreen` — Tap-filter chips for Box `Tất cả`, `B0`–`B5`, category pills, audio button per word, expandable `Mẹo nhớ`, manual `Sync Google Sheet` button.
  - `ProgressScreen` — Current/longest streak cards, Leitner B0–B5 distribution bar chart, last sync status + `Sync Google Sheet` button.
  - Full 3-device Playwright E2E suite (`e2e/tests/sprint.spec.ts`) covering `web`, `iphone`, and `ipad`.

- [ ] **Step 1: Write failing 3-device E2E acceptance test in `e2e/tests/sprint.spec.ts`**

Test flow (using Playwright `page.route('/api/**')` with deterministic fixtures matching `specs/03-api-contract.md` so CI runs cleanly on all 3 devices without external Google Sheets credentials, while `smoke.spec.ts` continues hitting the live Go binary `/api/health` and embedded SPA):
1. Open `/` → verify Home screen renders radial dial, streak, zero horizontal overflow, and `Bắt đầu ngay` CTA (`>= 48px` height).
2. Tap `Bắt đầu ngay` → verify top-level nav chrome is hidden and Sprint Progress Bar + Exit (`×`) are visible.
3. Verify zero `<input type="text">` elements exist during the sprint.
4. Complete Round 1 (Intro + MCQ, intentionally missing 1 MCQ to exercise Mistake Review), Round 2 (Fill-in-the-Blank + Pair Match), Round 3 (Scenario), Round 4 (Word Tiles), and Mistake Review.
5. Verify Sprint Summary renders score, accuracy %, streak `>= 1`, and Box upgrades; tap `Về trang chủ` → Home shows completed state.
6. Navigate to `Kho từ` (filter by Box) and `Tiến độ` (verify Leitner bars & `Sync Google Sheet` button) with zero horizontal overflow and zero `pageerror`s.

- [ ] **Step 2: Implement `WordBankScreen.tsx`, `ProgressScreen.tsx`, and wire tabs in `App.tsx`**

- [ ] **Step 3: Build frontend & Go single binary, then run full local CI gate**

Run:
```bash
npm --prefix web run test
npm --prefix web run build
go vet ./...
go test -race -cover ./...
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o bin/lexisprint ./cmd/lexisprint
```
Then run Playwright against the built binary across all 3 device projects (`npm --prefix e2e run test:web`, `test:iphone`, `test:ipad`).
Expected: All Go unit tests, Vitest tests, and all 3 Playwright device E2E suites PASS.

- [ ] **Step 4: Commit**

```bash
git add web/ e2e/
git commit -m "feat(web): add Word Bank, Progress screens, and 3-device Playwright E2E suite"
```
