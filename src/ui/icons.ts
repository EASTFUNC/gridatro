import { type BossId } from '../core/bosses';
import { type PowerCardId } from '../core/powers';

/**
 * Handcrafted geometric SVG emblems replacing raw OS emojis across all chrome,
 * buttons, Power Cards, Boss seals, and guides for a cohesive indie aesthetic.
 */

export const UI_ICONS = {
  soundOn: `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 7.5h3.5L11 4v12l-4.5-3.5H3v-5Z" fill="currentColor"/><path d="M14 7a4.2 4.2 0 0 1 0 6M16.2 4.8a7.2 7.2 0 0 1 0 10.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  soundOff: `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 7.5h3.5L11 4v12l-4.5-3.5H3v-5Z" fill="currentColor" opacity=".6"/><path d="m14 7.5 4.5 5m0-5-4.5 5" stroke="#e8483c" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  restart: `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M16 10a6 6 0 1 1-1.7-4.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M15.8 3.2v3.6h-3.6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  shuffle: `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 6h3.2l6.6 8H17M3 14h3.2l1.8-2.2M12.8 6H17" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="m14.8 4 2.2 2-2.2 2m0 4 2.2 2-2.2 2" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  warn: `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 3 18 16.5H2L10 3Z" fill="currentColor" opacity=".2" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 8v4m0 2.5v.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  grid: `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="2.5" y="2.5" width="6" height="6" rx="1.5" fill="#1782e6"/><rect x="11.5" y="2.5" width="6" height="6" rx="1.5" fill="#e8483c"/><rect x="2.5" y="11.5" width="6" height="6" rx="1.5" fill="#eba021"/><rect x="11.5" y="11.5" width="6" height="6" rx="1.5" fill="#2ab36b"/></svg>`,
  formula: `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="1.5" y="5" width="6.5" height="10" rx="2" fill="#1782e6"/><rect x="12" y="5" width="6.5" height="10" rx="2" fill="#e8483c"/><path d="m8.8 8.8 2.4 2.4m0-2.4-2.4 2.4" stroke="#ffd46e" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  cards: `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="3" y="4" width="9" height="12" rx="2" fill="#f2ead8" stroke="#110e0c" stroke-width="1.6"/><rect x="8" y="3" width="9" height="12" rx="2" fill="#ffd46e" stroke="#110e0c" stroke-width="1.6"/><path d="M12.5 6.8 14 9l-1.5 2.2L11 9l1.5-2.2Z" fill="#e8483c"/></svg>`,
} as const;

export function getPowerIconSvg(id: PowerCardId): string {
  switch (id) {
    case 'bomb_3x3':
      return `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="9" cy="11.5" r="5.5" fill="#1c1917" stroke="#e8483c" stroke-width="2"/><path d="M12.5 7 15 4.5" stroke="#d6c198" stroke-width="2" stroke-linecap="round"/><path d="M15.5 2v2m2.5 1-1.8.8M16.5 7.5 15.2 6" stroke="#ffd46e" stroke-width="1.7" stroke-linecap="round"/></svg>`;
    case 'row_laser':
      return `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="2" y="8" width="16" height="4" rx="2" fill="#1782e6"/><rect x="2" y="9.2" width="16" height="1.6" rx=".8" fill="#ffffff"/><path d="M5 4.5 7 7m8-2.5L13 7M5 15.5 7 13m8 2.5L13 13" stroke="#68d9e8" stroke-width="1.6" stroke-linecap="round"/></svg>`;
    case 'golden_dot':
      return `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="4.5" y="4.5" width="11" height="11" rx="2.5" fill="#eba021" stroke="#120f0d" stroke-width="1.8"/><rect x="6.5" y="6.5" width="7" height="2.4" rx="1" fill="#fff1bd"/></svg>`;
    case 'double_mult':
      return `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="2" y="3.5" width="16" height="13" rx="3" fill="#e8483c" stroke="#120f0d" stroke-width="1.6"/><text x="10" y="13.5" text-anchor="middle" fill="#ffd46e" font-size="9.5" font-weight="900" font-family="Consolas,monospace">×2</text></svg>`;
  }
}

export function getBossIconSvg(id: BossId): string {
  switch (id) {
    case 'stone_grid':
      return `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="3" y="3" width="14" height="14" rx="3" fill="#5d626b" stroke="#120f0d" stroke-width="2"/><path d="M5.5 7 9.5 10.5 14.5 8.5M9.5 10.5 11.5 15" stroke="#120f0d" stroke-width="1.8" stroke-linecap="round"/></svg>`;
    case 'heavy_hand':
      return `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 6h14v3.5l-3 2V15h2v2H4v-2h2v-3.5l-3-2V6Z" fill="#d6c198" stroke="#120f0d" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
    case 'cold_open':
      return `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 2.5v15M3.5 6.2l13 7.6M16.5 6.2l-13 7.6" stroke="#68d9e8" stroke-width="2" stroke-linecap="round"/><circle cx="10" cy="10" r="2.2" fill="#ffffff"/></svg>`;
    case 'short_fuse':
      return `<svg class="ui-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M5 3h10v2.5L11.5 10 15 14.5V17H5v-2.5L8.5 10 5 5.5V3Z" fill="#eba021" stroke="#120f0d" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
  }
}
