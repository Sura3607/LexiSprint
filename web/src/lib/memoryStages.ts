import type { BoxDistribution } from './api';

export interface MemoryStageMeta {
  box: 0 | 1 | 2 | 3 | 4 | 5;
  key: keyof BoxDistribution;
  labelKey:
    | 'stages.s0.label'
    | 'stages.s1.label'
    | 'stages.s2.label'
    | 'stages.s3.label'
    | 'stages.s4.label'
    | 'stages.s5.label';
  intervalKey:
    | 'stages.s0.interval'
    | 'stages.s1.interval'
    | 'stages.s2.interval'
    | 'stages.s3.interval'
    | 'stages.s4.interval'
    | 'stages.s5.interval';
  descKey:
    | 'stages.s0.desc'
    | 'stages.s1.desc'
    | 'stages.s2.desc'
    | 'stages.s3.desc'
    | 'stages.s4.desc'
    | 'stages.s5.desc';
  /** Gradient classes for vertical column bar fill */
  barGradient: string;
  /** Pill / badge styling */
  badgeClass: string;
  /** Active dot / highlight color */
  dotClass: string;
}

export const MEMORY_STAGES: readonly MemoryStageMeta[] = [
  {
    box: 0,
    key: '0',
    labelKey: 'stages.s0.label',
    intervalKey: 'stages.s0.interval',
    descKey: 'stages.s0.desc',
    barGradient: 'from-slate-300 to-slate-400',
    badgeClass: 'border-slate-200 bg-slate-100/85 text-[#475569]',
    dotClass: 'bg-slate-400',
  },
  {
    box: 1,
    key: '1',
    labelKey: 'stages.s1.label',
    intervalKey: 'stages.s1.interval',
    descKey: 'stages.s1.desc',
    barGradient: 'from-sky-300 to-sky-500',
    badgeClass: 'border-sky-200 bg-sky-50/90 text-[#0284C7]',
    dotClass: 'bg-sky-400',
  },
  {
    box: 2,
    key: '2',
    labelKey: 'stages.s2.label',
    intervalKey: 'stages.s2.interval',
    descKey: 'stages.s2.desc',
    barGradient: 'from-[#38BDF8] to-[#007AFF]',
    badgeClass: 'border-blue-200 bg-blue-50/90 text-[#007AFF]',
    dotClass: 'bg-[#007AFF]',
  },
  {
    box: 3,
    key: '3',
    labelKey: 'stages.s3.label',
    intervalKey: 'stages.s3.interval',
    descKey: 'stages.s3.desc',
    barGradient: 'from-cyan-400 to-teal-500',
    badgeClass: 'border-teal-200 bg-teal-50/90 text-[#0F766E]',
    dotClass: 'bg-teal-500',
  },
  {
    box: 4,
    key: '4',
    labelKey: 'stages.s4.label',
    intervalKey: 'stages.s4.interval',
    descKey: 'stages.s4.desc',
    barGradient: 'from-emerald-400 to-emerald-500',
    badgeClass: 'border-emerald-200 bg-emerald-50/90 text-[#059669]',
    dotClass: 'bg-emerald-500',
  },
  {
    box: 5,
    key: '5',
    labelKey: 'stages.s5.label',
    intervalKey: 'stages.s5.interval',
    descKey: 'stages.s5.desc',
    barGradient: 'from-amber-400 to-orange-400',
    badgeClass: 'border-amber-200 bg-amber-50/90 text-[#B45309]',
    dotClass: 'bg-amber-400',
  },
] as const;

export function getMemoryStage(box: number): MemoryStageMeta {
  const clamped = Math.max(0, Math.min(5, Math.round(box)));
  return MEMORY_STAGES[clamped] ?? MEMORY_STAGES[0];
}
