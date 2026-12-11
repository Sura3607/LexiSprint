// Package db manages the SQLite (WAL) connection, embedded SQL migrations,
// and repository queries.
//
// See specs/02-data-model.md before implementing repository methods.
package db

import "embed"

// Migrations embeds SQL migration files in execution order.
//
//go:embed migrations/*.sql
var Migrations embed.FS
