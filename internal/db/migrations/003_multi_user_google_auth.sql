-- 003_multi_user_google_auth.sql
-- Adds multi-user Google OAuth accounts and scopes words, sessions, daily_stats,
-- sync_runs, and sync_state by user_id while preserving existing local data under user_id = 1.

CREATE TABLE IF NOT EXISTS users (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    google_sub TEXT NOT NULL UNIQUE,
    email      TEXT NOT NULL DEFAULT '',
    name       TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    sheet_url  TEXT NOT NULL DEFAULT '',
    sheet_tab  TEXT NOT NULL DEFAULT 'Inbox',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO users (id, google_sub, email, name, sheet_url, sheet_tab)
VALUES (1, 'local', 'local@lexisprint', 'Local User', '', 'Inbox');

-- Rebuild words with user_id + UNIQUE(user_id, source_key)
CREATE TABLE words_new (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id          INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
    source_key       TEXT NOT NULL,
    term             TEXT NOT NULL,
    phonetic         TEXT NOT NULL DEFAULT '',
    part_of_speech   TEXT NOT NULL DEFAULT '',
    cefr_level       TEXT NOT NULL DEFAULT 'B2',
    category         TEXT NOT NULL DEFAULT 'general',
    meaning_vi       TEXT NOT NULL,
    example_en       TEXT NOT NULL,
    example_vi       TEXT NOT NULL DEFAULT '',
    scenario_json    TEXT NOT NULL DEFAULT '',
    tiles_json       TEXT NOT NULL DEFAULT '',
    note_vi          TEXT NOT NULL DEFAULT '',
    sheet_row_num    INTEGER,
    sheet_updated_at TEXT NOT NULL DEFAULT '',
    created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, source_key)
);

INSERT INTO words_new (
    id, user_id, source_key, term, phonetic, part_of_speech, cefr_level, category,
    meaning_vi, example_en, example_vi, scenario_json, tiles_json, note_vi,
    sheet_row_num, sheet_updated_at, created_at, updated_at
)
SELECT
    id, 1, source_key, term, phonetic, part_of_speech, cefr_level, category,
    meaning_vi, example_en, example_vi, scenario_json, tiles_json, note_vi,
    sheet_row_num, sheet_updated_at, created_at, updated_at
FROM words;

DROP TABLE words;
ALTER TABLE words_new RENAME TO words;
CREATE INDEX IF NOT EXISTS idx_words_user_id ON words (user_id);

-- Scope sessions by user_id
ALTER TABLE sessions ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_sessions_user_date_status ON sessions (user_id, local_date, status);

-- Rebuild daily_stats with composite PRIMARY KEY (user_id, local_date)
CREATE TABLE daily_stats_new (
    user_id                INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE,
    local_date             TEXT NOT NULL,
    sprints_completed      INTEGER NOT NULL DEFAULT 0,
    words_reviewed         INTEGER NOT NULL DEFAULT 0,
    total_score            INTEGER NOT NULL DEFAULT 0,
    total_duration_seconds INTEGER NOT NULL DEFAULT 0,
    updated_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, local_date)
);

INSERT INTO daily_stats_new (
    user_id, local_date, sprints_completed, words_reviewed, total_score, total_duration_seconds, updated_at
)
SELECT
    1, local_date, sprints_completed, words_reviewed, total_score, total_duration_seconds, updated_at
FROM daily_stats;

DROP TABLE daily_stats;
ALTER TABLE daily_stats_new RENAME TO daily_stats;

-- Scope sync_runs by user_id
ALTER TABLE sync_runs ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_sync_runs_user_id ON sync_runs (user_id, id DESC);

-- Rebuild sync_state keyed by user_id
CREATE TABLE sync_state_new (
    user_id               INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    last_csv_hash         TEXT NOT NULL DEFAULT '',
    last_query_key        TEXT NOT NULL DEFAULT '',
    last_sheet_updated_at TEXT NOT NULL DEFAULT '',
    last_synced_row_count INTEGER NOT NULL DEFAULT 0,
    last_full_sync_at     DATETIME NOT NULL DEFAULT '',
    updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO sync_state_new (
    user_id, last_csv_hash, last_query_key, last_sheet_updated_at,
    last_synced_row_count, last_full_sync_at, updated_at
)
SELECT
    1, last_csv_hash, last_query_key, last_sheet_updated_at,
    last_synced_row_count, last_full_sync_at, updated_at
FROM sync_state;

DROP TABLE sync_state;
ALTER TABLE sync_state_new RENAME TO sync_state;
