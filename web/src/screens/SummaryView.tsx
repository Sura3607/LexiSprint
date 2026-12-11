import { useEffect } from 'react';
import { GlassCard } from '../components/GlassCard';
import {
  ArrowRightIcon,
  CheckCircleIcon,
  FlameIcon,
  SparklesIcon,
} from '../components/Icons';
import type { SessionCompleteResponse } from '../lib/api';

export interface SummaryViewProps {
  summary: SessionCompleteResponse;
  onGoHome: () => void;
}

function formatDurationMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function SummaryView({ summary, onGoHome }: SummaryViewProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.key !== 'Enter') {
        return;
      }
      if (
        e.target instanceof HTMLButtonElement &&
        e.target.dataset.nextCta !== 'true' &&
        !e.target.disabled
      ) {
        return;
      }
      e.preventDefault();
      onGoHome();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onGoHome]);

  return (
    <GlassCard variant="hero" className="flex flex-col gap-6 p-6 sm:p-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100/90 text-[#10B981]">
          <CheckCircleIcon size={34} />
        </span>
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#007AFF]/12 px-3.5 py-1 text-xs font-semibold text-[#007AFF]">
            <SparklesIcon size={14} />
            <span>Hoàn thành Sprint</span>
          </span>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            Tổng kết phiên học
          </h2>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <GlassCard variant="secondary" className="bg-white/50 p-3.5 text-center">
          <p className="text-xs font-medium text-[#64748B]">Điểm</p>
          <p className="mt-1 text-2xl font-bold text-[#007AFF] tabular-nums">
            {summary.score}
          </p>
        </GlassCard>

        <GlassCard variant="secondary" className="bg-white/50 p-3.5 text-center">
          <p className="text-xs font-medium text-[#64748B]">Chính xác</p>
          <p className="mt-1 text-2xl font-bold text-[#10B981] tabular-nums">
            {`${summary.accuracy_percent}%`}
          </p>
        </GlassCard>

        <GlassCard variant="secondary" className="bg-white/50 p-3.5 text-center">
          <p className="text-xs font-medium text-[#64748B]">Thời gian</p>
          <p className="mt-1 text-2xl font-bold text-[#0F172A] tabular-nums">
            {formatDurationMMSS(summary.duration_seconds)}
          </p>
        </GlassCard>
      </div>

      <GlassCard
        variant="secondary"
        className="flex flex-wrap items-center justify-between gap-3 bg-white/50 px-4 py-3.5"
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-amber-100/90 text-amber-600">
            <FlameIcon size={20} />
          </span>
          <div>
            <p className="text-xs font-medium text-[#64748B]">Chuỗi ngày học</p>
            <p className="text-base font-bold text-[#0F172A] tabular-nums">
              {`${summary.current_streak} ngày`}
            </p>
          </div>
        </div>
        <span className="rounded-full border border-white/85 bg-white/75 px-3 py-1 text-xs font-semibold text-[#475569] tabular-nums">
          {`Kỷ lục: ${summary.longest_streak} ngày`}
        </span>
      </GlassCard>

      {summary.word_updates.length > 0 ? (
        <div className="flex flex-col gap-2.5">
          <h3 className="text-sm font-semibold text-[#475569]">
            Cập nhật hộp Leitner
          </h3>
          <ul className="flex flex-col gap-2">
            {summary.word_updates.map((item) => {
              const upgraded = item.new_box > item.old_box;
              const demoted = item.new_box < item.old_box;
              const badgeTone = upgraded
                ? 'border-emerald-200 bg-emerald-50/90 text-[#10B981]'
                : demoted
                  ? 'border-rose-200 bg-rose-50/90 text-[#F43F5E]'
                  : 'border-white/85 bg-white/75 text-[#475569]';

              return (
                <li
                  key={item.word_id}
                  className="mat-ios-glass flex items-center justify-between gap-3 rounded-[22px] px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#0F172A]">
                      {item.term}
                    </p>
                    <p className="text-xs text-[#64748B] tabular-nums">
                      {`Ôn lại: ${item.next_review_at}`}
                    </p>
                  </div>

                  <span
                    className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold tabular-nums ${badgeTone}`}
                  >
                    {`B${item.old_box} → B${item.new_box}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <button
        type="button"
        data-next-cta="true"
        onClick={onGoHome}
        className="cta-pill spring-btn inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
      >
        <span>Về trang chủ</span>
        <ArrowRightIcon size={18} />
      </button>
    </GlassCard>
  );
}
