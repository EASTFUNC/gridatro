import {
  type CellState,
  type ClearedCellInfo,
  type Grid,
  type GridCoord,
  GRID_SIZE,
  type HandSlot,
  type Piece,
  type PlacementOutcome,
  type PlacementPreview,
} from './types';

const EMPTY_CELL: CellState = { kind: 'empty' };

export function createEmptyGrid(): Grid {
  const grid: Grid = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    const row: CellState[] = [];
    for (let c = 0; c < GRID_SIZE; c++) {
      row.push(EMPTY_CELL);
    }
    grid.push(row);
  }
  return grid;
}

export function cloneGrid(grid: Grid): Grid {
  return grid.map((row) => row.map((cell) => ({ ...cell })));
}

export function isInsideGrid(row: number, col: number): boolean {
  return row >= 0 && row < GRID_SIZE && col >= 0 && col < GRID_SIZE;
}

export function isCellOccupied(cell: CellState): boolean {
  return cell.kind !== 'empty';
}

export function isCornerCoord(row: number, col: number): boolean {
  return (
    (row === 0 || row === GRID_SIZE - 1) && (col === 0 || col === GRID_SIZE - 1)
  );
}

export function canPlacePiece(
  grid: Grid,
  piece: Piece,
  anchorRow: number,
  anchorCol: number
): boolean {
  for (const offset of piece.cells) {
    const r = anchorRow + offset.row;
    const c = anchorCol + offset.col;
    if (!isInsideGrid(r, c)) {
      return false;
    }
    if (isCellOccupied(grid[r][c])) {
      return false;
    }
  }
  return true;
}

export function previewPlacement(
  grid: Grid,
  piece: Piece,
  anchorRow: number,
  anchorCol: number
): PlacementPreview {
  if (!canPlacePiece(grid, piece, anchorRow, anchorCol)) {
    return {
      valid: false,
      anchorRow,
      anchorCol,
      cells: [],
      clearedRows: [],
      clearedCols: [],
      totalLinesCleared: 0,
    };
  }

  const placedCells: GridCoord[] = piece.cells.map((offset) => ({
    row: anchorRow + offset.row,
    col: anchorCol + offset.col,
  }));

  const placedLookup = new Set<number>(
    placedCells.map((coord) => coord.row * GRID_SIZE + coord.col)
  );

  const willBeOccupied = (r: number, c: number): boolean =>
    isCellOccupied(grid[r][c]) || placedLookup.has(r * GRID_SIZE + c);

  const clearedRows: number[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    let full = true;
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!willBeOccupied(r, c)) {
        full = false;
        break;
      }
    }
    if (full) {
      clearedRows.push(r);
    }
  }

  const clearedCols: number[] = [];
  for (let c = 0; c < GRID_SIZE; c++) {
    let full = true;
    for (let r = 0; r < GRID_SIZE; r++) {
      if (!willBeOccupied(r, c)) {
        full = false;
        break;
      }
    }
    if (full) {
      clearedCols.push(c);
    }
  }

  return {
    valid: true,
    anchorRow,
    anchorCol,
    cells: placedCells,
    clearedRows,
    clearedCols,
    totalLinesCleared: clearedRows.length + clearedCols.length,
  };
}

export function applyPlacement(
  grid: Grid,
  piece: Piece,
  anchorRow: number,
  anchorCol: number
): PlacementOutcome {
  const preview = previewPlacement(grid, piece, anchorRow, anchorCol);
  if (!preview.valid) {
    throw new Error(
      `Invalid placement for piece ${piece.shapeId} at (${anchorRow}, ${anchorCol})`
    );
  }

  const nextGrid = cloneGrid(grid);
  let cornersPlaced = 0;

  for (const coord of preview.cells) {
    nextGrid[coord.row][coord.col] = { kind: 'filled', color: piece.color };
    if (isCornerCoord(coord.row, coord.col)) {
      cornersPlaced++;
    }
  }

  const clearCoordSet = new Set<number>();
  for (const r of preview.clearedRows) {
    for (let c = 0; c < GRID_SIZE; c++) {
      clearCoordSet.add(r * GRID_SIZE + c);
    }
  }
  for (const c of preview.clearedCols) {
    for (let r = 0; r < GRID_SIZE; r++) {
      clearCoordSet.add(r * GRID_SIZE + c);
    }
  }

  const clearedCells: ClearedCellInfo[] = [];
  let stonesBroken = 0;

  for (const key of clearCoordSet) {
    const r = Math.floor(key / GRID_SIZE);
    const c = key % GRID_SIZE;
    const cell = nextGrid[r][c];
    if (cell.kind === 'filled') {
      clearedCells.push({ row: r, col: c, color: cell.color });
    } else if (cell.kind === 'stone') {
      clearedCells.push({ row: r, col: c, color: 'stone' });
      stonesBroken++;
    }
    nextGrid[r][c] = EMPTY_CELL;
  }

  return {
    grid: nextGrid,
    piece,
    anchorRow,
    anchorCol,
    placedCells: preview.cells,
    clearedRows: preview.clearedRows,
    clearedCols: preview.clearedCols,
    clearedCells,
    totalLinesCleared: preview.totalLinesCleared,
    stonesBroken,
    emptyCellCountAfter: countEmptyCells(nextGrid),
    cornersPlaced,
  };
}

export function countEmptyCells(grid: Grid): number {
  let empty = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!isCellOccupied(grid[r][c])) {
        empty++;
      }
    }
  }
  return empty;
}

export function getValidPlacementsForPiece(
  grid: Grid,
  piece: Piece
): GridCoord[] {
  const valid: GridCoord[] = [];
  const maxRow = GRID_SIZE - piece.height;
  const maxCol = GRID_SIZE - piece.width;

  for (let r = 0; r <= maxRow; r++) {
    for (let c = 0; c <= maxCol; c++) {
      if (canPlacePiece(grid, piece, r, c)) {
        valid.push({ row: r, col: c });
      }
    }
  }
  return valid;
}

export function canPieceFitAnywhere(grid: Grid, piece: Piece): boolean {
  const maxRow = GRID_SIZE - piece.height;
  const maxCol = GRID_SIZE - piece.width;

  for (let r = 0; r <= maxRow; r++) {
    for (let c = 0; c <= maxCol; c++) {
      if (canPlacePiece(grid, piece, r, c)) {
        return true;
      }
    }
  }
  return false;
}

export function hasAnyValidMove(
  grid: Grid,
  hand: readonly HandSlot[]
): boolean {
  for (const slot of hand) {
    if (slot !== null && canPieceFitAnywhere(grid, slot)) {
      return true;
    }
  }
  return false;
}

export function isHandEmpty(hand: readonly HandSlot[]): boolean {
  return hand.every((slot) => slot === null);
}

/**
 * Finds rows & columns that are 7/8 occupied (just 1 block away from clearing!)
 * so the renderer can show subtle golden "near-clear" whisper pips on the board rim.
 */
export function findNearClearLines(grid: Grid): {
  readonly nearRows: readonly number[];
  readonly nearCols: readonly number[];
} {
  const nearRows: number[] = [];
  const nearCols: number[] = [];

  for (let r = 0; r < GRID_SIZE; r++) {
    let filled = 0;
    for (let c = 0; c < GRID_SIZE; c++) {
      if (isCellOccupied(grid[r][c])) filled++;
    }
    if (filled === GRID_SIZE - 1) nearRows.push(r);
  }

  for (let c = 0; c < GRID_SIZE; c++) {
    let filled = 0;
    for (let r = 0; r < GRID_SIZE; r++) {
      if (isCellOccupied(grid[r][c])) filled++;
    }
    if (filled === GRID_SIZE - 1) nearCols.push(c);
  }

  return { nearRows, nearCols };
}

/**
 * 3x3 Bomb Power Card: blasts a 3x3 square centered at (centerRow, centerCol),
 * destroying filled tiles and Boss stones alike.
 */
export function applyBombAt(
  grid: Grid,
  centerRow: number,
  centerCol: number
): {
  readonly grid: Grid;
  readonly clearedCells: readonly ClearedCellInfo[];
  readonly stonesBroken: number;
} {
  const nextGrid = cloneGrid(grid);
  const clearedCells: ClearedCellInfo[] = [];
  let stonesBroken = 0;

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const r = centerRow + dr;
      const c = centerCol + dc;
      if (!isInsideGrid(r, c)) continue;
      const cell = nextGrid[r][c];
      if (cell.kind === 'filled') {
        clearedCells.push({ row: r, col: c, color: cell.color });
      } else if (cell.kind === 'stone') {
        clearedCells.push({ row: r, col: c, color: 'stone' });
        stonesBroken++;
      }
      nextGrid[r][c] = EMPTY_CELL;
    }
  }

  return { grid: nextGrid, clearedCells, stonesBroken };
}

/**
 * Row Laser Power Card: vaporizes an entire row (including stones) and returns
 * a standard PlacementOutcome-compatible clear report so it scores & triggers Jokers!
 */
export function applyRowLaserAt(
  grid: Grid,
  row: number
): {
  readonly grid: Grid;
  readonly clearedCells: readonly ClearedCellInfo[];
  readonly stonesBroken: number;
  readonly emptyCellCountAfter: number;
} {
  const nextGrid = cloneGrid(grid);
  const clearedCells: ClearedCellInfo[] = [];
  let stonesBroken = 0;

  if (row >= 0 && row < GRID_SIZE) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = nextGrid[row][c];
      if (cell.kind === 'filled') {
        clearedCells.push({ row, col: c, color: cell.color });
      } else if (cell.kind === 'stone') {
        clearedCells.push({ row, col: c, color: 'stone' });
        stonesBroken++;
      }
      nextGrid[row][c] = EMPTY_CELL;
    }
  }

  return {
    grid: nextGrid,
    clearedCells,
    stonesBroken,
    emptyCellCountAfter: countEmptyCells(nextGrid),
  };
}
