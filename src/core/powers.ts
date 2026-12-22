/**
 * Balatro Tarot-inspired single-use Tactical Power Cards (max 2 carried slots).
 * Instant 1-second clarity, huge clutch satisfaction against tight boards & Bosses!
 */

export type PowerCardId = 'bomb_3x3' | 'row_laser' | 'golden_dot' | 'double_mult';

export type PowerTargetMode = 'instant' | 'board_cell' | 'board_row';

export interface PowerCardDef {
  readonly id: PowerCardId;
  readonly name: string;
  readonly shortDesc: string;
  readonly icon: string;
  readonly cost: number;
  readonly accentColor: string;
  readonly targetMode: PowerTargetMode;
}

export const MAX_POWER_CARDS = 2;

export const POWER_CARD_REGISTRY: readonly PowerCardDef[] = [
  {
    id: 'bomb_3x3',
    name: '3×3 Bomba',
    shortDesc: 'Tahtada seçtiğin 3×3 alanı (taşlar dahil) patlatır!',
    icon: '💣',
    cost: 3,
    accentColor: '#fe4c40',
    targetMode: 'board_cell',
  },
  {
    id: 'row_laser',
    name: 'Satır Lazeri',
    shortDesc: 'Seçtiğin tüm satırı buharlaştırır ve hat puanı kazandırır!',
    icon: '⚡',
    cost: 3,
    accentColor: '#0093ff',
    targetMode: 'board_row',
  },
  {
    id: 'golden_dot',
    name: 'Altın 1×1',
    shortDesc: 'Eline anında kurtarıcı bir 1×1 altın blok ekler!',
    icon: '✨',
    cost: 2,
    accentColor: '#f5a623',
    targetMode: 'instant',
  },
  {
    id: 'double_mult',
    name: 'Çifte Hamle',
    shortDesc: 'Bir sonraki hamlenin toplam Çarpanını ×2 yapar!',
    icon: '🔥',
    cost: 4,
    accentColor: '#ff7b29',
    targetMode: 'instant',
  },
];

const POWER_BY_ID = new Map<PowerCardId, PowerCardDef>(
  POWER_CARD_REGISTRY.map((p) => [p.id, p])
);

export function getPowerCardById(id: PowerCardId): PowerCardDef {
  const found = POWER_BY_ID.get(id);
  if (!found) {
    throw new Error(`Unknown Power Card id: ${id}`);
  }
  return found;
}

export function pickShopPowerCards(
  count: number,
  rng: () => number = Math.random
): PowerCardDef[] {
  const pool = [...POWER_CARD_REGISTRY];
  const picked: PowerCardDef[] = [];
  const limit = Math.min(count, pool.length);
  for (let i = 0; i < limit; i++) {
    const idx = Math.floor(rng() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}
