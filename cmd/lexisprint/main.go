package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/lexisprint/lexisprint/internal/auth"
	"github.com/lexisprint/lexisprint/internal/config"
	"github.com/lexisprint/lexisprint/internal/db"
	"github.com/lexisprint/lexisprint/internal/httpapi"
	sheetsync "github.com/lexisprint/lexisprint/internal/sync"
	"github.com/lexisprint/lexisprint/web"
)

func main() {
	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))

	if err := run(logger); err != nil {
		logger.Error("lexisprint exited with error", "err", err)
		os.Exit(1)
	}
}

func run(logger *slog.Logger) error {
	cfg := config.Load()

	store, err := db.Open(cfg.SQLitePath)
	if err != nil {
		return fmt.Errorf("open sqlite database %q: %w", cfg.SQLitePath, err)
	}
	defer func() {
		if err := store.Close(); err != nil {
			logger.Error("failed to close sqlite database", "err", err)
		}
	}()

	distFS, err := web.DistFS()
	if err != nil {
		return fmt.Errorf("load embedded web assets: %w", err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var syncer httpapi.SyncTrigger
	var wg sync.WaitGroup
	interval := time.Duration(cfg.SyncIntervalMinutes) * time.Minute
	if strings.TrimSpace(cfg.GoogleSheetsCSVURL) != "" {
		source := &sheetsync.CSVSource{URL: cfg.GoogleSheetsCSVURL}
		worker := sheetsync.NewWorker(store, source, cfg.Timezone, nil, logger)
		syncer = worker

		wg.Add(1)
		go func() {
			defer wg.Done()
			worker.Start(ctx, interval, cfg.SyncOnStartup)
		}()
	}

	// Periodic background sync for users who configured personal Google Sheet links in Settings.
	if interval > 0 {
		userWorker := sheetsync.NewWorker(store, nil, cfg.Timezone, nil, logger)
		wg.Add(1)
		go func() {
			defer wg.Done()
			runUserSheetsSyncLoop(ctx, store, userWorker, interval, logger)
		}()
	}

	// Periodic background streak freeze settlement across all users.
	wg.Add(1)
	go func() {
		defer wg.Done()
		runStreakFreezeLoop(ctx, store, cfg.Timezone, 30*time.Minute, logger)
	}()

	googleOAuth := auth.NewGoogleOAuth(
		cfg.GoogleOAuthClientID,
		cfg.GoogleOAuthClientSecret,
		cfg.PublicURL,
		cfg.AllowedEmails,
	)
	sessionMgr := auth.NewSessionManager(cfg.SessionSecret, nil)

	router := httpapi.NewRouter(httpapi.Dependencies{
		Logger:         logger,
		Timezone:       cfg.Timezone,
		StaticFS:       distFS,
		Store:          store,
		Syncer:         syncer,
		AuthToken:      cfg.AuthToken,
		GoogleOAuth:    googleOAuth,
		SessionManager: sessionMgr,
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
	}

	serveErrCh := make(chan error, 1)
	go func() {
		logger.Info(
			"starting lexisprint server",
			"addr", srv.Addr,
			"env", cfg.Env,
			"tz", cfg.Timezone,
			"google_auth_enabled", googleOAuth.Enabled(),
			"token_auth_enabled", cfg.AuthToken != "",
			"sync_enabled", syncer != nil,
		)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			serveErrCh <- err
		}
	}()

	var runErr error
	select {
	case err := <-serveErrCh:
		runErr = fmt.Errorf("http server listen: %w", err)
		stop()
	case <-ctx.Done():
		logger.Info("shutting down server")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdownCtx); err != nil {
			logger.Error("graceful shutdown failed", "err", err)
		}
	}

	wg.Wait()
	return runErr
}

func runUserSheetsSyncLoop(ctx context.Context, store *db.Store, worker *sheetsync.Worker, interval time.Duration, logger *slog.Logger) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			users, err := store.ListUsersWithSheetURL(ctx)
			if err != nil {
				logger.Error("list users for scheduled sync failed", "err", err)
				continue
			}
			for _, u := range users {
				csvURL, err := sheetsync.NormalizeSheetURL(u.SheetURL, u.SheetTab)
				if err != nil || csvURL == "" {
					continue
				}
				userCtx := db.WithUserID(ctx, u.ID)
				_, _ = worker.RunOnceWithSource(userCtx, &sheetsync.CSVSource{URL: csvURL})
			}
		}
	}
}

func runStreakFreezeLoop(ctx context.Context, store *db.Store, timezone string, interval time.Duration, logger *slog.Logger) {
	if err := httpapi.SettleAllUsersStreakFreezes(ctx, store, timezone, time.Now(), logger); err != nil && ctx.Err() == nil {
		logger.Error("initial streak freeze settlement failed", "err", err)
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := httpapi.SettleAllUsersStreakFreezes(ctx, store, timezone, time.Now(), logger); err != nil && ctx.Err() == nil {
				logger.Error("scheduled streak freeze settlement failed", "err", err)
			}
		}
	}
}
