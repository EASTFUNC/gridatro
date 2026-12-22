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

/**
 * 60 FPS hardware-friendly tabletop board renderer.
 * Pre-bakes the wooden chassis + all 64 recessed sockets onto an offscreen canvas
 * and caches grid/hand playability checks so dragging stays locked at 60 FPS on mobile!
 */
export class BoardRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private layout: CanvasLayout;
  private dpr = 1;

  // Offscreen static cache for board chassis + 64 sockets + tray dock
  private readonly staticCache: HTMLCanvasElement;
  private readonly staticCtx: CanvasRenderingContext2D;
  private staticCacheKey = '';

  // Memoized grid/hand queries so we never scan 64 cells 60 times/sec while dragging
  private cachedNearGrid: Grid | null = null;
  private cachedNearLines: {
    readonly nearRows: readonly number[];
    readonly nearCols: readonly number[];
  } = { nearRows: [], nearCols: [] };

  private cachedPlayGrid: Grid | null = null;
  private cachedPlayHand: readonly HandSlot[] | null = null;
  private cachedPlayable: [boolean, boolean, boolean] = [true, true, true];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;

    this.staticCache = document.createElement('canvas');
    const sctx = this.staticCache.getContext('2d');
    if (!sctx) {
      throw new Error('Could not initialize static board cache');
    }
    this.staticCtx = sctx;

    this.layout = this.computeLayout(420, 620);
  }

  public getLayout(): CanvasLayout {
    return this.layout;
  }

  public resize(cssWidth: number, cssHeight: number): CanvasLayout {
    const safeW = Math.max(280, Math.floor(cssWidth));
    const safeH = Math.max(360, Math.floor(cssHeight));
    // Cap DPR to 1.75 on phones (Redmi Note 9 Pro = 2.75x) -> crisp visuals at half the GPU fill cost!
    const maxDpr = safeW < 520 ? 1.75 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

    this.canvas.width = Math.floor(safeW * this.dpr);
    this.canvas.height = Math.floor(safeH * this.dpr);
    this.canvas.style.width = `${safeW}px`;
    this.canvas.style.height = `${safeH}px`;

    this.layout = this.computeLayout(safeW, safeH);
    this.staticCacheKey = ''; // Force rebake
    return this.layout;
  }

  private computeLayout(width: number, height: number): CanvasLayout {
    const horizontalMargin = width < 440 ? 8 : 18;
    const topMargin = 4;
    const gapBetweenBoardAndTray = height < 560 ? 12 : 18;
    const bottomMargin = 8;
    const boardFramePadding = width < 440 ? 9 : 14;

    const idealTrayHeight = Math.max(
      92,
      Math.min(144, Math.floor(height * 0.23))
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
      Math.floor((height - totalContentHeight) * 0.42)
    );

    const boardX = Math.floor((width - boardInnerSize) / 2);
    const boardY = startY + boardFramePadding;

    const trayY =
      boardY + boardInnerSize + boardFramePadding + gapBetweenBoardAndTray;
    const trayWidth = Math.min(
      width - horizontalMargin * 2,
      Math.max(boardOuterSize, 300)
    );
    const trayX = Math.floor((width - trayWidth) / 2);
    const slotGap = width < 440 ? 7 : 10;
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

    const maxFitCellW = (slotWidth - 16) / 5;
    const maxFitCellH = (idealTrayHeight - 16) / 5;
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

  private ensureStaticBoardCache(
    isBossRound: boolean,
    armedDoubleMult: boolean,
    streakHot: boolean
  ): void {
    const { width, height, board, boardFramePadding: pad } = this.layout;
    const key = `${width}x${height}@${this.dpr}:${isBossRound ? 1 : 0}:${armedDoubleMult ? 1 : 0}:${streakHot ? 1 : 0}`;
    if (key === this.staticCacheKey) return;
    this.staticCacheKey = key;

    this.staticCache.width = Math.floor(width * this.dpr);
    this.staticCache.height = Math.floor(height * this.dpr);
    const sctx = this.staticCtx;
    sctx.save();
    sctx.scale(this.dpr, this.dpr);
    sctx.clearRect(0, 0, width, height);

    const fx = board.x - pad;
    const fy = board.y - pad;
    const fs = board.size + pad * 2;
    const radius = 13;

    // 1. Hard drop shadow + solid 3D wooden extrusion
    sctx.fillStyle = BOARD_THEME.chassisShadow;
    sctx.beginPath();
    sctx.roundRect(fx, fy + 7, fs, fs, radius);
    sctx.fill();

    sctx.fillStyle = BOARD_THEME.chassisInk;
    sctx.beginPath();
    sctx.roundRect(fx, fy + 3.5, fs, fs, radius);
    sctx.fill();

    // 2. Warm walnut matte chassis + top rim highlight
    sctx.fillStyle = BOARD_THEME.chassisOuter;
    sctx.beginPath();
    sctx.roundRect(fx, fy, fs, fs, radius);
    sctx.fill();

    sctx.lineWidth = 2.5;
    sctx.strokeStyle = BOARD_THEME.chassisInk;
    sctx.stroke();

    // 3. Antique brass / crimson / gold inlay trim
    const trimColor = armedDoubleMult
      ? '#ffd46e'
      : isBossRound
        ? BOARD_THEME.inlayBoss
        : streakHot
          ? BOARD_THEME.inlayStreak
          : BOARD_THEME.inlayCream;

    sctx.lineWidth = armedDoubleMult ? 2.5 : 1.75;
    sctx.strokeStyle = trimColor;
    sctx.beginPath();
    sctx.roundRect(fx + 4.5, fy + 4.5, fs - 9, fs - 9, radius - 4);
    sctx.stroke();

    // 4. Recessed inner playing well
    sctx.fillStyle = BOARD_THEME.wellBg;
    sctx.beginPath();
    sctx.roundRect(board.x - 2.5, board.y - 2.5, board.size + 5, board.size + 5, 7);
    sctx.fill();

    // 5. All 64 recessed empty sockets pre-rendered ONCE!
    const inset = Math.max(2, board.cellSize * 0.062);
    const w = board.cellSize - inset * 2;
    const cellRadius = Math.max(3.5, w * 0.16);
    const lipH = Math.max(2, w * 0.085);

    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const x = board.x + c * board.cellSize;
        const y = board.y + r * board.cellSize;

        sctx.fillStyle =
          (r + c) % 2 === 0
            ? BOARD_THEME.cellEmptyBg
            : BOARD_THEME.cellEmptyAltBg;
        sctx.beginPath();
        sctx.roundRect(x + inset, y + inset, w, w, cellRadius);
        sctx.fill();

        sctx.fillStyle = BOARD_THEME.cellEmptyShadow;
        sctx.beginPath();
        sctx.roundRect(x + inset, y + inset, w, lipH, cellRadius);
        sctx.fill();

        sctx.strokeStyle = BOARD_THEME.cellEmptyBorder;
        sctx.lineWidth = 1;
        sctx.stroke();
      }
    }

    sctx.restore();
  }

  private getNearClearLinesCached(grid: Grid) {
    if (grid !== this.cachedNearGrid) {
      this.cachedNearGrid = grid;
      this.cachedNearLines = findNearClearLines(grid);
    }
    return this.cachedNearLines;
  }

  private getPlayableCached(
    grid: Grid,
    hand: readonly HandSlot[]
  ): readonly [boolean, boolean, boolean] {
    if (grid !== this.cachedPlayGrid || hand !== this.cachedPlayHand) {
      this.cachedPlayGrid = grid;
      this.cachedPlayHand = hand;
      this.cachedPlayable = [
        hand[0] ? canPieceFitAnywhere(grid, hand[0]) : false,
        hand[1] ? canPieceFitAnywhere(grid, hand[1]) : false,
        hand[2] ? canPieceFitAnywhere(grid, hand[2]) : false,
      ];
    }
    return this.cachedPlayable;
  }

  public render(input: RenderFrameInput): void {
    const { ctx } = this;
    const { width, height, board } = this.layout;

    this.ensureStaticBoardCache(
      Boolean(input.isBossRound),
      Boolean(input.armedDoubleMult),
      (input.streak ?? 0) >= 2
    );

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, width, height);

    // Apply screen shake + zoom punch centered on the 8x8 board
    ctx.save();
    const zoom = input.effects.getZoomScale();
    const hasMotion =
      zoom !== 1 ||
      input.effects.shakeOffsetX !== 0 ||
      input.effects.shakeOffsetY !== 0;

    if (hasMotion) {
      const boardCenterX = board.x + board.size / 2;
      const boardCenterY = board.y + board.size / 2;
      ctx.translate(
        boardCenterX + input.effects.shakeOffsetX,
        boardCenterY + input.effects.shakeOffsetY
      );
      if (zoom !== 1) ctx.scale(zoom, zoom);
      ctx.translate(-boardCenterX, -boardCenterY);
    }

    // 1 single drawImage blits the entire wooden chassis + all 64 recessed sockets!
    ctx.drawImage(this.staticCache, 0, 0, width, height);

    const activePreviewPiece =
      input.drag?.preview?.valid
        ? { piece: input.drag.piece, preview: input.drag.preview }
        : input.hoverPreview?.preview.valid
          ? { piece: input.hoverPreview.piece, preview: input.hoverPreview.preview }
          : null;

    // Bright gold highlight frame when a drop will clear lines!
    if (activePreviewPiece && activePreviewPiece.preview.totalLinesCleared > 0) {
      const pad = this.layout.boardFramePadding;
      const pulse = 0.5 + 0.5 * Math.sin(input.timeMs * 0.012);
      ctx.strokeStyle = `rgba(255, 232, 138, ${0.72 + pulse * 0.28})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(
        board.x - pad + 4.5,
        board.y - pad + 4.5,
        board.size + pad * 2 - 9,
        board.size + pad * 2 - 9,
        9
      );
      ctx.stroke();
    }

    this.drawNearClearWhisperPips(ctx, input.grid, input.timeMs);
    this.drawOccupiedCells(ctx, input, activePreviewPiece);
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

    // Recessed tray & hand pieces
    this.drawTray(ctx, input);

    if (input.returning) {
      this.drawReturningPiece(ctx, input.returning);
    }

    if (input.drag) {
      this.drawDraggedPiece(ctx, input.drag);
    }

    if (input.effects.hasForegroundFx()) {
      ctx.save();
      ctx.translate(
        input.effects.shakeOffsetX * 0.5,
        input.effects.shakeOffsetY * 0.5
      );
      input.effects.renderForeground(ctx);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawNearClearWhisperPips(
    ctx: CanvasRenderingContext2D,
    grid: Grid,
    timeMs: number
  ): void {
    const { nearRows, nearCols } = this.getNearClearLinesCached(grid);
    if (nearRows.length === 0 && nearCols.length === 0) return;

    const { board } = this.layout;
    const pulse = 0.55 + 0.45 * Math.sin(timeMs * 0.008);

    ctx.save();
    ctx.fillStyle = '#ffd46e';
    ctx.globalAlpha = 0.55 + pulse * 0.45;

    for (const r of nearRows) {
      const cy = board.y + (r + 0.5) * board.cellSize;
      ctx.beginPath();
      ctx.arc(board.x - 5.5, cy, 2.6, 0, Math.PI * 2);
      ctx.arc(board.x + board.size + 5.5, cy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const c of nearCols) {
      const cx = board.x + (c + 0.5) * board.cellSize;
      ctx.beginPath();
      ctx.arc(cx, board.y - 5.5, 2.6, 0, Math.PI * 2);
      ctx.arc(cx, board.y + board.size + 5.5, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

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

      ctx.fillStyle = `rgba(232, 72, 60, ${0.24 + pulse * 0.14})`;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, w - 4, h - 4, 7);
      ctx.fill();

      ctx.strokeStyle = '#ffd46e';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (target.mode === 'board_row') {
      const ry = board.y + target.row * board.cellSize;
      ctx.fillStyle = `rgba(23, 130, 230, ${0.24 + pulse * 0.14})`;
      ctx.beginPath();
      ctx.roundRect(board.x + 2, ry + 2, board.size - 4, board.cellSize - 4, 7);
      ctx.fill();

      ctx.strokeStyle = '#68d9e8';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawOccupiedCells(
    ctx: CanvasRenderingContext2D,
    input: RenderFrameInput,
    activePreview: { readonly piece: Piece; readonly preview: PlacementPreview } | null
  ): void {
    const { board } = this.layout;
    const preview = activePreview?.preview;
    const hasClears = Boolean(preview?.valid && preview.totalLinesCleared > 0);
    const clearRowSet = hasClears ? new Set(preview!.clearedRows) : null;
    const clearColSet = hasClears ? new Set(preview!.clearedCols) : null;
    const pulse = hasClears ? 0.5 + 0.5 * Math.sin(input.timeMs * 0.013) : 0;

    for (let r = 0; r < GRID_SIZE; r++) {
      const rowData = input.grid[r];
      const rowClears = clearRowSet?.has(r) ?? false;
      for (let c = 0; c < GRID_SIZE; c++) {
        const cell = rowData[c];
        if (cell.kind === 'empty') continue;

        const x = board.x + c * board.cellSize;
        const y = board.y + r * board.cellSize;
        const motion = input.effects.getCellMotion(r, c);
        const flashAlpha = input.effects.getCellFlashAlpha(r, c);
        const willClearCell = rowClears || (clearColSet?.has(c) ?? false);

        const jitterX = willClearCell
          ? Math.sin(input.timeMs * 0.055 + r * 3 + c * 5) * 1.1
          : 0;
        const jitterY = willClearCell
          ? Math.cos(input.timeMs * 0.062 + r * 4 + c * 2) * 1.1
          : 0;

        this.drawBlockCell(
          ctx,
          x + motion.offsetX + jitterX,
          y + motion.offsetY + jitterY,
          board.cellSize,
          cell.kind === 'stone' ? 'stone' : cell.color,
          {
            scale: motion.scale * (willClearCell ? 1.03 : 1),
            highlightPulse: willClearCell ? pulse : flashAlpha,
          }
        );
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
      ctx.fillStyle = palette.light;
      ctx.globalAlpha = 0.18 + pulse * 0.16;
      ctx.beginPath();
      ctx.roundRect(board.x + 1, ry + 1, board.size - 2, board.cellSize - 2, 7);
      ctx.fill();

      ctx.globalAlpha = 0.85 + pulse * 0.15;
      ctx.strokeStyle = '#fff5bd';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }

    for (const c of preview.clearedCols) {
      const cx = board.x + c * board.cellSize;
      ctx.fillStyle = palette.light;
      ctx.globalAlpha = 0.18 + pulse * 0.16;
      ctx.beginPath();
      ctx.roundRect(cx + 1, board.y + 1, board.cellSize - 2, board.size - 2, 7);
      ctx.fill();

      ctx.globalAlpha = 0.85 + pulse * 0.15;
      ctx.strokeStyle = '#fff5bd';
      ctx.lineWidth = 2.6;
      ctx.stroke();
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
    const inset = Math.max(2.5, board.cellSize * 0.075);
    const w = board.cellSize - inset * 2;
    const r = Math.max(4, w * 0.18);

    ctx.save();
    for (const coord of preview.cells) {
      const x = board.x + coord.col * board.cellSize;
      const y = board.y + coord.row * board.cellSize;

      ctx.globalAlpha = willClear ? 0.62 + pulse * 0.18 : 0.42;
      ctx.fillStyle = palette.base;
      ctx.beginPath();
      ctx.roundRect(x + inset, y + inset, w, w, r);
      ctx.fill();

      ctx.globalAlpha = 0.95;
      ctx.lineWidth = willClear ? 2.4 : 2;
      ctx.strokeStyle = willClear ? '#fff5bd' : palette.border;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawTray(ctx: CanvasRenderingContext2D, input: RenderFrameInput): void {
    const { traySlots, trayCellSize } = this.layout;
    if (traySlots.length === 0) return;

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
    ctx.roundRect(dx, dy + 5, dw, dh, 13);
    ctx.fill();

    ctx.fillStyle = BOARD_THEME.trayDockBg;
    ctx.strokeStyle = BOARD_THEME.chassisInk;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(dx, dy, dw, dh, 13);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const playableFlags = this.getPlayableCached(input.grid, input.hand);

    for (let i = 0; i < HAND_SIZE; i++) {
      const slot = traySlots[i];
      const piece = input.hand[i];
      const isDraggingThis = input.drag?.slotIndex === i;
      const isReturningThis = input.returning?.slotIndex === i;
      const isSelectedThis = input.selectedSlotIndex === i && !isDraggingThis;

      ctx.save();
      ctx.fillStyle = isSelectedThis ? '#2b2620' : BOARD_THEME.traySlotBg;
      ctx.strokeStyle =
        isDraggingThis || isSelectedThis
          ? BOARD_THEME.traySlotActiveBorder
          : BOARD_THEME.traySlotBorder;
      ctx.lineWidth = isDraggingThis || isSelectedThis ? 2.5 : 1.8;
      ctx.beginPath();
      ctx.roundRect(slot.x, slot.y, slot.width, slot.height, 8);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      if (!piece || isDraggingThis || isReturningThis) {
        continue;
      }

      const playable = playableFlags[i];
      const staggerDelay = i * 0.05;
      const localAge = Math.max(0, input.handDealAgeSec - staggerDelay);
      const dealProgress = Math.min(1, localAge / 0.22);
      const easedScale =
        dealProgress < 1
          ? 0.25 + 0.75 * (1 - Math.pow(1 - dealProgress, 3))
          : 1;
      const yOffset = (1 - easedScale) * 18;
      const selectLift = isSelectedThis ? -4 : 0;
      const selectScale = isSelectedThis ? 1.08 : 1;

      ctx.save();
      ctx.globalAlpha = playable ? 1 : 0.34;
      this.drawPieceCentered(
        ctx,
        piece,
        slot.centerX,
        slot.centerY + yOffset + selectLift,
        trayCellSize * easedScale * selectScale,
        { dropShadowOffset: playable ? 3.5 : 0 }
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
      dropShadowOffset: 4,
    });
  }

  private drawDraggedPiece(
    ctx: CanvasRenderingContext2D,
    drag: ActiveDragRenderState
  ): void {
    const { board, trayCellSize } = this.layout;
    const cellSize =
      trayCellSize + (board.cellSize - trayCellSize) * drag.visualScale;

    this.drawPieceCentered(
      ctx,
      drag.piece,
      drag.centerX,
      drag.centerY,
      cellSize * 1.03,
      { liftAlpha: 0.98, dropShadowOffset: 8 }
    );
  }

  private drawPieceCentered(
    ctx: CanvasRenderingContext2D,
    piece: Piece,
    centerX: number,
    centerY: number,
    cellSize: number,
    options: { liftAlpha?: number; dropShadowOffset?: number } = {}
  ): void {
    const totalW = piece.width * cellSize;
    const totalH = piece.height * cellSize;
    const originX = centerX - totalW / 2;
    const originY = centerY - totalH / 2;

    ctx.save();
    if (options.liftAlpha !== undefined) {
      ctx.globalAlpha = options.liftAlpha;
    }

    // Fast hard drop shadow pass (no GPU shadowBlur cost!)
    if (options.dropShadowOffset && options.dropShadowOffset > 0) {
      const inset = Math.max(1.5, cellSize * 0.055);
      const sz = cellSize - inset * 2;
      const rad = Math.max(3.2, sz * 0.18);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      for (const offset of piece.cells) {
        ctx.beginPath();
        ctx.roundRect(
          originX + offset.col * cellSize + inset,
          originY + offset.row * cellSize + inset + options.dropShadowOffset,
          sz,
          sz,
          rad
        );
        ctx.fill();
      }
    }

    for (const offset of piece.cells) {
      this.drawBlockCell(
        ctx,
        originX + offset.col * cellSize,
        originY + offset.row * cellSize,
        cellSize,
        piece.color
      );
    }
    ctx.restore();
  }

  /**
   * Hand-painted enameled wooden/arcade tile — zero shadowBlur, crisp 3D bevel & ink line.
   */
  private drawBlockCell(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    cellSize: number,
    colorId: BlockColorId | 'stone',
    options: {
      scale?: number;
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

    // 1. Sturdy dark 3D bottom extrusion
    ctx.fillStyle = palette.dark;
    ctx.beginPath();
    ctx.roundRect(-half, -half, size, size, radius);
    ctx.fill();

    // 2. Raised vibrant tactile face
    const faceH = size - depth;
    ctx.fillStyle = palette.base;
    ctx.beginPath();
    ctx.roundRect(-half, -half, size, faceH, radius);
    ctx.fill();

    // 3. Crisp stepped top highlight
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

    // Crisp corner catchlight
    if (size >= 20 && colorId !== 'stone') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      const dot = Math.max(2, size * 0.09);
      ctx.fillRect(-half + padX + 1.5, -half + padX + 0.5, dot, dot * 0.7);
    }

    // 4. Pre-clear / settle highlight overlay
    if ((options.highlightPulse ?? 0) > 0) {
      ctx.fillStyle = `rgba(255, 250, 220, ${0.2 + (options.highlightPulse ?? 0) * 0.34})`;
      ctx.beginPath();
      ctx.roundRect(-half, -half, size, size, radius);
      ctx.fill();
    }

    // 5. Boss Stone block rivets + carved fracture lines
    if (colorId === 'stone') {
      const rOff = half * 0.65;
      ctx.fillStyle = '#a3a9b3';
      const rivet = Math.max(1.6, size * 0.075);
      for (const [rx, ry] of [
        [-rOff, -rOff],
        [rOff - rivet, -rOff],
        [-rOff, rOff - depth * 0.65],
        [rOff - rivet, rOff - depth * 0.65],
      ]) {
        ctx.fillRect(rx, ry, rivet, rivet);
      }

      ctx.strokeStyle = '#141210';
      ctx.lineWidth = Math.max(1.6, size * 0.075);
      ctx.beginPath();
      ctx.moveTo(-half * 0.52, -half * 0.32);
      ctx.lineTo(-half * 0.04, half * 0.06);
      ctx.lineTo(half * 0.46, -half * 0.16);
      ctx.moveTo(-half * 0.04, half * 0.06);
      ctx.lineTo(half * 0.16, half * 0.44);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(232, 72, 60, 0.55)';
      ctx.lineWidth = Math.max(0.9, size * 0.032);
      ctx.stroke();
    }

    // 6. Crisp dark ink outline
    ctx.lineWidth = Math.max(1.3, size * 0.05);
    ctx.strokeStyle =
      (options.highlightPulse ?? 0) > 0 ? '#fff5bd' : BOARD_THEME.chassisInk;
    ctx.beginPath();
    ctx.roundRect(-half + 0.5, -half + 0.5, size - 1, size - 1, radius);
    ctx.stroke();

    ctx.restore();
  }
}
