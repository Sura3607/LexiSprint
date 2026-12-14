package httpapi

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	mathrand "math/rand"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/lexisprint/lexisprint/internal/auth"
	"github.com/lexisprint/lexisprint/internal/db"
	"github.com/lexisprint/lexisprint/internal/srs"
	sheetsync "github.com/lexisprint/lexisprint/internal/sync"
)

const (
	maxRequestBodyBytes = 1 << 20
	defaultWordsLimit   = 50
	maxWordsLimit       = 200
)

var validQuestionTypes = map[string]struct{}{
	"mcq_vi":     {},
	"fill_blank": {},
	"pair_match": {},
	"scenario":   {},
	"word_tiles": {},
}

// SyncTrigger abstracts the 1-way vocabulary sync execution for HTTP handlers.
type SyncTrigger interface {
	RunOnce(ctx context.Context) (sheetsync.SyncResult, error)
}

type apiHandler struct {
	store       *db.Store
	syncer      SyncTrigger
	userWorker  *sheetsync.Worker
	authToken   string
	googleOAuth *auth.GoogleOAuth
	sessions    *auth.SessionManager
	loc         *time.Location
	now         func() time.Time
	logger      *slog.Logger
}

func newAPIHandler(deps Dependencies, loc *time.Location) *apiHandler {
	nowFn := deps.Now
	if nowFn == nil {
		nowFn = time.Now
	}
	logger := deps.Logger
	if logger == nil {
		logger = slog.Default()
	}
	sessions := deps.SessionManager
	if sessions == nil {
		sessions = auth.NewSessionManager("", nowFn)
	}
	return &apiHandler{
		store:       deps.Store,
		syncer:      deps.Syncer,
		userWorker:  sheetsync.NewWorker(deps.Store, nil, deps.Timezone, nowFn, logger),
		authToken:   deps.AuthToken,
		googleOAuth: deps.GoogleOAuth,
		sessions:    sessions,
		loc:         loc,
		now:         nowFn,
		logger:      logger,
	}
}

func (h *apiHandler) nowLocal() time.Time {
	return h.now().In(h.loc)
}

func (h *apiHandler) settleUserStreakFreezes(ctx context.Context, nowLocal time.Time) (*db.User, error) {
	return SettleUserStreakFreezes(ctx, h.store, nowLocal)
}

// SettleUserStreakFreezes atomically loads the active user, completed dates, and frozen dates
// inside a single SQLite transaction, runs srs.SettleStreakFreezes at nowLocal, and persists any changes.
func SettleUserStreakFreezes(ctx context.Context, store *db.Store, nowLocal time.Time) (*db.User, error) {
	if store == nil {
		return nil, nil
	}
	userID := db.UserIDFromContext(ctx)
	return store.SettleStreakFreezesTx(ctx, userID, func(snap db.StreakSettlementSnapshot) db.StreakSettlementPlan {
		res := srs.SettleStreakFreezes(srs.FreezeSettlementInput{
			CompletedDates:  snap.CompletedDates,
			FrozenDates:     snap.FrozenDates,
			NowLocal:        nowLocal,
			LastSettledDate: snap.User.LastStreakSettledDate,
			Freezes:         snap.User.StreakFreezes,
			LastMilestone:   snap.User.LastFreezeMilestone,
		})
		return db.StreakSettlementPlan{
			NewlyFrozenDates: res.NewlyFrozenDates,
			Freezes:          res.Freezes,
			LastMilestone:    res.LastMilestone,
			SettledThrough:   res.SettledThrough,
			Changed:          res.StreakBroken,
		}
	})
}

// SettleAllUsersStreakFreezes runs streak freeze settlement for every user in the given timezone.
func SettleAllUsersStreakFreezes(ctx context.Context, store *db.Store, timezone string, now time.Time, logger *slog.Logger) error {
	if store == nil {
		return nil
	}
	if logger == nil {
		logger = slog.Default()
	}
	loc := loadLocation(timezone, logger)
	nowLocal := now.In(loc)
	userIDs, err := store.ListAllUserIDs(ctx)
	if err != nil {
		return err
	}
	for _, uid := range userIDs {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		userCtx := db.WithUserID(ctx, uid)
		if _, err := SettleUserStreakFreezes(userCtx, store, nowLocal); err != nil {
			logger.Error("streak freeze settlement failed", "user_id", uid, "err", err)
		}
	}
	return nil
}

func (h *apiHandler) loadUserPace(ctx context.Context) (string, error) {
	user, err := h.store.GetUserByID(ctx, db.UserIDFromContext(ctx))
	if errors.Is(err, sql.ErrNoRows) {
		return srs.PaceMedium, nil
	}
	if err != nil {
		return "", err
	}
	return srs.NormalizePace(user.DailyPace), nil
}

func (h *apiHandler) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status":  "ok",
		"service": "lexisprint",
		"version": appVersion,
		"time":    h.nowLocal().Format(time.RFC3339),
	})
}

type lastSyncPayload struct {
	Status       string `json:"status"`
	FinishedAt   string `json:"finished_at"`
	RowsInserted int    `json:"rows_inserted"`
	RowsUpdated  int    `json:"rows_updated"`
	RowsSkipped  int    `json:"rows_skipped"`
	ErrorMessage string `json:"error_message"`
}

type sprintPlanPayload struct {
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

func (h *apiHandler) handleStatsSummary(w http.ResponseWriter, r *http.Request) {
	if h.store == nil {
		writeError(w, http.StatusServiceUnavailable, "STORE_UNAVAILABLE", "database store is not configured")
		return
	}

	nowLocal := h.nowLocal()
	todayLocal := nowLocal.Format("2006-01-02")

	user, err := h.settleUserStreakFreezes(r.Context(), nowLocal)
	if err != nil {
		h.logger.Error("settle streak freezes failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to settle streak freezes")
		return
	}

	summary, err := h.store.GetStatsSummary(r.Context(), todayLocal)
	if err != nil {
		h.logger.Error("get stats summary failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to load summary stats")
		return
	}

	pace := srs.NormalizePace(user.DailyPace)
	allWords, err := h.store.ListAllWordsWithSRS(r.Context())
	if err != nil {
		h.logger.Error("list words for stats sprint plan failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to load vocabulary words")
		return
	}
	items := make([]srs.WordItem, 0, len(allWords))
	for _, wItem := range allWords {
		items = append(items, toSRSWordItem(wItem))
	}

	cfg := srs.PoolConfigForPace(pace)
	sprintPlan := sprintPlanPayload{
		Pace:             cfg.Pace,
		NewLimit:         cfg.MaxNew,
		ReviewLimit:      cfg.MaxReview,
		RetentionLimit:   cfg.MaxRetention,
		EstimatedMinutes: cfg.EstimatedMinutes,
	}
	sel, err := srs.SelectPoolWithConfig(items, todayLocal, cfg, mathrand.New(mathrand.NewSource(1)))
	if err == nil {
		sprintPlan.PlannedNew = len(sel.NewWords)
		sprintPlan.PlannedUnmastered = len(sel.UnmasteredWords)
		sprintPlan.PlannedRetention = len(sel.RetentionWords)
		sprintPlan.PlannedTotal = sprintPlan.PlannedNew + sprintPlan.PlannedUnmastered + sprintPlan.PlannedRetention
	} else if !errors.Is(err, srs.ErrInsufficientWords) {
		h.logger.Error("select pool for stats sprint plan failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to compute sprint plan")
		return
	}

	currentStreak, longestStreak := srs.CalculateStreakWithFreezes(summary.CompletedDates, summary.FrozenDates, todayLocal)

	boxDist := map[string]int{
		"0": summary.BoxDistribution[0],
		"1": summary.BoxDistribution[1],
		"2": summary.BoxDistribution[2],
		"3": summary.BoxDistribution[3],
		"4": summary.BoxDistribution[4],
		"5": summary.BoxDistribution[5],
	}

	var lastSync *lastSyncPayload
	if summary.LastSync != nil {
		lastSync = &lastSyncPayload{
			Status:       summary.LastSync.Status,
			FinishedAt:   summary.LastSync.FinishedAt,
			RowsInserted: summary.LastSync.RowsInserted,
			RowsUpdated:  summary.LastSync.RowsUpdated,
			RowsSkipped:  summary.LastSync.RowsSkipped,
			ErrorMessage: summary.LastSync.ErrorMessage,
		}
	}

	completedDates := summary.CompletedDates
	if completedDates == nil {
		completedDates = []string{}
	}
	frozenDates := summary.FrozenDates
	if frozenDates == nil {
		frozenDates = []string{}
	}

	yesterdayLocal := nowLocal.AddDate(0, 0, -1).Format("2006-01-02")
	recentFreezeDate := ""
	for _, d := range frozenDates {
		if d == yesterdayLocal {
			recentFreezeDate = yesterdayLocal
			break
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"local_date":         todayLocal,
		"current_streak":     currentStreak,
		"longest_streak":     longestStreak,
		"completed_today":    summary.CompletedToday,
		"completed_dates":    completedDates,
		"frozen_dates":       frozenDates,
		"streak_freezes":     user.StreakFreezes,
		"max_streak_freezes": srs.MaxStreakFreezes,
		"recent_freeze_date": recentFreezeDate,
		"due_counts":         summary.DueCounts,
		"sprint_plan":        sprintPlan,
		"box_distribution":   boxDist,
		"last_sync":          lastSync,
	})
}

type startSessionRequest struct {
	Resume *bool `json:"resume"`
}

type answeredLogItem struct {
	WordID       int64  `json:"word_id"`
	Round        int    `json:"round"`
	QuestionType string `json:"question_type"`
	IsCorrect    bool   `json:"is_correct"`
}

type startSessionResponse struct {
	SessionID    string            `json:"session_id"`
	LocalDate    string            `json:"local_date"`
	Status       string            `json:"status"`
	IntroWords   []srs.IntroWord   `json:"intro_words"`
	Rounds       srs.RoundsPayload `json:"rounds"`
	AnsweredLogs []answeredLogItem `json:"answered_logs"`
}

func (h *apiHandler) handleSessionStart(w http.ResponseWriter, r *http.Request) {
	if h.store == nil {
		writeError(w, http.StatusServiceUnavailable, "STORE_UNAVAILABLE", "database store is not configured")
		return
	}

	resume := true
	raw, err := io.ReadAll(io.LimitReader(r.Body, maxRequestBodyBytes))
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "failed to read request body")
		return
	}
	if trimmed := bytes.TrimSpace(raw); len(trimmed) > 0 {
		if bytes.Equal(trimmed, []byte("null")) {
			writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "request body must be a JSON object")
			return
		}
		var req startSessionRequest
		if err := json.Unmarshal(trimmed, &req); err != nil {
			writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "invalid JSON request body")
			return
		}
		if req.Resume != nil {
			resume = *req.Resume
		}
	}

	nowLocal := h.nowLocal()
	todayLocal := nowLocal.Format("2006-01-02")
	if _, err := h.settleUserStreakFreezes(r.Context(), nowLocal); err != nil {
		h.logger.Error("settle streak freezes failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to settle streak freezes")
		return
	}

	if resume {
		active, err := h.store.GetActiveSession(r.Context(), todayLocal)
		if err != nil {
			h.logger.Error("get active session failed", "err", err)
			writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to check active session")
			return
		}
		if active != nil {
			var payload srs.SessionPayload
			if err := json.Unmarshal([]byte(active.PayloadJSON), &payload); err != nil {
				h.logger.Error("unmarshal active session payload failed", "session_id", active.ID, "err", err)
				writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "corrupt session payload")
				return
			}
			normalizeSessionPayload(&payload)

			logs, err := h.store.ListSessionReviewLogs(r.Context(), active.ID)
			if err != nil {
				h.logger.Error("list active session logs failed", "session_id", active.ID, "err", err)
				writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to load session answers")
				return
			}
			answered := make([]answeredLogItem, 0, len(logs))
			for _, l := range logs {
				answered = append(answered, answeredLogItem{
					WordID:       l.WordID,
					Round:        l.Round,
					QuestionType: l.QuestionType,
					IsCorrect:    l.IsCorrect,
				})
			}

			writeJSON(w, http.StatusOK, startSessionResponse{
				SessionID:    active.ID,
				LocalDate:    active.LocalDate,
				Status:       active.Status,
				IntroWords:   payload.IntroWords,
				Rounds:       payload.Rounds,
				AnsweredLogs: answered,
			})
			return
		}
	}

	allWords, err := h.store.ListAllWordsWithSRS(r.Context())
	if err != nil {
		h.logger.Error("list words for session failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to load vocabulary words")
		return
	}

	items := make([]srs.WordItem, 0, len(allWords))
	for _, wItem := range allWords {
		items = append(items, toSRSWordItem(wItem))
	}

	pace, err := h.loadUserPace(r.Context())
	if err != nil {
		h.logger.Error("load user pace for session failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to load user pace")
		return
	}

	payload, err := srs.GenerateSessionWithConfig(items, todayLocal, srs.PoolConfigForPace(pace), nil)
	if errors.Is(err, srs.ErrInsufficientWords) {
		writeError(w, http.StatusUnprocessableEntity, "INSUFFICIENT_WORDS", err.Error())
		return
	}
	if err != nil {
		h.logger.Error("build session payload failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to build sprint session")
		return
	}
	normalizeSessionPayload(&payload)

	sessionID, err := newSessionID()
	if err != nil {
		h.logger.Error("generate session id failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to allocate session id")
		return
	}

	payloadBytes, err := json.Marshal(payload)
	if err != nil {
		h.logger.Error("marshal session payload failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to serialize sprint session")
		return
	}

	plannedQuestions := countPlannedQuestions(payload.Rounds)
	if !resume {
		if err := h.store.AbandonActiveSessions(r.Context(), todayLocal); err != nil {
			h.logger.Error("abandon active sessions failed", "local_date", todayLocal, "err", err)
			writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to clear prior active sessions")
			return
		}
	}
	if err := h.store.CreateSession(r.Context(), db.Session{
		ID:             sessionID,
		LocalDate:      todayLocal,
		Status:         db.SessionInProgress,
		PayloadJSON:    string(payloadBytes),
		TotalQuestions: plannedQuestions,
	}); err != nil {
		h.logger.Error("create session failed", "session_id", sessionID, "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to persist sprint session")
		return
	}

	writeJSON(w, http.StatusOK, startSessionResponse{
		SessionID:    sessionID,
		LocalDate:    todayLocal,
		Status:       db.SessionInProgress,
		IntroWords:   payload.IntroWords,
		Rounds:       payload.Rounds,
		AnsweredLogs: make([]answeredLogItem, 0),
	})
}

type answerRequest struct {
	WordID       int64  `json:"word_id"`
	Round        int    `json:"round"`
	QuestionType string `json:"question_type"`
	IsCorrect    bool   `json:"is_correct"`
	ResponseMS   int    `json:"response_ms"`
}

func (h *apiHandler) handleSessionAnswer(w http.ResponseWriter, r *http.Request) {
	if h.store == nil {
		writeError(w, http.StatusServiceUnavailable, "STORE_UNAVAILABLE", "database store is not configured")
		return
	}

	sessionID := strings.TrimSpace(r.PathValue("id"))
	if sessionID == "" {
		writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "missing session id")
		return
	}

	var req answerRequest
	if err := decodeStrictJSON(r.Body, &req); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "invalid JSON request body")
		return
	}
	if req.WordID <= 0 || req.Round < 1 || req.Round > 5 || req.ResponseMS < 0 {
		writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "invalid answer payload values")
		return
	}
	if _, ok := validQuestionTypes[req.QuestionType]; !ok {
		writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "invalid question_type")
		return
	}

	sess, err := h.store.GetSession(r.Context(), sessionID)
	if errors.Is(err, sql.ErrNoRows) {
		writeError(w, http.StatusNotFound, "SESSION_NOT_FOUND", "session not found")
		return
	}
	if err != nil {
		h.logger.Error("get session failed", "session_id", sessionID, "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to load session")
		return
	}
	if sess.Status != db.SessionInProgress {
		writeError(w, http.StatusConflict, "SESSION_ALREADY_COMPLETED", "session is already completed")
		return
	}

	if _, err := h.store.GetWordByID(r.Context(), req.WordID); errors.Is(err, sql.ErrNoRows) {
		writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "unknown word_id")
		return
	} else if err != nil {
		h.logger.Error("lookup word failed", "word_id", req.WordID, "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to verify word")
		return
	}

	if err := h.store.InsertReviewLog(r.Context(), db.ReviewLog{
		SessionID:    sessionID,
		WordID:       req.WordID,
		Round:        req.Round,
		QuestionType: req.QuestionType,
		IsCorrect:    req.IsCorrect,
		ResponseMS:   req.ResponseMS,
	}); err != nil {
		h.logger.Error("insert review log failed", "session_id", sessionID, "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to record answer")
		return
	}

	writeJSON(w, http.StatusOK, map[string]bool{
		"recorded":               true,
		"added_to_mistake_queue": !req.IsCorrect && req.Round <= 4,
	})
}

type completeRequest struct {
	DurationSeconds int `json:"duration_seconds"`
}

func (h *apiHandler) handleSessionComplete(w http.ResponseWriter, r *http.Request) {
	if h.store == nil {
		writeError(w, http.StatusServiceUnavailable, "STORE_UNAVAILABLE", "database store is not configured")
		return
	}

	sessionID := strings.TrimSpace(r.PathValue("id"))
	if sessionID == "" {
		writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "missing session id")
		return
	}

	var req completeRequest
	if err := decodeStrictJSON(r.Body, &req); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "invalid JSON request body")
		return
	}
	if req.DurationSeconds < 0 {
		writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "duration_seconds must be non-negative")
		return
	}

	sess, err := h.store.GetSession(r.Context(), sessionID)
	if errors.Is(err, sql.ErrNoRows) {
		writeError(w, http.StatusNotFound, "SESSION_NOT_FOUND", "session not found")
		return
	}
	if err != nil {
		h.logger.Error("get session for complete failed", "session_id", sessionID, "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to load session")
		return
	}
	if sess.Status != db.SessionInProgress {
		writeError(w, http.StatusConflict, "SESSION_ALREADY_COMPLETED", "session is already completed")
		return
	}

	var payload srs.SessionPayload
	if err := json.Unmarshal([]byte(sess.PayloadJSON), &payload); err != nil {
		h.logger.Error("unmarshal session payload failed", "session_id", sessionID, "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "corrupt session payload")
		return
	}

	allWords, err := h.store.ListAllWordsWithSRS(r.Context())
	if err != nil {
		h.logger.Error("list words for complete failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to load vocabulary words")
		return
	}
	byID := make(map[int64]db.WordWithSRS, len(allWords))
	for _, wItem := range allWords {
		byID[wItem.ID] = wItem
	}
	poolWords := make([]srs.WordItem, 0, len(payload.PoolWordIDs))
	for _, wid := range payload.PoolWordIDs {
		if wItem, ok := byID[wid]; ok {
			poolWords = append(poolWords, toSRSWordItem(wItem))
		}
	}

	logs, err := h.store.ListSessionReviewLogs(r.Context(), sessionID)
	if err != nil {
		h.logger.Error("list review logs failed", "session_id", sessionID, "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to load session answers")
		return
	}
	attemptLogs := make([]srs.AttemptLog, 0, len(logs))
	for _, l := range logs {
		attemptLogs = append(attemptLogs, srs.AttemptLog{
			WordID:    l.WordID,
			Round:     l.Round,
			IsCorrect: l.IsCorrect,
		})
	}

	nowLocal := h.nowLocal()
	user, err := h.settleUserStreakFreezes(r.Context(), nowLocal)
	if err != nil {
		h.logger.Error("settle streak freezes failed", "session_id", sessionID, "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to settle streak freezes")
		return
	}

	priorDates, err := h.store.ListCompletedDates(r.Context())
	if err != nil {
		h.logger.Error("list completed dates failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to load completion history")
		return
	}
	frozenDates, err := h.store.ListFrozenDates(r.Context())
	if err != nil {
		h.logger.Error("list frozen dates failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to load freeze history")
		return
	}

	res := srs.FinalizeSessionWithFreezes(poolWords, attemptLogs, priorDates, frozenDates, req.DurationSeconds, nowLocal)

	srsUpdates := make([]db.SRSState, 0, len(res.WordUpdates))
	for _, u := range res.WordUpdates {
		srsUpdates = append(srsUpdates, db.SRSState{
			WordID:       u.WordID,
			Box:          u.NewBox,
			NextReviewAt: u.NextReviewAt,
			CorrectCount: u.CorrectCount,
			MistakeCount: u.MistakeCount,
		})
	}

	completion := db.SessionCompletion{
		TotalQuestions:  res.TotalQuestions,
		CorrectCount:    res.CorrectCount,
		MistakeCount:    res.MistakeCount,
		Score:           res.Score,
		DurationSeconds: req.DurationSeconds,
	}

	newFreezes, newLastMilestone, freezeEarnedToday := srs.EvaluateFreezeMilestone(
		res.CurrentStreak,
		user.StreakFreezes,
		user.LastFreezeMilestone,
	)
	var freezeUpdate *db.FreezeStateUpdate
	if newFreezes != user.StreakFreezes || newLastMilestone != user.LastFreezeMilestone {
		freezeUpdate = &db.FreezeStateUpdate{
			Freezes:       newFreezes,
			LastMilestone: newLastMilestone,
		}
	}

	err = h.store.CompleteSessionWithFreezeTx(
		r.Context(),
		sessionID,
		completion,
		srsUpdates,
		nowLocal.Format("2006-01-02"),
		freezeUpdate,
	)
	if errors.Is(err, db.ErrSessionAlreadyCompleted) {
		writeError(w, http.StatusConflict, "SESSION_ALREADY_COMPLETED", "session is already completed")
		return
	}
	if errors.Is(err, sql.ErrNoRows) {
		writeError(w, http.StatusNotFound, "SESSION_NOT_FOUND", "session not found")
		return
	}
	if err != nil {
		h.logger.Error("complete session tx failed", "session_id", sessionID, "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to complete session")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"session_id":          sessionID,
		"score":               res.Score,
		"accuracy_percent":    res.AccuracyPercent,
		"correct_count":       res.CorrectCount,
		"mistake_count":       res.MistakeCount,
		"duration_seconds":    req.DurationSeconds,
		"current_streak":      res.CurrentStreak,
		"longest_streak":      res.LongestStreak,
		"streak_freezes":      newFreezes,
		"max_streak_freezes":  srs.MaxStreakFreezes,
		"freeze_earned_today": freezeEarnedToday,
		"word_updates":        res.WordUpdates,
	})
}

type wordListItem struct {
	ID             int64  `json:"id"`
	Term           string `json:"term"`
	Phonetic       string `json:"phonetic"`
	PartOfSpeech   string `json:"part_of_speech"`
	CEFRLevel      string `json:"cefr_level"`
	Category       string `json:"category"`
	MeaningVI      string `json:"meaning_vi"`
	ExampleEN      string `json:"example_en"`
	ExampleVI      string `json:"example_vi"`
	NoteVI         string `json:"note_vi"`
	Box            int    `json:"box"`
	NextReviewAt   string `json:"next_review_at"`
	LastReviewedAt string `json:"last_reviewed_at"`
	CorrectCount   int    `json:"correct_count"`
	MistakeCount   int    `json:"mistake_count"`
}

func (h *apiHandler) handleListWords(w http.ResponseWriter, r *http.Request) {
	if h.store == nil {
		writeError(w, http.StatusServiceUnavailable, "STORE_UNAVAILABLE", "database store is not configured")
		return
	}

	q := r.URL.Query()
	var filter db.WordFilter

	if boxStr := strings.TrimSpace(q.Get("box")); boxStr != "" {
		box, err := strconv.Atoi(boxStr)
		if err != nil || box < 0 || box > 5 {
			writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "box must be an integer between 0 and 5")
			return
		}
		filter.Box = &box
	}

	filter.Category = strings.TrimSpace(q.Get("category"))
	filter.Query = strings.TrimSpace(q.Get("q"))

	limit := defaultWordsLimit
	if limitStr := strings.TrimSpace(q.Get("limit")); limitStr != "" {
		parsed, err := strconv.Atoi(limitStr)
		if err != nil || parsed <= 0 {
			writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "limit must be a positive integer")
			return
		}
		if parsed > maxWordsLimit {
			parsed = maxWordsLimit
		}
		limit = parsed
	}
	filter.Limit = limit

	offset := 0
	if offsetStr := strings.TrimSpace(q.Get("offset")); offsetStr != "" {
		parsed, err := strconv.Atoi(offsetStr)
		if err != nil || parsed < 0 {
			writeError(w, http.StatusBadRequest, "INVALID_REQUEST", "offset must be a non-negative integer")
			return
		}
		offset = parsed
	}
	filter.Offset = offset

	items, total, err := h.store.ListWords(r.Context(), filter)
	if err != nil {
		h.logger.Error("list words failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to list words")
		return
	}

	words := make([]wordListItem, 0, len(items))
	for _, it := range items {
		words = append(words, wordListItem{
			ID:             it.ID,
			Term:           it.Term,
			Phonetic:       it.Phonetic,
			PartOfSpeech:   it.PartOfSpeech,
			CEFRLevel:      it.CEFRLevel,
			Category:       it.Category,
			MeaningVI:      it.MeaningVI,
			ExampleEN:      it.ExampleEN,
			ExampleVI:      it.ExampleVI,
			NoteVI:         it.NoteVI,
			Box:            it.SRS.Box,
			NextReviewAt:   it.SRS.NextReviewAt,
			LastReviewedAt: it.SRS.LastReviewedAt,
			CorrectCount:   it.SRS.CorrectCount,
			MistakeCount:   it.SRS.MistakeCount,
		})
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"words":  words,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	})
}

func (h *apiHandler) handleSyncTrigger(w http.ResponseWriter, r *http.Request) {
	userID := db.UserIDFromContext(r.Context())
	if user, err := h.store.GetUserByID(r.Context(), userID); err == nil && strings.TrimSpace(user.SheetURL) != "" {
		csvURL, normErr := sheetsync.NormalizeSheetURL(user.SheetURL, user.SheetTab)
		if normErr != nil {
			writeError(w, http.StatusBadRequest, "INVALID_SHEET_URL", normErr.Error())
			return
		}
		res, err := h.userWorker.RunOnceWithSource(r.Context(), &sheetsync.CSVSource{URL: csvURL})
		if err != nil {
			writeError(w, http.StatusBadGateway, "SYNC_FAILED", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"status":        res.Status,
			"rows_read":     res.RowsRead,
			"rows_inserted": res.RowsInserted,
			"rows_updated":  res.RowsUpdated,
			"rows_skipped":  res.RowsSkipped,
		})
		return
	}

	if h.syncer == nil {
		writeError(w, http.StatusServiceUnavailable, "SYNC_NOT_CONFIGURED", "Google Sheets sync is not configured. Add your Google Sheet link in Settings.")
		return
	}

	res, err := h.syncer.RunOnce(r.Context())
	if err != nil {
		writeError(w, http.StatusBadGateway, "SYNC_FAILED", err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"status":        res.Status,
		"rows_read":     res.RowsRead,
		"rows_inserted": res.RowsInserted,
		"rows_updated":  res.RowsUpdated,
		"rows_skipped":  res.RowsSkipped,
	})
}

func handleAPINotFound(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusNotFound, "NOT_FOUND", "endpoint not found")
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{
		"error": map[string]string{
			"code":    code,
			"message": message,
		},
	})
}

func decodeStrictJSON(body io.Reader, dst any) error {
	raw, err := io.ReadAll(io.LimitReader(body, maxRequestBodyBytes))
	if err != nil {
		return err
	}
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		return errors.New("empty json body")
	}
	return json.Unmarshal(trimmed, dst)
}

func newSessionID() (string, error) {
	var b [12]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	return "sess_" + hex.EncodeToString(b[:]), nil
}

func toSRSWordItem(w db.WordWithSRS) srs.WordItem {
	return srs.WordItem{
		ID:             w.ID,
		Term:           w.Term,
		Phonetic:       w.Phonetic,
		PartOfSpeech:   w.PartOfSpeech,
		Category:       w.Category,
		MeaningVI:      w.MeaningVI,
		ExampleEN:      w.ExampleEN,
		ExampleVI:      w.ExampleVI,
		ScenarioJSON:   w.ScenarioJSON,
		TilesJSON:      w.TilesJSON,
		NoteVI:         w.NoteVI,
		Box:            w.SRS.Box,
		NextReviewAt:   w.SRS.NextReviewAt,
		LastReviewedAt: w.SRS.LastReviewedAt,
		CorrectCount:   w.SRS.CorrectCount,
		MistakeCount:   w.SRS.MistakeCount,
	}
}

func normalizeSessionPayload(p *srs.SessionPayload) {
	if p.IntroWords == nil {
		p.IntroWords = make([]srs.IntroWord, 0)
	}
	if p.Rounds.Round1MCQ == nil {
		p.Rounds.Round1MCQ = make([]srs.MCQQuestion, 0)
	}
	if p.Rounds.Round2FillBlank == nil {
		p.Rounds.Round2FillBlank = make([]srs.FillBlankQuestion, 0)
	}
	if p.Rounds.Round2PairMatch == nil {
		p.Rounds.Round2PairMatch = make([]srs.PairMatchBoard, 0)
	}
	if p.Rounds.Round3Scenarios == nil {
		p.Rounds.Round3Scenarios = make([]srs.ScenarioQuestion, 0)
	}
	if p.Rounds.Round4WordTiles == nil {
		p.Rounds.Round4WordTiles = make([]srs.WordTilesQuestion, 0)
	}
}

func countPlannedQuestions(r srs.RoundsPayload) int {
	total := len(r.Round1MCQ) + len(r.Round2FillBlank) + len(r.Round3Scenarios) + len(r.Round4WordTiles)
	for _, b := range r.Round2PairMatch {
		total += len(b.Pairs)
	}
	return total
}
