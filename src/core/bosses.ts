import { cloneGrid } from './grid';
import { type Grid, GRID_SIZE } from './types';

export type BossId = 'stone_grid' | 'heavy_hand' | 'cold_open' | 'short_fuse';

export interface BossModifier {
  readonly id: BossId;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly icon: string;
  readonly accentColor: string;
  readonly initialStones?: number;
  readonly minPieceCells?: number;
  readonly coldClearCount?: number;
  readonly handsOverride?: number;
}

export const BOSS_MODIFIERS: readonly BossModifier[] = [
  {
    id: 'stone_grid',
    name: 'Taş Duvar',
    title: 'TAŞ DUVAR',
    description:
      'Tahtada 4 kilitli taş blokla başlar. Taşların bulunduğu satır veya sütun tamamlanınca kırılır.',
    icon: '🪨',
    accentColor: '#94a3b8',
    initialStones: 4,
  },
  {
    id: 'heavy_hand',
    name: 'Devler Ligi',
    title: 'DEVLER LİGİ',
    description:
      'Bu turda yalnızca 4+ hücreli büyük parçalar gelir (Mikro Kurtarıcı hariç).',
    icon: '🧱',
    accentColor: '#f97316',
    minPieceCells: 4,
  },
  {
    id: 'cold_open',
    name: 'Soğuk Başlangıç',
    title: 'SOĞUK BAŞLANGIÇ',
    description:
      'İlk 2 hat temizliği taban Çarpan (+Mult) vermez; yalnızca Çip ve Joker bonusları işler.',
    icon: '❄️',
    accentColor: '#38bdf8',
    coldClearCount: 2,
  },
  {
    id: 'short_fuse',
    name: 'Daralan Zaman',
    title: 'DARALAN ZAMAN',
    description:
      'Bu turda 5 yerine yalnızca 4 El Hakkı verilir — her hamle kritik!',
    icon: '⏱️',
    accentColor: '#f43f5e',
    handsOverride: 4,
  },
];

const BOSS_BY_ID = new Map<BossId, BossModifier>(
  BOSS_MODIFIERS.map((b) => [b.id, b])
);

export function isBossRound(round: number): boolean {
  return round > 0 && round % 3 === 0;
}

export function getBossById(id: BossId): BossModifier {
  const found = BOSS_BY_ID.get(id);
  if (!found) {
    throw new Error(`Unknown Boss id: ${id}`);
  }
  return found;
}

/**
 * Generates a shuffled Boss sequence for a Run so the first 3 Bosses
 * (Rounds 3, 6, 9) are always distinct, starting from the core 3 signature bosses.
 */
export function buildBossOrder(rng: () => number = Math.random): BossId[] {
  const coreThree: BossId[] = ['stone_grid', 'heavy_hand', 'cold_open'];
  for (let i = coreThree.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [coreThree[i], coreThree[j]] = [coreThree[j], coreThree[i]];
  }
  return [...coreThree, 'short_fuse'];
}

export function getBossForRound(
  round: number,
  bossOrder: readonly BossId[]
): BossModifier | null {
  if (!isBossRound(round)) return null;
  const bossIndex = Math.floor(round / 3) - 1;
  const id = bossOrder[bossIndex % bossOrder.length];
  return getBossById(id);
}

/**
 * Places N stone blocks spread across distinct rows and columns
 * (inner-biased or spread evenly so they never unfairly cluster in one corner).
 */
export function applyStoneGridBoss(
  grid: Grid,
  stoneCount: number,
  rng: () => number = Math.random
): Grid {
  const next = cloneGrid(grid);
  const rows = Array.from({ length: GRID_SIZE }, (_, i) => i);
  const cols = Array.from({ length: GRID_SIZE }, (_, i) => i);

  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  for (let i = cols.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cols[i], cols[j]] = [cols[j], cols[i]];
  }

  const count = Math.min(stoneCount, GRID_SIZE);
  for (let k = 0; k < count; k++) {
    next[rows[k]][cols[k]] = { kind: 'stone' };
  }
  return next;
}

export function countRemainingStones(grid: Grid): number {
  let count = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r][c].kind === 'stone') {
        count++;
      }
    }
  }
  return count;
}
