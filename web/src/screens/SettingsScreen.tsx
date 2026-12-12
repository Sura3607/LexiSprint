import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { GlassCard } from '../components/GlassCard';
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  LinkIcon,
  LogOutIcon,
  RefreshIcon,
  SparklesIcon,
} from '../components/Icons';
import {
  ApiError,
  getSettings,
  updateSettings,
  type AuthMode,
  type LastSyncInfo,
  type UserProfile,
} from '../lib/api';
import { SPRING_SNAPPY } from '../lib/motion';
import {
  downloadTemplateCSV,
  GEMINI_PROMPT_TEMPLATE,
} from '../lib/sheetTemplate';

export interface SettingsScreenProps {
  authMode: AuthMode;
  user: UserProfile | null;
  syncing: boolean;
  onTriggerSync: () => Promise<void>;
  onLogout: () => Promise<void>;
  onSettingsUpdated?: (sheetUrl: string, sheetTab: string) => void;
}

export function SettingsScreen({
  authMode,
  user,
  syncing,
  onTriggerSync,
  onLogout,
  onSettingsUpdated,
}: SettingsScreenProps) {
  const { t } = useTranslation();
  const [sheetUrl, setSheetUrl] = useState(user?.sheet_url ?? '');
  const [sheetTab, setSheetTab] = useState(user?.sheet_tab || 'Inbox');
  const [lastSync, setLastSync] = useState<LastSyncInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getSettings()
      .then((res) => {
        if (cancelled) return;
        setSheetUrl(res.sheet_url ?? '');
        setSheetTab(res.sheet_tab || 'Inbox');
        setLastSync(res.last_sync ?? null);
      })
      .catch(() => {
        // Keep initial user props if settings fetch fails.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveAndSync = useCallback(
    async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      setSaving(true);
      setStatusMessage(null);
      setErrorMessage(null);
      try {
        const trimmedUrl = sheetUrl.trim();
        const trimmedTab = sheetTab.trim() || 'Inbox';
        const updated = await updateSettings(trimmedUrl, trimmedTab);
        setSheetUrl(updated.sheet_url);
        setSheetTab(updated.sheet_tab);
        onSettingsUpdated?.(updated.sheet_url, updated.sheet_tab);

        if (trimmedUrl !== '') {
          await onTriggerSync();
          setStatusMessage(t('settings.savedSuccess'));
        } else {
          setStatusMessage(t('settings.savedOnlySuccess'));
        }
      } catch (err) {
        if (err instanceof ApiError) {
          setErrorMessage(err.message);
        } else {
          setErrorMessage(
            err instanceof Error ? err.message : t('settings.saveError')
          );
        }
      } finally {
        setSaving(false);
      }
    },
    [onSettingsUpdated, onTriggerSync, sheetTab, sheetUrl, t]
  );

  const handleCopyPrompt = useCallback(async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(GEMINI_PROMPT_TEMPLATE);
      }
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2500);
    }
  }, []);

  const handleLogoutClick = useCallback(async () => {
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  }, [onLogout]);

  const busy = saving || syncing;
  const initials = (user?.name || user?.email || 'L').slice(0, 1).toUpperCase();

  return (
    <section
      aria-label={t('settings.ariaLabel')}
      className="flex flex-col gap-5"
    >
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <span className="inline-flex rounded-full border border-white/80 bg-white/65 px-3 py-1 text-xs font-semibold text-[#007AFF]">
            {t('settings.badge')}
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
            {t('settings.title')}
          </h1>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left column: Account + Sheet Link Form */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          {/* Account Card */}
          <GlassCard className="p-5 sm:p-6">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-[#475569]">
              {t('settings.accountTitle')}
            </h2>

            <div className="mt-4 flex items-center gap-3.5">
              {user?.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={user.name || user.email}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-full border border-white/80 object-cover shadow-sm"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#007AFF]/15 text-lg font-bold text-[#007AFF]"
                >
                  {initials}
                </div>
              )}

              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-semibold text-[#0F172A]">
                  {user?.name || 'LexiSprint'}
                </p>
                <p className="truncate text-xs text-[#475569]">
                  {user?.email || 'local@lexisprint'}
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3">
              {authMode === 'google' ? (
                <motion.button
                  type="button"
                  disabled={loggingOut}
                  onClick={() => void handleLogoutClick()}
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_SNAPPY}
                  className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-rose-200/80 bg-rose-50/75 px-4 text-sm font-semibold text-[#E11D48] transition-colors hover:bg-rose-100/80 disabled:opacity-60"
                >
                  <LogOutIcon size={16} />
                  <span>
                    {loggingOut ? t('settings.loggingOut') : t('settings.logout')}
                  </span>
                </motion.button>
              ) : (
                <span className="inline-flex rounded-full border border-sky-200/80 bg-sky-50/80 px-3 py-1 text-xs font-semibold text-[#0284C7]">
                  {t('settings.localModeBadge')}
                </span>
              )}
            </div>
          </GlassCard>

          {/* Google Sheet Source Card */}
          <GlassCard variant="hero" className="p-5 sm:p-6">
            <div className="flex items-center gap-2 text-[#007AFF]">
              <LinkIcon size={18} />
              <h2 className="text-base font-bold text-[#0F172A]">
                {t('settings.sheetTitle')}
              </h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
              {t('settings.sheetDesc')}
            </p>

            <form
              onSubmit={(e) => void handleSaveAndSync(e)}
              className="mt-4 flex flex-col gap-3.5"
            >
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="settings-sheet-url"
                  className="text-xs font-semibold uppercase tracking-wide text-[#475569]"
                >
                  {t('settings.sheetUrlLabel')}
                </label>
                <input
                  id="settings-sheet-url"
                  type="url"
                  value={sheetUrl}
                  onChange={(e) => setSheetUrl(e.target.value)}
                  placeholder={t('settings.sheetUrlPlaceholder')}
                  className="min-h-[48px] w-full rounded-2xl border border-white/85 bg-white/80 px-4 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#007AFF] focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="settings-sheet-tab"
                  className="text-xs font-semibold uppercase tracking-wide text-[#475569]"
                >
                  {t('settings.sheetTabLabel')}
                </label>
                <input
                  id="settings-sheet-tab"
                  type="text"
                  value={sheetTab}
                  onChange={(e) => setSheetTab(e.target.value)}
                  placeholder={t('settings.sheetTabPlaceholder')}
                  className="min-h-[48px] w-full rounded-2xl border border-white/85 bg-white/80 px-4 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#007AFF] focus:outline-none"
                />
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-200/90 bg-rose-50/85 px-4 py-2.5 text-xs font-medium text-[#E11D48]"
                >
                  {errorMessage}
                </div>
              )}

              {statusMessage && (
                <div
                  role="status"
                  className="rounded-2xl border border-emerald-200/90 bg-emerald-50/85 px-4 py-2.5 text-xs font-medium text-[#059669]"
                >
                  {statusMessage}
                </div>
              )}

              <motion.button
                type="submit"
                disabled={busy}
                whileTap={{ scale: 0.96 }}
                transition={SPRING_SNAPPY}
                className="cta-pill inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold disabled:opacity-60"
              >
                <RefreshIcon
                  size={16}
                  className={busy ? 'animate-spin' : undefined}
                />
                <span>
                  {saving
                    ? t('settings.saving')
                    : syncing
                      ? t('common.syncing')
                      : t('settings.saveAndSync')}
                </span>
              </motion.button>
            </form>

            {lastSync && (
              <p className="mt-3 text-xs text-[#64748B]">
                {t('progress.lastStatus')}: <strong>{lastSync.status}</strong> ·{' '}
                +{lastSync.rows_inserted} / ~{lastSync.rows_updated}
              </p>
            )}
          </GlassCard>
        </div>

        {/* Right column: 4-step Setup Guide */}
        <GlassCard className="p-5 sm:p-6 lg:col-span-7">
          <div className="flex items-center gap-2 text-[#007AFF]">
            <SparklesIcon size={18} />
            <h2 className="text-base font-bold text-[#0F172A]">
              {t('settings.guideTitle')}
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#475569]">
            {t('settings.guideSubtitle')}
          </p>

          <ol className="mt-4 flex flex-col gap-3.5">
            {/* Step 1: Download template */}
            <li className="rounded-2xl border border-white/80 bg-white/60 p-4">
              <p className="text-sm font-semibold text-[#0F172A]">
                {t('settings.step1Title')}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                {t('settings.step1Desc')}
              </p>
              <motion.button
                type="button"
                onClick={downloadTemplateCSV}
                whileTap={{ scale: 0.96 }}
                transition={SPRING_SNAPPY}
                className="mt-3 inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full border border-sky-200/90 bg-sky-50/90 px-4 text-xs font-semibold text-[#007AFF] transition-colors hover:bg-sky-100/80"
              >
                <DownloadIcon size={15} />
                <span>{t('settings.downloadTemplate')}</span>
              </motion.button>
            </li>

            {/* Step 2: Setup Gemini */}
            <li className="rounded-2xl border border-white/80 bg-white/60 p-4">
              <p className="text-sm font-semibold text-[#0F172A]">
                {t('settings.step2Title')}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                {t('settings.step2Desc')}
              </p>
              <motion.button
                type="button"
                onClick={() => void handleCopyPrompt()}
                whileTap={{ scale: 0.96 }}
                transition={SPRING_SNAPPY}
                className="mt-3 inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full border border-indigo-200/90 bg-indigo-50/90 px-4 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100/80"
              >
                {copiedPrompt ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
                <span>
                  {copiedPrompt
                    ? t('settings.copiedPrompt')
                    : t('settings.copyPrompt')}
                </span>
              </motion.button>
            </li>

            {/* Step 3: Read-only sharing */}
            <li className="rounded-2xl border border-white/80 bg-white/60 p-4">
              <p className="text-sm font-semibold text-[#0F172A]">
                {t('settings.step3Title')}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                {t('settings.step3Desc')}
              </p>
            </li>

            {/* Step 4: Paste link */}
            <li className="rounded-2xl border border-white/80 bg-white/60 p-4">
              <p className="text-sm font-semibold text-[#0F172A]">
                {t('settings.step4Title')}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                {t('settings.step4Desc')}
              </p>
            </li>
          </ol>
        </GlassCard>
      </div>
    </section>
  );
}
