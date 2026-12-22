import { canPieceFitAnywhere, findNearClearLines } from '../core/grid';
import { type PowerTargetMode } from '../core/powers';
import {
  type BlockColorId,
  type Grid,
  GRID_SIZE,
  HAND_SIZE,
  type HandSlot,
  type Piece,
  type PlacementPreview,
} from '../core/types';
import { type BoardRect, EffectsManager } from './effects';
import { BLOCK_PALETTES, BOARD_THEME } from './theme';

export interface TraySlotRect {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly centerY: number;
}

export interface CanvasLayout {
  readonly width: number;
  readonly height: number;
  readonly board: BoardRect;
  readonly boardFramePadding: number;
  readonly trayCellSize: number;
  readonly traySlots: readonly TraySlotRect[];
}

export interface ActiveDragRenderState {
  readonly slotIndex: number;
  readonly piece: Piece;
  readonly centerX: number;
  readonly centerY: number;
  readonly visualScale: number;
  readonly preview: PlacementPreview | null;
}

export interface ReturningPieceRenderState {
  readonly slotIndex: number;
  readonly piece: Piece;
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  readonly progress: number;
}

export interface PowerTargetPreviewState {
  readonly mode: Exclude<PowerTargetMode, 'instant'>;
  readonly row: number;
  readonly col: number;
}

export interface RenderFrameInput {
  readonly grid: Grid;
  readonly hand: readonly HandSlot[];
  readonly drag: ActiveDragRenderState | null;
  readonly hoverPreview?: {
    readonly slotIndex: number;
    readonly piece: Piece;
    readonly preview: PlacementPreview;
  } | null;
  readonly powerTarget?: PowerTargetPreviewState | null;
  readonly selectedSlotIndex?: number | null;
  readonly returning: ReturningPieceRenderState | null;
  readonly handDealAgeSec: number;
  readonly timeMs: number;
  readonly effects: EffectsManager;
  readonly isBossRound?: boolean;
  readonly armedDoubleMult?: boolean;
  readonly streak?: number;
}

export class BoardRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private layout: CanvasLayout;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.layout = this.computeLayout(420, 620);
  }

  public getLayout(): CanvasLayout {
    return this.layout;
  }

  public resize(cssWidth: number, cssHeight: number): CanvasLayout {
    const safeW = Math.max(280, Math.floor(cssWidth));
    const safeH = Math.max(360, Math.floor(cssHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    this.canvas.width = Math.floor(safeW * this.dpr);
    this.canvas.height = Math.floor(safeH * this.dpr);
    this.canvas.style.width = `${safeW}px`;
    this.canvas.style.height = `${safeH}px`;

    this.layout = this.computeLayout(safeW, safeH);
    return this.layout;
  }

  private computeLayout(width: number, height: number): CanvasLayout {
    const horizontalMargin = width < 440 ? 10 : 18;
    const topMargin = 6;
    const gapBetweenBoardAndTray = height < 560 ? 14 : 20;
    const bottomMargin = 10;
    const boardFramePadding = width < 440 ? 10 : 14;

    const idealTrayHeight = Math.max(
      96,
      Math.min(148, Math.floor(height * 0.24))
    );

    const maxBoardOuterW = width - horizontalMargin * 2;
    const maxBoardOuterH =
      height - topMargin - gapBetweenBoardAndTray - idealTrayHeight - bottomMargin;
    const maxBoardOuter = Math.max(
      200,
      Math.min(maxBoardOuterW, maxBoardOuterH, 560)
    );

    const cellSize = Math.floor(
      (maxBoardOuter - boardFramePadding * 2) / GRID_SIZE
    );
    const boardInnerSize = cellSize * GRID_SIZE;
    const boardOuterSize = boardInnerSize + boardFramePadding * 2;

    const totalContentHeight =
      boardOuterSize + gapBetweenBoardAndTray + idealTrayHeight;
    const startY = Math.max(
      topMargin,
      Math.floor((height - totalContentHeight) * 0.4)
    );

    const boardX = Math.floor((width - boardInnerSize) / 2);
    const boardY = startY + boardFramePadding;

    const trayY =
      boardY + boardInnerSize + boardFramePadding + gapBetweenBoardAndTray;
    const trayWidth = Math.min(
      width - horizontalMargin * 2,
      Math.max(boardOuterSize, 310)
    );
    const trayX = Math.floor((width - trayWidth) / 2);
    const slotGap = width < 440 ? 8 : 10;
    const slotWidth = (trayWidth - slotGap * (HAND_SIZE - 1)) / HAND_SIZE;

    const traySlots: TraySlotRect[] = [];
    for (let i = 0; i < HAND_SIZE; i++) {
      const sx = trayX + i * (slotWidth + slotGap);
      traySlots.push({
        index: i,
        x: sx,
        y: trayY,
        width: slotWidth,
        height: idealTrayHeight,
        centerX: sx + slotWidth / 2,
        centerY: trayY + idealTrayHeight / 2,
      });
    }

    const maxFitCellW = (slotWidth - 18) / 5;
    const maxFitCellH = (idealTrayHeight - 18) / 5;
    const trayCellSize = Math.max(
      11,
      Math.min(cellSize * 0.54, maxFitCellW, maxFitCellH)
    );

    return {
      width,
      height,
      board: {
        x: boardX,
        y: boardY,
        cellSize,
        size: boardInnerSize,
      },
      boardFramePadding,
      trayCellSize,
      traySlots,
    };
  }

  public render(input: RenderFrameInput): void {
    const { ctx } = this;
    const { width, height, board } = this.layout;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, width, height);

    // Apply screen shake + kinetic zoom-punch centered on the 8x8 board
    ctx.save();
    const zoom = input.effects.getZoomScale();
    const boardCenterX = board.x + board.size / 2;
    const boardCenterY = board.y + board.size / 2;
    ctx.translate(
      boardCenterX + input.effects.shakeOffsetX,
      boardCenterY + input.effects.shakeOffsetY
    );
    if (zoom !== 1) {
      ctx.scale(zoom, zoom);
    }
    ctx.translate(-boardCenterX, -boardCenterY);

    const activePreviewPiece =
      input.drag?.preview?.valid
        ? { piece: input.drag.piece, preview: input.drag.preview }
        : input.hoverPreview?.preview.valid
          ? { piece: input.hoverPreview.piece, preview: input.hoverPreview.preview }
          : null;

    this.drawBoardFrame(
      ctx,
      activePreviewPiece?.preview ?? null,
      input.timeMs,
      Boolean(input.isBossRound),
      Boolean(input.armedDoubleMult),
      input.streak ?? 0
    );
    this.drawNearClearWhisperPips(ctx, input.grid, input.timeMs);
    this.drawGridCells(ctx, input, activePreviewPiece);
    input.effects.renderClearingTiles(ctx, board);

    if (activePreviewPiece) {
      this.drawPreClearHighlight(
        ctx,
        activePreviewPiece.piece,
        activePreviewPiece.preview,
        input.timeMs
      );
      this.drawGhostPreview(
        ctx,
        activePreviewPiece.piece,
        activePreviewPiece.preview,
        input.timeMs
      );
    }

    if (input.powerTarget) {
      this.drawPowerTargetReticle(ctx, input.powerTarget, input.timeMs);
    }

    input.effects.renderBoardOverlay(ctx, board);
    ctx.restore();

    // Recessed matte tray & idle hand pieces
    this.drawTray(ctx, input);

    if (input.returning) {
      this.drawReturningPiece(ctx, input.returning);
    }

    if (input.drag) {
      this.drawDraggedPiece(ctx, input.drag);
    }

    ctx.save();
    ctx.translate(
      input.effects.shakeOffsetX * 0.5,
      input.effects.shakeOffsetY * 0.5
    );
    input.effects.renderForeground(ctx);
    ctx.restore();

    ctx.restore();
  }

  /**
   * Chunky Balatro tabletop chassis: solid matte slate frame, physical 3D shadow
   * cast onto the swirling felt below, and warm brass/cream inlay trim.
   */
  private drawBoardFrame(
    ctx: CanvasRenderingContext2D,
    preview: PlacementPreview | null,
    timeMs: number,
    isBossRound: boolean,
    armedDoubleMult: boolean,
    streak: number
  ): void {
    const { board, boardFramePadding: pad } = this.layout;
    const fx = board.x - pad;
    const fy = board.y - pad;
    const fs = board.size + pad * 2;
    const radius = 14;

    const willClear = Boolean(
      preview && preview.valid && preview.totalLinesCleared > 0
    );
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.012);

    ctx.save();

    // 1. Solid hard drop shadow onto the casino felt
    ctx.fillStyle = BOARD_THEME.chassisShadow;
    ctx.beginPath();
    ctx.roundRect(fx, fy + 8, fs, fs, radius);
    ctx.fill();

    // 2. Thick 3D dark extrusion underside
    ctx.fillStyle = BOARD_THEME.chassisInk;
    ctx.beginPath();
    ctx.roundRect(fx, fy + 4, fs, fs, radius);
    ctx.fill();

    // 3. Main chunky matte charcoal chassis
    ctx.fillStyle = BOARD_THEME.chassisOuter;
    ctx.beginPath();
    ctx.roundRect(fx, fy, fs, fs, radius);
    ctx.fill();

    ctx.lineWidth = 3;
    ctx.strokeStyle = BOARD_THEME.chassisInk;
    ctx.stroke();

    // 4. Warm inlay trim line (Cream -> Gold on Streak/x2 Armed -> Crimson on Boss -> Bright White on Pre-Clear)
    let trimColor: string = BOARD_THEME.inlayCream;
    if (willClear) {
      trimColor = `rgba(255, 240, 150, ${0.78 + pulse * 0.22})`;
    } else if (armedDoubleMult) {
      trimColor = '#ffd55a';
    } else if (isBossRound) {
      trimColor = BOARD_THEME.inlayBoss;
    } else if (streak >= 2) {
      trimColor = BOARD_THEME.inlayStreak;
    }

    ctx.lineWidth = armedDoubleMult ? 3 : 2;
    ctx.strokeStyle = trimColor;
    if (willClear || isBossRound || armedDoubleMult || streak >= 3) {
      ctx.shadowColor = trimColor;
      ctx.shadowBlur = 12 + pulse * 8;
    }
    ctx.beginPath();
    ctx.roundRect(fx + 5, fy + 5, fs - 10, fs - 10, radius - 4);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 5. Recessed inner playing well
    ctx.fillStyle = BOARD_THEME.wellBg;
    ctx.beginPath();
    ctx.roundRect(board.x - 3, board.y - 3, board.size + 6, board.size + 6, 8);
    ctx.fill();

    ctx.restore();
  }

  /**
   * Subtle golden whisper pips on the board rim for rows/cols at 7/8 occupancy
   * (1 cell away from clearing!) — boosts Block Blast spatial flow immediately.
   */
  private drawNearClearWhisperPips(
    ctx: CanvasRenderingContext2D,
    grid: Grid,
    timeMs: number
  ): void {
    const { nearRows, nearCols } = findNearClearLines(grid);
    if (nearRows.length === 0 && nearCols.length === 0) return;

    const { board } = this.layout;
    const pulse = 0.55 + 0.45 * Math.sin(timeMs * 0.008);

    ctx.save();
    ctx.fillStyle = '#ffd55a';
    ctx.shadowColor = '#f5a623';
    ctx.shadowBlur = 8;
    ctx.globalAlpha = 0.5 + pulse * 0.45;

    for (const r of nearRows) {
      const cy = board.y + (r + 0.5) * board.cellSize;
      ctx.beginPath();
      ctx.arc(board.x - 6, cy, 2.8, 0, Math.PI * 2);
      ctx.arc(board.x + board.size + 6, cy, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const c of nearCols) {
      const cx = board.x + (c + 0.5) * board.cellSize;
      ctx.beginPath();
      ctx.arc(cx, board.y - 6, 2.8, 0, Math.PI * 2);
      ctx.arc(cx, board.y + board.size + 6, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Renders tactile 3x3 Bomb blast zone or Row Laser targeting beam on the 8x8 board */
  private drawPowerTargetReticle(
    ctx: CanvasRenderingContext2D,
    target: PowerTargetPreviewState,
    timeMs: number
  ): void {
    const { board } = this.layout;
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.015);

    ctx.save();
    if (target.mode === 'board_cell') {
      const r0 = Math.max(0, target.row - 1);
      const r1 = Math.min(GRID_SIZE - 1, target.row + 1);
      const c0 = Math.max(0, target.col - 1);
      const c1 = Math.min(GRID_SIZE - 1, target.col + 1);

      const x = board.x + c0 * board.cellSize;
      const y = board.y + r0 * board.cellSize;
      const w = (c1 - c0 + 1) * board.cellSize;
      const h = (r1 - r0 + 1) * board.cellSize;

      ctx.fillStyle = `rgba(254, 76, 64, ${0.22 + pulse * 0.16})`;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, w - 4, h - 4, 8);
      ctx.fill();

      ctx.strokeStyle = '#ffd55a';
      ctx.shadowColor = '#fe4c40';
      ctx.shadowBlur = 14 + pulse * 8;
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (target.mode === 'board_row') {
      const ry = board.y + target.row * board.cellSize;
      ctx.fillStyle = `rgba(0, 147, 255, ${0.22 + pulse * 0.16})`;
      ctx.beginPath();
      ctx.roundRect(board.x + 2, ry + 2, board.size - 4, board.cellSize - 4, 7);
      ctx.fill();

      ctx.strokeStyle = '#64e5f7';
      ctx.shadowColor = '#0093ff';
      ctx.shadowBlur = 16 + pulse * 8;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawGridCells(
    ctx: CanvasRenderingContext2D,
    input: RenderFrameInput,
    activePreview: { readonly piece: Piece; readonly preview: PlacementPreview } | null
  ): void {
    const { board } = this.layout;
    const preview = activePreview?.preview;
    const clearRowSet = new Set(preview?.valid ? preview.clearedRows : []);
    const clearColSet = new Set(preview?.valid ? preview.clearedCols : []);
    const pulse = 0.5 + 0.5 * Math.sin(input.timeMs * 0.013);
    const dragAccent = activePreview
      ? BLOCK_PALETTES[activePreview.piece.color]
      : null;

    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const x = board.x + c * board.cellSize;
        const y = board.y + r * board.cellSize;
        const inset = Math.max(2, board.cellSize * 0.065);
        const w = board.cellSize - inset * 2;
        const radius = Math.max(3.5, w * 0.16);

        // Tactile recessed socket well
        ctx.fillStyle =
          (r + c) % 2 === 0
            ? BOARD_THEME.cellEmptyBg
            : BOARD_THEME.cellEmptyAltBg;
        ctx.beginPath();
        ctx.roundRect(x + inset, y + inset, w, w, radius);
        ctx.fill();

        // Top inner recess shadow lip
        ctx.fillStyle = BOARD_THEME.cellEmptyShadow;
        ctx.beginPath();
        ctx.roundRect(x + inset, y + inset, w, Math.max(2.2, w * 0.09), radius);
        ctx.fill();

        ctx.strokeStyle = BOARD_THEME.cellEmptyBorder;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x + inset, y + inset, w, w, radius);
        ctx.stroke();

        const cell = input.grid[r][c];
        if (cell.kind !== 'empty') {
          const motion = input.effects.getCellMotion(r, c);
          const flashAlpha = input.effects.getCellFlashAlpha(r, c);
          const willClearCell = clearRowSet.has(r) || clearColSet.has(c);

          // Pre-clear anticipation micro-vibration before dropping!
          const jitterX = willClearCell
            ? Math.sin(input.timeMs * 0.055 + r * 3 + c * 5) * 1.15
            : 0;
          const jitterY = willClearCell
            ? Math.cos(input.timeMs * 0.062 + r * 4 + c * 2) * 1.15
            : 0;

          this.drawBlockCell(
            ctx,
            x + motion.offsetX + jitterX,
            y + motion.offsetY + jitterY,
            board.cellSize,
            cell.kind === 'stone' ? 'stone' : cell.color,
            {
              scale: motion.scale * (willClearCell ? 1.03 : 1),
              glowBoost: willClearCell ? 0.7 + pulse * 0.45 : flashAlpha * 0.9,
              tintOverride:
                willClearCell && dragAccent ? dragAccent.light : undefined,
              highlightPulse: willClearCell ? pulse : flashAlpha,
            }
          );
        }
      }
    }
  }

  private drawPreClearHighlight(
    ctx: CanvasRenderingContext2D,
    piece: Piece,
    preview: PlacementPreview,
    timeMs: number
  ): void {
    if (preview.totalLinesCleared === 0) return;

    const { board } = this.layout;
    const palette = BLOCK_PALETTES[piece.color];
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.014);

    ctx.save();
    for (const r of preview.clearedRows) {
      const ry = board.y + r * board.cellSize;
      ctx.save();
      ctx.fillStyle = palette.light;
      ctx.globalAlpha = 0.18 + pulse * 0.16;
      ctx.beginPath();
      ctx.roundRect(board.x + 1, ry + 1, board.size - 2, board.cellSize - 2, 7);
      ctx.fill();

      ctx.globalAlpha = 0.78 + pulse * 0.22;
      ctx.strokeStyle = '#fff6c2';
      ctx.shadowColor = palette.base;
      ctx.shadowBlur = 14 + pulse * 8;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();
    }

    for (const c of preview.clearedCols) {
      const cx = board.x + c * board.cellSize;
      ctx.save();
      ctx.fillStyle = palette.light;
      ctx.globalAlpha = 0.18 + pulse * 0.16;
      ctx.beginPath();
      ctx.roundRect(cx + 1, board.y + 1, board.cellSize - 2, board.size - 2, 7);
      ctx.fill();

      ctx.globalAlpha = 0.78 + pulse * 0.22;
      ctx.strokeStyle = '#fff6c2';
      ctx.shadowColor = palette.base;
      ctx.shadowBlur = 14 + pulse * 8;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawGhostPreview(
    ctx: CanvasRenderingContext2D,
    piece: Piece,
    preview: PlacementPreview,
    timeMs: number
  ): void {
    const { board } = this.layout;
    const palette = BLOCK_PALETTES[piece.color];
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.012);
    const willClear = preview.totalLinesCleared > 0;

    for (const coord of preview.cells) {
      const x = board.x + coord.col * board.cellSize;
      const y = board.y + coord.row * board.cellSize;
      const inset = Math.max(2.5, board.cellSize * 0.075);
      const w = board.cellSize - inset * 2;
      const r = Math.max(4, w * 0.18);

      ctx.save();
      ctx.globalAlpha = willClear ? 0.62 + pulse * 0.2 : 0.42;
      ctx.fillStyle = palette.base;
      ctx.beginPath();
      ctx.roundRect(x + inset, y + inset, w, w, r);
      ctx.fill();

      ctx.globalAlpha = 0.95;
      ctx.lineWidth = willClear ? 2.5 : 2;
      ctx.strokeStyle = willClear ? '#fff6c2' : palette.border;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawTray(ctx: CanvasRenderingContext2D, input: RenderFrameInput): void {
    const { traySlots, trayCellSize } = this.layout;
    if (traySlots.length === 0) return;

    // Unified chunky charcoal tray dock holding the 3 recessed slots
    const first = traySlots[0];
    const last = traySlots[traySlots.length - 1];
    const dockPad = 7;
    const dx = first.x - dockPad;
    const dy = first.y - dockPad;
    const dw = last.x + last.width - first.x + dockPad * 2;
    const dh = first.height + dockPad * 2;

    ctx.save();
    ctx.fillStyle = BOARD_THEME.chassisShadow;
    ctx.beginPath();
    ctx.roundRect(dx, dy + 6, dw, dh, 14);
    ctx.fill();

    ctx.fillStyle = BOARD_THEME.trayDockBg;
    ctx.strokeStyle = BOARD_THEME.chassisInk;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(dx, dy, dw, dh, 14);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < HAND_SIZE; i++) {
      const slot = traySlots[i];
      const piece = input.hand[i];
      const isDraggingThis = input.drag?.slotIndex === i;
      const isReturningThis = input.returning?.slotIndex === i;
      const isSelectedThis = input.selectedSlotIndex === i && !isDraggingThis;

      // Recessed matte slot well (glows warm gold when Click-Selected!)
      ctx.save();
      ctx.fillStyle = isSelectedThis ? '#232c3d' : BOARD_THEME.traySlotBg;
      ctx.strokeStyle =
        isDraggingThis || isSelectedThis
          ? BOARD_THEME.traySlotActiveBorder
          : BOARD_THEME.traySlotBorder;
      ctx.lineWidth = isDraggingThis || isSelectedThis ? 2.8 : 2;
      if (isSelectedThis) {
        ctx.shadowColor = 'rgba(245, 166, 35, 0.55)';
        ctx.shadowBlur = 12;
      }
      ctx.beginPath();
      ctx.roundRect(slot.x, slot.y, slot.width, slot.height, 9);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      if (!piece || isDraggingThis || isReturningThis) {
        continue;
      }

      const playable = canPieceFitAnywhere(input.grid, piece);

      // Staggered spring-in deal animation + subtle Balatro idle float
      const staggerDelay = i * 0.055;
      const localAge = Math.max(0, input.handDealAgeSec - staggerDelay);
      const dealProgress = Math.min(1, localAge / 0.24);
      const easedScale =
        dealProgress < 1
          ? 0.25 + 0.75 * (1 - Math.pow(1 - dealProgress, 3))
          : 1;
      const yOffset = (1 - easedScale) * 20;
      const selectLift = isSelectedThis ? -5 : 0;
      const selectScale = isSelectedThis ? 1.09 : 1;
      const idleBob = playable
        ? Math.sin(input.timeMs * 0.0028 + i * 1.9) * 1.8
        : 0;

      ctx.save();
      ctx.globalAlpha = playable ? 1 : 0.34;
      this.drawPieceCentered(
        ctx,
        piece,
        slot.centerX,
        slot.centerY + yOffset + idleBob + selectLift,
        trayCellSize * easedScale * selectScale,
        { glow: isSelectedThis, dropShadow: playable }
      );
      ctx.restore();
    }
  }

  private drawReturningPiece(
    ctx: CanvasRenderingContext2D,
    returning: ReturningPieceRenderState
  ): void {
    const { board, trayCellSize } = this.layout;
    const t = 1 - Math.pow(1 - returning.progress, 3);
    const cx = returning.fromX + (returning.toX - returning.fromX) * t;
    const cy = returning.fromY + (returning.toY - returning.fromY) * t;
    const cellSize = board.cellSize + (trayCellSize - board.cellSize) * t;

    this.drawPieceCentered(ctx, returning.piece, cx, cy, cellSize, {
      dropShadow: true,
    });
  }

  private drawDraggedPiece(
    ctx: CanvasRenderingContext2D,
    drag: ActiveDragRenderState
  ): void {
    const { board, trayCellSize } = this.layout;
    const cellSize =
      trayCellSize + (board.cellSize - trayCellSize) * drag.visualScale;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 9;
    this.drawPieceCentered(
      ctx,
      drag.piece,
      drag.centerX,
      drag.centerY,
      cellSize * 1.03,
      { liftAlpha: 0.98 }
    );
    ctx.restore();
  }

  private drawPieceCentered(
    ctx: CanvasRenderingContext2D,
    piece: Piece,
    centerX: number,
    centerY: number,
    cellSize: number,
    options: { glow?: boolean; liftAlpha?: number; dropShadow?: boolean } = {}
  ): void {
    const totalW = piece.width * cellSize;
    const totalH = piece.height * cellSize;
    const originX = centerX - totalW / 2;
    const originY = centerY - totalH / 2;

    ctx.save();
    if (options.liftAlpha !== undefined) {
      ctx.globalAlpha = options.liftAlpha;
    }
    if (options.dropShadow) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 4;
    }
    for (const offset of piece.cells) {
      this.drawBlockCell(
        ctx,
        originX + offset.col * cellSize,
        originY + offset.row * cellSize,
        cellSize,
        piece.color,
        {
          glowBoost: options.glow ? 0.35 : 0,
        }
      );
    }
    ctx.restore();
  }

  /**
   * Chunky retro-tactile arcade tile: crisp dark ink outline, sturdy 3D bottom lip,
   * flat-shaded vintage highlight — crisp and handmade, zero muddy blur!
   */
  private drawBlockCell(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    cellSize: number,
    colorId: BlockColorId | 'stone',
    options: {
      scale?: number;
      glowBoost?: number;
      tintOverride?: string;
      highlightPulse?: number;
    } = {}
  ): void {
    const palette = BLOCK_PALETTES[colorId];
    const scale = options.scale ?? 1;
    const inset = Math.max(1.5, cellSize * 0.055);
    const size = cellSize - inset * 2;
    const radius = Math.max(3.2, size * 0.18);
    const depth = Math.max(2.5, size * 0.13);

    const cx = x + cellSize / 2;
    const cy = y + cellSize / 2;

    ctx.save();
    ctx.translate(cx, cy);
    if (scale !== 1) {
      ctx.scale(scale, scale);
    }

    const half = size / 2;

    // Only glow strongly on pre-clear highlight so resting tiles stay sharp and punchy!
    if ((options.glowBoost ?? 0) > 0) {
      ctx.shadowColor = options.tintOverride ?? palette.glow;
      ctx.shadowBlur = 10 + (options.glowBoost ?? 0) * 14;
    }

    // 1. Sturdy dark 3D bottom extrusion
    ctx.fillStyle = palette.dark;
    ctx.beginPath();
    ctx.roundRect(-half, -half, size, size, radius);
    ctx.fill();
    ctx.shadowBlur = 0;

    // 2. Raised vibrant tactile face
    const faceH = size - depth;
    ctx.fillStyle = palette.base;
    ctx.beginPath();
    ctx.roundRect(-half, -half, size, faceH, radius);
    ctx.fill();

    // 3. Crisp stepped top bevel highlight (chunky retro toy-block feel)
    const topBarH = Math.max(2.4, faceH * 0.24);
    const padX = Math.max(2, size * 0.1);
    ctx.fillStyle = palette.light;
    ctx.beginPath();
    ctx.roundRect(
      -half + padX,
      -half + Math.max(1.5, size * 0.07),
      size - padX * 2,
      topBarH,
      Math.max(1.5, radius * 0.5)
    );
    ctx.fill();

    // Crisp bright pixel catchlight in upper-left corner
    if (size >= 20 && colorId !== 'stone') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      const dot = Math.max(2, size * 0.09);
      ctx.fillRect(-half + padX + 1.5, -half + padX + 0.5, dot, dot * 0.7);
    }

    // 4. Pre-clear flash overlay
    if ((options.highlightPulse ?? 0) > 0) {
      ctx.fillStyle = `rgba(255, 252, 224, ${0.22 + (options.highlightPulse ?? 0) * 0.34})`;
      ctx.beginPath();
      ctx.roundRect(-half, -half, size, size, radius);
      ctx.fill();
    }

    // 5. Boss Stone block rivets + carved fracture lines
    if (colorId === 'stone') {
      const rOff = half * 0.65;
      ctx.fillStyle = '#a3b0c4';
      const rivet = Math.max(1.6, size * 0.075);
      for (const [rx, ry] of [
        [-rOff, -rOff],
        [rOff - rivet, -rOff],
        [-rOff, rOff - depth * 0.65],
        [rOff - rivet, rOff - depth * 0.65],
      ]) {
        ctx.fillRect(rx, ry, rivet, rivet);
      }

      ctx.strokeStyle = '#141821';
      ctx.lineWidth = Math.max(1.6, size * 0.075);
      ctx.beginPath();
      ctx.moveTo(-half * 0.52, -half * 0.32);
      ctx.lineTo(-half * 0.04, half * 0.06);
      ctx.lineTo(half * 0.46, -half * 0.16);
      ctx.moveTo(-half * 0.04, half * 0.06);
      ctx.lineTo(half * 0.16, half * 0.44);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(254, 76, 64, 0.55)';
      ctx.lineWidth = Math.max(0.9, size * 0.032);
      ctx.stroke();
    }

    // 6. Signature dark ink outline around every tile (makes blocks POP like indie pixel art!)
    ctx.lineWidth = Math.max(1.4, size * 0.052);
    ctx.strokeStyle =
      (options.highlightPulse ?? 0) > 0 ? '#fff6c2' : BOARD_THEME.chassisInk;
    ctx.beginPath();
    ctx.roundRect(-half + 0.5, -half + 0.5, size - 1, size - 1, radius);
    ctx.stroke();

    ctx.restore();
  }
}
