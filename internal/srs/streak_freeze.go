package srs

import "time"

const (
	// MaxStreakFreezes is the freeze balance cap.
	MaxStreakFreezes = 2
	// FreezeMilestoneInterval is the streak length that earns one freeze.
	FreezeMilestoneInterval = 7
	// FreezeSettlementHour is the local hour after which yesterday is settled.
	FreezeSettlementHour = 4
)

const dateLayout = "2006-01-02"

// CalculateStreakWithFreezes computes current and longest streaks. Completed days count +1;
// frozen (not completed) days count +0 but bridge the chain.
func CalculateStreakWithFreezes(completedDates, frozenDates []string, today string) (current int, longest int) {
	done := make(map[string]struct{}, len(completedDates))
	for _, d := range completedDates {
		done[d] = struct{}{}
	}
	active := make(map[string]struct{}, len(completedDates)+len(frozenDates))
	for d := range done {
		active[d] = struct{}{}
	}
	for _, d := range frozenDates {
		active[d] = struct{}{}
	}
	if len(done) == 0 {
		return 0, 0
	}
	todayTime, err := time.Parse(dateLayout, today)
	if err != nil {
		return 0, 0
	}

	cursor := todayTime
	if _, ok := active[today]; !ok {
		cursor = todayTime.AddDate(0, 0, -1)
	}
	for {
		key := cursor.Format(dateLayout)
		if _, ok := active[key]; !ok {
			break
		}
		if _, ok := done[key]; ok {
			current++
		}
		cursor = cursor.AddDate(0, 0, -1)
	}

	for d := range active {
		t, err := time.Parse(dateLayout, d)
		if err != nil {
			continue
		}
		if _, hasPrev := active[t.AddDate(0, 0, -1).Format(dateLayout)]; hasPrev {
			continue // only start at run starts
		}
		run := 0
		for cur := t; ; cur = cur.AddDate(0, 0, 1) {
			key := cur.Format(dateLayout)
			if _, ok := active[key]; !ok {
				break
			}
			if _, ok := done[key]; ok {
				run++
			}
		}
		if run > longest {
			longest = run
		}
	}
	return current, longest
}

// FreezeSettlementInput is the state needed to settle missed days.
type FreezeSettlementInput struct {
	CompletedDates  []string
	FrozenDates     []string
	NowLocal        time.Time
	LastSettledDate string
	Freezes         int
	LastMilestone   int
}

// FreezeSettlementResult is the outcome of settling missed days.
type FreezeSettlementResult struct {
	NewlyFrozenDates []string
	Freezes          int
	LastMilestone    int
	SettledThrough   string
	StreakBroken     bool
}

// SettleStreakFreezes consumes freezes for missed days (through yesterday, or the day
// before once local time is before 04:00). Idempotent for a given LastSettledDate.
func SettleStreakFreezes(in FreezeSettlementInput) FreezeSettlementResult {
	res := FreezeSettlementResult{
		Freezes:        in.Freezes,
		LastMilestone:  in.LastMilestone,
		SettledThrough: in.LastSettledDate,
	}

	nowDay := time.Date(in.NowLocal.Year(), in.NowLocal.Month(), in.NowLocal.Day(), 0, 0, 0, 0, time.UTC)
	through := nowDay.AddDate(0, 0, -1)
	if in.NowLocal.Hour() < FreezeSettlementHour {
		through = through.AddDate(0, 0, -1)
	}
	throughStr := through.Format(dateLayout)
	if in.LastSettledDate != "" && throughStr <= in.LastSettledDate {
		return res
	}

	done := make(map[string]struct{}, len(in.CompletedDates))
	first := ""
	for _, d := range in.CompletedDates {
		done[d] = struct{}{}
		if first == "" || d < first {
			first = d
		}
	}
	if first == "" {
		return res
	}
	frozen := make(map[string]struct{}, len(in.FrozenDates))
	for _, d := range in.FrozenDates {
		frozen[d] = struct{}{}
	}

	start := first
	if in.LastSettledDate > start {
		start = in.LastSettledDate
	}
	startTime, err := time.Parse(dateLayout, start)
	if err != nil {
		return res
	}
	_, c := done[start]
	_, f := frozen[start]
	chain := c || f

	for day := startTime.AddDate(0, 0, 1); !day.After(through); day = day.AddDate(0, 0, 1) {
		key := day.Format(dateLayout)
		_, c := done[key]
		_, f := frozen[key]
		switch {
		case c || f:
			chain = true
		case !chain:
			// no active chain: nothing to protect
		case res.Freezes > 0:
			res.Freezes--
			res.NewlyFrozenDates = append(res.NewlyFrozenDates, key)
		default:
			chain = false
			res.StreakBroken = true
			res.LastMilestone = 0
		}
	}
	res.SettledThrough = throughStr
	return res
}

// EvaluateFreezeMilestone awards one freeze (up to the cap) when the streak reaches a new
// multiple of FreezeMilestoneInterval. Milestone resets are handled exclusively by
// SettleStreakFreezes when a streak actually breaks (StreakBroken == true), so an
// unsettled 00:00-03:59 grace window never wipes lastMilestone prematurely.
func EvaluateFreezeMilestone(currentStreak, freezes, lastMilestone int) (newFreezes, newLastMilestone int, earned bool) {
	newFreezes, newLastMilestone = freezes, lastMilestone
	milestone := (currentStreak / FreezeMilestoneInterval) * FreezeMilestoneInterval
	if milestone >= FreezeMilestoneInterval && milestone > lastMilestone {
		newLastMilestone = milestone
		if freezes < MaxStreakFreezes {
			newFreezes = freezes + 1
			earned = true
		}
	}
	return newFreezes, newLastMilestone, earned
}
