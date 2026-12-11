package db

import (
	"path/filepath"
	"strings"
	"testing"
)

func TestOpen_WALPragmasAndIdempotentMigrations(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "nested", "lexisprint.db")
	store, err := Open(dbPath)
	if err != nil {
		t.Fatalf("Open failed: %v", err)
	}
	defer store.Close()

	// Verify MaxOpenConns(1) is configured
	if got := store.DB().Stats().MaxOpenConnections; got != 1 {
		t.Fatalf("expected MaxOpenConnections=1, got %d", got)
	}

	// Verify WAL mode, foreign_keys=1, busy_timeout=5000, synchronous=NORMAL (1)
	var journalMode string
	if err := store.DB().QueryRow("PRAGMA journal_mode;").Scan(&journalMode); err != nil {
		t.Fatalf("query journal_mode: %v", err)
	}
	if strings.ToLower(journalMode) != "wal" {
		t.Fatalf("expected journal_mode=wal, got %q", journalMode)
	}

	var fk int
	if err := store.DB().QueryRow("PRAGMA foreign_keys;").Scan(&fk); err != nil {
		t.Fatalf("query foreign_keys: %v", err)
	}
	if fk != 1 {
		t.Fatalf("expected foreign_keys=1, got %d", fk)
	}

	var busyTimeout int
	if err := store.DB().QueryRow("PRAGMA busy_timeout;").Scan(&busyTimeout); err != nil {
		t.Fatalf("query busy_timeout: %v", err)
	}
	if busyTimeout != 5000 {
		t.Fatalf("expected busy_timeout=5000, got %d", busyTimeout)
	}

	var syncMode int
	if err := store.DB().QueryRow("PRAGMA synchronous;").Scan(&syncMode); err != nil {
		t.Fatalf("query synchronous: %v", err)
	}
	if syncMode != 1 { // NORMAL = 1
		t.Fatalf("expected synchronous=1 (NORMAL), got %d", syncMode)
	}

	// Verify all 6 tables + schema_migrations exist
	expectedTables := []string{
		"schema_migrations",
		"words",
		"srs_state",
		"sessions",
		"review_logs",
		"daily_stats",
		"sync_runs",
	}
	for _, tbl := range expectedTables {
		var name string
		err := store.DB().QueryRow("SELECT name FROM sqlite_master WHERE type='table' AND name=?", tbl).Scan(&name)
		if err != nil {
			t.Fatalf("expected table %s to exist: %v", tbl, err)
		}
	}

	// Verify migration was recorded in schema_migrations
	var count int
	if err := store.DB().QueryRow("SELECT COUNT(*) FROM schema_migrations WHERE filename = ?", "001_initial.sql").Scan(&count); err != nil {
		t.Fatalf("query schema_migrations: %v", err)
	}
	if count != 1 {
		t.Fatalf("expected 1 row in schema_migrations for 001_initial.sql, got %d", count)
	}

	// Re-opening must run migrations idempotently
	if err := store.Close(); err != nil {
		t.Fatalf("Close failed: %v", err)
	}
	store2, err := Open(dbPath)
	if err != nil {
		t.Fatalf("second Open failed: %v", err)
	}
	defer store2.Close()

	if err := store2.DB().QueryRow("SELECT COUNT(*) FROM schema_migrations WHERE filename = ?", "001_initial.sql").Scan(&count); err != nil {
		t.Fatalf("query schema_migrations after reopen: %v", err)
	}
	if count != 1 {
		t.Fatalf("expected 1 row in schema_migrations after reopen, got %d", count)
	}
}

func TestOpen_EmptyPath(t *testing.T) {
	if _, err := Open("   "); err == nil {
		t.Fatal("expected error for empty dbPath, got nil")
	}
}

func TestStore_NilClose(t *testing.T) {
	var s *Store
	if err := s.Close(); err != nil {
		t.Fatalf("expected nil error on nil Store.Close(), got %v", err)
	}
}
