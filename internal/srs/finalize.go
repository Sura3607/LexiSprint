package srs

import "time"

// AttemptLog represents a single logged question attempt within a sprint session.
type AttemptLog struct {
	WordID    int64
	Round     int
	IsCorrect bool
}

// WordUpdate captures the SRS box transition for an attempted word in a completed sprint.
type WordUpdate struct {
	WordID       int64  `json:"word_id"`
	Term         string `json:"term"`
	OldBox       int    `json:"old_box"`
	NewBox       int    `json:"new_box"`
	NextReviewAt string `json:"next_review_at"`
	CorrectCount int    `json:"-"`
	MistakeCount int    `json:"-"`
}

// FinalizeResult summarizes the settled metrics, score, streak, and per-word SRS updates of a sprint.
type FinalizeResult struct {
	TotalQuestions  int
	CorrectCount    int
	MistakeCount    int
	MistakesCleared int
	AccuracyPercent int
	Score           int
	CurrentStreak   int
	LongestStreak   int
	WordUpdates     []WordUpdate
}

// FinalizeSession settles sprint scoring, Leitner SRS transitions, and daily streaks.
// Only pool words with at least one graded attempt (Rounds 1-4) are evaluated so early
// completions never promote unattempted words.
func FinalizeSession(poolWords []WordItem, logs []AttemptLog, priorCompletedDates []string,
	durationSeconds int, today time.Time) FinalizeResult {
	return FinalizeSessionWithFreezes(poolWords, logs, priorCompletedDates, nil, durationSeconds, today)
}

// FinalizeSessionWithFreezes is FinalizeSession aware of frozen (bridged) dates when computing streaks.
func FinalizeSessionWithFreezes(poolWords []WordItem, logs []AttemptLog, priorCompletedDates, frozenDates []string,
	durationSeconds int, today time.Time) FinalizeResult {
	res := FinalizeResult{
		WordUpdates: make([]WordUpdate, 0),
	}

	attempted := make(map[int64]bool, len(poolWords))
	hadMistake := make(map[int64]bool, len(poolWords))

	for _, log := range logs {
		switch {
		case log.Round >= 1 && log.Round <= 4:
			attempted[log.WordID] = true
			res.TotalQuestions++
			if log.IsCorrect {
				res.CorrectCount++
			} else {
				res.MistakeCount++
				hadMistake[log.WordID] = true
			}
		case log.Round == 5:
			// Round 5 (Mistake Review) awards recovery credit but never clears the sprint demotion flag.
			if log.IsCorrect {
				res.MistakesCleared++
			}
		}
	}

	seen := make(map[int64]bool, len(poolWords))
	for _, w := range poolWords {
		if seen[w.ID] || !attempted[w.ID] {
			continue
		}
		seen[w.ID] = true

		cur := State{
			WordID:       w.ID,
			Box:          w.Box,
			NextReviewAt: w.NextReviewAt,
			CorrectCount: w.CorrectCount,
			MistakeCount: w.MistakeCount,
		}
		next := EvaluateSprintResult(cur, hadMistake[w.ID], today)
		res.WordUpdates = append(res.WordUpdates, WordUpdate{
			WordID:       w.ID,
			Term:         w.Term,
			OldBox:       w.Box,
			NewBox:       next.Box,
			NextReviewAt: next.NextReviewAt,
			CorrectCount: next.CorrectCount,
			MistakeCount: next.MistakeCount,
		})
	}

	score := CalculateScore(ScoreInput{
		TotalQuestions:  res.TotalQuestions,
		FirstTryCorrect: res.CorrectCount,
		MistakesCleared: res.MistakesCleared,
		DurationSeconds: durationSeconds,
	})
	res.AccuracyPercent = score.AccuracyPercent
	res.Score = score.Score

	todayStr := today.Format("2006-01-02")
	completedDates := make([]string, len(priorCompletedDates)+1)
	copy(completedDates, priorCompletedDates)
	completedDates[len(priorCompletedDates)] = todayStr

	res.CurrentStreak, res.LongestStreak = CalculateStreakWithFreezes(completedDates, frozenDates, todayStr)
	return res
}
