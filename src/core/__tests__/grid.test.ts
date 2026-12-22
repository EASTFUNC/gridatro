import { describe, expect, it } from 'vitest';
import {
  applyBombAt,
  applyPlacement,
  applyRowLaserAt,
  canPlacePiece,
  countEmptyCells,
  createEmptyGrid,
  findNearClearLines,
  hasAnyValidMove,
  previewPlacement,
} from '../grid';
import {
  createPieceByShapeId,
  dealHand,
  isHandSequentiallySolvable,
  PIECE_SHAPES,
} from '../pieces';
import { GRID_SIZE } from '../types';

describe('8x8 Grid Core Engine', () => {
  it('creates an empty 8x8 grid with 64 empty cells', () => {
    const grid = createEmptyGrid();
    expect(grid).toHaveLength(GRID_SIZE);
    expect(grid[0]).toHaveLength(GRID_SIZE);
    expect(countEmptyCells(grid)).toBe(64);
  });

  it('validates piece bounds and cell collisions', () => {
    const grid = createEmptyGrid();
    const sq2 = createPieceByShapeId('sq_2x2', 'amber');

    expect(canPlacePiece(grid, sq2, 0, 0)).toBe(true);
    expect(canPlacePiece(grid, sq2, 6, 6)).toBe(true);
    expect(canPlacePiece(grid, sq2, 7, 6)).toBe(false);
    expect(canPlacePiece(grid, sq2, 6, 7)).toBe(false);
    expect(canPlacePiece(grid, sq2, -1, 0)).toBe(false);

    grid[1][1] = { kind: 'filled', color: 'cyan' };
    expect(canPlacePiece(grid, sq2, 0, 0)).toBe(false);
    expect(canPlacePiece(grid, sq2, 0, 2)).toBe(true);
  });

  it('previews row and column clears accurately without mutating the grid', () => {
    const grid = createEmptyGrid();
    // Fill row 3 except col 5, and col 5 except row 3
    for (let c = 0; c < GRID_SIZE; c++) {
      if (c !== 5) grid[3][c] = { kind: 'filled', color: 'cyan' };
    }
    for (let r = 0; r < GRID_SIZE; r++) {
      if (r !== 3) grid[r][5] = { kind: 'filled', color: 'magenta' };
    }

    const dot = createPieceByShapeId('dot_1', 'amber');
    const preview = previewPlacement(grid, dot, 3, 5);

    expect(preview.valid).toBe(true);
    expect(preview.clearedRows).toEqual([3]);
    expect(preview.clearedCols).toEqual([5]);
    expect(preview.totalLinesCleared).toBe(2);
    // Original grid remains untouched
    expect(grid[3][5].kind).toBe('empty');
  });

  it('clears simultaneous row + column intersections and deduplicates clearedCells', () => {
    const grid = createEmptyGrid();
    for (let c = 0; c < GRID_SIZE; c++) {
      if (c !== 4) grid[2][c] = { kind: 'filled', color: 'cobalt' };
    }
    for (let r = 0; r < GRID_SIZE; r++) {
      if (r !== 2) grid[r][4] = { kind: 'filled', color: 'emerald' };
    }
    // Add one stone block inside row 2 to test stone breaking
    grid[2][0] = { kind: 'stone' };

    const dot = createPieceByShapeId('dot_1', 'amber');
    const outcome = applyPlacement(grid, dot, 2, 4);

    expect(outcome.clearedRows).toEqual([2]);
    expect(outcome.clearedCols).toEqual([4]);
    expect(outcome.totalLinesCleared).toBe(2);
    // 8 cells in row + 8 cells in col - 1 shared intersection = 15 unique cells
    expect(outcome.clearedCells).toHaveLength(15);
    expect(outcome.stonesBroken).toBe(1);
    expect(outcome.emptyCellCountAfter).toBe(64);
  });

  it('tracks cornersPlaced accurately', () => {
    const grid = createEmptyGrid();
    const dot = createPieceByShapeId('dot_1', 'amber');
    const cornerOutcome = applyPlacement(grid, dot, 0, 7);
    expect(cornerOutcome.cornersPlaced).toBe(1);

    const centerOutcome = applyPlacement(grid, dot, 3, 3);
    expect(centerOutcome.cornersPlaced).toBe(0);
  });

  it('detects when no valid move remains', () => {
    const grid = createEmptyGrid();
    // Checkerboard fill every cell so even a 1x2 cannot fit, and only 1 empty cell left
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        grid[r][c] = { kind: 'filled', color: 'violet' };
      }
    }
    grid[0][0] = { kind: 'empty' };

    const bar2 = createPieceByShapeId('bar_2h', 'cyan');
    const dot1 = createPieceByShapeId('dot_1', 'amber');

    expect(hasAnyValidMove(grid, [bar2, null, null])).toBe(false);
    expect(hasAnyValidMove(grid, [bar2, dot1, null])).toBe(true);
  });

  it('deals 3 unique shapes per hand and respects minCellCount', () => {
    expect(PIECE_SHAPES.length).toBeGreaterThanOrEqual(20);
    const grid = createEmptyGrid();
    const hand = dealHand({ grid, minCellCount: 4 });
    expect(hand).toHaveLength(3);
    const ids = new Set(hand.map((p) => p.shapeId));
    expect(ids.size).toBe(3);
    for (const piece of hand) {
      expect(piece.cellCount).toBeGreaterThanOrEqual(4);
    }
  });

  it('detects 7/8 near-clear rows and columns accurately', () => {
    const grid = createEmptyGrid();
    for (let c = 0; c < GRID_SIZE - 1; c++) {
      grid[1][c] = { kind: 'filled', color: 'cyan' };
    }
    for (let r = 0; r < GRID_SIZE - 1; r++) {
      grid[r][6] = { kind: 'filled', color: 'magenta' };
    }
    // Cell (1,6) is already filled; row 1 has 7 filled, col 6 has 7 filled
    const near = findNearClearLines(grid);
    expect(near.nearRows).toEqual([1]);
    expect(near.nearCols).toEqual([6]);
  });

  it('executes Bomb 3x3 and Row Laser grid clear helpers including stones', () => {
    const grid = createEmptyGrid();
    grid[3][3] = { kind: 'stone' };
    grid[3][4] = { kind: 'filled', color: 'cyan' };
    grid[4][4] = { kind: 'filled', color: 'amber' };
    grid[7][7] = { kind: 'filled', color: 'violet' };

    const bomb = applyBombAt(grid, 3, 3);
    expect(bomb.stonesBroken).toBe(1);
    expect(bomb.clearedCells).toHaveLength(3);
    expect(bomb.grid[3][3].kind).toBe('empty');
    expect(bomb.grid[7][7].kind).toBe('filled');

    const grid2 = createEmptyGrid();
    grid2[2][0] = { kind: 'stone' };
    grid2[2][5] = { kind: 'filled', color: 'emerald' };
    const laser = applyRowLaserAt(grid2, 2);
    expect(laser.stonesBroken).toBe(1);
    expect(laser.clearedCells).toHaveLength(2);
    expect(laser.emptyCellCountAfter).toBe(64);
  });

  it('verifies sequential 3-piece hand solvability including intermediate line clears', () => {
    const grid = createEmptyGrid();
    // Fill every cell except row 0 col 7 (1 cell) and make row 0 complete when dot_1 is placed!
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        grid[r][c] = { kind: 'filled', color: 'cobalt' };
      }
    }
    grid[0][7] = { kind: 'empty' };
    // Clear one extra cell in row 1..7 so no row starts full
    for (let r = 1; r < GRID_SIZE; r++) {
      grid[r][0] = { kind: 'empty' };
    }
    // Now row 0 only needs (0,7) -> placing dot_1 clears all 8 cells of row 0,
    // making room for bar_5h and bar_3h sequentially!
    const solvable = isHandSequentiallySolvable(grid, [
      createPieceByShapeId('bar_5h'),
      createPieceByShapeId('bar_3h'),
      createPieceByShapeId('dot_1'),
    ]);
    expect(solvable).toBe(true);
  });
});
