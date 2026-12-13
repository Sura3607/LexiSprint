package db

import (
	"context"
	"database/sql"
	"fmt"
)

type rowQuerier interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
}

// StreakSettlementSnapshot holds the user and streak date history read inside a settlement transaction.
type StreakSettlementSnapshot struct {
	User           *User
	CompletedDates []string
	FrozenDates    []string
}

// StreakSettlementPlan describes the freeze state changes to persist at the end of a settlement transaction.
type StreakSettlementPlan struct {
	NewlyFrozenDates []string
	Freezes          int
	LastMilestone    int
	SettledThrough   string
	Changed          bool
}

func queryUserDates(ctx context.Context, q rowQuerier, query, label string, userID int64) ([]string, error) {
	rows, err := q.QueryContext(ctx, query, userID)
	if err != nil {
		return nil, fmt.Errorf("db: list %s: %w", label, err)
	}
	defer rows.Close()

	dates := make([]string, 0)
	for rows.Next() {
		var d string
		if err := rows.Scan(&d); err != nil {
			return nil, fmt.Errorf("db: scan %s: %w", label, err)
		}
		dates = append(dates, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("db: iterate %s: %w", label, err)
	}
	return dates, nil
}

func listFrozenDatesWith(ctx context.Context, q rowQuerier, userID int64) ([]string, error) {
	return queryUserDates(ctx, q, `
		SELECT local_date
		FROM streak_freeze_days
		WHERE user_id = ?
		ORDER BY local_date ASC`, "frozen dates", userID)
}

func listCompletedDatesWith(ctx context.Context, q rowQuerier, userID int64) ([]string, error) {
	return queryUserDates(ctx, q, `
		SELECT DISTINCT local_date
		FROM daily_stats
		WHERE user_id = ? AND sprints_completed > 0
		ORDER BY local_date ASC`, "completed dates", userID)
}

// ListFrozenDates returns all frozen local_date strings for the active user, ordered ascending.
func (s *Store) ListFrozenDates(ctx context.Context) ([]string, error) {
	return listFrozenDatesWith(ctx, s.db, UserIDFromContext(ctx))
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

func applyStreakFreezeSettlement(
	ctx context.Context,
	tx *sql.Tx,
	userID int64,
	settledThrough string,
	freezes, lastMilestone int,
	newlyFrozen []string,
) error {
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
	return nil
}

// SettleStreakFreezesTx atomically reads the user, completed dates, and frozen dates inside a
// single SQLite transaction, computes the settlement plan via settleFn, and persists any changes.
func (s *Store) SettleStreakFreezesTx(
	ctx context.Context,
	userID int64,
	settleFn func(StreakSettlementSnapshot) StreakSettlementPlan,
) (*User, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("db: settle streak freezes begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	user, err := scanUser(tx.QueryRowContext(ctx,
		`SELECT `+userSelectColumns+`
		FROM users
		WHERE id = ?`, userID,
	))
	if err != nil {
		return nil, err
	}

	completedDates, err := listCompletedDatesWith(ctx, tx, userID)
	if err != nil {
		return nil, err
	}
	frozenDates, err := listFrozenDatesWith(ctx, tx, userID)
	if err != nil {
		return nil, err
	}

	plan := settleFn(StreakSettlementSnapshot{
		User:           user,
		CompletedDates: completedDates,
		FrozenDates:    frozenDates,
	})
	if plan.Changed ||
		len(plan.NewlyFrozenDates) > 0 ||
		plan.Freezes != user.StreakFreezes ||
		plan.LastMilestone != user.LastFreezeMilestone ||
		plan.SettledThrough != user.LastStreakSettledDate {
		if err := applyStreakFreezeSettlement(
			ctx,
			tx,
			userID,
			plan.SettledThrough,
			plan.Freezes,
			plan.LastMilestone,
			plan.NewlyFrozenDates,
		); err != nil {
			return nil, err
		}
		user.StreakFreezes = plan.Freezes
		user.LastFreezeMilestone = plan.LastMilestone
		user.LastStreakSettledDate = plan.SettledThrough
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("db: commit settle streak freezes tx: %w", err)
	}
	return user, nil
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

	if err := applyStreakFreezeSettlement(ctx, tx, userID, settledThrough, freezes, lastMilestone, newlyFrozen); err != nil {
		return err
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
