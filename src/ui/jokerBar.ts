import { MAX_JOKERS } from '../core/run';
import { getJokerArtDataUrl } from '../jokers/art';
import {
  getJokerLiveDescription,
  getJokerSellValue,
} from '../jokers/registry';
import {
  type JokerDefinition,
  type JokerEffectTag,
  type JokerMemoryMap,
  type JokerRarity,
} from '../jokers/types';
import { formatRichEffectHtml } from './textFormat';

function req<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing JokerBar element #${id}`);
  return el as T;
}

export interface JokerBarCallbacks {
  readonly onReorder: (fromIndex: number, toIndex: number) => void;
  readonly onSell: (slotIndex: number) => void;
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

export class JokerBarController {
  private readonly slotsEl: HTMLElement;
  private readonly popoverEl: HTMLElement;
  private readonly callbacks: JokerBarCallbacks;

  private currentJokers: readonly JokerDefinition[] = [];
  private currentMemory: JokerMemoryMap = {};
  private selectedIndex: number | null = null;
  private interactive = true;
  private suppressNextClick = false;

  constructor(callbacks: JokerBarCallbacks) {
    this.slotsEl = req('joker-slots');
    this.popoverEl = req('joker-popover');
    this.callbacks = callbacks;

    document.addEventListener('pointerdown', (e) => {
      if (this.selectedIndex === null) return;
      const target = e.target as Node | null;
      if (
        target &&
        !this.slotsEl.contains(target) &&
        !this.popoverEl.contains(target)
      ) {
        this.closePopover();
      }
    });
  }

  public setInteractive(enabled: boolean): void {
    this.interactive = enabled;
    if (!enabled) {
      this.closePopover();
    }
  }

  public closePopover(): void {
    this.selectedIndex = null;
    this.popoverEl.hidden = true;
    const cards = this.slotsEl.querySelectorAll('.joker-slot.selected');
    cards.forEach((c) => c.classList.remove('selected'));
  }

  /**
   * Live pre-drop glow: highlights every Joker card that WILL activate
   * if the currently hovered/dragged piece is placed!
   */
  public setPreviewHighlightSlots(activeSlotIndices: readonly number[]): void {
    const activeSet = new Set(activeSlotIndices);
    const cards = this.slotsEl.querySelectorAll<HTMLElement>('.joker-slot.filled');
    cards.forEach((card) => {
      const idx = Number(card.dataset.slotIndex);
      card.classList.toggle('will-trigger', activeSet.has(idx));
    });
  }

  public render(
    jokers: readonly JokerDefinition[],
    memory: JokerMemoryMap = {}
  ): void {
    this.currentJokers = jokers;
    this.currentMemory = memory;
    if (this.selectedIndex !== null && this.selectedIndex >= jokers.length) {
      this.selectedIndex = null;
    }

    this.slotsEl.innerHTML = '';

    for (let i = 0; i < MAX_JOKERS; i++) {
      const joker = jokers[i];
      const slotEl = document.createElement('div');
      slotEl.dataset.slotIndex = String(i);

      if (!joker) {
        slotEl.className = 'joker-slot empty';
        slotEl.innerHTML = `<span class="joker-empty-label">JOKER ${i + 1}</span>`;
      } else {
        const artUrl = getJokerArtDataUrl(joker.id);
        const memVal = memory[joker.id] ?? 0;
        const pipLabel = joker.getLivePip
          ? joker.getLivePip(memVal)
          : TAG_LABELS[joker.tag];
        const liveDesc = getJokerLiveDescription(joker, memory);

        slotEl.className = `joker-slot filled playing-card rarity-${joker.rarity}${
          this.selectedIndex === i ? ' selected' : ''
        }`;
        slotEl.style.setProperty('--joker-accent', joker.accentColor);
        slotEl.style.setProperty('--sway-delay', `${(-i * 0.72).toFixed(2)}s`);
        slotEl.setAttribute('role', 'button');
        slotEl.setAttribute('tabindex', '0');
        slotEl.setAttribute('title', `${joker.name}: ${liveDesc}`);

        slotEl.innerHTML = `
          <div class="card-inner">
            <div class="card-art-frame">
              <img class="card-art-img" src="${artUrl}" alt="${joker.name}" draggable="false" />
              <span class="card-corner-pip tag-${joker.tag}">${pipLabel}</span>
            </div>
            <div class="card-footer-name">${joker.name}</div>
          </div>
          <span class="will-trigger-pill">AKTİF!</span>
        `;

        slotEl.addEventListener('pointerdown', (e) => {
          if (!this.interactive || this.currentJokers.length <= 1) return;
          if (e.pointerType === 'mouse' && e.button !== 0) return;

          const startX = e.clientX;
          const startY = e.clientY;
          const pointerId = e.pointerId;
          let isDragging = false;
          let targetIndex = i;

          const onMove = (ev: PointerEvent): void => {
            if (ev.pointerId !== pointerId) return;
            const dx = ev.clientX - startX;
            const dy = ev.clientY - startY;

            if (!isDragging && Math.hypot(dx, dy) > 12) {
              isDragging = true;
              this.closePopover();
              slotEl.classList.add('dragging-card');
              try {
                slotEl.setPointerCapture(pointerId);
              } catch {
                // Ignore synthetic events
              }
            }

            if (isDragging) {
              ev.preventDefault();
              slotEl.style.transform = `translate(${dx}px, ${dy * 0.25 - 8}px) scale(1.07)`;

              // Find which filled Joker slot index the pointer is hovering over
              const filledSlots =
                this.slotsEl.querySelectorAll<HTMLElement>('.joker-slot.filled');
              let nextTarget = i;
              filledSlots.forEach((other) => {
                other.classList.remove('drop-target');
                const idx = Number(other.dataset.slotIndex);
                const r = other.getBoundingClientRect();
                if (ev.clientX >= r.left - 6 && ev.clientX <= r.right + 6) {
                  nextTarget = idx;
                }
              });
              targetIndex = nextTarget;
              if (targetIndex !== i) {
                this.getSlotElement(targetIndex)?.classList.add('drop-target');
              }
            }
          };

          const cleanup = (): void => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onCancel);
            slotEl.classList.remove('dragging-card');
            slotEl.style.transform = '';
            this.slotsEl
              .querySelectorAll('.drop-target')
              .forEach((el) => el.classList.remove('drop-target'));
          };

          const onUp = (ev: PointerEvent): void => {
            if (ev.pointerId !== pointerId) return;
            cleanup();
            if (isDragging) {
              this.suppressNextClick = true;
              window.setTimeout(() => {
                this.suppressNextClick = false;
              }, 80);
              if (targetIndex !== i) {
                this.callbacks.onReorder(i, targetIndex);
              }
            }
          };

          const onCancel = (ev: PointerEvent): void => {
            if (ev.pointerId !== pointerId) return;
            cleanup();
          };

          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
          window.addEventListener('pointercancel', onCancel);
        });

        slotEl.addEventListener('click', (e) => {
          e.stopPropagation();
          if (this.suppressNextClick) {
            this.suppressNextClick = false;
            return;
          }
          if (!this.interactive) return;
          if (this.selectedIndex === i) {
            this.closePopover();
          } else {
            this.selectedIndex = i;
            this.render(this.currentJokers, this.currentMemory);
            this.showPopover(i);
          }
        });
      }

      this.slotsEl.appendChild(slotEl);
    }

    if (this.selectedIndex !== null) {
      this.showPopover(this.selectedIndex);
    } else {
      this.popoverEl.hidden = true;
    }
  }

  public getSlotElement(slotIndex: number): HTMLElement | null {
    return this.slotsEl.querySelector<HTMLElement>(
      `.joker-slot[data-slot-index="${slotIndex}"]`
    );
  }

  public pulseJoker(
    slotIndex: number,
    badgeText: string,
    tag: JokerEffectTag = 'mult'
  ): void {
    const slotEl = this.getSlotElement(slotIndex);
    if (!slotEl) return;

    slotEl.classList.remove('trigger-pop');
    void slotEl.offsetWidth;
    slotEl.classList.add('trigger-pop');
    window.setTimeout(() => slotEl.classList.remove('trigger-pop'), 440);

    const badge = document.createElement('div');
    badge.className = `joker-float-badge tag-${tag}`;
    badge.textContent = badgeText;
    slotEl.appendChild(badge);
    window.setTimeout(() => badge.remove(), 840);
  }

  private showPopover(slotIndex: number): void {
    const joker = this.currentJokers[slotIndex];
    if (!joker) {
      this.popoverEl.hidden = true;
      return;
    }

    const sellValue = getJokerSellValue(joker, this.currentMemory);
    const liveDescHtml = formatRichEffectHtml(
      getJokerLiveDescription(joker, this.currentMemory)
    );
    const canMoveLeft = slotIndex > 0;
    const canMoveRight = slotIndex < this.currentJokers.length - 1;
    const artUrl = getJokerArtDataUrl(joker.id);

    this.popoverEl.hidden = false;
    this.popoverEl.style.setProperty('--joker-accent', joker.accentColor);
    this.popoverEl.innerHTML = `
      <div class="jp-top-row">
        <div class="jp-thumb-card rarity-${joker.rarity}">
          <img class="card-art-img" src="${artUrl}" alt="${joker.name}" />
        </div>
        <div class="jp-meta">
          <div class="jp-header">
            <span class="jp-title">${joker.name}</span>
            <span class="rarity-stamp rarity-pill-${joker.rarity}">${RARITY_LABELS[joker.rarity]}</span>
          </div>
          <p class="jp-desc">${liveDescHtml}</p>
        </div>
      </div>
      <div class="jp-actions">
        <div class="jp-move-group">
          <button type="button" class="jp-btn" data-action="left" ${canMoveLeft ? '' : 'disabled'}>◀ SOLA</button>
          <button type="button" class="jp-btn" data-action="right" ${canMoveRight ? '' : 'disabled'}>SAĞA ▶</button>
        </div>
        <button type="button" class="jp-btn jp-sell" data-action="sell">SAT (+$${sellValue})</button>
      </div>
    `;

    this.popoverEl
      .querySelector<HTMLButtonElement>('[data-action="left"]')
      ?.addEventListener('click', () => {
        if (slotIndex > 0) {
          this.selectedIndex = slotIndex - 1;
          this.callbacks.onReorder(slotIndex, slotIndex - 1);
        }
      });

    this.popoverEl
      .querySelector<HTMLButtonElement>('[data-action="right"]')
      ?.addEventListener('click', () => {
        if (slotIndex < this.currentJokers.length - 1) {
          this.selectedIndex = slotIndex + 1;
          this.callbacks.onReorder(slotIndex, slotIndex + 1);
        }
      });

    this.popoverEl
      .querySelector<HTMLButtonElement>('[data-action="sell"]')
      ?.addEventListener('click', () => {
        this.closePopover();
        this.callbacks.onSell(slotIndex);
      });
  }
}
