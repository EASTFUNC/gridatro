import { type BossModifier } from '../core/bosses';
import {
  type RunState,
  STAKE_CONFIGS,
  STAKE_LIST,
  type StakeId,
  VICTORY_ROUND,
} from '../core/run';
import { getJokerArtDataUrl } from '../jokers/art';

function req<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing Overlay element #${id}`);
  return el as T;
}

export interface PersistentRecords {
  readonly bestRound: number;
  readonly bestSingleMove: number;
  readonly runsWon: number;
}

export interface OverlayCallbacks {
  readonly onDismissBossIntro: () => void;
  readonly onContinueEndless: () => void;
  readonly onRestartRun: () => void;
  readonly onSelectStake: (stake: StakeId) => void;
}

export class OverlaysController {
  private readonly bossOverlayEl: HTMLElement;
  private readonly biEyebrowEl: HTMLElement;
  private readonly biIconEl: HTMLElement;
  private readonly biTitleEl: HTMLElement;
  private readonly biDescEl: HTMLElement;
  private readonly biTargetEl: HTMLElement;
  private readonly biStartBtnEl: HTMLButtonElement;

  private readonly stakeOverlayEl: HTMLElement;
  private readonly stakeRecordsEl: HTMLElement;
  private readonly stakeOptionsEl: HTMLElement;
  private readonly stakeCloseBtnEl: HTMLButtonElement;

  private readonly helpOverlayEl: HTMLElement;
  private readonly helpCloseBtnEl: HTMLButtonElement;

  private readonly endOverlayEl: HTMLElement;
  private readonly endCardEl: HTMLElement;
  private readonly reEyebrowEl: HTMLElement;
  private readonly reTitleEl: HTMLElement;
  private readonly reSubtitleEl: HTMLElement;
  private readonly reRoundEl: HTMLElement;
  private readonly reBestMoveEl: HTMLElement;
  private readonly reLinesEl: HTMLElement;
  private readonly reStreakEl: HTMLElement;
  private readonly reGoldEl: HTMLElement;
  private readonly reBossesEl: HTMLElement;
  private readonly reJokersSectionEl: HTMLElement;
  private readonly reJokersListEl: HTMLElement;
  private readonly endlessBtnEl: HTMLButtonElement;
  private readonly playAgainBtnEl: HTMLButtonElement;
  private readonly changeStakeEndBtnEl: HTMLButtonElement;

  private readonly callbacks: OverlayCallbacks;
  private bossIntroVisible = false;
  private stakeModalVisible = false;
  private helpModalVisible = false;

  constructor(callbacks: OverlayCallbacks) {
    this.callbacks = callbacks;
    this.bossOverlayEl = req('boss-intro-overlay');
    this.biEyebrowEl = req('bi-eyebrow');
    this.biIconEl = req('bi-icon');
    this.biTitleEl = req('bi-title');
    this.biDescEl = req('bi-desc');
    this.biTargetEl = req('bi-target');
    this.biStartBtnEl = req<HTMLButtonElement>('btn-boss-start');

    this.stakeOverlayEl = req('stake-overlay');
    this.stakeRecordsEl = req('stake-records');
    this.stakeOptionsEl = req('stake-options');
    this.stakeCloseBtnEl = req<HTMLButtonElement>('btn-stake-close');

    this.helpOverlayEl = req('help-overlay');
    this.helpCloseBtnEl = req<HTMLButtonElement>('btn-help-close');

    this.endOverlayEl = req('run-end-overlay');
    this.endCardEl = req('run-end-card');
    this.reEyebrowEl = req('re-eyebrow');
    this.reTitleEl = req('re-title');
    this.reSubtitleEl = req('re-subtitle');
    this.reRoundEl = req('re-round');
    this.reBestMoveEl = req('re-best-move');
    this.reLinesEl = req('re-lines');
    this.reStreakEl = req('re-streak');
    this.reGoldEl = req('re-gold');
    this.reBossesEl = req('re-bosses');
    this.reJokersSectionEl = req('re-jokers-section');
    this.reJokersListEl = req('re-jokers-list');
    this.endlessBtnEl = req<HTMLButtonElement>('btn-endless');
    this.playAgainBtnEl = req<HTMLButtonElement>('btn-play-again');
    this.changeStakeEndBtnEl = req<HTMLButtonElement>('btn-change-stake-end');

    this.biStartBtnEl.addEventListener('click', () => {
      this.hideBossIntro();
      callbacks.onDismissBossIntro();
    });

    this.stakeCloseBtnEl.addEventListener('click', () => {
      this.hideStakePicker();
    });

    this.helpCloseBtnEl.addEventListener('click', () => {
      this.hideHelp();
    });

    this.helpOverlayEl.addEventListener('click', (e) => {
      if (e.target === this.helpOverlayEl) {
        this.hideHelp();
      }
    });

    this.endlessBtnEl.addEventListener('click', () => {
      this.hideRunEnd();
      callbacks.onContinueEndless();
    });

    this.playAgainBtnEl.addEventListener('click', () => {
      this.hideRunEnd();
      callbacks.onRestartRun();
    });
  }

  public bindEndStakeButton(onOpen: () => void): void {
    this.changeStakeEndBtnEl.addEventListener('click', onOpen);
  }

  public isModalBlockingBoard(): boolean {
    return (
      this.bossIntroVisible || this.stakeModalVisible || this.helpModalVisible
    );
  }

  public showHelp(): void {
    this.helpModalVisible = true;
    this.helpOverlayEl.hidden = false;
  }

  public hideHelp(): void {
    this.helpModalVisible = false;
    this.helpOverlayEl.hidden = true;
  }

  public showStakePicker(
    activeStake: StakeId,
    records: PersistentRecords
  ): void {
    this.stakeModalVisible = true;
    this.stakeRecordsEl.innerHTML = `
      <div class="sr-pill"><span>EN İYİ TUR</span><strong>TUR ${records.bestRound}</strong></div>
      <div class="sr-pill"><span>EN İYİ HAMLE</span><strong>${records.bestSingleMove.toLocaleString('tr-TR')}</strong></div>
      <div class="sr-pill"><span>ZAFER</span><strong>${records.runsWon}</strong></div>
    `;

    this.stakeOptionsEl.innerHTML = '';
    for (const stake of STAKE_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `stake-option-card stake-${stake.id}${
        stake.id === activeStake ? ' active' : ''
      }`;
      btn.innerHTML = `
        <div class="so-top">
          <span class="so-name">${stake.name}</span>
          <span class="so-badge">${stake.id === activeStake ? 'AKTİF • YENİLE' : 'BAŞLAT'}</span>
        </div>
        <p class="so-desc">${stake.description}</p>
      `;
      btn.addEventListener('click', () => {
        this.hideStakePicker();
        this.hideRunEnd();
        this.callbacks.onSelectStake(stake.id);
      });
      this.stakeOptionsEl.appendChild(btn);
    }

    this.stakeOverlayEl.hidden = false;
  }

  public hideStakePicker(): void {
    this.stakeModalVisible = false;
    this.stakeOverlayEl.hidden = true;
  }

  public showBossIntro(
    boss: BossModifier,
    round: number,
    targetScore: number
  ): void {
    this.bossIntroVisible = true;
    const isFinal = round === VICTORY_ROUND;
    this.biEyebrowEl.textContent = isFinal
      ? `FİNAL BOSS • TUR ${round}`
      : `BOSS TURU • TUR ${round}`;
    this.biIconEl.textContent = boss.icon;
    this.biTitleEl.textContent = boss.title;
    this.biDescEl.textContent = boss.description;
    this.biTargetEl.textContent = targetScore.toLocaleString('tr-TR');
    this.bossOverlayEl.style.setProperty('--boss-accent', boss.accentColor);
    this.bossOverlayEl.hidden = false;
  }

  public hideBossIntro(): void {
    this.bossIntroVisible = false;
    this.bossOverlayEl.hidden = true;
  }

  public hideRunEnd(): void {
    this.endOverlayEl.hidden = true;
  }

  public hideAll(): void {
    this.hideBossIntro();
    this.hideStakePicker();
    this.hideHelp();
    this.hideRunEnd();
  }

  public showRunEnd(state: RunState): void {
    const isVictory = state.phase === 'run_won';
    const stakeName = STAKE_CONFIGS[state.stake].badge;
    this.endCardEl.classList.toggle('victory', isVictory);
    this.endCardEl.classList.toggle('defeat', !isVictory);

    if (isVictory) {
      this.reEyebrowEl.textContent = `${stakeName} BAHİS • FİNAL BOSS YENİLDİ`;
      this.reTitleEl.textContent = 'ZAFER!';
      this.reSubtitleEl.textContent =
        "Gridatro run'ını tamamladın! İstersen Mağaza'dan güçlenip Sonsuz Mod'da rekorunu zorlayabilirsin.";
      this.reSubtitleEl.hidden = false;
      this.endlessBtnEl.hidden = false;
      this.endlessBtnEl.textContent = `SONSUZ MODA DEVAM ET (TUR ${state.round + 1}) →`;
      this.playAgainBtnEl.textContent = 'YENİ RUN BAŞLAT';
    } else {
      const reasonText =
        state.loseReason === 'out_of_hands'
          ? 'EL HAKKI BİTTİ — HEDEF SKORA ULAŞILAMADI'
          : 'TAHTADA GEÇERLİ HAMLE KALMADI';
      this.reEyebrowEl.textContent = state.endlessMode
        ? `SONSUZ MOD • ${reasonText}`
        : `${stakeName} BAHİS • ${reasonText}`;
      this.reTitleEl.textContent = 'RUN BİTTİ';
      this.reSubtitleEl.textContent = `Tur ${state.round} hedefi: ${state.roundScore.toLocaleString('tr-TR')} / ${state.targetScore.toLocaleString('tr-TR')}`;
      this.reSubtitleEl.hidden = false;
      this.endlessBtnEl.hidden = true;
      this.playAgainBtnEl.textContent = 'TEKRAR DENE';
    }

    this.reRoundEl.textContent = `TUR ${state.round}`;
    this.reBestMoveEl.textContent =
      state.stats.bestSingleMoveScore.toLocaleString('tr-TR');
    this.reLinesEl.textContent = String(state.stats.totalLinesCleared);
    this.reStreakEl.textContent = `×${state.maxStreak}`;
    this.reGoldEl.textContent = `$${state.stats.totalGoldEarned}`;
    this.reBossesEl.textContent = String(state.stats.bossesDefeated);

    if (state.jokers.length > 0) {
      this.reJokersSectionEl.hidden = false;
      this.reJokersListEl.innerHTML = '';

      let mvpId: string | null = null;
      let maxTriggers = 0;
      for (const joker of state.jokers) {
        const count = state.stats.jokerTriggerCounts[joker.id] ?? 0;
        if (count > maxTriggers) {
          maxTriggers = count;
          mvpId = joker.id;
        }
      }

      for (const joker of state.jokers) {
        const count = state.stats.jokerTriggerCounts[joker.id] ?? 0;
        const isMvp = mvpId === joker.id && maxTriggers > 0;
        const artUrl = getJokerArtDataUrl(joker.id);
        const chip = document.createElement('div');
        chip.className = `re-joker-chip${isMvp ? ' mvp' : ''}`;
        chip.style.setProperty('--joker-accent', joker.accentColor);
        chip.innerHTML = `
          <img class="re-jc-thumb" src="${artUrl}" alt="${joker.name}" />
          <span class="re-jc-name">${joker.name}</span>
          ${count > 0 ? `<span class="re-jc-count">${count}×</span>` : ''}
          ${isMvp ? `<span class="re-jc-mvp">MVP</span>` : ''}
        `;
        this.reJokersListEl.appendChild(chip);
      }
    } else {
      this.reJokersSectionEl.hidden = true;
    }

    this.endOverlayEl.hidden = false;
  }
}
