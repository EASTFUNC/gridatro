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
  gold: '+ALTIN',
  utility: 'ÖZEL',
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
      ? `BOSS TURU ${state.round} YENİLDİ!`
      : `TUR ${state.round} GEÇİLDİ!`;
    this.goldValEl.textContent = `$${state.gold}`;
    this.nextInterestEl.textContent = String(computeInterestGold(state.gold));

    // Clean, scannable single-line reward strip
    const { lastReward } = shop;
    const chunks: string[] = [
      `<span>Tur <b>+$${lastReward.baseGold}</b></span>`,
    ];
    if (lastReward.handsBonusGold > 0) {
      chunks.push(
        `<span>Kalan El (${lastReward.unusedHands}) <b>+$${lastReward.handsBonusGold}</b></span>`
      );
    }
    if (lastReward.interestGold > 0) {
      chunks.push(`<span>Faiz <b>+$${lastReward.interestGold}</b></span>`);
    }
    if (lastReward.bossBonusGold > 0) {
      chunks.push(
        `<span>Boss Ödülü <b>+$${lastReward.bossBonusGold}</b></span>`
      );
    }
    chunks.push(
      `<span class="ris-total">Toplam <b>+$${lastReward.totalGold}</b></span>`
    );
    this.rewardStripEl.innerHTML = chunks.join('<span class="ris-dot">•</span>');

    // Round-end Joker notices
    if (shop.roundEvents.length > 0) {
      this.eventsBarEl.hidden = false;
      this.eventsBarEl.innerHTML = shop.roundEvents
        .map((msg) => `<div class="shop-event-pill">${msg}</div>`)
        .join('');
    } else {
      this.eventsBarEl.hidden = true;
    }

    // Compact Upcoming Boss Scouting Banner
    const nextRound = state.round + 1;
    const nextTarget = getTargetScoreForRound(nextRound, state.stake);
    if (shop.upcomingBoss) {
      const b = shop.upcomingBoss;
      const bossTag =
        nextRound === VICTORY_ROUND
          ? `FİNAL BOSS • TUR ${nextRound}`
          : `SONRAKİ TUR BOSS • TUR ${nextRound}`;
      this.bossPreviewEl.hidden = false;
      this.bossPreviewEl.innerHTML = `
        <div class="sbp-medal">${b.icon}</div>
        <div class="sbp-body">
          <div class="sbp-eyebrow">${bossTag} • HEDEF ${nextTarget.toLocaleString('tr-TR')}</div>
          <div class="sbp-line"><strong>${b.name}:</strong> ${b.description}</div>
        </div>
      `;
    } else {
      this.bossPreviewEl.hidden = true;
    }

    // 3 Vintage Playing-Card Jokers (clean, scannable, color-coded)
    const slotsFull = state.jokers.length >= MAX_JOKERS;
    this.offersEl.innerHTML = '';

    if (shop.offers.length === 0) {
      this.offersEl.innerHTML = `<div class="shop-empty-msg">Tüm Jokerler destende!</div>`;
    } else {
      shop.offers.forEach((offer, idx) => {
        const { joker } = offer;
        const artUrl = getJokerArtDataUrl(joker.id);
        const canAfford = state.gold >= offer.price;
        const disabled = offer.sold || !canAfford || slotsFull;

        let btnText = `AL ($${offer.price})`;
        if (offer.sold) btnText = 'ALINDI';
        else if (slotsFull) btnText = 'SLOT DOLU';
        else if (!canAfford) btnText = `$${offer.price} GEREKLİ`;

        const card = document.createElement('div');
        card.className = `shop-offer-slot${offer.sold ? ' sold' : ''}`;
        card.style.setProperty('--joker-accent', joker.accentColor);
        card.style.setProperty('--sway-delay', `${(-idx * 0.85).toFixed(2)}s`);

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
          <div class="shop-offer-info">
            <p class="offer-desc">${formatRichEffectHtml(joker.shortDesc)}</p>
            <button type="button" class="offer-buy-btn" ${disabled ? 'disabled' : ''}>
              ${btnText}
            </button>
          </div>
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

    // 2 Balatro Tarot-style Tactical Power Cards (max 2 carried slots)
    const powersFull = state.powers.length >= MAX_POWER_CARDS;
    this.powersEl.innerHTML = '';
    if (shop.powers.length === 0) {
      this.powersEl.innerHTML = `<div class="shop-empty-msg">Güç kartı kalmadı!</div>`;
    } else {
      shop.powers.forEach((pOffer, idx) => {
        const { power } = pOffer;
        const canAfford = state.gold >= pOffer.price;
        const disabled = pOffer.sold || !canAfford || powersFull;

        let btnLabel = `$${pOffer.price}`;
        if (pOffer.sold) btnLabel = '✓';
        else if (powersFull) btnLabel = 'DOLU';

        const row = document.createElement('div');
        row.className = `upgrade-card power-shop-card${pOffer.sold ? ' sold' : ''}`;
        row.style.setProperty('--upg-accent', power.accentColor);
        row.innerHTML = `
          <div class="upg-icon">${power.icon}</div>
          <div class="upg-body">
            <div class="upg-head">
              <span class="upg-name">${power.name}</span>
              <span class="upg-lvl">TEK KULLANIM</span>
            </div>
            <div class="upg-desc">${formatRichEffectHtml(power.shortDesc)}</div>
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

    // Owned Jokers strip — hidden until you own >= 1 Joker to keep Shop 1 ultra-clean!
    if (state.jokers.length === 0) {
      this.ownedWrapEl.hidden = true;
    } else {
      this.ownedWrapEl.hidden = false;
      this.ownedCountEl.textContent = `${state.jokers.length}/${MAX_JOKERS}`;
      this.ownedListEl.innerHTML = '';

      state.jokers.forEach((joker, idx) => {
        const sellVal = getJokerSellValue(joker, state.jokerMemory);
        const livePip = joker.getLivePip
          ? ` (${joker.getLivePip(state.jokerMemory[joker.id] ?? 0)})`
          : '';
        const artUrl = getJokerArtDataUrl(joker.id);
        const item = document.createElement('div');
        item.className = `shop-owned-chip rarity-${joker.rarity}`;
        item.setAttribute(
          'title',
          getJokerLiveDescription(joker, state.jokerMemory)
        );
        item.innerHTML = `
          <div class="soc-info">
            <img class="soc-thumb" src="${artUrl}" alt="${joker.name}" />
            <span class="soc-name">${joker.name}${livePip}</span>
          </div>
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

    this.rerollBtnEl.textContent = `↻ YENİLE ($${shop.rerollCost})`;
    this.rerollBtnEl.disabled = state.gold < shop.rerollCost;

    if (shop.upcomingBoss) {
      this.nextBtnEl.classList.add('boss-next');
      this.nextBtnEl.textContent = `BOSS TURU ${nextRound} BAŞLA ⚔`;
    } else {
      this.nextBtnEl.classList.remove('boss-next');
      this.nextBtnEl.textContent = `TUR ${nextRound} BAŞLA (${nextTarget.toLocaleString('tr-TR')}) →`;
    }
  }
}
