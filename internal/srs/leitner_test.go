package srs

import (
	"testing"
	"time"
)

func TestEvaluateSprintResult(t *testing.T) {
	today := time.Date(2026, 12, 11, 7, 0, 0, 0, time.UTC)

	tests := []struct {
		name           string
		initial        State
		hadMistake     bool
		wantBox        int
		wantNextReview string
		wantCorrect    int
		wantMistake    int
	}{
		{
			name:           "box 0 correct advances to box 1 (+1d)",
			initial:        State{WordID: 1, Box: 0},
			hadMistake:     false,
			wantBox:        1,
			wantNextReview: "2026-12-12",
			wantCorrect:    1,
		},
		{
			name:           "box 1 correct advances to box 2 (+3d)",
			initial:        State{WordID: 2, Box: 1, CorrectCount: 1},
			hadMistake:     false,
			wantBox:        2,
			wantNextReview: "2026-12-14",
			wantCorrect:    2,
		},
		{
			name:           "box 2 correct advances to box 3 (+7d)",
			initial:        State{WordID: 3, Box: 2, CorrectCount: 2},
			hadMistake:     false,
			wantBox:        3,
			wantNextReview: "2026-12-18",
			wantCorrect:    3,
		},
		{
			name:           "box 4 correct advances to box 5 (+30d)",
			initial:        State{WordID: 4, Box: 4, CorrectCount: 4},
			hadMistake:     false,
			wantBox:        5,
			wantNextReview: "2027-01-10",
			wantCorrect:    5,
		},
		{
			name:           "box 5 correct caps at box 5 (+30d)",
			initial:        State{WordID: 5, Box: 5, CorrectCount: 6},
			hadMistake:     false,
			wantBox:        5,
			wantNextReview: "2027-01-10",
			wantCorrect:    7,
		},
		{
			name:           "box 4 mistake demotes to box 1 (+1d) and increments mistake_count",
			initial:        State{WordID: 6, Box: 4, CorrectCount: 4, MistakeCount: 1},
			hadMistake:     true,
			wantBox:        1,
			wantNextReview: "2026-12-12",
			wantCorrect:    4,
			wantMistake:    2,
		},
		{
			name:           "box 0 mistake moves to box 1 (+1d)",
			initial:        State{WordID: 7, Box: 0},
			hadMistake:     true,
			wantBox:        1,
			wantNextReview: "2026-12-12",
			wantMistake:    1,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := EvaluateSprintResult(tc.initial, tc.hadMistake, today)
			if got.Box != tc.wantBox {
				t.Errorf("Box = %d, want %d", got.Box, tc.wantBox)
			}
			if got.NextReviewAt != tc.wantNextReview {
				t.Errorf("NextReviewAt = %q, want %q", got.NextReviewAt, tc.wantNextReview)
			}
			if got.CorrectCount != tc.wantCorrect {
				t.Errorf("CorrectCount = %d, want %d", got.CorrectCount, tc.wantCorrect)
			}
			if got.MistakeCount != tc.wantMistake {
				t.Errorf("MistakeCount = %d, want %d", got.MistakeCount, tc.wantMistake)
			}
		})
	}
}

func TestCalculateScore(t *testing.T) {
	tests := []struct {
		name      string
		input     ScoreInput
		wantAcc   int
		wantScore int
	}{
		{
			name:      "perfect fast sprint gets +20 time bonus",
			input:     ScoreInput{TotalQuestions: 10, FirstTryCorrect: 10, DurationSeconds: 210},
			wantAcc:   100,
			wantScore: 120,
		},
		{
			name:      "80% accuracy within 7 mins gets +10 bonus and mistake recovery",
			input:     ScoreInput{TotalQuestions: 10, FirstTryCorrect: 8, MistakesCleared: 2, DurationSeconds: 360},
			wantAcc:   80,
			wantScore: 96,
		},
		{
			name:      "below 80% gets no speed bonus",
			input:     ScoreInput{TotalQuestions: 10, FirstTryCorrect: 7, MistakesCleared: 3, DurationSeconds: 180},
			wantAcc:   70,
			wantScore: 79,
		},
		{
			name:      "empty session returns zero",
			input:     ScoreInput{},
			wantAcc:   0,
			wantScore: 0,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := CalculateScore(tc.input)
			if got.AccuracyPercent != tc.wantAcc || got.Score != tc.wantScore {
				t.Errorf("CalculateScore(%+v) = %+v, want acc=%d score=%d", tc.input, got, tc.wantAcc, tc.wantScore)
			}
		})
	}
}

func TestCalculateStreak(t *testing.T) {
	tests := []struct {
		name        string
		dates       []string
		today       string
		wantCurrent int
		wantLongest int
	}{
		{
			name:        "active streak including today",
			dates:       []string{"2026-12-09", "2026-12-10", "2026-12-11"},
			today:       "2026-12-11",
			wantCurrent: 3,
			wantLongest: 3,
		},
		{
			name:        "active streak pending today (completed yesterday)",
			dates:       []string{"2026-12-08", "2026-12-09", "2026-12-10"},
			today:       "2026-12-11",
			wantCurrent: 3,
			wantLongest: 3,
		},
		{
			name:        "broken streak preserves historical longest",
			dates:       []string{"2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-11"},
			today:       "2026-12-11",
			wantCurrent: 1,
			wantLongest: 4,
		},
		{
			name:        "no recent completion resets current to 0",
			dates:       []string{"2026-12-01", "2026-12-02"},
			today:       "2026-12-11",
			wantCurrent: 0,
			wantLongest: 2,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			cur, longest := CalculateStreak(tc.dates, tc.today)
			if cur != tc.wantCurrent || longest != tc.wantLongest {
				t.Errorf("CalculateStreak() = (%d, %d), want (%d, %d)", cur, longest, tc.wantCurrent, tc.wantLongest)
			}
		})
	}
}
