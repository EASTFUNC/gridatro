import {
  type BlockColorId,
  type GridCoord,
  GRID_SIZE,
  type PlacementOutcome,
} from '../core/types';
import { BLOCK_PALETTES, BOARD_THEME } from './theme';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  vRot: number;
  color: string;
  glow: string;
  life: number;
  maxLife: number;
  shape: 'square' | 'spark' | 'star' | 'coin';
}

interface LineFlash {
  orientation: 'row' | 'col';
  index: number;
  color: string;
  life: number;
  maxLife: number;
}

interface BoardShockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  life: number;
  maxLife: number;
  delay: number;
}

interface BoardRipple {
  originRow: number;
  originCol: number;
  speed: number; // cells per second
  strength: number;
  elapsed: number;
  maxDuration: number;
}

interface ClearingTile {
  row: number;
  col: number;
  color: BlockColorId | 'stone';
  delay: number;
  elapsed: number;
  duration: number;
  shattered: boolean;
  totalLines: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  subText?: string;
  color: string;
  glow: string;
  scale: number;
  life: number;
  maxLife: number;
}

interface CellPop {
  row: number;
  col: number;
  elapsed: number;
  duration: number;
}

type JokerBoardVfx =
  | {
      kind: 'pillar_beam';
      col: number;
      color: string;
      life: number;
      maxLife: number;
    }
  | {
      kind: 'speed_streak';
      row: number;
      color: string;
      life: number;
      maxLife: number;
    }
  | {
      kind: 'crosshair';
      row: number;
      col: number;
      life: number;
      maxLife: number;
    }
  | {
      kind: 'lightning_bolt';
      points: readonly { x: number; y: number }[];
      color: string;
      life: number;
      maxLife: number;
    }
  | {
      kind: 'blueprint_scan';
      life: number;
      maxLife: number;
    }
  | {
      kind: 'sunburst';
      color: string;
      life: number;
      maxLife: number;
    }
  | {
      kind: 'edge_fire';
      color: string;
      life: number;
      maxLife: number;
    }
  | {
      kind: 'prism_rays';
      color: string;
      life: number;
      maxLife: number;
    };

export interface BoardRect {
  x: number;
  y: number;
  cellSize: number;
  size: number;
}

export interface CellMotion {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

function buildJaggedBolt(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  segments = 9,
  jitter = 22
): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [{ x: x1, y: y1 }];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;

  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const envelope = Math.sin(t * Math.PI);
    const offset = (Math.random() - 0.5) * 2 * jitter * envelope;
    pts.push({
      x: x1 + dx * t + nx * offset,
      y: y1 + dy * t + ny * offset,
    });
  }
  pts.push({ x: x2, y: y2 });
  return pts;
}

export class EffectsManager {
  private particles: Particle[] = [];
  private lineFlashes: LineFlash[] = [];
  private shockwaves: BoardShockwave[] = [];
  private ripples: BoardRipple[] = [];
  private clearingTiles: ClearingTile[] = [];
  private jokerVfx: JokerBoardVfx[] = [];
  private floatingTexts: FloatingText[] = [];
  private cellPops: CellPop[] = [];

  private hitstopLeft = 0;
  private zoomPunch = 0;
  private shakeIntensity = 0;
  private shakeTime = 0;
  public shakeOffsetX = 0;
  public shakeOffsetY = 0;

  private lastBoardRect: BoardRect | null = null;

  public reset(): void {
    this.particles = [];
    this.lineFlashes = [];
    this.shockwaves = [];
    this.ripples = [];
    this.clearingTiles = [];
    this.jokerVfx = [];
    this.floatingTexts = [];
    this.cellPops = [];
    this.hitstopLeft = 0;
    this.zoomPunch = 0;
    this.shakeIntensity = 0;
    this.shakeOffsetX = 0;
    this.shakeOffsetY = 0;
  }

  public triggerHitstop(durationSec: number): void {
    this.hitstopLeft = Math.max(this.hitstopLeft, durationSec);
  }

  public triggerZoomPunch(amount: number): void {
    this.zoomPunch = Math.min(0.055, Math.max(this.zoomPunch, amount));
  }

  public getZoomScale(): number {
    return 1 + this.zoomPunch;
  }

  public triggerShake(intensity: number): void {
    this.shakeIntensity = Math.min(18, Math.max(this.shakeIntensity, intensity));
  }

  public spawnShockwave(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    lineWidth = 4,
    delay = 0
  ): void {
    this.shockwaves.push({
      x,
      y,
      radius: 10,
      maxRadius,
      color,
      lineWidth,
      life: 0,
      maxLife: 0.45,
      delay,
    });
  }

  public spawnRipple(
    originRow: number,
    originCol: number,
    strength = 0.085,
    speed = 16
  ): void {
    this.ripples.push({
      originRow,
      originCol,
      speed,
      strength,
      elapsed: 0,
      maxDuration: 0.65,
    });
  }

  public addPlacementPops(
    cells: readonly GridCoord[],
    color: BlockColorId,
    board: BoardRect
  ): void {
    this.lastBoardRect = board;
    const palette = BLOCK_PALETTES[color];

    let avgR = 0;
    let avgC = 0;
    for (const coord of cells) {
      avgR += coord.row;
      avgC += coord.col;
      this.cellPops.push({
        row: coord.row,
        col: coord.col,
        elapsed: 0,
        duration: 0.2,
      });

      const cx = board.x + (coord.col + 0.5) * board.cellSize;
      const cy = board.y + (coord.row + 0.5) * board.cellSize;
      for (let i = 0; i < 3; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 38 + Math.random() * 68;
        this.particles.push({
          x: cx + (Math.random() - 0.5) * board.cellSize * 0.6,
          y: cy + (Math.random() - 0.5) * board.cellSize * 0.6,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 18,
          size: 3 + Math.random() * 2.5,
          rotation: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 6,
          color: palette.light,
          glow: palette.glow,
          life: 0,
          maxLife: 0.24 + Math.random() * 0.14,
          shape: 'spark',
        });
      }
    }

    if (cells.length > 0) {
      const avgRow = avgR / cells.length;
      const avgCol = avgC / cells.length;
      this.spawnRipple(avgRow, avgCol, 0.068, 19);
      // Tactile colored landing shockwave ring around the placed piece!
      const lx = board.x + (avgCol + 0.5) * board.cellSize;
      const ly = board.y + (avgRow + 0.5) * board.cellSize;
      this.spawnShockwave(
        lx,
        ly,
        board.cellSize * (1.35 + Math.sqrt(cells.length) * 0.55),
        palette.light,
        2.6
      );
    }
  }

  /** Subtle glowing dust sparkles when dragging a piece onto a new valid cell */
  public spawnHoverSpark(x: number, y: number, colorId: BlockColorId): void {
    const palette = BLOCK_PALETTES[colorId];
    for (let i = 0; i < 2; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 18 + Math.random() * 34;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 12,
        size: 2.2 + Math.random() * 1.8,
        rotation: 0,
        vRot: 0,
        color: i === 0 ? '#ffffff' : palette.light,
        glow: palette.glow,
        life: 0,
        maxLife: 0.22 + Math.random() * 0.12,
        shape: 'spark',
      });
    }
  }

  /** Dramatic 3x3 Bomb explosion VFX directly on the 8x8 board */
  public spawnBombBlast(
    centerRow: number,
    centerCol: number,
    clearedCells: readonly {
      readonly row: number;
      readonly col: number;
      readonly color: BlockColorId | 'stone';
    }[],
    board: BoardRect
  ): void {
    this.lastBoardRect = board;
    const cx = board.x + (centerCol + 0.5) * board.cellSize;
    const cy = board.y + (centerRow + 0.5) * board.cellSize;

    this.triggerHitstop(0.042);
    this.triggerShake(10.5);
    this.triggerZoomPunch(0.036);
    this.spawnRipple(centerRow, centerCol, 0.18, 14);
    this.spawnShockwave(cx, cy, board.cellSize * 3.4, '#fe4c40', 6);
    this.spawnShockwave(cx, cy, board.cellSize * 4.4, '#ffd55a', 3.4, 0.06);

    for (const cell of clearedCells) {
      this.clearingTiles.push({
        row: cell.row,
        col: cell.col,
        color: cell.color,
        delay: Math.hypot(cell.row - centerRow, cell.col - centerCol) * 0.025,
        elapsed: 0,
        duration: 0.14,
        shattered: false,
        totalLines: 2,
      });
    }
    this.spawnBurstAt(cx, cy, '#ff8a24', 24, 'star');
  }

  /** Blazing horizontal Row Laser sweep VFX */
  public spawnRowLaserBlast(
    row: number,
    clearedCells: readonly {
      readonly row: number;
      readonly col: number;
      readonly color: BlockColorId | 'stone';
    }[],
    board: BoardRect
  ): void {
    this.lastBoardRect = board;
    this.triggerHitstop(0.035);
    this.triggerShake(8);
    this.triggerZoomPunch(0.028);
    this.spawnRipple(row, 3.5, 0.14, 15);
    this.jokerVfx.push({
      kind: 'speed_streak',
      row,
      color: '#0093ff',
      life: 0,
      maxLife: 0.5,
    });
    this.lineFlashes.push({
      orientation: 'row',
      index: row,
      color: '#64e5f7',
      life: 0,
      maxLife: 0.44,
    });
    for (const cell of clearedCells) {
      this.clearingTiles.push({
        row: cell.row,
        col: cell.col,
        color: cell.color,
        delay: cell.col * 0.02,
        elapsed: 0,
        duration: 0.13,
        shattered: false,
        totalLines: 2,
      });
    }
  }

  /** Returns crisp white-gold landing glint alpha for newly settled tiles */
  public getCellFlashAlpha(row: number, col: number): number {
    for (let i = this.cellPops.length - 1; i >= 0; i--) {
      const pop = this.cellPops[i];
      if (pop.row === row && pop.col === col) {
        const t = pop.elapsed / pop.duration;
        return Math.max(0, (1 - t) * 0.55);
      }
    }
    return 0;
  }

  /**
   * Domino-cascade tile clear: tiles swell white-hot and shatter sequentially
   * outward from the placement origin while rolling a physical ripple wave across surviving blocks!
   */
  public spawnClearBurst(
    clearedCells: readonly {
      readonly row: number;
      readonly col: number;
      readonly color: BlockColorId | 'stone';
    }[],
    clearedRows: readonly number[],
    clearedCols: readonly number[],
    accentColor: BlockColorId,
    board: BoardRect,
    originRow = 3.5,
    originCol = 3.5
  ): void {
    this.lastBoardRect = board;
    const accent = BLOCK_PALETTES[accentColor];
    const totalLines = clearedRows.length + clearedCols.length;

    for (const r of clearedRows) {
      this.lineFlashes.push({
        orientation: 'row',
        index: r,
        color: accent.light,
        life: 0,
        maxLife: 0.4,
      });
    }
    for (const c of clearedCols) {
      this.lineFlashes.push({
        orientation: 'col',
        index: c,
        color: accent.light,
        life: 0,
        maxLife: 0.4,
      });
    }

    // Physical spring ripple rolling across the entire 8x8 board!
    this.spawnRipple(originRow, originCol, 0.12 + totalLines * 0.035, 14);
    this.triggerZoomPunch(totalLines >= 2 ? 0.032 : 0.016);

    const originX = board.x + (originCol + 0.5) * board.cellSize;
    const originY = board.y + (originRow + 0.5) * board.cellSize;
    this.spawnShockwave(
      originX,
      originY,
      board.size * (0.52 + totalLines * 0.22),
      accent.light,
      totalLines >= 2 ? 5.2 : 3.4
    );
    if (totalLines >= 2) {
      this.spawnShockwave(originX, originY, board.size * 1.0, '#ffd55a', 3.2, 0.05);
      this.triggerHitstop(0.036);
    }

    // Queue sequential domino-wave tile shatters radiating outward from placement!
    for (const cell of clearedCells) {
      const dist = Math.abs(cell.row - originRow) + Math.abs(cell.col - originCol);
      const delay = Math.min(0.17, dist * 0.022);
      this.clearingTiles.push({
        row: cell.row,
        col: cell.col,
        color: cell.color,
        delay,
        elapsed: 0,
        duration: 0.14,
        shattered: false,
        totalLines,
      });
    }
  }

  /**
   * Signature Joker visual effects directly on the 8x8 board!
   * Gives each of the 18 Jokers its own tactile visual identity when it fires.
   */
  public triggerJokerBoardVfx(
    jokerId: string,
    outcome: PlacementOutcome,
    board: BoardRect
  ): void {
    this.lastBoardRect = board;
    const cx = board.x + board.size / 2;
    const cy = board.y + board.size / 2;

    switch (jokerId) {
      case 'columnist': {
        for (const col of outcome.clearedCols) {
          this.jokerVfx.push({
            kind: 'pillar_beam',
            col,
            color: '#0093ff',
            life: 0,
            maxLife: 0.5,
          });
        }
        this.triggerZoomPunch(0.014);
        break;
      }

      case 'row_runner': {
        for (const row of outcome.clearedRows) {
          this.jokerVfx.push({
            kind: 'speed_streak',
            row,
            color: '#fe4c40',
            life: 0,
            maxLife: 0.46,
          });
        }
        this.triggerZoomPunch(0.014);
        break;
      }

      case 'cross_master': {
        for (const r of outcome.clearedRows) {
          for (const c of outcome.clearedCols) {
            this.jokerVfx.push({
              kind: 'crosshair',
              row: r,
              col: c,
              life: 0,
              maxLife: 0.62,
            });
            const ix = board.x + (c + 0.5) * board.cellSize;
            const iy = board.y + (r + 0.5) * board.cellSize;
            this.spawnShockwave(ix, iy, board.size * 0.72, '#64e5f7', 4.5);
            this.spawnRipple(r, c, 0.14, 15);
          }
        }
        this.triggerZoomPunch(0.028);
        break;
      }

      case 'twin_spark': {
        // Branching jagged golden lightning bolts arcing across the 8x8 board!
        const bolts = 3;
        for (let b = 0; b < bolts; b++) {
          const x1 = board.x + board.size * (0.15 + Math.random() * 0.7);
          const y1 = board.y + 4;
          const x2 = board.x + board.size * (0.15 + Math.random() * 0.7);
          const y2 = board.y + board.size - 4;
          this.jokerVfx.push({
            kind: 'lightning_bolt',
            points: buildJaggedBolt(x1, y1, x2, y2, 10, 26),
            color: b === 0 ? '#ffffff' : '#ffd55a',
            life: 0,
            maxLife: 0.36 + b * 0.05,
          });
        }
        this.spawnShockwave(cx, cy, board.size * 0.85, '#ffd55a', 4.2);
        this.triggerZoomPunch(0.03);
        break;
      }

      case 'open_sky': {
        this.jokerVfx.push({
          kind: 'sunburst',
          color: '#64e5f7',
          life: 0,
          maxLife: 0.58,
        });
        break;
      }

      case 'daredevil': {
        this.jokerVfx.push({
          kind: 'edge_fire',
          color: '#fe4c40',
          life: 0,
          maxLife: 0.65,
        });
        this.spawnShockwave(cx, cy, board.size * 0.75, '#fe4c40', 4.4);
        this.triggerZoomPunch(0.026);
        break;
      }

      case 'heavyweight': {
        const px =
          board.x + (outcome.anchorCol + outcome.piece.width / 2) * board.cellSize;
        const py =
          board.y + (outcome.anchorRow + outcome.piece.height / 2) * board.cellSize;
        this.spawnShockwave(px, py, board.size * 0.58, '#c79eff', 5.2);
        this.spawnRipple(
          outcome.anchorRow + outcome.piece.height / 2,
          outcome.anchorCol + outcome.piece.width / 2,
          0.16,
          13
        );
        this.triggerZoomPunch(0.026);
        break;
      }

      case 'pocket_cube': {
        const px = board.x + (outcome.anchorCol + 0.5) * board.cellSize;
        const py = board.y + (outcome.anchorRow + 0.5) * board.cellSize;
        this.spawnShockwave(px, py, board.cellSize * 2.6, '#28c274', 3.5);
        this.spawnBurstAt(px, py, '#ffd55a', 14, 'star');
        break;
      }

      case 'growth_ember':
      case 'hot_streak': {
        this.jokerVfx.push({
          kind: 'edge_fire',
          color: '#ff7b29',
          life: 0,
          maxLife: 0.52,
        });
        this.spawnBurstAt(cx, cy, '#ff8a24', 16, 'star');
        break;
      }

      case 'corner_broker': {
        // Golden coin burst right out of every placed corner cell!
        for (const coord of outcome.placedCells) {
          const isCorner =
            (coord.row === 0 || coord.row === GRID_SIZE - 1) &&
            (coord.col === 0 || coord.col === GRID_SIZE - 1);
          if (!isCorner) continue;
          const kx = board.x + (coord.col + 0.5) * board.cellSize;
          const ky = board.y + (coord.row + 0.5) * board.cellSize;
          this.spawnBurstAt(kx, ky, '#ffd55a', 12, 'coin');
          this.spawnShockwave(kx, ky, board.cellSize * 2.2, '#ffd55a', 3);
        }
        break;
      }

      case 'bullion_mult': {
        for (let i = 0; i < 14; i++) {
          this.particles.push({
            x: board.x + Math.random() * board.size,
            y: board.y + Math.random() * board.size * 0.35,
            vx: (Math.random() - 0.5) * 65,
            vy: -40 - Math.random() * 80,
            size: 5 + Math.random() * 3,
            rotation: Math.random() * Math.PI,
            vRot: (Math.random() - 0.5) * 14,
            color: i % 3 === 0 ? '#ffffff' : '#ffd55a',
            glow: 'rgba(245, 166, 35, 0.85)',
            life: 0,
            maxLife: 0.55 + Math.random() * 0.3,
            shape: 'coin',
          });
        }
        break;
      }

      case 'last_stand': {
        this.jokerVfx.push({
          kind: 'edge_fire',
          color: '#fe4c40',
          life: 0,
          maxLife: 0.55,
        });
        this.spawnShockwave(cx, cy, board.size * 0.9, '#ffd55a', 4.5);
        this.triggerZoomPunch(0.028);
        break;
      }

      case 'glass_cannon': {
        this.jokerVfx.push({
          kind: 'prism_rays',
          color: '#64e5f7',
          life: 0,
          maxLife: 0.56,
        });
        this.spawnBurstAt(cx, cy, '#64e5f7', 18, 'star');
        this.triggerZoomPunch(0.028);
        break;
      }

      case 'collector_x': {
        this.jokerVfx.push({
          kind: 'prism_rays',
          color: '#c79eff',
          life: 0,
          maxLife: 0.56,
        });
        this.spawnShockwave(cx, cy, board.size * 0.8, '#9b5cff', 4.2);
        this.triggerZoomPunch(0.024);
        break;
      }

      case 'blueprint': {
        this.jokerVfx.push({
          kind: 'blueprint_scan',
          life: 0,
          maxLife: 0.48,
        });
        break;
      }

      case 'echo_chamber': {
        // Triple concentric emerald sonar echo waves!
        this.spawnShockwave(cx, cy, board.size * 0.55, '#28c274', 4, 0);
        this.spawnShockwave(cx, cy, board.size * 0.78, '#6ae8a6', 3.2, 0.08);
        this.spawnShockwave(cx, cy, board.size * 1.0, '#ffffff', 2.4, 0.16);
        this.spawnRipple(3.5, 3.5, 0.1, 14);
        break;
      }
    }
  }

  private spawnBurstAt(
    x: number,
    y: number,
    color: string,
    count: number,
    shape: Particle['shape']
  ): void {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = 75 + Math.random() * 175;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 55,
        size: shape === 'coin' ? 6 : 5 + Math.random() * 4,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 14,
        color: i % 3 === 0 ? '#ffffff' : color,
        glow: color,
        life: 0,
        maxLife: 0.44 + Math.random() * 0.3,
        shape,
      });
    }
  }

  private shatterClearingTile(tile: ClearingTile): void {
    const board = this.lastBoardRect;
    if (!board) return;
    const palette = BLOCK_PALETTES[tile.color];
    const cx = board.x + (tile.col + 0.5) * board.cellSize;
    const cy = board.y + (tile.row + 0.5) * board.cellSize;
    const perCellCount = tile.totalLines >= 3 ? 12 : tile.totalLines >= 2 ? 10 : 8;

    for (let i = 0; i < perCellCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 85 + Math.random() * (185 + tile.totalLines * 42);
      const shape: Particle['shape'] =
        i % 4 === 0 ? 'star' : i % 2 === 0 ? 'square' : 'spark';
      this.particles.push({
        x: cx + (Math.random() - 0.5) * board.cellSize * 0.5,
        y: cy + (Math.random() - 0.5) * board.cellSize * 0.5,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 56,
        size:
          shape === 'star'
            ? board.cellSize * (0.16 + Math.random() * 0.13)
            : shape === 'square'
              ? board.cellSize * (0.13 + Math.random() * 0.14)
              : 2.5 + Math.random() * 3.5,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 12,
        color: i % 4 === 0 ? '#ffd55a' : i % 3 === 0 ? '#ffffff' : palette.light,
        glow: palette.glow,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.34,
        shape,
      });
    }
  }

  public spawnFloatingText(
    x: number,
    y: number,
    text: string,
    options: {
      subText?: string;
      color?: string;
      glow?: string;
      scale?: number;
      duration?: number;
    } = {}
  ): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -56,
      text,
      subText: options.subText,
      color: options.color ?? '#ffffff',
      glow: options.glow ?? 'rgba(56, 189, 248, 0.8)',
      scale: options.scale ?? 1,
      life: 0,
      maxLife: options.duration ?? 0.95,
    });
  }

  public getCellMotion(row: number, col: number): CellMotion {
    let scale = 1;
    let offsetX = 0;
    let offsetY = 0;

    // 1. Placement bounce pop
    for (let i = this.cellPops.length - 1; i >= 0; i--) {
      const pop = this.cellPops[i];
      if (pop.row === row && pop.col === col) {
        const t = Math.min(1, pop.elapsed / pop.duration);
        if (t < 0.46) {
          const p = t / 0.46;
          scale *= 0.65 + 0.48 * (1 - (1 - p) * (1 - p));
        } else {
          const p = (t - 0.46) / 0.54;
          scale *= 1.13 - 0.13 * p;
        }
        break;
      }
    }

    // 2. Living board shockwave ripples across resting tiles!
    for (const rip of this.ripples) {
      const dr = row - rip.originRow;
      const dc = col - rip.originCol;
      const dist = Math.hypot(dr, dc);
      const waveRadius = rip.elapsed * rip.speed;
      const delta = Math.abs(dist - waveRadius);
      const bandWidth = 1.65;
      if (delta < bandWidth) {
        const wave = Math.cos((delta / bandWidth) * (Math.PI / 2));
        const fade = Math.max(0, 1 - rip.elapsed / rip.maxDuration);
        const amp = wave * wave * fade * rip.strength;
        scale += amp;
        if (dist > 0.05) {
          offsetX += (dc / dist) * amp * 16;
          offsetY += (dr / dist) * amp * 16;
        }
      }
    }

    return { scale, offsetX, offsetY };
  }

  public update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);

    if (this.hitstopLeft > 0) {
      this.hitstopLeft = Math.max(0, this.hitstopLeft - clampedDt);
      return;
    }

    // Smooth zoom punch decay
    if (this.zoomPunch > 0.0005) {
      this.zoomPunch *= Math.pow(0.002, clampedDt);
    } else {
      this.zoomPunch = 0;
    }

    // Screen shake decay
    if (this.shakeIntensity > 0.1) {
      this.shakeTime += clampedDt * 58;
      this.shakeOffsetX =
        Math.sin(this.shakeTime * 1.3) *
        this.shakeIntensity *
        (0.7 + Math.random() * 0.3);
      this.shakeOffsetY =
        Math.cos(this.shakeTime * 1.7) *
        this.shakeIntensity *
        (0.7 + Math.random() * 0.3);
      this.shakeIntensity *= Math.pow(0.0012, clampedDt);
    } else {
      this.shakeIntensity = 0;
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }

    // Cell pops
    for (let i = this.cellPops.length - 1; i >= 0; i--) {
      const pop = this.cellPops[i];
      pop.elapsed += clampedDt;
      if (pop.elapsed >= pop.duration) {
        this.cellPops.splice(i, 1);
      }
    }

    // Board ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.elapsed += clampedDt;
      if (r.elapsed >= r.maxDuration) {
        this.ripples.splice(i, 1);
      }
    }

    // Domino-cascade clearing tiles
    for (let i = this.clearingTiles.length - 1; i >= 0; i--) {
      const tile = this.clearingTiles[i];
      if (tile.delay > 0) {
        tile.delay -= clampedDt;
        continue;
      }
      tile.elapsed += clampedDt;
      if (!tile.shattered && tile.elapsed >= tile.duration * 0.55) {
        tile.shattered = true;
        this.shatterClearingTile(tile);
      }
      if (tile.elapsed >= tile.duration) {
        this.clearingTiles.splice(i, 1);
      }
    }

    // Line flashes
    for (let i = this.lineFlashes.length - 1; i >= 0; i--) {
      const flash = this.lineFlashes[i];
      flash.life += clampedDt;
      if (flash.life >= flash.maxLife) {
        this.lineFlashes.splice(i, 1);
      }
    }

    // Board shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      if (sw.delay > 0) {
        sw.delay -= clampedDt;
        continue;
      }
      sw.life += clampedDt;
      if (sw.life >= sw.maxLife) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - sw.life / sw.maxLife, 3);
      sw.radius = 10 + (sw.maxRadius - 10) * ease;
    }

    // Signature Joker Board VFX
    for (let i = this.jokerVfx.length - 1; i >= 0; i--) {
      const fx = this.jokerVfx[i];
      fx.life += clampedDt;
      if (fx.life >= fx.maxLife) {
        this.jokerVfx.splice(i, 1);
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += clampedDt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;
      p.vy += 320 * clampedDt;
      p.vx *= Math.pow(0.18, clampedDt);
      p.rotation += p.vRot * clampedDt;
    }

    // Floating texts
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life += clampedDt;
      if (ft.life >= ft.maxLife) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * clampedDt;
      ft.vy *= Math.pow(0.28, clampedDt);
    }
  }

  /** Renders domino-wave tiles swelling white-hot before shattering */
  public renderClearingTiles(
    ctx: CanvasRenderingContext2D,
    board: BoardRect
  ): void {
    for (const tile of this.clearingTiles) {
      const palette = BLOCK_PALETTES[tile.color];
      const cx = board.x + (tile.col + 0.5) * board.cellSize;
      const cy = board.y + (tile.row + 0.5) * board.cellSize;
      const inset = Math.max(1.5, board.cellSize * 0.055);
      const size = board.cellSize - inset * 2;
      const radius = Math.max(3.2, size * 0.18);

      const waiting = tile.delay > 0;
      const t = waiting ? 0 : Math.min(1, tile.elapsed / tile.duration);
      // Swell up 1.0 -> 1.24 then implode/vanish as shards erupt
      const scale = waiting
        ? 1.04
        : t < 0.5
          ? 1 + (t / 0.5) * 0.24
          : Math.max(0.05, 1.24 * (1 - (t - 0.5) / 0.5));
      const alpha = waiting ? 1 : t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.45);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);

      const half = size / 2;
      ctx.shadowColor = '#ffd55a';
      ctx.shadowBlur = waiting ? 10 : 20;
      ctx.fillStyle = waiting ? palette.light : '#fff9dc';
      ctx.beginPath();
      ctx.roundRect(-half, -half, size, size, radius);
      ctx.fill();

      ctx.lineWidth = 2;
      ctx.strokeStyle = BOARD_THEME.chassisInk;
      ctx.stroke();
      ctx.restore();
    }
  }

  public renderBoardOverlay(
    ctx: CanvasRenderingContext2D,
    board: BoardRect
  ): void {
    // 1. Line clear energy ribbons
    for (const flash of this.lineFlashes) {
      const t = flash.life / flash.maxLife;
      const alpha = Math.pow(1 - t, 1.45);
      const thickness = board.cellSize * (1 + t * 0.45);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = flash.color;
      ctx.shadowBlur = 22;

      if (flash.orientation === 'row') {
        const cy = board.y + (flash.index + 0.5) * board.cellSize;
        const grad = ctx.createLinearGradient(
          board.x,
          cy - thickness / 2,
          board.x,
          cy + thickness / 2
        );
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.35, flash.color);
        grad.addColorStop(0.5, '#ffffff');
        grad.addColorStop(0.65, flash.color);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(board.x - 4, cy - thickness / 2, board.size + 8, thickness);
      } else {
        const cx = board.x + (flash.index + 0.5) * board.cellSize;
        const grad = ctx.createLinearGradient(
          cx - thickness / 2,
          board.y,
          cx + thickness / 2,
          board.y
        );
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.35, flash.color);
        grad.addColorStop(0.5, '#ffffff');
        grad.addColorStop(0.65, flash.color);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(cx - thickness / 2, board.y - 4, thickness, board.size + 8);
      }
      ctx.restore();
    }

    // 2. Signature Joker Board VFX!
    for (const fx of this.jokerVfx) {
      const t = fx.life / fx.maxLife;
      const alpha = Math.pow(1 - t, 1.35);

      ctx.save();
      if (fx.kind === 'pillar_beam') {
        const cx = board.x + (fx.col + 0.5) * board.cellSize;
        const w = board.cellSize * (1.05 - t * 0.5);
        ctx.globalAlpha = alpha * 0.9;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 24;
        const grad = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
        grad.addColorStop(0, 'rgba(0, 147, 255, 0)');
        grad.addColorStop(0.3, fx.color);
        grad.addColorStop(0.5, '#ffffff');
        grad.addColorStop(0.7, fx.color);
        grad.addColorStop(1, 'rgba(0, 147, 255, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(cx - w / 2, board.y - 12, w, board.size + 24);
      } else if (fx.kind === 'speed_streak') {
        const cy = board.y + (fx.row + 0.5) * board.cellSize;
        const h = board.cellSize * (0.95 - t * 0.45);
        const sweepX = board.x - board.size * 0.2 + t * board.size * 1.4;
        ctx.globalAlpha = alpha * 0.95;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 22;
        const grad = ctx.createLinearGradient(sweepX - board.size * 0.8, 0, sweepX, 0);
        grad.addColorStop(0, 'rgba(254, 76, 64, 0)');
        grad.addColorStop(0.65, fx.color);
        grad.addColorStop(1, '#fff5b8');
        ctx.fillStyle = grad;
        ctx.fillRect(board.x - 6, cy - h / 2, board.size + 12, h);
      } else if (fx.kind === 'crosshair') {
        const ix = board.x + (fx.col + 0.5) * board.cellSize;
        const iy = board.y + (fx.row + 0.5) * board.cellSize;
        const ringR = board.cellSize * (0.65 + (1 - Math.pow(1 - t, 2)) * 1.15);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#64e5f7';
        ctx.shadowColor = '#64e5f7';
        ctx.shadowBlur = 18;
        ctx.lineWidth = 3.2;

        // Cross lasers spanning full row & col
        ctx.beginPath();
        ctx.moveTo(board.x, iy);
        ctx.lineTo(board.x + board.size, iy);
        ctx.moveTo(ix, board.y);
        ctx.lineTo(ix, board.y + board.size);
        ctx.stroke();

        // Rotating lock-on reticle
        ctx.strokeStyle = '#ffd55a';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(ix, iy, ringR, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === 'lightning_bolt') {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = fx.color;
        ctx.shadowColor = '#ffd55a';
        ctx.shadowBlur = 22;
        ctx.lineWidth = 4.2 * (1 - t * 0.5);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        fx.points.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
      } else if (fx.kind === 'blueprint_scan') {
        const scanY = board.y + t * board.size;
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = '#5cc2ff';
        ctx.shadowColor = '#0093ff';
        ctx.shadowBlur = 18;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(board.x, scanY);
        ctx.lineTo(board.x + board.size, scanY);
        ctx.stroke();

        ctx.fillStyle = 'rgba(0, 147, 255, 0.14)';
        ctx.fillRect(board.x, Math.max(board.y, scanY - 36), board.size, 36);
      } else if (fx.kind === 'sunburst') {
        const cx = board.x + board.size / 2;
        const cy = board.y + board.size / 2;
        const r = board.size * (0.25 + t * 0.55);
        ctx.globalAlpha = alpha * 0.65;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.45, fx.color);
        g.addColorStop(1, 'rgba(100, 229, 247, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'edge_fire') {
        ctx.globalAlpha = alpha * 0.92;
        ctx.strokeStyle = fx.color;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 26;
        ctx.lineWidth = 6 + (1 - t) * 5;
        ctx.beginPath();
        ctx.roundRect(board.x - 2, board.y - 2, board.size + 4, board.size + 4, 10);
        ctx.stroke();
      } else if (fx.kind === 'prism_rays') {
        const cx = board.x + board.size / 2;
        const cy = board.y + board.size / 2;
        ctx.globalAlpha = alpha * 0.85;
        ctx.translate(cx, cy);
        ctx.rotate(t * 1.1);
        ctx.strokeStyle = fx.color;
        ctx.shadowColor = fx.color;
        ctx.shadowBlur = 18;
        ctx.lineWidth = 3.2;
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          const len = board.size * (0.25 + t * 0.42);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
          ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  public renderForeground(ctx: CanvasRenderingContext2D): void {
    // Expanding board shockwaves
    for (const sw of this.shockwaves) {
      if (sw.delay > 0) continue;
      const t = sw.life / sw.maxLife;
      const alpha = Math.pow(1 - t, 1.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = sw.color;
      ctx.shadowColor = sw.color;
      ctx.shadowBlur = 16;
      ctx.lineWidth = Math.max(1, sw.lineWidth * (1 - t * 0.7));
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      const t = p.life / p.maxLife;
      const alpha = 1 - t * t;
      const scale = 1 - t * 0.6;

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.shadowColor = p.glow;
      ctx.shadowBlur = 10;
      ctx.fillStyle = p.color;

      const s = p.size * scale;
      if (p.shape === 'coin') {
        // Spinning golden arcade coin
        const flip = Math.max(0.25, Math.abs(Math.cos(p.life * 18)));
        ctx.scale(flip, 1);
        ctx.fillStyle = '#ffd55a';
        ctx.strokeStyle = '#0d1017';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, s, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (p.shape === 'star') {
        const inner = s * 0.35;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          const r = k % 2 === 0 ? s : inner;
          if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === 'square') {
        const r = Math.max(1.5, s * 0.25);
        ctx.beginPath();
        ctx.roundRect(-s / 2, -s / 2, s, s, r);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating score / combo texts
    for (const ft of this.floatingTexts) {
      const t = ft.life / ft.maxLife;
      const popScale =
        t < 0.16
          ? 0.55 + (t / 0.16) * 0.62
          : t < 0.3
            ? 1.17 - ((t - 0.16) / 0.14) * 0.17
            : 1;
      const alpha = t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(ft.x, ft.y);
      ctx.scale(popScale * ft.scale, popScale * ft.scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = '900 24px "Consolas", "Trebuchet MS", sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(10, 12, 18, 0.95)';
      ctx.shadowColor = ft.glow;
      ctx.shadowBlur = 14;
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);

      if (ft.subText) {
        ctx.font = '900 13px "Consolas", "Trebuchet MS", sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeText(ft.subText, 0, 22);
        ctx.fillStyle = '#ffd55a';
        ctx.fillText(ft.subText, 0, 22);
      }

      ctx.restore();
    }
  }
}
