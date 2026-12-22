import { type Grid, type Piece, type PlacementOutcome } from '../core/types';

export type JokerRarity = 'common' | 'uncommon' | 'rare';

export type JokerEffectTag = 'chips' | 'mult' | 'xmult' | 'gold' | 'utility';

/**
 * Persistent numeric counters per Joker ID across a Run
 * (e.g., Growth Ember's accumulated +Mult, Collector's xMult stacks, Golden Egg's bonus sell value).
 */
export type JokerMemoryMap = Readonly<Record<string, number>>;

export interface JokerScoreContext {
  readonly outcome: PlacementOutcome;
  readonly streak: number;
  readonly handsRemaining: number;
  readonly gold: number;
  readonly currentChips: number;
  readonly currentMult: number;
  /** Persistent scaling counter for this Joker instance (default 0) */
  readonly memoryValue: number;
}

export interface JokerTriggerResult {
  readonly chipsDelta?: number;
  readonly multDelta?: number;
  readonly multMultiplier?: number;
  readonly goldDelta?: number;
  readonly badgeText: string;
}

export interface JokerHandStartContext {
  readonly hand: [Piece, Piece, Piece];
  readonly grid: Grid;
  readonly rng: () => number;
}

export interface JokerHandStartResult {
  readonly hand: [Piece, Piece, Piece];
  readonly badgeText: string;
}

export interface JokerDefinition {
  readonly id: string;
  readonly name: string;
  readonly shortDesc: string;
  readonly rarity: JokerRarity;
  readonly cost: number;
  readonly icon: string;
  readonly accentColor: string;
  readonly tag: JokerEffectTag;
  /** Special meta-joker roles handled cleanly by the scoring engine */
  readonly metaRole?: 'copy_right' | 'retrigger_first';
  /** Fragile glass joker chance to shatter at round end (e.g. 0.2 = 1/5) */
  readonly shatterChanceOnRoundEnd?: number;
  /** Extra sell value accumulated at the end of every round (e.g. Golden Egg +$3) */
  readonly sellGrowthPerRound?: number;
  /** Optional dynamic corner pip showing live scaling progress (e.g. "+12M", "×2.0", "$10") */
  readonly getLivePip?: (memoryValue: number) => string;
  /** Optional live description suffix showing accumulated scaling */
  readonly getLiveDesc?: (memoryValue: number) => string;
  readonly onScore?: (ctx: JokerScoreContext) => JokerTriggerResult | null;
  readonly onHandStart?: (
    ctx: JokerHandStartContext
  ) => JokerHandStartResult | null;
  /** Called after a placement to update permanent scaling memory (e.g. +1 Mult per line cleared) */
  readonly onMoveGrow?: (
    outcome: PlacementOutcome,
    currentMemory: number
  ) => { readonly nextMemory: number; readonly growText: string } | null;
  /** Called on shop buy or reroll to update permanent scaling memory */
  readonly onShopActionGrow?: (
    currentMemory: number
  ) => { readonly nextMemory: number; readonly growText: string } | null;
}
