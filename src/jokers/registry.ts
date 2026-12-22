import { createPieceByShapeId } from '../core/pieces';
import { type JokerDefinition, type JokerMemoryMap } from './types';

function formatX(val: number): string {
  return `×${val.toFixed(2).replace(/\.?0+$/, '')}`;
}

/**
 * Data-driven Joker registry (18 distinct, build-defining Jokers).
 * Every description uses crisp "Koşul → Ödül" phrasing with consistent
 * Turkish terminology (Çip / Çarpan / Altın) for instant 1-second readability.
 */
export const JOKER_REGISTRY: readonly JokerDefinition[] = [
  // ==================== HAT & GEOMETRİ ====================
  {
    id: 'columnist',
    name: 'Sütun Ustası',
    shortDesc: 'Her dikey sütun → +4 Çarpan',
    rarity: 'common',
    cost: 4,
    icon: '▮',
    accentColor: '#0093ff',
    tag: 'mult',
    onScore: ({ outcome }) => {
      const cols = outcome.clearedCols.length;
      if (cols === 0) return null;
      const mult = cols * 4;
      return { multDelta: mult, badgeText: `+${mult} Çarpan` };
    },
  },
  {
    id: 'row_runner',
    name: 'Yatay Fırtına',
    shortDesc: 'Her yatay satır → +4 Çarpan',
    rarity: 'common',
    cost: 4,
    icon: '▬',
    accentColor: '#fe4c40',
    tag: 'mult',
    onScore: ({ outcome }) => {
      const rows = outcome.clearedRows.length;
      if (rows === 0) return null;
      const mult = rows * 4;
      return { multDelta: mult, badgeText: `+${mult} Çarpan` };
    },
  },
  {
    id: 'cross_master',
    name: 'Kesişim Ustası',
    shortDesc: 'Satır + Sütun birlikte → +120 Çip, +8 Çarpan',
    rarity: 'uncommon',
    cost: 6,
    icon: '✚',
    accentColor: '#19bdd6',
    tag: 'mult',
    onScore: ({ outcome }) => {
      if (outcome.clearedRows.length === 0 || outcome.clearedCols.length === 0) {
        return null;
      }
      return {
        chipsDelta: 120,
        multDelta: 8,
        badgeText: '+120Ç +8Çrp',
      };
    },
  },
  {
    id: 'twin_spark',
    name: 'Çifte Kıvılcım',
    shortDesc: 'Tek hamlede 2+ hat → ×2 Çarpan',
    rarity: 'rare',
    cost: 7,
    icon: '⚡',
    accentColor: '#f5a623',
    tag: 'xmult',
    onScore: ({ outcome }) => {
      if (outcome.totalLinesCleared < 2) return null;
      return { multMultiplier: 2, badgeText: '×2 Çarpan' };
    },
  },

  // ==================== TAHTA ALANI & ŞEKİL ====================
  {
    id: 'open_sky',
    name: 'Geniş Ufuk',
    shortDesc: 'Tahta %50+ boşsa → +55 Çip',
    rarity: 'common',
    cost: 5,
    icon: '✦',
    accentColor: '#5cc2ff',
    tag: 'chips',
    onScore: ({ outcome }) => {
      if (outcome.emptyCellCountAfter <= 32) return null;
      return { chipsDelta: 55, badgeText: '+55 Çip' };
    },
  },
  {
    id: 'daredevil',
    name: 'Risk Avcısı',
    shortDesc: 'Tahta %50+ doluysa → ×1.8 Çarpan',
    rarity: 'uncommon',
    cost: 6,
    icon: '☠',
    accentColor: '#fe4c40',
    tag: 'xmult',
    onScore: ({ outcome }) => {
      if (outcome.emptyCellCountAfter > 32) return null;
      return { multMultiplier: 1.8, badgeText: '×1.8 Çarpan' };
    },
  },
  {
    id: 'heavyweight',
    name: 'Ağır Siklet',
    shortDesc: '5+ kareli büyük blok → +65 Çip, +3 Çarpan',
    rarity: 'common',
    cost: 4,
    icon: '⬟',
    accentColor: '#9b5cff',
    tag: 'chips',
    onScore: ({ outcome }) => {
      if (outcome.piece.cellCount < 5) return null;
      return {
        chipsDelta: 65,
        multDelta: 3,
        badgeText: '+65Ç +3Çrp',
      };
    },
  },
  {
    id: 'pocket_cube',
    name: 'Mikro Kurtarıcı',
    shortDesc: 'El başında %60 şansla 1×1 küp • 1×1 → +35 Çip',
    rarity: 'uncommon',
    cost: 6,
    icon: '▪',
    accentColor: '#28c274',
    tag: 'utility',
    onHandStart: ({ hand, rng }) => {
      if (rng() >= 0.6) return null;
      if (hand.some((p) => p.shapeId === 'dot_1')) return null;
      const rescueCube = createPieceByShapeId('dot_1', 'amber');
      return {
        hand: [hand[0], hand[1], rescueCube],
        badgeText: '1×1 Küp!',
      };
    },
    onScore: ({ outcome }) => {
      if (outcome.piece.cellCount !== 1) return null;
      return { chipsDelta: 35, badgeText: '+35 Çip' };
    },
  },

  // ==================== KALICI BÜYÜYEN KARTLAR ====================
  {
    id: 'growth_ember',
    name: 'Büyüyen Kor',
    shortDesc: 'Temizlenen her hat kalıcı +1 Çarpan ekler',
    rarity: 'uncommon',
    cost: 6,
    icon: '🔥',
    accentColor: '#ff7b29',
    tag: 'mult',
    getLivePip: (mem) => `+${mem}`,
    getLiveDesc: (mem) =>
      `Her temizlenen hat kalıcı +1 Çarpan ekler • Şu an: +${mem} Çarpan`,
    onMoveGrow: (outcome, currentMemory) => {
      if (outcome.totalLinesCleared <= 0) return null;
      const gain = outcome.totalLinesCleared;
      return {
        nextMemory: currentMemory + gain,
        growText: `+${gain} Kalıcı!`,
      };
    },
    onScore: ({ memoryValue }) => {
      if (memoryValue <= 0) return null;
      return {
        multDelta: memoryValue,
        badgeText: `+${memoryValue} Çarpan`,
      };
    },
  },
  {
    id: 'collector_x',
    name: 'Koleksiyoncu',
    shortDesc: 'Mağazada her işlem → kalıcı +×0.25 Çarpan',
    rarity: 'rare',
    cost: 8,
    icon: '💎',
    accentColor: '#9b5cff',
    tag: 'xmult',
    getLivePip: (mem) => formatX(1 + mem * 0.25),
    getLiveDesc: (mem) =>
      `Mağazada her alım/yenileme kalıcı +×0.25 Çarpan ekler • Şu an: ${formatX(1 + mem * 0.25)}`,
    onShopActionGrow: (currentMemory) => ({
      nextMemory: currentMemory + 1,
      growText: `${formatX(1 + (currentMemory + 1) * 0.25)}!`,
    }),
    onScore: ({ memoryValue }) => {
      const mult = Math.round((1 + memoryValue * 0.25) * 100) / 100;
      if (mult <= 1) return null;
      return {
        multMultiplier: mult,
        badgeText: `${formatX(mult)} Çarpan`,
      };
    },
  },
  {
    id: 'hot_streak',
    name: 'Alev Zinciri',
    shortDesc: 'Üst üste her seri → +3 Çarpan',
    rarity: 'uncommon',
    cost: 6,
    icon: '▲',
    accentColor: '#ff7b29',
    tag: 'mult',
    onScore: ({ streak }) => {
      if (streak <= 0) return null;
      const mult = streak * 3;
      return { multDelta: mult, badgeText: `+${mult} Çarpan` };
    },
  },

  // ==================== EKONOMİ & ALTIN ====================
  {
    id: 'corner_broker',
    name: 'Köşe Tüccarı',
    shortDesc: '4 köşeye blok koy → +$2 Altın',
    rarity: 'common',
    cost: 5,
    icon: '◈',
    accentColor: '#f5a623',
    tag: 'gold',
    onScore: ({ outcome }) => {
      if (outcome.cornersPlaced <= 0) return null;
      const gold = outcome.cornersPlaced * 2;
      return { goldDelta: gold, badgeText: `+$${gold}` };
    },
  },
  {
    id: 'bullion_mult',
    name: 'Altın Çarpan',
    shortDesc: 'Elindeki her $5 → +2 Çarpan',
    rarity: 'uncommon',
    cost: 6,
    icon: '★',
    accentColor: '#f5a623',
    tag: 'mult',
    onScore: ({ gold }) => {
      const tiers = Math.floor(gold / 5);
      if (tiers <= 0) return null;
      const mult = tiers * 2;
      return { multDelta: mult, badgeText: `+${mult} Çarpan` };
    },
  },
  {
    id: 'golden_egg',
    name: 'Altın Yumurta',
    shortDesc: 'Her tur sonu satış değeri +$3 artar',
    rarity: 'common',
    cost: 4,
    icon: '🥚',
    accentColor: '#ffd55a',
    tag: 'gold',
    sellGrowthPerRound: 3,
    getLivePip: (mem) => `$${2 + mem}`,
    getLiveDesc: (mem) =>
      `Her tur sonu satış değeri +$3 artar • Şimdi satarsan: +$${2 + mem}`,
  },

  // ==================== RİSK & FİNAL ====================
  {
    id: 'last_stand',
    name: 'Son Nefes',
    shortDesc: 'Son 2 elde (El ≤ 2) → ×1.75 Çarpan',
    rarity: 'rare',
    cost: 8,
    icon: '⏳',
    accentColor: '#fe4c40',
    tag: 'xmult',
    onScore: ({ handsRemaining }) => {
      if (handsRemaining > 2) return null;
      return { multMultiplier: 1.75, badgeText: '×1.75 Çarpan' };
    },
  },
  {
    id: 'glass_cannon',
    name: 'Cam Top',
    shortDesc: 'Her hamlede ×2.2 Çarpan • Tur sonu 1/5 kırılır',
    rarity: 'common',
    cost: 5,
    icon: '🔮',
    accentColor: '#64e5f7',
    tag: 'xmult',
    shatterChanceOnRoundEnd: 0.2,
    onScore: () => ({
      multMultiplier: 2.2,
      badgeText: '×2.2 Çarpan',
    }),
  },

  // ==================== KOPYA & YANKI ====================
  {
    id: 'blueprint',
    name: 'Mavi Kopya',
    shortDesc: 'Hemen SAĞINDAKİ Joker\'i kopyalar',
    rarity: 'rare',
    cost: 8,
    icon: '📋',
    accentColor: '#0093ff',
    tag: 'utility',
    metaRole: 'copy_right',
  },
  {
    id: 'echo_chamber',
    name: 'Yankı Odası',
    shortDesc: 'En SOLDAKİ (1.) Joker\'i tekrar tetikler',
    rarity: 'rare',
    cost: 8,
    icon: '🔊',
    accentColor: '#28c274',
    tag: 'utility',
    metaRole: 'retrigger_first',
  },
];

const JOKER_BY_ID = new Map<string, JokerDefinition>(
  JOKER_REGISTRY.map((j) => [j.id, j])
);

export function getJokerById(id: string): JokerDefinition {
  const found = JOKER_BY_ID.get(id);
  if (!found) {
    throw new Error(`Unknown Joker id: ${id}`);
  }
  return found;
}

export function getJokerSellValue(
  joker: JokerDefinition,
  memory: JokerMemoryMap = {}
): number {
  const base = Math.max(1, Math.floor(joker.cost / 2));
  const bonus = joker.sellGrowthPerRound ? (memory[joker.id] ?? 0) : 0;
  return base + bonus;
}

export function getJokerLiveDescription(
  joker: JokerDefinition,
  memory: JokerMemoryMap = {}
): string {
  const val = memory[joker.id] ?? 0;
  return joker.getLiveDesc ? joker.getLiveDesc(val) : joker.shortDesc;
}
