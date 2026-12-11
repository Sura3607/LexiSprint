package srs

import (
	"encoding/json"
	"reflect"
	"testing"
	"time"
	_ "time/tzdata"
)

func TestFinalizeSession_AllCorrectPromotesAndAddsTimeBonus(t *testing.T) {
	hcmLoc, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		t.Fatalf("LoadLocation: %v", err)
	}
	today := time.Date(2026, 12, 11, 9, 0, 0, 0, hcmLoc)

	poolWords := []WordItem{
		{ID: 101, Term: "deploy", Box: 0, CorrectCount: 0, MistakeCount: 0},
		{ID: 102, Term: "rollback", Box: 2, CorrectCount: 3, MistakeCount: 1},
	}

	var logs []AttemptLog
	for round := 1; round <= 4; round++ {
		for _, w := range poolWords {
			logs = append(logs, AttemptLog{
				WordID:    w.ID,
				Round:     round,
				IsCorrect: true,
			})
		}
	}

	res := FinalizeSession(poolWords, logs, []string{"2026-12-10"}, 200, today)

	if res.TotalQuestions != 8 {
		t.Errorf("TotalQuestions = %d, want 8", res.TotalQuestions)
	}
	if res.CorrectCount != 8 {
		t.Errorf("CorrectCount = %d, want 8", res.CorrectCount)
	}
	if res.MistakeCount != 0 {
		t.Errorf("MistakeCount = %d, want 0", res.MistakeCount)
	}
	if res.MistakesCleared != 0 {
		t.Errorf("MistakesCleared = %d, want 0", res.MistakesCleared)
	}
	if res.AccuracyPercent != 100 {
		t.Errorf("AccuracyPercent = %d, want 100", res.AccuracyPercent)
	}
	// 8 * 10 + 20 speed bonus = 100
	if res.Score != 100 {
		t.Errorf("Score = %d, want 100", res.Score)
	}
	if res.CurrentStreak != 2 {
		t.Errorf("CurrentStreak = %d, want 2", res.CurrentStreak)
	}
	if res.LongestStreak != 2 {
		t.Errorf("LongestStreak = %d, want 2", res.LongestStreak)
	}

	wantUpdates := []WordUpdate{
		{
			WordID:       101,
			Term:         "deploy",
			OldBox:       0,
			NewBox:       1,
			NextReviewAt: "2026-12-12",
			CorrectCount: 1,
			MistakeCount: 0,
		},
		{
			WordID:       102,
			Term:         "rollback",
			OldBox:       2,
			NewBox:       3,
			NextReviewAt: "2026-12-18",
			CorrectCount: 4,
			MistakeCount: 1,
		},
	}
	if !reflect.DeepEqual(res.WordUpdates, wantUpdates) {
		t.Errorf("WordUpdates = %+v, want %+v", res.WordUpdates, wantUpdates)
	}
}

func TestFinalizeSession_MistakeDemotesEvenIfClearedInRound5(t *testing.T) {
	hcmLoc, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		t.Fatalf("LoadLocation: %v", err)
	}
	today := time.Date(2026, 12, 11, 14, 0, 0, 0, hcmLoc)

	poolWords := []WordItem{
		{ID: 201, Term: "idempotent", Box: 4, CorrectCount: 5, MistakeCount: 1},
	}

	logs := []AttemptLog{
		{WordID: 201, Round: 1, IsCorrect: true},
		{WordID: 201, Round: 2, IsCorrect: false},
		{WordID: 201, Round: 3, IsCorrect: true},
		{WordID: 201, Round: 4, IsCorrect: true},
		{WordID: 201, Round: 5, IsCorrect: true}, // Mistake Review cleared
	}

	res := FinalizeSession(poolWords, logs, nil, 250, today)

	if res.TotalQuestions != 4 {
		t.Errorf("TotalQuestions = %d, want 4", res.TotalQuestions)
	}
	if res.CorrectCount != 3 {
		t.Errorf("CorrectCount = %d, want 3", res.CorrectCount)
	}
	if res.MistakeCount != 1 {
		t.Errorf("MistakeCount = %d, want 1", res.MistakeCount)
	}
	if res.MistakesCleared != 1 {
		t.Errorf("MistakesCleared = %d, want 1", res.MistakesCleared)
	}
	if res.AccuracyPercent != 75 {
		t.Errorf("AccuracyPercent = %d, want 75", res.AccuracyPercent)
	}
	// 3 * 10 + 1 * 3 = 33 (no speed bonus since accuracy < 80%)
	if res.Score != 33 {
		t.Errorf("Score = %d, want 33", res.Score)
	}

	wantUpdates := []WordUpdate{
		{
			WordID:       201,
			Term:         "idempotent",
			OldBox:       4,
			NewBox:       1,
			NextReviewAt: "2026-12-12",
			CorrectCount: 5,
			MistakeCount: 2,
		},
	}
	if !reflect.DeepEqual(res.WordUpdates, wantUpdates) {
		t.Errorf("WordUpdates = %+v, want %+v", res.WordUpdates, wantUpdates)
	}
}

func TestFinalizeSession_TimezoneMidnightBoundary(t *testing.T) {
	hcmLoc, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		t.Fatalf("LoadLocation: %v", err)
	}
	// 2026-12-11 00:30+07:00 is still 2026-12-10 17:30 UTC
	today := time.Date(2026, 12, 11, 0, 30, 0, 0, hcmLoc)

	poolWords := []WordItem{
		{ID: 301, Term: "latency", Box: 0},
	}
	logs := []AttemptLog{
		{WordID: 301, Round: 1, IsCorrect: true},
	}

	res := FinalizeSession(poolWords, logs, []string{"2026-12-10"}, 100, today)

	if res.CurrentStreak != 2 {
		t.Errorf("CurrentStreak = %d, want 2", res.CurrentStreak)
	}
	if len(res.WordUpdates) != 1 {
		t.Fatalf("len(WordUpdates) = %d, want 1", len(res.WordUpdates))
	}
	if res.WordUpdates[0].NextReviewAt != "2026-12-12" {
		t.Errorf("NextReviewAt = %q, want %q", res.WordUpdates[0].NextReviewAt, "2026-12-12")
	}
}

func TestFinalizeSession_EarlyCompleteInvalidRoundsDuplicatesAndJSON(t *testing.T) {
	hcmLoc, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		t.Fatalf("LoadLocation: %v", err)
	}
	today := time.Date(2026, 12, 11, 12, 0, 0, 0, hcmLoc)

	poolWords := []WordItem{
		{ID: 1, Term: "first", Box: 1, CorrectCount: 2, MistakeCount: 0},
		{ID: 2, Term: "unattempted", Box: 2, CorrectCount: 5, MistakeCount: 0},
		{ID: 1, Term: "first-dup", Box: 1, CorrectCount: 2, MistakeCount: 0},
		{ID: 3, Term: "third", Box: 0, CorrectCount: 0, MistakeCount: 0},
	}

	logs := []AttemptLog{
		{WordID: 1, Round: 0, IsCorrect: false},  // invalid round -> ignored
		{WordID: 2, Round: 6, IsCorrect: true},   // invalid round -> ignored
		{WordID: 2, Round: 5, IsCorrect: false},  // round 5 only -> does not promote/evaluate word 2
		{WordID: 1, Round: 1, IsCorrect: true},   // valid graded
		{WordID: 3, Round: 4, IsCorrect: true},   // valid graded
		{WordID: 999, Round: 2, IsCorrect: true}, // non-pool word -> still counted in graded logs, not in WordUpdates
	}

	res := FinalizeSession(poolWords, logs, nil, 60, today)

	if res.TotalQuestions != 3 {
		t.Errorf("TotalQuestions = %d, want 3", res.TotalQuestions)
	}
	if res.CorrectCount != 3 {
		t.Errorf("CorrectCount = %d, want 3", res.CorrectCount)
	}
	if res.MistakeCount != 0 {
		t.Errorf("MistakeCount = %d, want 0", res.MistakeCount)
	}
	if len(res.WordUpdates) != 2 {
		t.Fatalf("len(WordUpdates) = %d, want 2", len(res.WordUpdates))
	}
	if res.WordUpdates[0].WordID != 1 || res.WordUpdates[1].WordID != 3 {
		t.Errorf("WordUpdates order = [%d, %d], want [1, 3]", res.WordUpdates[0].WordID, res.WordUpdates[1].WordID)
	}

	// Verify WordUpdate JSON tags match specs/03-api-contract.md and omit internal counts.
	raw, err := json.Marshal(res.WordUpdates[0])
	if err != nil {
		t.Fatalf("json.Marshal(WordUpdate): %v", err)
	}
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		t.Fatalf("json.Unmarshal: %v", err)
	}
	for _, key := range []string{"word_id", "term", "old_box", "new_box", "next_review_at"} {
		if _, ok := m[key]; !ok {
			t.Errorf("missing JSON key %q in %s", key, string(raw))
		}
	}
	for _, hidden := range []string{"correct_count", "mistake_count", "CorrectCount", "MistakeCount"} {
		if _, ok := m[hidden]; ok {
			t.Errorf("unexpected JSON key %q in %s", hidden, string(raw))
		}
	}

	// Verify empty/zero-graded-log session initializes non-nil WordUpdates.
	emptyRes := FinalizeSession(poolWords, nil, nil, 0, today)
	if emptyRes.WordUpdates == nil {
		t.Errorf("WordUpdates is nil, want non-nil empty slice")
	}
	if len(emptyRes.WordUpdates) != 0 {
		t.Errorf("len(emptyRes.WordUpdates) = %d, want 0", len(emptyRes.WordUpdates))
	}
}

func TestFinalizeSession_DoesNotMutatePriorCompletedDates(t *testing.T) {
	today := time.Date(2026, 12, 11, 10, 0, 0, 0, time.UTC)

	backing := []string{"2026-12-09", "2026-12-10", "SENTINEL"}
	prior := backing[:2]

	_ = FinalizeSession(nil, nil, prior, 10, today)

	if backing[2] != "SENTINEL" {
		t.Errorf("priorCompletedDates backing array was mutated: backing[2] = %q, want %q", backing[2], "SENTINEL")
	}
}
