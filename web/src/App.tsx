import { useCallback, useEffect, useState } from 'react';
import { GlassCard } from './components/GlassCard';
import { BookIcon, ChartIcon } from './components/Icons';
import { NavChrome, type NavTab } from './components/NavChrome';
import {
  getStatsSummary,
  triggerSync,
  type StatsSummary,
} from './lib/api';
import { HomeScreen } from './screens/HomeScreen';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sprintNotice, setSprintNotice] = useState(false);

  const loadStats = useCallback(async (signal?: { cancelled: boolean }) => {
    try {
      const summary = await getStatsSummary();
      if (!signal?.cancelled) {
        setStats(summary);
        setError(null);
      }
    } catch (err) {
      if (!signal?.cancelled) {
        setError(
          err instanceof Error ? err.message : 'Không thể tải dữ liệu thống kê.'
        );
      }
    } finally {
      if (!signal?.cancelled) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const signal = { cancelled: false };
    void loadStats(signal);
    return () => {
      signal.cancelled = true;
    };
  }, [loadStats]);

  const handleTriggerSync = useCallback(async () => {
    setSyncing(true);
    setError(null);
    try {
      await triggerSync();
      await loadStats();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể đồng bộ Google Sheet.'
      );
    } finally {
      setSyncing(false);
    }
  }, [loadStats]);

  const handleStartSprint = useCallback(() => {
    setSprintNotice(true);
  }, []);

  return (
    <div className="sky-shell min-h-dvh px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-28 sm:px-6 md:pl-[96px] md:pr-6 md:pb-8 min-[1200px]:pl-6 min-[1200px]:pt-24">
      <div className="sky-orb sky-orb-primary" aria-hidden="true" />
      <div className="sky-orb sky-orb-aqua" aria-hidden="true" />

      <NavChrome activeTab={activeTab} onSelect={setActiveTab} hidden={false} />

      <main className="relative z-10 mx-auto w-full max-w-[880px]">
        {activeTab === 'today' && (
          <>
            <HomeScreen
              stats={stats}
              loading={loading}
              syncing={syncing}
              error={error}
              onStartSprint={handleStartSprint}
              onTriggerSync={handleTriggerSync}
            />
            {sprintNotice && (
              <div
                role="status"
                className="mat-ios-glass mt-4 flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs font-medium text-[#0F172A]"
              >
                <span>Phiên học 4 vòng đang sẵn sàng tích hợp ở bước tiếp theo.</span>
                <button
                  type="button"
                  onClick={() => setSprintNotice(false)}
                  className="min-h-[48px] min-w-[48px] cursor-pointer rounded-full px-3.5 font-semibold text-[#007AFF] hover:bg-white/60"
                >
                  Đóng
                </button>
              </div>
            )}
          </>
        )}

        {activeTab === 'words' && (
          <GlassCard variant="hero" className="p-6 sm:p-8">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/75 px-3.5 py-1.5 text-xs font-semibold text-[#007AFF]">
              <BookIcon size={15} />
              <span>Kho từ</span>
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#0F172A]">
              LexiSprint · Kho từ
            </h1>
            <p className="mt-2 text-sm text-[#475569]">
              Danh sách từ vựng theo hộp Leitner B0–B5 và bộ lọc tìm kiếm sẽ được kích hoạt tại đây.
            </p>
          </GlassCard>
        )}

        {activeTab === 'progress' && (
          <GlassCard variant="hero" className="p-6 sm:p-8">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/75 px-3.5 py-1.5 text-xs font-semibold text-[#007AFF]">
              <ChartIcon size={15} />
              <span>Tiến độ</span>
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#0F172A]">
              LexiSprint · Tiến độ
            </h1>
            <p className="mt-2 text-sm text-[#475569]">
              Thống kê chi tiết chuỗi ngày học và phân bố hộp Leitner sẽ được mở rộng tại đây.
            </p>
          </GlassCard>
        )}
      </main>
    </div>
  );
}

export default App;
