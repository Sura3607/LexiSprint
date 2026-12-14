package srs

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"math/rand"
	"slices"
	"sort"
	"strings"
	"time"
	"unicode"
)

// ErrInsufficientWords is returned when fewer than 4 words are available to start a sprint.
var ErrInsufficientWords = errors.New("at least 4 words are required to start a sprint")

const retentionFallbackDays = 7

// WordItem is the pure domain mirror of a vocabulary word joined with its SRS state.
type WordItem struct {
	ID             int64  `json:"id"`
	Term           string `json:"term"`
	Phonetic       string `json:"phonetic"`
	PartOfSpeech   string `json:"part_of_speech"`
	Category       string `json:"category"`
	MeaningVI      string `json:"meaning_vi"`
	ExampleEN      string `json:"example_en"`
	ExampleVI      string `json:"example_vi"`
	ScenarioJSON   string `json:"scenario_json"`
	TilesJSON      string `json:"tiles_json"`
	NoteVI         string `json:"note_vi"`
	Box            int    `json:"box"`
	NextReviewAt   string `json:"next_review_at"`
	LastReviewedAt string `json:"last_reviewed_at"`
	CorrectCount   int    `json:"correct_count"`
	MistakeCount   int    `json:"mistake_count"`
}

// PoolSelection holds the words selected for a sprint grouped by learning bucket.
type PoolSelection struct {
	NewWords        []WordItem
	UnmasteredWords []WordItem
	RetentionWords  []WordItem
}

// IntroWord represents a new word card shown at the start of Round 1.
type IntroWord struct {
	WordID       int64  `json:"word_id"`
	Term         string `json:"term"`
	Phonetic     string `json:"phonetic"`
	PartOfSpeech string `json:"part_of_speech"`
	Category     string `json:"category"`
	MeaningVI    string `json:"meaning_vi"`
	ExampleEN    string `json:"example_en"`
	ExampleVI    string `json:"example_vi"`
	NoteVI       string `json:"note_vi"`
}

// MCQQuestion represents a Round 1 English-to-Vietnamese recognition question.
type MCQQuestion struct {
	WordID       int64    `json:"word_id"`
	Term         string   `json:"term"`
	Phonetic     string   `json:"phonetic"`
	PartOfSpeech string   `json:"part_of_speech"`
	NoteVI       string   `json:"note_vi"`
	Source       string   `json:"source"`
	Options      []string `json:"options"`
	AnswerIndex  int      `json:"answer_index"`
}

// FillBlankQuestion represents a Round 2 fill-in-the-blank question.
type FillBlankQuestion struct {
	WordID          int64    `json:"word_id"`
	SentenceBlanked string   `json:"sentence_blanked"`
	MeaningVI       string   `json:"meaning_vi"`
	Options         []string `json:"options"`
	AnswerIndex     int      `json:"answer_index"`
}

// PairMatchItem is one EN/VI vocabulary pair inside a Round 2 matching board.
type PairMatchItem struct {
	WordID    int64  `json:"word_id"`
	Term      string `json:"term"`
	MeaningVI string `json:"meaning_vi"`
}

// PairMatchBoard represents a matching board (up to 4 pairs) in Round 2.
type PairMatchBoard struct {
	BoardIndex int             `json:"board_index"`
	Pairs      []PairMatchItem `json:"pairs"`
}

// ScenarioQuestion represents a Round 3 real-world scenario multiple-choice question.
type ScenarioQuestion struct {
	WordID      int64    `json:"word_id"`
	Context     string   `json:"context"`
	Prompt      string   `json:"prompt"`
	Options     []string `json:"options"`
	AnswerIndex int      `json:"answer_index"`
	Explanation string   `json:"explanation"`
}

// WordTilesQuestion represents a Round 4 sentence assembly question.
type WordTilesQuestion struct {
	WordID        int64    `json:"word_id"`
	MeaningVI     string   `json:"meaning_vi"`
	ExampleEN     string   `json:"example_en"`
	Tiles         []string `json:"tiles"`
	ExpectedTiles []string `json:"expected_tiles"`
}

// RoundsPayload contains all generated questions across Rounds 1 through 4.
type RoundsPayload struct {
	Round1MCQ       []MCQQuestion       `json:"round1_mcq"`
	Round2FillBlank []FillBlankQuestion `json:"round2_fill_blank"`
	Round2PairMatch []PairMatchBoard    `json:"round2_pair_match"`
	Round3Scenarios []ScenarioQuestion  `json:"round3_scenarios"`
	Round4WordTiles []WordTilesQuestion `json:"round4_word_tiles"`
}

// SessionPayload is the complete deterministic sprint payload persisted on session start.
type SessionPayload struct {
	IntroWords  []IntroWord   `json:"intro_words"`
	Rounds      RoundsPayload `json:"rounds"`
	PoolWordIDs []int64       `json:"pool_word_ids"`
}

type rawScenario struct {
	Context     string   `json:"context"`
	Prompt      string   `json:"prompt"`
	Options     []string `json:"options"`
	AnswerIndex int      `json:"answer_index"`
	Explanation string   `json:"explanation"`
}

// PoolConfig holds the per-pace caps used to compose a daily sprint pool.
type PoolConfig struct {
	Pace             string
	MaxNew           int
	MaxReview        int
	MaxRetention     int
	EstimatedMinutes string
}

// Total is the maximum number of words in a sprint for this config.
func (c PoolConfig) Total() int { return c.MaxNew + c.MaxReview + c.MaxRetention }

// Daily pace identifiers.
const (
	PaceLow    = "low"
	PaceMedium = "medium"
	PaceHigh   = "high"
)

// IsValidPace reports whether pace is exactly low, medium or high.
func IsValidPace(pace string) bool {
	return pace == PaceLow || pace == PaceMedium || pace == PaceHigh
}

// NormalizePace maps unknown or empty values to the default pace (medium).
func NormalizePace(pace string) string {
	if IsValidPace(pace) {
		return pace
	}
	return PaceMedium
}

// PoolConfigForPace returns the preset for pace (unknown -> medium).
func PoolConfigForPace(pace string) PoolConfig {
	switch pace {
	case PaceLow:
		return PoolConfig{Pace: PaceLow, MaxNew: 3, MaxReview: 5, MaxRetention: 1, EstimatedMinutes: "2–3"}
	case PaceHigh:
		return PoolConfig{Pace: PaceHigh, MaxNew: 8, MaxReview: 8, MaxRetention: 2, EstimatedMinutes: "6–8"}
	default:
		return PoolConfig{Pace: PaceMedium, MaxNew: 5, MaxReview: 6, MaxRetention: 2, EstimatedMinutes: "4–5"}
	}
}

// SelectPool selects a sprint pool using the default (medium) pace.
func SelectPool(all []WordItem, todayLocal string, rng *rand.Rand) (PoolSelection, error) {
	return SelectPoolWithConfig(all, todayLocal, PoolConfigForPace(PaceMedium), rng)
}

// SelectPoolWithConfig chooses a sprint pool using Leitner priorities and the caps in cfg.
// New words are strictly capped at cfg.MaxNew and are never used as backfill.
func SelectPoolWithConfig(all []WordItem, todayLocal string, cfg PoolConfig, rng *rand.Rand) (PoolSelection, error) {
	if len(all) < 4 {
		return PoolSelection{}, ErrInsufficientWords
	}
	rng = ensureRNG(rng)

	targetSize := max(0, cfg.Total())
	sel := PoolSelection{
		NewWords:        make([]WordItem, 0, max(0, cfg.MaxNew)),
		UnmasteredWords: make([]WordItem, 0, max(0, cfg.MaxReview)),
		RetentionWords:  make([]WordItem, 0, max(0, cfg.MaxRetention)),
	}
	used := make(map[int64]bool, targetSize)

	var newCandidates, unmasteredDue, unmasteredNonDue, retentionDue, masteredAll []WordItem
	for _, w := range all {
		switch {
		case w.Box <= 0:
			newCandidates = append(newCandidates, w)
		case w.Box <= 2:
			if isDueOn(w.NextReviewAt, todayLocal) {
				unmasteredDue = append(unmasteredDue, w)
			} else {
				unmasteredNonDue = append(unmasteredNonDue, w)
			}
		default:
			masteredAll = append(masteredAll, w)
			if isDueOn(w.NextReviewAt, todayLocal) {
				retentionDue = append(retentionDue, w)
			}
		}
	}

	sortByID(newCandidates)
	sortUnmastered(unmasteredDue)
	sortUnmastered(unmasteredNonDue)
	rng.Shuffle(len(retentionDue), func(i, j int) { retentionDue[i], retentionDue[j] = retentionDue[j], retentionDue[i] })

	// 1. New words (up to MaxNew, oldest ingested first).
	for _, w := range newCandidates {
		if len(sel.NewWords) >= cfg.MaxNew {
			break
		}
		sel.NewWords = append(sel.NewWords, w)
		used[w.ID] = true
	}

	// 2. Unmastered due words (MistakeCount DESC, NextReviewAt ASC, ID ASC).
	for _, w := range unmasteredDue {
		if len(sel.UnmasteredWords) >= cfg.MaxReview {
			break
		}
		sel.UnmasteredWords = append(sel.UnmasteredWords, w)
		used[w.ID] = true
	}

	// 3. Retention check (random due; fallback to 1 oldest >= 7 days since LastReviewedAt).
	for _, w := range retentionDue {
		if len(sel.RetentionWords) >= cfg.MaxRetention {
			break
		}
		sel.RetentionWords = append(sel.RetentionWords, w)
		used[w.ID] = true
	}
	if len(sel.RetentionWords) == 0 && cfg.MaxRetention > 0 {
		if fb, ok := pickRetentionFallback(masteredAll, todayLocal); ok {
			sel.RetentionWords = append(sel.RetentionWords, fb)
			used[fb.ID] = true
		}
	}

	total := func() int {
		return len(sel.NewWords) + len(sel.UnmasteredWords) + len(sel.RetentionWords)
	}
	appendUnused := func(dst *[]WordItem, src []WordItem) {
		for _, w := range src {
			if total() >= targetSize {
				return
			}
			if used[w.ID] {
				continue
			}
			*dst = append(*dst, w)
			used[w.ID] = true
		}
	}

	// 4. Backfill free slots from due reviews only (never new words).
	appendUnused(&sel.UnmasteredWords, unmasteredDue)
	appendUnused(&sel.RetentionWords, retentionDue)

	// 5. Nothing new and nothing due: extra practice so a sprint can still run.
	if total() == 0 {
		appendUnused(&sel.UnmasteredWords, unmasteredNonDue)
		sortMasteredForBackfill(masteredAll)
		appendUnused(&sel.RetentionWords, masteredAll)
	}

	return sel, nil
}

// AutoChunkSentence splits a sentence into thumb-friendly chunks (targeting 4-7 chunks
// when long enough, or >= 2 on short sentences) while keeping targetTerm intact.
func AutoChunkSentence(sentence string, targetTerm string) []string {
	tokens := strings.Fields(sentence)
	if len(tokens) == 0 {
		return make([]string, 0)
	}
	if len(tokens) == 1 {
		return tokens
	}

	start, end, found := findTargetTokenSpan(tokens, targetTerm)
	if !found {
		targetCount := len(tokens)
		if targetCount > 7 {
			targetCount = 6
		}
		return partitionTokens(tokens, targetCount)
	}

	prefix := tokens[:start]
	locked := strings.Join(tokens[start:end], " ")
	suffix := tokens[end:]

	rawUnits := len(prefix) + 1 + len(suffix)
	if rawUnits <= 7 {
		out := make([]string, 0, rawUnits)
		out = append(out, prefix...)
		out = append(out, locked)
		out = append(out, suffix...)
		return out
	}

	const targetTotal = 6
	avail := targetTotal - 1
	prefixSlots, suffixSlots := allocateSideSlots(len(prefix), len(suffix), avail)

	out := make([]string, 0, targetTotal)
	if prefixSlots > 0 {
		out = append(out, partitionTokens(prefix, prefixSlots)...)
	}
	out = append(out, locked)
	if suffixSlots > 0 {
		out = append(out, partitionTokens(suffix, suffixSlots)...)
	}
	return out
}

// BuildSessionPayload selects a sprint pool and generates all 4 interactive rounds.
func BuildSessionPayload(all []WordItem, todayLocal string, rng *rand.Rand) (SessionPayload, error) {
	return BuildSessionPayloadWithConfig(all, todayLocal, PoolConfigForPace(PaceMedium), rng)
}

// GenerateSessionWithConfig is an alias of BuildSessionPayloadWithConfig.
func GenerateSessionWithConfig(all []WordItem, todayLocal string, cfg PoolConfig, rng *rand.Rand) (SessionPayload, error) {
	return BuildSessionPayloadWithConfig(all, todayLocal, cfg, rng)
}

// BuildSessionPayloadWithConfig selects a pool using cfg and generates all 4 interactive rounds.
func BuildSessionPayloadWithConfig(all []WordItem, todayLocal string, cfg PoolConfig, rng *rand.Rand) (SessionPayload, error) {
	rng = ensureRNG(rng)

	sel, err := SelectPoolWithConfig(all, todayLocal, cfg, rng)
	if err != nil {
		return SessionPayload{}, err
	}

	type taggedWord struct {
		word   WordItem
		source string
	}

	poolSize := len(sel.NewWords) + len(sel.UnmasteredWords) + len(sel.RetentionWords)
	taggedPool := make([]taggedWord, 0, poolSize)
	pool := make([]WordItem, 0, poolSize)
	poolWordIDs := make([]int64, 0, poolSize)
	introWords := make([]IntroWord, 0, len(sel.NewWords))

	for _, w := range sel.NewWords {
		introWords = append(introWords, IntroWord{
			WordID:       w.ID,
			Term:         w.Term,
			Phonetic:     w.Phonetic,
			PartOfSpeech: w.PartOfSpeech,
			Category:     w.Category,
			MeaningVI:    w.MeaningVI,
			ExampleEN:    w.ExampleEN,
			ExampleVI:    w.ExampleVI,
			NoteVI:       w.NoteVI,
		})
		taggedPool = append(taggedPool, taggedWord{word: w, source: "new"})
		pool = append(pool, w)
		poolWordIDs = append(poolWordIDs, w.ID)
	}
	for _, w := range sel.UnmasteredWords {
		taggedPool = append(taggedPool, taggedWord{word: w, source: "unmastered"})
		pool = append(pool, w)
		poolWordIDs = append(poolWordIDs, w.ID)
	}
	for _, w := range sel.RetentionWords {
		taggedPool = append(taggedPool, taggedWord{word: w, source: "retention_check"})
		pool = append(pool, w)
		poolWordIDs = append(poolWordIDs, w.ID)
	}

	// Round 1: all pool words shuffled.
	shuffledR1 := slices.Clone(taggedPool)
	rng.Shuffle(len(shuffledR1), func(i, j int) { shuffledR1[i], shuffledR1[j] = shuffledR1[j], shuffledR1[i] })
	round1 := make([]MCQQuestion, 0, len(shuffledR1))
	for _, tw := range shuffledR1 {
		distractors := pickDistractors(tw.word, all, rng, func(w WordItem) string { return w.MeaningVI }, 3)
		opts, ansIdx := shuffleOptionsWithAnswer(tw.word.MeaningVI, distractors, rng)
		round1 = append(round1, MCQQuestion{
			WordID:       tw.word.ID,
			Term:         tw.word.Term,
			Phonetic:     tw.word.Phonetic,
			PartOfSpeech: tw.word.PartOfSpeech,
			NoteVI:       tw.word.NoteVI,
			Source:       tw.source,
			Options:      opts,
			AnswerIndex:  ansIdx,
		})
	}

	round2FillBlank := buildRound2FillBlank(pool, all, rng)
	round2PairMatch := buildRound2PairMatch(pool, rng)
	round3Scenarios := buildRound3Scenarios(pool, all, rng)
	round4WordTiles := buildRound4WordTiles(pool, rng)

	return SessionPayload{
		IntroWords: introWords,
		Rounds: RoundsPayload{
			Round1MCQ:       round1,
			Round2FillBlank: round2FillBlank,
			Round2PairMatch: round2PairMatch,
			Round3Scenarios: round3Scenarios,
			Round4WordTiles: round4WordTiles,
		},
		PoolWordIDs: poolWordIDs,
	}, nil
}

func buildRound2FillBlank(pool, all []WordItem, rng *rand.Rand) []FillBlankQuestion {
	targetCount := min(4, len(pool))
	candidates := shuffledCopy(pool, rng)
	out := make([]FillBlankQuestion, 0, targetCount)

	for _, w := range candidates[:targetCount] {
		distractors := pickDistractors(w, all, rng, func(item WordItem) string { return item.Term }, 3)
		opts, ansIdx := shuffleOptionsWithAnswer(w.Term, distractors, rng)
		out = append(out, FillBlankQuestion{
			WordID:          w.ID,
			SentenceBlanked: blankSentence(w.ExampleEN, w.Term),
			MeaningVI:       w.MeaningVI,
			Options:         opts,
			AnswerIndex:     ansIdx,
		})
	}
	return out
}

func buildRound2PairMatch(pool []WordItem, rng *rand.Rand) []PairMatchBoard {
	if len(pool) < 2 {
		return make([]PairMatchBoard, 0)
	}
	// <4 words: one board with all pairs; 4..7: one board of 4; >=8: two boards of 4.
	boardCount, perBoard := 1, min(4, len(pool))
	if len(pool) >= 8 {
		boardCount = 2
	}

	candidates := shuffledCopy(pool, rng)
	boards := make([]PairMatchBoard, 0, boardCount)
	for b := 0; b < boardCount; b++ {
		start := b * perBoard
		pairs := make([]PairMatchItem, 0, perBoard)
		for _, w := range candidates[start : start+perBoard] {
			pairs = append(pairs, PairMatchItem{
				WordID:    w.ID,
				Term:      w.Term,
				MeaningVI: w.MeaningVI,
			})
		}
		boards = append(boards, PairMatchBoard{
			BoardIndex: b,
			Pairs:      pairs,
		})
	}
	return boards
}

func buildRound3Scenarios(pool, all []WordItem, rng *rand.Rand) []ScenarioQuestion {
	shuffled := shuffledCopy(pool, rng)
	withScenario := make([]ScenarioQuestion, 0, len(shuffled))
	withoutScenario := make([]WordItem, 0, len(shuffled))

	for _, w := range shuffled {
		if q, ok := parseAndShuffleScenario(w, rng); ok {
			withScenario = append(withScenario, q)
		} else {
			withoutScenario = append(withoutScenario, w)
		}
	}

	if len(withScenario) >= 3 {
		return withScenario[:min(4, len(withScenario))]
	}

	targetCount := min(4, len(pool))
	out := make([]ScenarioQuestion, 0, targetCount)
	out = append(out, withScenario...)
	for _, w := range withoutScenario {
		if len(out) >= targetCount {
			break
		}
		out = append(out, buildFallbackScenario(w, all, rng))
	}
	return out
}

func parseAndShuffleScenario(w WordItem, rng *rand.Rand) (ScenarioQuestion, bool) {
	if strings.TrimSpace(w.ScenarioJSON) == "" {
		return ScenarioQuestion{}, false
	}
	var raw rawScenario
	if err := json.Unmarshal([]byte(w.ScenarioJSON), &raw); err != nil {
		return ScenarioQuestion{}, false
	}
	if strings.TrimSpace(raw.Prompt) == "" || len(raw.Options) != 4 || raw.AnswerIndex < 0 || raw.AnswerIndex >= 4 {
		return ScenarioQuestion{}, false
	}

	perm := rng.Perm(4)
	opts := make([]string, 4)
	ansIdx := 0
	for newIdx, origIdx := range perm {
		opts[newIdx] = raw.Options[origIdx]
		if origIdx == raw.AnswerIndex {
			ansIdx = newIdx
		}
	}

	ctx := strings.TrimSpace(raw.Context)
	if ctx == "" {
		ctx = nonEmptyOr(w.Category, "Daily")
	}

	return ScenarioQuestion{
		WordID:      w.ID,
		Context:     ctx,
		Prompt:      raw.Prompt,
		Options:     opts,
		AnswerIndex: ansIdx,
		Explanation: raw.Explanation,
	}, true
}

func buildFallbackScenario(w WordItem, all []WordItem, rng *rand.Rand) ScenarioQuestion {
	ctx := nonEmptyOr(w.Category, "Daily")
	prompt := fmt.Sprintf("Which English word or phrase best matches %q?", w.MeaningVI)
	if strings.TrimSpace(w.ExampleVI) != "" {
		prompt = fmt.Sprintf("Which English word or phrase best fits: %q (%s)?", w.ExampleVI, w.MeaningVI)
	}
	distractors := pickDistractors(w, all, rng, func(item WordItem) string { return item.Term }, 3)
	opts, ansIdx := shuffleOptionsWithAnswer(w.Term, distractors, rng)

	return ScenarioQuestion{
		WordID:      w.ID,
		Context:     ctx,
		Prompt:      prompt,
		Options:     opts,
		AnswerIndex: ansIdx,
		Explanation: nonEmptyOr(w.NoteVI, w.ExampleEN),
	}
}

func buildRound4WordTiles(pool []WordItem, rng *rand.Rand) []WordTilesQuestion {
	targetCount := min(3, len(pool))
	shuffled := shuffledCopy(pool, rng)

	type tileCandidate struct {
		word     WordItem
		expected []string
		hasJSON  bool
	}

	var withJSON, generated []tileCandidate
	for _, w := range shuffled {
		if expected, ok := parseTilesJSON(w.TilesJSON); ok {
			withJSON = append(withJSON, tileCandidate{word: w, expected: expected, hasJSON: true})
			continue
		}
		expected := AutoChunkSentence(w.ExampleEN, w.Term)
		if len(expected) >= 2 {
			generated = append(generated, tileCandidate{word: w, expected: expected})
		}
	}

	ordered := make([]tileCandidate, 0, len(withJSON)+len(generated))
	ordered = append(ordered, withJSON...)
	ordered = append(ordered, generated...)

	out := make([]WordTilesQuestion, 0, min(targetCount, len(ordered)))
	for _, c := range ordered[:min(targetCount, len(ordered))] {
		tiles := shuffleDistinct(c.expected, rng)
		out = append(out, WordTilesQuestion{
			WordID:        c.word.ID,
			MeaningVI:     c.word.MeaningVI,
			ExampleEN:     c.word.ExampleEN,
			Tiles:         tiles,
			ExpectedTiles: c.expected,
		})
	}
	return out
}

func parseTilesJSON(raw string) ([]string, bool) {
	if strings.TrimSpace(raw) == "" {
		return nil, false
	}
	var parsed []string
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		return nil, false
	}
	cleaned := make([]string, 0, len(parsed))
	for _, t := range parsed {
		if s := strings.TrimSpace(t); s != "" {
			cleaned = append(cleaned, s)
		}
	}
	if len(cleaned) < 2 {
		return nil, false
	}
	return cleaned, true
}

func shuffleDistinct(expected []string, rng *rand.Rand) []string {
	tiles := slices.Clone(expected)
	if len(tiles) < 2 || allEqual(tiles) {
		return tiles
	}
	for attempt := 0; attempt < 10; attempt++ {
		rng.Shuffle(len(tiles), func(i, j int) { tiles[i], tiles[j] = tiles[j], tiles[i] })
		if !slices.Equal(tiles, expected) {
			return tiles
		}
	}
	// Guaranteed swap of two non-equal elements if random shuffles matched original order.
	for i := 1; i < len(tiles); i++ {
		if tiles[i] != tiles[0] {
			tiles[0], tiles[i] = tiles[i], tiles[0]
			break
		}
	}
	return tiles
}

func allEqual(items []string) bool {
	if len(items) < 2 {
		return true
	}
	for _, s := range items[1:] {
		if s != items[0] {
			return false
		}
	}
	return true
}

func pickDistractors(target WordItem, all []WordItem, rng *rand.Rand, valueFn func(WordItem) string, count int) []string {
	targetVal := strings.TrimSpace(valueFn(target))
	seen := map[string]bool{
		strings.ToLower(targetVal): true,
	}

	tiers := make([][]WordItem, 4)
	for _, w := range all {
		if w.ID == target.ID {
			continue
		}
		tier := 0
		sameCat := target.Category != "" && strings.EqualFold(w.Category, target.Category)
		samePOS := target.PartOfSpeech != "" && strings.EqualFold(w.PartOfSpeech, target.PartOfSpeech)
		switch {
		case sameCat && samePOS:
			tier = 0
		case sameCat:
			tier = 1
		case samePOS:
			tier = 2
		default:
			tier = 3
		}
		tiers[tier] = append(tiers[tier], w)
	}

	distractors := make([]string, 0, count)
	for _, group := range tiers {
		rng.Shuffle(len(group), func(i, j int) { group[i], group[j] = group[j], group[i] })
		for _, w := range group {
			if len(distractors) >= count {
				return distractors
			}
			val := strings.TrimSpace(valueFn(w))
			if val == "" {
				continue
			}
			key := strings.ToLower(val)
			if seen[key] {
				continue
			}
			seen[key] = true
			distractors = append(distractors, val)
		}
	}
	return distractors
}

func shuffleOptionsWithAnswer(correct string, distractors []string, rng *rand.Rand) ([]string, int) {
	raw := make([]string, 0, 1+len(distractors))
	raw = append(raw, correct)
	raw = append(raw, distractors...)

	perm := rng.Perm(len(raw))
	opts := make([]string, len(raw))
	ansIdx := 0
	for newIdx, origIdx := range perm {
		opts[newIdx] = raw[origIdx]
		if origIdx == 0 {
			ansIdx = newIdx
		}
	}
	return opts, ansIdx
}

func blankSentence(sentence, term string) string {
	trimmed := strings.TrimSpace(sentence)
	if trimmed == "" {
		return "_____"
	}
	if replaced, ok := replaceFirstCaseInsensitive(trimmed, term, "_____", true); ok {
		return replaced
	}
	if fields := strings.Fields(term); len(fields) > 0 && isSafeFallbackToken(fields[0]) {
		if replaced, ok := replaceFirstCaseInsensitive(trimmed, fields[0], "_____", false); ok {
			return replaced
		}
	}
	return trimmed + " (_____)"
}

func isSafeFallbackToken(token string) bool {
	if len([]rune(token)) < 4 {
		return false
	}
	switch strings.ToLower(token) {
	case "that", "this", "with", "from", "into", "over", "have", "will":
		return false
	default:
		return true
	}
}

func replaceFirstCaseInsensitive(s, target, repl string, allowSubstring bool) (string, bool) {
	t := strings.TrimSpace(target)
	if t == "" {
		return s, false
	}

	targetRunes := []rune(t)
	n := len(targetRunes)
	if n == 0 {
		return s, false
	}

	sRunes := make([]rune, 0, len(s))
	byteOffsets := make([]int, 0, len(s)+1)
	for byteIdx, r := range s {
		sRunes = append(sRunes, r)
		byteOffsets = append(byteOffsets, byteIdx)
	}
	byteOffsets = append(byteOffsets, len(s))

	if n > len(sRunes) {
		return s, false
	}

	// Prefer a whole-word/phrase boundary match first, then optionally fall back to substring match.
	firstSub := -1
	for i := 0; i <= len(sRunes)-n; i++ {
		if !strings.EqualFold(string(sRunes[i:i+n]), t) {
			continue
		}
		if firstSub < 0 {
			firstSub = i
		}
		leftOK := i == 0 || !isWordRune(sRunes[i-1])
		rightOK := i+n == len(sRunes) || !isWordRune(sRunes[i+n])
		if leftOK && rightOK {
			return s[:byteOffsets[i]] + repl + s[byteOffsets[i+n]:], true
		}
	}
	if allowSubstring && firstSub >= 0 {
		return s[:byteOffsets[firstSub]] + repl + s[byteOffsets[firstSub+n]:], true
	}
	return s, false
}

func isWordRune(r rune) bool {
	return unicode.IsLetter(r) || unicode.IsDigit(r)
}

func ensureRNG(rng *rand.Rand) *rand.Rand {
	if rng != nil {
		return rng
	}
	return rand.New(rand.NewSource(time.Now().UnixNano()))
}

func shuffledCopy(items []WordItem, rng *rand.Rand) []WordItem {
	cp := slices.Clone(items)
	rng.Shuffle(len(cp), func(i, j int) { cp[i], cp[j] = cp[j], cp[i] })
	return cp
}

func sortByID(items []WordItem) {
	sort.Slice(items, func(i, j int) bool {
		return items[i].ID < items[j].ID
	})
}

func sortUnmastered(items []WordItem) {
	sort.Slice(items, func(i, j int) bool {
		if items[i].MistakeCount != items[j].MistakeCount {
			return items[i].MistakeCount > items[j].MistakeCount
		}
		if items[i].NextReviewAt != items[j].NextReviewAt {
			return items[i].NextReviewAt < items[j].NextReviewAt
		}
		return items[i].ID < items[j].ID
	})
}

func sortMasteredForBackfill(items []WordItem) {
	sort.Slice(items, func(i, j int) bool {
		ti, oki := parseReviewDate(items[i].LastReviewedAt)
		tj, okj := parseReviewDate(items[j].LastReviewedAt)
		if oki && okj && !ti.Equal(tj) {
			return ti.Before(tj)
		}
		if oki != okj {
			return oki
		}
		if items[i].NextReviewAt != items[j].NextReviewAt {
			return items[i].NextReviewAt < items[j].NextReviewAt
		}
		return items[i].ID < items[j].ID
	})
}

func isDueOn(nextReviewAt, todayLocal string) bool {
	trimmed := strings.TrimSpace(nextReviewAt)
	if trimmed == "" {
		return true
	}
	nextDate, ok1 := parseReviewDate(trimmed)
	todayDate, ok2 := parseReviewDate(todayLocal)
	if ok1 && ok2 {
		return !nextDate.After(todayDate)
	}
	return trimmed <= todayLocal
}

func pickRetentionFallback(mastered []WordItem, todayLocal string) (WordItem, bool) {
	todayDate, ok := parseReviewDate(todayLocal)
	if !ok {
		return WordItem{}, false
	}

	var best WordItem
	var bestTime time.Time
	found := false

	for _, w := range mastered {
		reviewedAt, ok := parseReviewDate(w.LastReviewedAt)
		if !ok {
			continue
		}
		days := int(todayDate.Sub(reviewedAt).Hours() / 24)
		if days < retentionFallbackDays {
			continue
		}
		if !found || reviewedAt.Before(bestTime) || (reviewedAt.Equal(bestTime) && w.ID < best.ID) {
			best = w
			bestTime = reviewedAt
			found = true
		}
	}
	return best, found
}

func parseReviewDate(raw string) (time.Time, bool) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return time.Time{}, false
	}
	layouts := []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02 15:04:05",
		"2006-01-02",
	}
	for _, layout := range layouts {
		if t, err := time.Parse(layout, s); err == nil {
			return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC), true
		}
	}
	return time.Time{}, false
}

func findTargetTokenSpan(tokens []string, targetTerm string) (int, int, bool) {
	termTokens := strings.Fields(targetTerm)
	if len(termTokens) == 0 || len(termTokens) > len(tokens) {
		return 0, 0, false
	}
	for i := 0; i <= len(tokens)-len(termTokens); i++ {
		matched := true
		for j := 0; j < len(termTokens); j++ {
			a := tokens[i+j]
			b := termTokens[j]
			if !strings.EqualFold(a, b) && !strings.EqualFold(stripOuterPunct(a), stripOuterPunct(b)) {
				matched = false
				break
			}
		}
		if matched {
			return i, i + len(termTokens), true
		}
	}
	return 0, 0, false
}

func stripOuterPunct(s string) string {
	return strings.TrimFunc(s, func(r rune) bool {
		return unicode.IsPunct(r) || unicode.IsSymbol(r)
	})
}

func allocateSideSlots(prefixLen, suffixLen, avail int) (int, int) {
	if prefixLen == 0 {
		return 0, min(avail, suffixLen)
	}
	if suffixLen == 0 {
		return min(avail, prefixLen), 0
	}
	p := int(math.Round(float64(avail) * float64(prefixLen) / float64(prefixLen+suffixLen)))
	p = max(1, min(p, min(prefixLen, avail-1)))
	s := min(suffixLen, avail-p)
	if s < 1 {
		s = 1
		p = min(prefixLen, avail-s)
	}
	return p, s
}

func partitionTokens(tokens []string, numChunks int) []string {
	if len(tokens) == 0 || numChunks <= 0 {
		return make([]string, 0)
	}
	if numChunks >= len(tokens) {
		return slices.Clone(tokens)
	}
	out := make([]string, 0, numChunks)
	base := len(tokens) / numChunks
	rem := len(tokens) % numChunks
	idx := 0
	for i := 0; i < numChunks; i++ {
		size := base
		if i < rem {
			size++
		}
		out = append(out, strings.Join(tokens[idx:idx+size], " "))
		idx += size
	}
	return out
}

func nonEmptyOr(val, fallback string) string {
	if s := strings.TrimSpace(val); s != "" {
		return s
	}
	return fallback
}
