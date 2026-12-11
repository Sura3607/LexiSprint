// Package sync implements the 1-way Google Sheets -> SQLite ingestion worker.
//
// See specs/02-data-model.md and docs/google-sheets-setup.md for the sheet
// column contract and idempotency rules.
package sync

import (
	"context"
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
	defaultCSVTimeout = 30 * time.Second
	defaultTimezone   = "Asia/Ho_Chi_Minh"
)

// RowSource fetches raw CSV vocabulary data from an external source.
type RowSource interface {
	FetchCSV(ctx context.Context) (io.ReadCloser, error)
}

// CSVSource fetches vocabulary CSV data over HTTP(S).
type CSVSource struct {
	URL    string
	Client *http.Client
}

// FetchCSV downloads the CSV stream from s.URL, checking for a 2xx HTTP status.
// Any URL query parameters or userinfo are stripped from error messages so tokens are never logged.
func (s *CSVSource) FetchCSV(ctx context.Context) (io.ReadCloser, error) {
	if s == nil || strings.TrimSpace(s.URL) == "" {
		return nil, errors.New("fetch csv: empty URL")
	}

	client := s.Client
	if client == nil {
		client = &http.Client{Timeout: defaultCSVTimeout}
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.URL, nil)
	if err != nil {
		return nil, fmt.Errorf("fetch csv: invalid request URL %s", sanitizeURL(s.URL))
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
	RowsRead     int    `json:"rows_read"`
	RowsInserted int    `json:"rows_inserted"`
	RowsUpdated  int    `json:"rows_updated"`
	RowsSkipped  int    `json:"rows_skipped"`
	ErrorMessage string `json:"error_message,omitempty"`
}

// Worker coordinates 1-way Google Sheets CSV ingestion and periodic scheduling.
type Worker struct {
	store  *db.Store
	source RowSource
	loc    *time.Location
	now    func() time.Time
	logger *slog.Logger
	mu     sync.Mutex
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
		store:  store,
		source: source,
		loc:    loadLocation(tz, logger),
		now:    now,
		logger: logger,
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

// RunOnce executes a single serialized 1-way sync pass and records an audit entry in sync_runs.
func (w *Worker) RunOnce(ctx context.Context) (SyncResult, error) {
	w.mu.Lock()
	defer w.mu.Unlock()

	startedAt := w.now().UTC().Format(time.RFC3339)
	todayLocal := w.now().In(w.loc).Format("2006-01-02")

	var res SyncResult
	if w.store == nil {
		return w.finalizeRun(ctx, res, startedAt, errors.New("sync worker: nil store"))
	}
	if w.source == nil {
		return w.finalizeRun(ctx, res, startedAt, errors.New("sync worker: nil row source"))
	}

	rc, err := w.source.FetchCSV(ctx)
	if err != nil {
		return w.finalizeRun(ctx, res, startedAt, err)
	}
	words, skipped, parseErr := ParseCSV(rc)
	_ = rc.Close()
	if parseErr != nil {
		res.RowsSkipped = skipped
		return w.finalizeRun(ctx, res, startedAt, parseErr)
	}

	res.RowsRead = len(words) + skipped
	res.RowsSkipped = skipped

	for _, word := range words {
		_, outcome, err := w.store.UpsertWord(ctx, word, todayLocal)
		if err != nil {
			return w.finalizeRun(ctx, res, startedAt, err)
		}
		switch outcome {
		case db.UpsertInserted:
			res.RowsInserted++
		case db.UpsertUpdated:
			res.RowsUpdated++
		case db.UpsertUnchanged:
		}
	}

	return w.finalizeRun(ctx, res, startedAt, nil)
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
