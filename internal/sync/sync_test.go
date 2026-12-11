package sync

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/lexisprint/lexisprint/internal/db"
)

func openTestStore(t *testing.T) *db.Store {
	t.Helper()
	store, err := db.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("db.Open: %v", err)
	}
	t.Cleanup(func() {
		_ = store.Close()
	})
	return store
}

func TestParseCSV_ValidAndMalformedRows(t *testing.T) {
	t.Run("valid 13-col row with BOM and full normalization", func(t *testing.T) {
		csvData := "\uFEFFterm,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en,example_vi,scenario_context,scenario_prompt,scenario_options,word_tiles,note_vi\n" +
			`"  Push Back On  ", /pʊʃ bæk ɒn/ , phrasal verb , B2 , workplace , thương lượng giảm bớt , We should push back on the scope. , Chúng ta nên thương lượng lại phạm vi. , Sprint Planning , PM adds 3 features mid-sprint. ,"Let's push back on the scope|No way|I quit|Whatever","We should | push back on | the scope.", Dùng lịch sự hơn reject.` + "\n"

		words, skipped, err := ParseCSV(strings.NewReader(csvData))
		if err != nil {
			t.Fatalf("ParseCSV unexpected error: %v", err)
		}
		if skipped != 0 {
			t.Fatalf("expected skipped=0, got %d", skipped)
		}
		if len(words) != 1 {
			t.Fatalf("expected 1 word, got %d", len(words))
		}

		w := words[0]
		if w.SourceKey != "push back on" {
			t.Errorf("SourceKey = %q, want %q", w.SourceKey, "push back on")
		}
		if w.Term != "Push Back On" {
			t.Errorf("Term = %q, want %q", w.Term, "Push Back On")
		}
		if w.Phonetic != "/pʊʃ bæk ɒn/" {
			t.Errorf("Phonetic = %q, want %q", w.Phonetic, "/pʊʃ bæk ɒn/")
		}
		if w.PartOfSpeech != "phrasal verb" {
			t.Errorf("PartOfSpeech = %q, want %q", w.PartOfSpeech, "phrasal verb")
		}
		if w.CEFRLevel != "B2" || w.Category != "workplace" {
			t.Errorf("CEFR/Category = (%q, %q), want (B2, workplace)", w.CEFRLevel, w.Category)
		}
		if w.SheetRowNum != 2 {
			t.Errorf("SheetRowNum = %d, want 2", w.SheetRowNum)
		}
		if w.NoteVI != "Dùng lịch sự hơn reject." {
			t.Errorf("NoteVI = %q, want %q", w.NoteVI, "Dùng lịch sự hơn reject.")
		}

		var sc struct {
			Context     string   `json:"context"`
			Prompt      string   `json:"prompt"`
			Options     []string `json:"options"`
			AnswerIndex int      `json:"answer_index"`
			Explanation string   `json:"explanation"`
		}
		if err := json.Unmarshal([]byte(w.ScenarioJSON), &sc); err != nil {
			t.Fatalf("invalid ScenarioJSON %q: %v", w.ScenarioJSON, err)
		}
		if sc.Context != "Sprint Planning" {
			t.Errorf("scenario.context = %q, want %q", sc.Context, "Sprint Planning")
		}
		if sc.Prompt != "PM adds 3 features mid-sprint." {
			t.Errorf("scenario.prompt = %q, want %q", sc.Prompt, "PM adds 3 features mid-sprint.")
		}
		wantOpts := []string{"Let's push back on the scope", "No way", "I quit", "Whatever"}
		if !reflect.DeepEqual(sc.Options, wantOpts) {
			t.Errorf("scenario.options = %#v, want %#v", sc.Options, wantOpts)
		}
		if sc.AnswerIndex != 0 {
			t.Errorf("scenario.answer_index = %d, want 0", sc.AnswerIndex)
		}
		if sc.Explanation != "Dùng lịch sự hơn reject." {
			t.Errorf("scenario.explanation = %q, want %q", sc.Explanation, "Dùng lịch sự hơn reject.")
		}

		var tiles []string
		if err := json.Unmarshal([]byte(w.TilesJSON), &tiles); err != nil {
			t.Fatalf("invalid TilesJSON %q: %v", w.TilesJSON, err)
		}
		wantTiles := []string{"We should", "push back on", "the scope."}
		if !reflect.DeepEqual(tiles, wantTiles) {
			t.Errorf("tiles = %#v, want %#v", tiles, wantTiles)
		}
	})

	t.Run("BOM before quoted header", func(t *testing.T) {
		csvData := "\xEF\xBB\xBF\"term\",phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en\n" +
			"align,,,,workplace,đồng bộ hóa,Let's align on the API.\n"
		words, skipped, err := ParseCSV(strings.NewReader(csvData))
		if err != nil {
			t.Fatalf("ParseCSV unexpected error: %v", err)
		}
		if skipped != 0 || len(words) != 1 || words[0].SourceKey != "align" {
			t.Fatalf("unexpected parse result: words=%+v skipped=%d", words, skipped)
		}
	})

	tests := []struct {
		name         string
		csv          string
		wantCount    int
		wantSkipped  int
		wantCEFR     string
		wantCategory string
		wantScenario bool
		wantTiles    bool
		wantErr      bool
	}{
		{
			name: "missing term, meaning_vi, or example_en skipped",
			csv: "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en\n" +
				",/a/,noun,B2,daily,nghĩa,Example one.\n" +
				"alpha,/a/,noun,B2,daily,,Example two.\n" +
				"beta,/b/,noun,B2,daily,nghĩa b,\n" +
				"gamma,/g/,noun,B2,daily,nghĩa g,Example gamma.\n",
			wantCount:    1,
			wantSkipped:  3,
			wantCEFR:     "B2",
			wantCategory: "daily",
		},
		{
			name: "short 7-col row succeeds with defaults and empty optionals",
			csv: "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en\n" +
				"trade-off,/ˈtreɪd.ɒf/,noun,,,sự đánh đổi,There is a trade-off here.\n",
			wantCount:    1,
			wantSkipped:  0,
			wantCEFR:     "B2",
			wantCategory: "general",
			wantScenario: false,
			wantTiles:    false,
		},
		{
			name: "scenario with fewer than 4 options drops scenario_json",
			csv: "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en,example_vi,scenario_context,scenario_prompt,scenario_options,word_tiles,note_vi\n" +
				"bottleneck,,,B2,developer,điểm nghẽn,Fix the bottleneck.,Sửa điểm nghẽn.,Code Review,Database is slow.,opt1|opt2|opt3,Fix|the|bottleneck.,tip\n",
			wantCount:    1,
			wantSkipped:  0,
			wantCEFR:     "B2",
			wantCategory: "developer",
			wantScenario: false,
			wantTiles:    true,
		},
		{
			name: "scenario with 4+ options keeps first 4 options",
			csv: "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en,example_vi,scenario_context,scenario_prompt,scenario_options,word_tiles,note_vi\n" +
				"ramp up,,,B1+,Workplace,tăng tốc làm quen,Ramp up quickly.,Làm quen nhanh.,Onboarding,How to start?,opt1|opt2|opt3|opt4|opt5,,note\n",
			wantCount:    1,
			wantSkipped:  0,
			wantCEFR:     "B1+",
			wantCategory: "workplace",
			wantScenario: true,
			wantTiles:    false,
		},
		{
			name: "scenario with blank leading option drops scenario_json",
			csv: "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en,example_vi,scenario_context,scenario_prompt,scenario_options,word_tiles,note_vi\n" +
				"ramp up,,,B1+,workplace,tăng tốc làm quen,Ramp up quickly.,Làm quen nhanh.,Onboarding,How to start?,|wrong1|wrong2|wrong3|wrong4,,note\n",
			wantCount:    1,
			wantSkipped:  0,
			wantCEFR:     "B1+",
			wantCategory: "workplace",
			wantScenario: false,
			wantTiles:    false,
		},
		{
			name: "scenario with blank slot in first 4 options drops scenario_json",
			csv: "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en,example_vi,scenario_context,scenario_prompt,scenario_options,word_tiles,note_vi\n" +
				"ramp up,,,B1+,workplace,tăng tốc làm quen,Ramp up quickly.,Làm quen nhanh.,Onboarding,How to start?,opt1| |opt2|opt3|opt4,,note\n",
			wantCount:    1,
			wantSkipped:  0,
			wantCEFR:     "B1+",
			wantCategory: "workplace",
			wantScenario: false,
			wantTiles:    false,
		},
		{
			name: "completely blank row ignored without incrementing skipped",
			csv: "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en\n" +
				" , , , , , , \n" +
				"roll out,,,B2,developer,triển khai,We will roll out v2.\n",
			wantCount:    1,
			wantSkipped:  0,
			wantCEFR:     "B2",
			wantCategory: "developer",
		},
		{
			name: "empty scenario_prompt drops scenario_json even with 4 options",
			csv: "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en,example_vi,scenario_context,scenario_prompt,scenario_options,word_tiles,note_vi\n" +
				"sign off,,,B2,workplace,phê duyệt,Need sign off.,Cần phê duyệt.,Review,,opt1|opt2|opt3|opt4, | ,tip\n",
			wantCount:    1,
			wantSkipped:  0,
			wantCEFR:     "B2",
			wantCategory: "workplace",
			wantScenario: false,
			wantTiles:    false,
		},
		{
			name: "headerless CSV parses row 1 as data",
			csv: "sync up,,,B2,workplace,trao đổi nhanh,Let's sync up.\n",
			wantCount:    1,
			wantSkipped:  0,
			wantCEFR:     "B2",
			wantCategory: "workplace",
		},
		{
			name:    "malformed CSV quote returns error",
			csv:     "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en\n\"unclosed,a,b,c,d,e,f\n",
			wantErr: true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			words, skipped, err := ParseCSV(strings.NewReader(tc.csv))
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected error, got nil")
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if len(words) != tc.wantCount {
				t.Fatalf("len(words) = %d, want %d", len(words), tc.wantCount)
			}
			if skipped != tc.wantSkipped {
				t.Fatalf("skipped = %d, want %d", skipped, tc.wantSkipped)
			}
			if tc.wantCount > 0 {
				w := words[0]
				if w.CEFRLevel != tc.wantCEFR {
					t.Errorf("CEFRLevel = %q, want %q", w.CEFRLevel, tc.wantCEFR)
				}
				if w.Category != tc.wantCategory {
					t.Errorf("Category = %q, want %q", w.Category, tc.wantCategory)
				}
				if (w.ScenarioJSON != "") != tc.wantScenario {
					t.Errorf("has ScenarioJSON = %v (%q), want %v", w.ScenarioJSON != "", w.ScenarioJSON, tc.wantScenario)
				}
				if (w.TilesJSON != "") != tc.wantTiles {
					t.Errorf("has TilesJSON = %v (%q), want %v", w.TilesJSON != "", w.TilesJSON, tc.wantTiles)
				}
			}
		})
	}
}

func TestWorkerRunOnce_IdempotentAndLogsSyncRun(t *testing.T) {
	store := openTestStore(t)

	initialCSV := "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en,example_vi,scenario_context,scenario_prompt,scenario_options,word_tiles,note_vi\n" +
		"push back on,/pʊʃ bæk ɒn/,phrasal verb,B2,workplace,thương lượng lại,We should push back on that.,Chúng ta nên thương lượng lại.,Planning,Scope grew.,opt1|opt2|opt3|opt4,We should|push back on|that.,initial note\n" +
		"broken row,,,B2,workplace,,Missing meaning_vi should skip.\n" +
		"trade-off,/ˈtreɪd.ɒf/,noun,B2,developer,sự đánh đổi,Every design has a trade-off.,Mọi thiết kế đều có đánh đổi.,,,,Every design|has|a trade-off.,design note\n"

	updatedCSV := "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en,example_vi,scenario_context,scenario_prompt,scenario_options,word_tiles,note_vi\n" +
		"push back on,/pʊʃ bæk ɒn/,phrasal verb,B2,workplace,thương lượng lại,We should push back on that.,Chúng ta nên thương lượng lại.,Planning,Scope grew.,opt1|opt2|opt3|opt4,We should|push back on|that.,updated note\n" +
		"broken row,,,B2,workplace,,Missing meaning_vi should skip.\n" +
		"trade-off,/ˈtreɪd.ɒf/,noun,B2,developer,sự đánh đổi,Every design has a trade-off.,Mọi thiết kế đều có đánh đổi.,,,,Every design|has|a trade-off.,design note\n"

	var currentCSV atomic.Value
	currentCSV.Store(initialCSV)
	var failServer atomic.Bool

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if failServer.Load() {
			w.WriteHeader(http.StatusInternalServerError)
			_, _ = io.WriteString(w, "boom")
			return
		}
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		_, _ = io.WriteString(w, currentCSV.Load().(string))
	}))
	defer srv.Close()

	// 2026-12-10T20:00:00Z is 2026-12-11T03:00:00+07:00 in Asia/Ho_Chi_Minh.
	fixedNow := func() time.Time {
		return time.Date(2026, 12, 10, 20, 0, 0, 0, time.UTC)
	}

	source := &CSVSource{URL: srv.URL + "/export?format=csv&token=supersecret"}
	worker := NewWorker(store, source, "Asia/Ho_Chi_Minh", fixedNow, slog.New(slog.NewTextHandler(io.Discard, nil)))

	ctx := context.Background()

	// 1. First RunOnce: 3 data rows -> 2 inserted, 1 skipped.
	res1, err := worker.RunOnce(ctx)
	if err != nil {
		t.Fatalf("first RunOnce failed: %v", err)
	}
	if res1.Status != "success" || res1.RowsRead != 3 || res1.RowsInserted != 2 || res1.RowsUpdated != 0 || res1.RowsSkipped != 1 {
		t.Fatalf("unexpected first result: %+v", res1)
	}

	lastRun, err := store.GetLastSyncRun(ctx)
	if err != nil || lastRun == nil {
		t.Fatalf("GetLastSyncRun failed: run=%v err=%v", lastRun, err)
	}
	if lastRun.Status != "success" || lastRun.RowsRead != 3 || lastRun.RowsInserted != 2 || lastRun.RowsSkipped != 1 {
		t.Fatalf("unexpected sync_runs row: %+v", lastRun)
	}

	words, total, err := store.ListWords(ctx, db.WordFilter{Query: "push back on"})
	if err != nil || total != 1 {
		t.Fatalf("ListWords push back on: total=%d err=%v", total, err)
	}
	if words[0].SRS.Box != 0 || words[0].SRS.NextReviewAt != "2026-12-11" {
		t.Fatalf("unexpected initial SRS state: %+v", words[0].SRS)
	}

	// Simulate user advancing SRS state to box=2.
	if _, err := store.DB().ExecContext(ctx,
		`UPDATE srs_state SET box = 2, next_review_at = '2026-12-14', correct_count = 3 WHERE word_id = ?`,
		words[0].ID,
	); err != nil {
		t.Fatalf("update srs_state: %v", err)
	}

	// 2. Second RunOnce with updated note_vi: 1 updated, box stays 2.
	currentCSV.Store(updatedCSV)
	res2, err := worker.RunOnce(ctx)
	if err != nil {
		t.Fatalf("second RunOnce failed: %v", err)
	}
	if res2.Status != "success" || res2.RowsRead != 3 || res2.RowsInserted != 0 || res2.RowsUpdated != 1 || res2.RowsSkipped != 1 {
		t.Fatalf("unexpected second result: %+v", res2)
	}

	updatedWord, err := store.GetWordByID(ctx, words[0].ID)
	if err != nil {
		t.Fatalf("GetWordByID: %v", err)
	}
	if updatedWord.NoteVI != "updated note" {
		t.Errorf("NoteVI = %q, want %q", updatedWord.NoteVI, "updated note")
	}
	if updatedWord.SRS.Box != 2 || updatedWord.SRS.NextReviewAt != "2026-12-14" || updatedWord.SRS.CorrectCount != 3 {
		t.Errorf("SRS state was mutated on sync: %+v", updatedWord.SRS)
	}

	// 3. Third RunOnce with unchanged CSV: SHA-256 hash matches, so parsing & DB writes are skipped.
	res3, err := worker.RunOnce(ctx)
	if err != nil {
		t.Fatalf("third RunOnce failed: %v", err)
	}
	if !res3.Unchanged || res3.RowsUpdated != 0 || res3.RowsInserted != 0 || res3.RowsRead != 0 || res3.RowsSkipped != 0 {
		t.Fatalf("unexpected third result: %+v", res3)
	}

	// 4. HTTP 500 error records failed sync_run and never leaks query token.
	failServer.Store(true)
	res4, err := worker.RunOnce(ctx)
	if err == nil {
		t.Fatalf("expected error on HTTP 500, got nil")
	}
	if strings.Contains(err.Error(), "supersecret") {
		t.Fatalf("error leaked URL secret: %v", err)
	}
	if res4.Status != "failed" || res4.ErrorMessage == "" {
		t.Fatalf("unexpected failed result: %+v", res4)
	}

	failedRun, err := store.GetLastSyncRun(ctx)
	if err != nil || failedRun == nil {
		t.Fatalf("GetLastSyncRun after failure: run=%v err=%v", failedRun, err)
	}
	if failedRun.Status != "failed" || failedRun.ErrorMessage == "" {
		t.Fatalf("unexpected failed sync_runs row: %+v", failedRun)
	}
	if strings.Contains(failedRun.ErrorMessage, "supersecret") {
		t.Fatalf("sync_runs.error_message leaked URL secret: %q", failedRun.ErrorMessage)
	}
}

func TestWorkerStart_StartupAndInterval(t *testing.T) {
	store := openTestStore(t)
	var hits atomic.Int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		_, _ = io.WriteString(w, "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en\nalign,,,,workplace,đồng bộ,Align on goals.\n")
	}))
	defer srv.Close()

	worker := NewWorker(store, &CSVSource{URL: srv.URL}, "Asia/Ho_Chi_Minh", time.Now, slog.New(slog.NewTextHandler(io.Discard, nil)))

	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		defer close(done)
		worker.Start(ctx, 20*time.Millisecond, true)
	}()

	deadline := time.Now().Add(2 * time.Second)
	for hits.Load() < 3 && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	cancel()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("Worker.Start did not exit after ctx cancellation")
	}

	if hits.Load() < 3 {
		t.Fatalf("expected at least 3 sync hits (startup + ticks), got %d", hits.Load())
	}

	// Non-positive interval with syncOnStartup=false returns immediately without fetching.
	before := hits.Load()
	worker.Start(context.Background(), 0, false)
	if hits.Load() != before {
		t.Fatalf("expected no sync when interval<=0 and syncOnStartup=false")
	}
}

func TestCSVSource_FetchCSV_Errors(t *testing.T) {
	src := &CSVSource{URL: ""}
	if _, err := src.FetchCSV(context.Background()); err == nil {
		t.Fatal("expected error for empty URL")
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
	}))
	defer srv.Close()

	src = &CSVSource{URL: srv.URL + "/sheet?token=secret123"}
	_, err := src.FetchCSV(context.Background())
	if err == nil {
		t.Fatal("expected error on 404")
	}
	if strings.Contains(err.Error(), "secret123") {
		t.Fatalf("error leaked secret query param: %v", err)
	}
}

func TestNewWorker_InvalidTimezoneFallsBackToDefault(t *testing.T) {
	store := openTestStore(t)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		_, _ = io.WriteString(w, "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en\nalign,,,,workplace,đồng bộ,Align on goals.\n")
	}))
	defer srv.Close()

	// 2026-12-10T20:00:00Z is 2026-12-10 in UTC, but 2026-12-11T03:00:00+07:00 in Asia/Ho_Chi_Minh.
	fixedNow := func() time.Time {
		return time.Date(2026, 12, 10, 20, 0, 0, 0, time.UTC)
	}

	worker := NewWorker(store, &CSVSource{URL: srv.URL}, "Invalid/Timezone", fixedNow, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if _, err := worker.RunOnce(context.Background()); err != nil {
		t.Fatalf("RunOnce() error = %v", err)
	}

	words, total, err := store.ListWords(context.Background(), db.WordFilter{Query: "align"})
	if err != nil || total != 1 {
		t.Fatalf("ListWords() total=%d err=%v", total, err)
	}
	if words[0].SRS.NextReviewAt != "2026-12-11" {
		t.Fatalf("NextReviewAt = %q, want %q (Asia/Ho_Chi_Minh fallback)", words[0].SRS.NextReviewAt, "2026-12-11")
	}
}

func TestWorkerRunOnce_IncrementalGVizUpdatedAtAndWeeklyFullSync(t *testing.T) {
	store := openTestStore(t)
	ctx := context.Background()

	const header = "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en,example_vi,scenario_context,scenario_prompt,scenario_options,word_tiles,note_vi,updated_at\n"
	fullCSV1 := header +
		"push back on,,phrasal verb,B2,workplace,thương lượng lại,We should push back on the scope.,,,,,,,2026-12-11T08:40:00Z\n" +
		"bottleneck,,noun,B2,developer,điểm nghẽn,DB is the bottleneck.,,,,,,,2026-12-11T08:40:00Z\n"
	incCSV := header +
		"roll out,,phrasal verb,B2,developer,triển khai dần,Roll out the update.,,,,,,,2026-12-11T09:15:00Z\n"
	fullCSV2 := fullCSV1 +
		"roll out,,phrasal verb,B2,developer,triển khai dần dần,Roll out the update.,,,,,,,2026-12-18T09:00:00Z\n"

	var receivedTQs []string
	var respBody atomic.Value
	respBody.Store(fullCSV1)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		receivedTQs = append(receivedTQs, r.URL.Query().Get("tq"))
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		_, _ = io.WriteString(w, respBody.Load().(string))
	}))
	defer srv.Close()

	currentTime := time.Date(2026, 12, 11, 9, 0, 0, 0, time.UTC)
	worker := NewWorker(
		store,
		&CSVSource{URL: srv.URL + "/gviz/tq?tqx=out:csv&sheet=Inbox"},
		"Asia/Ho_Chi_Minh",
		func() time.Time { return currentTime },
		slog.New(slog.NewTextHandler(io.Discard, nil)),
	)

	// 1. First run: full sync (no tq).
	res1, err := worker.RunOnce(ctx)
	if err != nil {
		t.Fatalf("run 1 failed: %v", err)
	}
	if res1.Mode != "full" || res1.RowsInserted != 2 {
		t.Fatalf("run 1 unexpected: %+v", res1)
	}
	if receivedTQs[0] != "" {
		t.Fatalf("run 1 tq = %q, want empty", receivedTQs[0])
	}

	// 2. Second run (1 hour later): incremental query by updated_at (column N).
	currentTime = currentTime.Add(time.Hour)
	respBody.Store(incCSV)
	res2, err := worker.RunOnce(ctx)
	if err != nil {
		t.Fatalf("run 2 failed: %v", err)
	}
	if res2.Mode != "incremental_updated_at" || res2.RowsInserted != 1 {
		t.Fatalf("run 2 unexpected: %+v", res2)
	}
	wantTQ2 := "select * where N >= '2026-12-11T08:40:00Z'"
	if receivedTQs[1] != wantTQ2 {
		t.Fatalf("run 2 tq = %q, want %q", receivedTQs[1], wantTQ2)
	}

	// 3. Third run (same watermark query returns identical CSV): SHA-256 skip.
	currentTime = currentTime.Add(time.Hour)
	// Watermark advanced to 2026-12-11T09:15:00Z on run 2; run 3 uses that new query once, then run 4 hits hash cache.
	respBody.Store(header)
	res3, err := worker.RunOnce(ctx)
	if err != nil {
		t.Fatalf("run 3 failed: %v", err)
	}
	wantTQ3 := "select * where N >= '2026-12-11T09:15:00Z'"
	if receivedTQs[2] != wantTQ3 || res3.RowsRead != 0 {
		t.Fatalf("run 3 unexpected: tq=%q res=%+v", receivedTQs[2], res3)
	}

	res4, err := worker.RunOnce(ctx)
	if err != nil {
		t.Fatalf("run 4 failed: %v", err)
	}
	if !res4.Unchanged || res4.Mode != "incremental_updated_at" {
		t.Fatalf("run 4 expected SHA-256 unchanged skip, got %+v", res4)
	}

	// 4. After 7 days: automatic periodic full sync (tq == "").
	currentTime = currentTime.Add(7 * 24 * time.Hour)
	respBody.Store(fullCSV2)
	res5, err := worker.RunOnce(ctx)
	if err != nil {
		t.Fatalf("run 5 failed: %v", err)
	}
	if res5.Mode != "full" || res5.RowsUpdated != 1 || res5.RowsInserted != 0 {
		t.Fatalf("run 5 expected weekly full sync with 1 update, got %+v", res5)
	}
	if receivedTQs[4] != "" {
		t.Fatalf("run 5 tq = %q, want empty for weekly full sync", receivedTQs[4])
	}
}

func TestWorkerRunOnce_IncrementalGVizOffsetFallback(t *testing.T) {
	store := openTestStore(t)
	ctx := context.Background()

	const header = "term,phonetic,part_of_speech,cefr_level,category,meaning_vi,example_en\n"
	fullCSV := header +
		"push back on,,phrasal verb,B2,workplace,thương lượng lại,We should push back on the scope.\n" +
		"bottleneck,,noun,B2,developer,điểm nghẽn,DB is the bottleneck.\n"
	offsetCSV := header +
		"roll out,,phrasal verb,B2,developer,triển khai dần,Roll out the update.\n"

	var receivedTQs []string
	var respBody atomic.Value
	respBody.Store(fullCSV)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		receivedTQs = append(receivedTQs, r.URL.Query().Get("tq"))
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		_, _ = io.WriteString(w, respBody.Load().(string))
	}))
	defer srv.Close()

	currentTime := time.Date(2026, 12, 11, 9, 0, 0, 0, time.UTC)
	worker := NewWorker(
		store,
		&CSVSource{URL: srv.URL + "/gviz/tq?tqx=out:csv&sheet=Inbox"},
		"Asia/Ho_Chi_Minh",
		func() time.Time { return currentTime },
		slog.New(slog.NewTextHandler(io.Discard, nil)),
	)

	// Run 1: full sync (no updated_at values in sheet).
	res1, err := worker.RunOnce(ctx)
	if err != nil || res1.Mode != "full" || res1.RowsInserted != 2 {
		t.Fatalf("run 1 unexpected: res=%+v err=%v", res1, err)
	}

	// Run 2: falls back to `select * offset 2` since no updated_at column was populated.
	currentTime = currentTime.Add(time.Hour)
	respBody.Store(offsetCSV)
	res2, err := worker.RunOnce(ctx)
	if err != nil || res2.Mode != "incremental_offset" || res2.RowsInserted != 1 {
		t.Fatalf("run 2 unexpected: res=%+v err=%v", res2, err)
	}
	if receivedTQs[1] != "select * offset 2" {
		t.Fatalf("run 2 tq = %q, want %q", receivedTQs[1], "select * offset 2")
	}

	// Run 3: offset advanced to 3.
	currentTime = currentTime.Add(time.Hour)
	respBody.Store(header)
	res3, err := worker.RunOnce(ctx)
	if err != nil || res3.Mode != "incremental_offset" || res3.RowsRead != 0 {
		t.Fatalf("run 3 unexpected: res=%+v err=%v", res3, err)
	}
	if receivedTQs[2] != "select * offset 3" {
		t.Fatalf("run 3 tq = %q, want %q", receivedTQs[2], "select * offset 3")
	}
}
