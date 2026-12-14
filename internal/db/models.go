package db

import "errors"

// ErrSessionAlreadyCompleted is returned by CompleteSessionTx when the target
// session exists but is no longer in_progress.
var ErrSessionAlreadyCompleted = errors.New("session already completed")

// UpsertOutcome describes the result of UpsertWord.
type UpsertOutcome string

const (
	UpsertInserted  UpsertOutcome = "inserted"
	UpsertUpdated   UpsertOutcome = "updated"
	UpsertUnchanged UpsertOutcome = "unchanged"
)

const (
	SessionInProgress = "in_progress"
	SessionCompleted  = "completed"
	SessionAbandoned  = "abandoned"
)

// User represents a Google-authenticated (or default local) LexiSprint account.
type User struct {
	ID                    int64  `json:"id"`
	GoogleSub             string `json:"google_sub,omitempty"`
	Email                 string `json:"email"`
	Name                  string `json:"name"`
	AvatarURL             string `json:"avatar_url"`
	SheetURL              string `json:"sheet_url"`
	SheetTab              string `json:"sheet_tab"`
	DailyPace             string `json:"daily_pace"`
	StreakFreezes         int    `json:"streak_freezes"`
	LastFreezeMilestone   int    `json:"last_freeze_milestone"`
	LastStreakSettledDate string `json:"last_streak_settled_date"`
	CreatedAt             string `json:"created_at,omitempty"`
	UpdatedAt             string `json:"updated_at,omitempty"`
}

// Word represents a vocabulary record synced 1-way from Google Sheets.
type Word struct {
	ID           int64  `json:"id"`
	SourceKey    string `json:"source_key"`
	Term         string `json:"term"`
	Phonetic     string `json:"phonetic"`
	PartOfSpeech string `json:"part_of_speech"`
	CEFRLevel    string `json:"cefr_level"`
	Category     string `json:"category"`
	MeaningVI    string `json:"meaning_vi"`
	ExampleEN    string `json:"example_en"`
	ExampleVI    string `json:"example_vi"`
	ScenarioJSON string `json:"scenario_json"`
	TilesJSON    string `json:"tiles_json"`
	NoteVI         string `json:"note_vi"`
	SheetRowNum    int    `json:"sheet_row_num,omitempty"`
	SheetUpdatedAt string `json:"sheet_updated_at,omitempty"`
	CreatedAt      string `json:"created_at,omitempty"`
	UpdatedAt    string `json:"updated_at,omitempty"`
}

// SRSState represents the 1-to-1 Leitner SRS progress for a word.
type SRSState struct {
	WordID         int64  `json:"word_id"`
	Box            int    `json:"box"`
	NextReviewAt   string `json:"next_review_at"`
	LastReviewedAt string `json:"last_reviewed_at,omitempty"`
	CorrectCount   int    `json:"correct_count"`
	MistakeCount   int    `json:"mistake_count"`
	UpdatedAt      string `json:"updated_at,omitempty"`
}

// WordWithSRS pairs a word's metadata with its Leitner SRS state.
type WordWithSRS struct {
	Word
	SRS SRSState `json:"srs"`
}

// WordFilter specifies optional filters and pagination for ListWords.
type WordFilter struct {
	Box      *int
	Category string
	Query    string
	Limit    int
	Offset   int
}

// Session represents a daily sprint session row.
type Session struct {
	ID              string `json:"id"`
	LocalDate       string `json:"local_date"`
	Status          string `json:"status"`
	PayloadJSON     string `json:"payload_json"`
	TotalQuestions  int    `json:"total_questions"`
	CorrectCount    int    `json:"correct_count"`
	MistakeCount    int    `json:"mistake_count"`
	Score           int    `json:"score"`
	DurationSeconds int    `json:"duration_seconds"`
	StartedAt       string `json:"started_at,omitempty"`
	CompletedAt     string `json:"completed_at,omitempty"`
}

// SessionCompletion carries final metrics written when completing a session.
type SessionCompletion struct {
	TotalQuestions  int `json:"total_questions"`
	CorrectCount    int `json:"correct_count"`
	MistakeCount    int `json:"mistake_count"`
	Score           int `json:"score"`
	DurationSeconds int `json:"duration_seconds"`
}

// FreezeStateUpdate carries an updated freeze balance and milestone to persist atomically
// during session completion.
type FreezeStateUpdate struct {
	Freezes       int
	LastMilestone int
}

// ReviewLog represents an append-only answer log entry for a session.
type ReviewLog struct {
	ID           int64  `json:"id"`
	SessionID    string `json:"session_id"`
	WordID       int64  `json:"word_id"`
	Round        int    `json:"round"`
	QuestionType string `json:"question_type"`
	IsCorrect    bool   `json:"is_correct"`
	ResponseMS   int    `json:"response_ms"`
	CreatedAt    string `json:"created_at,omitempty"`
}

// DailyStat represents aggregated per-local-day sprint metrics.
type DailyStat struct {
	LocalDate            string `json:"local_date"`
	SprintsCompleted     int    `json:"sprints_completed"`
	WordsReviewed        int    `json:"words_reviewed"`
	TotalScore           int    `json:"total_score"`
	TotalDurationSeconds int    `json:"total_duration_seconds"`
	UpdatedAt            string `json:"updated_at,omitempty"`
}

// SyncRun represents an audit record for a Google Sheets 1-way sync execution.
type SyncRun struct {
	ID           int64  `json:"id,omitempty"`
	Status       string `json:"status"`
	RowsRead     int    `json:"rows_read"`
	RowsInserted int    `json:"rows_inserted"`
	RowsUpdated  int    `json:"rows_updated"`
	RowsSkipped  int    `json:"rows_skipped"`
	ErrorMessage string `json:"error_message,omitempty"`
	StartedAt    string `json:"started_at,omitempty"`
	FinishedAt   string `json:"finished_at,omitempty"`
}

// SyncState stores checkpoint metadata for SHA-256 skip and incremental syncs.
type SyncState struct {
	LastCSVHash        string `json:"last_csv_hash"`
	LastQueryKey       string `json:"last_query_key"`
	LastSheetUpdatedAt string `json:"last_sheet_updated_at"`
	LastSyncedRowCount int    `json:"last_synced_row_count"`
	LastFullSyncAt     string `json:"last_full_sync_at"`
}

// DueCounts holds dashboard counts of words due for review on a local date.
type DueCounts struct {
	New            int `json:"new"`
	Unmastered     int `json:"unmastered"`
	RetentionCheck int `json:"retention_check"`
	TotalWords     int `json:"total_words"`
}

// StatsSummary aggregates dashboard summary data from the database.
type StatsSummary struct {
	DueCounts       DueCounts   `json:"due_counts"`
	BoxDistribution map[int]int `json:"box_distribution"`
	CompletedToday  bool        `json:"completed_today"`
	CompletedDates  []string    `json:"completed_dates"`
	FrozenDates     []string    `json:"frozen_dates"`
	LastSync        *SyncRun    `json:"last_sync"`
}
