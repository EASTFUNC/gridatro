import { MAX_POWER_CARDS } from '../core/powers';
import {
  computeInterestGold,
  getTargetScoreForRound,
  MAX_JOKERS,
  type RunState,
  VICTORY_ROUND,
} from '../core/run';
import { getJokerArtDataUrl } from '../jokers/art';
import {
  getJokerLiveDescription,
  getJokerSellValue,
} from '../jokers/registry';
import { type JokerEffectTag, type JokerRarity } from '../jokers/types';
import { getBossIconSvg, getPowerIconSvg } from './icons';
import { formatRichEffectHtml } from './textFormat';

function req<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing ShopModal element #${id}`);
  return el as T;
}

export interface ShopCallbacks {
  readonly onBuy: (offerIndex: number) => void;
  readonly onBuyPower: (powerOfferIndex: number) => void;
  readonly onSell: (jokerSlotIndex: number) => void;
  readonly onReorder: (fromIndex: number, toIndex: number) => void;
  readonly onReroll: () => void;
  readonly onNextRound: () => void;
}

const RARITY_LABELS: Record<JokerRarity, string> = {
  common: 'YAYGIN',
  uncommon: 'NADİR',
  rare: 'EFSANE',
};

const TAG_LABELS: Record<JokerEffectTag, string> = {
  chips: '+ÇİP',
  mult: '+ÇRP',
  xmult: '×ÇRP',
  gold: '+$',
  utility: 'ÖZEL',
};

const COMPACT_POWER_HINTS: Record<string, string> = {
  bomb_3x3: '3×3 alanı patlatır',
  row_laser: 'Tüm satırı temizler',
  golden_dot: 'Eline 1×1 blok ekler',
  double_mult: 'Sonraki hamle ×2 Çrp',
};

export class ShopModalController {
  private readonly overlayEl: HTMLElement;
  private readonly eyebrowEl: HTMLElement;
  private readonly goldValEl: HTMLElement;
  private readonly nextInterestEl: HTMLElement;
  private readonly rewardStripEl: HTMLElement;
  private readonly eventsBarEl: HTMLElement;
  private readonly bossPreviewEl: HTMLElement;
  private readonly offersEl: HTMLElement;
  private readonly powersEl: HTMLElement;
  private readonly ownedWrapEl: HTMLElement;
  private readonly ownedCountEl: HTMLElement;
  private readonly ownedListEl: HTMLElement;
  private readonly rerollBtnEl: HTMLButtonElement;
  private readonly nextBtnEl: HTMLButtonElement;
  private readonly callbacks: ShopCallbacks;

  constructor(callbacks: ShopCallbacks) {
    this.overlayEl = req('shop-overlay');
    this.eyebrowEl = req('shop-cleared-eyebrow');
    this.goldValEl = req('shop-gold-val');
    this.nextInterestEl = req('shop-next-interest');
    this.rewardStripEl = req('shop-reward-strip');
    this.eventsBarEl = req('shop-events');
    this.bossPreviewEl = req('shop-boss-preview');
    this.offersEl = req('shop-offers');
    this.powersEl = req('shop-powers');
    this.ownedWrapEl = req('shop-owned-wrap');
    this.ownedCountEl = req('shop-owned-count');
    this.ownedListEl = req('shop-owned-list');
    this.rerollBtnEl = req<HTMLButtonElement>('btn-shop-reroll');
    this.nextBtnEl = req<HTMLButtonElement>('btn-shop-next');
    this.callbacks = callbacks;

    this.rerollBtnEl.addEventListener('click', () => this.callbacks.onReroll());
    this.nextBtnEl.addEventListener('click', () => this.callbacks.onNextRound());
  }

  public hide(): void {
    this.overlayEl.hidden = true;
  }

  public render(state: RunState): void {
    if (state.phase !== 'shop' || !state.shop) {
      this.overlayEl.hidden = true;
      return;
    }

    const { shop } = state;
    this.overlayEl.hidden = false;

    const clearedBoss = state.activeBoss !== null;
    this.eyebrowEl.textContent = clearedBoss
      ? `BOSS ${state.round} YENİLDİ`
      : `TUR ${state.round} GEÇİLDİ`;
    this.goldValEl.textContent = `$${state.gold}`;
    this.nextInterestEl.textContent = String(computeInterestGold(state.gold));

    const { lastReward } = shop;
    const chunks: string[] = [`<span>Tur <b>+$${lastReward.baseGold}</b></span>`];
    if (lastReward.handsBonusGold > 0) {
      chunks.push(`<span>El <b>+$${lastReward.handsBonusGold}</b></span>`);
    }
    if (lastReward.interestGold > 0) {
      chunks.push(`<span>Faiz <b>+$${lastReward.interestGold}</b></span>`);
    }
    if (lastReward.bossBonusGold > 0) {
      chunks.push(`<span>Boss <b>+$${lastReward.bossBonusGold}</b></span>`);
    }
    chunks.push(`<span class="ris-total"><b>+$${lastReward.totalGold}</b></span>`);
    this.rewardStripEl.innerHTML = chunks.join('<span class="ris-dot">·</span>');

    if (shop.roundEvents.length > 0) {
      this.eventsBarEl.hidden = false;
      this.eventsBarEl.innerHTML = shop.roundEvents
        .map((msg) => `<div class="shop-event-pill">${msg.replace(/^[^\wğüşöçıİĞÜŞÖÇ]+/u, '')}</div>`)
        .join('');
    } else {
      this.eventsBarEl.hidden = true;
    }

    // Ultra-slim 1-line Boss Scouting Alert
    const nextRound = state.round + 1;
    const nextTarget = getTargetScoreForRound(nextRound, state.stake);
    if (shop.upcomingBoss) {
      const b = shop.upcomingBoss;
      const bossTag = nextRound === VICTORY_ROUND ? 'FİNAL BOSS' : `TUR ${nextRound} BOSS`;
      this.bossPreviewEl.hidden = false;
      this.bossPreviewEl.innerHTML = `
        <div class="sbp-medal">${getBossIconSvg(b.id)}</div>
        <div class="sbp-body">
          <div class="sbp-line"><strong>${bossTag}: ${b.name}</strong> · Hedef ${nextTarget.toLocaleString('tr-TR')}</div>
          <div class="sbp-desc">${b.description}</div>
        </div>
      `;
    } else {
      this.bossPreviewEl.hidden = true;
    }

    // 3 Horizontal Playing-Card Jokers (stays 3-column side-by-side on phones -> ZERO scroll!)
    const slotsFull = state.jokers.length >= MAX_JOKERS;
    this.offersEl.innerHTML = '';

    if (shop.offers.length === 0) {
      this.offersEl.innerHTML = `<div class="shop-empty-msg">Tüm Jokerler destende</div>`;
    } else {
      shop.offers.forEach((offer, idx) => {
        const { joker } = offer;
        const artUrl = getJokerArtDataUrl(joker.id);
        const canAfford = state.gold >= offer.price;
        const disabled = offer.sold || !canAfford || slotsFull;

        let btnText = `$${offer.price}`;
        if (offer.sold) btnText = 'ALINDI';
        else if (slotsFull) btnText = 'DOLU';

        const card = document.createElement('div');
        card.className = `shop-offer-slot${offer.sold ? ' sold' : ''}`;
        card.style.setProperty('--joker-accent', joker.accentColor);

        card.innerHTML = `
          <div class="shop-playing-card playing-card rarity-${joker.rarity}">
            <div class="spc-top">
              <span class="rarity-stamp rarity-pill-${joker.rarity}">${RARITY_LABELS[joker.rarity]}</span>
              <span class="card-corner-pip tag-${joker.tag}">${TAG_LABELS[joker.tag]}</span>
            </div>
            <div class="spc-art-frame">
              <img class="card-art-img" src="${artUrl}" alt="${joker.name}" draggable="false" />
            </div>
            <div class="spc-card-title">${joker.name}</div>
          </div>
          <p class="offer-desc">${formatRichEffectHtml(joker.shortDesc)}</p>
          <button type="button" class="offer-buy-btn" ${disabled ? 'disabled' : ''}>
            ${btnText}
          </button>
        `;

        card
          .querySelector<HTMLButtonElement>('.offer-buy-btn')
          ?.addEventListener('click', () => {
            if (!disabled) {
              this.callbacks.onBuy(idx);
            }
          });

        this.offersEl.appendChild(card);
      });
    }

    // 2 Horizontal Tactical Power Cards (2-column on mobile -> ZERO scroll!)
    const powersFull = state.powers.length >= MAX_POWER_CARDS;
    this.powersEl.innerHTML = '';
    if (shop.powers.length === 0) {
      this.powersEl.innerHTML = `<div class="shop-empty-msg">Güç kartı kalmadı</div>`;
    } else {
      shop.powers.forEach((pOffer, idx) => {
        const { power } = pOffer;
        const canAfford = state.gold >= pOffer.price;
        const disabled = pOffer.sold || !canAfford || powersFull;

        let btnLabel = `$${pOffer.price}`;
        if (pOffer.sold) btnLabel = 'OK';
        else if (powersFull) btnLabel = 'DOLU';

        const row = document.createElement('div');
        row.className = `upgrade-card power-shop-card${pOffer.sold ? ' sold' : ''}`;
        row.style.setProperty('--upg-accent', power.accentColor);
        row.innerHTML = `
          <div class="upg-icon">${getPowerIconSvg(power.id)}</div>
          <div class="upg-body">
            <div class="upg-name">${power.name}</div>
            <div class="upg-desc">${COMPACT_POWER_HINTS[power.id] ?? power.shortDesc}</div>
          </div>
          <button type="button" class="upg-buy-btn" ${disabled ? 'disabled' : ''}>
            ${btnLabel}
          </button>
        `;

        row
          .querySelector<HTMLButtonElement>('.upg-buy-btn')
          ?.addEventListener('click', () => {
            if (!disabled) {
              this.callbacks.onBuyPower(idx);
            }
          });

        this.powersEl.appendChild(row);
      });
    }

    // Compact 1-row Owned Jokers strip
    if (state.jokers.length === 0) {
      this.ownedWrapEl.hidden = true;
    } else {
      this.ownedWrapEl.hidden = false;
      this.ownedCountEl.textContent = `${state.jokers.length}/${MAX_JOKERS}`;
      this.ownedListEl.innerHTML = '';

      state.jokers.forEach((joker, idx) => {
        const sellVal = getJokerSellValue(joker, state.jokerMemory);
        const artUrl = getJokerArtDataUrl(joker.id);
        const item = document.createElement('div');
        item.className = `shop-owned-chip rarity-${joker.rarity}`;
        item.setAttribute(
          'title',
          getJokerLiveDescription(joker, state.jokerMemory)
        );
        item.innerHTML = `
          <img class="soc-thumb" src="${artUrl}" alt="${joker.name}" />
          <div class="soc-btns">
            <button type="button" class="soc-btn" data-act="left" title="Sola al" ${idx === 0 ? 'disabled' : ''}>◀</button>
            <button type="button" class="soc-btn" data-act="right" title="Sağa al" ${idx === state.jokers.length - 1 ? 'disabled' : ''}>▶</button>
            <button type="button" class="soc-btn soc-sell" data-act="sell" title="Sat">+$${sellVal}</button>
          </div>
        `;

        item
          .querySelector<HTMLButtonElement>('[data-act="left"]')
          ?.addEventListener('click', () => this.callbacks.onReorder(idx, idx - 1));
        item
          .querySelector<HTMLButtonElement>('[data-act="right"]')
          ?.addEventListener('click', () => this.callbacks.onReorder(idx, idx + 1));
        item
          .querySelector<HTMLButtonElement>('[data-act="sell"]')
          ?.addEventListener('click', () => this.callbacks.onSell(idx));

        this.ownedListEl.appendChild(item);
      });
    }

    this.rerollBtnEl.textContent = `YENİLE ($${shop.rerollCost})`;
    this.rerollBtnEl.disabled = state.gold < shop.rerollCost;

    if (shop.upcomingBoss) {
      this.nextBtnEl.classList.add('boss-next');
      this.nextBtnEl.textContent = `BOSS TURU ${nextRound} →`;
    } else {
      this.nextBtnEl.classList.remove('boss-next');
      this.nextBtnEl.textContent = `TUR ${nextRound} (${nextTarget.toLocaleString('tr-TR')}) →`;
    }
  }
}
