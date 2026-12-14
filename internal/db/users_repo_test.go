package db_test

import (
	"context"
	"path/filepath"
	"testing"

	"github.com/lexisprint/lexisprint/internal/db"
)

func TestMultiUserIsolationAndSheetSettings(t *testing.T) {
	store, err := db.Open(filepath.Join(t.TempDir(), "multiuser.db"))
	if err != nil {
		t.Fatalf("db.Open: %v", err)
	}
	defer func() { _ = store.Close() }()

	ctx := context.Background()

	userA, err := store.UpsertGoogleUser(ctx, "sub-a", "alice@example.com", "Alice", "https://example.com/a.png")
	if err != nil {
		t.Fatalf("UpsertGoogleUser A: %v", err)
	}
	userB, err := store.UpsertGoogleUser(ctx, "sub-b", "bob@example.com", "Bob", "https://example.com/b.png")
	if err != nil {
		t.Fatalf("UpsertGoogleUser B: %v", err)
	}
	if userA.ID == userB.ID || userA.ID == db.DefaultLocalUserID {
		t.Fatalf("expected distinct non-local IDs, got A=%d B=%d", userA.ID, userB.ID)
	}

	ctxA := db.WithUserID(ctx, userA.ID)
	ctxB := db.WithUserID(ctx, userB.ID)

	// Both users can insert the exact same source_key without colliding.
	wordA := db.Word{
		SourceKey: "push-back-on",
		Term:      "push back on",
		MeaningVI: "phản đối nhẹ nhàng (A)",
		ExampleEN: "Alice pushed back on the scope.",
	}
	wordB := db.Word{
		SourceKey: "push-back-on",
		Term:      "push back on",
		MeaningVI: "phản đối nhẹ nhàng (B)",
		ExampleEN: "Bob pushed back on the scope.",
	}
	if _, outcome, err := store.UpsertWord(ctxA, wordA, "2026-12-13"); err != nil || outcome != db.UpsertInserted {
		t.Fatalf("UpsertWord A: outcome=%s err=%v", outcome, err)
	}
	if _, outcome, err := store.UpsertWord(ctxB, wordB, "2026-12-13"); err != nil || outcome != db.UpsertInserted {
		t.Fatalf("UpsertWord B: outcome=%s err=%v", outcome, err)
	}

	wordsA, totalA, err := store.ListWords(ctxA, db.WordFilter{})
	if err != nil || totalA != 1 || wordsA[0].MeaningVI != wordA.MeaningVI {
		t.Fatalf("ListWords A mismatch: total=%d words=%+v err=%v", totalA, wordsA, err)
	}
	wordsB, totalB, err := store.ListWords(ctxB, db.WordFilter{})
	if err != nil || totalB != 1 || wordsB[0].MeaningVI != wordB.MeaningVI {
		t.Fatalf("ListWords B mismatch: total=%d words=%+v err=%v", totalB, wordsB, err)
	}

	// Sync state is isolated per user and resets when sheet URL changes.
	if err := store.SaveSyncState(ctxA, db.SyncState{LastCSVHash: "hash-a"}); err != nil {
		t.Fatalf("SaveSyncState A: %v", err)
	}
	if err := store.SaveSyncState(ctxB, db.SyncState{LastCSVHash: "hash-b"}); err != nil {
		t.Fatalf("SaveSyncState B: %v", err)
	}
	stA, _ := store.GetSyncState(ctxA)
	stB, _ := store.GetSyncState(ctxB)
	if stA.LastCSVHash != "hash-a" || stB.LastCSVHash != "hash-b" {
		t.Fatalf("sync_state leaked across users: A=%+v B=%+v", stA, stB)
	}

	updatedA, err := store.UpdateUserSheetSettings(ctx, userA.ID, "https://docs.google.com/spreadsheets/d/abc123/edit", "Vocab")
	if err != nil {
		t.Fatalf("UpdateUserSheetSettings A: %v", err)
	}
	if updatedA.SheetTab != "Vocab" || updatedA.SheetURL == "" {
		t.Fatalf("unexpected updated user: %+v", updatedA)
	}
	stAAfter, _ := store.GetSyncState(ctxA)
	stBAfter, _ := store.GetSyncState(ctxB)
	if stAAfter.LastCSVHash != "" {
		t.Fatalf("expected user A sync_state reset after URL change, got %+v", stAAfter)
	}
	if stBAfter.LastCSVHash != "hash-b" {
		t.Fatalf("expected user B sync_state untouched, got %+v", stBAfter)
	}

	// Stats summary isolates counts per user.
	sumLocal, err := store.GetStatsSummary(ctx, "2026-12-13")
	if err != nil || sumLocal.DueCounts.TotalWords != 0 {
		t.Fatalf("expected local user to have 0 words, got %+v err=%v", sumLocal, err)
	}
	sumA, err := store.GetStatsSummary(ctxA, "2026-12-13")
	if err != nil || sumA.DueCounts.TotalWords != 1 {
		t.Fatalf("expected user A to have 1 word, got %+v err=%v", sumA, err)
	}
}

func TestUserDailyPace(t *testing.T) {
	store, err := db.Open(filepath.Join(t.TempDir(), "pace.db"))
	if err != nil {
		t.Fatalf("db.Open: %v", err)
	}
	defer func() { _ = store.Close() }()

	ctx := context.Background()

	localUser, err := store.GetUserByID(ctx, db.DefaultLocalUserID)
	if err != nil {
		t.Fatalf("GetUserByID(local): %v", err)
	}
	if localUser.DailyPace != "medium" {
		t.Fatalf("local user default DailyPace = %q, want %q", localUser.DailyPace, "medium")
	}

	userA, err := store.UpsertGoogleUser(ctx, "sub-pace", "pace@example.com", "Pace", "")
	if err != nil {
		t.Fatalf("UpsertGoogleUser: %v", err)
	}
	if userA.DailyPace != "medium" {
		t.Fatalf("new Google user default DailyPace = %q, want %q", userA.DailyPace, "medium")
	}

	if err := store.UpdateUserDailyPace(ctx, userA.ID, "low"); err != nil {
		t.Fatalf("UpdateUserDailyPace(low): %v", err)
	}
	gotByID, err := store.GetUserByID(ctx, userA.ID)
	if err != nil || gotByID.DailyPace != "low" {
		t.Fatalf("GetUserByID after low update: user=%+v err=%v", gotByID, err)
	}
	gotBySub, err := store.GetUserByGoogleSub(ctx, "sub-pace")
	if err != nil || gotBySub.DailyPace != "low" {
		t.Fatalf("GetUserByGoogleSub after low update: user=%+v err=%v", gotBySub, err)
	}

	if _, err := store.UpdateUserSheetSettings(ctx, userA.ID, "https://docs.google.com/spreadsheets/d/abc123/edit", "Inbox"); err != nil {
		t.Fatalf("UpdateUserSheetSettings: %v", err)
	}
	if err := store.UpdateUserDailyPace(ctx, userA.ID, "high"); err != nil {
		t.Fatalf("UpdateUserDailyPace(high): %v", err)
	}
	withSheet, err := store.ListUsersWithSheetURL(ctx)
	if err != nil || len(withSheet) != 1 || withSheet[0].DailyPace != "high" {
		t.Fatalf("ListUsersWithSheetURL mismatch: users=%+v err=%v", withSheet, err)
	}

	if err := store.UpdateUserDailyPace(ctx, 999999, "low"); err == nil {
		t.Fatal("expected error updating non-existent user, got nil")
	}
}
