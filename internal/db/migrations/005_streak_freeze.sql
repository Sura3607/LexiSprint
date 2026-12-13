-- 005_streak_freeze.sql
-- Adds automatic streak freeze balance, milestone tracking, settlement checkpoint,
-- and per-user frozen date records. Additive-only for safe tag rollback.

ALTER TABLE users ADD COLUMN streak_freezes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN last_freeze_milestone INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN last_streak_settled_date TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS streak_freeze_days (
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    local_date TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, local_date)
);
