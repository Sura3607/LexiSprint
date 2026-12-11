-- 002_sync_optimization.sql
-- Adds sheet_updated_at metadata on words and singleton sync_state checkpointing
-- for SHA-256 hash skipping and incremental gviz/tq syncs.

ALTER TABLE words ADD COLUMN sheet_updated_at TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS sync_state (
    id                    INTEGER PRIMARY KEY CHECK (id = 1),
    last_csv_hash         TEXT NOT NULL DEFAULT '',
    last_query_key        TEXT NOT NULL DEFAULT '',
    last_sheet_updated_at TEXT NOT NULL DEFAULT '',
    last_synced_row_count INTEGER NOT NULL DEFAULT 0,
    last_full_sync_at     DATETIME NOT NULL DEFAULT '',
    updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
