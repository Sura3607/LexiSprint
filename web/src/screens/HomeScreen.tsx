import { useDeviceMode, type DeviceMode } from '../hooks/useDeviceMode';
import type { StatsSummary } from '../lib/api';
import { HomeDesktop } from './home/HomeDesktop';
import { HomeMobile } from './home/HomeMobile';
import { HomeTablet } from './home/HomeTablet';
import type { HomeViewModel } from './home/SprintHeroParts';

export interface HomeScreenProps {
  stats: StatsSummary | null;
  loading: boolean;
  syncing?: boolean;
  error?: string | null;
  onStartSprint: () => void;
  onTriggerSync: () => void;
  onInspectStage?: (box: number) => void;
  deviceMode?: DeviceMode;
}

const RING_RADIUS = 54;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function HomeScreen({
  stats,
  loading,
  syncing = false,
  error = null,
  onStartSprint,
  onTriggerSync,
  onInspectStage,
  deviceMode,
}: HomeScreenProps) {
  const detectedMode = useDeviceMode();
  const activeMode = deviceMode ?? detectedMode;

  const newCount = stats?.due_counts.new ?? 0;
  const unmasteredCount = stats?.due_counts.unmastered ?? 0;
  const retentionCount = stats?.due_counts.retention_check ?? 0;
  const totalWords = stats?.due_counts.total_words ?? 0;
  const dueTotal = newCount + unmasteredCount + retentionCount;

  const currentStreak = stats?.current_streak ?? 0;
  const longestStreak = stats?.longest_streak ?? 0;
  const completedToday = stats?.completed_today ?? false;
  const streakFreezes = stats?.streak_freezes;
  const maxStreakFreezes = stats?.max_streak_freezes;
  const frozenDates = stats?.frozen_dates;
  const recentFreezeDate = stats?.recent_freeze_date;

  const hasInsufficientWords = stats !== null && totalWords < 4;
  const canStart = !loading && stats !== null && !hasInsufficientWords;

  const ringRatio =
    completedToday && dueTotal === 0
      ? 1
      : dueTotal > 0
        ? Math.min(1, Math.max(0.12, dueTotal / 10))
        : 0;
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - ringRatio);

  const viewModel: HomeViewModel = {
    newCount,
    unmasteredCount,
    retentionCount,
    totalWords,
    dueTotal,
    currentStreak,
    longestStreak,
    completedToday,
    streakFreezes,
    maxStreakFreezes,
    frozenDates,
    recentFreezeDate,
    hasInsufficientWords,
    canStart,
    strokeDashoffset,
    ringCircumference: RING_CIRCUMFERENCE,
    ringRadius: RING_RADIUS,
    stats,
    loading,
    syncing,
    error,
    onStartSprint,
    onTriggerSync,
    onInspectStage,
  };

  if (activeMode === 'desktop') {
    return <HomeDesktop vm={viewModel} />;
  }
  if (activeMode === 'tablet') {
    return <HomeTablet vm={viewModel} />;
  }
  return <HomeMobile vm={viewModel} />;
}
