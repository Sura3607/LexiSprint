export interface TileItem {
  tileId: string;
  text: string;
}

export interface WordTilesState {
  bank: TileItem[];
  tray: TileItem[];
  usedIds: string[];
  expectedTiles: string[];
}

/**
 * Initializes the Round 4 Word Tiles state with unique `tileId` values
 * (`tile-0`, `tile-1`, ...) so duplicate tile strings work independently.
 */
export function initTilesState(
  shuffledTiles: string[],
  expectedTiles: string[]
): WordTilesState {
  return {
    bank: shuffledTiles.map((text, index) => ({
      tileId: `tile-${index}`,
      text,
    })),
    tray: [],
    usedIds: [],
    expectedTiles: [...expectedTiles],
  };
}

/**
 * Pure reducer moving a bank tile into the answer tray in tap order.
 * No-ops when the tileId is already used or does not exist in `bank`.
 */
export function tapBankTile(
  state: WordTilesState,
  tileId: string
): WordTilesState {
  if (state.usedIds.includes(tileId)) {
    return state;
  }

  const tile = state.bank.find((item) => item.tileId === tileId);
  if (!tile) {
    return state;
  }

  return {
    ...state,
    tray: [...state.tray, tile],
    usedIds: [...state.usedIds, tileId],
  };
}

/**
 * Pure reducer removing a tile from the answer tray and re-enabling it in `bank`.
 * No-ops when the tileId is not currently in `tray`.
 */
export function tapTrayTile(
  state: WordTilesState,
  tileId: string
): WordTilesState {
  if (!state.tray.some((item) => item.tileId === tileId)) {
    return state;
  }

  return {
    ...state,
    tray: state.tray.filter((item) => item.tileId !== tileId),
    usedIds: state.usedIds.filter((id) => id !== tileId),
  };
}

/**
 * Returns `true` iff the tray strings match `expectedTiles` in exact order.
 */
export function checkTilesAnswer(state: WordTilesState): boolean {
  if (state.tray.length !== state.expectedTiles.length) {
    return false;
  }
  return state.tray.every(
    (item, index) => item.text === state.expectedTiles[index]
  );
}
