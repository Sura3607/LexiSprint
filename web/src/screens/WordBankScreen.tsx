import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioButton } from '../components/AudioButton';
import { GlassCard } from '../components/GlassCard';
import { BookIcon, RefreshIcon } from '../components/Icons';
import { NoteDrawer } from '../components/NoteDrawer';
import { listWords, type WordItem } from '../lib/api';

export interface WordBankScreenProps {
  syncing?: boolean;
  syncVersion?: number;
  syncError?: string | null;
  onTriggerSync: () => Promise<void> | void;
  listWordsFn?: typeof listWords;
}

const BOX_FILTERS: Array<{ label: string; value: number | undefined }> = [
  { label: 'Tất cả', value: undefined },
  { label: 'B0', value: 0 },
  { label: 'B1', value: 1 },
  { label: 'B2', value: 2 },
  { label: 'B3', value: 3 },
  { label: 'B4', value: 4 },
  { label: 'B5', value: 5 },
];

const CATEGORY_FILTERS: Array<{ label: string; value: string }> = [
  { label: 'Tất cả', value: '' },
  { label: 'workplace', value: 'workplace' },
  { label: 'developer', value: 'developer' },
  { label: 'daily', value: 'daily' },
  { label: 'general', value: 'general' },
];

export function WordBankScreen({
  syncing = false,
  syncVersion = 0,
  syncError = null,
  onTriggerSync,
  listWordsFn = listWords,
}: WordBankScreenProps) {
  const [selectedBox, setSelectedBox] = useState<number | undefined>(undefined);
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
        limit: 100,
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
        setError(
          err instanceof Error ? err.message : 'Không thể tải danh sách từ.'
        );
      })
      .finally(() => {
        if (!cancelled && gen === filterGenRef.current) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [listWordsFn, selectedBox, selectedCategory, syncVersion]);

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
        limit: 100,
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
      setError(
        err instanceof Error ? err.message : 'Không thể tải thêm danh sách từ.'
      );
    } finally {
      if (gen === filterGenRef.current) {
        setLoadingMore(false);
      }
    }
  }, [listWordsFn, loading, loadingMore, selectedBox, selectedCategory, total, words.length]);

  const activeError = error ?? syncError;

  return (
    <section aria-label="Kho từ" className="mx-auto flex w-full max-w-[880px] flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1 text-xs font-semibold text-[#007AFF]">
            <BookIcon size={14} />
            <span>Kho từ</span>
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
              Kho từ vựng
            </h1>
            <span className="mat-ios-glass rounded-full px-3 py-1 text-xs font-semibold text-[#475569] tabular-nums">
              {`${total} từ`}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onTriggerSync()}
          disabled={syncing}
          className="mat-ios-glass spring-btn inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-[#007AFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshIcon
            size={16}
            className={syncing ? 'animate-spin motion-reduce:animate-none' : ''}
          />
          <span>{syncing ? 'Đang đồng bộ...' : 'Sync Google Sheet'}</span>
        </button>
      </header>

      <GlassCard variant="secondary" className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
            Hộp Leitner
          </span>
          <div
            role="group"
            aria-label="Lọc theo hộp Leitner"
            className="flex flex-wrap items-center gap-2"
          >
            {BOX_FILTERS.map((item) => {
              const isSelected = selectedBox === item.value;
              return (
                <button
                  key={item.label}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedBox(item.value)}
                  className={`spring-btn inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-full px-4 text-xs font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] ${
                    isSelected
                      ? 'bg-[#007AFF] text-white shadow-[0_8px_18px_-6px_rgba(0,122,255,0.45)]'
                      : 'mat-ios-glass text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
            Chủ đề
          </span>
          <div
            role="group"
            aria-label="Lọc theo chủ đề"
            className="flex flex-wrap items-center gap-2"
          >
            {CATEGORY_FILTERS.map((item) => {
              const isSelected = selectedCategory === item.value;
              return (
                <button
                  key={item.label}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedCategory(item.value)}
                  className={`spring-btn inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-full px-4 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] ${
                    isSelected
                      ? 'bg-[#007AFF] text-white shadow-[0_8px_18px_-6px_rgba(0,122,255,0.45)]'
                      : 'mat-ios-glass text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                </button>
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
          Đang tải danh sách từ...
        </GlassCard>
      ) : !loading && !error && words.length === 0 ? (
        <GlassCard variant="secondary" className="flex flex-col items-center gap-2 p-6 text-center">
          <p className="text-sm font-semibold text-[#0F172A]">
            Chưa có từ vựng nào phù hợp bộ lọc.
          </p>
          <p className="text-xs text-[#64748B]">
            Thử chọn bộ lọc khác hoặc nhấn Sync Google Sheet để cập nhật kho từ.
          </p>
        </GlassCard>
      ) : (
        <ul className="flex flex-col gap-3.5">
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
                      <span className="rounded-full bg-[#007AFF]/12 px-2.5 py-0.5 text-xs font-bold text-[#007AFF] tabular-nums">
                        {`B${word.box}`}
                      </span>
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
            {`Hiển thị ${words.length}/${total} từ`}
          </p>
          <button
            type="button"
            onClick={() => void handleLoadMore()}
            disabled={loadingMore}
            className="mat-ios-glass spring-btn inline-flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-full px-6 text-sm font-semibold text-[#007AFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loadingMore ? 'Đang tải thêm...' : 'Tải thêm'}
          </button>
        </div>
      ) : null}
    </section>
  );
}
