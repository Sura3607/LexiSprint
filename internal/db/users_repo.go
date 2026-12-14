package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

const userSelectColumns = `
	id, google_sub, email, name, avatar_url, sheet_url, sheet_tab, daily_pace,
	streak_freezes, last_freeze_milestone, last_streak_settled_date,
	created_at, updated_at`

func scanUser(sc rowScanner) (*User, error) {
	var u User
	err := sc.Scan(
		&u.ID, &u.GoogleSub, &u.Email, &u.Name, &u.AvatarURL,
		&u.SheetURL, &u.SheetTab, &u.DailyPace,
		&u.StreakFreezes, &u.LastFreezeMilestone, &u.LastStreakSettledDate,
		&u.CreatedAt, &u.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

// DefaultLocalUserID is the seeded local user used when Google OAuth is disabled.
const DefaultLocalUserID int64 = 1

type userIDContextKey struct{}

// WithUserID attaches an authenticated user's database ID to ctx.
func WithUserID(ctx context.Context, userID int64) context.Context {
	if userID <= 0 {
		userID = DefaultLocalUserID
	}
	return context.WithValue(ctx, userIDContextKey{}, userID)
}

// UserIDFromContext extracts the active user ID from ctx, defaulting to DefaultLocalUserID.
func UserIDFromContext(ctx context.Context) int64 {
	if ctx == nil {
		return DefaultLocalUserID
	}
	if id, ok := ctx.Value(userIDContextKey{}).(int64); ok && id > 0 {
		return id
	}
	return DefaultLocalUserID
}

// UpsertGoogleUser creates or updates a user row identified by google_sub and returns the full record.
func (s *Store) UpsertGoogleUser(ctx context.Context, sub, email, name, avatarURL string) (*User, error) {
	sub = strings.TrimSpace(sub)
	if sub == "" {
		return nil, errors.New("db: upsert google user: empty google_sub")
	}
	email = strings.TrimSpace(email)
	name = strings.TrimSpace(name)
	avatarURL = strings.TrimSpace(avatarURL)

	_, err := s.db.ExecContext(ctx, `
		INSERT INTO users (google_sub, email, name, avatar_url, sheet_url, sheet_tab)
		VALUES (?, ?, ?, ?, '', 'Inbox')
		ON CONFLICT(google_sub) DO UPDATE SET
			email = excluded.email,
			name = excluded.name,
			avatar_url = excluded.avatar_url,
			updated_at = CURRENT_TIMESTAMP`,
		sub, email, name, avatarURL,
	)
	if err != nil {
		return nil, fmt.Errorf("db: upsert google user: %w", err)
	}
	return s.GetUserByGoogleSub(ctx, sub)
}

// GetUserByID returns a user by primary key, or sql.ErrNoRows if missing.
func (s *Store) GetUserByID(ctx context.Context, id int64) (*User, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT `+userSelectColumns+`
		FROM users
		WHERE id = ?`, id,
	)
	return scanUser(row)
}

// GetUserByGoogleSub returns a user by Google subject ID, or sql.ErrNoRows if missing.
func (s *Store) GetUserByGoogleSub(ctx context.Context, sub string) (*User, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT `+userSelectColumns+`
		FROM users
		WHERE google_sub = ?`, strings.TrimSpace(sub),
	)
	return scanUser(row)
}

// UpdateUserDailyPace persists the user's daily_pace preference without modifying sheet settings or sync_state.
func (s *Store) UpdateUserDailyPace(ctx context.Context, userID int64, pace string) error {
	res, err := s.db.ExecContext(ctx, `
		UPDATE users
		SET daily_pace = ?, updated_at = CURRENT_TIMESTAMP
		WHERE id = ?`,
		pace, userID,
	)
	if err != nil {
		return fmt.Errorf("db: update user daily pace: %w", err)
	}
	rows, err := res.RowsAffected()
	if err == nil && rows == 0 {
		return sql.ErrNoRows
	}
	return nil
}

// UpdateUserSheetSettings updates a user's Google Sheet URL and tab name, and resets
// their sync_state checkpoint when the source changes so the next sync performs a full pull.
func (s *Store) UpdateUserSheetSettings(ctx context.Context, userID int64, sheetURL, sheetTab string) (*User, error) {
	sheetURL = strings.TrimSpace(sheetURL)
	sheetTab = strings.TrimSpace(sheetTab)
	if sheetTab == "" {
		sheetTab = "Inbox"
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("db: update user sheet settings begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	var prevURL, prevTab string
	if err := tx.QueryRowContext(ctx, `SELECT sheet_url, sheet_tab FROM users WHERE id = ?`, userID).Scan(&prevURL, &prevTab); err != nil {
		return nil, err
	}

	if _, err := tx.ExecContext(ctx, `
		UPDATE users
		SET sheet_url = ?, sheet_tab = ?, updated_at = CURRENT_TIMESTAMP
		WHERE id = ?`,
		sheetURL, sheetTab, userID,
	); err != nil {
		return nil, fmt.Errorf("db: update user sheet settings: %w", err)
	}

	if prevURL != sheetURL || prevTab != sheetTab {
		if _, err := tx.ExecContext(ctx, `DELETE FROM sync_state WHERE user_id = ?`, userID); err != nil {
			return nil, fmt.Errorf("db: reset user sync_state: %w", err)
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("db: commit user sheet settings: %w", err)
	}
	return s.GetUserByID(ctx, userID)
}

// ListUsersWithSheetURL returns all users who have configured a non-empty sheet_url.
func (s *Store) ListUsersWithSheetURL(ctx context.Context) ([]User, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT `+userSelectColumns+`
		FROM users
		WHERE TRIM(sheet_url) <> ''
		ORDER BY id ASC`,
	)
	if err != nil {
		return nil, fmt.Errorf("db: list users with sheet url: %w", err)
	}
	defer rows.Close()

	users := make([]User, 0)
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, fmt.Errorf("db: scan user row: %w", err)
		}
		users = append(users, *u)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("db: iterate user rows: %w", err)
	}
	return users, nil
}
