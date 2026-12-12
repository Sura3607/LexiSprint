// Package sync implements the 1-way Google Sheets -> SQLite ingestion worker.
//
// See specs/02-data-model.md and docs/google-sheets-setup.md for the sheet
// column contract and idempotency rules.
package sync

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
	_ "time/tzdata"

	"github.com/lexisprint/lexisprint/internal/db"
)

const (
	defaultCSVTimeout       = 30 * time.Second
	defaultTimezone         = "Asia/Ho_Chi_Minh"
	defaultFullSyncInterval = 7 * 24 * time.Hour
)

// RowSource fetches raw CSV vocabulary data from an external source.
type RowSource interface {
	FetchCSV(ctx context.Context) (io.ReadCloser, error)
}

// QueryRowSource is an optional extension of RowSource for sources (such as
// Google Visualization /gviz/tq endpoints) that support server-side `tq` filtering.
type QueryRowSource interface {
	RowSource
	SupportsQuery() bool
	FetchCSVWithQuery(ctx context.Context, tq string) (io.ReadCloser, error)
}

// CSVSource fetches vocabulary CSV data over HTTP(S).
type CSVSource struct {
	URL    string
	Client *http.Client
}

// SupportsQuery reports whether s.URL is a Google Visualization /gviz/tq endpoint
// without an explicit caller-provided `tq` query parameter.
func (s *CSVSource) SupportsQuery() bool {
	if s == nil || strings.TrimSpace(s.URL) == "" {
		return false
	}
	u, err := url.Parse(s.URL)
	if err != nil {
		return false
	}
	return strings.Contains(u.Path, "/gviz/tq") && u.Query().Get("tq") == ""
}

// FetchCSV downloads the CSV stream from s.URL, checking for a 2xx HTTP status.
// Any URL query parameters or userinfo are stripped from error messages so tokens are never logged.
func (s *CSVSource) FetchCSV(ctx context.Context) (io.ReadCloser, error) {
	return s.fetchURL(ctx, s.URL)
}

// FetchCSVWithQuery downloads the CSV stream from s.URL with an optional `tq`
// query parameter appended when s.SupportsQuery() is true.
func (s *CSVSource) FetchCSVWithQuery(ctx context.Context, tq string) (io.ReadCloser, error) {
	if strings.TrimSpace(tq) == "" || !s.SupportsQuery() {
		return s.FetchCSV(ctx)
	}
	u, err := url.Parse(s.URL)
	if err != nil {
		return nil, fmt.Errorf("fetch csv: invalid request URL %s", sanitizeURL(s.URL))
	}
	q := u.Query()
	q.Set("tq", tq)
	u.RawQuery = q.Encode()
	return s.fetchURL(ctx, u.String())
}

func (s *CSVSource) fetchURL(ctx context.Context, targetURL string) (io.ReadCloser, error) {
	if s == nil || strings.TrimSpace(targetURL) == "" {
		return nil, errors.New("fetch csv: empty URL")
	}

	client := s.Client
	if client == nil {
		client = &http.Client{Timeout: defaultCSVTimeout}
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, fmt.Errorf("fetch csv: invalid request URL %s", sanitizeURL(targetURL))
	}

	resp, err := client.Do(req)
	if err != nil {
		var uErr *url.Error
		if errors.As(err, &uErr) {
			return nil, fmt.Errorf("fetch csv %s %s: %w", uErr.Op, sanitizeURL(uErr.URL), uErr.Err)
		}
		return nil, fmt.Errorf("fetch csv: %w", err)
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		_ = resp.Body.Close()
		return nil, fmt.Errorf("fetch csv: unexpected HTTP status %d", resp.StatusCode)
	}

	return resp.Body, nil
}

func sanitizeURL(raw string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return "<invalid-url>"
	}
	u.User = nil
	u.RawQuery = ""
	u.ForceQuery = false
	u.Fragment = ""
	u.RawFragment = ""
	return u.String()
}

// SyncResult summarizes the outcome of a single 1-way sync execution.
type SyncResult struct {
	Status       string `json:"status"`
	Mode         string `json:"mode,omitempty"`
	Unchanged    bool   `json:"unchanged,omitempty"`
	RowsRead     int    `json:"rows_read"`
	RowsInserted int    `json:"rows_inserted"`
	RowsUpdated  int    `json:"rows_updated"`
	RowsSkipped  int    `json:"rows_skipped"`
	ErrorMessage string `json:"error_message,omitempty"`
}

// Worker coordinates 1-way Google Sheets CSV ingestion and periodic scheduling.
type Worker struct {
	store            *db.Store
	source           RowSource
	loc              *time.Location
	now              func() time.Time
	logger           *slog.Logger
	fullSyncInterval time.Duration
	mu               sync.Mutex
}

// NewWorker constructs a sync Worker using tz for local date calculations.
func NewWorker(store *db.Store, source RowSource, tz string, now func() time.Time, logger *slog.Logger) *Worker {
	if now == nil {
		now = time.Now
	}
	if logger == nil {
		logger = slog.Default()
	}
	return &Worker{
		store:            store,
		source:           source,
		loc:              loadLocation(tz, logger),
		now:              now,
		logger:           logger,
		fullSyncInterval: defaultFullSyncInterval,
	}
}

func loadLocation(tz string, logger *slog.Logger) *time.Location {
	tz = strings.TrimSpace(tz)
	if tz == "" {
		tz = defaultTimezone
	}
	loc, err := time.LoadLocation(tz)
	if err == nil {
		return loc
	}
	if logger != nil {
		logger.Warn("invalid timezone; falling back to default", "timezone", tz, "fallback", defaultTimezone, "error", err)
	}
	if fb, fbErr := time.LoadLocation(defaultTimezone); fbErr == nil {
		return fb
	}
	return time.UTC
}

// RunOnce executes a single serialized 1-way sync pass using w.source and records an audit entry in sync_runs.
func (w *Worker) RunOnce(ctx context.Context) (SyncResult, error) {
	return w.RunOnceWithSource(ctx, w.source)
}

// RunOnceWithSource executes a single serialized 1-way sync pass against the provided RowSource
// scoped to the user in ctx (db.UserIDFromContext(ctx)).
func (w *Worker) RunOnceWithSource(ctx context.Context, source RowSource) (SyncResult, error) {
	w.mu.Lock()
	defer w.mu.Unlock()

	nowTime := w.now()
	startedAt := nowTime.UTC().Format(time.RFC3339)
	todayLocal := nowTime.In(w.loc).Format("2006-01-02")

	var res SyncResult
	if w.store == nil {
		return w.finalizeRun(ctx, res, startedAt, errors.New("sync worker: nil store"))
	}
	if source == nil {
		return w.finalizeRun(ctx, res, startedAt, errors.New("sync worker: nil row source"))
	}

	state, err := w.store.GetSyncState(ctx)
	if err != nil {
		return w.finalizeRun(ctx, res, startedAt, err)
	}

	tq, queryKey, mode := w.planQueryForSource(source, state, nowTime.UTC())
	res.Mode = mode

	var rc io.ReadCloser
	if qs, ok := source.(QueryRowSource); ok && tq != "" {
		rc, err = qs.FetchCSVWithQuery(ctx, tq)
	} else {
		rc, err = source.FetchCSV(ctx)
	}
	if err != nil {
		return w.finalizeRun(ctx, res, startedAt, err)
	}
	rawCSV, readErr := io.ReadAll(rc)
	_ = rc.Close()
	if readErr != nil {
		return w.finalizeRun(ctx, res, startedAt, fmt.Errorf("read csv body: %w", readErr))
	}

	hashSum := sha256.Sum256(rawCSV)
	csvHash := hex.EncodeToString(hashSum[:])
	if csvHash == state.LastCSVHash && queryKey == state.LastQueryKey {
		res.Unchanged = true
		if mode == "full" {
			state.LastFullSyncAt = nowTime.UTC().Format(time.RFC3339)
			_ = w.store.SaveSyncState(ctx, state)
		}
		return w.finalizeRun(ctx, res, startedAt, nil)
	}

	words, skipped, parseErr := ParseCSV(bytes.NewReader(rawCSV))
	if parseErr != nil {
		res.RowsSkipped = skipped
		return w.finalizeRun(ctx, res, startedAt, parseErr)
	}

	if mode != "full" {
		for i := range words {
			words[i].SheetRowNum = 0
		}
	}

	res.RowsRead = len(words) + skipped
	res.RowsSkipped = skipped

	inserted, updated, _, err := w.store.UpsertWordsBatch(ctx, words, todayLocal)
	if err != nil {
		return w.finalizeRun(ctx, res, startedAt, err)
	}
	res.RowsInserted = inserted
	res.RowsUpdated = updated

	nextState := state
	nextState.LastCSVHash = csvHash
	nextState.LastQueryKey = queryKey
	for _, word := range words {
		if word.SheetUpdatedAt != "" && word.SheetUpdatedAt > nextState.LastSheetUpdatedAt {
			nextState.LastSheetUpdatedAt = word.SheetUpdatedAt
		}
	}
	switch mode {
	case "full":
		nextState.LastFullSyncAt = nowTime.UTC().Format(time.RFC3339)
		nextState.LastSyncedRowCount = res.RowsRead
	case "incremental_offset":
		nextState.LastSyncedRowCount += res.RowsRead
	}
	if err := w.store.SaveSyncState(ctx, nextState); err != nil {
		return w.finalizeRun(ctx, res, startedAt, err)
	}

	return w.finalizeRun(ctx, res, startedAt, nil)
}

func (w *Worker) planQueryForSource(source RowSource, state db.SyncState, nowUTC time.Time) (tq, queryKey, mode string) {
	qs, ok := source.(QueryRowSource)
	if !ok || !qs.SupportsQuery() {
		return "", "full", "full"
	}

	interval := w.fullSyncInterval
	if interval <= 0 {
		interval = defaultFullSyncInterval
	}
	if state.LastFullSyncAt == "" {
		return "", "full", "full"
	}
	lastFull, err := time.Parse(time.RFC3339, state.LastFullSyncAt)
	if err != nil || nowUTC.Sub(lastFull) >= interval {
		return "", "full", "full"
	}

	if state.LastSheetUpdatedAt != "" {
		escaped := strings.ReplaceAll(state.LastSheetUpdatedAt, "'", "\\'")
		tq = fmt.Sprintf("select * where N >= '%s'", escaped)
		return tq, "tq:" + tq, "incremental_updated_at"
	}
	if state.LastSyncedRowCount > 0 {
		tq = fmt.Sprintf("select * offset %d", state.LastSyncedRowCount)
		return tq, "tq:" + tq, "incremental_offset"
	}
	return "", "full", "full"
}

func (w *Worker) finalizeRun(ctx context.Context, res SyncResult, startedAt string, runErr error) (SyncResult, error) {
	finishedAt := w.now().UTC().Format(time.RFC3339)
	if runErr != nil {
		res.Status = "failed"
		res.ErrorMessage = runErr.Error()
		w.logger.Error("vocabulary sync failed", "error", runErr)
	} else {
		res.Status = "success"
		w.logger.Info(
			"vocabulary sync completed",
			"rows_read", res.RowsRead,
			"rows_inserted", res.RowsInserted,
			"rows_updated", res.RowsUpdated,
			"rows_skipped", res.RowsSkipped,
		)
	}

	if w.store != nil {
		recCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()

		err := w.store.RecordSyncRun(recCtx, db.SyncRun{
			Status:       res.Status,
			RowsRead:     res.RowsRead,
			RowsInserted: res.RowsInserted,
			RowsUpdated:  res.RowsUpdated,
			RowsSkipped:  res.RowsSkipped,
			ErrorMessage: res.ErrorMessage,
			StartedAt:    startedAt,
			FinishedAt:   finishedAt,
		})
		if err != nil {
			w.logger.Error("record sync run failed", "error", err)
			if runErr == nil {
				return res, err
			}
		}
	}

	return res, runErr
}

// Start runs an optional startup sync and then polls on interval until ctx is cancelled.
func (w *Worker) Start(ctx context.Context, interval time.Duration, syncOnStartup bool) {
	if ctx.Err() != nil {
		return
	}
	if syncOnStartup {
		_, _ = w.RunOnce(ctx)
	}
	if interval <= 0 {
		return
	}

	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			_, _ = w.RunOnce(ctx)
		}
	}
}
