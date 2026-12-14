package srs

import (
	"reflect"
	"testing"
	"time"
)

func TestCalculateStreakWithFreezes(t *testing.T) {
	tests := []struct {
		name          string
		completed     []string
		frozen        []string
		today         string
		wantCur, want int
	}{
		{"no data", nil, nil, "2026-12-10", 0, 0},
		{"frozen bridge adds zero", []string{"2026-12-08", "2026-12-10"}, []string{"2026-12-09"}, "2026-12-10", 2, 2},
		{"today frozen only continues", []string{"2026-12-08", "2026-12-09"}, []string{"2026-12-10"}, "2026-12-10", 2, 2},
		{"today missed walks from yesterday", []string{"2026-12-08", "2026-12-09"}, nil, "2026-12-10", 2, 2},
		{"yesterday frozen, today missed", []string{"2026-12-07", "2026-12-08"}, []string{"2026-12-09"}, "2026-12-10", 2, 2},
		{"gap breaks current, longest kept", []string{"2026-12-01", "2026-12-02", "2026-12-03", "2026-12-09", "2026-12-10"}, nil, "2026-12-10", 2, 3},
		{"longest spans freeze", []string{"2026-12-01", "2026-12-02", "2026-12-04", "2026-12-05"}, []string{"2026-12-03"}, "2026-12-20", 0, 4},
		{"frozen only run counts zero", nil, []string{"2026-12-03"}, "2026-12-03", 0, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			cur, long := CalculateStreakWithFreezes(tt.completed, tt.frozen, tt.today)
			if cur != tt.wantCur || long != tt.want {
				t.Fatalf("got (%d,%d), want (%d,%d)", cur, long, tt.wantCur, tt.want)
			}
		})
	}
}

func TestEvaluateFreezeMilestone(t *testing.T) {
	tests := []struct {
		name                  string
		streak, freezes, last int
		wantFreezes, wantLast int
		wantEarned            bool
	}{
		{"starts with zero", 0, 0, 0, 0, 0, false},
		{"below 7", 6, 0, 0, 0, 0, false},
		{"day 7", 7, 0, 0, 1, 7, true},
		{"day 8 no double", 8, 1, 7, 1, 7, false},
		{"second sprint same day", 7, 1, 7, 1, 7, false},
		{"day 14", 14, 1, 7, 2, 14, true},
		{"day 21 at cap", 21, 2, 14, 2, 21, false},
		{"cap records milestone", 14, 2, 7, 2, 14, false},
		{"preserves milestone while below prior milestone before settlement", 1, 1, 7, 1, 7, false},
		{"does not re-award prior milestone while below it", 7, 0, 21, 0, 21, false},
		{"does not reset below 7 without settlement break", 3, 1, 14, 1, 14, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f, l, e := EvaluateFreezeMilestone(tt.streak, tt.freezes, tt.last)
			if f != tt.wantFreezes || l != tt.wantLast || e != tt.wantEarned {
				t.Fatalf("got (%d,%d,%v), want (%d,%d,%v)", f, l, e, tt.wantFreezes, tt.wantLast, tt.wantEarned)
			}
		})
	}
}

func at(date string, hour int) time.Time {
	d, _ := time.Parse("2006-01-02", date)
	return d.Add(time.Duration(hour) * time.Hour)
}

func TestSettleStreakFreezes(t *testing.T) {
	tests := []struct {
		name string
		in   FreezeSettlementInput
		want FreezeSettlementResult
	}{
		{
			"no completed dates",
			FreezeSettlementInput{NowLocal: at("2026-12-10", 10), Freezes: 1},
			FreezeSettlementResult{Freezes: 1},
		},
		{
			"one missed day with one freeze",
			FreezeSettlementInput{CompletedDates: []string{"2026-12-07", "2026-12-08"}, NowLocal: at("2026-12-10", 10), Freezes: 1, LastMilestone: 0},
			FreezeSettlementResult{NewlyFrozenDates: []string{"2026-12-09"}, Freezes: 0, SettledThrough: "2026-12-09"},
		},
		{
			"before 04:00 cutoff yesterday not yet missed",
			FreezeSettlementInput{CompletedDates: []string{"2026-12-07", "2026-12-08"}, NowLocal: at("2026-12-10", 3), Freezes: 1},
			FreezeSettlementResult{Freezes: 1, SettledThrough: "2026-12-08"},
		},
		{
			"after 04:00 settles yesterday",
			FreezeSettlementInput{CompletedDates: []string{"2026-12-07", "2026-12-08"}, NowLocal: at("2026-12-10", 4), Freezes: 1},
			FreezeSettlementResult{NewlyFrozenDates: []string{"2026-12-09"}, Freezes: 0, SettledThrough: "2026-12-09"},
		},
		{
			"two missed days consume two",
			FreezeSettlementInput{CompletedDates: []string{"2026-12-07"}, NowLocal: at("2026-12-10", 10), Freezes: 2},
			FreezeSettlementResult{NewlyFrozenDates: []string{"2026-12-08", "2026-12-09"}, Freezes: 0, SettledThrough: "2026-12-09"},
		},
		{
			"three missed days two freezes then break",
			FreezeSettlementInput{CompletedDates: []string{"2026-12-06"}, NowLocal: at("2026-12-10", 10), Freezes: 2, LastMilestone: 7},
			FreezeSettlementResult{NewlyFrozenDates: []string{"2026-12-07", "2026-12-08"}, Freezes: 0, LastMilestone: 0, SettledThrough: "2026-12-09", StreakBroken: true},
		},
		{
			"missed with zero freezes breaks",
			FreezeSettlementInput{CompletedDates: []string{"2026-12-07", "2026-12-08"}, NowLocal: at("2026-12-10", 10), LastMilestone: 7},
			FreezeSettlementResult{SettledThrough: "2026-12-09", StreakBroken: true},
		},
		{
			"idempotent re-run",
			FreezeSettlementInput{CompletedDates: []string{"2026-12-07", "2026-12-08"}, FrozenDates: []string{"2026-12-09"}, NowLocal: at("2026-12-10", 10), LastSettledDate: "2026-12-09", Freezes: 0, LastMilestone: 7},
			FreezeSettlementResult{Freezes: 0, LastMilestone: 7, SettledThrough: "2026-12-09"},
		},
		{
			"already frozen day extends chain without cost",
			FreezeSettlementInput{CompletedDates: []string{"2026-12-06"}, FrozenDates: []string{"2026-12-07"}, NowLocal: at("2026-12-09", 10), LastSettledDate: "2026-12-06", Freezes: 1},
			FreezeSettlementResult{NewlyFrozenDates: []string{"2026-12-08"}, Freezes: 0, SettledThrough: "2026-12-08"},
		},
		{
			"missed days with no active chain ignored",
			FreezeSettlementInput{CompletedDates: []string{"2026-12-01"}, NowLocal: at("2026-12-10", 10), LastSettledDate: "2026-12-05", Freezes: 1},
			FreezeSettlementResult{Freezes: 1, SettledThrough: "2026-12-09"},
		},
		{
			"completed day after freeze continues chain",
			FreezeSettlementInput{CompletedDates: []string{"2026-12-07", "2026-12-09"}, NowLocal: at("2026-12-10", 10), Freezes: 1},
			FreezeSettlementResult{NewlyFrozenDates: []string{"2026-12-08"}, Freezes: 0, SettledThrough: "2026-12-09"},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := SettleStreakFreezes(tt.in)
			if len(got.NewlyFrozenDates) == 0 && len(tt.want.NewlyFrozenDates) == 0 {
				got.NewlyFrozenDates, tt.want.NewlyFrozenDates = nil, nil
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Fatalf("got %+v, want %+v", got, tt.want)
			}
		})
	}
}

func TestFinalizeSessionWithFreezes_BridgesFrozenDays(t *testing.T) {
	today := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	res := FinalizeSessionWithFreezes(nil, nil, []string{"2026-12-08"}, []string{"2026-12-09"}, 100, today)
	if res.CurrentStreak != 2 || res.LongestStreak != 2 {
		t.Fatalf("got %d/%d, want 2/2", res.CurrentStreak, res.LongestStreak)
	}
}
