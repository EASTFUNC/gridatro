import { previewPlacement } from '../core/grid';
import { type PowerTargetMode } from '../core/powers';
import {
  type Grid,
  GRID_SIZE,
  type HandSlot,
  type Piece,
  type PlacementPreview,
} from '../core/types';
import {
  type ActiveDragRenderState,
  type CanvasLayout,
  type PowerTargetPreviewState,
  type ReturningPieceRenderState,
} from './boardRenderer';

export interface DragCallbacks {
  readonly getGrid: () => Grid;
  readonly getHand: () => readonly HandSlot[];
  readonly getLayout: () => CanvasLayout;
  readonly isInputLocked: () => boolean;
  readonly onPickup: (slotIndex: number, piece: Piece) => void;
  readonly onPlace: (
    slotIndex: number,
    piece: Piece,
    anchorRow: number,
    anchorCol: number,
    dropX: number,
    dropY: number
  ) => void;
  readonly onInvalidDrop: (slotIndex: number, piece: Piece) => void;
  readonly onPreviewChange?: (
    piece: Piece | null,
    preview: PlacementPreview | null,
    snapScreenX?: number,
    snapScreenY?: number
  ) => void;
  readonly onPowerTargetCommit?: (row: number, col: number) => void;
  readonly onPowerTargetCancel?: () => void;
}

interface InternalDrag {
  pointerId: number;
  slotIndex: number;
  piece: Piece;
  startX: number;
  startY: number;
  pointerX: number;
  pointerY: number;
  movedBeyondTap: boolean;
  offsetY: number;
  visualScale: number;
  preview: PlacementPreview | null;
}

interface InternalReturn {
  slotIndex: number;
  piece: Piece;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  elapsed: number;
  duration: number;
}

export interface HoverPreviewState {
  readonly slotIndex: number;
  readonly piece: Piece;
  readonly preview: PlacementPreview;
}

/**
 * Dual-mode Pointer Events controller:
 * 1. Classic smooth Drag-and-Drop (mouse & touch with finger-visibility lift)
 * 2. Effortless Click/Tap-to-Select -> Hover Preview -> Click-to-Place!
 */
export class DragController {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: DragCallbacks;
  private drag: InternalDrag | null = null;
  private returning: InternalReturn | null = null;

  private selectedSlotIndex: number | null = null;
  private hoverPreview: HoverPreviewState | null = null;
  private powerTargetMode: Exclude<PowerTargetMode, 'instant'> | null = null;
  private powerTargetHover: PowerTargetPreviewState | null = null;
  private lastEmittedKey = '';

  constructor(canvas: HTMLCanvasElement, callbacks: DragCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  public destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }

  public cancelActiveDrag(): void {
    this.drag = null;
    this.returning = null;
    this.selectedSlotIndex = null;
    this.hoverPreview = null;
    this.powerTargetMode = null;
    this.powerTargetHover = null;
    this.emitPreviewIfChanged(null, null);
  }

  public setPowerTargetMode(
    mode: Exclude<PowerTargetMode, 'instant'> | null
  ): void {
    this.powerTargetMode = mode;
    this.powerTargetHover = null;
    if (mode !== null) {
      this.drag = null;
      this.selectedSlotIndex = null;
      this.hoverPreview = null;
      this.emitPreviewIfChanged(null, null);
    }
  }

  public getPowerTargetPreview(): PowerTargetPreviewState | null {
    return this.powerTargetHover;
  }

  public getSelectedSlotIndex(): number | null {
    if (this.selectedSlotIndex === null) return null;
    const hand = this.callbacks.getHand();
    if (!hand[this.selectedSlotIndex]) {
      this.selectedSlotIndex = null;
      this.hoverPreview = null;
      return null;
    }
    return this.selectedSlotIndex;
  }

  public getHoverPreviewState(): HoverPreviewState | null {
    const sel = this.getSelectedSlotIndex();
    if (sel === null || this.drag) return null;
    return this.hoverPreview;
  }

  public update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);

    if (this.drag) {
      this.drag.visualScale = Math.min(1, this.drag.visualScale + clampedDt * 11);
      this.updateDragPreview();
    }

    if (this.returning) {
      this.returning.elapsed += clampedDt;
      if (this.returning.elapsed >= this.returning.duration) {
        this.returning = null;
      }
    }
  }

  private getCurrentOffsetY(drag: InternalDrag): number {
    const eased = 1 - Math.pow(1 - drag.visualScale, 2);
    return drag.offsetY * eased;
  }

  public getActiveDragState(): ActiveDragRenderState | null {
    if (!this.drag || !this.drag.movedBeyondTap) return null;
    return {
      slotIndex: this.drag.slotIndex,
      piece: this.drag.piece,
      centerX: this.drag.pointerX,
      centerY: this.drag.pointerY + this.getCurrentOffsetY(this.drag),
      visualScale: this.drag.visualScale,
      preview: this.drag.preview,
    };
  }

  public getReturningState(): ReturningPieceRenderState | null {
    if (!this.returning) return null;
    return {
      slotIndex: this.returning.slotIndex,
      piece: this.returning.piece,
      fromX: this.returning.fromX,
      fromY: this.returning.fromY,
      toX: this.returning.toX,
      toY: this.returning.toY,
      progress: Math.min(1, this.returning.elapsed / this.returning.duration),
    };
  }

  private getCanvasPoint(e: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  private findTraySlotAt(x: number, y: number): number | null {
    const layout = this.callbacks.getLayout();
    const hand = this.callbacks.getHand();
    const pad = 8;
    for (const slot of layout.traySlots) {
      if (!hand[slot.index]) continue;
      if (
        x >= slot.x - pad &&
        x <= slot.x + slot.width + pad &&
        y >= slot.y - pad &&
        y <= slot.y + slot.height + pad
      ) {
        return slot.index;
      }
    }
    return null;
  }

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.powerTargetMode !== null) {
      e.preventDefault();
      this.powerTargetMode = null;
      this.powerTargetHover = null;
      this.callbacks.onPowerTargetCancel?.();
      return;
    }
    if (this.selectedSlotIndex !== null) {
      e.preventDefault();
      this.selectedSlotIndex = null;
      this.hoverPreview = null;
      this.emitPreviewIfChanged(null, null);
    }
  };

  private handlePointerLeave = (): void => {
    this.powerTargetHover = null;
    if (!this.drag && this.hoverPreview) {
      this.hoverPreview = null;
      this.emitPreviewIfChanged(null, null);
    }
  };

  private getBoardCellAt(x: number, y: number): { row: number; col: number } | null {
    const { board } = this.callbacks.getLayout();
    if (
      x < board.x ||
      x > board.x + board.size ||
      y < board.y ||
      y > board.y + board.size
    ) {
      return null;
    }
    const col = Math.min(GRID_SIZE - 1, Math.max(0, Math.floor((x - board.x) / board.cellSize)));
    const row = Math.min(GRID_SIZE - 1, Math.max(0, Math.floor((y - board.y) / board.cellSize)));
    return { row, col };
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.callbacks.isInputLocked() || this.drag) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const pt = this.getCanvasPoint(e);

    // Case 0: Targeting a Power Card (Bomb / Row Laser) directly on the 8x8 board!
    if (this.powerTargetMode !== null) {
      e.preventDefault();
      const cell = this.getBoardCellAt(pt.x, pt.y);
      if (cell) {
        this.powerTargetMode = null;
        this.powerTargetHover = null;
        this.callbacks.onPowerTargetCommit?.(cell.row, cell.col);
      } else {
        this.powerTargetMode = null;
        this.powerTargetHover = null;
        this.callbacks.onPowerTargetCancel?.();
      }
      return;
    }

    const hitSlot = this.findTraySlotAt(pt.x, pt.y);
    const hand = this.callbacks.getHand();
    const layout = this.callbacks.getLayout();

    // Case 1: Clicked/touched a tray piece -> begin potential drag OR tap-select
    if (hitSlot !== null) {
      const piece = hand[hitSlot];
      if (!piece) return;

      e.preventDefault();
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic event capture errors
      }

      const touchLift =
        e.pointerType === 'touch'
          ? -Math.max(66, layout.board.cellSize * (piece.height * 0.5 + 0.9))
          : -Math.max(10, layout.board.cellSize * 0.2);

      this.returning = null;
      this.hoverPreview = null;
      this.drag = {
        pointerId: e.pointerId,
        slotIndex: hitSlot,
        piece,
        startX: pt.x,
        startY: pt.y,
        pointerX: pt.x,
        pointerY: pt.y,
        movedBeyondTap: false,
        offsetY: touchLift,
        visualScale: 0.14,
        preview: null,
      };
      this.callbacks.onPickup(hitSlot, piece);
      return;
    }

    // Case 2: Click/Tap on the 8x8 board while a tray piece is already selected!
    const selSlot = this.getSelectedSlotIndex();
    if (selSlot !== null) {
      const piece = hand[selSlot];
      if (piece) {
        const preview = this.computeBestPreviewForPoint(piece, pt.x, pt.y);
        if (preview?.valid) {
          e.preventDefault();
          const dropX =
            layout.board.x +
            (preview.anchorCol + piece.width / 2) * layout.board.cellSize;
          const dropY =
            layout.board.y +
            (preview.anchorRow + piece.height / 2) * layout.board.cellSize;

          this.selectedSlotIndex = null;
          this.hoverPreview = null;
          this.emitPreviewIfChanged(null, null);
          this.callbacks.onPlace(
            selSlot,
            piece,
            preview.anchorRow,
            preview.anchorCol,
            dropX,
            dropY
          );
          return;
        }
      }
      // Clicked empty non-valid area -> deselect cleanly
      this.selectedSlotIndex = null;
      this.hoverPreview = null;
      this.emitPreviewIfChanged(null, null);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const pt = this.getCanvasPoint(e);

    // Power card targeting reticle hover
    if (this.powerTargetMode !== null) {
      const cell = this.getBoardCellAt(pt.x, pt.y);
      this.powerTargetHover = cell
        ? { mode: this.powerTargetMode, row: cell.row, col: cell.col }
        : null;
      return;
    }

    // Active drag
    if (this.drag && e.pointerId === this.drag.pointerId) {
      e.preventDefault();
      this.drag.pointerX = pt.x;
      this.drag.pointerY = pt.y;
      if (!this.drag.movedBeyondTap) {
        const moved = Math.hypot(
          pt.x - this.drag.startX,
          pt.y - this.drag.startY
        );
        if (moved >= 9) {
          this.drag.movedBeyondTap = true;
          this.selectedSlotIndex = null;
        }
      }
      if (this.drag.movedBeyondTap) {
        this.updateDragPreview();
      }
      return;
    }

    // Hover preview while a piece is selected via Click-to-Select!
    if (!this.callbacks.isInputLocked()) {
      const selSlot = this.getSelectedSlotIndex();
      if (selSlot !== null) {
        const piece = this.callbacks.getHand()[selSlot];
        if (piece) {
          const preview = this.computeBestPreviewForPoint(piece, pt.x, pt.y);
          if (preview?.valid) {
            this.hoverPreview = { slotIndex: selSlot, piece, preview };
            this.emitPreviewIfChanged(piece, preview);
          } else {
            this.hoverPreview = null;
            this.emitPreviewIfChanged(null, null);
          }
        }
      }
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    e.preventDefault();
    const pt = this.getCanvasPoint(e);
    this.drag.pointerX = pt.x;
    this.drag.pointerY = pt.y;

    const active = this.drag;
    this.drag = null;
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Safe fallback
    }

    // Short tap without dragging -> toggle Click-to-Select mode!
    if (!active.movedBeyondTap) {
      if (this.selectedSlotIndex === active.slotIndex) {
        this.selectedSlotIndex = null;
      } else {
        this.selectedSlotIndex = active.slotIndex;
      }
      this.hoverPreview = null;
      this.emitPreviewIfChanged(null, null);
      return;
    }

    // Completed drag -> validate final position
    const finalPreview = this.computeBestPreviewForPoint(
      active.piece,
      active.pointerX,
      active.pointerY + this.getCurrentOffsetY(active)
    );
    this.emitPreviewIfChanged(null, null);

    if (finalPreview?.valid) {
      const layout = this.callbacks.getLayout();
      const dropX =
        layout.board.x +
        (finalPreview.anchorCol + active.piece.width / 2) *
          layout.board.cellSize;
      const dropY =
        layout.board.y +
        (finalPreview.anchorRow + active.piece.height / 2) *
          layout.board.cellSize;

      this.callbacks.onPlace(
        active.slotIndex,
        active.piece,
        finalPreview.anchorRow,
        finalPreview.anchorCol,
        dropX,
        dropY
      );
    } else {
      const layout = this.callbacks.getLayout();
      const slot = layout.traySlots[active.slotIndex];
      this.returning = {
        slotIndex: active.slotIndex,
        piece: active.piece,
        fromX: active.pointerX,
        fromY: active.pointerY + this.getCurrentOffsetY(active),
        toX: slot.centerX,
        toY: slot.centerY,
        elapsed: 0,
        duration: 0.17,
      };
      this.callbacks.onInvalidDrop(active.slotIndex, active.piece);
    }
  };

  private handlePointerCancel = (e: PointerEvent): void => {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    const active = this.drag;
    this.drag = null;
    this.emitPreviewIfChanged(null, null);
    if (!active.movedBeyondTap) return;

    const layout = this.callbacks.getLayout();
    const slot = layout.traySlots[active.slotIndex];
    this.returning = {
      slotIndex: active.slotIndex,
      piece: active.piece,
      fromX: active.pointerX,
      fromY: active.pointerY + this.getCurrentOffsetY(active),
      toX: slot.centerX,
      toY: slot.centerY,
      elapsed: 0,
      duration: 0.17,
    };
  };

  private updateDragPreview(): void {
    if (!this.drag || !this.drag.movedBeyondTap) return;
    const preview = this.computeBestPreviewForPoint(
      this.drag.piece,
      this.drag.pointerX,
      this.drag.pointerY + this.getCurrentOffsetY(this.drag)
    );
    this.drag.preview = preview;
    this.emitPreviewIfChanged(this.drag.piece, preview);
  }

  private emitPreviewIfChanged(
    piece: Piece | null,
    preview: PlacementPreview | null
  ): void {
    const key =
      piece && preview?.valid
        ? `${piece.instanceId}:${preview.anchorRow},${preview.anchorCol}`
        : '';
    if (key === this.lastEmittedKey) return;
    this.lastEmittedKey = key;
    if (piece && preview?.valid) {
      const { board } = this.callbacks.getLayout();
      const sx =
        board.x + (preview.anchorCol + piece.width / 2) * board.cellSize;
      const sy =
        board.y + (preview.anchorRow + piece.height / 2) * board.cellSize;
      this.callbacks.onPreviewChange?.(piece, preview, sx, sy);
    } else {
      this.callbacks.onPreviewChange?.(null, null);
    }
  }

  private computeBestPreviewForPoint(
    piece: Piece,
    centerX: number,
    centerY: number
  ): PlacementPreview | null {
    const layout = this.callbacks.getLayout();
    const { board } = layout;

    const margin = board.cellSize * 1.2;
    if (
      centerX < board.x - margin ||
      centerX > board.x + board.size + margin ||
      centerY < board.y - margin ||
      centerY > board.y + board.size + margin
    ) {
      return null;
    }

    const originX = centerX - (piece.width * board.cellSize) / 2;
    const originY = centerY - (piece.height * board.cellSize) / 2;

    const exactCol = (originX - board.x) / board.cellSize;
    const exactRow = (originY - board.y) / board.cellSize;

    const baseRow = Math.round(exactRow);
    const baseCol = Math.round(exactCol);
    const grid = this.callbacks.getGrid();

    const direct = previewPlacement(grid, piece, baseRow, baseCol);
    if (direct.valid) {
      return direct;
    }

    // Forgiving magnetic snap within 0.78 cell radius so placement feels effortless
    let bestPreview: PlacementPreview | null = null;
    let bestDistSq = 0.78 * 0.78;

    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const r = baseRow + dr;
        const c = baseCol + dc;
        const distSq =
          (r - exactRow) * (r - exactRow) + (c - exactCol) * (c - exactCol);
        if (distSq > bestDistSq) continue;

        const candidate = previewPlacement(grid, piece, r, c);
        if (candidate.valid) {
          bestDistSq = distSq;
          bestPreview = candidate;
        }
      }
    }

    return bestPreview;
  }
}
