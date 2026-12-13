import { useTranslation } from 'react-i18next';
import '../i18n';
import { cn } from '../lib/cn';
import { SnowflakeIcon } from './Icons';

export interface StreakFreezePillProps {
  count?: number;
  max?: number;
  testId?: string;
}

export function StreakFreezePill({
  count = 0,
  max,
  testId = 'streak-freeze-pill',
}: StreakFreezePillProps) {
  const { t } = useTranslation();

  if (max === undefined) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        data-testid={testId}
        className="inline-flex items-center rounded-full border border-sky-200/90 bg-sky-50/85 px-3 py-1 text-xs font-semibold text-[#0284C7] tabular-nums shadow-[0_2px_8px_-4px_rgba(56,189,248,0.45)]"
      >
        {t('streakFreeze.pill', { count, max })}
      </span>
    </div>
  );
}

export interface RecentFreezeNoticeProps {
  recentFreezeDate?: string;
  className?: string;
}

export function RecentFreezeNotice({
  recentFreezeDate,
  className,
}: RecentFreezeNoticeProps) {
  const { t } = useTranslation();

  if (!recentFreezeDate) {
    return null;
  }

  return (
    <div
      data-testid="recent-freeze-notice"
      className={cn(
        'flex items-center gap-2 rounded-[16px] border border-cyan-200/90 bg-gradient-to-r from-[#F0F9FF]/90 to-[#E0F2FE]/80 px-3.5 py-2 text-xs font-medium text-[#0369A1]',
        className
      )}
    >
      <SnowflakeIcon size={15} className="shrink-0 text-[#0284C7]" />
      <span>{t('streakFreeze.recentNotice')}</span>
    </div>
  );
}
