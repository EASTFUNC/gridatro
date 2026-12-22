import { countRemainingStones } from '../core/bosses';
import { MAX_POWER_CARDS, type PowerCardDef } from '../core/powers';
import {
  computeInterestGold,
  type RunState,
  STAKE_CONFIGS,
  STREAK_GRACE_MOVES,
  VICTORY_ROUND,
} from '../core/run';
import { type HypeTier } from '../render/fxOverlay';
import { getBossIconSvg, getPowerIconSvg, UI_ICONS } from './icons';

function req<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing HUD element #${id}`);
  return el as T;
}

export interface HudRollCallbacks {
  readonly onTick?: (progress01: number) => void;
  readonly onTargetShatter?: () => void;
}

export interface PowerDockRenderOptions {
  readonly phase: RunState['phase'];
  readonly armedDoubleMult: boolean;
  readonly targetingSlotIndex: number | null;
  readonly onUsePower: (slotIndex: number) => void;
  readonly onCancelTarget: () => void;
}

export class HudController {
  private readonly roundEl: HTMLElement;
  private readonly stakeBtnEl: HTMLButtonElement;
  private readonly endlessBadgeEl: HTMLElement;
  private readonly bossChipEl: HTMLElement;
  private readonly targetClusterEl: HTMLElement;
  private readonly targetLabelEl: HTMLElement;
  private readonly scoreRatioEl: HTMLElement;
  private readonly progressFillEl: HTMLElement;
  private readonly handsPillEl: HTMLElement;
  private readonly handsEl: HTMLElement;
  private readonly goldPillEl: HTMLElement;
  private readonly goldEl: HTMLElement;
  private readonly streakPillEl: HTMLElement;
  private readonly streakEl: HTMLElement;
  private readonly streakDotsEl: HTMLElement;

  private readonly bossBarEl: HTMLElement;
  private readonly bossIconEl: HTMLElement;
  private readonly bossNameEl: HTMLElement;
  private readonly bossStatusEl: HTMLElement;

  private readonly discardBtnEl: HTMLButtonElement;
  private readonly interestHintEl: HTMLElement;
  private readonly doublePillEl: HTMLElement;
  private readonly powerSlotsEl: HTMLElement;
  private readonly powerCancelBarEl: HTMLElement;
  private readonly powerCancelLabelEl: HTMLElement;
  private readonly powerCancelBtnEl: HTMLButtonElement;

  private displayedScore = 0;
  private rollStartScore = 0;
  private targetDisplayedScore = 0;
  private currentTargetScore = 400;
  private rollTier: HypeTier = 0;
  private rollTickAcc = 0;
  private speedMult: 1 | 2 = 1;
  private targetShatteredNotified = false;
  private surgeClearTimer: number | null = null;
  private rollCallbacks: HudRollCallbacks = {};
  private cancelTargetHandler: (() => void) | null = null;

  constructor() {
    this.roundEl = req('hud-round');
    this.stakeBtnEl = req<HTMLButtonElement>('btn-stake');
    this.endlessBadgeEl = req('hud-endless-badge');
    this.bossChipEl = req('hud-boss-chip');
    this.targetClusterEl = req('hud-target-cluster');
    this.targetLabelEl = req('hud-target-label');
    this.scoreRatioEl = req('hud-score-ratio');
    this.progressFillEl = req('hud-progress-fill');
    this.handsPillEl = req('hud-hands-pill');
    this.handsEl = req('hud-hands');
    this.goldPillEl = req('hud-gold-pill');
    this.goldEl = req('hud-gold');
    this.streakPillEl = req('hud-streak-pill');
    this.streakEl = req('hud-streak');
    this.streakDotsEl = req('hud-streak-dots');

    this.bossBarEl = req('hud-boss-bar');
    this.bossIconEl = req('hud-boss-icon');
    this.bossNameEl = req('hud-boss-name');
    this.bossStatusEl = req('hud-boss-status');

    this.discardBtnEl = req<HTMLButtonElement>('btn-discard');
    this.interestHintEl = req('hud-interest-hint');
    this.doublePillEl = req('hud-double-pill');
    this.powerSlotsEl = req('power-slots');
    this.powerCancelBarEl = req('power-cancel-bar');
    this.powerCancelLabelEl = req('power-cancel-label');
    this.powerCancelBtnEl = req<HTMLButtonElement>('btn-power-cancel');

    this.powerCancelBtnEl.addEventListener('click', () => {
      this.cancelTargetHandler?.();
    });
  }

  public setSpeedMultiplier(mult: 1 | 2): void {
    this.speedMult = mult;
  }

  public getTargetClusterElement(): HTMLElement {
    return this.targetClusterEl;
  }

  public getTargetCounterElement(): HTMLElement {
    return this.scoreRatioEl;
  }

  public getGoldPillElement(): HTMLElement {
    return this.goldPillEl;
  }

  public syncImmediate(state: RunState): void {
    this.displayedScore = state.roundScore;
    this.rollStartScore = state.roundScore;
    this.targetDisplayedScore = state.roundScore;
    this.currentTargetScore = state.targetScore;
    this.targetShatteredNotified = state.roundScore >= state.targetScore;
    this.clearSurgeClasses();
    this.syncStatic(state);
    this.renderScoreBar();
  }

  public syncStatic(state: RunState): void {
    this.roundEl.textContent = state.endlessMode
      ? `TUR ${state.round}`
      : `TUR ${state.round} / ${VICTORY_ROUND}`;

    const stakeCfg = STAKE_CONFIGS[state.stake];
    this.stakeBtnEl.textContent = stakeCfg.badge;
    this.stakeBtnEl.className = `stake-mini-btn stake-${state.stake}`;

    this.endlessBadgeEl.hidden = !state.endlessMode;
    this.currentTargetScore = state.targetScore;

    const boss = state.activeBoss;
    this.bossChipEl.hidden = boss === null;
    this.targetLabelEl.textContent = boss ? 'BOSS HEDEFİ' : 'HEDEF SKOR';
    this.targetLabelEl.classList.toggle('boss-text', boss !== null);

    if (boss) {
      this.bossBarEl.hidden = false;
      this.bossIconEl.innerHTML = getBossIconSvg(boss.id);
      this.bossNameEl.textContent = boss.title;
      this.bossStatusEl.textContent = this.formatBossLiveStatus(state);
    } else {
      this.bossBarEl.hidden = true;
    }

    this.handsEl.textContent = `${state.handsRemaining} / ${state.handsTotal}`;
    this.handsPillEl.classList.toggle('low', state.handsRemaining === 2);
    this.handsPillEl.classList.toggle('critical', state.handsRemaining <= 1);

    this.goldEl.textContent = `$${state.gold}`;

    if (state.streak >= 1 && state.streakGraceLeft > 0) {
      this.streakPillEl.hidden = false;
      this.streakPillEl.classList.toggle('hot', state.streak >= 2);
      this.streakEl.textContent = `×${state.streak}`;
      let dotsHtml = '';
      for (let d = 0; d < STREAK_GRACE_MOVES; d++) {
        const lit = d < state.streakGraceLeft;
        dotsHtml += `<span class="s-dot${lit ? ' lit' : ''}"></span>`;
      }
      this.streakDotsEl.innerHTML = dotsHtml;
    } else {
      this.streakPillEl.hidden = true;
      this.streakPillEl.classList.remove('hot');
    }

    this.doublePillEl.hidden = !state.armedDoubleMult;

    this.discardBtnEl.disabled =
      state.phase !== 'playing' || state.discardsRemaining <= 0;
    this.discardBtnEl.classList.toggle('clutch-save', state.stuckCanDiscard);
    this.discardBtnEl.innerHTML = state.stuckCanDiscard
      ? `${UI_ICONS.warn}<span>DEĞİŞTİR (${state.discardsRemaining}/${state.discardsTotal})</span>`
      : `${UI_ICONS.shuffle}<span>EL DEĞİŞTİR (${state.discardsRemaining}/${state.discardsTotal})</span>`;

    const nextInterest = computeInterestGold(state.gold);
    this.interestHintEl.textContent =
      nextInterest > 0 ? `Faiz +$${nextInterest}` : `$5 → +$1`;
    this.interestHintEl.classList.toggle('active-interest', nextInterest > 0);
  }

  public renderPowers(
    powers: readonly PowerCardDef[],
    opts: PowerDockRenderOptions
  ): void {
    this.cancelTargetHandler = opts.onCancelTarget;
    this.powerSlotsEl.innerHTML = '';

    for (let i = 0; i < MAX_POWER_CARDS; i++) {
      const power = powers[i];
      if (!power) {
        const emptyEl = document.createElement('div');
        emptyEl.className = 'power-slot empty';
        emptyEl.innerHTML = `<span class="power-empty-txt">GÜÇ ${i + 1}</span>`;
        this.powerSlotsEl.appendChild(emptyEl);
        continue;
      }

      const isTargeting = opts.targetingSlotIndex === i;
      const disabled =
        opts.phase !== 'playing' ||
        (power.id === 'double_mult' && opts.armedDoubleMult);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `power-slot filled${isTargeting ? ' targeting' : ''}`;
      btn.style.setProperty('--power-accent', power.accentColor);
      btn.disabled = disabled;
      btn.title = `${power.name}: ${power.shortDesc}`;
      btn.innerHTML = `
        <span class="power-slot-icon">${getPowerIconSvg(power.id)}</span>
        <span class="power-slot-name">${power.name}</span>
      `;
      btn.addEventListener('click', () => {
        if (!disabled) {
          opts.onUsePower(i);
        }
      });
      this.powerSlotsEl.appendChild(btn);
    }

    if (
      opts.targetingSlotIndex !== null &&
      powers[opts.targetingSlotIndex]
    ) {
      const activePower = powers[opts.targetingSlotIndex];
      this.powerCancelBarEl.hidden = false;
      this.powerCancelLabelEl.textContent =
        activePower.targetMode === 'board_cell'
          ? '3×3 patlatma merkezi seç'
          : 'Buharlaştırılacak satırı seç';
    } else {
      this.powerCancelBarEl.hidden = true;
    }
  }

  private formatBossLiveStatus(state: RunState): string {
    const boss = state.activeBoss;
    if (!boss) return '';
    switch (boss.id) {
      case 'stone_grid': {
        const left = countRemainingStones(state.grid);
        return left > 0
          ? `${left} taş kaldı (hatla kırılır)`
          : 'Tüm taşlar kırıldı!';
      }
      case 'heavy_hand':
        return 'Yalnızca 4+ kareli büyük bloklar';
      case 'cold_open':
        return state.coldLinesRemaining > 0
          ? `İlk ${boss.coldClearCount ?? 2} temizlik +Çarpan vermez (Kalan: ${state.coldLinesRemaining})`
          : 'Buz kırıldı — normal Çarpan aktif!';
      case 'short_fuse':
        return 'Kısaltılmış tur: 4 El Hakkı';
    }
  }

  public animateScoreGain(
    newTotalScore: number,
    tier: HypeTier,
    callbacks: HudRollCallbacks = {}
  ): void {
    this.rollStartScore = this.displayedScore;
    this.targetDisplayedScore = newTotalScore;
    this.rollTier = tier;
    this.rollTickAcc = 0;
    this.rollCallbacks = callbacks;

    this.clearSurgeClasses();
    if (tier === 1) {
      this.targetClusterEl.classList.add('surge-1');
    } else if (tier === 2) {
      this.targetClusterEl.classList.add('surge-2');
    } else if (tier === 3) {
      this.targetClusterEl.classList.add('surge-3');
    }

    this.pulseElement(this.scoreRatioEl);

    if (tier >= 1) {
      this.surgeClearTimer = window.setTimeout(
        () => this.clearSurgeClasses(),
        tier === 3 ? 1600 : tier === 2 ? 1200 : 650
      );
    }
  }

  public setDisplayedGold(gold: number, pop = true): void {
    this.goldEl.textContent = `$${gold}`;
    const nextInterest = computeInterestGold(gold);
    this.interestHintEl.textContent =
      nextInterest > 0 ? `Faiz: +$${nextInterest}` : `$5 → +$1 Faiz`;
    this.interestHintEl.classList.toggle('active-interest', nextInterest > 0);
    if (pop) {
      this.pulseElement(this.goldPillEl);
    }
  }

  public update(dt: number): void {
    if (this.displayedScore !== this.targetDisplayedScore) {
      const diff = this.targetDisplayedScore - this.displayedScore;
      if (diff > 0) {
        const baseRate =
          this.rollTier === 3 ? 6.2 : this.rollTier === 2 ? 8.2 : 12.5;
        const speedRate = baseRate * this.speedMult;
        const step = Math.max(1, Math.ceil(diff * Math.min(1, dt * speedRate)));
        this.displayedScore = Math.min(
          this.targetDisplayedScore,
          this.displayedScore + step
        );

        if (this.rollTier >= 1) {
          this.rollTickAcc += dt;
          const interval = this.rollTier === 3 ? 0.044 : 0.056;
          if (this.rollTickAcc >= interval) {
            this.rollTickAcc = 0;
            const totalGain = Math.max(
              1,
              this.targetDisplayedScore - this.rollStartScore
            );
            const prog =
              (this.displayedScore - this.rollStartScore) / totalGain;
            this.rollCallbacks.onTick?.(prog);
          }
        }

        if (
          !this.targetShatteredNotified &&
          this.displayedScore >= this.currentTargetScore
        ) {
          this.targetShatteredNotified = true;
          this.targetClusterEl.classList.add('target-shattered');
          this.rollCallbacks.onTargetShatter?.();
        }
      } else {
        this.displayedScore = this.targetDisplayedScore;
      }
      this.renderScoreBar();
    }
  }

  private clearSurgeClasses(): void {
    if (this.surgeClearTimer !== null) {
      window.clearTimeout(this.surgeClearTimer);
      this.surgeClearTimer = null;
    }
    this.targetClusterEl.classList.remove(
      'surge-1',
      'surge-2',
      'surge-3',
      'target-shattered'
    );
  }

  private renderScoreBar(): void {
    const cur = Math.floor(this.displayedScore);
    const tgt = Math.max(1, this.currentTargetScore);
    this.scoreRatioEl.textContent = `${cur.toLocaleString('tr-TR')} / ${tgt.toLocaleString('tr-TR')}`;

    const pct = Math.min(100, (cur / tgt) * 100);
    this.progressFillEl.style.width = `${pct.toFixed(1)}%`;
    this.progressFillEl.classList.toggle('cleared', cur >= tgt);
  }

  private pulseElement(el: HTMLElement): void {
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    window.setTimeout(() => el.classList.remove('pop'), 240);
  }
}
