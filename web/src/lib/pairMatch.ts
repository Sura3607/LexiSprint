import type { PairMatchItem } from './api';

export interface PairBoardState {
  enItems: PairMatchItem[];
  viItems: PairMatchItem[];
  selectedEnId: number | null;
  selectedViId: number | null;
  clearedIds: number[];
  wrongPair: { enId: number; viId: number } | null;
  completed: boolean;
}

export type PairSelectOutcome = 'pending' | 'matched' | 'mismatch';

export interface PairSelectResult {
  state: PairBoardState;
  outcome: PairSelectOutcome;
  matchedWordID?: number;
  wrongWordID?: number;
}

/**
 * Initializes a Fast Pair Matching board with a non-mutating Fisher-Yates
 * shuffle of the Vietnamese column, guaranteeing it differs from `enItems`
 * whenever at least two distinct items exist.
 */
export function initPairBoard(
  pairs: PairMatchItem[],
  rng: () => number = Math.random
): PairBoardState {
  const enItems = [...pairs];
  const viItems = [...pairs];

  for (let i = viItems.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [viItems[i], viItems[j]] = [viItems[j], viItems[i]];
  }

  const hasDistinctIds = new Set(pairs.map((p) => p.word_id)).size >= 2;
  if (
    pairs.length >= 2 &&
    hasDistinctIds &&
    viItems.every((item, idx) => item.word_id === enItems[idx].word_id)
  ) {
    const first = viItems.shift();
    if (first) {
      viItems.push(first);
    }
  }

  return {
    enItems,
    viItems,
    selectedEnId: null,
    selectedViId: null,
    clearedIds: [],
    wrongPair: null,
    completed: pairs.length === 0,
  };
}

/**
 * Pure reducer handling a tile tap on either the English or Vietnamese column.
 */
export function selectPairTile(
  state: PairBoardState,
  side: 'en' | 'vi',
  id: number
): PairSelectResult {
  if (state.completed || state.clearedIds.includes(id)) {
    return { state, outcome: 'pending' };
  }

  const nextEnId = side === 'en' ? id : state.selectedEnId;
  const nextViId = side === 'vi' ? id : state.selectedViId;

  if (nextEnId === null || nextViId === null) {
    return {
      state: {
        ...state,
        selectedEnId: nextEnId,
        selectedViId: nextViId,
        wrongPair: null,
      },
      outcome: 'pending',
    };
  }

  if (nextEnId === nextViId) {
    const nextCleared = [...state.clearedIds, nextEnId];
    return {
      state: {
        ...state,
        selectedEnId: null,
        selectedViId: null,
        clearedIds: nextCleared,
        wrongPair: null,
        completed: nextCleared.length === state.enItems.length,
      },
      outcome: 'matched',
      matchedWordID: nextEnId,
    };
  }

  return {
    state: {
      ...state,
      selectedEnId: null,
      selectedViId: null,
      wrongPair: { enId: nextEnId, viId: nextViId },
    },
    outcome: 'mismatch',
    wrongWordID: nextEnId,
  };
}
