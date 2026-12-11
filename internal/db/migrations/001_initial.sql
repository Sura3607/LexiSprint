-- 001_initial.sql
-- Canonical SQLite (WAL) schema for LexiSprint.
-- See specs/02-data-model.md for column semantics and sync rules.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS words (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    source_key     TEXT NOT NULL UNIQUE,
    term           TEXT NOT NULL,
    phonetic       TEXT NOT NULL DEFAULT '',
    part_of_speech TEXT NOT NULL DEFAULT '',
    cefr_level     TEXT NOT NULL DEFAULT 'B2',
    category       TEXT NOT NULL DEFAULT 'general',
    meaning_vi     TEXT NOT NULL,
    example_en     TEXT NOT NULL,
    example_vi     TEXT NOT NULL DEFAULT '',
    scenario_json  TEXT NOT NULL DEFAULT '',
    tiles_json     TEXT NOT NULL DEFAULT '',
    note_vi        TEXT NOT NULL DEFAULT '',
    sheet_row_num  INTEGER,
    created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS srs_state (
    word_id          INTEGER PRIMARY KEY,
    box              INTEGER NOT NULL DEFAULT 0 CHECK (box >= 0 AND box <= 5),
    next_review_at   TEXT NOT NULL,
    last_reviewed_at DATETIME,
    correct_count    INTEGER NOT NULL DEFAULT 0,
    mistake_count    INTEGER NOT NULL DEFAULT 0,
    updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (word_id) REFERENCES words(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_srs_due
    ON srs_state (box, next_review_at, mistake_count DESC);

CREATE TABLE IF NOT EXISTS sessions (
    id               TEXT PRIMARY KEY,
    local_date       TEXT NOT NULL,
    status           TEXT NOT NULL CHECK (status IN ('in_progress', 'completed', 'abandoned')),
    payload_json     TEXT NOT NULL,
    total_questions  INTEGER NOT NULL DEFAULT 0,
    correct_count    INTEGER NOT NULL DEFAULT 0,
    mistake_count    INTEGER NOT NULL DEFAULT 0,
    score            INTEGER NOT NULL DEFAULT 0,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    started_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at     DATETIME
);

CREATE INDEX IF NOT EXISTS idx_sessions_date_status
    ON sessions (local_date, status);

CREATE TABLE IF NOT EXISTS review_logs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id    TEXT NOT NULL,
    word_id       INTEGER NOT NULL,
    round         INTEGER NOT NULL CHECK (round >= 1 AND round <= 5),
    question_type TEXT NOT NULL,
    is_correct    INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
    response_ms   INTEGER NOT NULL DEFAULT 0,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (word_id) REFERENCES words(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_review_logs_session
    ON review_logs (session_id);

CREATE TABLE IF NOT EXISTS daily_stats (
    local_date             TEXT PRIMARY KEY,
    sprints_completed      INTEGER NOT NULL DEFAULT 0,
    words_reviewed         INTEGER NOT NULL DEFAULT 0,
    total_score            INTEGER NOT NULL DEFAULT 0,
    total_duration_seconds INTEGER NOT NULL DEFAULT 0,
    updated_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sync_runs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    status        TEXT NOT NULL CHECK (status IN ('success', 'failed')),
    rows_read     INTEGER NOT NULL DEFAULT 0,
    rows_inserted INTEGER NOT NULL DEFAULT 0,
    rows_updated  INTEGER NOT NULL DEFAULT 0,
    rows_skipped  INTEGER NOT NULL DEFAULT 0,
    error_message TEXT NOT NULL DEFAULT '',
    started_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at   DATETIME
);
