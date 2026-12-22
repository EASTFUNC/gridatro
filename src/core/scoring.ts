import {
  type JokerDefinition,
  type JokerEffectTag,
  type JokerMemoryMap,
} from '../jokers/types';
import { GRID_SIZE, type PlacementOutcome } from './types';

export type ScoreStepKind =
  | 'placement'
  | 'line_clear'
  | 'multi_clear'
  | 'streak'
  | 'all_clear'
  | 'joker'
  | 'power_double';

export interface ScoreStep {
  readonly kind: ScoreStepKind;
  readonly label: string;
  readonly badgeText: string;
  readonly chipsDelta: number;
  readonly multDelta: number;
  readonly multMultiplier?: number;
  readonly goldDelta: number;
  readonly chipsAfter: number;
  readonly multAfter: number;
  readonly jokerId?: string;
  readonly copiedJokerId?: string;
  readonly jokerSlotIndex?: number;
  readonly effectTag?: JokerEffectTag;
}

export interface JokerGrowEvent {
  readonly jokerId: string;
  readonly jokerSlotIndex: number;
  readonly growText: string;
}

export interface ScoreEvaluationInput {
  readonly outcome: PlacementOutcome;
  readonly streak: number;
  readonly handsRemaining: number;
  readonly gold: number;
  readonly jokers: readonly JokerDefinition[];
  readonly jokerMemory?: JokerMemoryMap;
  /** Armed from the Double Mult Power Card (doubles final move Mult!) */
  readonly armedDoubleMult?: boolean;
  /** Phase 3 Boss hook: number of cleared lines whose base +Mult is suppressed */
  readonly suppressedLineMultCount?: number;
  /** Skip base placement step when triggered by Row Laser Power Card */
  readonly skipPlacementChips?: boolean;
}

export interface MoveScoreResult {
  readonly steps: readonly ScoreStep[];
  readonly finalChips: number;
  readonly finalMult: number;
  readonly totalScore: number;
  readonly totalGoldEarned: number;
  readonly isAllClear: boolean;
  readonly updatedJokerMemory: JokerMemoryMap;
  readonly growEvents: readonly JokerGrowEvent[];
}

export const CHIPS_PER_PLACED_CELL = 5;
export const CHIPS_PER_CLEARED_LINE = 85;
export const MULT_PER_CLEARED_LINE = 1;
export const ALL_CLEAR_BONUS_CHIPS = 250;
export const ALL_CLEAR_BONUS_MULT = 3;

function roundMult(val: number): number {
  return Math.round(val * 100) / 100;
}

export function getMultiClearBonusMult(linesCleared: number): number {
  if (linesCleared <= 1) return 0;
  if (linesCleared === 2) return 2;
  if (linesCleared === 3) return 5;
  return 10 + (linesCleared - 4) * 5;
}

function resolveExecutableJoker(
  jokers: readonly JokerDefinition[],
  slotIndex: number,
  visited = new Set<number>()
): { readonly source: JokerDefinition; readonly isMetaCopy: boolean } | null {
  if (slotIndex < 0 || slotIndex >= jokers.length) return null;
  if (visited.has(slotIndex)) return null;
  visited.add(slotIndex);

  const current = jokers[slotIndex];
  if (current.metaRole === 'copy_right') {
    const resolved = resolveExecutableJoker(jokers, slotIndex + 1, visited);
    return resolved ? { source: resolved.source, isMetaCopy: true } : null;
  }
  if (current.metaRole === 'retrigger_first') {
    if (slotIndex === 0) return null;
    const resolved = resolveExecutableJoker(jokers, 0, visited);
    return resolved ? { source: resolved.source, isMetaCopy: true } : null;
  }

  return current.onScore ? { source: current, isMetaCopy: false } : null;
}

/**
 * Balatro-inspired step-by-step scoring pipeline.
 * Supports All-Clear board wipes, Scaling Jokers, Blueprint copying, Echo retriggers,
 * and the Double Mult tactical Power Card.
 */
export function evaluateMoveScore(input: ScoreEvaluationInput): MoveScoreResult {
  const nextMemory: Record<string, number> = { ...(input.jokerMemory ?? {}) };
  const growEvents: JokerGrowEvent[] = [];

  // 0. Update permanent scaling Jokers triggered by this move
  for (let i = 0; i < input.jokers.length; i++) {
    const joker = input.jokers[i];
    if (!joker.onMoveGrow) continue;
    const currentVal = nextMemory[joker.id] ?? 0;
    const growth = joker.onMoveGrow(input.outcome, currentVal);
    if (growth) {
      nextMemory[joker.id] = growth.nextMemory;
      growEvents.push({
        jokerId: joker.id,
        jokerSlotIndex: i,
        growText: growth.growText,
      });
    }
  }

  const steps: ScoreStep[] = [];
  let chips = 0;
  let mult = 1;
  let goldEarned = 0;
  let liveGold = input.gold;

  // 1. Base placement chips
  if (!input.skipPlacementChips) {
    const placementChips = input.outcome.piece.cellCount * CHIPS_PER_PLACED_CELL;
    chips += placementChips;
    steps.push({
      kind: 'placement',
      label: `${input.outcome.piece.cellCount} Blok Yerleştirme`,
      badgeText: `+${placementChips} Çip`,
      chipsDelta: placementChips,
      multDelta: 0,
      goldDelta: 0,
      chipsAfter: chips,
      multAfter: mult,
    });
  }

  // 2. Line clear base chips & mult
  const lines = input.outcome.totalLinesCleared;
  let isAllClear = false;

  if (lines > 0) {
    const lineChips = lines * CHIPS_PER_CLEARED_LINE;
    const suppressed = Math.min(lines, input.suppressedLineMultCount ?? 0);
    const effectiveMultLines = Math.max(0, lines - suppressed);
    const lineMult = effectiveMultLines * MULT_PER_CLEARED_LINE;

    chips += lineChips;
    mult = roundMult(mult + lineMult);

    const badge =
      lineMult > 0
        ? `+${lineChips} Çip  +${lineMult} Çarpan`
        : `+${lineChips} Çip`;

    steps.push({
      kind: 'line_clear',
      label: input.skipPlacementChips
        ? '⚡ Satır Lazeri!'
        : lines === 1
          ? 'Hat Temizliği'
          : `${lines} Hat Temizliği`,
      badgeText: badge,
      chipsDelta: lineChips,
      multDelta: lineMult,
      goldDelta: 0,
      chipsAfter: chips,
      multAfter: mult,
    });

    // 3. Multi-clear bonus
    const multiBonus = getMultiClearBonusMult(lines);
    if (multiBonus > 0) {
      mult = roundMult(mult + multiBonus);
      steps.push({
        kind: 'multi_clear',
        label: `${lines}× Çoklu Temizlik!`,
        badgeText: `+${multiBonus} Çarpan`,
        chipsDelta: 0,
        multDelta: multiBonus,
        goldDelta: 0,
        chipsAfter: chips,
        multAfter: mult,
      });
    }

    // 4. Streak bonus (activates from Streak 2+)
    if (input.streak >= 2) {
      const streakMult = (input.streak - 1) * 2;
      mult = roundMult(mult + streakMult);
      steps.push({
        kind: 'streak',
        label: `Kombo Serisi ×${input.streak}`,
        badgeText: `+${streakMult} Çarpan`,
        chipsDelta: 0,
        multDelta: streakMult,
        goldDelta: 0,
        chipsAfter: chips,
        multAfter: mult,
      });
    }

    // 4b. Full Board Clear ("TAHTA TEMİZ!") celebration bonus!
    if (input.outcome.emptyCellCountAfter === GRID_SIZE * GRID_SIZE) {
      isAllClear = true;
      chips += ALL_CLEAR_BONUS_CHIPS;
      mult = roundMult(mult + ALL_CLEAR_BONUS_MULT);
      steps.push({
        kind: 'all_clear',
        label: 'TAHTA TEMİZ! ✨',
        badgeText: `+${ALL_CLEAR_BONUS_CHIPS} Çip  +${ALL_CLEAR_BONUS_MULT} Çarpan`,
        chipsDelta: ALL_CLEAR_BONUS_CHIPS,
        multDelta: ALL_CLEAR_BONUS_MULT,
        goldDelta: 0,
        chipsAfter: chips,
        multAfter: mult,
      });
    }
  }

  // 5. Owned Jokers evaluate left-to-right (including Blueprint & Echo Chamber!)
  for (let i = 0; i < input.jokers.length; i++) {
    const slotJoker = input.jokers[i];
    const resolved = resolveExecutableJoker(input.jokers, i);
    const scoreFn = resolved?.source.onScore;
    if (!resolved || !scoreFn) continue;

    const source = resolved.source;
    const trigger = scoreFn({
      outcome: input.outcome,
      streak: input.streak,
      handsRemaining: input.handsRemaining,
      gold: liveGold,
      currentChips: chips,
      currentMult: mult,
      memoryValue: nextMemory[source.id] ?? 0,
    });

    if (!trigger) continue;

    const chipsDelta = trigger.chipsDelta ?? 0;
    const multDelta = trigger.multDelta ?? 0;
    const multMultiplier = trigger.multMultiplier;
    const goldDelta = trigger.goldDelta ?? 0;

    if (chipsDelta !== 0) chips += chipsDelta;
    if (multDelta !== 0) mult = roundMult(mult + multDelta);
    if (multMultiplier !== undefined && multMultiplier !== 1) {
      mult = roundMult(mult * multMultiplier);
    }
    if (goldDelta !== 0) {
      goldEarned += goldDelta;
      liveGold += goldDelta;
    }

    const stepLabel = resolved.isMetaCopy
      ? `${slotJoker.name} → ${source.name}`
      : slotJoker.name;

    steps.push({
      kind: 'joker',
      label: stepLabel,
      badgeText: trigger.badgeText,
      chipsDelta,
      multDelta,
      multMultiplier,
      goldDelta,
      chipsAfter: chips,
      multAfter: mult,
      jokerId: slotJoker.id,
      copiedJokerId: resolved.isMetaCopy ? source.id : undefined,
      jokerSlotIndex: i,
      effectTag: source.tag,
    });
  }

  // 6. Armed "Çifte Hamle" Power Card doubles the entire accumulated Mult!
  if (input.armedDoubleMult) {
    mult = roundMult(mult * 2);
    steps.push({
      kind: 'power_double',
      label: '🔥 Çifte Hamle Gücü!',
      badgeText: '×2 Çarpan',
      chipsDelta: 0,
      multDelta: 0,
      multMultiplier: 2,
      goldDelta: 0,
      chipsAfter: chips,
      multAfter: mult,
      effectTag: 'xmult',
    });
  }

  return {
    steps,
    finalChips: chips,
    finalMult: mult,
    totalScore: Math.floor(chips * mult),
    totalGoldEarned: goldEarned,
    isAllClear,
    updatedJokerMemory: nextMemory,
    growEvents,
  };
}
