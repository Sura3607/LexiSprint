package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

const wordWithSRSSelectColumns = `
	w.id, w.source_key, w.term, w.phonetic, w.part_of_speech, w.cefr_level, w.category,
	w.meaning_vi, w.example_en, w.example_vi, w.scenario_json, w.tiles_json, w.note_vi,
	COALESCE(w.sheet_row_num, 0), w.sheet_updated_at, w.created_at, w.updated_at,
	s.word_id, s.box, s.next_review_at, COALESCE(s.last_reviewed_at, ''),
	s.correct_count, s.mistake_count, s.updated_at`

type rowScanner interface {
	Scan(dest ...any) error
}

func scanWordWithSRS(sc rowScanner) (WordWithSRS, error) {
	var item WordWithSRS
	err := sc.Scan(
		&item.ID, &item.SourceKey, &item.Term, &item.Phonetic, &item.PartOfSpeech, &item.CEFRLevel, &item.Category,
		&item.MeaningVI, &item.ExampleEN, &item.ExampleVI, &item.ScenarioJSON, &item.TilesJSON, &item.NoteVI,
		&item.SheetRowNum, &item.SheetUpdatedAt, &item.CreatedAt, &item.UpdatedAt,
		&item.SRS.WordID, &item.SRS.Box, &item.SRS.NextReviewAt, &item.SRS.LastReviewedAt,
		&item.SRS.CorrectCount, &item.SRS.MistakeCount, &item.SRS.UpdatedAt,
	)
	return item, err
}

func normalizeWordDefaults(w Word) Word {
	if w.CEFRLevel == "" {
		w.CEFRLevel = "B2"
	}
	if w.Category == "" {
		w.Category = "general"
	}
	return w
}

func wordMetadataEqual(a, b Word) bool {
	return a.Term == b.Term &&
		a.Phonetic == b.Phonetic &&
		a.PartOfSpeech == b.PartOfSpeech &&
		a.CEFRLevel == b.CEFRLevel &&
		a.Category == b.Category &&
		a.MeaningVI == b.MeaningVI &&
		a.ExampleEN == b.ExampleEN &&
		a.ExampleVI == b.ExampleVI &&
		a.ScenarioJSON == b.ScenarioJSON &&
		a.TilesJSON == b.TilesJSON &&
		a.NoteVI == b.NoteVI &&
		a.SheetRowNum == b.SheetRowNum &&
		a.SheetUpdatedAt == b.SheetUpdatedAt
}

// UpsertWord inserts a new word + initial SRS state (box=0, next_review_at=todayLocal)
// or updates metadata of an existing word by source_key without mutating srs_state.
func (s *Store) UpsertWord(ctx context.Context, w Word, todayLocal string) (wordID int64, outcome UpsertOutcome, err error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, "", fmt.Errorf("db: upsert word begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	id, outcome, err := upsertWordTx(ctx, tx, w, todayLocal)
	if err != nil {
		return 0, "", err
	}
	if outcome != UpsertUnchanged {
		if err := tx.Commit(); err != nil {
			return 0, "", fmt.Errorf("db: commit word upsert: %w", err)
		}
	}
	return id, outcome, nil
}

// UpsertWordsBatch upserts all provided words inside a single SQLite transaction.
// It returns counts of inserted, updated, and unchanged words.
func (s *Store) UpsertWordsBatch(ctx context.Context, words []Word, todayLocal string) (inserted, updated, unchanged int, err error) {
	if len(words) == 0 {
		return 0, 0, 0, nil
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, 0, 0, fmt.Errorf("db: upsert words batch begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	for _, w := range words {
		_, outcome, err := upsertWordTx(ctx, tx, w, todayLocal)
		if err != nil {
			return 0, 0, 0, err
		}
		switch outcome {
		case UpsertInserted:
			inserted++
		case UpsertUpdated:
			updated++
		case UpsertUnchanged:
			unchanged++
		}
	}

	if inserted > 0 || updated > 0 {
		if err := tx.Commit(); err != nil {
			return 0, 0, 0, fmt.Errorf("db: commit words batch: %w", err)
		}
	}
	return inserted, updated, unchanged, nil
}

func upsertWordTx(ctx context.Context, tx *sql.Tx, w Word, todayLocal string) (wordID int64, outcome UpsertOutcome, err error) {
	if strings.TrimSpace(w.SourceKey) == "" {
		return 0, "", errors.New("db: upsert word: empty source_key")
	}
	w = normalizeWordDefaults(w)
	userID := UserIDFromContext(ctx)

	var existing Word
	err = tx.QueryRowContext(ctx, `
		SELECT id, term, phonetic, part_of_speech, cefr_level, category,
		       meaning_vi, example_en, example_vi, scenario_json, tiles_json, note_vi,
		       COALESCE(sheet_row_num, 0), sheet_updated_at
		FROM words
		WHERE user_id = ? AND source_key = ?`, userID, w.SourceKey).Scan(
		&existing.ID, &existing.Term, &existing.Phonetic, &existing.PartOfSpeech, &existing.CEFRLevel, &existing.Category,
		&existing.MeaningVI, &existing.ExampleEN, &existing.ExampleVI, &existing.ScenarioJSON, &existing.TilesJSON, &existing.NoteVI,
		&existing.SheetRowNum, &existing.SheetUpdatedAt,
	)

	if errors.Is(err, sql.ErrNoRows) {
		if strings.TrimSpace(todayLocal) == "" {
			return 0, "", errors.New("db: upsert word: empty todayLocal for new word")
		}
		res, err := tx.ExecContext(ctx, `
			INSERT INTO words (
				user_id, source_key, term, phonetic, part_of_speech, cefr_level, category,
				meaning_vi, example_en, example_vi, scenario_json, tiles_json, note_vi, sheet_row_num, sheet_updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULLIF(?, 0), ?)`,
			userID, w.SourceKey, w.Term, w.Phonetic, w.PartOfSpeech, w.CEFRLevel, w.Category,
			w.MeaningVI, w.ExampleEN, w.ExampleVI, w.ScenarioJSON, w.TilesJSON, w.NoteVI, w.SheetRowNum, w.SheetUpdatedAt,
		)
		if err != nil {
			return 0, "", fmt.Errorf("db: insert word: %w", err)
		}
		id, err := res.LastInsertId()
		if err != nil {
			return 0, "", fmt.Errorf("db: insert word last id: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO srs_state (word_id, box, next_review_at)
			VALUES (?, 0, ?)`, id, todayLocal,
		); err != nil {
			return 0, "", fmt.Errorf("db: insert initial srs_state: %w", err)
		}
		return id, UpsertInserted, nil
	}
	if err != nil {
		return 0, "", fmt.Errorf("db: query existing word: %w", err)
	}

	// Preserve existing sheet_row_num when an incremental query does not supply absolute row numbers.
	if w.SheetRowNum == 0 {
		w.SheetRowNum = existing.SheetRowNum
	}

	if wordMetadataEqual(existing, w) {
		return existing.ID, UpsertUnchanged, nil
	}

	if _, err := tx.ExecContext(ctx, `
		UPDATE words
		SET term = ?, phonetic = ?, part_of_speech = ?, cefr_level = ?, category = ?,
		    meaning_vi = ?, example_en = ?, example_vi = ?, scenario_json = ?, tiles_json = ?, note_vi = ?,
		    sheet_row_num = NULLIF(?, 0), sheet_updated_at = ?, updated_at = CURRENT_TIMESTAMP
		WHERE id = ? AND user_id = ?`,
		w.Term, w.Phonetic, w.PartOfSpeech, w.CEFRLevel, w.Category,
		w.MeaningVI, w.ExampleEN, w.ExampleVI, w.ScenarioJSON, w.TilesJSON, w.NoteVI,
		w.SheetRowNum, w.SheetUpdatedAt, existing.ID, userID,
	); err != nil {
		return 0, "", fmt.Errorf("db: update word: %w", err)
	}
	return existing.ID, UpsertUpdated, nil
}

// GetWordByID returns a single word joined with its SRS state, or sql.ErrNoRows if missing.
func (s *Store) GetWordByID(ctx context.Context, id int64) (*WordWithSRS, error) {
	userID := UserIDFromContext(ctx)
	row := s.db.QueryRowContext(ctx,
		`SELECT `+wordWithSRSSelectColumns+`
		FROM words w
		JOIN srs_state s ON s.word_id = w.id
		WHERE w.id = ? AND w.user_id = ?`, id, userID,
	)
	item, err := scanWordWithSRS(row)
	if err != nil {
		return nil, err
	}
	return &item, nil
}

// ListWords returns paginated words matching f and the total matching row count before pagination.
func (s *Store) ListWords(ctx context.Context, f WordFilter) ([]WordWithSRS, int, error) {
	userID := UserIDFromContext(ctx)
	where := []string{"w.user_id = ?"}
	args := []any{userID}

	if f.Box != nil {
		where = append(where, "s.box = ?")
		args = append(args, *f.Box)
	}
	if cat := strings.TrimSpace(f.Category); cat != "" {
		where = append(where, "LOWER(w.category) = LOWER(?)")
		args = append(args, cat)
	}
	if q := strings.TrimSpace(f.Query); q != "" {
		pattern := escapeLikePattern(q)
		where = append(where, `(LOWER(w.term) LIKE ? ESCAPE '\' OR LOWER(w.meaning_vi) LIKE ? ESCAPE '\')`)
		args = append(args, pattern, pattern)
	}

	whereClause := strings.Join(where, " AND ")

	var total int
	countQuery := `SELECT COUNT(*) FROM words w JOIN srs_state s ON s.word_id = w.id WHERE ` + whereClause
	if err := s.db.QueryRowContext(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("db: count words: %w", err)
	}

	limit := f.Limit
	if limit <= 0 {
		limit = 50
	}
	offset := f.Offset
	if offset < 0 {
		offset = 0
	}

	listQuery := `SELECT ` + wordWithSRSSelectColumns + `
		FROM words w
		JOIN srs_state s ON s.word_id = w.id
		WHERE ` + whereClause + `
		ORDER BY w.id ASC
		LIMIT ? OFFSET ?`
	listArgs := append(append([]any{}, args...), limit, offset)

	items, err := s.queryWordsWithSRS(ctx, listQuery, listArgs...)
	if err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

// ListAllWordsWithSRS returns every word joined with its SRS state for the active user, ordered by word ID.
func (s *Store) ListAllWordsWithSRS(ctx context.Context) ([]WordWithSRS, error) {
	userID := UserIDFromContext(ctx)
	return s.queryWordsWithSRS(ctx,
		`SELECT `+wordWithSRSSelectColumns+`
		FROM words w
		JOIN srs_state s ON s.word_id = w.id
		WHERE w.user_id = ?
		ORDER BY w.id ASC`,
		userID,
	)
}

func (s *Store) queryWordsWithSRS(ctx context.Context, query string, args ...any) ([]WordWithSRS, error) {
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("db: query words: %w", err)
	}
	defer rows.Close()

	items := make([]WordWithSRS, 0)
	for rows.Next() {
		item, err := scanWordWithSRS(rows)
		if err != nil {
			return nil, fmt.Errorf("db: scan word row: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("db: iterate word rows: %w", err)
	}
	return items, nil
}

// GetStatsSummary computes due counts, box distribution, daily completion, completed dates, and last sync status.
func (s *Store) GetStatsSummary(ctx context.Context, todayLocal string) (StatsSummary, error) {
	userID := UserIDFromContext(ctx)
	summary := StatsSummary{
		BoxDistribution: map[int]int{0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0},
		CompletedDates:  make([]string, 0),
		FrozenDates:     make([]string, 0),
	}

	if err := s.db.QueryRowContext(ctx, `
		SELECT
			COALESCE(SUM(CASE WHEN s.box = 0 THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN s.box IN (1, 2) AND s.next_review_at <= ? THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN s.box >= 3 AND s.next_review_at <= ? THEN 1 ELSE 0 END), 0),
			COUNT(*)
		FROM srs_state s
		JOIN words w ON w.id = s.word_id
		WHERE w.user_id = ?`, todayLocal, todayLocal, userID,
	).Scan(
		&summary.DueCounts.New,
		&summary.DueCounts.Unmastered,
		&summary.DueCounts.RetentionCheck,
		&summary.DueCounts.TotalWords,
	); err != nil {
		return StatsSummary{}, fmt.Errorf("db: query due counts: %w", err)
	}

	rows, err := s.db.QueryContext(ctx, `
		SELECT s.box, COUNT(*)
		FROM srs_state s
		JOIN words w ON w.id = s.word_id
		WHERE w.user_id = ?
		GROUP BY s.box`, userID)
	if err != nil {
		return StatsSummary{}, fmt.Errorf("db: query box distribution: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var box, count int
		if err := rows.Scan(&box, &count); err != nil {
			return StatsSummary{}, fmt.Errorf("db: scan box distribution: %w", err)
		}
		summary.BoxDistribution[box] = count
	}
	if err := rows.Err(); err != nil {
		return StatsSummary{}, fmt.Errorf("db: iterate box distribution: %w", err)
	}

	var completedInt int
	if err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM daily_stats WHERE user_id = ? AND local_date = ? AND sprints_completed > 0)`,
		userID, todayLocal,
	).Scan(&completedInt); err != nil {
		return StatsSummary{}, fmt.Errorf("db: query completed_today: %w", err)
	}
	summary.CompletedToday = completedInt == 1

	dates, err := s.ListCompletedDates(ctx)
	if err != nil {
		return StatsSummary{}, err
	}
	summary.CompletedDates = dates

	frozenDates, err := s.ListFrozenDates(ctx)
	if err != nil {
		return StatsSummary{}, err
	}
	summary.FrozenDates = frozenDates

	lastSync, err := s.GetLastSyncRun(ctx)
	if err != nil {
		return StatsSummary{}, err
	}
	summary.LastSync = lastSync

	return summary, nil
}

// GetSyncState returns the persisted sync checkpoint for the active user, or a zero SyncState if none exists yet.
func (s *Store) GetSyncState(ctx context.Context) (SyncState, error) {
	userID := UserIDFromContext(ctx)
	var st SyncState
	err := s.db.QueryRowContext(ctx, `
		SELECT last_csv_hash, last_query_key, last_sheet_updated_at, last_synced_row_count, last_full_sync_at
		FROM sync_state
		WHERE user_id = ?`, userID,
	).Scan(
		&st.LastCSVHash,
		&st.LastQueryKey,
		&st.LastSheetUpdatedAt,
		&st.LastSyncedRowCount,
		&st.LastFullSyncAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return SyncState{}, nil
	}
	if err != nil {
		return SyncState{}, fmt.Errorf("db: get sync state: %w", err)
	}
	return st, nil
}

// SaveSyncState persists the sync checkpoint row for the active user.
func (s *Store) SaveSyncState(ctx context.Context, st SyncState) error {
	userID := UserIDFromContext(ctx)
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO sync_state (
			user_id, last_csv_hash, last_query_key, last_sheet_updated_at, last_synced_row_count, last_full_sync_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
		ON CONFLICT(user_id) DO UPDATE SET
			last_csv_hash = excluded.last_csv_hash,
			last_query_key = excluded.last_query_key,
			last_sheet_updated_at = excluded.last_sheet_updated_at,
			last_synced_row_count = excluded.last_synced_row_count,
			last_full_sync_at = excluded.last_full_sync_at,
			updated_at = CURRENT_TIMESTAMP`,
		userID,
		st.LastCSVHash,
		st.LastQueryKey,
		st.LastSheetUpdatedAt,
		st.LastSyncedRowCount,
		st.LastFullSyncAt,
	)
	if err != nil {
		return fmt.Errorf("db: save sync state: %w", err)
	}
	return nil
}

func escapeLikePattern(s string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return "%" + r.Replace(strings.ToLower(s)) + "%"
}
