import { describe, expect, it } from 'vitest';
import {
  checkTilesAnswer,
  initTilesState,
  tapBankTile,
  tapTrayTile,
} from './wordTiles';

describe('wordTiles reducer', () => {
  it('initTilesState creates unique tileIds for duplicate strings without mutating input arrays', () => {
    const shuffled = ['the', 'scope', 'the', 'before'];
    const expected = ['before', 'the', 'scope', 'the'];

    const state = initTilesState(shuffled, expected);

    expect(state.bank).toEqual([
      { tileId: 'tile-0', text: 'the' },
      { tileId: 'tile-1', text: 'scope' },
      { tileId: 'tile-2', text: 'the' },
      { tileId: 'tile-3', text: 'before' },
    ]);
    expect(state.tray).toEqual([]);
    expect(state.usedIds).toEqual([]);
    expect(state.expectedTiles).toEqual(expected);
    expect(state.expectedTiles).not.toBe(expected);
  });

  it('tapBankTile moves tile into tray preserving tap order and disables it in bank (handling duplicates via tileId)', () => {
    const initial = initTilesState(
      ['the', 'scope', 'the', 'push back'],
      ['push back', 'the', 'scope', 'the']
    );
    const snapshot = structuredClone(initial);

    const s1 = tapBankTile(initial, 'tile-3'); // "push back"
    expect(initial).toEqual(snapshot); // Pure, non-mutating
    expect(s1.tray).toEqual([{ tileId: 'tile-3', text: 'push back' }]);
    expect(s1.usedIds).toEqual(['tile-3']);

    // Tap first "the" (tile-0) then second "the" (tile-2) independently
    const s2 = tapBankTile(s1, 'tile-0');
    const s3 = tapBankTile(s2, 'tile-1'); // "scope"
    const s4 = tapBankTile(s3, 'tile-2'); // second "the"

    expect(s4.tray).toEqual([
      { tileId: 'tile-3', text: 'push back' },
      { tileId: 'tile-0', text: 'the' },
      { tileId: 'tile-1', text: 'scope' },
      { tileId: 'tile-2', text: 'the' },
    ]);
    expect(s4.usedIds).toEqual(['tile-3', 'tile-0', 'tile-1', 'tile-2']);

    // Tapping an already-used tileId or unknown tileId is a no-op
    expect(tapBankTile(s4, 'tile-0')).toBe(s4);
    expect(tapBankTile(s4, 'tile-999')).toBe(s4);
  });

  it('tapTrayTile removes tile from tray and re-enables it in bank without affecting duplicate sibling', () => {
    let state = initTilesState(
      ['the', 'scope', 'the'],
      ['the', 'scope', 'the']
    );
    state = tapBankTile(state, 'tile-0');
    state = tapBankTile(state, 'tile-1');
    state = tapBankTile(state, 'tile-2');

    const snapshot = structuredClone(state);
    const removed = tapTrayTile(state, 'tile-0');
    expect(state).toEqual(snapshot); // Pure
    expect(removed.tray).toEqual([
      { tileId: 'tile-1', text: 'scope' },
      { tileId: 'tile-2', text: 'the' },
    ]);
    expect(removed.usedIds).toEqual(['tile-1', 'tile-2']);

    // Removing a tile not in tray is a no-op
    expect(tapTrayTile(removed, 'tile-0')).toBe(removed);
    expect(tapTrayTile(removed, 'tile-999')).toBe(removed);

    // Re-tapping re-enabled tile-0 appends it at the end of tray
    const readded = tapBankTile(removed, 'tile-0');
    expect(readded.tray).toEqual([
      { tileId: 'tile-1', text: 'scope' },
      { tileId: 'tile-2', text: 'the' },
      { tileId: 'tile-0', text: 'the' },
    ]);
  });

  it('checkTilesAnswer returns true iff tray strings match expectedTiles in exact order', () => {
    const initial = initTilesState(
      ['before', 'we', 'commit', 'align'],
      ['align', 'before', 'we', 'commit']
    );

    // Incomplete tray -> false
    const partial = tapBankTile(initial, 'tile-3');
    expect(checkTilesAnswer(partial)).toBe(false);

    // Wrong order -> false
    let wrongOrder = tapBankTile(initial, 'tile-0');
    wrongOrder = tapBankTile(wrongOrder, 'tile-1');
    wrongOrder = tapBankTile(wrongOrder, 'tile-2');
    wrongOrder = tapBankTile(wrongOrder, 'tile-3');
    expect(checkTilesAnswer(wrongOrder)).toBe(false);

    // Exact match -> true
    let exact = tapBankTile(initial, 'tile-3'); // align
    exact = tapBankTile(exact, 'tile-0'); // before
    exact = tapBankTile(exact, 'tile-1'); // we
    exact = tapBankTile(exact, 'tile-2'); // commit
    expect(checkTilesAnswer(exact)).toBe(true);
  });
});
