import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import '../i18n';
import { AudioButton } from '../components/AudioButton';
import { GlassCard } from '../components/GlassCard';
import { BookIcon, RefreshIcon } from '../components/Icons';
import { NoteDrawer } from '../components/NoteDrawer';
import { useDeviceMode, type DeviceMode } from '../hooks/useDeviceMode';
import { listWords, type WordItem } from '../lib/api';
import { cn } from '../lib/cn';
import { getMemoryStage, MEMORY_STAGES } from '../lib/memoryStages';
import { SPRING_SNAPPY } from '../lib/motion';

export interface WordBankScreenProps {
  initialBox?: number;
  syncing?: boolean;
  syncVersion?: number;
  syncError?: string | null;
  onTriggerSync: () => Promise<void> | void;
  listWordsFn?: typeof listWords;
  deviceMode?: DeviceMode;
}

const SECTION_MAX_WIDTH: Record<DeviceMode, string> = {
  mobile: '',
  tablet: 'max-w-[920px]',
  desktop: 'max-w-[1040px]',
};

const CATEGORY_FILTERS: Array<{ labelKey?: 'common.all'; label?: string; value: string }> = [
  { labelKey: 'common.all', value: '' },
  { label: 'workplace', value: 'workplace' },
  { label: 'developer', value: 'developer' },
  { label: 'daily', value: 'daily' },
  { label: 'general', value: 'general' },
];

export const WORD_BANK_PAGE_SIZE = 24;

export function WordBankScreen({
  initialBox,
  syncing = false,
  syncVersion = 0,
  syncError = null,
  onTriggerSync,
  listWordsFn = listWords,
  deviceMode,
}: WordBankScreenProps) {
  const { t } = useTranslation();
  const detectedMode = useDeviceMode();
  const mode = deviceMode ?? detectedMode;
  const [selectedBox, setSelectedBox] = useState<number | undefined>(initialBox);

  useEffect(() => {
    setSelectedBox(initialBox);
  }, [initialBox]);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [words, setWords] = useState<WordItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const filterGenRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const gen = ++filterGenRef.current;
    setLoading(true);
    setLoadingMore(false);
    setError(null);

    Promise.resolve(
      listWordsFn({
        box: selectedBox,
        category: selectedCategory,
        limit: WORD_BANK_PAGE_SIZE,
      })
    )
      .then((res) => {
        if (cancelled || gen !== filterGenRef.current) {
          return;
        }
        setWords(res.words ?? []);
        setTotal(res.total ?? 0);
      })
      .catch((err) => {
        if (cancelled || gen !== filterGenRef.current) {
          return;
        }
        setWords([]);
        setTotal(0);
        setError(err instanceof Error ? err.message : t('errors.loadWords'));
      })
      .finally(() => {
        if (!cancelled && gen === filterGenRef.current) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [listWordsFn, selectedBox, selectedCategory, syncVersion, t]);

  const handleLoadMore = useCallback(async () => {
    if (loading || loadingMore || words.length >= total) {
      return;
    }
    const gen = filterGenRef.current;
    setLoadingMore(true);
    setError(null);
    try {
      const res = await listWordsFn({
        box: selectedBox,
        category: selectedCategory,
        limit: WORD_BANK_PAGE_SIZE,
        offset: words.length,
      });
      if (gen !== filterGenRef.current) {
        return;
      }
      const incoming = res.words ?? [];
      setWords((prev) => {
        const seen = new Set(prev.map((w) => w.id));
        return [...prev, ...incoming.filter((w) => !seen.has(w.id))];
      });
      setTotal(res.total ?? total);
    } catch (err) {
      if (gen !== filterGenRef.current) {
        return;
      }
      setError(err instanceof Error ? err.message : t('errors.loadMoreWords'));
    } finally {
      if (gen === filterGenRef.current) {
        setLoadingMore(false);
      }
    }
  }, [listWordsFn, loading, loadingMore, selectedBox, selectedCategory, t, total, words.length]);

  const activeError = error ?? syncError;

  return (
    <section
      aria-label={t('wordBank.ariaLabel')}
      className={cn('mx-auto flex w-full flex-col gap-5', SECTION_MAX_WIDTH[mode])}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1 text-xs font-semibold text-[#007AFF]">
            <BookIcon size={14} />
            <span>{t('wordBank.badge')}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
              {t('wordBank.title')}
            </h1>
            <span className="mat-ios-glass rounded-full px-3 py-1 text-xs font-semibold text-[#475569] tabular-nums">
              {t('common.wordsCount', { count: total })}
            </span>
          </div>
        </div>

        <motion.button
          type="button"
          onClick={() => void onTriggerSync()}
          disabled={syncing}
          whileTap={syncing ? undefined : { scale: 0.96 }}
          transition={SPRING_SNAPPY}
          className="mat-ios-glass mat-ios-glass-hover inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-[#007AFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshIcon
            size={16}
            className={cn(syncing && 'animate-spin motion-reduce:animate-none')}
          />
          <span>{syncing ? t('common.syncing') : t('common.syncSheet')}</span>
        </motion.button>
      </header>

      <GlassCard variant="secondary" className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
            {t('wordBank.filterBoxTitle')}
          </span>
          <div
            role="group"
            aria-label={t('wordBank.filterBoxAria')}
            className="flex flex-wrap items-center gap-2"
          >
            <motion.button
              type="button"
              aria-pressed={selectedBox === undefined}
              onClick={() => setSelectedBox(undefined)}
              whileTap={{ scale: 0.94 }}
              transition={SPRING_SNAPPY}
              className={cn(
                'inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-full px-4 text-xs font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]',
                selectedBox === undefined
                  ? 'bg-[#007AFF] text-white shadow-[0_8px_18px_-6px_rgba(0,122,255,0.45)]'
                  : 'mat-ios-glass mat-ios-glass-hover text-[#475569] hover:text-[#0F172A]'
              )}
            >
              {t('common.all')}
            </motion.button>

            {MEMORY_STAGES.map((stage) => {
              const isSelected = selectedBox === stage.box;
              const stageLabel = t(stage.labelKey);
              return (
                <motion.button
                  key={stage.key}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedBox(stage.box)}
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_SNAPPY}
                  className={cn(
                    'inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-semibold tabular-nums transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]',
                    isSelected
                      ? 'bg-[#007AFF] text-white shadow-[0_8px_18px_-6px_rgba(0,122,255,0.45)]'
                      : 'mat-ios-glass mat-ios-glass-hover text-[#475569] hover:text-[#0F172A]'
                  )}
                >
                  <span
                    className={cn(
                      'h-2 w-2 rounded-full',
                      isSelected ? 'bg-white' : stage.dotClass
                    )}
                    aria-hidden="true"
                  />
                  <span>{t('stages.chipFormat', { box: stage.box, label: stageLabel })}</span>
                </motion.button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
            {t('wordBank.filterCategoryTitle')}
          </span>
          <div
            role="group"
            aria-label={t('wordBank.filterCategoryAria')}
            className="flex flex-wrap items-center gap-2"
          >
            {CATEGORY_FILTERS.map((item) => {
              const label = item.labelKey ? t(item.labelKey) : (item.label ?? '');
              const isSelected = selectedCategory === item.value;
              return (
                <motion.button
                  key={label}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedCategory(item.value)}
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_SNAPPY}
                  className={cn(
                    'inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-full px-4 text-xs font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]',
                    isSelected
                      ? 'bg-[#007AFF] text-white shadow-[0_8px_18px_-6px_rgba(0,122,255,0.45)]'
                      : 'mat-ios-glass mat-ios-glass-hover text-[#475569] hover:text-[#0F172A]'
                  )}
                >
                  {label}
                </motion.button>
              );
            })}
          </div>
        </div>
      </GlassCard>

      {activeError ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200/90 bg-rose-50/85 px-4 py-3 text-sm font-medium text-[#E11D48]"
        >
          {activeError}
        </div>
      ) : null}

      {loading && words.length === 0 ? (
        <GlassCard variant="secondary" className="p-6 text-center text-sm text-[#475569]">
          {t('wordBank.loading')}
        </GlassCard>
      ) : !loading && !error && words.length === 0 ? (
        <GlassCard
          variant="secondary"
          className="flex flex-col items-center gap-2 p-6 text-center"
        >
          <p className="text-sm font-semibold text-[#0F172A]">
            {t('wordBank.emptyTitle')}
          </p>
          <p className="text-xs text-[#64748B]">{t('wordBank.emptyHint')}</p>
        </GlassCard>
      ) : (
        <ul
          className={
            mode === 'desktop'
              ? 'grid grid-cols-2 items-start gap-4'
              : 'flex flex-col gap-3.5'
          }
        >
          {words.map((word) => (
            <li key={word.id}>
              <GlassCard variant="secondary" className="flex flex-col gap-3.5 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h2 className="break-words text-lg font-bold tracking-tight text-[#0F172A] sm:text-xl">
                        {word.term}
                      </h2>
                      {word.phonetic ? (
                        <span className="text-sm font-medium text-[#64748B]">
                          {word.phonetic}
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      {(() => {
                        const stage = getMemoryStage(word.box);
                        return (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold',
                              stage.badgeClass
                            )}
                          >
                            <span
                              className={cn('h-1.5 w-1.5 rounded-full', stage.dotClass)}
                              aria-hidden="true"
                            />
                            <span>{t(stage.labelKey)}</span>
                          </span>
                        );
                      })()}
                      {word.cefr_level ? (
                        <span className="rounded-full bg-[#007AFF]/12 px-2.5 py-0.5 text-xs font-bold text-[#007AFF]">
                          {word.cefr_level}
                        </span>
                      ) : null}
                      {word.part_of_speech ? (
                        <span className="rounded-full border border-white/85 bg-white/70 px-2.5 py-0.5 text-xs font-medium text-[#475569]">
                          {word.part_of_speech}
                        </span>
                      ) : null}
                      {word.category ? (
                        <span className="rounded-full border border-white/85 bg-white/70 px-2.5 py-0.5 text-xs font-medium text-[#64748B]">
                          {word.category}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <AudioButton text={word.term} rate={1.0} />
                </div>

                <div className="flex flex-col gap-1.5 rounded-[20px] border border-white/80 bg-white/50 p-3.5 sm:p-4">
                  <p className="text-sm font-semibold text-[#0F172A] sm:text-base">
                    {word.meaning_vi}
                  </p>
                  {word.example_en ? (
                    <p className="text-sm leading-relaxed text-[#475569]">
                      {word.example_en}
                    </p>
                  ) : null}
                </div>

                <NoteDrawer note={word.note_vi} />
              </GlassCard>
            </li>
          ))}
        </ul>
      )}

      {!loading && words.length > 0 && words.length < total ? (
        <div className="flex flex-col items-center gap-2.5 pt-1">
          <p className="text-xs font-medium text-[#475569] tabular-nums">
            {t('wordBank.showingCount', { shown: words.length, total })}
          </p>
          <motion.button
            type="button"
            onClick={() => void handleLoadMore()}
            disabled={loadingMore}
            whileTap={loadingMore ? undefined : { scale: 0.96 }}
            transition={SPRING_SNAPPY}
            className="mat-ios-glass mat-ios-glass-hover inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-full px-6 text-sm font-semibold text-[#007AFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loadingMore ? t('wordBank.loadingMore') : t('wordBank.loadMore')}
          </motion.button>
        </div>
      ) : null}
    </section>
  );
}
