package srs

import (
	"encoding/json"
	"errors"
	"math/rand"
	"slices"
	"strings"
	"testing"
)

func makeTestWord(id int64, term, category, pos, meaningVI, exampleEN string, box int, nextReview, lastReviewed string, mistakes int) WordItem {
	return WordItem{
		ID:             id,
		Term:           term,
		Phonetic:       "/" + term + "/",
		PartOfSpeech:   pos,
		Category:       category,
		MeaningVI:      meaningVI,
		ExampleEN:      exampleEN,
		ExampleVI:      "Ví dụ: " + meaningVI,
		NoteVI:         "Ghi chú cho " + term,
		Box:            box,
		NextReviewAt:   nextReview,
		LastReviewedAt: lastReviewed,
		CorrectCount:   box,
		MistakeCount:   mistakes,
	}
}

func TestSelectPool_FailsUnder4Words(t *testing.T) {
	rng := rand.New(rand.NewSource(42))

	for _, count := range []int{0, 1, 3} {
		words := make([]WordItem, 0, count)
		for i := 1; i <= count; i++ {
			words = append(words, makeTestWord(int64(i), "term", "workplace", "verb", "nghĩa", "This is a sample term sentence.", 0, "2026-12-11", "", 0))
		}
		_, err := SelectPool(words, "2026-12-11", rng)
		if !errors.Is(err, ErrInsufficientWords) {
			t.Errorf("SelectPool(%d words) error = %v, want ErrInsufficientWords", count, err)
		}
	}
}

func TestSelectPool_ExactComposition(t *testing.T) {
	rng := rand.New(rand.NewSource(42))
	today := "2026-12-11"

	var all []WordItem
	// 7 new words (IDs 1..7) -> medium preset should select oldest 5 (1..5)
	for i := int64(1); i <= 7; i++ {
		all = append(all, makeTestWord(i, "new"+string(rune('a'+i)), "workplace", "verb", "mới", "Example sentence.", 0, today, "", 0))
	}
	// 7 unmastered due words (IDs 10..16) with varying mistake_count & next_review_at; ID 15 has lowest mistakes and is dropped
	all = append(all,
		makeTestWord(10, "u10", "workplace", "verb", "u10", "Ex.", 1, "2026-12-10", "2026-12-09", 1),
		makeTestWord(11, "u11", "workplace", "verb", "u11", "Ex.", 2, "2026-12-09", "2026-12-06", 4),
		makeTestWord(12, "u12", "workplace", "verb", "u12", "Ex.", 1, "2026-12-08", "2026-12-07", 4), // same mistakes as 11, older next_review_at
		makeTestWord(13, "u13", "workplace", "verb", "u13", "Ex.", 2, "2026-12-11", "2026-12-08", 2),
		makeTestWord(14, "u14", "workplace", "verb", "u14", "Ex.", 1, "2026-12-10", "2026-12-09", 3),
		makeTestWord(15, "u15", "workplace", "verb", "u15", "Ex.", 1, "2026-12-05", "2026-12-04", 0), // lowest mistakes, dropped
		makeTestWord(16, "u16", "workplace", "verb", "u16", "Ex.", 1, "2026-12-11", "2026-12-10", 5),
	)
	// 4 retention due words (IDs 20..23)
	for i := int64(20); i <= 23; i++ {
		all = append(all, makeTestWord(i, "ret"+string(rune('a'+i-20)), "daily", "noun", "ôn", "Ex.", 3, "2026-12-11", "2026-12-04", 0))
	}

	got, err := SelectPool(all, today, rng)
	if err != nil {
		t.Fatalf("SelectPool() unexpected error: %v", err)
	}

	if len(got.NewWords) != 5 {
		t.Fatalf("len(NewWords) = %d, want 5", len(got.NewWords))
	}
	wantNewIDs := []int64{1, 2, 3, 4, 5}
	for i, w := range got.NewWords {
		if w.ID != wantNewIDs[i] {
			t.Errorf("NewWords[%d].ID = %d, want %d", i, w.ID, wantNewIDs[i])
		}
	}

	if len(got.UnmasteredWords) != 6 {
		t.Fatalf("len(UnmasteredWords) = %d, want 6", len(got.UnmasteredWords))
	}
	wantUnmasteredIDs := []int64{16, 12, 11, 14, 13, 10}
	for i, w := range got.UnmasteredWords {
		if w.ID != wantUnmasteredIDs[i] {
			t.Errorf("UnmasteredWords[%d].ID = %d, want %d", i, w.ID, wantUnmasteredIDs[i])
		}
	}

	if len(got.RetentionWords) != 2 {
		t.Fatalf("len(RetentionWords) = %d, want 2", len(got.RetentionWords))
	}
	for _, w := range got.RetentionWords {
		if w.ID < 20 || w.ID > 23 {
			t.Errorf("unexpected RetentionWords ID %d", w.ID)
		}
	}
}

func TestSelectPool_BackfillAndRetentionFallback(t *testing.T) {
	rng := rand.New(rand.NewSource(42))
	today := "2026-12-11"

	all := []WordItem{
		makeTestWord(1, "new1", "workplace", "verb", "m1", "Ex 1.", 0, today, "", 0),
		makeTestWord(2, "u2", "workplace", "verb", "m2", "Ex 2.", 1, "2026-12-11", "2026-12-10", 3),
		makeTestWord(3, "u3", "workplace", "verb", "m3", "Ex 3.", 1, "2026-12-11", "2026-12-10", 2),
		makeTestWord(4, "u4", "workplace", "verb", "m4", "Ex 4.", 2, "2026-12-11", "2026-12-08", 1),
		makeTestWord(5, "u5", "workplace", "verb", "m5", "Ex 5.", 2, "2026-12-11", "2026-12-08", 1),
		makeTestWord(6, "u6", "workplace", "verb", "m6", "Ex 6.", 1, "2026-12-11", "2026-12-10", 0),
		makeTestWord(7, "u7", "workplace", "verb", "m7", "Ex 7.", 2, "2026-12-12", "2026-12-09", 0),            // non-due unmastered
		makeTestWord(8, "r8", "daily", "noun", "m8", "Ex 8.", 4, "2026-12-20", "2026-12-01 09:30:00", 0),       // 10 days ago, SQLite datetime
		makeTestWord(9, "r9", "daily", "noun", "m9", "Ex 9.", 4, "2026-12-21", "2026-12-03T10:00:00+07:00", 0), // 8 days ago, RFC3339
	}

	got, err := SelectPool(all, today, rng)
	if err != nil {
		t.Fatalf("SelectPool() unexpected error: %v", err)
	}

	total := len(got.NewWords) + len(got.UnmasteredWords) + len(got.RetentionWords)
	if total != 7 {
		t.Fatalf("total pool size = %d, want 7 (1 new + 5 due + retention fallback; non-due excluded)", total)
	}
	for _, list := range [][]WordItem{got.NewWords, got.UnmasteredWords, got.RetentionWords} {
		for _, w := range list {
			if w.ID == 7 || w.ID == 9 {
				t.Errorf("non-due word %d must not be selected when due words exist", w.ID)
			}
		}
	}
	if len(got.NewWords) != 1 {
		t.Errorf("len(NewWords) = %d, want 1", len(got.NewWords))
	}
	if len(got.RetentionWords) < 1 {
		t.Fatalf("expected retention fallback word, got 0")
	}
	// Oldest reviewed retention word (ID 8, 2026-12-01) must be selected as fallback.
	hasID8 := false
	for _, w := range got.RetentionWords {
		if w.ID == 8 {
			hasID8 = true
		}
	}
	if !hasID8 {
		t.Errorf("expected oldest retention fallback ID 8 in RetentionWords, got %+v", got.RetentionWords)
	}

	// Ensure no duplicate word IDs in pool.
	seen := make(map[int64]bool)
	for _, list := range [][]WordItem{got.NewWords, got.UnmasteredWords, got.RetentionWords} {
		for _, w := range list {
			if seen[w.ID] {
				t.Errorf("duplicate word ID %d in pool", w.ID)
			}
			seen[w.ID] = true
		}
	}
}

func TestSelectPool_NilRNG(t *testing.T) {
	today := "2026-12-11"
	words := []WordItem{
		makeTestWord(1, "w1", "workplace", "verb", "m1", "Sentence one.", 3, today, "2026-12-01", 0),
		makeTestWord(2, "w2", "workplace", "verb", "m2", "Sentence two.", 3, today, "2026-12-01", 0),
		makeTestWord(3, "w3", "workplace", "verb", "m3", "Sentence three.", 3, today, "2026-12-01", 0),
		makeTestWord(4, "w4", "workplace", "verb", "m4", "Sentence four.", 3, today, "2026-12-01", 0),
	}
	got, err := SelectPool(words, today, nil)
	if err != nil {
		t.Fatalf("SelectPool with nil rng failed: %v", err)
	}
	if len(got.NewWords)+len(got.UnmasteredWords)+len(got.RetentionWords) != 4 {
		t.Fatalf("expected 4 words, got %+v", got)
	}
}

func TestAutoChunkSentence(t *testing.T) {
	tests := []struct {
		name       string
		sentence   string
		targetTerm string
		minChunks  int
		maxChunks  int
		wantJoined string
	}{
		{
			name:       "keeps multi-word target term intact in 4-7 chunks",
			sentence:   "We should push back on the scope before committing.",
			targetTerm: "push back on",
			minChunks:  4,
			maxChunks:  7,
			wantJoined: "We should push back on the scope before committing.",
		},
		{
			name:       "preserves original casing and trailing punctuation on target",
			sentence:   "In the meeting, Push Back On unreasonable deadlines.",
			targetTerm: "push back on",
			minChunks:  4,
			maxChunks:  7,
			wantJoined: "In the meeting, Push Back On unreasonable deadlines.",
		},
		{
			name:       "long sentence still groups into 4-7 chunks",
			sentence:   "Before we deploy the new microservice to production tonight we should double check the database migration logs.",
			targetTerm: "double check",
			minChunks:  4,
			maxChunks:  7,
			wantJoined: "Before we deploy the new microservice to production tonight we should double check the database migration logs.",
		},
		{
			name:       "short sentence produces at least 2 chunks",
			sentence:   "Let us push back.",
			targetTerm: "push back",
			minChunks:  2,
			maxChunks:  4,
			wantJoined: "Let us push back.",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			chunks := AutoChunkSentence(tc.sentence, tc.targetTerm)
			if len(chunks) < tc.minChunks || len(chunks) > tc.maxChunks {
				t.Errorf("len(chunks) = %d (%v), want in [%d, %d]", len(chunks), chunks, tc.minChunks, tc.maxChunks)
			}
			joined := strings.Join(chunks, " ")
			if joined != tc.wantJoined {
				t.Errorf("strings.Join(chunks, \" \") = %q, want %q", joined, tc.wantJoined)
			}
			if tc.targetTerm != "" {
				foundTarget := false
				for _, c := range chunks {
					if strings.Contains(strings.ToLower(c), strings.ToLower(tc.targetTerm)) {
						foundTarget = true
						break
					}
				}
				if !foundTarget {
					t.Errorf("expected targetTerm %q intact inside a single chunk, got %v", tc.targetTerm, chunks)
				}
			}
		})
	}
}

func TestBuildSessionPayload_AllFourRounds(t *testing.T) {
	rng := rand.New(rand.NewSource(42))
	today := "2026-12-11"

	// Build 12 words across categories/POS, with 2 having ScenarioJSON and 1 having TilesJSON.
	scenario1, _ := json.Marshal(map[string]any{
		"context":      "Sprint Planning",
		"prompt":       "PM adds 3 extra features mid-sprint. How do you negotiate?",
		"options":      []string{"Let's push back on the extra scope.", "Let's push up the bug.", "I resign now.", "No problem, sleep later."},
		"answer_index": 0,
		"explanation":  "Use push back on to negotiate scope politely.",
	})
	scenario2, _ := json.Marshal(map[string]any{
		"context":      "Code Review",
		"prompt":       "A PR has a subtle race condition. What do you write?",
		"options":      []string{"Could we address this race condition before merging?", "Delete the tests.", "Ignore the mutex.", "Ship it blind."},
		"answer_index": 0,
		"explanation":  "Address means handle or fix an issue.",
	})
	tiles1, _ := json.Marshal([]string{"We should", "push back on", "the scope", "before committing."})

	all := []WordItem{
		{
			ID: 1, Term: "push back on", Phonetic: "/pʊʃ bæk ɒn/", PartOfSpeech: "phrasal verb", Category: "workplace",
			MeaningVI: "thương lượng lại", ExampleEN: "We should push back on the scope before committing.", ExampleVI: "Chúng ta nên thương lượng lại phạm vi.",
			ScenarioJSON: string(scenario1), TilesJSON: string(tiles1), NoteVI: "Lịch sự hơn reject.",
			Box: 0, NextReviewAt: today,
		},
		{
			ID: 2, Term: "align on", Phonetic: "/əˈlaɪn ɒn/", PartOfSpeech: "phrasal verb", Category: "workplace",
			MeaningVI: "thống nhất về", ExampleEN: "Let us align on the acceptance criteria today.", ExampleVI: "Hãy thống nhất tiêu chí nghiệm thu.",
			NoteVI: "Hay dùng trong cuộc họp.", Box: 0, NextReviewAt: today,
		},
		{
			ID: 3, Term: "bottleneck", Phonetic: "/ˈbɒtlnek/", PartOfSpeech: "noun", Category: "developer",
			MeaningVI: "điểm nghẽn", ExampleEN: "Database I/O is our main bottleneck right now.", ExampleVI: "I/O cơ sở dữ liệu là điểm nghẽn chính.",
			NoteVI: "Chỉ chỗ tắc nghẽn hiệu năng.", Box: 0, NextReviewAt: today,
		},
		{
			ID: 4, Term: "address", Phonetic: "/əˈdres/", PartOfSpeech: "verb", Category: "developer",
			MeaningVI: "giải quyết", ExampleEN: "We must address the memory leak before release.", ExampleVI: "Ta phải giải quyết rò rỉ bộ nhớ.",
			ScenarioJSON: string(scenario2), NoteVI: "Trang trọng hơn fix.", Box: 1, NextReviewAt: today, MistakeCount: 3,
		},
		makeTestWord(5, "trade-off", "developer", "noun", "sự đánh đổi", "Every architecture choice involves a clear trade-off.", 1, today, "2026-12-10", 2),
		makeTestWord(6, "fallback", "developer", "noun", "phương án dự phòng", "Always configure a safe fallback when cache misses.", 2, today, "2026-12-08", 2),
		makeTestWord(7, "iterate", "workplace", "verb", "lặp lại cải tiến", "We will iterate on the design after user feedback.", 1, today, "2026-12-10", 1),
		makeTestWord(8, "clarify", "workplace", "verb", "làm rõ", "Could you clarify the deadline for this milestone?", 2, today, "2026-12-08", 1),
		makeTestWord(9, "mitigate", "developer", "verb", "giảm thiểu", "Rate limiting helps mitigate sudden traffic spikes.", 3, today, "2026-12-04", 0),
		makeTestWord(10, "wrap up", "workplace", "phrasal verb", "kết thúc gói gọn", "Let us wrap up the retro in five minutes.", 4, today, "2026-11-25", 0),
		makeTestWord(11, "escalate", "workplace", "verb", "báo cáo lên cấp trên", "Escalate urgent outages to the on-call lead.", 2, "2026-12-20", "2026-12-09", 0),
		makeTestWord(12, "streamline", "workplace", "verb", "tinh giản", "Automation will streamline our release pipeline.", 1, "2026-12-20", "2026-12-10", 0),
	}

	payload, err := BuildSessionPayload(all, today, rng)
	if err != nil {
		t.Fatalf("BuildSessionPayload() error: %v", err)
	}

	// IntroWords matches selected new words (IDs 1, 2, 3)
	if len(payload.IntroWords) != 3 {
		t.Fatalf("len(IntroWords) = %d, want 3", len(payload.IntroWords))
	}
	if len(payload.PoolWordIDs) != 10 {
		t.Fatalf("len(PoolWordIDs) = %d, want 10", len(payload.PoolWordIDs))
	}

	wordByID := make(map[int64]WordItem, len(all))
	for _, w := range all {
		wordByID[w.ID] = w
	}

	// Round 1 MCQ: len == len(pool), 4 unique VI choices, valid source, prefers same Category/POS
	if len(payload.Rounds.Round1MCQ) != len(payload.PoolWordIDs) {
		t.Fatalf("len(Round1MCQ) = %d, want %d", len(payload.Rounds.Round1MCQ), len(payload.PoolWordIDs))
	}
	for _, q := range payload.Rounds.Round1MCQ {
		w := wordByID[q.WordID]
		if len(q.Options) != 4 {
			t.Errorf("Round1MCQ word %d options len = %d, want 4", q.WordID, len(q.Options))
		}
		if q.AnswerIndex < 0 || q.AnswerIndex >= 4 || q.Options[q.AnswerIndex] != w.MeaningVI {
			t.Errorf("Round1MCQ word %d answer mismatch: idx=%d opts=%v want=%q", q.WordID, q.AnswerIndex, q.Options, w.MeaningVI)
		}
		seenOpts := map[string]bool{}
		for _, opt := range q.Options {
			if seenOpts[opt] {
				t.Errorf("Round1MCQ word %d has duplicate option %q", q.WordID, opt)
			}
			seenOpts[opt] = true
		}
		if q.Source != "new" && q.Source != "unmastered" && q.Source != "retention_check" {
			t.Errorf("Round1MCQ word %d invalid source %q", q.WordID, q.Source)
		}
	}

	// Round 2 FillBlank: 3-4 questions, blanked sentence contains _____, 4 unique EN choices
	if len(payload.Rounds.Round2FillBlank) < 3 || len(payload.Rounds.Round2FillBlank) > 4 {
		t.Fatalf("len(Round2FillBlank) = %d, want 3..4", len(payload.Rounds.Round2FillBlank))
	}
	for _, q := range payload.Rounds.Round2FillBlank {
		w := wordByID[q.WordID]
		if !strings.Contains(q.SentenceBlanked, "_____") {
			t.Errorf("Round2FillBlank word %d sentence %q missing _____", q.WordID, q.SentenceBlanked)
		}
		if strings.Contains(strings.ToLower(q.SentenceBlanked), strings.ToLower(w.Term)) {
			t.Errorf("Round2FillBlank word %d sentence %q still contains term %q", q.WordID, q.SentenceBlanked, w.Term)
		}
		if len(q.Options) != 4 || q.AnswerIndex < 0 || q.AnswerIndex >= 4 || q.Options[q.AnswerIndex] != w.Term {
			t.Errorf("Round2FillBlank word %d bad options/answer: idx=%d opts=%v want=%q", q.WordID, q.AnswerIndex, q.Options, w.Term)
		}
		seenOpts := map[string]bool{}
		for _, opt := range q.Options {
			if seenOpts[opt] {
				t.Errorf("Round2FillBlank word %d duplicate option %q", q.WordID, opt)
			}
			seenOpts[opt] = true
		}
	}

	// Round 2 PairMatch: 1-2 boards of 4 pairs each (2 boards for 10-word pool)
	if len(payload.Rounds.Round2PairMatch) != 2 {
		t.Fatalf("len(Round2PairMatch) = %d, want 2", len(payload.Rounds.Round2PairMatch))
	}
	for i, b := range payload.Rounds.Round2PairMatch {
		if b.BoardIndex != i {
			t.Errorf("board %d has BoardIndex=%d", i, b.BoardIndex)
		}
		if len(b.Pairs) != 4 {
			t.Errorf("board %d has %d pairs, want 4", i, len(b.Pairs))
		}
	}

	// Round 3 Scenarios: 3-4 questions, shuffles options while keeping AnswerIndex accurate, falls back when < 3 have ScenarioJSON
	if len(payload.Rounds.Round3Scenarios) < 3 || len(payload.Rounds.Round3Scenarios) > 4 {
		t.Fatalf("len(Round3Scenarios) = %d, want 3..4", len(payload.Rounds.Round3Scenarios))
	}
	foundScenario1 := false
	for _, q := range payload.Rounds.Round3Scenarios {
		if len(q.Options) != 4 || q.AnswerIndex < 0 || q.AnswerIndex >= 4 {
			t.Errorf("Round3Scenarios word %d invalid options/answer: idx=%d opts=%v", q.WordID, q.AnswerIndex, q.Options)
		}
		if q.Prompt == "" || q.Context == "" {
			t.Errorf("Round3Scenarios word %d missing prompt/context: %+v", q.WordID, q)
		}
		if q.WordID == 1 {
			foundScenario1 = true
			if q.Options[q.AnswerIndex] != "Let's push back on the extra scope." {
				t.Errorf("Round3Scenarios word 1 shuffled wrong AnswerIndex=%d -> %q", q.AnswerIndex, q.Options[q.AnswerIndex])
			}
		}
	}
	if !foundScenario1 {
		t.Errorf("expected word 1 (with ScenarioJSON) to be prioritized in Round3Scenarios")
	}

	// Round 4 WordTiles: 2-3 questions, 4-8 shuffled tiles, expected_tiles matches TilesJSON or AutoChunkSentence
	if len(payload.Rounds.Round4WordTiles) < 2 || len(payload.Rounds.Round4WordTiles) > 3 {
		t.Fatalf("len(Round4WordTiles) = %d, want 2..3", len(payload.Rounds.Round4WordTiles))
	}
	for _, q := range payload.Rounds.Round4WordTiles {
		if len(q.ExpectedTiles) < 4 || len(q.ExpectedTiles) > 8 {
			t.Errorf("Round4WordTiles word %d ExpectedTiles len = %d (%v), want 4..8", q.WordID, len(q.ExpectedTiles), q.ExpectedTiles)
		}
		if len(q.Tiles) != len(q.ExpectedTiles) {
			t.Errorf("Round4WordTiles word %d Tiles len %d != ExpectedTiles len %d", q.WordID, len(q.Tiles), len(q.ExpectedTiles))
		}
		if slices.Equal(q.Tiles, q.ExpectedTiles) {
			t.Errorf("Round4WordTiles word %d Tiles %v was not shuffled away from ExpectedTiles", q.WordID, q.Tiles)
		}
		if q.WordID == 1 {
			want := []string{"We should", "push back on", "the scope", "before committing."}
			if !slices.Equal(q.ExpectedTiles, want) {
				t.Errorf("Round4WordTiles word 1 ExpectedTiles = %v, want %v", q.ExpectedTiles, want)
			}
		}
	}
}

func TestBuildSessionPayload_NoNullArraysInJSON(t *testing.T) {
	rng := rand.New(rand.NewSource(7))
	today := "2026-12-11"
	words := []WordItem{
		makeTestWord(1, "alpha", "daily", "noun", "a1", "Alpha is first in the list today.", 1, today, "2026-12-10", 1),
		makeTestWord(2, "beta", "daily", "noun", "b2", "Beta comes right after alpha here.", 1, today, "2026-12-10", 1),
		makeTestWord(3, "gamma", "daily", "noun", "g3", "Gamma is missing from the sentence.", 1, today, "2026-12-10", 1),
		makeTestWord(4, "delta", "daily", "noun", "d4", "Delta changes quickly over time now.", 1, today, "2026-12-10", 1),
	}
	// Make word 3's example not contain "gamma" verbatim to test fill-blank fallback.
	words[2].ExampleEN = "The third letter appears in math equations."

	payload, err := BuildSessionPayload(words, today, rng)
	if err != nil {
		t.Fatalf("BuildSessionPayload() error: %v", err)
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		t.Fatalf("json.Marshal() error: %v", err)
	}
	if strings.Contains(string(raw), ":null") {
		t.Errorf("serialized JSON must not contain null arrays, got: %s", string(raw))
	}
	if len(payload.Rounds.Round2PairMatch) != 1 {
		t.Errorf("4-word pool should produce 1 PairMatch board, got %d", len(payload.Rounds.Round2PairMatch))
	}
	for _, q := range payload.Rounds.Round2FillBlank {
		if !strings.Contains(q.SentenceBlanked, "_____") {
			t.Errorf("FillBlank missing _____ on word %d: %q", q.WordID, q.SentenceBlanked)
		}
	}
}

func TestPickDistractors_PrefersSameCategoryAndPOS(t *testing.T) {
	rng := rand.New(rand.NewSource(42))
	target := makeTestWord(1, "target", "workplace", "verb", "mục tiêu", "Ex.", 0, "2026-12-11", "", 0)
	all := []WordItem{
		target,
		makeTestWord(2, "w2", "workplace", "verb", "same_cat_pos_1", "Ex.", 0, "2026-12-11", "", 0),
		makeTestWord(3, "w3", "workplace", "verb", "same_cat_pos_2", "Ex.", 0, "2026-12-11", "", 0),
		makeTestWord(4, "w4", "workplace", "noun", "same_cat_only", "Ex.", 0, "2026-12-11", "", 0),
		makeTestWord(5, "w5", "daily", "noun", "other_1", "Ex.", 0, "2026-12-11", "", 0),
		makeTestWord(6, "w6", "daily", "adj", "other_2", "Ex.", 0, "2026-12-11", "", 0),
	}

	got := pickDistractors(target, all, rng, func(w WordItem) string { return w.MeaningVI }, 3)
	if len(got) != 3 {
		t.Fatalf("len(distractors) = %d, want 3", len(got))
	}
	wantSet := map[string]bool{"same_cat_pos_1": true, "same_cat_pos_2": true, "same_cat_only": true}
	for _, d := range got {
		if !wantSet[d] {
			t.Errorf("expected same category/POS distractors, got %v", got)
		}
	}
}

func TestSelectPool_RetentionFallbackSkipsUnder7Days(t *testing.T) {
	rng := rand.New(rand.NewSource(42))
	today := "2026-12-11"
	var all []WordItem
	for i := int64(1); i <= 3; i++ {
		all = append(all, makeTestWord(i, "n", "workplace", "verb", "m", "Ex.", 0, today, "", 0))
	}
	for i := int64(4); i <= 10; i++ {
		all = append(all, makeTestWord(i, "u", "workplace", "verb", "m", "Ex.", 1, today, "2026-12-10", 1))
	}
	// Mastered word reviewed only 5 days ago (not due, and < 7 days)
	all = append(all, makeTestWord(11, "r11", "daily", "noun", "m", "Ex.", 4, "2026-12-20", "2026-12-06", 0))

	got, err := SelectPool(all, today, rng)
	if err != nil {
		t.Fatalf("SelectPool() error: %v", err)
	}
	if len(got.RetentionWords) != 0 {
		t.Errorf("expected 0 RetentionWords when only mastered word is <7 days old and pool full, got %+v", got.RetentionWords)
	}
}

func TestBuildSessionPayload_InvalidScenarioAndTilesFallback(t *testing.T) {
	rng := rand.New(rand.NewSource(9))
	today := "2026-12-11"
	words := []WordItem{
		{
			ID: 1, Term: "roll out", PartOfSpeech: "phrasal verb", Category: "developer",
			MeaningVI: "triển khai", ExampleEN: "We plan to roll out the feature tomorrow morning.",
			ScenarioJSON: "{not-json", TilesJSON: `["only-one"]`, Box: 1, NextReviewAt: today,
		},
		makeTestWord(2, "in", "daily", "prep", "trong", "Within the repo we found a bug in production.", 1, today, "2026-12-10", 1),
		makeTestWord(3, "scope", "workplace", "noun", "phạm vi", "Keep the sprint scope realistic for this week.", 1, today, "2026-12-10", 1),
		makeTestWord(4, "ship", "developer", "verb", "phát hành", "Let us ship the clean patch before Friday.", 1, today, "2026-12-10", 1),
	}

	payload, err := BuildSessionPayload(words, today, rng)
	if err != nil {
		t.Fatalf("BuildSessionPayload() error: %v", err)
	}
	if len(payload.Rounds.Round3Scenarios) < 3 {
		t.Errorf("expected >= 3 fallback scenarios, got %d", len(payload.Rounds.Round3Scenarios))
	}
	if len(payload.Rounds.Round4WordTiles) < 2 {
		t.Errorf("expected >= 2 word tile questions, got %d", len(payload.Rounds.Round4WordTiles))
	}
	blanked := blankSentence(words[1].ExampleEN, words[1].Term)
	if blanked != "Within the repo we found a bug _____ production." {
		t.Errorf("blankSentence() = %q, want word-boundary match on 'in'", blanked)
	}
}

func TestSelectPool_RetentionFallbackWithFullNonMasteredPool(t *testing.T) {
	rng := rand.New(rand.NewSource(42))
	today := "2026-12-11"

	var all []WordItem
	// 3 new words (IDs 1..3)
	for i := int64(1); i <= 3; i++ {
		all = append(all, makeTestWord(i, "n", "workplace", "verb", "m", "Ex.", 0, today, "", 0))
	}
	// 7 due unmastered words (IDs 4..10) -> non-mastered alone = 10, enough to fill pool without touching mastered backfill
	for i := int64(4); i <= 10; i++ {
		all = append(all, makeTestWord(i, "u", "workplace", "verb", "m", "Ex.", 1, today, "2026-12-10", int(11-i)))
	}
	// 2 non-due mastered words: ID 11 reviewed 8 days ago, ID 12 reviewed 10 days ago (higher ID, older review)
	all = append(all,
		makeTestWord(11, "r11", "daily", "noun", "m11", "Ex.", 4, "2026-12-20", "2026-12-03T10:00:00+07:00", 0),
		makeTestWord(12, "r12", "daily", "noun", "m12", "Ex.", 4, "2026-12-21", "2026-12-01 09:30:00", 0),
	)

	got, err := SelectPool(all, today, rng)
	if err != nil {
		t.Fatalf("SelectPool() error: %v", err)
	}
	total := len(got.NewWords) + len(got.UnmasteredWords) + len(got.RetentionWords)
	if total != 11 {
		t.Fatalf("total pool size = %d, want 11 (3 new + 7 unmastered incl. backfill + 1 retention fallback)", total)
	}
	if len(got.RetentionWords) != 1 || got.RetentionWords[0].ID != 12 {
		t.Fatalf("RetentionWords = %+v, want single fallback word ID 12 (oldest reviewed)", got.RetentionWords)
	}
}

func TestBlankSentence_UnicodeByteExpansionSafe(t *testing.T) {
	tests := []struct {
		name     string
		sentence string
		term     string
		want     string
	}{
		{
			name:     "turkish capital I with dot above before target",
			sentence: "İ a",
			term:     "a",
			want:     "İ _____",
		},
		{
			name:     "multi-byte unicode prefix and case-insensitive phrase",
			sentence: "İstanbul teams Push Back On scope.",
			term:     "push back on",
			want:     "İstanbul teams _____ scope.",
		},
		{
			name:     "multi-byte substring fallback without panic",
			sentence: "İ café!",
			term:     "café",
			want:     "İ _____!",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := blankSentence(tc.sentence, tc.term)
			if got != tc.want {
				t.Errorf("blankSentence(%q, %q) = %q, want %q", tc.sentence, tc.term, got, tc.want)
			}
		})
	}
}

func TestBlankSentence_FallbackSafety(t *testing.T) {
	tests := []struct {
		name     string
		sentence string
		term     string
		want     string
	}{
		{
			name:     "short first token 'in' does not blank standalone 'in' or 'informed'",
			sentence: "Stay in touch so everyone feels informed.",
			term:     "in the loop",
			want:     "Stay in touch so everyone feels informed. (_____)",
		},
		{
			name:     "short first token 'a' does not blank article",
			sentence: "There is a useful guideline for sizing.",
			term:     "a rule of thumb",
			want:     "There is a useful guideline for sizing. (_____)",
		},
		{
			name:     "inflected 'pushed' is not mid-word blanked when term 'push back on' is absent",
			sentence: "He pushed back on the scope.",
			term:     "push back on",
			want:     "He pushed back on the scope. (_____)",
		},
		{
			name:     "stopword first token 'with' is not blanked",
			sentence: "She finished the sprint with confidence.",
			term:     "with flying colors",
			want:     "She finished the sprint with confidence. (_____)",
		},
		{
			name:     "safe 4+ rune non-stopword first token matches on whole-word boundary",
			sentence: "He will push through the blocker.",
			term:     "push back on",
			want:     "He will _____ through the blocker.",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := blankSentence(tc.sentence, tc.term)
			if got != tc.want {
				t.Errorf("blankSentence(%q, %q) = %q, want %q", tc.sentence, tc.term, got, tc.want)
			}
		})
	}
}

func TestPoolConfigForPace_Presets(t *testing.T) {
	tests := []struct {
		pace                                  string
		wantPace                              string
		wantNew, wantReview, wantRet, wantTot int
		wantMinutes                           string
	}{
		{"low", "low", 3, 5, 1, 9, "2–3"},
		{"medium", "medium", 5, 6, 2, 13, "4–5"},
		{"high", "high", 8, 8, 2, 18, "6–8"},
		{"", "medium", 5, 6, 2, 13, "4–5"},
		{"bogus", "medium", 5, 6, 2, 13, "4–5"},
	}
	for _, tc := range tests {
		t.Run(tc.pace, func(t *testing.T) {
			cfg := PoolConfigForPace(tc.pace)
			if cfg.Pace != tc.wantPace || cfg.MaxNew != tc.wantNew || cfg.MaxReview != tc.wantReview ||
				cfg.MaxRetention != tc.wantRet || cfg.EstimatedMinutes != tc.wantMinutes || cfg.Total() != tc.wantTot {
				t.Errorf("PoolConfigForPace(%q) = %+v (total %d)", tc.pace, cfg, cfg.Total())
			}
		})
	}
}

func TestNormalizePaceAndIsValidPace(t *testing.T) {
	tests := []struct {
		in        string
		wantNorm  string
		wantValid bool
	}{
		{"low", "low", true},
		{"medium", "medium", true},
		{"high", "high", true},
		{"", "medium", false},
		{"HIGH", "medium", false},
		{"turbo", "medium", false},
	}
	for _, tc := range tests {
		if got := NormalizePace(tc.in); got != tc.wantNorm {
			t.Errorf("NormalizePace(%q) = %q, want %q", tc.in, got, tc.wantNorm)
		}
		if got := IsValidPace(tc.in); got != tc.wantValid {
			t.Errorf("IsValidPace(%q) = %v, want %v", tc.in, got, tc.wantValid)
		}
	}
}

func TestSelectPoolWithConfig_Day1StrictNewCap(t *testing.T) {
	today := "2026-12-11"
	var all []WordItem
	for i := int64(1); i <= 108; i++ {
		all = append(all, makeTestWord(i, "w", "workplace", "verb", "m", "Ex.", 0, today, "", 0))
	}
	for _, tc := range []struct {
		pace    string
		wantNew int
	}{{"low", 3}, {"medium", 5}, {"high", 8}} {
		t.Run(tc.pace, func(t *testing.T) {
			got, err := SelectPoolWithConfig(all, today, PoolConfigForPace(tc.pace), rand.New(rand.NewSource(1)))
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if len(got.NewWords) != tc.wantNew || len(got.UnmasteredWords) != 0 || len(got.RetentionWords) != 0 {
				t.Fatalf("got new=%d unm=%d ret=%d, want new=%d only", len(got.NewWords), len(got.UnmasteredWords), len(got.RetentionWords), tc.wantNew)
			}
			for i, w := range got.NewWords {
				if w.ID != int64(i+1) {
					t.Errorf("NewWords[%d].ID = %d, want oldest-first %d", i, w.ID, i+1)
				}
			}
		})
	}
}

func TestSelectPoolWithConfig_CapsPerPreset(t *testing.T) {
	today := "2026-12-11"
	var all []WordItem
	id := int64(1)
	for i := 0; i < 20; i++ { // new
		all = append(all, makeTestWord(id, "n", "workplace", "verb", "m", "Ex.", 0, today, "", 0))
		id++
	}
	for i := 0; i < 20; i++ { // unmastered due
		all = append(all, makeTestWord(id, "u", "workplace", "verb", "m", "Ex.", 1, today, "2026-12-10", i))
		id++
	}
	for i := 0; i < 20; i++ { // retention due
		all = append(all, makeTestWord(id, "r", "daily", "noun", "m", "Ex.", 3, today, "2026-12-01", 0))
		id++
	}
	for _, tc := range []struct {
		pace          string
		new, unm, ret int
	}{{"low", 3, 5, 1}, {"medium", 5, 6, 2}, {"high", 8, 8, 2}} {
		t.Run(tc.pace, func(t *testing.T) {
			got, err := SelectPoolWithConfig(all, today, PoolConfigForPace(tc.pace), rand.New(rand.NewSource(3)))
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if len(got.NewWords) != tc.new || len(got.UnmasteredWords) != tc.unm || len(got.RetentionWords) != tc.ret {
				t.Errorf("got %d/%d/%d, want %d/%d/%d", len(got.NewWords), len(got.UnmasteredWords), len(got.RetentionWords), tc.new, tc.unm, tc.ret)
			}
		})
	}
}

func TestSelectPoolWithConfig_BackfillFromDueNeverNew(t *testing.T) {
	today := "2026-12-11"
	cfg := PoolConfigForPace("low") // 3/5/1, total 9

	t.Run("spare slots with extra new words never backfill new", func(t *testing.T) {
		var all []WordItem
		id := int64(1)
		for i := 0; i < 10; i++ { // 10 new words, cap is 3
			all = append(all, makeTestWord(id, "n", "workplace", "verb", "m", "Ex.", 0, today, "", 0))
			id++
		}
		for i := 0; i < 2; i++ { // only 2 due unmastered, 0 retention
			all = append(all, makeTestWord(id, "u", "workplace", "verb", "m", "Ex.", 1, today, "2026-12-10", 1))
			id++
		}
		got, err := SelectPoolWithConfig(all, today, cfg, rand.New(rand.NewSource(5)))
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if len(got.NewWords) != 3 || len(got.UnmasteredWords) != 2 || len(got.RetentionWords) != 0 {
			t.Fatalf("got %d/%d/%d, want 3/2/0 (extra new words must not backfill)", len(got.NewWords), len(got.UnmasteredWords), len(got.RetentionWords))
		}
	})

	t.Run("unused slots backfill from unmastered due then retention due", func(t *testing.T) {
		var all []WordItem
		id := int64(1)
		for i := 0; i < 1; i++ { // 1 new (leaves 2 new slots unused)
			all = append(all, makeTestWord(id, "n", "workplace", "verb", "m", "Ex.", 0, today, "", 0))
			id++
		}
		for i := 0; i < 6; i++ { // 6 unmastered due (5 + 1 backfilled)
			all = append(all, makeTestWord(id, "u", "workplace", "verb", "m", "Ex.", 1, today, "2026-12-10", 1))
			id++
		}
		for i := 0; i < 4; i++ { // 4 retention due (1 + 1 backfilled to reach 9)
			all = append(all, makeTestWord(id, "r", "daily", "noun", "m", "Ex.", 3, today, "2026-12-01", 0))
			id++
		}
		got, err := SelectPoolWithConfig(all, today, cfg, rand.New(rand.NewSource(5)))
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if len(got.NewWords) != 1 || len(got.UnmasteredWords) != 6 || len(got.RetentionWords) != 2 {
			t.Fatalf("got %d/%d/%d, want 1/6/2 (total 9)", len(got.NewWords), len(got.UnmasteredWords), len(got.RetentionWords))
		}
	})
}

func TestSelectPoolWithConfig_AllCaughtUpExtraPractice(t *testing.T) {
	today := "2026-12-11"
	var all []WordItem
	// Nothing new, nothing due: 3 non-due unmastered + 10 non-due mastered (reviewed <7 days ago).
	for i := int64(1); i <= 3; i++ {
		all = append(all, makeTestWord(i, "u", "workplace", "verb", "m", "Ex.", 1, "2026-12-15", "2026-12-10", 0))
	}
	for i := int64(4); i <= 13; i++ {
		all = append(all, makeTestWord(i, "r", "daily", "noun", "m", "Ex.", 4, "2026-12-25", "2026-12-09", 0))
	}
	got, err := SelectPoolWithConfig(all, today, PoolConfigForPace("low"), rand.New(rand.NewSource(1)))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(got.NewWords) != 0 {
		t.Errorf("NewWords = %d, want 0", len(got.NewWords))
	}
	if len(got.UnmasteredWords) != 3 || len(got.RetentionWords) != 6 {
		t.Errorf("unm=%d ret=%d, want 3 unmastered then 6 mastered (total cap 9)", len(got.UnmasteredWords), len(got.RetentionWords))
	}
}

func TestSelectPoolWithConfig_FailsUnder4Words(t *testing.T) {
	words := []WordItem{
		makeTestWord(1, "a", "c", "noun", "m", "Ex.", 0, "2026-12-11", "", 0),
		makeTestWord(2, "b", "c", "noun", "m", "Ex.", 0, "2026-12-11", "", 0),
		makeTestWord(3, "c", "c", "noun", "m", "Ex.", 0, "2026-12-11", "", 0),
	}
	if _, err := SelectPoolWithConfig(words, "2026-12-11", PoolConfigForPace("low"), nil); !errors.Is(err, ErrInsufficientWords) {
		t.Errorf("error = %v, want ErrInsufficientWords", err)
	}
}

func TestBuildRound2PairMatch_FlexibleBoards(t *testing.T) {
	mk := func(n int) []WordItem {
		out := make([]WordItem, 0, n)
		for i := 1; i <= n; i++ {
			out = append(out, makeTestWord(int64(i), "t", "c", "noun", "m", "Ex.", 1, "2026-12-11", "", 0))
		}
		return out
	}
	tests := []struct {
		pool      int
		wantPairs []int
	}{
		{0, nil}, {1, nil}, {2, []int{2}}, {3, []int{3}}, {4, []int{4}}, {7, []int{4}}, {8, []int{4, 4}}, {18, []int{4, 4}},
	}
	for _, tc := range tests {
		boards := buildRound2PairMatch(mk(tc.pool), rand.New(rand.NewSource(1)))
		if boards == nil {
			t.Fatalf("pool %d: boards must be non-nil", tc.pool)
		}
		if len(boards) != len(tc.wantPairs) {
			t.Fatalf("pool %d: %d boards, want %d", tc.pool, len(boards), len(tc.wantPairs))
		}
		for i, b := range boards {
			if b.BoardIndex != i || len(b.Pairs) != tc.wantPairs[i] {
				t.Errorf("pool %d board %d: index=%d pairs=%d, want pairs=%d", tc.pool, i, b.BoardIndex, len(b.Pairs), tc.wantPairs[i])
			}
		}
	}
}

func TestBuildSessionPayloadWithConfig_ThreeWordPool(t *testing.T) {
	today := "2026-12-11"
	words := []WordItem{
		makeTestWord(1, "alpha", "daily", "noun", "a1", "Alpha is first in the list today.", 0, today, "", 0),
		makeTestWord(2, "beta", "daily", "noun", "b2", "Beta comes right after alpha here.", 0, today, "", 0),
		makeTestWord(3, "gamma", "daily", "noun", "g3", "Gamma is the third letter here.", 0, today, "", 0),
		makeTestWord(4, "delta", "daily", "noun", "d4", "Delta changes quickly over time now.", 0, today, "", 0),
		makeTestWord(5, "eps", "daily", "noun", "e5", "Eps is the fifth entry in the list.", 0, today, "", 0),
	}
	payload, err := BuildSessionPayloadWithConfig(words, today, PoolConfigForPace("low"), rand.New(rand.NewSource(2)))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(payload.IntroWords) != 3 || len(payload.PoolWordIDs) != 3 {
		t.Fatalf("intro=%d pool=%d, want 3/3", len(payload.IntroWords), len(payload.PoolWordIDs))
	}
	if len(payload.Rounds.Round1MCQ) != 3 {
		t.Errorf("len(Round1MCQ) = %d, want 3", len(payload.Rounds.Round1MCQ))
	}
	if len(payload.Rounds.Round2PairMatch) != 1 || len(payload.Rounds.Round2PairMatch[0].Pairs) != 3 {
		t.Errorf("Round2PairMatch = %+v, want one board with 3 pairs", payload.Rounds.Round2PairMatch)
	}
	if len(payload.Rounds.Round2FillBlank) != 3 || len(payload.Rounds.Round3Scenarios) != 3 || len(payload.Rounds.Round4WordTiles) != 3 {
		t.Errorf("fill=%d scenarios=%d tiles=%d, want 3/3/3", len(payload.Rounds.Round2FillBlank), len(payload.Rounds.Round3Scenarios), len(payload.Rounds.Round4WordTiles))
	}
	for _, q := range payload.Rounds.Round1MCQ {
		if len(q.Options) != 4 {
			t.Errorf("Round1 word %d options = %d, want 4 (distractors from all)", q.WordID, len(q.Options))
		}
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		t.Fatalf("json.Marshal() error: %v", err)
	}
	if strings.Contains(string(raw), ":null") {
		t.Errorf("serialized JSON must not contain null arrays, got: %s", string(raw))
	}
}
