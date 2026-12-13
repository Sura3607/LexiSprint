package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

const sessionSelectColumns = `
	id, local_date, status, payload_json,
	total_questions, correct_count, mistake_count, score, duration_seconds,
	started_at, COALESCE(completed_at, '')`

func scanSession(sc rowScanner) (*Session, error) {
	var sess Session
	err := sc.Scan(
		&sess.ID, &sess.LocalDate, &sess.Status, &sess.PayloadJSON,
		&sess.TotalQuestions, &sess.CorrectCount, &sess.MistakeCount, &sess.Score, &sess.DurationSeconds,
		&sess.StartedAt, &sess.CompletedAt,
	)
	if err != nil {
		return nil, err
	}
	return &sess, nil
}

// CreateSession inserts a new sprint session row for the active user.
func (s *Store) CreateSession(ctx context.Context, sess Session) error {
	if sess.Status == "" {
		sess.Status = SessionInProgress
	}
	userID := UserIDFromContext(ctx)
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO sessions (
			id, user_id, local_date, status, payload_json,
			total_questions, correct_count, mistake_count, score, duration_seconds
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		sess.ID, userID, sess.LocalDate, sess.Status, sess.PayloadJSON,
		sess.TotalQuestions, sess.CorrectCount, sess.MistakeCount, sess.Score, sess.DurationSeconds,
	)
	if err != nil {
		return fmt.Errorf("db: create session: %w", err)
	}
	return nil
}

// GetActiveSession returns the latest in_progress session for localDate and active user, or nil if none exists.
func (s *Store) GetActiveSession(ctx context.Context, localDate string) (*Session, error) {
	userID := UserIDFromContext(ctx)
	row := s.db.QueryRowContext(ctx,
		`SELECT `+sessionSelectColumns+`
		FROM sessions
		WHERE user_id = ? AND local_date = ? AND status = ?
		ORDER BY started_at DESC, rowid DESC
		LIMIT 1`, userID, localDate, SessionInProgress,
	)
	sess, err := scanSession(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("db: get active session: %w", err)
	}
	return sess, nil
}

// GetSession returns the session by ID scoped to the active user, or sql.ErrNoRows if missing.
func (s *Store) GetSession(ctx context.Context, id string) (*Session, error) {
	userID := UserIDFromContext(ctx)
	row := s.db.QueryRowContext(ctx,
		`SELECT `+sessionSelectColumns+`
		FROM sessions
		WHERE id = ? AND user_id = ?`, id, userID,
	)
	return scanSession(row)
}

// AbandonActiveSessions marks all in_progress sessions for localDate and active user as abandoned.
func (s *Store) AbandonActiveSessions(ctx context.Context, localDate string) error {
	userID := UserIDFromContext(ctx)
	if _, err := s.db.ExecContext(ctx, `
		UPDATE sessions
		SET status = ?
		WHERE user_id = ? AND local_date = ? AND status = ?`,
		SessionAbandoned, userID, localDate, SessionInProgress,
	); err != nil {
		return fmt.Errorf("db: abandon active sessions: %w", err)
	}
	return nil
}

// InsertReviewLog appends a graded answer record to review_logs.
func (s *Store) InsertReviewLog(ctx context.Context, log ReviewLog) error {
	isCorrect := 0
	if log.IsCorrect {
		isCorrect = 1
	}
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO review_logs (session_id, word_id, round, question_type, is_correct, response_ms)
		VALUES (?, ?, ?, ?, ?, ?)`,
		log.SessionID, log.WordID, log.Round, log.QuestionType, isCorrect, log.ResponseMS,
	)
	if err != nil {
		return fmt.Errorf("db: insert review log: %w", err)
	}
	return nil
}

// ListSessionReviewLogs returns all review logs for a session ordered chronologically.
func (s *Store) ListSessionReviewLogs(ctx context.Context, sessionID string) ([]ReviewLog, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, session_id, word_id, round, question_type, is_correct, response_ms, created_at
		FROM review_logs
		WHERE session_id = ?
		ORDER BY id ASC`, sessionID,
	)
	if err != nil {
		return nil, fmt.Errorf("db: list review logs: %w", err)
	}
	defer rows.Close()

	logs := make([]ReviewLog, 0)
	for rows.Next() {
		var l ReviewLog
		var isCorrectInt int
		if err := rows.Scan(
			&l.ID, &l.SessionID, &l.WordID, &l.Round, &l.QuestionType, &isCorrectInt, &l.ResponseMS, &l.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("db: scan review log: %w", err)
		}
		l.IsCorrect = isCorrectInt == 1
		logs = append(logs, l)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("db: iterate review logs: %w", err)
	}
	return logs, nil
}

// CompleteSessionTx atomically transitions an in_progress session to completed,
// updates each word's SRS state, and upserts daily_stats for localDate.
func (s *Store) CompleteSessionTx(
	ctx context.Context,
	sessionID string,
	stats SessionCompletion,
	srsUpdates []SRSState,
	localDate string,
) error {
	return s.CompleteSessionWithFreezeTx(ctx, sessionID, stats, srsUpdates, localDate, nil)
}

// CompleteSessionWithFreezeTx atomically transitions an in_progress session to completed,
// updates each word's SRS state, upserts daily_stats for localDate, and optionally persists
// updated streak freeze balance/milestone state for the active user in the same transaction.
func (s *Store) CompleteSessionWithFreezeTx(
	ctx context.Context,
	sessionID string,
	stats SessionCompletion,
	srsUpdates []SRSState,
	localDate string,
	freezeUpdate *FreezeStateUpdate,
) error {
	userID := UserIDFromContext(ctx)
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("db: complete session begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	res, err := tx.ExecContext(ctx, `
		UPDATE sessions
		SET status = ?,
		    total_questions = ?,
		    correct_count = ?,
		    mistake_count = ?,
		    score = ?,
		    duration_seconds = ?,
		    completed_at = CURRENT_TIMESTAMP
		WHERE id = ? AND user_id = ? AND status = ?`,
		SessionCompleted,
		stats.TotalQuestions,
		stats.CorrectCount,
		stats.MistakeCount,
		stats.Score,
		stats.DurationSeconds,
		sessionID,
		userID,
		SessionInProgress,
	)
	if err != nil {
		return fmt.Errorf("db: update session completed: %w", err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("db: session rows affected: %w", err)
	}
	if affected == 0 {
		var status string
		err := tx.QueryRowContext(ctx, `SELECT status FROM sessions WHERE id = ? AND user_id = ?`, sessionID, userID).Scan(&status)
		if errors.Is(err, sql.ErrNoRows) {
			return sql.ErrNoRows
		}
		if err != nil {
			return fmt.Errorf("db: check existing session status: %w", err)
		}
		return ErrSessionAlreadyCompleted
	}

	for _, u := range srsUpdates {
		res, err := tx.ExecContext(ctx, `
			UPDATE srs_state
			SET box = ?,
			    next_review_at = ?,
			    last_reviewed_at = CURRENT_TIMESTAMP,
			    correct_count = ?,
			    mistake_count = ?,
			    updated_at = CURRENT_TIMESTAMP
			WHERE word_id = ?`,
			u.Box, u.NextReviewAt, u.CorrectCount, u.MistakeCount, u.WordID,
		)
		if err != nil {
			return fmt.Errorf("db: update srs_state for word %d: %w", u.WordID, err)
		}
		srsAffected, err := res.RowsAffected()
		if err != nil {
			return fmt.Errorf("db: srs_state rows affected for word %d: %w", u.WordID, err)
		}
		if srsAffected == 0 {
			return fmt.Errorf("db: srs_state not found for word_id %d", u.WordID)
		}
	}

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO daily_stats (
			user_id, local_date, sprints_completed, words_reviewed, total_score, total_duration_seconds, updated_at
		) VALUES (?, ?, 1, ?, ?, ?, CURRENT_TIMESTAMP)
		ON CONFLICT(user_id, local_date) DO UPDATE SET
			sprints_completed = daily_stats.sprints_completed + 1,
			words_reviewed = daily_stats.words_reviewed + excluded.words_reviewed,
			total_score = daily_stats.total_score + excluded.total_score,
			total_duration_seconds = daily_stats.total_duration_seconds + excluded.total_duration_seconds,
			updated_at = CURRENT_TIMESTAMP`,
		userID, localDate, len(srsUpdates), stats.Score, stats.DurationSeconds,
	); err != nil {
		return fmt.Errorf("db: upsert daily_stats: %w", err)
	}

	if freezeUpdate != nil {
		uRes, err := tx.ExecContext(ctx, `
			UPDATE users
			SET streak_freezes = ?,
			    last_freeze_milestone = ?,
			    updated_at = CURRENT_TIMESTAMP
			WHERE id = ?`,
			freezeUpdate.Freezes, freezeUpdate.LastMilestone, userID,
		)
		if err != nil {
			return fmt.Errorf("db: update user freeze state: %w", err)
		}
		uAffected, err := uRes.RowsAffected()
		if err != nil {
			return fmt.Errorf("db: user freeze state rows affected: %w", err)
		}
		if uAffected == 0 {
			return sql.ErrNoRows
		}
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("db: commit complete session tx: %w", err)
	}
	return nil
}

// ListCompletedDates returns distinct local_date values from daily_stats for the active user with at least one completed sprint, ordered ascending.
func (s *Store) ListCompletedDates(ctx context.Context) ([]string, error) {
	return listCompletedDatesWith(ctx, s.db, UserIDFromContext(ctx))
}

// RecordSyncRun inserts an audit entry into sync_runs for the active user.
func (s *Store) RecordSyncRun(ctx context.Context, run SyncRun) error {
	userID := UserIDFromContext(ctx)
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO sync_runs (
			user_id, status, rows_read, rows_inserted, rows_updated, rows_skipped, error_message,
			started_at, finished_at
		) VALUES (
			?, ?, ?, ?, ?, ?, ?,
			COALESCE(NULLIF(?, ''), CURRENT_TIMESTAMP),
			COALESCE(NULLIF(?, ''), CURRENT_TIMESTAMP)
		)`,
		userID, run.Status, run.RowsRead, run.RowsInserted, run.RowsUpdated, run.RowsSkipped, run.ErrorMessage,
		run.StartedAt, run.FinishedAt,
	)
	if err != nil {
		return fmt.Errorf("db: record sync run: %w", err)
	}
	return nil
}

// GetLastSyncRun returns the most recent sync_runs entry for the active user by id, or nil if none exist.
func (s *Store) GetLastSyncRun(ctx context.Context) (*SyncRun, error) {
	userID := UserIDFromContext(ctx)
	var run SyncRun
	err := s.db.QueryRowContext(ctx, `
		SELECT id, status, rows_read, rows_inserted, rows_updated, rows_skipped,
		       error_message, started_at, COALESCE(finished_at, '')
		FROM sync_runs
		WHERE user_id = ?
		ORDER BY id DESC
		LIMIT 1`, userID,
	).Scan(
		&run.ID, &run.Status, &run.RowsRead, &run.RowsInserted, &run.RowsUpdated, &run.RowsSkipped,
		&run.ErrorMessage, &run.StartedAt, &run.FinishedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("db: get last sync run: %w", err)
	}
	return &run, nil
}
