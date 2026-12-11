import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import './i18n';
import { GlassCard } from './components/GlassCard';
import { NavChrome, type NavTab } from './components/NavChrome';
import { useDeviceMode, type DeviceMode } from './hooks/useDeviceMode';
import { cn } from './lib/cn';
import {
  ApiError,
  clearStoredAuthToken,
  getStatsSummary,
  getStoredAuthToken,
  setStoredAuthToken,
  startSession,
  triggerSync,
  type SessionStartResponse,
  type StatsSummary,
} from './lib/api';
import { SPRING_SNAPPY, screenVariants } from './lib/motion';
import { HomeScreen } from './screens/HomeScreen';
import { ProgressScreen } from './screens/ProgressScreen';
import { SprintScreen } from './screens/SprintScreen';
import { WordBankScreen } from './screens/WordBankScreen';

const SHELL_CHROME_PADDING_BY_MODE: Record<DeviceMode, string> = {
  mobile: 'px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[calc(6rem+env(safe-area-inset-bottom))]',
  tablet: 'pl-[96px] pr-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-8',
  desktop: 'px-6 pt-24 pb-8',
};

const MAIN_MAX_WIDTH_BY_MODE: Record<DeviceMode, string> = {
  mobile: '',
  tablet: 'max-w-[920px]',
  desktop: 'max-w-[1040px]',
};

export function App() {
  const { t } = useTranslation();
  const deviceMode = useDeviceMode();
  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [wordBankInitialBox, setWordBankInitialBox] = useState<number | undefined>(
    undefined
  );
  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);
  const [startingSprint, setStartingSprint] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [authPasscode, setAuthPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<SessionStartResponse | null>(
    null
  );

  const handleUnauthorized = useCallback(() => {
    const hadToken = getStoredAuthToken() !== '';
    clearStoredAuthToken();
    setAuthRequired(true);
    setError(null);
    setAuthError(hadToken ? t('auth.invalidError') : null);
  }, [t]);

  const loadStats = useCallback(
    async (signal?: { cancelled: boolean }) => {
      try {
        const summary = await getStatsSummary();
        if (!signal?.cancelled) {
          setStats(summary);
          setAuthRequired(false);
          setAuthError(null);
          setError(null);
        }
      } catch (err) {
        if (!signal?.cancelled) {
          if (err instanceof ApiError && err.status === 401) {
            handleUnauthorized();
            return;
          }
          setError(err instanceof Error ? err.message : t('errors.loadStats'));
        }
      } finally {
        if (!signal?.cancelled) {
          setLoading(false);
        }
      }
    },
    [handleUnauthorized, t]
  );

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
      setSyncVersion((prev) => prev + 1);
      await loadStats();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : t('errors.syncFailed'));
      void getStatsSummary().then(setStats).catch(() => undefined);
    } finally {
      setSyncing(false);
    }
  }, [handleUnauthorized, loadStats, t]);

  const handleStartSprint = useCallback(async () => {
    setStartingSprint(true);
    setError(null);
    try {
      const session = await startSession(true);
      setActiveSession(session);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : t('errors.startSprint'));
    } finally {
      setStartingSprint(false);
    }
  }, [handleUnauthorized, t]);

  const handleUnlockSubmit = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const trimmed = authPasscode.trim();
      if (!trimmed) {
        setAuthError(t('auth.emptyError'));
        return;
      }
      setStoredAuthToken(trimmed);
      setAuthPasscode('');
      setAuthError(null);
      setAuthRequired(false);
      setLoading(true);
      void loadStats();
    },
    [authPasscode, loadStats, t]
  );

  const handleExitSprint = useCallback(() => {
    setActiveSession(null);
    void loadStats();
  }, [loadStats]);

  const handleInspectStage = useCallback((box: number) => {
    setWordBankInitialBox(box);
    setActiveTab('words');
  }, []);

  const handleSelectNavTab = useCallback((tab: NavTab) => {
    if (tab === 'words') {
      setWordBankInitialBox(undefined);
    }
    setActiveTab(tab);
  }, []);

  const isChromeHidden = activeSession !== null || authRequired;
  const shellClassName = cn(
    'sky-shell min-h-dvh',
    isChromeHidden
      ? 'px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6'
      : SHELL_CHROME_PADDING_BY_MODE[deviceMode]
  );
  const mainClassName = cn(
    'relative z-10 mx-auto w-full',
    MAIN_MAX_WIDTH_BY_MODE[deviceMode]
  );

  const stageKey = activeSession
    ? `sprint-${activeSession.session_id}`
    : authRequired
      ? 'auth'
      : `tab-${activeTab}`;

  return (
    <MotionConfig reducedMotion="user">
      <div className={shellClassName}>
        <div className="sky-orb sky-orb-primary" aria-hidden="true" />
        <div className="sky-orb sky-orb-aqua" aria-hidden="true" />

        <NavChrome
          activeTab={activeTab}
          onSelect={handleSelectNavTab}
          hidden={isChromeHidden}
          deviceMode={deviceMode}
        />

        <main className={mainClassName}>
          <motion.div
            key={stageKey}
            variants={screenVariants}
            initial="initial"
            animate="animate"
          >
              {activeSession ? (
                <SprintScreen session={activeSession} onExit={handleExitSprint} />
              ) : authRequired ? (
                <section
                  aria-label={t('auth.ariaLabel')}
                  className="mx-auto flex w-full max-w-[440px] flex-col gap-5 pt-4 sm:pt-10"
                >
                  <header className="text-center">
                    <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                      {t('brand.name')}
                    </h1>
                    <p className="mt-1 text-sm text-[#475569]">
                      {t('auth.subtitle')}
                    </p>
                  </header>

                  <GlassCard variant="hero" className="p-6 sm:p-8">
                    <form onSubmit={handleUnlockSubmit} className="flex flex-col gap-4">
                      <div className="flex flex-col gap-2">
                        <label
                          htmlFor="lexisprint-passcode"
                          className="text-xs font-semibold uppercase tracking-wide text-[#475569]"
                        >
                          {t('auth.label')}
                        </label>
                        <input
                          id="lexisprint-passcode"
                          type="password"
                          value={authPasscode}
                          onChange={(e) => setAuthPasscode(e.target.value)}
                          autoComplete="current-password"
                          placeholder={t('auth.placeholder')}
                          className="min-h-[48px] w-full rounded-2xl border border-white/85 bg-white/75 px-4 text-base text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#007AFF] focus:outline-none"
                        />
                      </div>

                      {authError && (
                        <div
                          role="alert"
                          className="rounded-2xl border border-rose-200/90 bg-rose-50/85 px-4 py-2.5 text-xs font-medium text-[#E11D48]"
                        >
                          {authError}
                        </div>
                      )}

                      <motion.button
                        type="submit"
                        whileTap={{ scale: 0.96 }}
                        transition={SPRING_SNAPPY}
                        className="cta-pill inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center rounded-full px-6 text-base font-semibold"
                      >
                        {t('auth.submit')}
                      </motion.button>
                    </form>
                  </GlassCard>
                </section>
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
                      onInspectStage={handleInspectStage}
                    />
                  )}

                  {activeTab === 'words' && (
                    <WordBankScreen
                      initialBox={wordBankInitialBox}
                      syncing={syncing}
                      syncVersion={syncVersion}
                      syncError={error}
                      onTriggerSync={handleTriggerSync}
                    />
                  )}

                  {activeTab === 'progress' && (
                    <ProgressScreen
                      stats={stats}
                      loading={loading}
                      syncing={syncing}
                      error={error}
                      onTriggerSync={handleTriggerSync}
                      onInspectStage={handleInspectStage}
                    />
                  )}
                </>
              )}
          </motion.div>
        </main>
      </div>
    </MotionConfig>
  );
}

export default App;
