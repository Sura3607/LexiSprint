package db

import (
	"context"
	"database/sql"
	"fmt"
)

// ListFrozenDates returns all frozen local_date strings for the active user, ordered ascending.
func (s *Store) ListFrozenDates(ctx context.Context) ([]string, error) {
	userID := UserIDFromContext(ctx)
	rows, err := s.db.QueryContext(ctx, `
		SELECT local_date
		FROM streak_freeze_days
		WHERE user_id = ?
		ORDER BY local_date ASC`, userID,
	)
	if err != nil {
		return nil, fmt.Errorf("db: list frozen dates: %w", err)
	}
	defer rows.Close()

	dates := make([]string, 0)
	for rows.Next() {
		var d string
		if err := rows.Scan(&d); err != nil {
			return nil, fmt.Errorf("db: scan frozen date: %w", err)
		}
		dates = append(dates, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("db: iterate frozen dates: %w", err)
	}
	return dates, nil
}

// ListAllUserIDs returns all user IDs ordered ascending.
func (s *Store) ListAllUserIDs(ctx context.Context) ([]int64, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id FROM users ORDER BY id ASC`)
	if err != nil {
		return nil, fmt.Errorf("db: list all user ids: %w", err)
	}
	defer rows.Close()

	ids := make([]int64, 0)
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("db: scan user id: %w", err)
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("db: iterate user ids: %w", err)
	}
	return ids, nil
}

// ApplyStreakFreezeSettlementTx atomically records newly frozen dates and updates the
// user's freeze balance, milestone, and settlement checkpoint.
func (s *Store) ApplyStreakFreezeSettlementTx(
	ctx context.Context,
	userID int64,
	settledThrough string,
	freezes, lastMilestone int,
	newlyFrozen []string,
) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("db: apply streak freeze settlement begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	for _, d := range newlyFrozen {
		if _, err := tx.ExecContext(ctx, `
			INSERT OR IGNORE INTO streak_freeze_days (user_id, local_date)
			VALUES (?, ?)`, userID, d,
		); err != nil {
			return fmt.Errorf("db: insert frozen date %q: %w", d, err)
		}
	}

	res, err := tx.ExecContext(ctx, `
		UPDATE users
		SET streak_freezes = ?,
		    last_freeze_milestone = ?,
		    last_streak_settled_date = ?,
		    updated_at = CURRENT_TIMESTAMP
		WHERE id = ?`,
		freezes, lastMilestone, settledThrough, userID,
	)
	if err != nil {
		return fmt.Errorf("db: update user streak settlement: %w", err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("db: user settlement rows affected: %w", err)
	}
	if affected == 0 {
		return sql.ErrNoRows
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("db: commit streak freeze settlement tx: %w", err)
	}
	return nil
}

// UpdateUserFreezeState updates a user's freeze balance and last awarded milestone.
func (s *Store) UpdateUserFreezeState(ctx context.Context, userID int64, freezes, lastMilestone int) error {
	res, err := s.db.ExecContext(ctx, `
		UPDATE users
		SET streak_freezes = ?,
		    last_freeze_milestone = ?,
		    updated_at = CURRENT_TIMESTAMP
		WHERE id = ?`,
		freezes, lastMilestone, userID,
	)
	if err != nil {
		return fmt.Errorf("db: update user freeze state: %w", err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("db: user freeze state rows affected: %w", err)
	}
	if affected == 0 {
		return sql.ErrNoRows
	}
	return nil
}
