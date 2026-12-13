package db_test

import (
	"context"
	"database/sql"
	"errors"
	"path/filepath"
	"reflect"
	"sync"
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

func TestSettleStreakFreezesTx_AtomicAndSerialized(t *testing.T) {
	store, err := db.Open(filepath.Join(t.TempDir(), "settle_tx.db"))
	if err != nil {
		t.Fatalf("db.Open: %v", err)
	}
	defer func() { _ = store.Close() }()

	ctx := context.Background()
	if err := store.UpdateUserFreezeState(ctx, db.DefaultLocalUserID, 1, 7); err != nil {
		t.Fatalf("UpdateUserFreezeState: %v", err)
	}
	if _, err := store.DB().ExecContext(ctx, `
		INSERT INTO daily_stats (user_id, local_date, sprints_completed, words_reviewed, total_score, total_duration_seconds)
		VALUES (?, '2026-12-07', 1, 5, 100, 120)`, db.DefaultLocalUserID); err != nil {
		t.Fatalf("seed daily_stats: %v", err)
	}

	// Missing user returns sql.ErrNoRows without invoking settleFn.
	calledMissing := false
	if _, err := store.SettleStreakFreezesTx(ctx, 99999, func(snap db.StreakSettlementSnapshot) db.StreakSettlementPlan {
		calledMissing = true
		return db.StreakSettlementPlan{}
	}); !errors.Is(err, sql.ErrNoRows) || calledMissing {
		t.Fatalf("missing user = (%v, called=%v), want (sql.ErrNoRows, false)", err, calledMissing)
	}

	// Reads user, completed dates, and frozen dates inside tx and persists changes atomically.
	gotUser, err := store.SettleStreakFreezesTx(ctx, db.DefaultLocalUserID, func(snap db.StreakSettlementSnapshot) db.StreakSettlementPlan {
		if snap.User.StreakFreezes != 1 || snap.User.LastFreezeMilestone != 7 {
			t.Fatalf("unexpected snapshot user: %+v", snap.User)
		}
		if !reflect.DeepEqual(snap.CompletedDates, []string{"2026-12-07"}) || len(snap.FrozenDates) != 0 {
			t.Fatalf("unexpected snapshot dates: completed=%v frozen=%v", snap.CompletedDates, snap.FrozenDates)
		}
		return db.StreakSettlementPlan{
			NewlyFrozenDates: []string{"2026-12-08"},
			Freezes:          0,
			LastMilestone:    7,
			SettledThrough:   "2026-12-08",
			Changed:          true,
		}
	})
	if err != nil {
		t.Fatalf("SettleStreakFreezesTx: %v", err)
	}
	if gotUser.StreakFreezes != 0 || gotUser.LastFreezeMilestone != 7 || gotUser.LastStreakSettledDate != "2026-12-08" {
		t.Fatalf("returned user = %+v", gotUser)
	}
	frozen, err := store.ListFrozenDates(ctx)
	if err != nil || !reflect.DeepEqual(frozen, []string{"2026-12-08"}) {
		t.Fatalf("ListFrozenDates = (%v, %v), want [2026-12-08]", frozen, err)
	}

	// Concurrent SettleStreakFreezesTx calls serialize cleanly and see updated state without overwriting.
	var wg sync.WaitGroup
	errs := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := store.SettleStreakFreezesTx(ctx, db.DefaultLocalUserID, func(snap db.StreakSettlementSnapshot) db.StreakSettlementPlan {
				if snap.User.LastStreakSettledDate >= "2026-12-09" {
					return db.StreakSettlementPlan{
						Freezes:        snap.User.StreakFreezes,
						LastMilestone:  snap.User.LastFreezeMilestone,
						SettledThrough: snap.User.LastStreakSettledDate,
					}
				}
				return db.StreakSettlementPlan{
					Freezes:        snap.User.StreakFreezes,
					LastMilestone:  0,
					SettledThrough: "2026-12-09",
					Changed:        true,
				}
			})
			if err != nil {
				errs <- err
			}
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Fatalf("concurrent SettleStreakFreezesTx error: %v", err)
	}
	finalUser, err := store.GetUserByID(ctx, db.DefaultLocalUserID)
	if err != nil {
		t.Fatalf("GetUserByID final: %v", err)
	}
	if finalUser.LastStreakSettledDate != "2026-12-09" || finalUser.LastFreezeMilestone != 0 {
		t.Fatalf("unexpected finalUser after concurrent settle: %+v", finalUser)
	}
}

func TestCompleteSessionWithFreezeTx_AtomicAndRollback(t *testing.T) {
	store, err := db.Open(filepath.Join(t.TempDir(), "complete_freeze_tx.db"))
	if err != nil {
		t.Fatalf("db.Open: %v", err)
	}
	defer func() { _ = store.Close() }()

	ctx := context.Background()
	wID, _, err := store.UpsertWord(ctx, db.Word{SourceKey: "k1", Term: "align", MeaningVI: "căn", ExampleEN: "Let's align."}, "2026-12-07")
	if err != nil {
		t.Fatalf("UpsertWord: %v", err)
	}

	if err := store.CreateSession(ctx, db.Session{
		ID:          "sess_ok",
		LocalDate:   "2026-12-07",
		Status:      db.SessionInProgress,
		PayloadJSON: `{}`,
	}); err != nil {
		t.Fatalf("CreateSession sess_ok: %v", err)
	}

	completion := db.SessionCompletion{TotalQuestions: 1, CorrectCount: 1, Score: 50, DurationSeconds: 60}
	srsUpdates := []db.SRSState{{WordID: wID, Box: 1, NextReviewAt: "2026-12-08", CorrectCount: 1}}
	if err := store.CompleteSessionWithFreezeTx(ctx, "sess_ok", completion, srsUpdates, "2026-12-07", &db.FreezeStateUpdate{
		Freezes:       1,
		LastMilestone: 7,
	}); err != nil {
		t.Fatalf("CompleteSessionWithFreezeTx ok: %v", err)
	}

	gotUser, err := store.GetUserByID(ctx, db.DefaultLocalUserID)
	if err != nil {
		t.Fatalf("GetUserByID: %v", err)
	}
	if gotUser.StreakFreezes != 1 || gotUser.LastFreezeMilestone != 7 {
		t.Fatalf("expected StreakFreezes=1 LastFreezeMilestone=7, got %+v", gotUser)
	}

	// Simulate failure during the freeze state update: entire session completion must roll back.
	if err := store.CreateSession(ctx, db.Session{
		ID:          "sess_fail_freeze",
		LocalDate:   "2026-12-08",
		Status:      db.SessionInProgress,
		PayloadJSON: `{}`,
	}); err != nil {
		t.Fatalf("CreateSession sess_fail_freeze: %v", err)
	}
	if _, err := store.DB().ExecContext(ctx, `
		CREATE TRIGGER fail_user_freeze_update
		BEFORE UPDATE ON users
		BEGIN
			SELECT RAISE(ABORT, 'simulated freeze update failure');
		END;`); err != nil {
		t.Fatalf("create trigger: %v", err)
	}

	err = store.CompleteSessionWithFreezeTx(ctx, "sess_fail_freeze", completion, []db.SRSState{
		{WordID: wID, Box: 2, NextReviewAt: "2026-12-11", CorrectCount: 2},
	}, "2026-12-08", &db.FreezeStateUpdate{
		Freezes:       2,
		LastMilestone: 14,
	})
	if err == nil {
		t.Fatal("expected error when freeze update fails")
	}

	// Verify session stayed in_progress, SRS stayed box=1, daily_stats has no 2026-12-08, user stayed (1, 7).
	sessFail, err := store.GetSession(ctx, "sess_fail_freeze")
	if err != nil {
		t.Fatalf("GetSession: %v", err)
	}
	if sessFail.Status != db.SessionInProgress {
		t.Fatalf("expected sess_fail_freeze to remain in_progress after rollback, got %q", sessFail.Status)
	}
	gotWord, err := store.GetWordByID(ctx, wID)
	if err != nil {
		t.Fatalf("GetWordByID: %v", err)
	}
	if gotWord.SRS.Box != 1 || gotWord.SRS.CorrectCount != 1 {
		t.Fatalf("expected SRS rolled back to box=1 correct=1, got %+v", gotWord.SRS)
	}
	dates, err := store.ListCompletedDates(ctx)
	if err != nil || !reflect.DeepEqual(dates, []string{"2026-12-07"}) {
		t.Fatalf("expected completed dates rolled back to [2026-12-07], got (%v, %v)", dates, err)
	}
	gotUserAfterFail, err := store.GetUserByID(ctx, db.DefaultLocalUserID)
	if err != nil {
		t.Fatalf("GetUserByID after rollback: %v", err)
	}
	if gotUserAfterFail.StreakFreezes != 1 || gotUserAfterFail.LastFreezeMilestone != 7 {
		t.Fatalf("expected user freeze state rolled back to (1, 7), got %+v", gotUserAfterFail)
	}
}

