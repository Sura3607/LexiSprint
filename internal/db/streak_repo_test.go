package db_test

import (
	"context"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/lexisprint/lexisprint/internal/db"
)

func TestStreakFreezeMigrationAndRepoRoundTrips(t *testing.T) {
	store, err := db.Open(filepath.Join(t.TempDir(), "streak.db"))
	if err != nil {
		t.Fatalf("db.Open: %v", err)
	}
	defer func() { _ = store.Close() }()

	ctx := context.Background()

	// Verify 005_streak_freeze.sql was recorded and streak_freeze_days table exists.
	var migCount int
	if err := store.DB().QueryRow(`SELECT COUNT(*) FROM schema_migrations WHERE filename = ?`, "005_streak_freeze.sql").Scan(&migCount); err != nil {
		t.Fatalf("query schema_migrations: %v", err)
	}
	if migCount != 1 {
		t.Fatalf("expected 005_streak_freeze.sql applied once, got %d", migCount)
	}

	var tblName string
	if err := store.DB().QueryRow(`SELECT name FROM sqlite_master WHERE type='table' AND name='streak_freeze_days'`).Scan(&tblName); err != nil {
		t.Fatalf("expected streak_freeze_days table: %v", err)
	}

	// Default local user has zeroed freeze state.
	localUser, err := store.GetUserByID(ctx, db.DefaultLocalUserID)
	if err != nil {
		t.Fatalf("GetUserByID(local): %v", err)
	}
	if localUser.StreakFreezes != 0 || localUser.LastFreezeMilestone != 0 || localUser.LastStreakSettledDate != "" {
		t.Fatalf("unexpected initial user freeze state: %+v", localUser)
	}

	// Empty ListFrozenDates returns non-nil empty slice.
	frozen, err := store.ListFrozenDates(ctx)
	if err != nil {
		t.Fatalf("ListFrozenDates(empty): %v", err)
	}
	if frozen == nil || len(frozen) != 0 {
		t.Fatalf("expected non-nil empty slice, got %#v", frozen)
	}

	// Add a second user and verify ListAllUserIDs + isolation.
	userB, err := store.UpsertGoogleUser(ctx, "sub-freeze-b", "b@example.com", "B", "")
	if err != nil {
		t.Fatalf("UpsertGoogleUser: %v", err)
	}
	if _, err := store.UpdateUserSheetSettings(ctx, userB.ID, "https://docs.google.com/spreadsheets/d/xyz/edit", "Inbox"); err != nil {
		t.Fatalf("UpdateUserSheetSettings: %v", err)
	}

	ids, err := store.ListAllUserIDs(ctx)
	if err != nil {
		t.Fatalf("ListAllUserIDs: %v", err)
	}
	if !reflect.DeepEqual(ids, []int64{db.DefaultLocalUserID, userB.ID}) {
		t.Fatalf("ListAllUserIDs = %v, want [%d %d]", ids, db.DefaultLocalUserID, userB.ID)
	}

	// Apply settlement tx for userB with duplicate dates to verify OR IGNORE + ordering.
	if err := store.ApplyStreakFreezeSettlementTx(ctx, userB.ID, "2026-12-12", 1, 7, []string{"2026-12-11", "2026-12-10"}); err != nil {
		t.Fatalf("ApplyStreakFreezeSettlementTx first: %v", err)
	}
	// Re-applying with overlapping frozen date must be idempotent (OR IGNORE).
	if err := store.ApplyStreakFreezeSettlementTx(ctx, userB.ID, "2026-12-12", 1, 7, []string{"2026-12-11"}); err != nil {
		t.Fatalf("ApplyStreakFreezeSettlementTx repeat: %v", err)
	}

	gotBByID, err := store.GetUserByID(ctx, userB.ID)
	if err != nil {
		t.Fatalf("GetUserByID(userB): %v", err)
	}
	if gotBByID.StreakFreezes != 1 || gotBByID.LastFreezeMilestone != 7 || gotBByID.LastStreakSettledDate != "2026-12-12" {
		t.Fatalf("unexpected userB freeze fields from GetUserByID: %+v", gotBByID)
	}

	gotBBySub, err := store.GetUserByGoogleSub(ctx, "sub-freeze-b")
	if err != nil {
		t.Fatalf("GetUserByGoogleSub(userB): %v", err)
	}
	if gotBBySub.StreakFreezes != 1 || gotBBySub.LastFreezeMilestone != 7 || gotBBySub.LastStreakSettledDate != "2026-12-12" {
		t.Fatalf("unexpected userB freeze fields from GetUserByGoogleSub: %+v", gotBBySub)
	}

	sheetUsers, err := store.ListUsersWithSheetURL(ctx)
	if err != nil || len(sheetUsers) != 1 {
		t.Fatalf("ListUsersWithSheetURL = (%+v, %v), want 1 user", sheetUsers, err)
	}
	if sheetUsers[0].StreakFreezes != 1 || sheetUsers[0].LastFreezeMilestone != 7 || sheetUsers[0].LastStreakSettledDate != "2026-12-12" {
		t.Fatalf("unexpected userB freeze fields from ListUsersWithSheetURL: %+v", sheetUsers[0])
	}

	ctxB := db.WithUserID(ctx, userB.ID)
	frozenB, err := store.ListFrozenDates(ctxB)
	if err != nil {
		t.Fatalf("ListFrozenDates(userB): %v", err)
	}
	if !reflect.DeepEqual(frozenB, []string{"2026-12-10", "2026-12-11"}) {
		t.Fatalf("ListFrozenDates(userB) = %v, want [2026-12-10 2026-12-11]", frozenB)
	}

	// Local user's frozen dates remain isolated/empty.
	frozenLocal, err := store.ListFrozenDates(ctx)
	if err != nil || len(frozenLocal) != 0 {
		t.Fatalf("expected local user frozen dates empty, got %v err=%v", frozenLocal, err)
	}

	// GetStatsSummary includes FrozenDates for the active user.
	sumB, err := store.GetStatsSummary(ctxB, "2026-12-13")
	if err != nil {
		t.Fatalf("GetStatsSummary(userB): %v", err)
	}
	if !reflect.DeepEqual(sumB.FrozenDates, []string{"2026-12-10", "2026-12-11"}) {
		t.Fatalf("GetStatsSummary(userB).FrozenDates = %v, want [2026-12-10 2026-12-11]", sumB.FrozenDates)
	}

	// UpdateUserFreezeState updates balance and milestone without altering settled date.
	if err := store.UpdateUserFreezeState(ctx, userB.ID, 2, 14); err != nil {
		t.Fatalf("UpdateUserFreezeState: %v", err)
	}
	gotBUpdated, err := store.GetUserByID(ctx, userB.ID)
	if err != nil {
		t.Fatalf("GetUserByID after UpdateUserFreezeState: %v", err)
	}
	if gotBUpdated.StreakFreezes != 2 || gotBUpdated.LastFreezeMilestone != 14 || gotBUpdated.LastStreakSettledDate != "2026-12-12" {
		t.Fatalf("unexpected userB after UpdateUserFreezeState: %+v", gotBUpdated)
	}
}
