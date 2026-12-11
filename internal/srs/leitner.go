// Package srs implements the Leitner Spaced Repetition System (Box 0 -> 5),
// Retention Check selection, scoring, and Daily Streak calculation.
//
// See specs/01-learning-engine.md for the full algorithm specification.
package srs

import (
	"math"
	"time"
)

const (
	MinBox = 0
	MaxBox = 5
)

// BoxIntervals maps Leitner Box (0..5) to review intervals in days.
var BoxIntervals = [6]int{0, 1, 3, 7, 14, 30}

// State represents the Leitner SRS state for a single vocabulary word.
type State struct {
	WordID       int64
	Box          int
	NextReviewAt string // Local date YYYY-MM-DD in user's timezone
	CorrectCount int
	MistakeCount int
}

// IntervalDays returns the review interval in days for a given Leitner Box.
func IntervalDays(box int) int {
	if box < MinBox {
		box = MinBox
	}
	if box > MaxBox {
		box = MaxBox
	}
	return BoxIntervals[box]
}

// EvaluateSprintResult updates a word's SRS state based on whether all graded
// attempts in Rounds 1-4 were correct (hadMistake == false) or any failed.
func EvaluateSprintResult(cur State, hadMistake bool, today time.Time) State {
	next := cur
	if hadMistake {
		next.Box = 1
		next.MistakeCount++
	} else {
		if next.Box < MaxBox {
			next.Box++
		}
		next.CorrectCount++
	}
	next.NextReviewAt = today.AddDate(0, 0, IntervalDays(next.Box)).Format("2006-01-02")
	return next
}

// ScoreInput captures the outcome metrics of a completed sprint.
type ScoreInput struct {
	TotalQuestions  int
	FirstTryCorrect int
	MistakesCleared int
	DurationSeconds int
}

// ScoreResult holds computed accuracy percentage and total sprint points.
type ScoreResult struct {
	AccuracyPercent int
	Score           int
}

// CalculateScore computes sprint accuracy (0-100%) and gamification points
// according to specs/01-learning-engine.md.
func CalculateScore(in ScoreInput) ScoreResult {
	if in.TotalQuestions <= 0 {
		return ScoreResult{}
	}
	acc := int(math.Round((float64(in.FirstTryCorrect) / float64(in.TotalQuestions)) * 100))
	if acc < 0 {
		acc = 0
	}
	if acc > 100 {
		acc = 100
	}

	pts := in.FirstTryCorrect*10 + in.MistakesCleared*3
	if acc >= 80 {
		if in.DurationSeconds > 0 && in.DurationSeconds <= 300 {
			pts += 20
		} else if in.DurationSeconds > 0 && in.DurationSeconds <= 420 {
			pts += 10
		}
	}
	return ScoreResult{AccuracyPercent: acc, Score: pts}
}

// CalculateStreak computes the updated current and longest daily streaks
// given sorted or unsorted distinct completed local dates (YYYY-MM-DD) and today's local date.
func CalculateStreak(completedDates []string, today string) (current int, longest int) {
	if len(completedDates) == 0 {
		return 0, 0
	}
	dateSet := make(map[string]struct{}, len(completedDates))
	for _, d := range completedDates {
		dateSet[d] = struct{}{}
	}

	todayTime, err := time.Parse("2006-01-02", today)
	if err != nil {
		return 0, 0
	}

	// Current streak: count backwards from today (or yesterday if today not yet done).
	cursor := todayTime
	if _, ok := dateSet[today]; !ok {
		cursor = todayTime.AddDate(0, 0, -1)
	}
	for {
		key := cursor.Format("2006-01-02")
		if _, ok := dateSet[key]; !ok {
			break
		}
		current++
		cursor = cursor.AddDate(0, 0, -1)
	}

	// Longest streak across all completed dates.
	for d := range dateSet {
		t, err := time.Parse("2006-01-02", d)
		if err != nil {
			continue
		}
		prev := t.AddDate(0, 0, -1).Format("2006-01-02")
		if _, hasPrev := dateSet[prev]; hasPrev {
			continue // Only start counting from streak start dates
		}
		run := 0
		cur := t
		for {
			if _, ok := dateSet[cur.Format("2006-01-02")]; !ok {
				break
			}
			run++
			cur = cur.AddDate(0, 0, 1)
		}
		if run > longest {
			longest = run
		}
	}

	return current, longest
}
