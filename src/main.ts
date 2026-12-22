import './ui/styles.css';
import { SoundEngine } from './audio/soundEngine';
import { createPieceByShapeId } from './core/pieces';
import {
  buyShopJoker,
  buyShopPower,
  continueEndlessMode,
  createNewRun,
  discardCurrentHand,
  type HandStartTrigger,
  playRunMove,
  previewTriggeredJokerSlots,
  reorderOwnedJoker,
  rerollShop,
  type RunState,
  sellOwnedJoker,
  type StakeId,
  startNextRound,
  usePowerCard,
} from './core/run';
import { type MoveScoreResult, type ScoreStep } from './core/scoring';
import { type HandSlot, type PlacementOutcome } from './core/types';
import { BackdropRenderer } from './render/backdropRenderer';
import { BoardRenderer } from './render/boardRenderer';
import { DragController } from './render/dragController';
import { EffectsManager } from './render/effects';
import { FxOverlay, type HypeTier } from './render/fxOverlay';
import { BLOCK_PALETTES } from './render/theme';
import { HudController } from './ui/hud';
import { UI_ICONS } from './ui/icons';
import { JokerBarController } from './ui/jokerBar';
import {
  OverlaysController,
  type PersistentRecords,
} from './ui/overlays';
import { ScoreAnimator } from './ui/scoreAnimator';
import { ShopModalController } from './ui/shopModal';

const RECORDS_STORAGE_KEY = 'gridatro_records_v1';

function loadRecords(): PersistentRecords {
  try {
    const raw = window.localStorage.getItem(RECORDS_STORAGE_KEY);
    if (!raw) return { bestRound: 1, bestSingleMove: 0, runsWon: 0 };
    const parsed = JSON.parse(raw) as Partial<PersistentRecords>;
    return {
      bestRound: Number(parsed.bestRound) || 1,
      bestSingleMove: Number(parsed.bestSingleMove) || 0,
      runsWon: Number(parsed.runsWon) || 0,
    };
  } catch {
    return { bestRound: 1, bestSingleMove: 0, runsWon: 0 };
  }
}

function saveRecords(records: PersistentRecords): void {
  try {
    window.localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore private browsing storage errors
  }
}

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element #${id}`);
  }
  return el as T;
}

function formatMultCompact(mult: number): string {
  if (Number.isInteger(mult)) return String(mult);
  return mult.toFixed(2).replace(/\.?0+$/, '');
}

function pickHypeTitle(
  tier: HypeTier,
  linesCleared: number,
  totalScore: number,
  isAllClear: boolean
): string {
  if (isAllClear) return 'TAHTA TEMİZ!';
  if (tier === 3) {
    if (totalScore >= 5000) return 'SÜPERNOVA!';
    if (linesCleared >= 3) return 'TAHTA YANDI!';
    return 'EFSANEVİ PATLAMA!';
  }
  if (linesCleared >= 2) return 'ÇİFTE FIRTINA!';
  return 'MEGA PATLAMA!';
}

class GridatroApp {
  private readonly stageEl: HTMLElement;
  private readonly canvasEl: HTMLCanvasElement;
  private readonly bgCanvasEl: HTMLCanvasElement;
  private readonly fxCanvasEl: HTMLCanvasElement;
  private readonly speedBtnEl: HTMLButtonElement;
  private readonly muteBtnEl: HTMLButtonElement;
  private readonly muteIconEl: HTMLElement;
  private readonly restartBtnEl: HTMLButtonElement;
  private readonly stakeBtnEl: HTMLButtonElement;
  private readonly helpBtnEl: HTMLButtonElement;
  private readonly discardBtnEl: HTMLButtonElement;

  private readonly sound = new SoundEngine();
  private readonly effects = new EffectsManager();
  private readonly backdrop: BackdropRenderer;
  private readonly fxOverlay: FxOverlay;
  private readonly renderer: BoardRenderer;
  private readonly dragController: DragController;
  private readonly hud: HudController;
  private readonly scoreAnimator: ScoreAnimator;
  private readonly jokerBar: JokerBarController;
  private readonly shopModal: ShopModalController;
  private readonly overlays: OverlaysController;

  private run: RunState;
  private records: PersistentRecords;
  private visualHand: readonly HandSlot[];
  private inputLocked = false;
  private speedMultiplier: 1 | 2 = 1;
  private targetingPowerSlotIndex: number | null = null;
  private handDealAgeSec = 0;
  private lastFrameMs = 0;
  private runInstanceId = 0;

  constructor() {
    this.stageEl = requireElement<HTMLElement>('stage-container');
    this.canvasEl = requireElement<HTMLCanvasElement>('game-canvas');
    this.bgCanvasEl = requireElement<HTMLCanvasElement>('bg-canvas');
    this.fxCanvasEl = requireElement<HTMLCanvasElement>('fx-canvas');
    this.speedBtnEl = requireElement<HTMLButtonElement>('btn-speed');
    this.muteBtnEl = requireElement<HTMLButtonElement>('btn-mute');
    this.muteIconEl = requireElement<HTMLElement>('mute-icon');
    this.restartBtnEl = requireElement<HTMLButtonElement>('btn-restart');
    this.muteIconEl.innerHTML = UI_ICONS.soundOn;
    requireElement<HTMLElement>('restart-icon').innerHTML = UI_ICONS.restart;
    this.stakeBtnEl = requireElement<HTMLButtonElement>('btn-stake');
    this.helpBtnEl = requireElement<HTMLButtonElement>('btn-help');
    this.discardBtnEl = requireElement<HTMLButtonElement>('btn-discard');

    this.records = loadRecords();
    this.backdrop = new BackdropRenderer(this.bgCanvasEl);
    this.fxOverlay = new FxOverlay(this.fxCanvasEl);
    this.hud = new HudController();
    this.scoreAnimator = new ScoreAnimator();

    this.jokerBar = new JokerBarController({
      onReorder: (fromIdx, toIdx) => this.handleReorderJoker(fromIdx, toIdx),
      onSell: (slotIdx) => this.handleSellJoker(slotIdx),
    });

    this.shopModal = new ShopModalController({
      onBuy: (offerIdx) => this.handleBuyJoker(offerIdx),
      onBuyPower: (powerIdx) => this.handleBuyPower(powerIdx),
      onSell: (slotIdx) => this.handleSellJoker(slotIdx),
      onReorder: (fromIdx, toIdx) => this.handleReorderJoker(fromIdx, toIdx),
      onReroll: () => this.handleRerollShop(),
      onNextRound: () => this.handleStartNextRound(),
    });

    this.overlays = new OverlaysController({
      onDismissBossIntro: () => {
        this.sound.unlock();
        this.sound.playNewHand();
      },
      onContinueEndless: () => this.handleContinueEndless(),
      onRestartRun: () => {
        this.sound.unlock();
        this.restartRun(this.run.stake);
      },
      onSelectStake: (stake) => {
        this.sound.unlock();
        this.restartRun(stake);
      },
    });

    this.overlays.bindEndStakeButton(() => {
      this.sound.unlock();
      this.overlays.showStakePicker(this.run.stake, this.records);
    });

    const initial = createNewRun(Math.random, 'classic');
    this.run = initial.state;
    this.visualHand = this.run.hand;

    this.renderer = new BoardRenderer(this.canvasEl);
    this.dragController = new DragController(this.canvasEl, {
      getGrid: () => this.run.grid,
      getHand: () => this.visualHand,
      getLayout: () => this.renderer.getLayout(),
      isInputLocked: () =>
        this.inputLocked ||
        this.run.phase !== 'playing' ||
        this.overlays.isModalBlockingBoard(),
      onPickup: () => {
        this.sound.unlock();
        this.jokerBar.closePopover();
        this.sound.playPickup();
      },
      onPlace: (slotIndex, _piece, anchorRow, anchorCol, dropX, dropY) => {
        void this.handleMove(slotIndex, anchorRow, anchorCol, dropX, dropY);
      },
      onInvalidDrop: () => {
        this.sound.playInvalid();
      },
      onPreviewChange: (piece, preview, snapX, snapY) => {
        if (!piece || !preview?.valid) {
          this.jokerBar.setPreviewHighlightSlots([]);
          return;
        }
        this.sound.playHoverSnap();
        if (snapX !== undefined && snapY !== undefined) {
          this.effects.spawnHoverSpark(snapX, snapY, piece.color);
        }
        const activeSlots = previewTriggeredJokerSlots(
          this.run,
          piece,
          preview.anchorRow,
          preview.anchorCol
        );
        this.jokerBar.setPreviewHighlightSlots(activeSlots);
      },
      onPowerTargetCommit: (row, col) => {
        void this.handleCommitPowerTarget(row, col);
      },
      onPowerTargetCancel: () => {
        this.cancelPowerTargeting();
      },
    });

    this.bindUIEvents();
    this.setupResize();
    this.syncAllImmediate();
    this.startLoop();
  }

  private bindUIEvents(): void {
    this.speedBtnEl.addEventListener('click', () => {
      this.sound.unlock();
      this.speedMultiplier = this.speedMultiplier === 1 ? 2 : 1;
      const label = this.speedBtnEl.querySelector('span');
      if (label) label.textContent = `${this.speedMultiplier}×`;
      this.speedBtnEl.classList.toggle('speed-fast', this.speedMultiplier === 2);
      this.scoreAnimator.setSpeedMultiplier(this.speedMultiplier);
      this.hud.setSpeedMultiplier(this.speedMultiplier);
      this.sound.playPickup();
    });

    this.muteBtnEl.addEventListener('click', () => {
      this.sound.unlock();
      const muted = this.sound.toggleMute();
      this.muteIconEl.innerHTML = muted ? UI_ICONS.soundOff : UI_ICONS.soundOn;
    });

    this.restartBtnEl.addEventListener('click', () => {
      this.sound.unlock();
      this.cancelPowerTargeting();
      this.overlays.showStakePicker(this.run.stake, this.records);
    });

    this.stakeBtnEl.addEventListener('click', () => {
      this.sound.unlock();
      this.cancelPowerTargeting();
      this.overlays.showStakePicker(this.run.stake, this.records);
    });

    this.helpBtnEl.addEventListener('click', () => {
      this.sound.unlock();
      this.cancelPowerTargeting();
      this.overlays.showHelp();
    });

    this.discardBtnEl.addEventListener('click', () => {
      this.sound.unlock();
      this.cancelPowerTargeting();
      this.handleDiscardHand();
    });
  }

  private setupResize(): void {
    const updateSize = (): void => {
      const rect = this.stageEl.getBoundingClientRect();
      this.renderer.resize(rect.width, rect.height);
      this.backdrop.resize(window.innerWidth, window.innerHeight);
      this.fxOverlay.resize(window.innerWidth, window.innerHeight);
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(this.stageEl);
    window.addEventListener('resize', updateSize);
  }

  private renderPowerDock(): void {
    this.hud.renderPowers(this.run.powers, {
      phase: this.run.phase,
      armedDoubleMult: this.run.armedDoubleMult,
      targetingSlotIndex: this.targetingPowerSlotIndex,
      onUsePower: (idx) => this.handleClickPowerSlot(idx),
      onCancelTarget: () => this.cancelPowerTargeting(),
    });
  }

  private cancelPowerTargeting(): void {
    if (this.targetingPowerSlotIndex === null) return;
    this.targetingPowerSlotIndex = null;
    this.dragController.setPowerTargetMode(null);
    this.renderPowerDock();
  }

  private syncAllImmediate(): void {
    this.hud.syncImmediate(this.run);
    this.renderPowerDock();
    this.jokerBar.render(this.run.jokers, this.run.jokerMemory);
    this.shopModal.render(this.run);
    this.syncBackdropState();
  }

  private syncBackdropState(): void {
    if (this.run.phase === 'run_won') {
      this.backdrop.setMood('victory');
    } else if (this.run.phase === 'shop') {
      this.backdrop.setMood('shop');
    } else if (this.run.activeBoss !== null) {
      this.backdrop.setMood('boss');
    } else {
      this.backdrop.setMood('normal');
    }
    this.backdrop.setStreakHeat(this.run.streak);
  }

  private recordProgress(wonNow = false): void {
    const next: PersistentRecords = {
      bestRound: Math.max(this.records.bestRound, this.run.round),
      bestSingleMove: Math.max(
        this.records.bestSingleMove,
        this.run.stats.bestSingleMoveScore
      ),
      runsWon: this.records.runsWon + (wonNow ? 1 : 0),
    };
    if (
      next.bestRound !== this.records.bestRound ||
      next.bestSingleMove !== this.records.bestSingleMove ||
      next.runsWon !== this.records.runsWon
    ) {
      this.records = next;
      saveRecords(next);
    }
  }

  private restartRun(stake: StakeId): void {
    this.runInstanceId++;
    this.inputLocked = false;
    this.targetingPowerSlotIndex = null;
    this.dragController.cancelActiveDrag();
    this.effects.reset();
    this.fxOverlay.clear();
    this.scoreAnimator.reset();
    this.jokerBar.closePopover();
    this.overlays.hideAll();

    const fresh = createNewRun(Math.random, stake);
    this.run = fresh.state;
    this.visualHand = this.run.hand;
    this.handDealAgeSec = 0;

    this.shopModal.hide();
    this.jokerBar.setInteractive(true);
    this.syncAllImmediate();
    this.sound.playNewHand();
  }

  private handleDiscardHand(): void {
    if (
      this.inputLocked ||
      this.run.phase !== 'playing' ||
      this.overlays.isModalBlockingBoard()
    ) {
      return;
    }

    const res = discardCurrentHand(this.run);
    if (!res) return;

    this.targetingPowerSlotIndex = null;
    this.dragController.cancelActiveDrag();
    this.run = res.state;
    this.visualHand = this.run.hand;
    this.handDealAgeSec = 0;
    this.sound.playReroll();
    this.hud.syncStatic(this.run);
    this.renderPowerDock();
    this.triggerHandStartVisuals(res.handStartTriggers);

    if (res.roundLost) {
      this.recordProgress(false);
      window.setTimeout(() => {
        this.sound.playGameOver();
        this.overlays.showRunEnd(this.run);
      }, 360);
    }
  }

  private handleClickPowerSlot(slotIndex: number): void {
    if (
      this.inputLocked ||
      this.run.phase !== 'playing' ||
      this.overlays.isModalBlockingBoard()
    ) {
      return;
    }

    this.sound.unlock();
    this.jokerBar.closePopover();

    if (this.targetingPowerSlotIndex === slotIndex) {
      this.cancelPowerTargeting();
      return;
    }

    const power = this.run.powers[slotIndex];
    if (!power) return;

    if (power.targetMode === 'instant') {
      this.cancelPowerTargeting();
      const res = usePowerCard(this.run, slotIndex);
      if (!res) return;

      this.run = res.state;
      this.visualHand = this.run.hand;
      this.sound.playPowerArm();
      this.hud.syncStatic(this.run);
      this.renderPowerDock();

      const layout = this.renderer.getLayout();
      const canvasRect = this.canvasEl.getBoundingClientRect();

      if (power.id === 'golden_dot') {
        const slotIdx = res.targetSlotIndex ?? 0;
        const traySlot = layout.traySlots[slotIdx];
        if (traySlot) {
          this.fxOverlay.burstAtPoint(
            canvasRect.left + traySlot.centerX,
            canvasRect.top + traySlot.centerY,
            1,
            '#ffd55a'
          );
          this.effects.spawnFloatingText(
            traySlot.centerX,
            traySlot.centerY - 14,
            'ALTIN 1×1',
            {
              color: '#ffd46e',
              glow: 'rgba(235, 160, 33, 0.9)',
              scale: 0.96,
              duration: 0.9,
            }
          );
        }
      } else if (power.id === 'double_mult') {
        this.backdrop.pulseHype(0.65);
        this.fxOverlay.igniteElement(
          this.scoreAnimator.getMultElement(),
          'gold',
          1.0,
          0.9
        );
        this.fxOverlay.burstAtElement(
          this.scoreAnimator.getMultElement(),
          1,
          '#f07126'
        );
        this.effects.spawnFloatingText(
          layout.board.x + layout.board.size / 2,
          layout.board.y + layout.board.size * 0.28,
          '×2 ÇARPAN HAZIR',
          {
            color: '#ffd46e',
            glow: 'rgba(240, 113, 38, 0.95)',
            scale: 1.05,
            duration: 1.0,
          }
        );
      }
      return;
    }

    // Board-targeted Power Card (Bomb 3x3 or Row Laser)
    this.targetingPowerSlotIndex = slotIndex;
    this.dragController.setPowerTargetMode(power.targetMode);
    this.sound.playPickup();
    this.renderPowerDock();
  }

  private async handleCommitPowerTarget(
    row: number,
    col: number
  ): Promise<void> {
    if (
      this.targetingPowerSlotIndex === null ||
      this.inputLocked ||
      this.run.phase !== 'playing'
    ) {
      return;
    }

    const slotIdx = this.targetingPowerSlotIndex;
    const preGold = this.run.gold;
    const preTargetScore = this.run.targetScore;
    this.targetingPowerSlotIndex = null;
    this.dragController.setPowerTargetMode(null);

    const res = usePowerCard(this.run, slotIdx, { row, col });
    if (!res) {
      this.renderPowerDock();
      return;
    }

    const activeRunId = this.runInstanceId;
    this.inputLocked = true;
    this.jokerBar.setInteractive(false);
    this.run = res.state;
    this.renderPowerDock();

    const layout = this.renderer.getLayout();
    const cx = layout.board.x + (col + 0.5) * layout.board.cellSize;
    const cy = layout.board.y + (row + 0.5) * layout.board.cellSize;

    if (res.power.id === 'bomb_3x3') {
      this.sound.playPowerBomb();
      this.effects.spawnBombBlast(row, col, res.clearedCells, layout.board);
      this.backdrop.pulseHype(0.72);
      this.fxOverlay.triggerScreenFlash('#fe4c40', 0.16);

      if (res.stonesBroken > 0) {
        this.sound.playStoneBreak();
      }

      this.effects.spawnFloatingText(
        cx,
        cy - 10,
        res.instantPoints > 0
          ? `+${res.instantPoints.toLocaleString('tr-TR')}`
          : 'BOMBA',
        {
          subText: '3×3 PATLAMA',
          color: '#ffd46e',
          glow: 'rgba(232, 72, 60, 0.95)',
          scale: 1.12,
          duration: 1.0,
        }
      );

      if (res.instantPoints > 0) {
        this.hud.animateScoreGain(this.run.roundScore, 1, {
          onTick: (prog) => {
            if (activeRunId === this.runInstanceId) {
              this.sound.playCounterRollTick(prog);
            }
          },
          onTargetShatter: () => {
            if (activeRunId !== this.runInstanceId) return;
            const cluster = this.hud.getTargetClusterElement();
            this.fxOverlay.burstAtElement(cluster, 2, '#28c274');
            this.fxOverlay.igniteElement(cluster, 'gold', 1.1, 1.1);
            this.backdrop.pulseHype(0.95);
          },
        });
      }

      await this.wait(Math.round(340 / this.speedMultiplier));
    } else if (res.power.id === 'row_laser' && res.scoreResult) {
      this.sound.playPowerLaser();
      this.effects.spawnRowLaserBlast(row, res.clearedCells, layout.board);
      this.backdrop.pulseHype(0.68);
      this.backdrop.setStreakHeat(this.run.streak);
      this.fxOverlay.triggerScreenFlash('#0093ff', 0.14);

      if (res.stonesBroken > 0) {
        this.sound.playStoneBreak();
      }

      const syntheticOutcome: PlacementOutcome = {
        grid: this.run.grid,
        piece: createPieceByShapeId('dot_1', 'cyan'),
        anchorRow: row,
        anchorCol: 0,
        placedCells: [],
        clearedRows: [row],
        clearedCols: [],
        clearedCells: res.clearedCells,
        totalLinesCleared: 1,
        stonesBroken: res.stonesBroken,
        emptyCellCountAfter: 0,
        cornersPlaced: 0,
      };

      await this.playScoringSequence(
        activeRunId,
        res.scoreResult,
        syntheticOutcome,
        preGold,
        preTargetScore,
        layout.board.x + layout.board.size / 2,
        layout.board.y + (row + 0.5) * layout.board.cellSize
      );
    }

    if (activeRunId !== this.runInstanceId) return;
    await this.finishMoveTransition(
      activeRunId,
      res.roundCleared,
      res.runWon,
      false
    );
  }

  private async handleMove(
    slotIndex: number,
    anchorRow: number,
    anchorCol: number,
    dropX: number,
    dropY: number
  ): Promise<void> {
    const preGold = this.run.gold;
    const preTargetScore = this.run.targetScore;
    const pieceOrderInHand = this.run.hand.filter((s) => s === null).length;
    const preHandWithSlotCleared: HandSlot[] = [...this.run.hand];
    preHandWithSlotCleared[slotIndex] = null;

    const result = playRunMove(this.run, slotIndex, anchorRow, anchorCol);
    if (!result) return;

    const activeRunId = this.runInstanceId;
    this.jokerBar.setPreviewHighlightSlots([]);
    this.run = result.state;

    const {
      outcome,
      scoreResult,
      newStreak,
      dealtNewHand,
      handStartTriggers,
      roundCleared,
      runWon,
      roundLost,
    } = result.move;

    const layout = this.renderer.getLayout();
    const canvasRect = this.canvasEl.getBoundingClientRect();
    const palette = BLOCK_PALETTES[outcome.piece.color];
    this.backdrop.setStreakHeat(newStreak);

    // Immediate tactile board impact + rising musical placement note!
    this.sound.playPlace(outcome.piece.cellCount, pieceOrderInHand, newStreak);
    this.effects.addPlacementPops(
      outcome.placedCells,
      outcome.piece.color,
      layout.board
    );

    // ZERO-WAIT FAST PATH: plain placement with no clears, no Joker step, no end-of-round!
    // Keeps Block Blast placement rhythm 100% buttery & non-blocking.
    const isPlainFastMove =
      outcome.totalLinesCleared === 0 &&
      scoreResult.steps.length === 1 &&
      scoreResult.growEvents.length === 0 &&
      scoreResult.totalGoldEarned === 0 &&
      !roundCleared &&
      !runWon &&
      !roundLost;

    if (isPlainFastMove) {
      this.effects.triggerShake(1.4);
      this.visualHand = this.run.hand;
      this.scoreAnimator.showInstantPlainMove(scoreResult);
      this.hud.animateScoreGain(this.run.roundScore, 0);
      this.hud.syncStatic(this.run);
      this.renderPowerDock();
      this.recordProgress(false);

      this.effects.spawnFloatingText(
        dropX,
        dropY - 10,
        `+${scoreResult.totalScore}`,
        {
          color: '#ffffff',
          glow: palette.glow,
          scale: 0.84,
          duration: 0.62,
        }
      );

      if (dealtNewHand) {
        this.handDealAgeSec = 0;
        this.sound.playNewHand();
        this.triggerHandStartVisuals(handStartTriggers);
      }
      return;
    }

    // Full cinematic Balatro cascade for clears, Joker chains, or round-ending hits!
    this.inputLocked = true;
    this.jokerBar.setInteractive(false);
    this.visualHand = dealtNewHand ? preHandWithSlotCleared : this.run.hand;

    // Refresh Joker bar live scaling values + feed glowing embers from board into growing Jokers
    if (scoreResult.growEvents.length > 0) {
      this.jokerBar.render(this.run.jokers, this.run.jokerMemory);
      scoreResult.growEvents.forEach((ev) => {
        const targetSlot = this.jokerBar.getSlotElement(ev.jokerSlotIndex);
        this.fxOverlay.spawnPointToElementStream(
          canvasRect.left + dropX,
          canvasRect.top + dropY,
          targetSlot,
          '#ff8a24',
          5,
          {
            onArrive: () => {
              this.jokerBar.pulseJoker(ev.jokerSlotIndex, ev.growText, 'mult');
            },
          }
        );
      });
    }

    if (outcome.totalLinesCleared > 0) {
      const originRow = outcome.anchorRow + (outcome.piece.height - 1) / 2;
      const originCol = outcome.anchorCol + (outcome.piece.width - 1) / 2;
      this.sound.playClear(outcome.totalLinesCleared, newStreak);
      this.effects.spawnClearBurst(
        outcome.clearedCells,
        outcome.clearedRows,
        outcome.clearedCols,
        outcome.piece.color,
        layout.board,
        originRow,
        originCol
      );
      const shakePower =
        4.6 + outcome.totalLinesCleared * 3.1 + Math.min(newStreak, 5) * 0.95;
      this.effects.triggerShake(shakePower);
      this.backdrop.pulseHype(0.35 + outcome.totalLinesCleared * 0.25);

      if (outcome.stonesBroken > 0) {
        this.sound.playStoneBreak();
        this.effects.spawnFloatingText(
          layout.board.x + layout.board.size / 2,
          layout.board.y + layout.board.size * 0.22,
          outcome.stonesBroken === 1
            ? 'TAŞ KIRILDI!'
            : `${outcome.stonesBroken} TAŞ KIRILDI!`,
          {
            color: '#f4eee0',
            glow: 'rgba(148, 163, 184, 0.9)',
            scale: 0.96,
            duration: 1.0,
          }
        );
      }
    } else {
      this.effects.triggerShake(1.5);
    }

    await this.playScoringSequence(
      activeRunId,
      scoreResult,
      outcome,
      preGold,
      preTargetScore,
      dropX,
      dropY
    );

    if (activeRunId !== this.runInstanceId) return;

    if (dealtNewHand) {
      this.visualHand = this.run.hand;
      this.handDealAgeSec = 0;
      this.sound.playNewHand();
      this.triggerHandStartVisuals(handStartTriggers);
    }

    await this.finishMoveTransition(
      activeRunId,
      roundCleared,
      runWon,
      roundLost
    );
  }

  private async playScoringSequence(
    activeRunId: number,
    scoreResult: MoveScoreResult,
    outcome: PlacementOutcome,
    preGold: number,
    preTargetScore: number,
    dropX: number,
    dropY: number
  ): Promise<void> {
    const layout = this.renderer.getLayout();
    const canvasRect = this.canvasEl.getBoundingClientRect();
    const palette = BLOCK_PALETTES[outcome.piece.color];
    let liveGold = preGold;

    await this.scoreAnimator.playSequence(
      scoreResult,
      {
        roundTarget: preTargetScore,
        linesCleared: outcome.totalLinesCleared,
      },
      {
        onStep: (step: ScoreStep, stepIndex: number, runningTier: HypeTier) => {
          if (activeRunId !== this.runInstanceId) return;

          if (step.kind === 'all_clear') {
            this.sound.playAllClear();
            this.backdrop.pulseHype(1.25);
            this.fxOverlay.triggerScreenFlash('#ffd55a', 0.22);
            this.fxOverlay.burstAtPoint(
              canvasRect.left + layout.board.x + layout.board.size / 2,
              canvasRect.top + layout.board.y + layout.board.size / 2,
              3,
              '#ffd55a'
            );
            this.effects.triggerShake(9.5);
          }

          const tickStyle =
            step.goldDelta > 0
              ? 'gold'
              : step.multMultiplier !== undefined && step.multMultiplier !== 1
                ? 'xmult'
                : step.multDelta > 0
                  ? 'mult'
                  : 'chips';

          this.sound.playScoreTick(stepIndex, tickStyle);

          if (runningTier >= 2) {
            this.fxOverlay.igniteElement(
              this.scoreAnimator.getChipsElement(),
              'blue',
              0.7,
              runningTier === 3 ? 1.15 : 0.75
            );
            this.fxOverlay.igniteElement(
              this.scoreAnimator.getMultElement(),
              'fire',
              0.75,
              runningTier === 3 ? 1.25 : 0.85
            );
          }

          if (step.kind === 'power_double') {
            this.effects.triggerShake(5.5);
            this.backdrop.pulseHype(0.8);
            this.fxOverlay.burstAtElement(
              this.scoreAnimator.getMultElement(),
              2,
              '#ff7b29'
            );
          }

          if (step.kind === 'joker' && step.jokerSlotIndex !== undefined) {
            this.jokerBar.pulseJoker(
              step.jokerSlotIndex,
              step.badgeText,
              step.effectTag ?? 'mult'
            );

            const primaryId = step.jokerId ?? '';
            const effectiveId = step.copiedJokerId ?? primaryId;
            if (primaryId) {
              this.effects.triggerJokerBoardVfx(primaryId, outcome, layout.board);
              this.sound.playJokerSignature(primaryId);
            }
            if (step.copiedJokerId) {
              this.effects.triggerJokerBoardVfx(
                step.copiedJokerId,
                outcome,
                layout.board
              );
              this.sound.playJokerSignature(step.copiedJokerId);
            }

            const fromSlot = this.jokerBar.getSlotElement(step.jokerSlotIndex);

            if (primaryId === 'blueprint') {
              const neighbor = this.jokerBar.getSlotElement(step.jokerSlotIndex + 1);
              this.fxOverlay.spawnLightningBetweenElements(
                fromSlot,
                neighbor,
                '#5cc2ff'
              );
            } else if (primaryId === 'echo_chamber') {
              const firstSlot = this.jokerBar.getSlotElement(0);
              this.fxOverlay.spawnLightningBetweenElements(
                firstSlot,
                fromSlot,
                '#6ae8a6'
              );
            }

            if (effectiveId === 'twin_spark' && fromSlot) {
              const sr = fromSlot.getBoundingClientRect();
              this.fxOverlay.spawnLightningArc(
                sr.left + sr.width / 2,
                sr.bottom,
                canvasRect.left + layout.board.x + layout.board.size / 2,
                canvasRect.top + layout.board.y + layout.board.size / 2,
                '#ffd55a'
              );
            }

            if (effectiveId === 'corner_broker') {
              for (const coord of outcome.placedCells) {
                const isCorner =
                  (coord.row === 0 || coord.row === 7) &&
                  (coord.col === 0 || coord.col === 7);
                if (!isCorner) continue;
                const sx =
                  canvasRect.left +
                  layout.board.x +
                  (coord.col + 0.5) * layout.board.cellSize;
                const sy =
                  canvasRect.top +
                  layout.board.y +
                  (coord.row + 0.5) * layout.board.cellSize;
                this.fxOverlay.spawnPointToElementStream(
                  sx,
                  sy,
                  this.hud.getGoldPillElement(),
                  '#ffd55a',
                  4,
                  { isCoin: true }
                );
              }
            }

            const targetBox =
              tickStyle === 'gold'
                ? this.hud.getGoldPillElement()
                : tickStyle === 'chips'
                  ? this.scoreAnimator.getChipsElement()
                  : this.scoreAnimator.getMultElement();
            const orbColor =
              tickStyle === 'gold'
                ? '#ffd55a'
                : tickStyle === 'xmult'
                  ? '#ff7b29'
                  : tickStyle === 'mult'
                    ? '#fe4c40'
                    : '#0093ff';

            this.fxOverlay.spawnOrbStream(
              fromSlot,
              targetBox,
              orbColor,
              tickStyle === 'xmult' ? 5 : 3
            );

            if (tickStyle === 'xmult') {
              this.effects.triggerShake(4.8);
              this.backdrop.pulseHype(0.68);
              this.fxOverlay.burstAtElement(
                this.scoreAnimator.getMultElement(),
                1,
                '#ff7b29'
              );
            }
          }

          if (step.goldDelta > 0) {
            liveGold += step.goldDelta;
            this.hud.setDisplayedGold(liveGold, true);
          }
        },
        onBank: (totalScore, res, tier: HypeTier) => {
          if (activeRunId !== this.runInstanceId) return;

          const effectiveTier: HypeTier = res.isAllClear ? 3 : tier;
          const totalBox = this.scoreAnimator.getTotalElement();
          const targetCluster = this.hud.getTargetClusterElement();
          const targetCounter = this.hud.getTargetCounterElement();

          if (effectiveTier === 2 || effectiveTier === 3) {
            this.sound.playMegaExplosion(effectiveTier);
            this.backdrop.pulseHype(effectiveTier === 3 ? 1.35 : 0.92);
            this.fxOverlay.triggerScreenFlash(
              effectiveTier === 3 ? '#ffd55a' : '#ff7b29',
              effectiveTier === 3 ? 0.26 : 0.14
            );
            this.effects.triggerShake(effectiveTier === 3 ? 11 : 6.8);
            if (effectiveTier === 3) {
              this.effects.triggerHitstop(0.042);
            }
          } else {
            this.sound.playScoreBank(totalScore);
            if (effectiveTier === 1) {
              this.backdrop.pulseHype(0.42);
            }
          }

          if (effectiveTier >= 1) {
            this.fxOverlay.burstAtElement(
              totalBox,
              effectiveTier === 3 ? 2 : 1,
              effectiveTier === 3 ? '#ffd55a' : '#0093ff'
            );
          }

          if (effectiveTier >= 2) {
            this.fxOverlay.igniteElement(
              totalBox,
              'gold',
              effectiveTier === 3 ? 1.45 : 1.0,
              effectiveTier === 3 ? 1.3 : 0.9
            );
            this.fxOverlay.igniteElement(
              targetCluster,
              'gold',
              effectiveTier === 3 ? 1.65 : 1.1,
              effectiveTier === 3 ? 1.35 : 0.95
            );
            this.fxOverlay.spawnHypeBanner(
              pickHypeTitle(
                effectiveTier,
                outcome.totalLinesCleared,
                totalScore,
                res.isAllClear
              ),
              `${res.finalChips.toLocaleString('tr-TR')} × ${formatMultCompact(res.finalMult)} = +${totalScore.toLocaleString('tr-TR')}`,
              effectiveTier
            );
          }

          const orbCount =
            effectiveTier === 3
              ? 9
              : effectiveTier === 2
                ? 6
                : effectiveTier === 1
                  ? 3
                  : 0;
          const orbColor =
            effectiveTier === 3
              ? '#ffd55a'
              : effectiveTier === 2
                ? '#ff7b29'
                : '#0093ff';

          const startHudRoll = (): void => {
            if (activeRunId !== this.runInstanceId) return;

            if (effectiveTier >= 1) {
              this.fxOverlay.burstAtElement(
                targetCounter,
                effectiveTier,
                effectiveTier === 3
                  ? '#ffd55a'
                  : effectiveTier === 2
                    ? '#ff7b29'
                    : '#0093ff'
              );
            }

            this.hud.animateScoreGain(this.run.roundScore, effectiveTier, {
              onTick: (prog) => {
                if (activeRunId === this.runInstanceId) {
                  this.sound.playCounterRollTick(prog);
                }
              },
              onTargetShatter: () => {
                if (activeRunId !== this.runInstanceId) return;
                this.fxOverlay.burstAtElement(targetCluster, 2, '#28c274');
                this.fxOverlay.igniteElement(targetCluster, 'gold', 1.1, 1.1);
                this.backdrop.pulseHype(0.95);
              },
            });
          };

          if (orbCount > 0) {
            this.fxOverlay.spawnOrbStream(
              totalBox,
              targetCounter,
              orbColor,
              orbCount,
              startHudRoll
            );
          } else {
            startHudRoll();
          }

          const isBigFormula = res.steps.length > 1 || totalScore >= 150;
          const eqSub = isBigFormula
            ? `${res.finalChips} × ${formatMultCompact(res.finalMult)}`
            : undefined;

          this.effects.spawnFloatingText(
            dropX,
            dropY - 12,
            `+${totalScore.toLocaleString('tr-TR')}`,
            {
              subText: eqSub,
              color: effectiveTier >= 2 ? '#ffd55a' : '#ffffff',
              glow:
                effectiveTier >= 2
                  ? 'rgba(245, 166, 35, 0.95)'
                  : palette.glow,
              scale:
                effectiveTier === 3
                  ? 1.42
                  : effectiveTier === 2
                    ? 1.24
                    : isBigFormula
                      ? 1.06
                      : 0.88,
              duration:
                effectiveTier >= 2 ? 1.3 : isBigFormula ? 1.05 : 0.72,
            }
          );
        },
      }
    );
  }

  private async finishMoveTransition(
    activeRunId: number,
    roundCleared: boolean,
    runWon: boolean,
    roundLost: boolean
  ): Promise<void> {
    this.recordProgress(runWon);
    this.hud.syncStatic(this.run);
    this.renderPowerDock();

    if (runWon) {
      await this.wait(Math.round(700 / this.speedMultiplier));
      if (activeRunId !== this.runInstanceId) return;
      this.sound.playVictory();
      this.syncBackdropState();
      this.jokerBar.render(this.run.jokers, this.run.jokerMemory);
      this.fxOverlay.burstAtPoint(
        window.innerWidth * 0.5,
        window.innerHeight * 0.35,
        3,
        '#ffd55a'
      );
      this.jokerBar.closePopover();
      this.overlays.showRunEnd(this.run);
      this.inputLocked = false;
      this.jokerBar.setInteractive(true);
      return;
    }

    if (roundCleared) {
      await this.wait(Math.round(640 / this.speedMultiplier));
      if (activeRunId !== this.runInstanceId) return;
      this.sound.playRoundWin();
      this.syncBackdropState();
      this.jokerBar.render(this.run.jokers, this.run.jokerMemory);
      this.jokerBar.closePopover();
      this.hud.setDisplayedGold(this.run.gold, true);
      this.shopModal.render(this.run);
      this.inputLocked = false;
      this.jokerBar.setInteractive(true);
      return;
    }

    if (roundLost) {
      await this.wait(Math.round(460 / this.speedMultiplier));
      if (activeRunId !== this.runInstanceId) return;
      this.sound.playGameOver();
      this.jokerBar.closePopover();
      this.overlays.showRunEnd(this.run);
      this.inputLocked = false;
      return;
    }

    this.inputLocked = false;
    this.jokerBar.setInteractive(true);
  }

  private triggerHandStartVisuals(triggers: readonly HandStartTrigger[]): void {
    const layout = this.renderer.getLayout();
    const canvasRect = this.canvasEl.getBoundingClientRect();
    const slot3 = layout.traySlots[2];

    triggers.forEach((t, idx) => {
      window.setTimeout(() => {
        this.jokerBar.pulseJoker(t.jokerSlotIndex, t.badgeText, 'utility');
        this.sound.playScoreTick(idx + 3, 'chips');
        if (t.jokerId === 'pocket_cube' && slot3) {
          const fromCard = this.jokerBar.getSlotElement(t.jokerSlotIndex);
          this.fxOverlay.spawnElementToPointStream(
            fromCard,
            canvasRect.left + slot3.centerX,
            canvasRect.top + slot3.centerY,
            '#28c274',
            5
          );
        }
      }, 140 + idx * 140);
    });
  }

  private handleContinueEndless(): void {
    this.sound.unlock();
    const updated = continueEndlessMode(this.run);
    if (!updated) return;
    this.run = updated;
    this.sound.playShopBuy();
    this.syncAllImmediate();
  }

  private handleBuyJoker(offerIndex: number): void {
    this.sound.unlock();
    const updated = buyShopJoker(this.run, offerIndex);
    if (!updated) return;
    this.run = updated;
    this.sound.playShopBuy();
    this.hud.syncStatic(this.run);
    this.hud.setDisplayedGold(this.run.gold, true);
    this.jokerBar.render(this.run.jokers, this.run.jokerMemory);
    this.shopModal.render(this.run);
  }

  private handleBuyPower(powerIndex: number): void {
    this.sound.unlock();
    const updated = buyShopPower(this.run, powerIndex);
    if (!updated) return;
    this.run = updated;
    this.sound.playShopBuy();
    this.hud.syncStatic(this.run);
    this.hud.setDisplayedGold(this.run.gold, true);
    this.renderPowerDock();
    this.jokerBar.render(this.run.jokers, this.run.jokerMemory);
    this.shopModal.render(this.run);
  }

  private handleSellJoker(slotIndex: number): void {
    this.sound.unlock();
    const res = sellOwnedJoker(this.run, slotIndex);
    if (!res) return;
    this.run = res.state;
    this.sound.playShopSell();
    this.hud.syncStatic(this.run);
    this.hud.setDisplayedGold(this.run.gold, true);
    this.jokerBar.render(this.run.jokers, this.run.jokerMemory);
    this.shopModal.render(this.run);
  }

  private handleReorderJoker(fromIdx: number, toIdx: number): void {
    this.sound.unlock();
    const updated = reorderOwnedJoker(this.run, fromIdx, toIdx);
    if (!updated) return;
    this.run = updated;
    this.sound.playPickup();
    this.jokerBar.render(this.run.jokers, this.run.jokerMemory);
    this.shopModal.render(this.run);
  }

  private handleRerollShop(): void {
    this.sound.unlock();
    const updated = rerollShop(this.run);
    if (!updated) return;
    this.run = updated;
    this.sound.playReroll();
    this.hud.syncStatic(this.run);
    this.hud.setDisplayedGold(this.run.gold, true);
    this.jokerBar.render(this.run.jokers, this.run.jokerMemory);
    this.shopModal.render(this.run);
  }

  private handleStartNextRound(): void {
    this.sound.unlock();
    const res = startNextRound(this.run);
    if (!res) return;

    this.targetingPowerSlotIndex = null;
    this.dragController.cancelActiveDrag();
    this.run = res.state;
    this.recordProgress(false);
    this.visualHand = this.run.hand;
    this.handDealAgeSec = 0;
    this.effects.reset();
    this.fxOverlay.clear();
    this.scoreAnimator.reset();
    this.shopModal.hide();
    this.jokerBar.closePopover();
    this.syncAllImmediate();

    if (res.enteredBoss) {
      this.sound.playBossIntro();
      this.backdrop.pulseHype(0.95);
      this.overlays.showBossIntro(
        res.enteredBoss,
        this.run.round,
        this.run.targetScore
      );
    } else {
      this.sound.playNewHand();
    }

    this.triggerHandStartVisuals(res.handStartTriggers);
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  private startLoop(): void {
    const tick = (nowMs: number): void => {
      if (this.lastFrameMs === 0) {
        this.lastFrameMs = nowMs;
      }
      const dt = Math.min(0.05, (nowMs - this.lastFrameMs) / 1000);
      this.lastFrameMs = nowMs;

      this.handDealAgeSec += dt;
      this.backdrop.update(dt);
      this.dragController.update(dt);
      this.effects.update(dt);
      this.fxOverlay.update(dt);
      this.hud.update(dt);

      this.backdrop.render();
      this.renderer.render({
        grid: this.run.grid,
        hand: this.visualHand,
        drag: this.dragController.getActiveDragState(),
        hoverPreview: this.dragController.getHoverPreviewState(),
        powerTarget: this.dragController.getPowerTargetPreview(),
        selectedSlotIndex: this.dragController.getSelectedSlotIndex(),
        returning: this.dragController.getReturningState(),
        handDealAgeSec: this.handDealAgeSec,
        timeMs: nowMs,
        effects: this.effects,
        isBossRound: this.run.activeBoss !== null,
        armedDoubleMult: this.run.armedDoubleMult,
        streak: this.run.streak,
      });
      this.fxOverlay.render();

      window.requestAnimationFrame(tick);
    };

    window.requestAnimationFrame(tick);
  }
}

new GridatroApp();
