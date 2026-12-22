import {
  getJokerSellValue,
  JOKER_REGISTRY,
} from '../jokers/registry';
import {
  type JokerDefinition,
  type JokerMemoryMap,
} from '../jokers/types';
import {
  applyStoneGridBoss,
  type BossId,
  type BossModifier,
  buildBossOrder,
  getBossForRound,
  isBossRound,
} from './bosses';
import {
  applyBombAt,
  applyPlacement,
  applyRowLaserAt,
  createEmptyGrid,
  hasAnyValidMove,
  isHandEmpty,
  previewPlacement,
} from './grid';
import { createPieceByShapeId, dealHand } from './pieces';
import {
  MAX_POWER_CARDS,
  pickShopPowerCards,
  type PowerCardDef,
} from './powers';
import { evaluateMoveScore, type MoveScoreResult } from './scoring';
import {
  type ClearedCellInfo,
  type Grid,
  type HandSlot,
  type Piece,
  type PlacementOutcome,
} from './types';

export const MAX_JOKERS = 5;
export const DEFAULT_HANDS_PER_ROUND = 5;
export const STREAK_GRACE_MOVES = 3;
export const VICTORY_ROUND = 9;
export const SHOP_OFFER_COUNT = 3;
export const SHOP_POWER_COUNT = 2;
export const BASE_ROUND_GOLD_REWARD = 4;
export const BOSS_BONUS_GOLD_REWARD = 2;
export const MAX_INTEREST_GOLD = 5;
export const BASE_REROLL_COST = 3;
export const STARTING_GOLD = 4;

export type StakeId = 'classic' | 'gold' | 'crimson';

export interface StakeConfig {
  readonly id: StakeId;
  readonly name: string;
  readonly badge: string;
  readonly description: string;
  readonly targetMultiplier: number;
  readonly baseHands: number;
  readonly baseDiscards: number;
  readonly startingGold: number;
  readonly friendlyOpeningRounds: number;
}

export const STAKE_CONFIGS: Record<StakeId, StakeConfig> = {
  classic: {
    id: 'classic',
    name: 'Klasik Bahis',
    badge: 'KLASİK',
    description: 'Dengeli hedef, 5 El, 2 El Değiştir, $4 başlangıç. Akıcı & keyifli.',
    targetMultiplier: 1.0,
    baseHands: 5,
    baseDiscards: 2,
    startingGold: 4,
    friendlyOpeningRounds: 2,
  },
  gold: {
    id: 'gold',
    name: 'Altın Bahis',
    badge: 'ALTIN',
    description: '×1.25 Hedef, 5 El, 1 El Değiştir, $2 başlangıç. Stratejik ekonomi.',
    targetMultiplier: 1.25,
    baseHands: 5,
    baseDiscards: 1,
    startingGold: 2,
    friendlyOpeningRounds: 1,
  },
  crimson: {
    id: 'crimson',
    name: 'Kızıl Bahis',
    badge: 'KIZIL',
    description: '×1.55 Hedef, 4 El, 1 El Değiştir, $2 başlangıç. Usta seviyesi gerilim!',
    targetMultiplier: 1.55,
    baseHands: 4,
    baseDiscards: 1,
    startingGold: 2,
    friendlyOpeningRounds: 0,
  },
};

export const STAKE_LIST: readonly StakeConfig[] = [
  STAKE_CONFIGS.classic,
  STAKE_CONFIGS.gold,
  STAKE_CONFIGS.crimson,
];

export type RunPhase = 'playing' | 'shop' | 'run_won' | 'game_over';

export type LoseReason = 'no_moves' | 'out_of_hands';

export interface ShopOffer {
  readonly joker: JokerDefinition;
  readonly price: number;
  readonly sold: boolean;
}

export interface ShopPowerOffer {
  readonly power: PowerCardDef;
  readonly price: number;
  readonly sold: boolean;
}

export interface RoundRewardBreakdown {
  readonly baseGold: number;
  readonly unusedHands: number;
  readonly handsBonusGold: number;
  readonly interestGold: number;
  readonly bossBonusGold: number;
  readonly totalGold: number;
}

export interface ShopState {
  readonly offers: readonly ShopOffer[];
  readonly powers: readonly ShopPowerOffer[];
  readonly rerollCost: number;
  readonly lastReward: RoundRewardBreakdown;
  readonly upcomingBoss: BossModifier | null;
  readonly roundEvents: readonly string[];
}

export interface HandStartTrigger {
  readonly jokerId: string;
  readonly jokerSlotIndex: number;
  readonly badgeText: string;
}

export interface RunStats {
  readonly totalLinesCleared: number;
  readonly bestSingleMoveScore: number;
  readonly totalGoldEarned: number;
  readonly movesMade: number;
  readonly roundsCleared: number;
  readonly bossesDefeated: number;
  readonly stonesBroken: number;
  readonly jokerTriggerCounts: Readonly<Record<string, number>>;
}

export interface RunState {
  readonly phase: RunPhase;
  readonly stake: StakeId;
  readonly round: number;
  readonly ante: number;
  readonly endlessMode: boolean;
  readonly targetScore: number;
  readonly roundScore: number;
  readonly handsTotal: number;
  readonly handsRemaining: number;
  readonly discardsTotal: number;
  readonly discardsRemaining: number;
  readonly stuckCanDiscard: boolean;
  readonly gold: number;
  readonly grid: Grid;
  readonly hand: [HandSlot, HandSlot, HandSlot];
  readonly streak: number;
  /** Real Block Blast 3-move combo grace window: 3 placements to clear next line! */
  readonly streakGraceLeft: number;
  readonly maxStreak: number;
  readonly jokers: readonly JokerDefinition[];
  readonly jokerMemory: JokerMemoryMap;
  /** Up to 2 single-use Balatro Tarot-style Power Cards */
  readonly powers: readonly PowerCardDef[];
  /** Armed by "Çifte Hamle" Power Card — doubles next move's total Mult! */
  readonly armedDoubleMult: boolean;
  readonly bossOrder: readonly BossId[];
  readonly activeBoss: BossModifier | null;
  readonly coldLinesRemaining: number;
  readonly shop: ShopState | null;
  readonly stats: RunStats;
  readonly loseReason: LoseReason | null;
}

export interface RunMoveResult {
  readonly outcome: PlacementOutcome;
  readonly scoreResult: MoveScoreResult;
  readonly newStreak: number;
  readonly dealtNewHand: boolean;
  readonly handStartTriggers: readonly HandStartTrigger[];
  readonly roundCleared: boolean;
  readonly runWon: boolean;
  readonly roundLost: boolean;
  readonly loseReason: LoseReason | null;
}

export interface PowerUseResult {
  readonly state: RunState;
  readonly power: PowerCardDef;
  readonly clearedCells: readonly ClearedCellInfo[];
  readonly stonesBroken: number;
  readonly scoreResult: MoveScoreResult | null;
  readonly instantPoints: number;
  readonly affectedRow?: number;
  readonly affectedCol?: number;
  readonly targetSlotIndex?: number;
  readonly roundCleared: boolean;
  readonly runWon: boolean;
}

export const ROUND_TARGET_TABLE: readonly number[] = [
  400,    // Round 1
  850,    // Round 2
  1500,   // Round 3 (Boss 1)
  2500,   // Round 4
  4200,   // Round 5
  6800,   // Round 6 (Boss 2)
  11000,  // Round 7
  17500,  // Round 8
  25000,  // Round 9 (Final Boss)
];

export function getTargetScoreForRound(
  round: number,
  stake: StakeId = 'classic'
): number {
  const mult = STAKE_CONFIGS[stake].targetMultiplier;
  let base: number;
  if (round <= 0) {
    base = ROUND_TARGET_TABLE[0];
  } else if (round <= ROUND_TARGET_TABLE.length) {
    base = ROUND_TARGET_TABLE[round - 1];
  } else {
    const extraRounds = round - ROUND_TARGET_TABLE.length;
    const last = ROUND_TARGET_TABLE[ROUND_TARGET_TABLE.length - 1];
    base = last * Math.pow(1.58, extraRounds);
  }

  const scaled = base * mult;
  const roundingUnit = scaled < 1500 ? 50 : scaled < 10000 ? 100 : 500;
  return Math.round(scaled / roundingUnit) * roundingUnit;
}

export function getAnteForRound(round: number): number {
  return Math.ceil(round / 3);
}

export function computeInterestGold(currentGold: number): number {
  if (currentGold < 5) return 0;
  return Math.min(MAX_INTEREST_GOLD, Math.floor(currentGold / 5));
}

export function previewTriggeredJokerSlots(
  state: RunState,
  piece: Piece,
  anchorRow: number,
  anchorCol: number
): number[] {
  if (state.phase !== 'playing' || state.jokers.length === 0) return [];
  const preview = previewPlacement(state.grid, piece, anchorRow, anchorCol);
  if (!preview.valid) return [];

  const outcome = applyPlacement(state.grid, piece, anchorRow, anchorCol);
  const { nextStreak } = computeNextStreak(
    state.streak,
    state.streakGraceLeft,
    outcome.totalLinesCleared
  );
  const suppressed = Math.min(state.coldLinesRemaining, outcome.totalLinesCleared);

  const scoreRes = evaluateMoveScore({
    outcome,
    streak: nextStreak,
    handsRemaining: state.handsRemaining,
    gold: state.gold,
    jokers: state.jokers,
    jokerMemory: state.jokerMemory,
    armedDoubleMult: state.armedDoubleMult,
    suppressedLineMultCount: suppressed,
  });

  const activeSlots = new Set<number>();
  for (const step of scoreRes.steps) {
    if (step.kind === 'joker' && step.jokerSlotIndex !== undefined) {
      activeSlots.add(step.jokerSlotIndex);
    }
  }
  for (const grow of scoreRes.growEvents) {
    activeSlots.add(grow.jokerSlotIndex);
  }
  return Array.from(activeSlots);
}

/**
 * Authentic Block Blast 3-Move Combo Grace Window:
 * Clearing a line increments streak and resets grace to 3 moves.
 * Non-clearing setup moves decrement grace without breaking streak until grace hits 0!
 */
export function computeNextStreak(
  currentStreak: number,
  currentGrace: number,
  linesCleared: number
): { readonly nextStreak: number; readonly nextGrace: number } {
  if (linesCleared > 0) {
    return {
      nextStreak: currentStreak + 1,
      nextGrace: STREAK_GRACE_MOVES,
    };
  }
  if (currentStreak <= 0) {
    return { nextStreak: 0, nextGrace: 0 };
  }
  const remaining = currentGrace - 1;
  if (remaining > 0) {
    return { nextStreak: currentStreak, nextGrace: remaining };
  }
  return { nextStreak: 0, nextGrace: 0 };
}

function dealHandWithJokers(
  grid: Grid,
  jokers: readonly JokerDefinition[],
  rng: () => number,
  minCellCount = 1,
  friendlyOpening = false
): {
  readonly hand: [Piece, Piece, Piece];
  readonly triggers: readonly HandStartTrigger[];
} {
  let hand = dealHand({ grid, minCellCount, friendlyOpening, rng });
  const triggers: HandStartTrigger[] = [];

  for (let i = 0; i < jokers.length; i++) {
    const joker = jokers[i];
    if (!joker.onHandStart) continue;
    const res = joker.onHandStart({ hand, grid, rng });
    if (res) {
      hand = res.hand;
      triggers.push({
        jokerId: joker.id,
        jokerSlotIndex: i,
        badgeText: res.badgeText,
      });
    }
  }

  return { hand, triggers };
}

function pickRarityWeight(
  joker: JokerDefinition,
  roundCleared: number
): number {
  // Progressive early-round curation: intuitive Jokers appear more often in Shop 1-2
  if (roundCleared <= 2 && joker.metaRole) {
    return 1.5;
  }
  switch (joker.rarity) {
    case 'common':
      return roundCleared <= 2 ? 12 : 10;
    case 'uncommon':
      return 7;
    case 'rare':
      return roundCleared <= 1 ? 2.5 : 4.5;
  }
}

export function generateShopOffers(
  ownedJokers: readonly JokerDefinition[],
  rng: () => number = Math.random,
  roundCleared = 3
): ShopOffer[] {
  const ownedIds = new Set(ownedJokers.map((j) => j.id));
  const pool = JOKER_REGISTRY.filter((j) => !ownedIds.has(j.id));
  const remaining = [...pool];
  const offers: ShopOffer[] = [];

  const count = Math.min(SHOP_OFFER_COUNT, remaining.length);
  for (let i = 0; i < count; i++) {
    let totalW = 0;
    for (const j of remaining) {
      totalW += pickRarityWeight(j, roundCleared);
    }
    let roll = rng() * totalW;
    let pickedIdx = remaining.length - 1;
    for (let k = 0; k < remaining.length; k++) {
      roll -= pickRarityWeight(remaining[k], roundCleared);
      if (roll <= 0) {
        pickedIdx = k;
        break;
      }
    }

    const [picked] = remaining.splice(pickedIdx, 1);
    offers.push({
      joker: picked,
      price: picked.cost,
      sold: false,
    });
  }

  return offers;
}

export function generateShopPowers(
  rng: () => number = Math.random
): ShopPowerOffer[] {
  return pickShopPowerCards(SHOP_POWER_COUNT, rng).map((power) => ({
    power,
    price: power.cost,
    sold: false,
  }));
}

function addTriggerCounts(
  existing: Readonly<Record<string, number>>,
  jokerIds: readonly string[]
): Record<string, number> {
  if (jokerIds.length === 0) return { ...existing };
  const next = { ...existing };
  for (const id of jokerIds) {
    next[id] = (next[id] ?? 0) + 1;
  }
  return next;
}

function applyShopActionScaling(
  jokers: readonly JokerDefinition[],
  memory: JokerMemoryMap
): JokerMemoryMap {
  let changed = false;
  const next: Record<string, number> = { ...memory };
  for (const joker of jokers) {
    if (!joker.onShopActionGrow) continue;
    const res = joker.onShopActionGrow(next[joker.id] ?? 0);
    if (res) {
      next[joker.id] = res.nextMemory;
      changed = true;
    }
  }
  return changed ? next : memory;
}

function finalizeRoundVictory(
  state: RunState,
  nextGrid: Grid,
  nextHand: [HandSlot, HandSlot, HandSlot],
  nextRoundScore: number,
  nextGoldAfterMove: number,
  nextStreak: number,
  nextStreakGrace: number,
  maxStreak: number,
  nextColdRemaining: number,
  updatedMemory: JokerMemoryMap,
  baseStats: RunStats,
  nextPowers: readonly PowerCardDef[],
  rng: () => number
): { readonly state: RunState; readonly runWon: boolean } {
  const unusedHands = Math.max(0, state.handsRemaining - 1);
  const handsBonusGold = unusedHands;
  const interestGold = computeInterestGold(nextGoldAfterMove);
  const defeatedBoss = state.activeBoss !== null;
  const bossBonusGold = defeatedBoss ? BOSS_BONUS_GOLD_REWARD : 0;
  const rewardTotal =
    BASE_ROUND_GOLD_REWARD + handsBonusGold + interestGold + bossBonusGold;

  const reward: RoundRewardBreakdown = {
    baseGold: BASE_ROUND_GOLD_REWARD,
    unusedHands,
    handsBonusGold,
    interestGold,
    bossBonusGold,
    totalGold: rewardTotal,
  };

  const nextMemory: Record<string, number> = { ...updatedMemory };
  const survivingJokers: JokerDefinition[] = [];
  const roundEvents: string[] = [];

  for (const joker of state.jokers) {
    if (joker.sellGrowthPerRound) {
      const cur = nextMemory[joker.id] ?? 0;
      nextMemory[joker.id] = cur + joker.sellGrowthPerRound;
      roundEvents.push(
        `🥚 ${joker.name} satış değeri +$${joker.sellGrowthPerRound} arttı! ($${getJokerSellValue(joker, nextMemory)})`
      );
    }

    if (joker.shatterChanceOnRoundEnd) {
      if (rng() < joker.shatterChanceOnRoundEnd) {
        roundEvents.push(`💥 ${joker.name} bu tur sonunda KIRILDI!`);
        continue;
      } else {
        roundEvents.push(`🔮 ${joker.name} sağlam kaldı!`);
      }
    }

    survivingJokers.push(joker);
  }

  const upcomingBoss = getBossForRound(state.round + 1, state.bossOrder);
  const shopState: ShopState = {
    offers: generateShopOffers(survivingJokers, rng, state.round),
    powers: generateShopPowers(rng),
    rerollCost: BASE_REROLL_COST,
    lastReward: reward,
    upcomingBoss,
    roundEvents,
  };

  const reachedRunVictory = !state.endlessMode && state.round === VICTORY_ROUND;

  const nextState: RunState = {
    ...state,
    phase: reachedRunVictory ? 'run_won' : 'shop',
    roundScore: nextRoundScore,
    gold: nextGoldAfterMove + rewardTotal,
    grid: nextGrid,
    hand: nextHand,
    stuckCanDiscard: false,
    streak: nextStreak,
    streakGraceLeft: nextStreakGrace,
    maxStreak,
    jokers: survivingJokers,
    jokerMemory: nextMemory,
    powers: nextPowers,
    armedDoubleMult: false,
    coldLinesRemaining: nextColdRemaining,
    shop: shopState,
    stats: {
      ...baseStats,
      totalGoldEarned: baseStats.totalGoldEarned + rewardTotal,
      roundsCleared: baseStats.roundsCleared + 1,
      bossesDefeated: baseStats.bossesDefeated + (defeatedBoss ? 1 : 0),
    },
    loseReason: null,
  };

  return { state: nextState, runWon: reachedRunVictory };
}

export function createNewRun(
  rng: () => number = Math.random,
  stake: StakeId = 'classic'
): {
  readonly state: RunState;
  readonly handStartTriggers: readonly HandStartTrigger[];
} {
  const cfg = STAKE_CONFIGS[stake];
  const grid = createEmptyGrid();
  const bossOrder = buildBossOrder(rng);
  const { hand, triggers } = dealHandWithJokers(
    grid,
    [],
    rng,
    1,
    cfg.friendlyOpeningRounds >= 1
  );

  const state: RunState = {
    phase: 'playing',
    stake,
    round: 1,
    ante: 1,
    endlessMode: false,
    targetScore: getTargetScoreForRound(1, stake),
    roundScore: 0,
    handsTotal: cfg.baseHands,
    handsRemaining: cfg.baseHands,
    discardsTotal: cfg.baseDiscards,
    discardsRemaining: cfg.baseDiscards,
    stuckCanDiscard: false,
    gold: cfg.startingGold,
    grid,
    hand,
    streak: 0,
    streakGraceLeft: 0,
    maxStreak: 0,
    jokers: [],
    jokerMemory: {},
    powers: [],
    armedDoubleMult: false,
    bossOrder,
    activeBoss: null,
    coldLinesRemaining: 0,
    shop: null,
    stats: {
      totalLinesCleared: 0,
      bestSingleMoveScore: 0,
      totalGoldEarned: cfg.startingGold,
      movesMade: 0,
      roundsCleared: 0,
      bossesDefeated: 0,
      stonesBroken: 0,
      jokerTriggerCounts: {},
    },
    loseReason: null,
  };

  return { state, handStartTriggers: triggers };
}

export function playRunMove(
  state: RunState,
  slotIndex: number,
  anchorRow: number,
  anchorCol: number,
  rng: () => number = Math.random
): { readonly state: RunState; readonly move: RunMoveResult } | null {
  if (state.phase !== 'playing') return null;
  const piece = state.hand[slotIndex];
  if (!piece) return null;

  const preview = previewPlacement(state.grid, piece, anchorRow, anchorCol);
  if (!preview.valid) return null;

  const outcome = applyPlacement(state.grid, piece, anchorRow, anchorCol);
  const { nextStreak, nextGrace } = computeNextStreak(
    state.streak,
    state.streakGraceLeft,
    outcome.totalLinesCleared
  );
  const maxStreak = Math.max(state.maxStreak, nextStreak);

  const suppressedThisMove = Math.min(
    state.coldLinesRemaining,
    outcome.totalLinesCleared
  );
  const nextColdRemaining = Math.max(
    0,
    state.coldLinesRemaining - outcome.totalLinesCleared
  );

  const scoreResult = evaluateMoveScore({
    outcome,
    streak: nextStreak,
    handsRemaining: state.handsRemaining,
    gold: state.gold,
    jokers: state.jokers,
    jokerMemory: state.jokerMemory,
    armedDoubleMult: state.armedDoubleMult,
    suppressedLineMultCount: suppressedThisMove,
  });

  const nextRoundScore = state.roundScore + scoreResult.totalScore;
  const nextGoldAfterMove = state.gold + scoreResult.totalGoldEarned;

  const nextHand: [HandSlot, HandSlot, HandSlot] = [...state.hand];
  nextHand[slotIndex] = null;

  const triggeredJokerIds = scoreResult.steps
    .filter((s) => s.kind === 'joker' && s.jokerId)
    .map((s) => s.jokerId!);

  const baseStats: RunStats = {
    totalLinesCleared: state.stats.totalLinesCleared + outcome.totalLinesCleared,
    bestSingleMoveScore: Math.max(
      state.stats.bestSingleMoveScore,
      scoreResult.totalScore
    ),
    totalGoldEarned: state.stats.totalGoldEarned + scoreResult.totalGoldEarned,
    movesMade: state.stats.movesMade + 1,
    roundsCleared: state.stats.roundsCleared,
    bossesDefeated: state.stats.bossesDefeated,
    stonesBroken: state.stats.stonesBroken + outcome.stonesBroken,
    jokerTriggerCounts: addTriggerCounts(
      state.stats.jokerTriggerCounts,
      triggeredJokerIds
    ),
  };

  if (nextRoundScore >= state.targetScore) {
    const win = finalizeRoundVictory(
      state,
      outcome.grid,
      nextHand,
      nextRoundScore,
      nextGoldAfterMove,
      nextStreak,
      nextGrace,
      maxStreak,
      nextColdRemaining,
      scoreResult.updatedJokerMemory,
      baseStats,
      state.powers,
      rng
    );

    return {
      state: win.state,
      move: {
        outcome,
        scoreResult,
        newStreak: nextStreak,
        dealtNewHand: false,
        handStartTriggers: [],
        roundCleared: true,
        runWon: win.runWon,
        roundLost: false,
        loseReason: null,
      },
    };
  }

  let finalHand: [HandSlot, HandSlot, HandSlot] = nextHand;
  let nextHandsRemaining = state.handsRemaining;
  let dealtNewHand = false;
  let handStartTriggers: readonly HandStartTrigger[] = [];
  let loseReason: LoseReason | null = null;
  let updatedStats = baseStats;

  if (isHandEmpty(nextHand)) {
    nextHandsRemaining = state.handsRemaining - 1;
    if (nextHandsRemaining <= 0) {
      loseReason = 'out_of_hands';
    } else {
      const cfg = STAKE_CONFIGS[state.stake];
      const minCellCount = state.activeBoss?.minPieceCells ?? 1;
      const friendly =
        state.activeBoss === null && state.round <= cfg.friendlyOpeningRounds;
      const dealt = dealHandWithJokers(
        outcome.grid,
        state.jokers,
        rng,
        minCellCount,
        friendly
      );
      finalHand = dealt.hand;
      handStartTriggers = dealt.triggers;
      dealtNewHand = true;
      if (dealt.triggers.length > 0) {
        updatedStats = {
          ...updatedStats,
          jokerTriggerCounts: addTriggerCounts(
            updatedStats.jokerTriggerCounts,
            dealt.triggers.map((t) => t.jokerId)
          ),
        };
      }
    }
  }

  // Survive tight boards if player still has a Discard OR a board-clearing Power Card!
  let stuckCanDiscard = false;
  if (!loseReason && !hasAnyValidMove(outcome.grid, finalHand)) {
    if (state.discardsRemaining > 0) {
      stuckCanDiscard = true;
    } else if (
      state.powers.some(
        (p) =>
          p.id === 'bomb_3x3' || p.id === 'row_laser' || p.id === 'golden_dot'
      )
    ) {
      stuckCanDiscard = false; // Player can use a Power Card to escape!
    } else {
      loseReason = 'no_moves';
    }
  }

  const roundLost = loseReason !== null;

  const nextState: RunState = {
    ...state,
    phase: roundLost ? 'game_over' : 'playing',
    roundScore: nextRoundScore,
    handsRemaining: nextHandsRemaining,
    stuckCanDiscard,
    gold: nextGoldAfterMove,
    grid: outcome.grid,
    hand: finalHand,
    streak: nextStreak,
    streakGraceLeft: nextGrace,
    maxStreak,
    jokerMemory: scoreResult.updatedJokerMemory,
    armedDoubleMult: false, // Consumed by this placement
    coldLinesRemaining: nextColdRemaining,
    stats: updatedStats,
    loseReason,
  };

  return {
    state: nextState,
    move: {
      outcome,
      scoreResult,
      newStreak: nextStreak,
      dealtNewHand,
      handStartTriggers,
      roundCleared: false,
      runWon: false,
      roundLost,
      loseReason,
    },
  };
}

/**
 * Executes a single-use Tactical Power Card (Bomb, Row Laser, Golden 1x1, or Double Mult).
 */
export function usePowerCard(
  state: RunState,
  powerSlotIndex: number,
  target?: { readonly row: number; readonly col: number },
  rng: () => number = Math.random
): PowerUseResult | null {
  if (state.phase !== 'playing') return null;
  const power = state.powers[powerSlotIndex];
  if (!power) return null;

  const remainingPowers = state.powers.filter((_, i) => i !== powerSlotIndex);

  if (power.id === 'double_mult') {
    if (state.armedDoubleMult) return null; // Already armed
    return {
      state: {
        ...state,
        powers: remainingPowers,
        armedDoubleMult: true,
      },
      power,
      clearedCells: [],
      stonesBroken: 0,
      scoreResult: null,
      instantPoints: 0,
      roundCleared: false,
      runWon: false,
    };
  }

  if (power.id === 'golden_dot') {
    const nextHand: [HandSlot, HandSlot, HandSlot] = [...state.hand];
    // Prefer filling an empty hand slot (bonus piece!), otherwise replace the largest piece
    let targetSlot = nextHand.findIndex((p) => p === null);
    if (targetSlot === -1) {
      let maxCells = -1;
      for (let i = 0; i < nextHand.length; i++) {
        const p = nextHand[i];
        if (p && p.cellCount > maxCells) {
          maxCells = p.cellCount;
          targetSlot = i;
        }
      }
    }
    if (targetSlot === -1) targetSlot = 0;
    nextHand[targetSlot] = createPieceByShapeId('dot_1', 'amber');

    const canMove = hasAnyValidMove(state.grid, nextHand);
    return {
      state: {
        ...state,
        powers: remainingPowers,
        hand: nextHand,
        stuckCanDiscard: !canMove && state.discardsRemaining > 0,
      },
      power,
      clearedCells: [],
      stonesBroken: 0,
      scoreResult: null,
      instantPoints: 0,
      targetSlotIndex: targetSlot,
      roundCleared: false,
      runWon: false,
    };
  }

  if (power.id === 'bomb_3x3') {
    if (!target) return null;
    const blast = applyBombAt(state.grid, target.row, target.col);
    const instantPoints = blast.clearedCells.length * 20;
    const nextRoundScore = state.roundScore + instantPoints;
    const canMove = hasAnyValidMove(blast.grid, state.hand);

    const updatedStats: RunStats = {
      ...state.stats,
      stonesBroken: state.stats.stonesBroken + blast.stonesBroken,
      bestSingleMoveScore: Math.max(
        state.stats.bestSingleMoveScore,
        instantPoints
      ),
    };

    if (nextRoundScore >= state.targetScore) {
      const win = finalizeRoundVictory(
        state,
        blast.grid,
        state.hand,
        nextRoundScore,
        state.gold,
        state.streak,
        state.streakGraceLeft,
        state.maxStreak,
        state.coldLinesRemaining,
        state.jokerMemory,
        updatedStats,
        remainingPowers,
        rng
      );
      return {
        state: win.state,
        power,
        clearedCells: blast.clearedCells,
        stonesBroken: blast.stonesBroken,
        scoreResult: null,
        instantPoints,
        affectedRow: target.row,
        affectedCol: target.col,
        roundCleared: true,
        runWon: win.runWon,
      };
    }

    return {
      state: {
        ...state,
        grid: blast.grid,
        roundScore: nextRoundScore,
        powers: remainingPowers,
        stuckCanDiscard: !canMove && state.discardsRemaining > 0,
        stats: updatedStats,
      },
      power,
      clearedCells: blast.clearedCells,
      stonesBroken: blast.stonesBroken,
      scoreResult: null,
      instantPoints,
      affectedRow: target.row,
      affectedCol: target.col,
      roundCleared: false,
      runWon: false,
    };
  }

  if (power.id === 'row_laser') {
    if (!target) return null;
    const laser = applyRowLaserAt(state.grid, target.row);
    const syntheticPiece = createPieceByShapeId('dot_1', 'cyan');
    const syntheticOutcome: PlacementOutcome = {
      grid: laser.grid,
      piece: syntheticPiece,
      anchorRow: target.row,
      anchorCol: 0,
      placedCells: [],
      clearedRows: [target.row],
      clearedCols: [],
      clearedCells: laser.clearedCells,
      totalLinesCleared: 1,
      stonesBroken: laser.stonesBroken,
      emptyCellCountAfter: laser.emptyCellCountAfter,
      cornersPlaced: 0,
    };

    const { nextStreak, nextGrace } = computeNextStreak(
      state.streak,
      state.streakGraceLeft,
      1
    );
    const maxStreak = Math.max(state.maxStreak, nextStreak);
    const suppressed = Math.min(state.coldLinesRemaining, 1);
    const nextColdRemaining = Math.max(0, state.coldLinesRemaining - 1);

    const scoreResult = evaluateMoveScore({
      outcome: syntheticOutcome,
      streak: nextStreak,
      handsRemaining: state.handsRemaining,
      gold: state.gold,
      jokers: state.jokers,
      jokerMemory: state.jokerMemory,
      armedDoubleMult: state.armedDoubleMult,
      suppressedLineMultCount: suppressed,
      skipPlacementChips: true,
    });

    const nextRoundScore = state.roundScore + scoreResult.totalScore;
    const nextGoldAfterMove = state.gold + scoreResult.totalGoldEarned;
    const triggeredIds = scoreResult.steps
      .filter((s) => s.kind === 'joker' && s.jokerId)
      .map((s) => s.jokerId!);

    const updatedStats: RunStats = {
      ...state.stats,
      totalLinesCleared: state.stats.totalLinesCleared + 1,
      bestSingleMoveScore: Math.max(
        state.stats.bestSingleMoveScore,
        scoreResult.totalScore
      ),
      totalGoldEarned: state.stats.totalGoldEarned + scoreResult.totalGoldEarned,
      stonesBroken: state.stats.stonesBroken + laser.stonesBroken,
      jokerTriggerCounts: addTriggerCounts(
        state.stats.jokerTriggerCounts,
        triggeredIds
      ),
    };

    if (nextRoundScore >= state.targetScore) {
      const win = finalizeRoundVictory(
        state,
        laser.grid,
        state.hand,
        nextRoundScore,
        nextGoldAfterMove,
        nextStreak,
        nextGrace,
        maxStreak,
        nextColdRemaining,
        scoreResult.updatedJokerMemory,
        updatedStats,
        remainingPowers,
        rng
      );
      return {
        state: win.state,
        power,
        clearedCells: laser.clearedCells,
        stonesBroken: laser.stonesBroken,
        scoreResult,
        instantPoints: scoreResult.totalScore,
        affectedRow: target.row,
        roundCleared: true,
        runWon: win.runWon,
      };
    }

    const canMove = hasAnyValidMove(laser.grid, state.hand);
    return {
      state: {
        ...state,
        grid: laser.grid,
        roundScore: nextRoundScore,
        gold: nextGoldAfterMove,
        streak: nextStreak,
        streakGraceLeft: nextGrace,
        maxStreak,
        jokerMemory: scoreResult.updatedJokerMemory,
        powers: remainingPowers,
        armedDoubleMult: false,
        coldLinesRemaining: nextColdRemaining,
        stuckCanDiscard: !canMove && state.discardsRemaining > 0,
        stats: updatedStats,
      },
      power,
      clearedCells: laser.clearedCells,
      stonesBroken: laser.stonesBroken,
      scoreResult,
      instantPoints: scoreResult.totalScore,
      affectedRow: target.row,
      roundCleared: false,
      runWon: false,
    };
  }

  return null;
}

export function discardCurrentHand(
  state: RunState,
  rng: () => number = Math.random
): {
  readonly state: RunState;
  readonly handStartTriggers: readonly HandStartTrigger[];
  readonly roundLost: boolean;
} | null {
  if (state.phase !== 'playing') return null;
  if (state.discardsRemaining <= 0) return null;

  const cfg = STAKE_CONFIGS[state.stake];
  const minCellCount = state.activeBoss?.minPieceCells ?? 1;
  const friendly =
    state.activeBoss === null && state.round <= cfg.friendlyOpeningRounds;
  const dealt = dealHandWithJokers(
    state.grid,
    state.jokers,
    rng,
    minCellCount,
    friendly
  );

  const nextDiscards = state.discardsRemaining - 1;
  const canMove = hasAnyValidMove(state.grid, dealt.hand);
  const stuckCanDiscard = !canMove && nextDiscards > 0;
  const hasEscapePower = state.powers.some(
    (p) => p.id === 'bomb_3x3' || p.id === 'row_laser' || p.id === 'golden_dot'
  );
  const roundLost = !canMove && nextDiscards <= 0 && !hasEscapePower;

  const nextState: RunState = {
    ...state,
    phase: roundLost ? 'game_over' : 'playing',
    discardsRemaining: nextDiscards,
    stuckCanDiscard,
    hand: dealt.hand,
    stats:
      dealt.triggers.length > 0
        ? {
            ...state.stats,
            jokerTriggerCounts: addTriggerCounts(
              state.stats.jokerTriggerCounts,
              dealt.triggers.map((t) => t.jokerId)
            ),
          }
        : state.stats,
    loseReason: roundLost ? 'no_moves' : null,
  };

  return {
    state: nextState,
    handStartTriggers: dealt.triggers,
    roundLost,
  };
}

export function continueEndlessMode(state: RunState): RunState | null {
  if (state.phase !== 'run_won' || !state.shop) return null;
  return {
    ...state,
    phase: 'shop',
    endlessMode: true,
  };
}

export function buyShopJoker(
  state: RunState,
  offerIndex: number
): RunState | null {
  if (state.phase !== 'shop' || !state.shop) return null;
  if (state.jokers.length >= MAX_JOKERS) return null;

  const offer = state.shop.offers[offerIndex];
  if (!offer || offer.sold) return null;
  if (state.gold < offer.price) return null;
  if (state.jokers.some((j) => j.id === offer.joker.id)) return null;

  const updatedOffers = state.shop.offers.map((o, idx) =>
    idx === offerIndex ? { ...o, sold: true } : o
  );

  const nextMemory = applyShopActionScaling(state.jokers, state.jokerMemory);

  return {
    ...state,
    gold: state.gold - offer.price,
    jokers: [...state.jokers, offer.joker],
    jokerMemory: nextMemory,
    shop: {
      ...state.shop,
      offers: updatedOffers,
    },
  };
}

export function buyShopPower(
  state: RunState,
  powerOfferIndex: number
): RunState | null {
  if (state.phase !== 'shop' || !state.shop) return null;
  if (state.powers.length >= MAX_POWER_CARDS) return null;

  const offer = state.shop.powers[powerOfferIndex];
  if (!offer || offer.sold) return null;
  if (state.gold < offer.price) return null;

  const updatedPowers = state.shop.powers.map((p, idx) =>
    idx === powerOfferIndex ? { ...p, sold: true } : p
  );
  const nextMemory = applyShopActionScaling(state.jokers, state.jokerMemory);

  return {
    ...state,
    gold: state.gold - offer.price,
    powers: [...state.powers, offer.power],
    jokerMemory: nextMemory,
    shop: {
      ...state.shop,
      powers: updatedPowers,
    },
  };
}

export function sellOwnedJoker(
  state: RunState,
  jokerSlotIndex: number
): { readonly state: RunState; readonly refund: number } | null {
  if (state.phase === 'game_over' || state.phase === 'run_won') return null;
  const joker = state.jokers[jokerSlotIndex];
  if (!joker) return null;

  const refund = getJokerSellValue(joker, state.jokerMemory);
  const nextJokers = state.jokers.filter((_, idx) => idx !== jokerSlotIndex);

  return {
    refund,
    state: {
      ...state,
      gold: state.gold + refund,
      jokers: nextJokers,
      stats: {
        ...state.stats,
        totalGoldEarned: state.stats.totalGoldEarned + refund,
      },
    },
  };
}

export function reorderOwnedJoker(
  state: RunState,
  fromIndex: number,
  toIndex: number
): RunState | null {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= state.jokers.length ||
    toIndex >= state.jokers.length ||
    fromIndex === toIndex
  ) {
    return null;
  }

  const nextJokers = [...state.jokers];
  const [moved] = nextJokers.splice(fromIndex, 1);
  nextJokers.splice(toIndex, 0, moved);

  return {
    ...state,
    jokers: nextJokers,
  };
}

export function rerollShop(
  state: RunState,
  rng: () => number = Math.random
): RunState | null {
  if (state.phase !== 'shop' || !state.shop) return null;
  if (state.gold < state.shop.rerollCost) return null;

  const nextOffers = generateShopOffers(state.jokers, rng, state.round);
  const nextPowers = generateShopPowers(rng);
  const nextMemory = applyShopActionScaling(state.jokers, state.jokerMemory);

  return {
    ...state,
    gold: state.gold - state.shop.rerollCost,
    jokerMemory: nextMemory,
    shop: {
      ...state.shop,
      offers: nextOffers,
      powers: nextPowers,
      rerollCost: state.shop.rerollCost + 1,
    },
  };
}

export function startNextRound(
  state: RunState,
  rng: () => number = Math.random
): {
  readonly state: RunState;
  readonly handStartTriggers: readonly HandStartTrigger[];
  readonly enteredBoss: BossModifier | null;
} | null {
  if (state.phase !== 'shop') return null;

  const cfg = STAKE_CONFIGS[state.stake];
  const nextRound = state.round + 1;
  const activeBoss = isBossRound(nextRound)
    ? getBossForRound(nextRound, state.bossOrder)
    : null;

  let grid = createEmptyGrid();
  if (activeBoss?.initialStones) {
    grid = applyStoneGridBoss(grid, activeBoss.initialStones, rng);
  }

  const handsTotal = activeBoss?.handsOverride ?? cfg.baseHands;
  const discardsTotal = cfg.baseDiscards;
  const minCellCount = activeBoss?.minPieceCells ?? 1;
  const coldLinesRemaining = activeBoss?.coldClearCount ?? 0;
  const friendly =
    activeBoss === null && nextRound <= cfg.friendlyOpeningRounds;

  const { hand, triggers } = dealHandWithJokers(
    grid,
    state.jokers,
    rng,
    minCellCount,
    friendly
  );

  const nextState: RunState = {
    ...state,
    phase: 'playing',
    round: nextRound,
    ante: getAnteForRound(nextRound),
    targetScore: getTargetScoreForRound(nextRound, state.stake),
    roundScore: 0,
    handsTotal,
    handsRemaining: handsTotal,
    discardsTotal,
    discardsRemaining: discardsTotal,
    stuckCanDiscard: false,
    grid,
    hand,
    streak: 0,
    streakGraceLeft: 0,
    armedDoubleMult: false,
    activeBoss,
    coldLinesRemaining,
    shop: null,
    stats:
      triggers.length > 0
        ? {
            ...state.stats,
            jokerTriggerCounts: addTriggerCounts(
              state.stats.jokerTriggerCounts,
              triggers.map((t) => t.jokerId)
            ),
          }
        : state.stats,
    loseReason: null,
  };

  return {
    state: nextState,
    handStartTriggers: triggers,
    enteredBoss: activeBoss,
  };
}
