import { useCallback, useEffect, useState } from 'react';
import { GlassCard } from './components/GlassCard';
import { BookIcon, ChartIcon } from './components/Icons';
import { NavChrome, type NavTab } from './components/NavChrome';
import {
  getStatsSummary,
  startSession,
  triggerSync,
  type SessionStartResponse,
  type StatsSummary,
} from './lib/api';
import { HomeScreen } from './screens/HomeScreen';
import { SprintScreen } from './screens/SprintScreen';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [startingSprint, setStartingSprint] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<SessionStartResponse | null>(
    null
  );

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

  const handleStartSprint = useCallback(async () => {
    setStartingSprint(true);
    setError(null);
    try {
      const session = await startSession(true);
      setActiveSession(session);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể bắt đầu phiên học.'
      );
    } finally {
      setStartingSprint(false);
    }
  }, []);

  const handleExitSprint = useCallback(() => {
    setActiveSession(null);
    void loadStats();
  }, [loadStats]);

  const shellClassName = activeSession
    ? 'sky-shell min-h-dvh px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-8 sm:px-6'
    : 'sky-shell min-h-dvh px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-28 sm:px-6 md:pl-[96px] md:pr-6 md:pb-8 desktop:pl-6 desktop:pt-24';

  return (
    <div className={shellClassName}>
      <div className="sky-orb sky-orb-primary" aria-hidden="true" />
      <div className="sky-orb sky-orb-aqua" aria-hidden="true" />

      <NavChrome
        activeTab={activeTab}
        onSelect={setActiveTab}
        hidden={activeSession !== null}
      />

      <main className="relative z-10 mx-auto w-full max-w-[880px]">
        {activeSession ? (
          <SprintScreen session={activeSession} onExit={handleExitSprint} />
        ) : (
          <>
            {activeTab === 'today' && (
              <HomeScreen
                stats={stats}
                loading={loading || startingSprint}
                syncing={syncing}
                error={error}
                onStartSprint={handleStartSprint}
                onTriggerSync={handleTriggerSync}
              />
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
          </>
        )}
      </main>
    </div>
  );
}

export default App;
