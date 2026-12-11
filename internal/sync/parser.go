package sync

import (
	"bufio"
	"bytes"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"

	"github.com/lexisprint/lexisprint/internal/db"
)

const (
	colTerm = iota
	colPhonetic
	colPartOfSpeech
	colCEFRLevel
	colCategory
	colMeaningVI
	colExampleEN
	colExampleVI
	colScenarioContext
	colScenarioPrompt
	colScenarioOptions
	colWordTiles
	colNoteVI
	colUpdatedAt
)

var utf8BOM = []byte{0xEF, 0xBB, 0xBF}

// Scenario represents the Round 3 multiple-choice context payload stored in words.scenario_json.
type Scenario struct {
	Context     string   `json:"context"`
	Prompt      string   `json:"prompt"`
	Options     []string `json:"options"`
	AnswerIndex int      `json:"answer_index"`
	Explanation string   `json:"explanation"`
}

// ParseCSV parses a 1-way Google Sheets CSV export (columns A:M) into normalized db.Word values.
// It strips an optional UTF-8 BOM, skips the row-1 header ("term"), ignores completely blank rows,
// and counts data rows missing required fields (term, meaning_vi, example_en) in skipped.
func ParseCSV(r io.Reader) ([]db.Word, int, error) {
	if r == nil {
		return nil, 0, errors.New("parse csv: nil reader")
	}

	br := bufio.NewReader(r)
	if peek, err := br.Peek(len(utf8BOM)); err == nil && bytes.Equal(peek, utf8BOM) {
		_, _ = br.Discard(len(utf8BOM))
	}

	cr := csv.NewReader(br)
	cr.FieldsPerRecord = -1

	var words []db.Word
	skipped := 0
	rowNum := 0

	for {
		rec, err := cr.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		rowNum++
		if err != nil {
			return nil, 0, fmt.Errorf("parse csv row %d: %w", rowNum, err)
		}

		if rowNum == 1 && len(rec) > 0 {
			rec[0] = strings.TrimPrefix(rec[0], "\uFEFF")
		}
		if isBlankRow(rec) {
			continue
		}

		term := cell(rec, colTerm)
		if rowNum == 1 && strings.EqualFold(term, "term") {
			continue
		}

		meaningVI := cell(rec, colMeaningVI)
		exampleEN := cell(rec, colExampleEN)
		if term == "" || meaningVI == "" || exampleEN == "" {
			skipped++
			continue
		}

		cefrLevel := cell(rec, colCEFRLevel)
		if cefrLevel == "" {
			cefrLevel = "B2"
		}
		category := strings.ToLower(cell(rec, colCategory))
		if category == "" {
			category = "general"
		}
		noteVI := cell(rec, colNoteVI)

		scenarioJSON, err := buildScenarioJSON(
			cell(rec, colScenarioContext),
			cell(rec, colScenarioPrompt),
			cell(rec, colScenarioOptions),
			noteVI,
		)
		if err != nil {
			return nil, 0, fmt.Errorf("parse csv row %d scenario: %w", rowNum, err)
		}

		tilesJSON, err := buildTilesJSON(cell(rec, colWordTiles))
		if err != nil {
			return nil, 0, fmt.Errorf("parse csv row %d tiles: %w", rowNum, err)
		}

		words = append(words, db.Word{
			SourceKey:    strings.ToLower(term),
			Term:         term,
			Phonetic:     cell(rec, colPhonetic),
			PartOfSpeech: cell(rec, colPartOfSpeech),
			CEFRLevel:    cefrLevel,
			Category:     category,
			MeaningVI:    meaningVI,
			ExampleEN:    exampleEN,
			ExampleVI:    cell(rec, colExampleVI),
			ScenarioJSON: scenarioJSON,
			TilesJSON:    tilesJSON,
			NoteVI:         noteVI,
			SheetRowNum:    rowNum,
			SheetUpdatedAt: cell(rec, colUpdatedAt),
		})
	}

	return words, skipped, nil
}

func cell(rec []string, idx int) string {
	if idx < 0 || idx >= len(rec) {
		return ""
	}
	return strings.TrimSpace(rec[idx])
}

func isBlankRow(rec []string) bool {
	for _, c := range rec {
		if strings.TrimSpace(c) != "" {
			return false
		}
	}
	return true
}

func splitPipeTrimmed(raw string) []string {
	if raw == "" {
		return nil
	}
	parts := strings.Split(raw, "|")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func buildScenarioJSON(contextBadge, prompt, rawOptions, explanation string) (string, error) {
	if prompt == "" || rawOptions == "" {
		return "", nil
	}
	parts := strings.Split(rawOptions, "|")
	if len(parts) < 4 {
		return "", nil
	}
	opts := make([]string, 4)
	for i := 0; i < 4; i++ {
		trimmed := strings.TrimSpace(parts[i])
		if trimmed == "" {
			return "", nil
		}
		opts[i] = trimmed
	}
	b, err := json.Marshal(Scenario{
		Context:     contextBadge,
		Prompt:      prompt,
		Options:     opts,
		AnswerIndex: 0,
		Explanation: explanation,
	})
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func buildTilesJSON(rawTiles string) (string, error) {
	tiles := splitPipeTrimmed(rawTiles)
	if len(tiles) == 0 {
		return "", nil
	}
	b, err := json.Marshal(tiles)
	if err != nil {
		return "", err
	}
	return string(b), nil
}
