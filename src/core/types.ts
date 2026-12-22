export const GRID_SIZE = 8;
export const HAND_SIZE = 3;

export type BlockColorId =
  | 'cyan'
  | 'magenta'
  | 'amber'
  | 'emerald'
  | 'violet'
  | 'coral'
  | 'cobalt'
  | 'lime';

export const BLOCK_COLORS: readonly BlockColorId[] = [
  'cyan',
  'magenta',
  'amber',
  'emerald',
  'violet',
  'coral',
  'cobalt',
  'lime',
] as const;

export type CellState =
  | { readonly kind: 'empty' }
  | { readonly kind: 'filled'; readonly color: BlockColorId }
  | { readonly kind: 'stone' };

export type Grid = CellState[][];

export interface GridCoord {
  readonly row: number;
  readonly col: number;
}

export type PieceCategory = 'tiny' | 'small' | 'medium' | 'large';

export interface PieceShape {
  readonly id: string;
  readonly name: string;
  readonly cells: readonly GridCoord[];
  readonly width: number;
  readonly height: number;
  readonly weight: number;
  readonly category: PieceCategory;
  readonly defaultColor: BlockColorId;
}

export interface Piece {
  readonly instanceId: string;
  readonly shapeId: string;
  readonly cells: readonly GridCoord[];
  readonly width: number;
  readonly height: number;
  readonly cellCount: number;
  readonly category: PieceCategory;
  readonly color: BlockColorId;
}

export type HandSlot = Piece | null;

export interface PlacementPreview {
  readonly valid: boolean;
  readonly anchorRow: number;
  readonly anchorCol: number;
  readonly cells: readonly GridCoord[];
  readonly clearedRows: readonly number[];
  readonly clearedCols: readonly number[];
  readonly totalLinesCleared: number;
}

export interface ClearedCellInfo {
  readonly row: number;
  readonly col: number;
  readonly color: BlockColorId | 'stone';
}

export interface PlacementOutcome {
  readonly grid: Grid;
  readonly piece: Piece;
  readonly anchorRow: number;
  readonly anchorCol: number;
  readonly placedCells: readonly GridCoord[];
  readonly clearedRows: readonly number[];
  readonly clearedCols: readonly number[];
  readonly clearedCells: readonly ClearedCellInfo[];
  readonly totalLinesCleared: number;
  readonly stonesBroken: number;
  readonly emptyCellCountAfter: number;
  readonly cornersPlaced: number;
}
