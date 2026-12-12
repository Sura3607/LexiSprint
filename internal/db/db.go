// Package db manages the SQLite (WAL) connection, embedded SQL migrations,
// and repository queries.
//
// See specs/02-data-model.md before implementing repository methods.
package db

import (
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"

	_ "modernc.org/sqlite"
)

// Migrations embeds SQL migration files in execution order.
//
//go:embed migrations/*.sql
var Migrations embed.FS

// Store wraps the application's SQLite database connection.
type Store struct {
	db *sql.DB
}

// DB returns the underlying *sql.DB handle.
func (s *Store) DB() *sql.DB {
	return s.db
}

// Close closes the underlying database connection.
func (s *Store) Close() error {
	if s == nil || s.db == nil {
		return nil
	}
	return s.db.Close()
}

// Open creates parent directories if needed, opens the SQLite database at dbPath
// with WAL mode and safety pragmas, and runs embedded migrations idempotently.
func Open(dbPath string) (*Store, error) {
	if strings.TrimSpace(dbPath) == "" {
		return nil, errors.New("db: empty database path")
	}

	if dbPath != ":memory:" && !strings.HasPrefix(dbPath, "file:") {
		if err := os.MkdirAll(filepath.Dir(dbPath), 0o755); err != nil {
			return nil, fmt.Errorf("db: create directory: %w", err)
		}
	}

	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("db: open sqlite: %w", err)
	}
	db.SetMaxOpenConns(1)

	if err := applyPragmas(db); err != nil {
		_ = db.Close()
		return nil, err
	}

	if err := runMigrations(db); err != nil {
		_ = db.Close()
		return nil, err
	}

	return &Store{db: db}, nil
}

func applyPragmas(db *sql.DB) error {
	pragmas := []string{
		"PRAGMA journal_mode=WAL;",
		"PRAGMA foreign_keys=ON;",
		"PRAGMA busy_timeout=5000;",
		"PRAGMA synchronous=NORMAL;",
	}
	for _, p := range pragmas {
		if _, err := db.Exec(p); err != nil {
			return fmt.Errorf("db: apply %q: %w", p, err)
		}
	}
	return nil
}

func runMigrations(db *sql.DB) error {
	const createMigrationsTable = `
CREATE TABLE IF NOT EXISTS schema_migrations (
	filename   TEXT PRIMARY KEY,
	applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);`
	if _, err := db.Exec(createMigrationsTable); err != nil {
		return fmt.Errorf("db: create schema_migrations: %w", err)
	}

	entries, err := fs.ReadDir(Migrations, "migrations")
	if err != nil {
		return fmt.Errorf("db: read migrations dir: %w", err)
	}

	var filenames []string
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".sql") {
			continue
		}
		filenames = append(filenames, entry.Name())
	}
	sort.Strings(filenames)

	for _, name := range filenames {
		var existing string
		err := db.QueryRow("SELECT filename FROM schema_migrations WHERE filename = ?", name).Scan(&existing)
		if err == nil {
			continue
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return fmt.Errorf("db: check migration %s: %w", name, err)
		}

		content, err := Migrations.ReadFile("migrations/" + name)
		if err != nil {
			return fmt.Errorf("db: read migration %s: %w", name, err)
		}

		if _, err := db.Exec("PRAGMA foreign_keys=OFF;"); err != nil {
			return fmt.Errorf("db: disable foreign keys for migration %s: %w", name, err)
		}

		tx, err := db.Begin()
		if err != nil {
			_, _ = db.Exec("PRAGMA foreign_keys=ON;")
			return fmt.Errorf("db: begin migration %s: %w", name, err)
		}
		if _, err := tx.Exec(string(content)); err != nil {
			_ = tx.Rollback()
			_, _ = db.Exec("PRAGMA foreign_keys=ON;")
			return fmt.Errorf("db: exec migration %s: %w", name, err)
		}
		if _, err := tx.Exec("INSERT INTO schema_migrations (filename) VALUES (?)", name); err != nil {
			_ = tx.Rollback()
			_, _ = db.Exec("PRAGMA foreign_keys=ON;")
			return fmt.Errorf("db: record migration %s: %w", name, err)
		}
		if err := tx.Commit(); err != nil {
			_, _ = db.Exec("PRAGMA foreign_keys=ON;")
			return fmt.Errorf("db: commit migration %s: %w", name, err)
		}
		if _, err := db.Exec("PRAGMA foreign_keys=ON;"); err != nil {
			return fmt.Errorf("db: re-enable foreign keys after migration %s: %w", name, err)
		}
	}

	return nil
}
