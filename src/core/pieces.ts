import {
  BLOCK_COLORS,
  type BlockColorId,
  type Grid,
  type GridCoord,
  HAND_SIZE,
  type Piece,
  type PieceCategory,
  type PieceShape,
} from './types';
import {
  applyPlacement,
  canPieceFitAnywhere,
  getValidPlacementsForPiece,
  previewPlacement,
} from './grid';

function makeShape(
  id: string,
  name: string,
  pattern: readonly string[],
  weight: number,
  defaultColor: BlockColorId
): PieceShape {
  const cells: GridCoord[] = [];
  let maxRow = 0;
  let maxCol = 0;

  for (let r = 0; r < pattern.length; r++) {
    const rowStr = pattern[r];
    for (let c = 0; c < rowStr.length; c++) {
      if (rowStr[c] === '#') {
        cells.push({ row: r, col: c });
        if (r > maxRow) maxRow = r;
        if (c > maxCol) maxCol = c;
      }
    }
  }

  const count = cells.length;
  let category: PieceCategory;
  if (count <= 2) {
    category = 'tiny';
  } else if (count === 3) {
    category = 'small';
  } else if (count === 4) {
    category = 'medium';
  } else {
    category = 'large';
  }

  return {
    id,
    name,
    cells,
    width: maxCol + 1,
    height: maxRow + 1,
    weight,
    category,
    defaultColor,
  };
}

export const PIECE_SHAPES: readonly PieceShape[] = [
  // Tiny (1-2 cells)
  makeShape('dot_1', 'Tekli Küp', ['#'], 4, 'amber'),
  makeShape('bar_2h', 'İkili Yatay', ['##'], 7, 'cyan'),
  makeShape('bar_2v', 'İkili Dikey', ['#', '#'], 7, 'cyan'),

  // Small (3 cells)
  makeShape('bar_3h', 'Üçlü Yatay', ['###'], 10, 'cobalt'),
  makeShape('bar_3v', 'Üçlü Dikey', ['#', '#', '#'], 10, 'cobalt'),
  makeShape('tri_l_tl', 'Küçük Köşe TL', ['##', '#.'], 6, 'emerald'),
  makeShape('tri_l_tr', 'Küçük Köşe TR', ['##', '.#'], 6, 'emerald'),
  makeShape('tri_l_bl', 'Küçük Köşe BL', ['#.', '##'], 6, 'emerald'),
  makeShape('tri_l_br', 'Küçük Köşe BR', ['.#', '##'], 6, 'emerald'),

  // Medium (4 cells)
  makeShape('sq_2x2', '2×2 Kare', ['##', '##'], 14, 'amber'),
  makeShape('bar_4h', 'Dörtlü Yatay', ['####'], 8, 'cyan'),
  makeShape('bar_4v', 'Dörtlü Dikey', ['#', '#', '#', '#'], 8, 'cyan'),
  makeShape('t_up', 'T Yukarı', ['.#.', '###'], 4.5, 'violet'),
  makeShape('t_down', 'T Aşağı', ['###', '.#.'], 4.5, 'violet'),
  makeShape('t_left', 'T Sol', ['.#', '##', '.#'], 4.5, 'violet'),
  makeShape('t_right', 'T Sağ', ['#.', '##', '#.'], 4.5, 'violet'),
  makeShape('l_a', 'L-1', ['#.', '#.', '##'], 4, 'coral'),
  makeShape('l_b', 'L-2', ['.#', '.#', '##'], 4, 'coral'),
  makeShape('l_c', 'L-3', ['###', '#..'], 4, 'coral'),
  makeShape('l_d', 'L-4', ['###', '..#'], 4, 'coral'),
  makeShape('l_e', 'L-5', ['##', '.#', '.#'], 3.5, 'coral'),
  makeShape('l_f', 'L-6', ['##', '#.', '#.'], 3.5, 'coral'),
  makeShape('s_h', 'S Yatay', ['.##', '##.'], 3.5, 'lime'),
  makeShape('z_h', 'Z Yatay', ['##.', '.##'], 3.5, 'magenta'),
  makeShape('s_v', 'S Dikey', ['#.', '##', '.#'], 3.5, 'lime'),
  makeShape('z_v', 'Z Dikey', ['.#', '##', '#.'], 3.5, 'magenta'),

  // Large (5-9 cells)
  makeShape('bar_5h', 'Beşli Yatay', ['#####'], 5, 'magenta'),
  makeShape('bar_5v', 'Beşli Dikey', ['#', '#', '#', '#', '#'], 5, 'magenta'),
  makeShape('big_l_tl', 'Büyük L TL', ['###', '#..', '#..'], 3.5, 'violet'),
  makeShape('big_l_tr', 'Büyük L TR', ['###', '..#', '..#'], 3.5, 'violet'),
  makeShape('big_l_bl', 'Büyük L BL', ['#..', '#..', '###'], 3.5, 'violet'),
  makeShape('big_l_br', 'Büyük L BR', ['..#', '..#', '###'], 3.5, 'violet'),
  makeShape('rect_2x3', '2×3 Dikdörtgen', ['###', '###'], 4.5, 'cobalt'),
  makeShape('rect_3x2', '3×2 Dikdörtgen', ['##', '##', '##'], 4.5, 'cobalt'),
  makeShape('sq_3x3', '3×3 Dev Kare', ['###', '###', '###'], 4, 'coral'),
];

const SHAPE_BY_ID = new Map<string, PieceShape>(
  PIECE_SHAPES.map((shape) => [shape.id, shape])
);

let nextPieceInstanceNum = 1;

export function getPieceShapeById(id: string): PieceShape {
  const found = SHAPE_BY_ID.get(id);
  if (!found) {
    throw new Error(`Unknown piece shape id: ${id}`);
  }
  return found;
}

export function createPieceFromShape(
  shape: PieceShape,
  color?: BlockColorId
): Piece {
  const id = `piece_${nextPieceInstanceNum++}`;
  return {
    instanceId: id,
    shapeId: shape.id,
    cells: shape.cells,
    width: shape.width,
    height: shape.height,
    cellCount: shape.cells.length,
    category: shape.category,
    color: color ?? shape.defaultColor,
  };
}

export function createPieceByShapeId(
  shapeId: string,
  color?: BlockColorId
): Piece {
  return createPieceFromShape(getPieceShapeById(shapeId), color);
}

export interface DealHandOptions {
  readonly grid?: Grid;
  readonly minCellCount?: number;
  readonly friendlyOpening?: boolean;
  readonly rng?: () => number;
  readonly randomizeColors?: boolean;
}

function pickWeightedShape(
  pool: readonly PieceShape[],
  rng: () => number,
  friendlyOpening = false
): PieceShape {
  const effectiveWeight = (s: PieceShape): number =>
    friendlyOpening && s.cells.length >= 6 ? s.weight * 0.45 : s.weight;

  let totalWeight = 0;
  for (const shape of pool) {
    totalWeight += effectiveWeight(shape);
  }

  let threshold = rng() * totalWeight;
  for (const shape of pool) {
    threshold -= effectiveWeight(shape);
    if (threshold <= 0) {
      return shape;
    }
  }
  return pool[pool.length - 1];
}

function pickColor(
  shape: PieceShape,
  usedColors: Set<BlockColorId>,
  randomize: boolean,
  rng: () => number
): BlockColorId {
  if (!randomize && !usedColors.has(shape.defaultColor)) {
    return shape.defaultColor;
  }
  const available = BLOCK_COLORS.filter((c) => !usedColors.has(c));
  const candidates = available.length > 0 ? available : BLOCK_COLORS;
  const idx = Math.floor(rng() * candidates.length);
  return candidates[idx];
}

function rollRawHand(
  pool: readonly PieceShape[],
  rng: () => number,
  randomizeColors: boolean,
  friendlyOpening: boolean
): [Piece, Piece, Piece] {
  const chosenShapes: PieceShape[] = [];
  const usedIds = new Set<string>();
  const usedColors = new Set<BlockColorId>();

  for (let i = 0; i < HAND_SIZE; i++) {
    const remainingPool = pool.filter((s) => !usedIds.has(s.id));
    const effectivePool = remainingPool.length > 0 ? remainingPool : pool;
    const shape = pickWeightedShape(effectivePool, rng, friendlyOpening);
    usedIds.add(shape.id);
    chosenShapes.push(shape);
  }

  const pieces = chosenShapes.map((shape) => {
    const color = pickColor(shape, usedColors, randomizeColors, rng);
    usedColors.add(color);
    return createPieceFromShape(shape, color);
  });

  return [pieces[0], pieces[1], pieces[2]];
}

/**
 * Fast bounded sequential solver: checks whether all 3 pieces in `hand` can be placed
 * one after another in at least one permutation (including space freed by line clears!).
 * Eliminates "rigged impossible hand" frustration highlighted on Block Blast forums.
 */
export function isHandSequentiallySolvable(
  grid: Grid,
  hand: readonly Piece[]
): boolean {
  const solve = (currentGrid: Grid, remaining: readonly Piece[]): boolean => {
    if (remaining.length === 0) return true;
    if (remaining.length === 1) {
      return canPieceFitAnywhere(currentGrid, remaining[0]);
    }

    for (let i = 0; i < remaining.length; i++) {
      const piece = remaining[i];
      const rest = remaining.filter((_, idx) => idx !== i);
      const placements = getValidPlacementsForPiece(currentGrid, piece);
      if (placements.length === 0) continue;

      // Prioritize line-clearing placements first, then spread across candidate spots
      const scored = placements.map((coord) => ({
        coord,
        clears: previewPlacement(currentGrid, piece, coord.row, coord.col)
          .totalLinesCleared,
      }));
      scored.sort((a, b) => b.clears - a.clears);

      const maxBranch = remaining.length === 3 ? 4 : 5;
      const step = Math.max(1, Math.floor(scored.length / maxBranch));
      let tried = 0;
      for (let k = 0; k < scored.length && tried < maxBranch; k += step) {
        const spot = scored[k].coord;
        const outcome = applyPlacement(currentGrid, piece, spot.row, spot.col);
        if (solve(outcome.grid, rest)) {
          return true;
        }
        tried++;
      }
    }
    return false;
  };

  return solve(grid, hand);
}

/**
 * Generates a fair, flow-friendly 3-piece hand.
 * When `grid` is provided, searches up to 10 rolls to prefer a hand that is
 * sequentially solvable (all 3 pieces can be placed in some order), falling back
 * gracefully when the board is legitimately nearly full.
 */
export function dealHand(options: DealHandOptions = {}): [Piece, Piece, Piece] {
  const rng = options.rng ?? Math.random;
  const minCellCount = options.minCellCount ?? 1;
  const randomizeColors = options.randomizeColors ?? true;
  const friendlyOpening = options.friendlyOpening ?? false;

  const eligible = PIECE_SHAPES.filter((s) => s.cells.length >= minCellCount);
  const pool = eligible.length > 0 ? eligible : PIECE_SHAPES;

  let bestCandidate = rollRawHand(pool, rng, randomizeColors, friendlyOpening);
  if (!options.grid) {
    return bestCandidate;
  }

  const grid = options.grid;
  let bestPlayable = bestCandidate.filter((p) =>
    canPieceFitAnywhere(grid, p)
  ).length;
  if (isHandSequentiallySolvable(grid, bestCandidate)) {
    return bestCandidate;
  }

  const maxSmartAttempts = 10;
  for (let attempt = 0; attempt < maxSmartAttempts; attempt++) {
    const candidate = rollRawHand(pool, rng, randomizeColors, friendlyOpening);
    if (isHandSequentiallySolvable(grid, candidate)) {
      return candidate;
    }
    const playableCount = candidate.filter((p) =>
      canPieceFitAnywhere(grid, p)
    ).length;
    if (playableCount > bestPlayable) {
      bestPlayable = playableCount;
      bestCandidate = candidate;
    }
  }

  return bestCandidate;
}
