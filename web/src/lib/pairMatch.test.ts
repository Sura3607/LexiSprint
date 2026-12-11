import { describe, expect, it } from 'vitest';
import type { PairMatchItem } from './api';
import { initPairBoard, selectPairTile } from './pairMatch';

const samplePairs: PairMatchItem[] = [
  { word_id: 1, term: 'align on', meaning_vi: 'thống nhất về' },
  { word_id: 2, term: 'mitigate', meaning_vi: 'giảm thiểu' },
  { word_id: 3, term: 'bottleneck', meaning_vi: 'nút thắt cổ chai' },
  { word_id: 4, term: 'trade-off', meaning_vi: 'sự đánh đổi' },
];

describe('pairMatch reducer', () => {
  it('initPairBoard keeps enItems in order and shuffles viItems to differ from enItems without mutating input', () => {
    const inputCopy = samplePairs.map((p) => ({ ...p }));
    // Degenerate rng that would leave Fisher-Yates in original order
    const board = initPairBoard(inputCopy, () => 0.999);

    expect(inputCopy).toEqual(samplePairs);
    expect(board.enItems.map((p) => p.word_id)).toEqual([1, 2, 3, 4]);
    expect(board.viItems).toHaveLength(4);
    expect(board.viItems.map((p) => p.word_id).sort()).toEqual([1, 2, 3, 4]);
    expect(board.viItems.map((p) => p.word_id)).not.toEqual([1, 2, 3, 4]);
    expect(board.selectedEnId).toBeNull();
    expect(board.selectedViId).toBeNull();
    expect(board.clearedIds).toEqual([]);
    expect(board.wrongPair).toBeNull();
    expect(board.completed).toBe(false);
  });

  it('tapping EN then matching VI returns outcome: matched and adds word_id to clearedIds', () => {
    const initial = initPairBoard(samplePairs, () => 0.5);
    const snapshot = structuredClone(initial);

    const step1 = selectPairTile(initial, 'en', 2);
    expect(initial).toEqual(snapshot); // Pure, never mutates input
    expect(step1.outcome).toBe('pending');
    expect(step1.state.selectedEnId).toBe(2);
    expect(step1.state.selectedViId).toBeNull();

    const step2 = selectPairTile(step1.state, 'vi', 2);
    expect(step2.outcome).toBe('matched');
    expect(step2.matchedWordID).toBe(2);
    expect(step2.wrongWordID).toBeUndefined();
    expect(step2.state.clearedIds).toEqual([2]);
    expect(step2.state.selectedEnId).toBeNull();
    expect(step2.state.selectedViId).toBeNull();
    expect(step2.state.wrongPair).toBeNull();
    expect(step2.state.completed).toBe(false);
  });

  it('tapping EN then non-matching VI returns outcome: mismatch, sets wrongPair, and records wrongWordID without clearing either tile', () => {
    const initial = initPairBoard(samplePairs, () => 0.5);

    const step1 = selectPairTile(initial, 'en', 1);
    const step2 = selectPairTile(step1.state, 'vi', 3);

    expect(step2.outcome).toBe('mismatch');
    expect(step2.wrongWordID).toBe(1);
    expect(step2.matchedWordID).toBeUndefined();
    expect(step2.state.wrongPair).toEqual({ enId: 1, viId: 3 });
    expect(step2.state.clearedIds).toEqual([]);
    expect(step2.state.selectedEnId).toBeNull();
    expect(step2.state.selectedViId).toBeNull();

    // Starting a new selection clears wrongPair
    const step3 = selectPairTile(step2.state, 'en', 4);
    expect(step3.outcome).toBe('pending');
    expect(step3.state.wrongPair).toBeNull();
    expect(step3.state.selectedEnId).toBe(4);
  });

  it('tapping a second EN or VI tile replaces the active selection cleanly', () => {
    const initial = initPairBoard(samplePairs, () => 0.5);

    const step1 = selectPairTile(initial, 'en', 1);
    const step2 = selectPairTile(step1.state, 'en', 4);

    expect(step2.outcome).toBe('pending');
    expect(step2.state.selectedEnId).toBe(4);
    expect(step2.state.selectedViId).toBeNull();

    const step3 = selectPairTile(step2.state, 'vi', 4);
    expect(step3.outcome).toBe('matched');
    expect(step3.matchedWordID).toBe(4);
    expect(step3.state.clearedIds).toEqual([4]);

    // Also verify replacing active VI selection before tapping EN
    const v1 = selectPairTile(step3.state, 'vi', 2);
    const v2 = selectPairTile(v1.state, 'vi', 3);
    expect(v2.outcome).toBe('pending');
    expect(v2.state.selectedViId).toBe(3);

    const v3 = selectPairTile(v2.state, 'en', 3);
    expect(v3.outcome).toBe('matched');
    expect(v3.matchedWordID).toBe(3);
    expect(v3.state.clearedIds).toEqual([4, 3]);
  });

  it('clearing all 4 pairs sets completed: true and ignores subsequent taps on cleared tiles', () => {
    let state = initPairBoard(samplePairs, () => 0.5);

    for (const pair of samplePairs) {
      const r1 = selectPairTile(state, 'en', pair.word_id);
      const r2 = selectPairTile(r1.state, 'vi', pair.word_id);
      expect(r2.outcome).toBe('matched');
      state = r2.state;
    }

    expect(state.clearedIds).toEqual([1, 2, 3, 4]);
    expect(state.completed).toBe(true);

    // Tapping cleared tiles or completed board returns pending without changing state
    const afterComplete = selectPairTile(state, 'en', 1);
    expect(afterComplete.outcome).toBe('pending');
    expect(afterComplete.state).toBe(state);
  });

  it('ignores taps on an already-cleared tile mid-board', () => {
    const initial = initPairBoard(samplePairs, () => 0.5);
    const r1 = selectPairTile(initial, 'en', 1);
    const r2 = selectPairTile(r1.state, 'vi', 1);
    expect(r2.state.clearedIds).toEqual([1]);

    const ignored = selectPairTile(r2.state, 'en', 1);
    expect(ignored.outcome).toBe('pending');
    expect(ignored.state).toBe(r2.state);
  });
});
