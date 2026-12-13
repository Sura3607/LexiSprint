-- 004_daily_sprint_pace.sql
-- Adds configurable daily sprint pace preference per user (low | medium | high).

ALTER TABLE users ADD COLUMN daily_pace TEXT NOT NULL DEFAULT 'medium';
