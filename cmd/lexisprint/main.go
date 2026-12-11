package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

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

	cfg := config.Load()

	store, err := db.Open(cfg.SQLitePath)
	if err != nil {
		logger.Error("failed to open sqlite database", "path", cfg.SQLitePath, "err", err)
		os.Exit(1)
	}
	defer func() {
		if err := store.Close(); err != nil {
			logger.Error("failed to close sqlite database", "err", err)
		}
	}()

	distFS, err := web.DistFS()
	if err != nil {
		logger.Error("failed to load embedded web assets", "err", err)
		os.Exit(1)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var syncer httpapi.SyncTrigger
	var wg sync.WaitGroup
	if strings.TrimSpace(cfg.GoogleSheetsCSVURL) != "" {
		source := &sheetsync.CSVSource{URL: cfg.GoogleSheetsCSVURL}
		worker := sheetsync.NewWorker(store, source, cfg.Timezone, nil, logger)
		syncer = worker

		interval := time.Duration(cfg.SyncIntervalMinutes) * time.Minute
		wg.Add(1)
		go func() {
			defer wg.Done()
			worker.Start(ctx, interval, cfg.SyncOnStartup)
		}()
	}

	router := httpapi.NewRouter(httpapi.Dependencies{
		Logger:    logger,
		Timezone:  cfg.Timezone,
		StaticFS:  distFS,
		Store:     store,
		Syncer:    syncer,
		AuthToken: cfg.AuthToken,
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		logger.Info(
			"starting lexisprint server",
			"addr", srv.Addr,
			"env", cfg.Env,
			"tz", cfg.Timezone,
			"auth_enabled", cfg.AuthToken != "",
			"sync_enabled", syncer != nil,
		)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("server error", "err", err)
			stop()
		}
	}()

	<-ctx.Done()
	logger.Info("shutting down server")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("graceful shutdown failed", "err", err)
	}
	wg.Wait()
}
