import type { BoxDistribution, StatsSummary } from '../lib/api';
import { GlassCard } from '../components/GlassCard';
import {
  ArrowRightIcon,
  CheckCircleIcon,
  FlameIcon,
  RefreshIcon,
} from '../components/Icons';

export interface HomeScreenProps {
  stats: StatsSummary | null;
  loading: boolean;
  syncing?: boolean;
  error?: string | null;
  onStartSprint: () => void;
  onTriggerSync: () => void;
}

const BOX_KEYS: Array<keyof BoxDistribution> = ['0', '1', '2', '3', '4', '5'];
const RING_RADIUS = 54;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function HomeScreen({
  stats,
  loading,
  syncing = false,
  error = null,
  onStartSprint,
  onTriggerSync,
}: HomeScreenProps) {
  const newCount = stats?.due_counts.new ?? 0;
  const unmasteredCount = stats?.due_counts.unmastered ?? 0;
  const retentionCount = stats?.due_counts.retention_check ?? 0;
  const totalWords = stats?.due_counts.total_words ?? 0;
  const dueTotal = newCount + unmasteredCount + retentionCount;

  const currentStreak = stats?.current_streak ?? 0;
  const longestStreak = stats?.longest_streak ?? 0;
  const completedToday = stats?.completed_today ?? false;

  const hasInsufficientWords = stats !== null && totalWords < 4;
  const canStart = !loading && stats !== null && !hasInsufficientWords;

  const ringRatio = completedToday && dueTotal === 0
    ? 1
    : dueTotal > 0
      ? Math.min(1, Math.max(0.12, dueTotal / 10))
      : 0;
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - ringRatio);

  const boxCounts = BOX_KEYS.map((key) => stats?.box_distribution[key] ?? 0);
  const maxBoxCount = Math.max(1, ...boxCounts);

  return (
    <section aria-label="Trang chủ hôm nay" className="mx-auto w-full max-w-[880px]">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            LexiSprint
          </h1>
          <p className="mt-0.5 text-sm text-[#475569]">
            Sprint tiếng Anh B1+–B2 · 3–5 phút mỗi ngày
          </p>
        </div>

        {stats?.local_date && (
          <span className="mat-ios-glass rounded-full px-3.5 py-1.5 text-xs font-medium text-[#475569] tabular-nums">
            {stats.local_date}
          </span>
        )}
      </header>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-12 md:items-stretch">
        <div className="flex md:col-span-7">
          <GlassCard
            variant="hero"
            className="flex w-full flex-col items-center justify-between gap-6 p-6 text-center sm:p-8"
          >
            <div className="relative flex h-[152px] w-[152px] items-center justify-center">
              <svg
                viewBox="0 0 132 132"
                className="h-full w-full"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient
                    id="lexisprint-ring-grad"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#38BDF8" />
                    <stop offset="100%" stopColor="#007AFF" />
                  </linearGradient>
                </defs>
                <circle
                  cx="66"
                  cy="66"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.72)"
                  strokeWidth="10"
                />
                <circle
                  cx="66"
                  cy="66"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="url(#lexisprint-ring-grad)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={strokeDashoffset}
                  transform="rotate(-90 66 66)"
                  className="transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
                  {loading && !stats ? '—' : `${dueTotal} từ`}
                </span>
                <span className="mt-0.5 text-xs font-medium text-[#64748B]">
                  {completedToday && dueTotal === 0 ? 'Đã xong hôm nay' : 'Sprint hôm nay'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="rounded-full border border-white/85 bg-white/65 px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] tabular-nums">
                {newCount} mới
              </span>
              <span className="rounded-full border border-white/85 bg-white/65 px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] tabular-nums">
                {unmasteredCount} ôn
              </span>
              <span className="rounded-full border border-white/85 bg-white/65 px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] tabular-nums">
                {retentionCount} chống quên
              </span>
            </div>

            {error && (
              <div
                role="alert"
                className="w-full rounded-2xl border border-rose-200/90 bg-rose-50/85 px-4 py-2.5 text-xs font-medium text-[#E11D48]"
              >
                {error}
              </div>
            )}

            {hasInsufficientWords && (
              <div className="flex w-full flex-col items-center gap-3 rounded-2xl border border-white/85 bg-white/60 p-4 text-center">
                <p className="text-xs leading-relaxed text-[#475569]">
                  Kho từ hiện có{' '}
                  <span className="font-semibold text-[#0F172A] tabular-nums">
                    {totalWords}
                  </span>{' '}
                  từ. Cần ít nhất 4 từ để bắt đầu một sprint.
                </p>
                <button
                  type="button"
                  onClick={onTriggerSync}
                  disabled={syncing}
                  className="mat-ios-glass spring-btn inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold text-[#007AFF] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <RefreshIcon
                    size={16}
                    className={syncing ? 'animate-spin motion-reduce:animate-none' : ''}
                  />
                  <span>{syncing ? 'Đang đồng bộ...' : 'Sync Google Sheet'}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onStartSprint}
              disabled={!canStart}
              className="cta-pill spring-btn inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>{loading && !stats ? 'Đang tải...' : 'Bắt đầu ngay'}</span>
              <ArrowRightIcon size={18} />
            </button>
          </GlassCard>
        </div>

        <div className="flex flex-col gap-4 md:col-span-5">
          <GlassCard
            variant="secondary"
            className="flex flex-col justify-between gap-4 p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#475569]">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-sky-100/80 text-[#007AFF]">
                  <FlameIcon size={18} />
                </span>
                <span>Chuỗi ngày học</span>
              </div>
              {completedToday && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100/85 px-2.5 py-1 text-xs font-semibold text-[#059669]">
                  <CheckCircleIcon size={14} />
                  <span>Đã hoàn thành hôm nay</span>
                </span>
              )}
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
                  {currentStreak}
                </span>
                <span className="text-sm font-medium text-[#475569]">ngày</span>
              </div>
              <span className="text-xs font-medium text-[#64748B] tabular-nums">
                Kỷ lục: {longestStreak} ngày
              </span>
            </div>
          </GlassCard>

          <GlassCard
            variant="secondary"
            className="hidden flex-1 flex-col justify-between gap-4 p-6 md:flex"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Hộp Leitner B0–B5
              </h2>
              <span className="text-xs font-medium text-[#64748B] tabular-nums">
                Tổng {totalWords} từ
              </span>
            </div>

            <div className="flex flex-col gap-2.5">
              {BOX_KEYS.map((key, idx) => {
                const count = boxCounts[idx];
                const widthPercent =
                  count === 0 ? 0 : Math.max(8, Math.round((count / maxBoxCount) * 100));
                return (
                  <div key={key} className="flex items-center gap-3">
                    <span className="w-7 text-xs font-semibold text-[#475569] tabular-nums">
                      {`B${key}`}
                    </span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/75">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#007AFF] transition-all duration-300 motion-reduce:transition-none"
                        style={{ width: `${widthPercent}%` }}
                      />
                    </div>
                    <span className="w-8 text-right text-xs font-semibold text-[#0F172A] tabular-nums">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          </GlassCard>
        </div>
      </div>
    </section>
  );
}
