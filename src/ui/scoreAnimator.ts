import { type MoveScoreResult, type ScoreStep } from '../core/scoring';
import { type HypeTier } from '../render/fxOverlay';

function req<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing score animator element #${id}`);
  return el as T;
}

export interface ScoreAnimationCallbacks {
  readonly onStep?: (
    step: ScoreStep,
    stepIndex: number,
    runningProjectedTier: HypeTier
  ) => void;
  readonly onBank?: (
    totalScore: number,
    result: MoveScoreResult,
    tier: HypeTier
  ) => void;
}

export function computeHypeTier(
  score: number,
  roundTarget: number,
  linesCleared: number
): HypeTier {
  const ratio = roundTarget > 0 ? score / roundTarget : 0;
  if (score >= 2500 || (score >= 550 && ratio >= 0.85) || linesCleared >= 3) {
    return 3;
  }
  if (score >= 750 || (score >= 300 && ratio >= 0.45) || linesCleared >= 2) {
    return 2;
  }
  if (score >= 160 || linesCleared >= 1) {
    return 1;
  }
  return 0;
}

function formatMult(mult: number): string {
  if (Number.isInteger(mult)) return String(mult);
  return mult.toFixed(2).replace(/\.?0+$/, '');
}

export class ScoreAnimator {
  private readonly stripEl: HTMLElement;
  private readonly labelEl: HTMLElement;
  private readonly chipsBoxEl: HTMLElement;
  private readonly chipsValEl: HTMLElement;
  private readonly multBoxEl: HTMLElement;
  private readonly multValEl: HTMLElement;
  private readonly totalBoxEl: HTMLElement;
  private readonly totalValEl: HTMLElement;

  private activeToken = 0;
  private idleTimer: number | null = null;
  private playing = false;
  private speedMult: 1 | 2 = 1;

  constructor() {
    this.stripEl = req('score-strip');
    this.labelEl = req('score-step-label');
    this.chipsBoxEl = req('box-chips');
    this.chipsValEl = req('val-chips');
    this.multBoxEl = req('box-mult');
    this.multValEl = req('val-mult');
    this.totalBoxEl = req('box-total');
    this.totalValEl = req('val-total');
  }

  public getChipsElement(): HTMLElement {
    return this.chipsBoxEl;
  }

  public getMultElement(): HTMLElement {
    return this.multBoxEl;
  }

  public getTotalElement(): HTMLElement {
    return this.totalBoxEl;
  }

  public setSpeedMultiplier(mult: 1 | 2): void {
    this.speedMult = mult;
  }

  public isAnimating(): boolean {
    return this.playing;
  }

  /**
   * Zero-wait snappy visual update for plain placements (no line clear, no Joker step)
   * so Block Blast placement flow stays 100% instant with zero board input lock!
   */
  public showInstantPlainMove(result: MoveScoreResult): void {
    const token = ++this.activeToken;
    this.playing = false;
    if (this.idleTimer !== null) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }

    this.stripEl.className = 'score-strip active banking';
    this.chipsBoxEl.className = 'eq-box eq-chips';
    this.multBoxEl.className = 'eq-box eq-mult';
    this.totalBoxEl.className = 'eq-box eq-total visible';

    this.chipsValEl.textContent = result.finalChips.toLocaleString('tr-TR');
    this.multValEl.textContent = formatMult(result.finalMult);
    this.totalValEl.textContent = `+${result.totalScore.toLocaleString('tr-TR')}`;
    this.labelEl.textContent = `${result.finalChips.toLocaleString('tr-TR')} × ${formatMult(result.finalMult)} = +${result.totalScore.toLocaleString('tr-TR')}`;

    this.bump(this.chipsBoxEl, 'bump');
    this.bump(this.totalBoxEl, 'bank-pop');

    this.idleTimer = window.setTimeout(() => {
      if (token !== this.activeToken) return;
      this.stripEl.className = 'score-strip settled';
    }, Math.round(720 / this.speedMult));
  }

  public reset(): void {
    this.activeToken++;
    this.playing = false;
    if (this.idleTimer !== null) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.stripEl.className = 'score-strip idle';
    this.chipsBoxEl.className = 'eq-box eq-chips';
    this.multBoxEl.className = 'eq-box eq-mult';
    this.totalBoxEl.className = 'eq-box eq-total';
    this.labelEl.textContent = 'Blok sürükle veya tıkla → tahtaya bırak!';
    this.chipsValEl.textContent = '0';
    this.multValEl.textContent = '1';
    this.totalValEl.textContent = '+0';
  }

  public async playSequence(
    result: MoveScoreResult,
    context: { readonly roundTarget: number; readonly linesCleared: number },
    callbacks: ScoreAnimationCallbacks = {}
  ): Promise<void> {
    const token = ++this.activeToken;
    this.playing = true;
    if (this.idleTimer !== null) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }

    this.stripEl.className = 'score-strip active';
    this.chipsBoxEl.className = 'eq-box eq-chips';
    this.multBoxEl.className = 'eq-box eq-mult';
    this.totalBoxEl.className = 'eq-box eq-total';
    this.chipsValEl.textContent = '0';
    this.multValEl.textContent = '1';
    this.totalValEl.textContent = '+0';

    const steps = result.steps;
    const isSimpleMove = steps.length === 1;
    const finalTier = computeHypeTier(
      result.totalScore,
      context.roundTarget,
      context.linesCleared
    );

    for (let i = 0; i < steps.length; i++) {
      if (token !== this.activeToken) return;
      const step = steps[i];

      this.labelEl.textContent = `${step.label}  •  ${step.badgeText}`;
      this.chipsValEl.textContent = step.chipsAfter.toLocaleString('tr-TR');
      this.multValEl.textContent = formatMult(step.multAfter);

      const runningScore = Math.floor(step.chipsAfter * step.multAfter);
      const runningTier = computeHypeTier(
        runningScore,
        context.roundTarget,
        step.kind === 'placement' ? 0 : context.linesCleared
      );
      this.applyHeatClasses(runningTier);

      if (step.chipsDelta !== 0) {
        this.bump(this.chipsBoxEl, 'bump');
      }
      if (step.multMultiplier !== undefined && step.multMultiplier !== 1) {
        this.bump(this.multBoxEl, 'xmult-bump');
      } else if (step.multDelta !== 0) {
        this.bump(this.multBoxEl, 'bump');
      }

      callbacks.onStep?.(step, i, runningTier);

      const baseDelay = isSimpleMove
        ? 100
        : Math.max(140, 220 - Math.min(i, 5) * 14);
      await this.wait(Math.max(55, Math.round(baseDelay / this.speedMult)));
    }

    if (token !== this.activeToken) return;

    // Multiply Chips x Mult slam & bank into total score
    this.applyHeatClasses(finalTier);
    this.stripEl.classList.add('banking');
    this.bump(this.chipsBoxEl, 'bump');
    this.bump(this.multBoxEl, finalTier >= 2 ? 'xmult-bump' : 'bump');

    this.totalValEl.textContent = `+${result.totalScore.toLocaleString('tr-TR')}`;
    this.totalBoxEl.classList.add('visible');
    if (finalTier === 1) this.totalBoxEl.classList.add('tier-1');
    if (finalTier === 2) this.totalBoxEl.classList.add('big', 'tier-2');
    if (finalTier === 3) this.totalBoxEl.classList.add('big', 'tier-3');
    this.bump(this.totalBoxEl, 'bank-pop');

    this.labelEl.textContent = `${result.finalChips.toLocaleString('tr-TR')} × ${formatMult(result.finalMult)} = +${result.totalScore.toLocaleString('tr-TR')}`;

    callbacks.onBank?.(result.totalScore, result, finalTier);

    const baseSettle =
      finalTier === 3 ? 420 : finalTier === 2 ? 310 : isSimpleMove ? 120 : 210;
    await this.wait(Math.max(70, Math.round(baseSettle / this.speedMult)));
    if (token !== this.activeToken) return;

    this.playing = false;

    this.idleTimer = window.setTimeout(() => {
      if (token !== this.activeToken) return;
      this.stripEl.className = 'score-strip settled';
      this.chipsBoxEl.classList.remove('blazing');
      this.multBoxEl.classList.remove('blazing');
    }, Math.round((finalTier >= 2 ? 1400 : 850) / this.speedMult));
  }

  private applyHeatClasses(tier: HypeTier): void {
    this.stripEl.classList.remove('heat-1', 'heat-2', 'heat-3');
    if (tier >= 1) this.stripEl.classList.add(`heat-${tier}`);
    this.chipsBoxEl.classList.toggle('blazing', tier >= 2);
    this.multBoxEl.classList.toggle('blazing', tier >= 2);
  }

  private bump(el: HTMLElement, cls: string): void {
    el.classList.remove('bump', 'xmult-bump', 'bank-pop');
    void el.offsetWidth;
    el.classList.add(cls);
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }
}
