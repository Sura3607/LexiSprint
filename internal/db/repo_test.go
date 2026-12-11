package db

import (
	"context"
	"database/sql"
	"errors"
	"path/filepath"
	"reflect"
	"testing"
)

func openTestStore(t *testing.T) *Store {
	t.Helper()
	dbPath := filepath.Join(t.TempDir(), "test.db")
	store, err := Open(dbPath)
	if err != nil {
		t.Fatalf("Open(%q) failed: %v", dbPath, err)
	}
	t.Cleanup(func() {
		_ = store.Close()
	})
	return store
}

func TestUpsertWord_IdempotentAndPreservesSRS(t *testing.T) {
	store := openTestStore(t)
	ctx := context.Background()

	initial := Word{
		SourceKey:    "push back on",
		Term:         "push back on",
		Phonetic:     "/pʊʃ bæk ɒn/",
		PartOfSpeech: "phrasal verb",
		CEFRLevel:    "B2",
		Category:     "workplace",
		MeaningVI:    "thương lượng giảm bớt",
		ExampleEN:    "We should push back on the scope before committing.",
		ExampleVI:    "Chúng ta nên thương lượng lại phạm vi.",
		ScenarioJSON: `{"context":"Sprint","prompt":"Q?","options":["A","B","C","D"],"answer_index":0}`,
		TilesJSON:    `["We should","push back on","the scope."]`,
		NoteVI:       "Dùng lịch sự hơn reject.",
		SheetRowNum:  2,
	}

	// 1. Insert new word -> inserted, box=0, next_review_at=todayLocal
	wordID, outcome, err := store.UpsertWord(ctx, initial, "2026-12-10")
	if err != nil {
		t.Fatalf("UpsertWord insert failed: %v", err)
	}
	if outcome != UpsertInserted {
		t.Fatalf("expected outcome %q, got %q", UpsertInserted, outcome)
	}
	if wordID <= 0 {
		t.Fatalf("expected positive wordID, got %d", wordID)
	}

	got, err := store.GetWordByID(ctx, wordID)
	if err != nil {
		t.Fatalf("GetWordByID failed: %v", err)
	}
	if got.SRS.Box != 0 || got.SRS.NextReviewAt != "2026-12-10" {
		t.Fatalf("expected initial SRS box=0 next_review_at=2026-12-10, got box=%d next=%q", got.SRS.Box, got.SRS.NextReviewAt)
	}

	// 2. Promote srs_state to box=3
	if _, err := store.DB().ExecContext(ctx, `
		UPDATE srs_state SET box = 3, next_review_at = '2026-12-17', correct_count = 3 WHERE word_id = ?
	`, wordID); err != nil {
		t.Fatalf("promote srs_state failed: %v", err)
	}

	// 3. Re-upsert same source_key with updated meaning_vi -> updated, SRS preserved
	updated := initial
	updated.MeaningVI = "phản hồi lại / thương lượng giảm bớt yêu cầu"
	wordID2, outcome2, err := store.UpsertWord(ctx, updated, "2026-12-11")
	if err != nil {
		t.Fatalf("UpsertWord update failed: %v", err)
	}
	if wordID2 != wordID {
		t.Fatalf("expected same wordID %d, got %d", wordID, wordID2)
	}
	if outcome2 != UpsertUpdated {
		t.Fatalf("expected outcome %q, got %q", UpsertUpdated, outcome2)
	}

	gotAfterUpdate, err := store.GetWordByID(ctx, wordID)
	if err != nil {
		t.Fatalf("GetWordByID after update failed: %v", err)
	}
	if gotAfterUpdate.MeaningVI != updated.MeaningVI {
		t.Fatalf("expected updated meaning_vi %q, got %q", updated.MeaningVI, gotAfterUpdate.MeaningVI)
	}
	if gotAfterUpdate.SRS.Box != 3 || gotAfterUpdate.SRS.NextReviewAt != "2026-12-17" || gotAfterUpdate.SRS.CorrectCount != 3 {
		t.Fatalf("expected SRS state preserved (box=3, next=2026-12-17, correct=3), got %+v", gotAfterUpdate.SRS)
	}

	// 4. Re-upsert identical -> unchanged
	wordID3, outcome3, err := store.UpsertWord(ctx, updated, "2026-12-12")
	if err != nil {
		t.Fatalf("UpsertWord unchanged failed: %v", err)
	}
	if wordID3 != wordID || outcome3 != UpsertUnchanged {
		t.Fatalf("expected (%d, %q), got (%d, %q)", wordID, UpsertUnchanged, wordID3, outcome3)
	}

	// 5. Missing GetWordByID returns sql.ErrNoRows
	if _, err := store.GetWordByID(ctx, 99999); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("expected sql.ErrNoRows for missing word, got %v", err)
	}

	// 6. Empty CEFRLevel/Category defaults to B2/general and stays idempotent
	defWord := Word{
		SourceKey: "default-meta",
		Term:      "default-meta",
		MeaningVI: "mặc định",
		ExampleEN: "Use default meta.",
	}
	defID, out1, err := store.UpsertWord(ctx, defWord, "2026-12-10")
	if err != nil || out1 != UpsertInserted {
		t.Fatalf("default upsert insert failed: out=%q err=%v", out1, err)
	}
	gotDef, err := store.GetWordByID(ctx, defID)
	if err != nil {
		t.Fatalf("GetWordByID default failed: %v", err)
	}
	if gotDef.CEFRLevel != "B2" || gotDef.Category != "general" {
		t.Fatalf("expected defaults B2/general, got %q/%q", gotDef.CEFRLevel, gotDef.Category)
	}
	_, out2, err := store.UpsertWord(ctx, defWord, "2026-12-11")
	if err != nil || out2 != UpsertUnchanged {
		t.Fatalf("expected UpsertUnchanged on re-upsert with defaulted fields, got out=%q err=%v", out2, err)
	}
}

func TestListWords_FiltersAndPagination(t *testing.T) {
	store := openTestStore(t)
	ctx := context.Background()

	seed := []struct {
		word Word
		box  int
	}{
		{
			word: Word{SourceKey: "push back on", Term: "push back on", Category: "workplace", MeaningVI: "thương lượng lại", ExampleEN: "Push back on scope."},
			box:  0,
		},
		{
			word: Word{SourceKey: "iron out", Term: "iron out", Category: "workplace", MeaningVI: "giải quyết khúc mắc", ExampleEN: "Let's iron out details."},
			box:  1,
		},
		{
			word: Word{SourceKey: "bottleneck", Term: "bottleneck", Category: "developer", MeaningVI: "điểm nghẽn cổ chai", ExampleEN: "Find the bottleneck."},
			box:  1,
		},
		{
			word: Word{SourceKey: "refactor", Term: "refactor", Category: "developer", MeaningVI: "tái cấu trúc mã", ExampleEN: "Refactor the handler."},
			box:  3,
		},
		{
			word: Word{SourceKey: "touch base", Term: "touch base", Category: "daily", MeaningVI: "liên hệ trao đổi nhanh", ExampleEN: "Let's touch base tomorrow."},
			box:  2,
		},
		{
			word: Word{SourceKey: "align on", Term: "align on", Category: "Workplace", MeaningVI: "thống nhất về", ExampleEN: "Let's align on the plan."},
			box:  0,
		},
	}

	for _, item := range seed {
		id, _, err := store.UpsertWord(ctx, item.word, "2026-12-10")
		if err != nil {
			t.Fatalf("seed UpsertWord %q failed: %v", item.word.SourceKey, err)
		}
		if item.box > 0 {
			if _, err := store.DB().ExecContext(ctx, `UPDATE srs_state SET box = ? WHERE word_id = ?`, item.box, id); err != nil {
				t.Fatalf("set box failed: %v", err)
			}
		}
	}

	box1 := 1
	box0 := 0

	tests := []struct {
		name      string
		filter    WordFilter
		wantTotal int
		wantTerms []string
	}{
		{
			name:      "all words default limit",
			filter:    WordFilter{},
			wantTotal: 6,
			wantTerms: []string{"push back on", "iron out", "bottleneck", "refactor", "touch base", "align on"},
		},
		{
			name:      "filter by box=1",
			filter:    WordFilter{Box: &box1},
			wantTotal: 2,
			wantTerms: []string{"iron out", "bottleneck"},
		},
		{
			name:      "filter by category=workplace case-insensitive",
			filter:    WordFilter{Category: "workplace"},
			wantTotal: 3,
			wantTerms: []string{"push back on", "iron out", "align on"},
		},
		{
			name:      "filter by category=WORKPLACE case-insensitive",
			filter:    WordFilter{Category: "WORKPLACE"},
			wantTotal: 3,
			wantTerms: []string{"push back on", "iron out", "align on"},
		},
		{
			name:      "query case-insensitive on term",
			filter:    WordFilter{Query: "BOTTLE"},
			wantTotal: 1,
			wantTerms: []string{"bottleneck"},
		},
		{
			name:      "query case-insensitive on meaning_vi",
			filter:    WordFilter{Query: "CẤU TRÚC"},
			wantTotal: 1,
			wantTerms: []string{"refactor"},
		},
		{
			name:      "combined box and category",
			filter:    WordFilter{Box: &box0, Category: "workplace"},
			wantTotal: 2,
			wantTerms: []string{"push back on", "align on"},
		},
		{
			name:      "pagination limit and offset preserves total",
			filter:    WordFilter{Limit: 2, Offset: 2},
			wantTotal: 6,
			wantTerms: []string{"bottleneck", "refactor"},
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			rows, total, err := store.ListWords(ctx, tc.filter)
			if err != nil {
				t.Fatalf("ListWords failed: %v", err)
			}
			if total != tc.wantTotal {
				t.Fatalf("expected total=%d, got %d", tc.wantTotal, total)
			}
			var gotTerms []string
			for _, r := range rows {
				gotTerms = append(gotTerms, r.Term)
			}
			if !reflect.DeepEqual(gotTerms, tc.wantTerms) {
				t.Fatalf("expected terms %v, got %v", tc.wantTerms, gotTerms)
			}
		})
	}

	// ListAllWordsWithSRS returns all 6 rows
	all, err := store.ListAllWordsWithSRS(ctx)
	if err != nil {
		t.Fatalf("ListAllWordsWithSRS failed: %v", err)
	}
	if len(all) != 6 {
		t.Fatalf("expected 6 words from ListAllWordsWithSRS, got %d", len(all))
	}
}

func TestSessionLifecycleAndCompleteTx_TimezoneLocalDate(t *testing.T) {
	store := openTestStore(t)
	ctx := context.Background()

	// Seed 2 words
	w1ID, _, err := store.UpsertWord(ctx, Word{SourceKey: "w1", Term: "w1", MeaningVI: "m1", ExampleEN: "e1"}, "2026-12-11")
	if err != nil {
		t.Fatalf("seed w1: %v", err)
	}
	w2ID, _, err := store.UpsertWord(ctx, Word{SourceKey: "w2", Term: "w2", MeaningVI: "m2", ExampleEN: "e2"}, "2026-12-11")
	if err != nil {
		t.Fatalf("seed w2: %v", err)
	}

	// No active session yet
	active, err := store.GetActiveSession(ctx, "2026-12-11")
	if err != nil {
		t.Fatalf("GetActiveSession empty failed: %v", err)
	}
	if active != nil {
		t.Fatalf("expected nil active session, got %+v", active)
	}

	// Create session on local_date="2026-12-11" (e.g. 00:30+07:00 when UTC is 2026-12-10)
	sess := Session{
		ID:          "sess_01",
		LocalDate:   "2026-12-11",
		Status:      SessionInProgress,
		PayloadJSON: `{"rounds":{}}`,
	}
	if err := store.CreateSession(ctx, sess); err != nil {
		t.Fatalf("CreateSession failed: %v", err)
	}

	active, err = store.GetActiveSession(ctx, "2026-12-11")
	if err != nil {
		t.Fatalf("GetActiveSession failed: %v", err)
	}
	if active == nil || active.ID != "sess_01" {
		t.Fatalf("expected active session sess_01, got %+v", active)
	}

	// Different localDate should not match
	otherDay, err := store.GetActiveSession(ctx, "2026-12-10")
	if err != nil {
		t.Fatalf("GetActiveSession other day failed: %v", err)
	}
	if otherDay != nil {
		t.Fatalf("expected nil session for 2026-12-10, got %+v", otherDay)
	}

	// Insert review logs
	if err := store.InsertReviewLog(ctx, ReviewLog{
		SessionID:    "sess_01",
		WordID:       w1ID,
		Round:        1,
		QuestionType: "mcq_vi",
		IsCorrect:    true,
		ResponseMS:   1200,
	}); err != nil {
		t.Fatalf("InsertReviewLog 1 failed: %v", err)
	}
	if err := store.InsertReviewLog(ctx, ReviewLog{
		SessionID:    "sess_01",
		WordID:       w2ID,
		Round:        2,
		QuestionType: "fill_blank",
		IsCorrect:    false,
		ResponseMS:   2300,
	}); err != nil {
		t.Fatalf("InsertReviewLog 2 failed: %v", err)
	}

	logs, err := store.ListSessionReviewLogs(ctx, "sess_01")
	if err != nil {
		t.Fatalf("ListSessionReviewLogs failed: %v", err)
	}
	if len(logs) != 2 || !logs[0].IsCorrect || logs[1].IsCorrect {
		t.Fatalf("unexpected review logs: %+v", logs)
	}

	// Complete session atomically
	completion := SessionCompletion{
		TotalQuestions:  2,
		CorrectCount:    1,
		MistakeCount:    1,
		Score:           30,
		DurationSeconds: 185,
	}
	srsUpdates := []SRSState{
		{WordID: w1ID, Box: 1, NextReviewAt: "2026-12-12", CorrectCount: 1, MistakeCount: 0},
		{WordID: w2ID, Box: 1, NextReviewAt: "2026-12-12", CorrectCount: 0, MistakeCount: 1},
	}

	if err := store.CompleteSessionTx(ctx, "sess_01", completion, srsUpdates, "2026-12-11"); err != nil {
		t.Fatalf("CompleteSessionTx failed: %v", err)
	}

	// Verify session updated
	gotSess, err := store.GetSession(ctx, "sess_01")
	if err != nil {
		t.Fatalf("GetSession failed: %v", err)
	}
	if gotSess.Status != SessionCompleted || gotSess.Score != 30 || gotSess.CompletedAt == "" {
		t.Fatalf("unexpected completed session: %+v", gotSess)
	}

	// Verify active session is now nil
	activeAfter, err := store.GetActiveSession(ctx, "2026-12-11")
	if err != nil {
		t.Fatalf("GetActiveSession after complete failed: %v", err)
	}
	if activeAfter != nil {
		t.Fatalf("expected nil active session after completion, got %+v", activeAfter)
	}

	// Verify SRS state updated
	gotW1, err := store.GetWordByID(ctx, w1ID)
	if err != nil {
		t.Fatalf("GetWordByID w1 failed: %v", err)
	}
	if gotW1.SRS.Box != 1 || gotW1.SRS.NextReviewAt != "2026-12-12" || gotW1.SRS.CorrectCount != 1 || gotW1.SRS.LastReviewedAt == "" {
		t.Fatalf("unexpected w1 SRS after completion: %+v", gotW1.SRS)
	}

	// Verify daily_stats uses local_date="2026-12-11"
	dates, err := store.ListCompletedDates(ctx)
	if err != nil {
		t.Fatalf("ListCompletedDates failed: %v", err)
	}
	if !reflect.DeepEqual(dates, []string{"2026-12-11"}) {
		t.Fatalf("expected completed dates [2026-12-11], got %v", dates)
	}

	// Second CompleteSessionTx must return ErrSessionAlreadyCompleted and NOT mutate daily_stats
	if err := store.CompleteSessionTx(ctx, "sess_01", completion, srsUpdates, "2026-12-11"); !errors.Is(err, ErrSessionAlreadyCompleted) {
		t.Fatalf("expected ErrSessionAlreadyCompleted, got %v", err)
	}

	var sprintsCompleted, totalScore int
	if err := store.DB().QueryRowContext(ctx, `SELECT sprints_completed, total_score FROM daily_stats WHERE local_date = '2026-12-11'`).Scan(&sprintsCompleted, &totalScore); err != nil {
		t.Fatalf("query daily_stats failed: %v", err)
	}
	if sprintsCompleted != 1 || totalScore != 30 {
		t.Fatalf("expected daily_stats unchanged (sprints=1, score=30), got sprints=%d score=%d", sprintsCompleted, totalScore)
	}

	// Missing session returns sql.ErrNoRows
	if _, err := store.GetSession(ctx, "does_not_exist"); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("expected sql.ErrNoRows for missing GetSession, got %v", err)
	}
	if err := store.CompleteSessionTx(ctx, "does_not_exist", completion, nil, "2026-12-11"); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("expected sql.ErrNoRows for missing CompleteSessionTx, got %v", err)
	}

	// Atomicity: failing srs_state update rolls back session completion
	if err := store.CreateSession(ctx, Session{
		ID:          "sess_rollback",
		LocalDate:   "2026-12-11",
		Status:      SessionInProgress,
		PayloadJSON: `{}`,
	}); err != nil {
		t.Fatalf("CreateSession rollback test failed: %v", err)
	}
	err = store.CompleteSessionTx(ctx, "sess_rollback", completion, []SRSState{
		{WordID: 999999, Box: 1, NextReviewAt: "2026-12-12"},
	}, "2026-12-11")
	if err == nil {
		t.Fatal("expected error for missing srs_state word_id in CompleteSessionTx")
	}
	rolledBackSess, err := store.GetSession(ctx, "sess_rollback")
	if err != nil {
		t.Fatalf("GetSession sess_rollback failed: %v", err)
	}
	if rolledBackSess.Status != SessionInProgress {
		t.Fatalf("expected sess_rollback to stay in_progress after rollback, got %q", rolledBackSess.Status)
	}
}

func TestGetStatsSummary(t *testing.T) {
	store := openTestStore(t)
	ctx := context.Background()

	// Empty DB checks
	emptySummary, err := store.GetStatsSummary(ctx, "2026-12-11")
	if err != nil {
		t.Fatalf("GetStatsSummary empty failed: %v", err)
	}
	if emptySummary.LastSync != nil {
		t.Fatalf("expected nil LastSync on empty DB, got %+v", emptySummary.LastSync)
	}
	if emptySummary.CompletedToday {
		t.Fatal("expected CompletedToday=false on empty DB")
	}
	for b := 0; b <= 5; b++ {
		if _, ok := emptySummary.BoxDistribution[b]; !ok {
			t.Fatalf("expected box %d key initialized in BoxDistribution", b)
		}
	}

	// Seed words across boxes 0-5 with due and future next_review_at
	type seedWord struct {
		key  string
		box  int
		next string
	}
	seeds := []seedWord{
		{"new1", 0, "2026-12-11"},
		{"new2", 0, "2026-12-15"}, // box=0 always counts as New
		{"b1_due", 1, "2026-12-10"},
		{"b2_due_today", 2, "2026-12-11"},
		{"b2_future", 2, "2026-12-12"},
		{"b3_due", 3, "2026-12-11"},
		{"b4_future", 4, "2026-12-20"},
		{"b5_due", 5, "2026-12-01"},
	}

	for _, s := range seeds {
		id, _, err := store.UpsertWord(ctx, Word{
			SourceKey: s.key, Term: s.key, MeaningVI: "m", ExampleEN: "e",
		}, "2026-12-11")
		if err != nil {
			t.Fatalf("seed %s failed: %v", s.key, err)
		}
		if _, err := store.DB().ExecContext(ctx, `UPDATE srs_state SET box = ?, next_review_at = ? WHERE word_id = ?`, s.box, s.next, id); err != nil {
			t.Fatalf("update srs %s failed: %v", s.key, err)
		}
	}

	// Seed completed daily_stats on 2026-12-09 and 2026-12-11
	if _, err := store.DB().ExecContext(ctx, `
		INSERT INTO daily_stats (local_date, sprints_completed, words_reviewed, total_score, total_duration_seconds)
		VALUES ('2026-12-11', 1, 8, 100, 180), ('2026-12-09', 2, 16, 200, 350)
	`); err != nil {
		t.Fatalf("seed daily_stats failed: %v", err)
	}

	// Seed 2 sync runs; latest should be returned
	if err := store.RecordSyncRun(ctx, SyncRun{
		Status: "failed", RowsRead: 5, ErrorMessage: "timeout", FinishedAt: "2026-12-10T06:00:00Z",
	}); err != nil {
		t.Fatalf("RecordSyncRun 1 failed: %v", err)
	}
	if err := store.RecordSyncRun(ctx, SyncRun{
		Status: "success", RowsRead: 8, RowsInserted: 3, RowsUpdated: 1, RowsSkipped: 0, FinishedAt: "2026-12-11T06:00:00Z",
	}); err != nil {
		t.Fatalf("RecordSyncRun 2 failed: %v", err)
	}

	summary, err := store.GetStatsSummary(ctx, "2026-12-11")
	if err != nil {
		t.Fatalf("GetStatsSummary failed: %v", err)
	}

	wantDue := DueCounts{
		New:            2,
		Unmastered:     2, // b1_due + b2_due_today
		RetentionCheck: 2, // b3_due + b5_due
		TotalWords:     8,
	}
	if summary.DueCounts != wantDue {
		t.Fatalf("expected DueCounts %+v, got %+v", wantDue, summary.DueCounts)
	}

	wantBoxes := map[int]int{0: 2, 1: 1, 2: 2, 3: 1, 4: 1, 5: 1}
	if !reflect.DeepEqual(summary.BoxDistribution, wantBoxes) {
		t.Fatalf("expected BoxDistribution %v, got %v", wantBoxes, summary.BoxDistribution)
	}

	if !summary.CompletedToday {
		t.Fatal("expected CompletedToday=true")
	}
	if !reflect.DeepEqual(summary.CompletedDates, []string{"2026-12-09", "2026-12-11"}) {
		t.Fatalf("expected CompletedDates [2026-12-09 2026-12-11], got %v", summary.CompletedDates)
	}
	if summary.LastSync == nil || summary.LastSync.Status != "success" || summary.LastSync.RowsInserted != 3 {
		t.Fatalf("unexpected LastSync: %+v", summary.LastSync)
	}
}

func TestAbandonActiveSessions(t *testing.T) {
	store := openTestStore(t)
	ctx := context.Background()

	for _, s := range []Session{
		{ID: "sess_day1_a", LocalDate: "2026-12-10", Status: SessionInProgress, PayloadJSON: "{}"},
		{ID: "sess_day1_done", LocalDate: "2026-12-10", Status: SessionCompleted, PayloadJSON: "{}"},
		{ID: "sess_day2_a", LocalDate: "2026-12-11", Status: SessionInProgress, PayloadJSON: "{}"},
	} {
		if err := store.CreateSession(ctx, s); err != nil {
			t.Fatalf("CreateSession(%s) failed: %v", s.ID, err)
		}
	}

	if err := store.AbandonActiveSessions(ctx, "2026-12-10"); err != nil {
		t.Fatalf("AbandonActiveSessions failed: %v", err)
	}

	activeDay1, err := store.GetActiveSession(ctx, "2026-12-10")
	if err != nil {
		t.Fatalf("GetActiveSession day1 failed: %v", err)
	}
	if activeDay1 != nil {
		t.Fatalf("expected nil active session on 2026-12-10, got %+v", activeDay1)
	}

	gotA, err := store.GetSession(ctx, "sess_day1_a")
	if err != nil || gotA.Status != SessionAbandoned {
		t.Fatalf("sess_day1_a status = %v (err=%v), want %q", gotA, err, SessionAbandoned)
	}
	gotDone, err := store.GetSession(ctx, "sess_day1_done")
	if err != nil || gotDone.Status != SessionCompleted {
		t.Fatalf("sess_day1_done status = %v (err=%v), want %q", gotDone, err, SessionCompleted)
	}
	gotDay2, err := store.GetSession(ctx, "sess_day2_a")
	if err != nil || gotDay2.Status != SessionInProgress {
		t.Fatalf("sess_day2_a status = %v (err=%v), want %q", gotDay2, err, SessionInProgress)
	}
}

func TestUpsertWordsBatch_SingleTxAndSyncState(t *testing.T) {
	store := openTestStore(t)
	ctx := context.Background()

	initial := []Word{
		{
			SourceKey:      "push back on",
			Term:           "push back on",
			MeaningVI:      "thương lượng lại",
			ExampleEN:      "We should push back on the scope.",
			SheetRowNum:    2,
			SheetUpdatedAt: "2026-12-11T08:40:00Z",
		},
		{
			SourceKey:      "bottleneck",
			Term:           "bottleneck",
			MeaningVI:      "điểm nghẽn",
			ExampleEN:      "DB is the bottleneck.",
			SheetRowNum:    3,
			SheetUpdatedAt: "2026-12-11T08:40:00Z",
		},
	}

	ins, upd, unch, err := store.UpsertWordsBatch(ctx, initial, "2026-12-11")
	if err != nil {
		t.Fatalf("first UpsertWordsBatch failed: %v", err)
	}
	if ins != 2 || upd != 0 || unch != 0 {
		t.Fatalf("first batch counts = (%d,%d,%d), want (2,0,0)", ins, upd, unch)
	}

	// Incremental-style batch (SheetRowNum == 0) with 1 unchanged, 1 updated, 1 inserted.
	second := []Word{
		{
			SourceKey:      "push back on",
			Term:           "push back on",
			MeaningVI:      "thương lượng lại",
			ExampleEN:      "We should push back on the scope.",
			SheetRowNum:    0, // should preserve existing row num (2) and stay unchanged
			SheetUpdatedAt: "2026-12-11T08:40:00Z",
		},
		{
			SourceKey:      "bottleneck",
			Term:           "bottleneck",
			MeaningVI:      "điểm nghẽn hiệu năng",
			ExampleEN:      "DB is the bottleneck.",
			SheetRowNum:    0,
			SheetUpdatedAt: "2026-12-11T09:00:00Z",
		},
		{
			SourceKey:      "roll out",
			Term:           "roll out",
			MeaningVI:      "triển khai dần",
			ExampleEN:      "We will roll out the feature.",
			SheetRowNum:    0,
			SheetUpdatedAt: "2026-12-11T09:00:00Z",
		},
	}

	ins, upd, unch, err = store.UpsertWordsBatch(ctx, second, "2026-12-11")
	if err != nil {
		t.Fatalf("second UpsertWordsBatch failed: %v", err)
	}
	if ins != 1 || upd != 1 || unch != 1 {
		t.Fatalf("second batch counts = (%d,%d,%d), want (1,1,1)", ins, upd, unch)
	}

	// Verify existing sheet_row_num was preserved on updated word.
	words, total, err := store.ListWords(ctx, WordFilter{Query: "bottleneck"})
	if err != nil || total != 1 {
		t.Fatalf("ListWords bottleneck: total=%d err=%v", total, err)
	}
	if words[0].SheetRowNum != 3 || words[0].SheetUpdatedAt != "2026-12-11T09:00:00Z" {
		t.Fatalf("unexpected bottleneck metadata: row=%d updated_at=%q", words[0].SheetRowNum, words[0].SheetUpdatedAt)
	}

	// Verify SyncState round-trip.
	emptyState, err := store.GetSyncState(ctx)
	if err != nil {
		t.Fatalf("GetSyncState empty failed: %v", err)
	}
	if emptyState != (SyncState{}) {
		t.Fatalf("expected zero SyncState, got %+v", emptyState)
	}

	wantState := SyncState{
		LastCSVHash:        "abc123",
		LastQueryKey:       "full",
		LastSheetUpdatedAt: "2026-12-11T09:00:00Z",
		LastSyncedRowCount: 3,
		LastFullSyncAt:     "2026-12-11T09:00:00Z",
	}
	if err := store.SaveSyncState(ctx, wantState); err != nil {
		t.Fatalf("SaveSyncState failed: %v", err)
	}
	gotState, err := store.GetSyncState(ctx)
	if err != nil {
		t.Fatalf("GetSyncState after save failed: %v", err)
	}
	if gotState != wantState {
		t.Fatalf("GetSyncState = %+v, want %+v", gotState, wantState)
	}
}
