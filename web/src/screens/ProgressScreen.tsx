import type { BoxDistribution, StatsSummary } from '../lib/api';
import { GlassCard } from '../components/GlassCard';
import {
  ChartIcon,
  CheckCircleIcon,
  FlameIcon,
  RefreshIcon,
} from '../components/Icons';

export interface ProgressScreenProps {
  stats: StatsSummary | null;
  loading: boolean;
  syncing?: boolean;
  error?: string | null;
  onTriggerSync: () => Promise<void> | void;
}

const BOX_KEYS: Array<keyof BoxDistribution> = ['0', '1', '2', '3', '4', '5'];

export function ProgressScreen({
  stats,
  loading,
  syncing = false,
  error = null,
  onTriggerSync,
}: ProgressScreenProps) {
  const currentStreak = stats?.current_streak ?? 0;
  const longestStreak = stats?.longest_streak ?? 0;
  const completedToday = stats?.completed_today ?? false;
  const totalWords = stats?.due_counts.total_words ?? 0;
  const boxCounts = BOX_KEYS.map((key) => stats?.box_distribution[key] ?? 0);
  const maxBoxCount = Math.max(1, ...boxCounts);
  const lastSync = stats?.last_sync ?? null;

  return (
    <section aria-label="Tiến độ" className="mx-auto flex w-full max-w-[880px] flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1 text-xs font-semibold text-[#007AFF]">
            <ChartIcon size={14} />
            <span>Tiến độ</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            Tiến độ học tập
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {completedToday ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100/90 px-3.5 py-1.5 text-xs font-semibold text-[#059669]">
              <CheckCircleIcon size={14} />
              <span>Đã hoàn thành hôm nay</span>
            </span>
          ) : (
            <span className="mat-ios-glass rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#475569]">
              Chưa hoàn thành hôm nay
            </span>
          )}
          {stats?.local_date ? (
            <span className="mat-ios-glass rounded-full px-3.5 py-1.5 text-xs font-medium text-[#475569] tabular-nums">
              {stats.local_date}
            </span>
          ) : null}
        </div>
      </header>

      {error ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200/90 bg-rose-50/85 px-4 py-3 text-sm font-medium text-[#E11D48]"
        >
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <GlassCard variant="secondary" className="flex flex-col gap-3 p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#475569]">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-sky-100/80 text-[#007AFF]">
              <FlameIcon size={18} />
            </span>
            <span>Chuỗi ngày hiện tại</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
              {loading && !stats ? '—' : currentStreak}
            </span>
            <span className="text-sm font-medium text-[#475569]">ngày</span>
          </div>
        </GlassCard>

        <GlassCard variant="secondary" className="flex flex-col gap-3 p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#475569]">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-amber-100/85 text-amber-600">
              <FlameIcon size={18} />
            </span>
            <span>Kỷ lục dài nhất</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
              {loading && !stats ? '—' : longestStreak}
            </span>
            <span className="text-sm font-medium text-[#475569]">ngày</span>
          </div>
        </GlassCard>
      </div>

      <GlassCard variant="secondary" className="flex flex-col gap-4 p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#0F172A]">
            Phân bố hộp Leitner B0–B5
          </h2>
          <span className="text-xs font-semibold text-[#64748B] tabular-nums">
            {`Tổng ${totalWords} từ`}
          </span>
        </div>

        <div className="flex flex-col gap-3">
          {BOX_KEYS.map((key, idx) => {
            const count = boxCounts[idx];
            const widthPercent =
              count === 0 ? 0 : Math.max(8, Math.round((count / maxBoxCount) * 100));
            return (
              <div key={key} className="flex items-center gap-3">
                <span className="w-8 text-xs font-semibold text-[#475569] tabular-nums">
                  {`B${key}`}
                </span>
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/75">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#007AFF] transition-all duration-300 motion-reduce:transition-none"
                    style={{ width: `${widthPercent}%` }}
                  />
                </div>
                <span className="w-10 text-right text-xs font-semibold text-[#0F172A] tabular-nums">
                  {count}
                </span>
              </div>
            );
          })}
        </div>
      </GlassCard>

      <GlassCard variant="secondary" className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">
              Đồng bộ Google Sheet
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Cập nhật 1 chiều danh sách từ vựng từ Google Sheet vào kho cục bộ.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void onTriggerSync()}
            disabled={syncing}
            className="mat-ios-glass spring-btn inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold text-[#007AFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshIcon
              size={16}
              className={syncing ? 'animate-spin motion-reduce:animate-none' : ''}
            />
            <span>{syncing ? 'Đang đồng bộ...' : 'Sync Google Sheet'}</span>
          </button>
        </div>

        {lastSync ? (
          <div className="flex flex-col gap-2 rounded-[20px] border border-white/80 bg-white/55 p-4 text-xs text-[#475569]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#0F172A]">Trạng thái gần nhất</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                  lastSync.status === 'success'
                    ? 'bg-emerald-100/90 text-[#059669]'
                    : 'bg-rose-100/90 text-[#E11D48]'
                }`}
              >
                {lastSync.status}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>Thời điểm</span>
              <span className="font-medium text-[#0F172A] tabular-nums">
                {lastSync.finished_at}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-4 tabular-nums">
              <span>
                Thêm mới:{' '}
                <strong className="text-[#0F172A]">{lastSync.rows_inserted}</strong>
              </span>
              <span>
                Cập nhật:{' '}
                <strong className="text-[#0F172A]">{lastSync.rows_updated}</strong>
              </span>
              <span>
                Bỏ qua:{' '}
                <strong className="text-[#0F172A]">{lastSync.rows_skipped}</strong>
              </span>
            </div>

            {lastSync.error_message ? (
              <p
                role="alert"
                className="mt-1 rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs font-medium text-[#E11D48]"
              >
                {lastSync.error_message}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="rounded-[20px] border border-white/80 bg-white/50 px-4 py-3 text-xs text-[#64748B]">
            Chưa có lần đồng bộ nào được ghi nhận.
          </p>
        )}
      </GlassCard>
    </section>
  );
}
