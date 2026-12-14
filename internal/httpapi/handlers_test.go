package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/lexisprint/lexisprint/internal/db"
	sheetsync "github.com/lexisprint/lexisprint/internal/sync"
	"github.com/lexisprint/lexisprint/web"
)

type stubSyncTrigger struct {
	res sheetsync.SyncResult
	err error
}

func (s *stubSyncTrigger) RunOnce(ctx context.Context) (sheetsync.SyncResult, error) {
	return s.res, s.err
}

func openTestStore(t *testing.T) *db.Store {
	t.Helper()
	store, err := db.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("db.Open() error = %v", err)
	}
	t.Cleanup(func() {
		_ = store.Close()
	})
	return store
}

func seedTestWords(t *testing.T, store *db.Store, todayLocal string, count int) []int64 {
	t.Helper()
	ctx := context.Background()
	ids := make([]int64, 0, count)

	samples := []db.Word{
		{
			SourceKey:    "k1",
			Term:         "push back on",
			Phonetic:     "/pʊʃ bæk ɒn/",
			PartOfSpeech: "phrasal verb",
			CEFRLevel:    "B2",
			Category:     "workplace",
			MeaningVI:    "thương lượng giảm bớt",
			ExampleEN:    "We should push back on the scope before committing.",
			ExampleVI:    "Chúng ta nên thương lượng lại phạm vi trước khi chốt.",
			NoteVI:       "Dùng lịch sự hơn reject.",
		},
		{
			SourceKey:    "k2",
			Term:         "align on",
			Phonetic:     "/əˈlaɪn ɒn/",
			PartOfSpeech: "phrasal verb",
			CEFRLevel:    "B2",
			Category:     "workplace",
			MeaningVI:    "thống nhất về",
			ExampleEN:    "Let's align on the release criteria today.",
			ExampleVI:    "Hãy thống nhất về tiêu chí phát hành hôm nay.",
		},
		{
			SourceKey:    "k3",
			Term:         "trade-off",
			Phonetic:     "/ˈtreɪd.ɒf/",
			PartOfSpeech: "noun",
			CEFRLevel:    "B2",
			Category:     "engineering",
			MeaningVI:    "sự đánh đổi",
			ExampleEN:    "Every architecture decision involves a trade-off.",
			ExampleVI:    "Mọi quyết định kiến trúc đều có sự đánh đổi.",
		},
		{
			SourceKey:    "k4",
			Term:         "bottleneck",
			Phonetic:     "/ˈbɒt.əl.nek/",
			PartOfSpeech: "noun",
			CEFRLevel:    "B2",
			Category:     "engineering",
			MeaningVI:    "điểm nghẽn cổ chai",
			ExampleEN:    "Database locks became our main bottleneck.",
			ExampleVI:    "Khóa cơ sở dữ liệu trở thành điểm nghẽn chính.",
		},
		{
			SourceKey:    "k5",
			Term:         "follow up",
			Phonetic:     "/ˈfɒl.əʊ ʌp/",
			PartOfSpeech: "phrasal verb",
			CEFRLevel:    "B1",
			Category:     "workplace",
			MeaningVI:    "theo dõi tiếp",
			ExampleEN:    "I will follow up with the client tomorrow.",
			ExampleVI:    "Tôi sẽ liên hệ lại với khách hàng vào ngày mai.",
		},
		{
			SourceKey:    "k6",
			Term:         "mitigate",
			Phonetic:     "/ˈmɪt.ɪ.ɡeɪt/",
			PartOfSpeech: "verb",
			CEFRLevel:    "B2",
			Category:     "engineering",
			MeaningVI:    "giảm thiểu",
			ExampleEN:    "Retries help mitigate transient network failures.",
			ExampleVI:    "Thử lại giúp giảm thiểu lỗi mạng tạm thời.",
		},
		{
			SourceKey:    "k7",
			Term:         "scope creep",
			Phonetic:     "/skəʊp kriːp/",
			PartOfSpeech: "noun",
			CEFRLevel:    "B2",
			Category:     "workplace",
			MeaningVI:    "phình phạm vi dự án",
			ExampleEN:    "Clear milestones prevent scope creep.",
			ExampleVI:    "Các mốc rõ ràng giúp ngăn chặn phình phạm vi.",
		},
		{
			SourceKey:    "k8",
			Term:         "rollback",
			Phonetic:     "/ˈrəʊl.bæk/",
			PartOfSpeech: "noun",
			CEFRLevel:    "B2",
			Category:     "engineering",
			MeaningVI:    "khôi phục phiên bản trước",
			ExampleEN:    "We triggered a rollback after seeing elevated errors.",
			ExampleVI:    "Chúng tôi đã khôi phục phiên bản trước khi thấy lỗi tăng.",
		},
	}

	for i := 0; i < count; i++ {
		var w db.Word
		if i < len(samples) {
			w = samples[i]
		} else {
			w = db.Word{
				SourceKey:    fmt.Sprintf("extra_%d", i+1),
				Term:         fmt.Sprintf("term_%d", i+1),
				PartOfSpeech: "noun",
				CEFRLevel:    "B2",
				Category:     "general",
				MeaningVI:    fmt.Sprintf("nghĩa %d", i+1),
				ExampleEN:    fmt.Sprintf("This is an example using term_%d in context.", i+1),
				ExampleVI:    fmt.Sprintf("Đây là ví dụ cho term_%d.", i+1),
			}
		}
		id, _, err := store.UpsertWord(ctx, w, todayLocal)
		if err != nil {
			t.Fatalf("UpsertWord(%d) error = %v", i, err)
		}
		ids = append(ids, id)
	}
	return ids
}

func fixedClock(year int, month time.Month, day, hour int) func() time.Time {
	loc, _ := time.LoadLocation("Asia/Ho_Chi_Minh")
	t := time.Date(year, month, day, hour, 0, 0, 0, loc)
	return func() time.Time { return t }
}

func doJSONRequest(t *testing.T, router http.Handler, method, target string, body any, headers map[string]string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		switch v := body.(type) {
		case string:
			buf.WriteString(v)
		default:
			if err := json.NewEncoder(&buf).Encode(body); err != nil {
				t.Fatalf("encode request body: %v", err)
			}
		}
	}
	req := httptest.NewRequest(method, target, &buf)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	for _, c := range cookies {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	return rec
}

func decodeErrorCode(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	var env struct {
		Error struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("invalid error JSON (%s): %v", rec.Body.String(), err)
	}
	return env.Error.Code
}

func TestAuthMiddleware(t *testing.T) {
	store := openTestStore(t)
	distFS, err := web.DistFS()
	if err != nil {
		t.Fatalf("web.DistFS() error = %v", err)
	}

	router := NewRouter(Dependencies{
		Timezone:  "Asia/Ho_Chi_Minh",
		StaticFS:  distFS,
		Store:     store,
		AuthToken: "secret",
		Now:       fixedClock(2026, 12, 10, 9),
	})

	t.Run("health is always public for GET and HEAD", func(t *testing.T) {
		rec := doJSONRequest(t, router, http.MethodGet, "/api/health", nil, nil)
		if rec.Code != http.StatusOK {
			t.Fatalf("GET /api/health status = %d, want 200", rec.Code)
		}
		headRec := doJSONRequest(t, router, http.MethodHead, "/api/health", nil, nil)
		if headRec.Code != http.StatusOK {
			t.Fatalf("HEAD /api/health status = %d, want 200", headRec.Code)
		}
	})

	t.Run("SPA routes remain accessible without API token", func(t *testing.T) {
		rec := doJSONRequest(t, router, http.MethodGet, "/words", nil, nil)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200", rec.Code)
		}
	})

	t.Run("missing auth returns 401 UNAUTHORIZED", func(t *testing.T) {
		rec := doJSONRequest(t, router, http.MethodGet, "/api/stats/summary", nil, nil)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("status = %d, want 401", rec.Code)
		}
		if code := decodeErrorCode(t, rec); code != "UNAUTHORIZED" {
			t.Errorf("error.code = %q, want UNAUTHORIZED", code)
		}
	})

	t.Run("wrong bearer returns 401", func(t *testing.T) {
		rec := doJSONRequest(t, router, http.MethodGet, "/api/stats/summary", nil, map[string]string{
			"Authorization": "Bearer wrong-token",
		})
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("status = %d, want 401", rec.Code)
		}
	})

	t.Run("bearer token succeeds", func(t *testing.T) {
		rec := doJSONRequest(t, router, http.MethodGet, "/api/stats/summary", nil, map[string]string{
			"Authorization": "Bearer secret",
		})
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200 (%s)", rec.Code, rec.Body.String())
		}
	})

	t.Run("cookie token succeeds", func(t *testing.T) {
		rec := doJSONRequest(t, router, http.MethodGet, "/api/stats/summary", nil, nil, &http.Cookie{
			Name:  "lexisprint_token",
			Value: "secret",
		})
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200 (%s)", rec.Code, rec.Body.String())
		}
	})
}

func TestSessionStart_InsufficientWords(t *testing.T) {
	store := openTestStore(t)
	seedTestWords(t, store, "2026-12-10", 2)

	router := NewRouter(Dependencies{
		Timezone: "Asia/Ho_Chi_Minh",
		Store:    store,
		Now:      fixedClock(2026, 12, 10, 9),
	})

	rec := doJSONRequest(t, router, http.MethodPost, "/api/session/start", map[string]any{"resume": true}, nil)
	if rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("status = %d, want 422 (%s)", rec.Code, rec.Body.String())
	}
	if code := decodeErrorCode(t, rec); code != "INSUFFICIENT_WORDS" {
		t.Errorf("error.code = %q, want INSUFFICIENT_WORDS", code)
	}

	recBad := doJSONRequest(t, router, http.MethodPost, "/api/session/start", "{not-json", nil)
	if recBad.Code != http.StatusBadRequest {
		t.Fatalf("invalid json status = %d, want 400", recBad.Code)
	}
	if code := decodeErrorCode(t, recBad); code != "INVALID_REQUEST" {
		t.Errorf("error.code = %q, want INVALID_REQUEST", code)
	}
}

func TestFullSprintAPIFlowAndResumeAndDoubleComplete(t *testing.T) {
	store := openTestStore(t)
	wordIDs := seedTestWords(t, store, "2026-12-10", 8)

	router := NewRouter(Dependencies{
		Timezone: "Asia/Ho_Chi_Minh",
		Store:    store,
		Now:      fixedClock(2026, 12, 10, 9),
	})

	// 1. Stats summary shows 8 total words.
	statsRec := doJSONRequest(t, router, http.MethodGet, "/api/stats/summary", nil, nil)
	if statsRec.Code != http.StatusOK {
		t.Fatalf("stats status = %d, want 200 (%s)", statsRec.Code, statsRec.Body.String())
	}
	var statsBody struct {
		LocalDate       string         `json:"local_date"`
		CurrentStreak   int            `json:"current_streak"`
		LongestStreak   int            `json:"longest_streak"`
		CompletedToday  bool           `json:"completed_today"`
		DueCounts       db.DueCounts   `json:"due_counts"`
		BoxDistribution map[string]int `json:"box_distribution"`
		LastSync        any            `json:"last_sync"`
	}
	if err := json.Unmarshal(statsRec.Body.Bytes(), &statsBody); err != nil {
		t.Fatalf("unmarshal stats: %v", err)
	}
	if statsBody.LocalDate != "2026-12-10" {
		t.Errorf("local_date = %q, want 2026-12-10", statsBody.LocalDate)
	}
	if statsBody.DueCounts.TotalWords != 8 {
		t.Errorf("due_counts.total_words = %d, want 8", statsBody.DueCounts.TotalWords)
	}
	if statsBody.LastSync != nil {
		t.Errorf("last_sync = %v, want nil", statsBody.LastSync)
	}
	if statsBody.BoxDistribution["0"] != 8 {
		t.Errorf("box_distribution[0] = %d, want 8", statsBody.BoxDistribution["0"])
	}

	// 2. Start session.
	startRec := doJSONRequest(t, router, http.MethodPost, "/api/session/start", map[string]any{"resume": true}, nil)
	if startRec.Code != http.StatusOK {
		t.Fatalf("start status = %d, want 200 (%s)", startRec.Code, startRec.Body.String())
	}
	var startBody struct {
		SessionID  string `json:"session_id"`
		LocalDate  string `json:"local_date"`
		Status     string `json:"status"`
		IntroWords []any  `json:"intro_words"`
		Rounds     struct {
			Round1MCQ []struct {
				WordID int64 `json:"word_id"`
			} `json:"round1_mcq"`
		} `json:"rounds"`
		AnsweredLogs []struct {
			WordID       int64  `json:"word_id"`
			Round        int    `json:"round"`
			QuestionType string `json:"question_type"`
			IsCorrect    bool   `json:"is_correct"`
		} `json:"answered_logs"`
	}
	if err := json.Unmarshal(startRec.Body.Bytes(), &startBody); err != nil {
		t.Fatalf("unmarshal start: %v", err)
	}
	if !strings.HasPrefix(startBody.SessionID, "sess_") {
		t.Errorf("session_id = %q, want sess_ prefix", startBody.SessionID)
	}
	if startBody.LocalDate != "2026-12-10" {
		t.Errorf("local_date = %q, want 2026-12-10", startBody.LocalDate)
	}
	if startBody.Status != "in_progress" {
		t.Errorf("status = %q, want in_progress", startBody.Status)
	}
	if len(startBody.IntroWords) != 5 || len(startBody.Rounds.Round1MCQ) != 5 {
		t.Errorf("unexpected payload counts: intro=%d r1=%d", len(startBody.IntroWords), len(startBody.Rounds.Round1MCQ))
	}
	if startBody.AnsweredLogs == nil || len(startBody.AnsweredLogs) != 0 {
		t.Errorf("answered_logs = %v, want empty non-nil slice", startBody.AnsweredLogs)
	}

	w1 := startBody.Rounds.Round1MCQ[0].WordID
	w2 := wordIDs[1]
	if w1 == w2 {
		w2 = wordIDs[0]
	}

	// 3. Record answers (Round 1 correct, Round 2 wrong, invalid round=9).
	ans1Rec := doJSONRequest(t, router, http.MethodPost, "/api/session/"+startBody.SessionID+"/answer", map[string]any{
		"word_id":       w1,
		"round":         1,
		"question_type": "mcq_vi",
		"is_correct":    true,
		"response_ms":   1200,
	}, nil)
	if ans1Rec.Code != http.StatusOK {
		t.Fatalf("answer 1 status = %d, want 200 (%s)", ans1Rec.Code, ans1Rec.Body.String())
	}
	var ans1Body map[string]bool
	_ = json.Unmarshal(ans1Rec.Body.Bytes(), &ans1Body)
	if !ans1Body["recorded"] || ans1Body["added_to_mistake_queue"] {
		t.Errorf("answer 1 body = %v, want recorded=true added_to_mistake_queue=false", ans1Body)
	}

	ans2Rec := doJSONRequest(t, router, http.MethodPost, "/api/session/"+startBody.SessionID+"/answer", map[string]any{
		"word_id":       w2,
		"round":         2,
		"question_type": "fill_blank",
		"is_correct":    false,
		"response_ms":   2100,
	}, nil)
	if ans2Rec.Code != http.StatusOK {
		t.Fatalf("answer 2 status = %d, want 200 (%s)", ans2Rec.Code, ans2Rec.Body.String())
	}
	var ans2Body map[string]bool
	_ = json.Unmarshal(ans2Rec.Body.Bytes(), &ans2Body)
	if !ans2Body["recorded"] || !ans2Body["added_to_mistake_queue"] {
		t.Errorf("answer 2 body = %v, want recorded=true added_to_mistake_queue=true", ans2Body)
	}

	badRoundRec := doJSONRequest(t, router, http.MethodPost, "/api/session/"+startBody.SessionID+"/answer", map[string]any{
		"word_id":       w1,
		"round":         9,
		"question_type": "mcq_vi",
		"is_correct":    true,
		"response_ms":   500,
	}, nil)
	if badRoundRec.Code != http.StatusBadRequest {
		t.Fatalf("invalid round status = %d, want 400", badRoundRec.Code)
	}
	if code := decodeErrorCode(t, badRoundRec); code != "INVALID_REQUEST" {
		t.Errorf("error.code = %q, want INVALID_REQUEST", code)
	}

	// 4. Resume session returns SAME session_id and 2 answered_logs.
	resumeRec := doJSONRequest(t, router, http.MethodPost, "/api/session/start", map[string]any{"resume": true}, nil)
	if resumeRec.Code != http.StatusOK {
		t.Fatalf("resume status = %d, want 200 (%s)", resumeRec.Code, resumeRec.Body.String())
	}
	var resumeBody struct {
		SessionID    string `json:"session_id"`
		AnsweredLogs []struct {
			WordID       int64  `json:"word_id"`
			Round        int    `json:"round"`
			QuestionType string `json:"question_type"`
			IsCorrect    bool   `json:"is_correct"`
		} `json:"answered_logs"`
	}
	if err := json.Unmarshal(resumeRec.Body.Bytes(), &resumeBody); err != nil {
		t.Fatalf("unmarshal resume: %v", err)
	}
	if resumeBody.SessionID != startBody.SessionID {
		t.Errorf("resumed session_id = %q, want %q", resumeBody.SessionID, startBody.SessionID)
	}
	if len(resumeBody.AnsweredLogs) != 2 {
		t.Fatalf("resumed answered_logs len = %d, want 2", len(resumeBody.AnsweredLogs))
	}
	if resumeBody.AnsweredLogs[0].WordID != w1 || !resumeBody.AnsweredLogs[0].IsCorrect ||
		resumeBody.AnsweredLogs[1].WordID != w2 || resumeBody.AnsweredLogs[1].IsCorrect {
		t.Errorf("unexpected answered_logs = %+v", resumeBody.AnsweredLogs)
	}

	// 5. Complete session.
	completeRec := doJSONRequest(t, router, http.MethodPost, "/api/session/"+startBody.SessionID+"/complete", map[string]any{
		"duration_seconds": 180,
	}, nil)
	if completeRec.Code != http.StatusOK {
		t.Fatalf("complete status = %d, want 200 (%s)", completeRec.Code, completeRec.Body.String())
	}
	var completeBody struct {
		SessionID       string `json:"session_id"`
		Score           int    `json:"score"`
		AccuracyPercent int    `json:"accuracy_percent"`
		CorrectCount    int    `json:"correct_count"`
		MistakeCount    int    `json:"mistake_count"`
		DurationSeconds int    `json:"duration_seconds"`
		CurrentStreak   int    `json:"current_streak"`
		LongestStreak   int    `json:"longest_streak"`
		WordUpdates     []struct {
			WordID int64 `json:"word_id"`
			OldBox int   `json:"old_box"`
			NewBox int   `json:"new_box"`
		} `json:"word_updates"`
	}
	if err := json.Unmarshal(completeRec.Body.Bytes(), &completeBody); err != nil {
		t.Fatalf("unmarshal complete: %v", err)
	}
	if completeBody.SessionID != startBody.SessionID {
		t.Errorf("complete session_id = %q, want %q", completeBody.SessionID, startBody.SessionID)
	}
	if completeBody.CurrentStreak != 1 || completeBody.LongestStreak != 1 {
		t.Errorf("streaks = (%d, %d), want (1, 1)", completeBody.CurrentStreak, completeBody.LongestStreak)
	}
	if completeBody.AccuracyPercent != 50 || completeBody.Score <= 0 {
		t.Errorf("accuracy=%d score=%d, want acc=50 and score>0", completeBody.AccuracyPercent, completeBody.Score)
	}
	if len(completeBody.WordUpdates) != 2 {
		t.Errorf("word_updates len = %d, want 2", len(completeBody.WordUpdates))
	}

	// 6. Double complete returns 409 SESSION_ALREADY_COMPLETED.
	dupRec := doJSONRequest(t, router, http.MethodPost, "/api/session/"+startBody.SessionID+"/complete", map[string]any{
		"duration_seconds": 180,
	}, nil)
	if dupRec.Code != http.StatusConflict {
		t.Fatalf("double complete status = %d, want 409 (%s)", dupRec.Code, dupRec.Body.String())
	}
	if code := decodeErrorCode(t, dupRec); code != "SESSION_ALREADY_COMPLETED" {
		t.Errorf("error.code = %q, want SESSION_ALREADY_COMPLETED", code)
	}

	// Answering a completed session also returns 409 SESSION_ALREADY_COMPLETED.
	ansAfterRec := doJSONRequest(t, router, http.MethodPost, "/api/session/"+startBody.SessionID+"/answer", map[string]any{
		"word_id":       w1,
		"round":         1,
		"question_type": "mcq_vi",
		"is_correct":    true,
		"response_ms":   500,
	}, nil)
	if ansAfterRec.Code != http.StatusConflict {
		t.Fatalf("answer after complete status = %d, want 409", ansAfterRec.Code)
	}
	if code := decodeErrorCode(t, ansAfterRec); code != "SESSION_ALREADY_COMPLETED" {
		t.Errorf("error.code = %q, want SESSION_ALREADY_COMPLETED", code)
	}
}

func TestWordsAndSyncTriggerEndpoints(t *testing.T) {
	store := openTestStore(t)
	seedTestWords(t, store, "2026-12-10", 8)

	t.Run("GET /api/words filters and validates params", func(t *testing.T) {
		router := NewRouter(Dependencies{
			Timezone: "Asia/Ho_Chi_Minh",
			Store:    store,
			Now:      fixedClock(2026, 12, 10, 9),
		})

		rec := doJSONRequest(t, router, http.MethodGet, "/api/words?box=0&q=push", nil, nil)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200 (%s)", rec.Code, rec.Body.String())
		}
		var body struct {
			Words []struct {
				ID           int64  `json:"id"`
				Term         string `json:"term"`
				Box          int    `json:"box"`
				NextReviewAt string `json:"next_review_at"`
			} `json:"words"`
			Total  int `json:"total"`
			Limit  int `json:"limit"`
			Offset int `json:"offset"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("unmarshal words: %v", err)
		}
		if body.Total != 1 || len(body.Words) != 1 || body.Words[0].Term != "push back on" {
			t.Fatalf("unexpected words response: %+v", body)
		}
		if body.Limit != 50 || body.Offset != 0 {
			t.Errorf("limit/offset = (%d, %d), want (50, 0)", body.Limit, body.Offset)
		}

		badRec := doJSONRequest(t, router, http.MethodGet, "/api/words?box=9", nil, nil)
		if badRec.Code != http.StatusBadRequest {
			t.Fatalf("invalid box status = %d, want 400", badRec.Code)
		}
	})

	t.Run("POST /api/sync/trigger without syncer returns 503", func(t *testing.T) {
		router := NewRouter(Dependencies{
			Timezone: "Asia/Ho_Chi_Minh",
			Store:    store,
		})
		rec := doJSONRequest(t, router, http.MethodPost, "/api/sync/trigger", nil, nil)
		if rec.Code != http.StatusServiceUnavailable {
			t.Fatalf("status = %d, want 503", rec.Code)
		}
		if code := decodeErrorCode(t, rec); code != "SYNC_NOT_CONFIGURED" {
			t.Errorf("error.code = %q, want SYNC_NOT_CONFIGURED", code)
		}
	})

	t.Run("POST /api/sync/trigger with syncer returns counts or 502 on error", func(t *testing.T) {
		syncer := &stubSyncTrigger{
			res: sheetsync.SyncResult{
				Status:       "success",
				RowsRead:     15,
				RowsInserted: 3,
				RowsUpdated:  1,
				RowsSkipped:  0,
			},
		}
		router := NewRouter(Dependencies{
			Timezone: "Asia/Ho_Chi_Minh",
			Store:    store,
			Syncer:   syncer,
		})

		rec := doJSONRequest(t, router, http.MethodPost, "/api/sync/trigger", nil, nil)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200 (%s)", rec.Code, rec.Body.String())
		}
		var body sheetsync.SyncResult
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("unmarshal sync result: %v", err)
		}
		if body.Status != "success" || body.RowsRead != 15 || body.RowsInserted != 3 || body.RowsUpdated != 1 {
			t.Errorf("unexpected sync body: %+v", body)
		}

		syncer.err = errors.New("upstream unavailable")
		failRec := doJSONRequest(t, router, http.MethodPost, "/api/sync/trigger", nil, nil)
		if failRec.Code != http.StatusBadGateway {
			t.Fatalf("failed sync status = %d, want 502", failRec.Code)
		}
		if code := decodeErrorCode(t, failRec); code != "SYNC_FAILED" {
			t.Errorf("error.code = %q, want SYNC_FAILED", code)
		}
	})
}

func TestSPAFallback(t *testing.T) {
	distFS, err := web.DistFS()
	if err != nil {
		t.Fatalf("web.DistFS() error = %v", err)
	}
	router := NewRouter(Dependencies{
		Timezone: "Asia/Ho_Chi_Minh",
		StaticFS: distFS,
	})

	t.Run("unknown non-API route serves index.html", func(t *testing.T) {
		rec := doJSONRequest(t, router, http.MethodGet, "/words", nil, nil)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200", rec.Code)
		}
		if ct := rec.Header().Get("Content-Type"); !strings.Contains(ct, "text/html") {
			t.Errorf("Content-Type = %q, want text/html", ct)
		}
		if !strings.Contains(rec.Body.String(), "LexiSprint") && !strings.Contains(rec.Body.String(), "<html") {
			t.Errorf("expected index.html content, got %q", rec.Body.String())
		}
	})

	t.Run("unknown /api/* route returns 404 JSON error", func(t *testing.T) {
		rec := doJSONRequest(t, router, http.MethodGet, "/api/unknown", nil, nil)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("status = %d, want 404", rec.Code)
		}
		if code := decodeErrorCode(t, rec); code != "NOT_FOUND" {
			t.Errorf("error.code = %q, want NOT_FOUND", code)
		}
	})
}

func TestEdgeCases_ValidationTimezoneAndPagination(t *testing.T) {
	store := openTestStore(t)
	wordIDs := seedTestWords(t, store, "2026-12-10", 8)

	if err := store.RecordSyncRun(context.Background(), db.SyncRun{
		Status:       "success",
		RowsRead:     8,
		RowsInserted: 8,
		RowsUpdated:  0,
		RowsSkipped:  0,
		FinishedAt:   "2026-12-10T06:00:00Z",
	}); err != nil {
		t.Fatalf("RecordSyncRun() error = %v", err)
	}

	// Invalid timezone falls back to Asia/Ho_Chi_Minh (+07:00).
	router := NewRouter(Dependencies{
		Timezone: "Invalid/Zone",
		Store:    store,
		Now:      func() time.Time { return time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC) },
	})

	healthRec := doJSONRequest(t, router, http.MethodGet, "/api/health", nil, nil)
	if healthRec.Code != http.StatusOK {
		t.Fatalf("health status = %d, want 200", healthRec.Code)
	}
	var healthBody map[string]string
	_ = json.Unmarshal(healthRec.Body.Bytes(), &healthBody)
	if !strings.HasSuffix(healthBody["time"], "+07:00") {
		t.Errorf("fallback timezone time = %q, want +07:00 suffix", healthBody["time"])
	}

	// Stats summary includes last_sync object when sync_runs exists.
	statsRec := doJSONRequest(t, router, http.MethodGet, "/api/stats/summary", nil, nil)
	if statsRec.Code != http.StatusOK {
		t.Fatalf("stats status = %d, want 200", statsRec.Code)
	}
	var statsBody struct {
		LastSync *struct {
			Status       string `json:"status"`
			FinishedAt   string `json:"finished_at"`
			RowsInserted int    `json:"rows_inserted"`
			RowsUpdated  int    `json:"rows_updated"`
			RowsSkipped  int    `json:"rows_skipped"`
			ErrorMessage string `json:"error_message"`
		} `json:"last_sync"`
	}
	if err := json.Unmarshal(statsRec.Body.Bytes(), &statsBody); err != nil {
		t.Fatalf("unmarshal stats: %v", err)
	}
	if statsBody.LastSync == nil || statsBody.LastSync.Status != "success" || statsBody.LastSync.RowsInserted != 8 {
		t.Fatalf("unexpected last_sync = %+v", statsBody.LastSync)
	}

	// Empty body defaults resume=true; resume=false starts a fresh session.
	s1Rec := doJSONRequest(t, router, http.MethodPost, "/api/session/start", nil, nil)
	if s1Rec.Code != http.StatusOK {
		t.Fatalf("empty body start status = %d, want 200 (%s)", s1Rec.Code, s1Rec.Body.String())
	}
	var s1 struct {
		SessionID string `json:"session_id"`
	}
	_ = json.Unmarshal(s1Rec.Body.Bytes(), &s1)

	s2Rec := doJSONRequest(t, router, http.MethodPost, "/api/session/start", map[string]any{"resume": false}, nil)
	if s2Rec.Code != http.StatusOK {
		t.Fatalf("resume=false start status = %d, want 200", s2Rec.Code)
	}
	var s2 struct {
		SessionID string `json:"session_id"`
	}
	_ = json.Unmarshal(s2Rec.Body.Bytes(), &s2)
	if s2.SessionID == s1.SessionID {
		t.Errorf("resume=false returned same session_id %q", s2.SessionID)
	}

	// Completing s2 and later calling resume=true must NOT resurrect s1 (it must be abandoned).
	ansS2 := doJSONRequest(t, router, http.MethodPost, "/api/session/"+s2.SessionID+"/answer", map[string]any{
		"word_id": wordIDs[0], "round": 1, "question_type": "mcq_vi", "is_correct": true, "response_ms": 200,
	}, nil)
	if ansS2.Code != http.StatusOK {
		t.Fatalf("answer on s2 status = %d, want 200", ansS2.Code)
	}
	compS2 := doJSONRequest(t, router, http.MethodPost, "/api/session/"+s2.SessionID+"/complete", map[string]any{
		"duration_seconds": 60,
	}, nil)
	if compS2.Code != http.StatusOK {
		t.Fatalf("complete s2 status = %d, want 200", compS2.Code)
	}

	s3Rec := doJSONRequest(t, router, http.MethodPost, "/api/session/start", map[string]any{"resume": true}, nil)
	if s3Rec.Code != http.StatusOK {
		t.Fatalf("resume=true after complete status = %d, want 200", s3Rec.Code)
	}
	var s3 struct {
		SessionID string `json:"session_id"`
	}
	_ = json.Unmarshal(s3Rec.Body.Bytes(), &s3)
	if s3.SessionID == s1.SessionID || s3.SessionID == s2.SessionID {
		t.Errorf("resume=true resurrected stale/completed session %q (s1=%q, s2=%q)", s3.SessionID, s1.SessionID, s2.SessionID)
	}
	oldSess, err := store.GetSession(context.Background(), s1.SessionID)
	if err != nil {
		t.Fatalf("GetSession(s1) error = %v", err)
	}
	if oldSess.Status != db.SessionAbandoned {
		t.Errorf("s1 status = %q, want %q", oldSess.Status, db.SessionAbandoned)
	}

	// Validation on answer & complete & missing session.
	missingAns := doJSONRequest(t, router, http.MethodPost, "/api/session/sess_missing/answer", map[string]any{
		"word_id": wordIDs[0], "round": 1, "question_type": "mcq_vi", "is_correct": true, "response_ms": 100,
	}, nil)
	if missingAns.Code != http.StatusNotFound || decodeErrorCode(t, missingAns) != "SESSION_NOT_FOUND" {
		t.Errorf("missing session answer = %d / %s, want 404 SESSION_NOT_FOUND", missingAns.Code, missingAns.Body.String())
	}

	badQType := doJSONRequest(t, router, http.MethodPost, "/api/session/"+s3.SessionID+"/answer", map[string]any{
		"word_id": wordIDs[0], "round": 1, "question_type": "essay", "is_correct": true, "response_ms": 100,
	}, nil)
	if badQType.Code != http.StatusBadRequest || decodeErrorCode(t, badQType) != "INVALID_REQUEST" {
		t.Errorf("bad question_type = %d, want 400 INVALID_REQUEST", badQType.Code)
	}

	badWord := doJSONRequest(t, router, http.MethodPost, "/api/session/"+s3.SessionID+"/answer", map[string]any{
		"word_id": 999999, "round": 1, "question_type": "mcq_vi", "is_correct": true, "response_ms": 100,
	}, nil)
	if badWord.Code != http.StatusBadRequest || decodeErrorCode(t, badWord) != "INVALID_REQUEST" {
		t.Errorf("unknown word_id = %d, want 400 INVALID_REQUEST", badWord.Code)
	}

	negDur := doJSONRequest(t, router, http.MethodPost, "/api/session/"+s3.SessionID+"/complete", map[string]any{
		"duration_seconds": -5,
	}, nil)
	if negDur.Code != http.StatusBadRequest || decodeErrorCode(t, negDur) != "INVALID_REQUEST" {
		t.Errorf("negative duration = %d, want 400 INVALID_REQUEST", negDur.Code)
	}

	missingComp := doJSONRequest(t, router, http.MethodPost, "/api/session/sess_missing/complete", map[string]any{
		"duration_seconds": 60,
	}, nil)
	if missingComp.Code != http.StatusNotFound || decodeErrorCode(t, missingComp) != "SESSION_NOT_FOUND" {
		t.Errorf("missing complete = %d, want 404 SESSION_NOT_FOUND", missingComp.Code)
	}

	// Words limit cap and invalid offset.
	capRec := doJSONRequest(t, router, http.MethodGet, "/api/words?limit=999&offset=1", nil, nil)
	if capRec.Code != http.StatusOK {
		t.Fatalf("words limit=999 status = %d, want 200", capRec.Code)
	}
	var wordsBody struct {
		Limit  int `json:"limit"`
		Offset int `json:"offset"`
		Total  int `json:"total"`
	}
	_ = json.Unmarshal(capRec.Body.Bytes(), &wordsBody)
	if wordsBody.Limit != 200 || wordsBody.Offset != 1 || wordsBody.Total != 8 {
		t.Errorf("words pagination = %+v, want limit=200 offset=1 total=8", wordsBody)
	}

	badOffset := doJSONRequest(t, router, http.MethodGet, "/api/words?offset=-1", nil, nil)
	if badOffset.Code != http.StatusBadRequest || decodeErrorCode(t, badOffset) != "INVALID_REQUEST" {
		t.Errorf("negative offset = %d, want 400 INVALID_REQUEST", badOffset.Code)
	}
}

func seedCompletedDay(t *testing.T, store *db.Store, userID int64, localDate string) {
	t.Helper()
	if _, err := store.DB().Exec(`
		INSERT INTO daily_stats (user_id, local_date, sprints_completed, words_reviewed, total_score, total_duration_seconds)
		VALUES (?, ?, 1, 5, 100, 120)
		ON CONFLICT(user_id, local_date) DO UPDATE SET sprints_completed = sprints_completed + 1`,
		userID, localDate,
	); err != nil {
		t.Fatalf("seedCompletedDay(%d, %s): %v", userID, localDate, err)
	}
}

func completeOneWordSprint(t *testing.T, router http.Handler, wordID int64) map[string]any {
	t.Helper()
	startRec := doJSONRequest(t, router, http.MethodPost, "/api/session/start", map[string]any{"resume": false}, nil)
	if startRec.Code != http.StatusOK {
		t.Fatalf("start status = %d (%s)", startRec.Code, startRec.Body.String())
	}
	var startBody struct {
		SessionID string `json:"session_id"`
	}
	if err := json.Unmarshal(startRec.Body.Bytes(), &startBody); err != nil {
		t.Fatalf("unmarshal start: %v", err)
	}
	ansRec := doJSONRequest(t, router, http.MethodPost, "/api/session/"+startBody.SessionID+"/answer", map[string]any{
		"word_id":       wordID,
		"round":         1,
		"question_type": "mcq_vi",
		"is_correct":    true,
		"response_ms":   400,
	}, nil)
	if ansRec.Code != http.StatusOK {
		t.Fatalf("answer status = %d (%s)", ansRec.Code, ansRec.Body.String())
	}
	compRec := doJSONRequest(t, router, http.MethodPost, "/api/session/"+startBody.SessionID+"/complete", map[string]any{
		"duration_seconds": 60,
	}, nil)
	if compRec.Code != http.StatusOK {
		t.Fatalf("complete status = %d (%s)", compRec.Code, compRec.Body.String())
	}
	var raw map[string]any
	if err := json.Unmarshal(compRec.Body.Bytes(), &raw); err != nil {
		t.Fatalf("unmarshal complete: %v", err)
	}
	return raw
}

func TestStatsSummary_StreakFreezeFieldsAndSettlement(t *testing.T) {
	store := openTestStore(t)
	ctx := context.Background()
	loc, _ := time.LoadLocation("Asia/Ho_Chi_Minh")
	now := time.Date(2026, 12, 9, 3, 30, 0, 0, loc)

	router := NewRouter(Dependencies{
		Timezone: "Asia/Ho_Chi_Minh",
		Store:    store,
		Now:      func() time.Time { return now },
	})

	// 1. Fresh DB: frozen_dates is [] (never null), freeze fields present.
	rec := doJSONRequest(t, router, http.MethodGet, "/api/stats/summary", nil, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("stats status = %d (%s)", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), `"frozen_dates":[]`) {
		t.Fatalf("expected non-null empty frozen_dates array in JSON, got %s", rec.Body.String())
	}
	var body struct {
		CurrentStreak    int      `json:"current_streak"`
		LongestStreak    int      `json:"longest_streak"`
		StreakFreezes    int      `json:"streak_freezes"`
		MaxStreakFreezes int      `json:"max_streak_freezes"`
		FrozenDates      []string `json:"frozen_dates"`
		RecentFreezeDate string   `json:"recent_freeze_date"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal stats: %v", err)
	}
	if body.StreakFreezes != 0 || body.MaxStreakFreezes != 2 || body.RecentFreezeDate != "" || len(body.FrozenDates) != 0 {
		t.Fatalf("unexpected initial freeze summary: %+v", body)
	}

	// 2. Seed 7 completed days (Dec 1..7) and 1 freeze earned at milestone 7.
	for d := 1; d <= 7; d++ {
		seedCompletedDay(t, store, db.DefaultLocalUserID, fmt.Sprintf("2026-12-%02d", d))
	}
	if err := store.UpdateUserFreezeState(ctx, db.DefaultLocalUserID, 1, 7); err != nil {
		t.Fatalf("UpdateUserFreezeState: %v", err)
	}

	// Before 04:00 on Dec 9: Dec 8 is NOT settled yet, so freeze is NOT consumed.
	recBefore4 := doJSONRequest(t, router, http.MethodGet, "/api/stats/summary", nil, nil)
	if recBefore4.Code != http.StatusOK {
		t.Fatalf("stats before 04:00 status = %d", recBefore4.Code)
	}
	_ = json.Unmarshal(recBefore4.Body.Bytes(), &body)
	if body.StreakFreezes != 1 || len(body.FrozenDates) != 0 || body.RecentFreezeDate != "" {
		t.Fatalf("expected no consumption before 04:00, got %+v", body)
	}

	// At 04:00 on Dec 9: Dec 8 is settled, 1 freeze consumed, streak preserved at 7.
	now = time.Date(2026, 12, 9, 4, 0, 0, 0, loc)
	recAfter4 := doJSONRequest(t, router, http.MethodGet, "/api/stats/summary", nil, nil)
	if recAfter4.Code != http.StatusOK {
		t.Fatalf("stats after 04:00 status = %d", recAfter4.Code)
	}
	_ = json.Unmarshal(recAfter4.Body.Bytes(), &body)
	if body.StreakFreezes != 0 || body.MaxStreakFreezes != 2 || body.CurrentStreak != 7 || body.LongestStreak != 7 {
		t.Fatalf("unexpected stats after settlement: %+v", body)
	}
	if len(body.FrozenDates) != 1 || body.FrozenDates[0] != "2026-12-08" || body.RecentFreezeDate != "2026-12-08" {
		t.Fatalf("expected Dec 8 frozen and recent_freeze_date, got %+v", body)
	}

	// Idempotent double call at 09:00 does not consume again or duplicate.
	now = time.Date(2026, 12, 9, 9, 0, 0, 0, loc)
	recRepeat := doJSONRequest(t, router, http.MethodGet, "/api/stats/summary", nil, nil)
	if recRepeat.Code != http.StatusOK {
		t.Fatalf("stats repeat status = %d", recRepeat.Code)
	}
	_ = json.Unmarshal(recRepeat.Body.Bytes(), &body)
	if body.StreakFreezes != 0 || len(body.FrozenDates) != 1 || body.CurrentStreak != 7 {
		t.Fatalf("expected idempotent repeat stats, got %+v", body)
	}
}

func TestSessionComplete_FreezeMilestoneAndCap(t *testing.T) {
	store := openTestStore(t)
	wordIDs := seedTestWords(t, store, "2026-12-01", 8)
	loc, _ := time.LoadLocation("Asia/Ho_Chi_Minh")
	now := time.Date(2026, 12, 7, 10, 0, 0, 0, loc)

	router := NewRouter(Dependencies{
		Timezone: "Asia/Ho_Chi_Minh",
		Store:    store,
		Now:      func() time.Time { return now },
	})

	// Seed days 1..6; completing day 7 reaches streak 7 and awards freeze #1.
	for d := 1; d <= 6; d++ {
		seedCompletedDay(t, store, db.DefaultLocalUserID, fmt.Sprintf("2026-12-%02d", d))
	}
	res7 := completeOneWordSprint(t, router, wordIDs[0])
	if res7["current_streak"] != float64(7) || res7["streak_freezes"] != float64(1) ||
		res7["max_streak_freezes"] != float64(2) || res7["freeze_earned_today"] != true {
		t.Fatalf("day 7 complete = %+v, want streak=7 freezes=1 max=2 earned=true", res7)
	}

	// Second sprint same day does NOT double-award.
	res7b := completeOneWordSprint(t, router, wordIDs[0])
	if res7b["streak_freezes"] != float64(1) || res7b["freeze_earned_today"] != false {
		t.Fatalf("day 7 second sprint = %+v, want freezes=1 earned=false", res7b)
	}

	// Complete days 8..13, then complete day 14 via API -> awards freeze #2.
	for d := 8; d <= 13; d++ {
		seedCompletedDay(t, store, db.DefaultLocalUserID, fmt.Sprintf("2026-12-%02d", d))
	}
	now = time.Date(2026, 12, 14, 10, 0, 0, 0, loc)
	res14 := completeOneWordSprint(t, router, wordIDs[0])
	if res14["current_streak"] != float64(14) || res14["streak_freezes"] != float64(2) || res14["freeze_earned_today"] != true {
		t.Fatalf("day 14 complete = %+v, want streak=14 freezes=2 earned=true", res14)
	}

	// Complete days 15..20, then complete day 21 via API -> capped at 2, earned=false.
	for d := 15; d <= 20; d++ {
		seedCompletedDay(t, store, db.DefaultLocalUserID, fmt.Sprintf("2026-12-%02d", d))
	}
	now = time.Date(2026, 12, 21, 10, 0, 0, 0, loc)
	res21 := completeOneWordSprint(t, router, wordIDs[0])
	if res21["current_streak"] != float64(21) || res21["streak_freezes"] != float64(2) || res21["freeze_earned_today"] != false {
		t.Fatalf("day 21 complete = %+v, want streak=21 freezes=2 earned=false", res21)
	}
}

func TestLazySettlementOnSessionEndpointsAndAllUsersLoop(t *testing.T) {
	store := openTestStore(t)
	ctx := context.Background()
	wordIDs := seedTestWords(t, store, "2026-12-01", 8)
	loc, _ := time.LoadLocation("Asia/Ho_Chi_Minh")
	now := time.Date(2026, 12, 9, 8, 0, 0, 0, loc)

	// Local user had 7-day streak (Dec 1..7) with 1 freeze and missed Dec 8.
	for d := 1; d <= 7; d++ {
		seedCompletedDay(t, store, db.DefaultLocalUserID, fmt.Sprintf("2026-12-%02d", d))
	}
	if err := store.UpdateUserFreezeState(ctx, db.DefaultLocalUserID, 1, 7); err != nil {
		t.Fatalf("UpdateUserFreezeState(local): %v", err)
	}

	router := NewRouter(Dependencies{
		Timezone: "Asia/Ho_Chi_Minh",
		Store:    store,
		Now:      func() time.Time { return now },
	})

	// Calling POST /api/session/start lazily settles Dec 8 before starting.
	startRec := doJSONRequest(t, router, http.MethodPost, "/api/session/start", nil, nil)
	if startRec.Code != http.StatusOK {
		t.Fatalf("start status = %d (%s)", startRec.Code, startRec.Body.String())
	}
	var startBody struct {
		SessionID string `json:"session_id"`
	}
	_ = json.Unmarshal(startRec.Body.Bytes(), &startBody)

	frozenLocal, err := store.ListFrozenDates(ctx)
	if err != nil {
		t.Fatalf("ListFrozenDates: %v", err)
	}
	if len(frozenLocal) != 1 || frozenLocal[0] != "2026-12-08" {
		t.Fatalf("expected lazy settlement on session start to freeze 2026-12-08, got %v", frozenLocal)
	}

	// Completing the sprint on Dec 9 bridges across frozen Dec 8 -> streak becomes 8.
	ansRec := doJSONRequest(t, router, http.MethodPost, "/api/session/"+startBody.SessionID+"/answer", map[string]any{
		"word_id": wordIDs[0], "round": 1, "question_type": "mcq_vi", "is_correct": true, "response_ms": 300,
	}, nil)
	if ansRec.Code != http.StatusOK {
		t.Fatalf("answer status = %d", ansRec.Code)
	}
	compRec := doJSONRequest(t, router, http.MethodPost, "/api/session/"+startBody.SessionID+"/complete", map[string]any{
		"duration_seconds": 60,
	}, nil)
	if compRec.Code != http.StatusOK {
		t.Fatalf("complete status = %d", compRec.Code)
	}
	var compBody map[string]any
	_ = json.Unmarshal(compRec.Body.Bytes(), &compBody)
	if compBody["current_streak"] != float64(8) || compBody["streak_freezes"] != float64(0) {
		t.Fatalf("expected bridged streak=8 freezes=0, got %+v", compBody)
	}

	// Second user settled via SettleAllUsersStreakFreezes.
	userB, err := store.UpsertGoogleUser(ctx, "sub-bg", "bg@example.com", "BG", "")
	if err != nil {
		t.Fatalf("UpsertGoogleUser: %v", err)
	}
	for d := 1; d <= 7; d++ {
		seedCompletedDay(t, store, userB.ID, fmt.Sprintf("2026-12-%02d", d))
	}
	if err := store.UpdateUserFreezeState(ctx, userB.ID, 1, 7); err != nil {
		t.Fatalf("UpdateUserFreezeState(userB): %v", err)
	}

	if err := SettleAllUsersStreakFreezes(ctx, store, "Asia/Ho_Chi_Minh", now, nil); err != nil {
		t.Fatalf("SettleAllUsersStreakFreezes: %v", err)
	}
	// Re-running is idempotent.
	if err := SettleAllUsersStreakFreezes(ctx, store, "Asia/Ho_Chi_Minh", now, nil); err != nil {
		t.Fatalf("SettleAllUsersStreakFreezes repeat: %v", err)
	}

	ctxB := db.WithUserID(ctx, userB.ID)
	frozenB, err := store.ListFrozenDates(ctxB)
	if err != nil {
		t.Fatalf("ListFrozenDates(userB): %v", err)
	}
	if len(frozenB) != 1 || frozenB[0] != "2026-12-08" {
		t.Fatalf("expected userB frozen [2026-12-08], got %v", frozenB)
	}
	gotB, err := store.GetUserByID(ctx, userB.ID)
	if err != nil {
		t.Fatalf("GetUserByID(userB): %v", err)
	}
	if gotB.StreakFreezes != 0 || gotB.LastStreakSettledDate != "2026-12-08" {
		t.Fatalf("unexpected userB after SettleAllUsersStreakFreezes: %+v", gotB)
	}
}

func TestSessionComplete_Before4AMAfterMissedDayPreservesMilestone(t *testing.T) {
	store := openTestStore(t)
	ctx := context.Background()
	wordIDs := seedTestWords(t, store, "2026-12-01", 8)
	loc, _ := time.LoadLocation("Asia/Ho_Chi_Minh")

	// User completed Dec 1..7, earned 1 freeze at milestone 7, settled through Dec 7, and missed Dec 8.
	for d := 1; d <= 7; d++ {
		seedCompletedDay(t, store, db.DefaultLocalUserID, fmt.Sprintf("2026-12-%02d", d))
	}
	if err := store.ApplyStreakFreezeSettlementTx(ctx, db.DefaultLocalUserID, "2026-12-07", 1, 7, nil); err != nil {
		t.Fatalf("ApplyStreakFreezeSettlementTx: %v", err)
	}

	now := time.Date(2026, 12, 9, 3, 30, 0, 0, loc)
	router := NewRouter(Dependencies{
		Timezone: "Asia/Ho_Chi_Minh",
		Store:    store,
		Now:      func() time.Time { return now },
	})

	// Completing a sprint at 03:30 on Dec 9 (before 04:00 cutoff):
	// Dec 8 is not settled yet, so current_streak is 1, freeze is still 1,
	// and last_freeze_milestone MUST remain 7 (not prematurely reset to 0).
	resEarly := completeOneWordSprint(t, router, wordIDs[0])
	if resEarly["current_streak"] != float64(1) ||
		resEarly["streak_freezes"] != float64(1) ||
		resEarly["freeze_earned_today"] != false {
		t.Fatalf("03:30 complete = %+v, want streak=1 freezes=1 earned=false", resEarly)
	}
	userAfterEarly, err := store.GetUserByID(ctx, db.DefaultLocalUserID)
	if err != nil {
		t.Fatalf("GetUserByID after 03:30: %v", err)
	}
	if userAfterEarly.LastFreezeMilestone != 7 || userAfterEarly.StreakFreezes != 1 {
		t.Fatalf("expected LastFreezeMilestone=7 StreakFreezes=1 after 03:30 complete, got %+v", userAfterEarly)
	}

	// After 04:00 on Dec 9: settlement freezes Dec 8, restores streak to 8, consumes freeze -> 0.
	now = time.Date(2026, 12, 9, 4, 5, 0, 0, loc)
	statsRec := doJSONRequest(t, router, http.MethodGet, "/api/stats/summary", nil, nil)
	if statsRec.Code != http.StatusOK {
		t.Fatalf("stats after 04:00 status = %d (%s)", statsRec.Code, statsRec.Body.String())
	}
	var statsBody struct {
		CurrentStreak int      `json:"current_streak"`
		StreakFreezes int      `json:"streak_freezes"`
		FrozenDates   []string `json:"frozen_dates"`
	}
	if err := json.Unmarshal(statsRec.Body.Bytes(), &statsBody); err != nil {
		t.Fatalf("unmarshal stats: %v", err)
	}
	if statsBody.CurrentStreak != 8 || statsBody.StreakFreezes != 0 ||
		len(statsBody.FrozenDates) != 1 || statsBody.FrozenDates[0] != "2026-12-08" {
		t.Fatalf("stats after 04:00 = %+v, want streak=8 freezes=0 frozen=[2026-12-08]", statsBody)
	}

	// Completing another sprint on Dec 9 at 04:10 must NOT double-award milestone 7.
	now = time.Date(2026, 12, 9, 4, 10, 0, 0, loc)
	resAfter := completeOneWordSprint(t, router, wordIDs[0])
	if resAfter["current_streak"] != float64(8) ||
		resAfter["streak_freezes"] != float64(0) ||
		resAfter["freeze_earned_today"] != false {
		t.Fatalf("04:10 complete = %+v, want streak=8 freezes=0 earned=false (no double milestone 7)", resAfter)
	}
}

func TestStatsSummarySprintPlanAndSessionStartPace(t *testing.T) {
	type sprintPlanBody struct {
		Pace              string `json:"pace"`
		NewLimit          int    `json:"new_limit"`
		ReviewLimit       int    `json:"review_limit"`
		RetentionLimit    int    `json:"retention_limit"`
		PlannedNew        int    `json:"planned_new"`
		PlannedUnmastered int    `json:"planned_unmastered"`
		PlannedRetention  int    `json:"planned_retention"`
		PlannedTotal      int    `json:"planned_total"`
		EstimatedMinutes  string `json:"estimated_minutes"`
	}
	type statsWithPlan struct {
		DueCounts  db.DueCounts   `json:"due_counts"`
		SprintPlan sprintPlanBody `json:"sprint_plan"`
	}

	t.Run("insufficient words returns zero planned counts with configured limits", func(t *testing.T) {
		store := openTestStore(t)
		seedTestWords(t, store, "2026-12-10", 2)
		router := NewRouter(Dependencies{
			Timezone: "Asia/Ho_Chi_Minh",
			Store:    store,
			Now:      fixedClock(2026, 12, 10, 9),
		})

		rec := doJSONRequest(t, router, http.MethodGet, "/api/stats/summary", nil, nil)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200 (%s)", rec.Code, rec.Body.String())
		}
		var body statsWithPlan
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("unmarshal stats: %v", err)
		}
		want := sprintPlanBody{
			Pace:              "medium",
			NewLimit:          5,
			ReviewLimit:       6,
			RetentionLimit:    2,
			PlannedNew:        0,
			PlannedUnmastered: 0,
			PlannedRetention:  0,
			PlannedTotal:      0,
			EstimatedMinutes:  "4–5",
		}
		if body.SprintPlan != want {
			t.Fatalf("sprint_plan = %+v, want %+v", body.SprintPlan, want)
		}
	})

	t.Run("day-1 10 new words sprint_plan reflects low/medium/high and session start obeys low pace", func(t *testing.T) {
		store := openTestStore(t)
		seedTestWords(t, store, "2026-12-10", 10)
		router := NewRouter(Dependencies{
			Timezone: "Asia/Ho_Chi_Minh",
			Store:    store,
			Now:      fixedClock(2026, 12, 10, 9),
		})

		cases := []struct {
			pace string
			want sprintPlanBody
		}{
			{
				pace: "low",
				want: sprintPlanBody{
					Pace: "low", NewLimit: 3, ReviewLimit: 5, RetentionLimit: 1,
					PlannedNew: 3, PlannedTotal: 3, EstimatedMinutes: "2–3",
				},
			},
			{
				pace: "medium",
				want: sprintPlanBody{
					Pace: "medium", NewLimit: 5, ReviewLimit: 6, RetentionLimit: 2,
					PlannedNew: 5, PlannedTotal: 5, EstimatedMinutes: "4–5",
				},
			},
			{
				pace: "high",
				want: sprintPlanBody{
					Pace: "high", NewLimit: 8, ReviewLimit: 8, RetentionLimit: 2,
					PlannedNew: 8, PlannedTotal: 8, EstimatedMinutes: "6–8",
				},
			},
		}

		for _, tc := range cases {
			putRec := doJSONRequest(t, router, http.MethodPut, "/api/settings", map[string]any{"daily_pace": tc.pace}, nil)
			if putRec.Code != http.StatusOK {
				t.Fatalf("PUT settings pace=%s status=%d body=%s", tc.pace, putRec.Code, putRec.Body.String())
			}

			statsRec := doJSONRequest(t, router, http.MethodGet, "/api/stats/summary", nil, nil)
			if statsRec.Code != http.StatusOK {
				t.Fatalf("GET stats pace=%s status=%d body=%s", tc.pace, statsRec.Code, statsRec.Body.String())
			}
			var body statsWithPlan
			if err := json.Unmarshal(statsRec.Body.Bytes(), &body); err != nil {
				t.Fatalf("unmarshal stats: %v", err)
			}
			if body.DueCounts.New != 10 || body.DueCounts.TotalWords != 10 {
				t.Fatalf("due_counts changed unexpectedly: %+v", body.DueCounts)
			}
			if body.SprintPlan != tc.want {
				t.Fatalf("pace=%s sprint_plan = %+v, want %+v", tc.pace, body.SprintPlan, tc.want)
			}
		}

		// Set pace back to low and verify POST /api/session/start yields exactly 3 intro words.
		putLow := doJSONRequest(t, router, http.MethodPut, "/api/settings", map[string]any{"daily_pace": "low"}, nil)
		if putLow.Code != http.StatusOK {
			t.Fatalf("PUT low status=%d", putLow.Code)
		}
		startRec := doJSONRequest(t, router, http.MethodPost, "/api/session/start", map[string]any{"resume": false}, nil)
		if startRec.Code != http.StatusOK {
			t.Fatalf("POST /api/session/start status=%d body=%s", startRec.Code, startRec.Body.String())
		}
		var startBody struct {
			IntroWords []any `json:"intro_words"`
			Rounds     struct {
				Round1MCQ []any `json:"round1_mcq"`
			} `json:"rounds"`
		}
		if err := json.Unmarshal(startRec.Body.Bytes(), &startBody); err != nil {
			t.Fatalf("unmarshal start: %v", err)
		}
		if len(startBody.IntroWords) != 3 || len(startBody.Rounds.Round1MCQ) != 3 {
			t.Fatalf("low pace session start got intro=%d r1=%d, want 3 and 3", len(startBody.IntroWords), len(startBody.Rounds.Round1MCQ))
		}
	})
}
