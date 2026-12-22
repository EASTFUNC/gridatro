import { describe, expect, it } from 'vitest';
import {
  BASE_REROLL_COST,
  BASE_ROUND_GOLD_REWARD,
  buyShopJoker,
  buyShopPower,
  computeInterestGold,
  computeNextStreak,
  createNewRun,
  discardCurrentHand,
  MAX_INTEREST_GOLD,
  MAX_JOKERS,
  playRunMove,
  previewTriggeredJokerSlots,
  reorderOwnedJoker,
  rerollShop,
  sellOwnedJoker,
  startNextRound,
  STREAK_GRACE_MOVES,
  usePowerCard,
} from '../run';
import { createEmptyGrid } from '../grid';
import { createPieceByShapeId } from '../pieces';
import { getPowerCardById, MAX_POWER_CARDS } from '../powers';
import { getJokerById, getJokerSellValue } from '../../jokers/registry';
import { GRID_SIZE } from '../types';

describe('Run Progression, Interest, 3-Move Combo Grace, Power Cards & Stakes', () => {
  it('calculates Balatro Interest accurately (+$1 per $5 held, capped at +$5)', () => {
    expect(computeInterestGold(0)).toBe(0);
    expect(computeInterestGold(4)).toBe(0);
    expect(computeInterestGold(5)).toBe(1);
    expect(computeInterestGold(14)).toBe(2);
    expect(computeInterestGold(25)).toBe(MAX_INTEREST_GOLD);
    expect(computeInterestGold(99)).toBe(MAX_INTEREST_GOLD);
  });

  it('maintains authentic Block Blast 3-move combo grace window across setup moves', () => {
    // Clearing a line starts Streak 1 with 3 grace dots
    const s1 = computeNextStreak(0, 0, 1);
    expect(s1).toEqual({ nextStreak: 1, nextGrace: STREAK_GRACE_MOVES });

    // Non-clear setup move 1 -> streak preserved, grace 3 -> 2
    const m1 = computeNextStreak(s1.nextStreak, s1.nextGrace, 0);
    expect(m1).toEqual({ nextStreak: 1, nextGrace: 2 });

    // Non-clear setup move 2 -> streak preserved, grace 2 -> 1
    const m2 = computeNextStreak(m1.nextStreak, m1.nextGrace, 0);
    expect(m2).toEqual({ nextStreak: 1, nextGrace: 1 });

    // Clearing on move 3 keeps & increments streak to 2 and resets grace to 3!
    const s2 = computeNextStreak(m2.nextStreak, m2.nextGrace, 1);
    expect(s2).toEqual({ nextStreak: 2, nextGrace: STREAK_GRACE_MOVES });

    // Failing to clear on the 3rd grace move resets streak to 0
    const broken = computeNextStreak(m2.nextStreak, m2.nextGrace, 0);
    expect(broken).toEqual({ nextStreak: 0, nextGrace: 0 });
  });

  it('clears a round, awards base + unused hands + interest, grows Golden Egg, and handles Glass Cannon risk', () => {
    const { state: base } = createNewRun(Math.random, 'classic');
    const grid = createEmptyGrid();
    for (let c = 0; c < GRID_SIZE; c++) {
      if (c !== 0) grid[0][c] = { kind: 'filled', color: 'cyan' };
    }
    for (let r = 0; r < GRID_SIZE; r++) {
      if (r !== 0) grid[r][0] = { kind: 'filled', color: 'cobalt' };
    }

    const prepared = {
      ...base,
      grid,
      gold: 15, // Earns +$3 interest!
      handsRemaining: 4, // 3 unused hands
      jokers: [getJokerById('golden_egg'), getJokerById('glass_cannon')],
      hand: [
        createPieceByShapeId('dot_1', 'amber'),
        createPieceByShapeId('bar_2h', 'cyan'),
        createPieceByShapeId('sq_2x2', 'emerald'),
      ] as typeof base.hand,
    };

    // Deterministic RNG = 0.05 (< 0.2 -> Glass Cannon shatters!)
    const res = playRunMove(prepared, 0, 0, 0, () => 0.05)!;
    expect(res.move.roundCleared).toBe(true);
    expect(res.state.phase).toBe('shop');

    const expectedReward = BASE_ROUND_GOLD_REWARD + 3 + 3; // 4 base + 3 hands + 3 interest = 10
    expect(res.state.shop!.lastReward.interestGold).toBe(3);
    expect(res.state.shop!.lastReward.totalGold).toBe(expectedReward);
    expect(res.state.gold).toBe(15 + expectedReward);

    // Golden Egg grew +$3 sell value (base $2 + $3 = $5), Glass Cannon shattered!
    expect(res.state.jokers.map((j) => j.id)).toEqual(['golden_egg']);
    expect(
      getJokerSellValue(getJokerById('golden_egg'), res.state.jokerMemory)
    ).toBe(5);
    expect(res.state.shop!.roundEvents.length).toBe(2);
  });

  it('supports Clutch Hand Discard without killing the player when Discards remain', () => {
    const { state: base } = createNewRun(Math.random, 'classic');
    const grid = createEmptyGrid();
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if ((r + c) % 2 === 0) {
          grid[r][c] = { kind: 'filled', color: 'cobalt' };
        }
      }
    }

    const tightState = {
      ...base,
      grid,
      discardsRemaining: 1,
      hand: [
        createPieceByShapeId('dot_1', 'amber'),
        createPieceByShapeId('sq_3x3', 'coral'),
        null,
      ] as typeof base.hand,
    };

    const afterPlace = playRunMove(tightState, 0, 0, 1)!;
    expect(afterPlace.state.phase).toBe('playing');
    expect(afterPlace.state.stuckCanDiscard).toBe(true);

    const afterDiscard = discardCurrentHand(afterPlace.state)!;
    expect(afterDiscard.state.discardsRemaining).toBe(0);
    expect(afterDiscard.state.handsRemaining).toBe(tightState.handsRemaining);
  });

  it('supports buying Jokers, buying Power Cards (max 2), Collector X scaling, reordering, selling & rerolling', () => {
    const { state: base } = createNewRun(Math.random, 'classic');
    const shopState = {
      ...base,
      phase: 'shop' as const,
      gold: 40,
      jokers: [getJokerById('collector_x')],
      shop: {
        offers: [
          { joker: getJokerById('columnist'), price: 4, sold: false },
          { joker: getJokerById('twin_spark'), price: 7, sold: false },
          { joker: getJokerById('open_sky'), price: 5, sold: false },
        ],
        powers: [
          { power: getPowerCardById('bomb_3x3'), price: 3, sold: false },
          { power: getPowerCardById('double_mult'), price: 4, sold: false },
        ],
        rerollCost: BASE_REROLL_COST,
        lastReward: {
          baseGold: 4,
          unusedHands: 2,
          handsBonusGold: 2,
          interestGold: 0,
          bossBonusGold: 0,
          totalGold: 6,
        },
        upcomingBoss: null,
        roundEvents: [],
      },
    };

    // Buy Joker -> Collector X scales 0 -> 1
    const afterBuy = buyShopJoker(shopState, 0)!;
    expect(afterBuy.jokers.map((j) => j.id)).toEqual(['collector_x', 'columnist']);
    expect(afterBuy.jokerMemory.collector_x).toBe(1);

    // Buy Power Card 1 -> added to powers & Collector X scales 1 -> 2
    const afterPow1 = buyShopPower(afterBuy, 0)!;
    expect(afterPow1.powers.map((p) => p.id)).toEqual(['bomb_3x3']);
    expect(afterPow1.jokerMemory.collector_x).toBe(2);

    // Buy Power Card 2 -> max 2 slots filled
    const afterPow2 = buyShopPower(afterPow1, 1)!;
    expect(afterPow2.powers).toHaveLength(MAX_POWER_CARDS);

    // Reroll -> Collector X scales & reroll cost rises
    const rerolled = rerollShop(afterPow2)!;
    expect(rerolled.jokerMemory.collector_x).toBe(4);
    expect(rerolled.shop!.rerollCost).toBe(BASE_REROLL_COST + 1);
    // Cannot buy a 3rd power when 2 slots are full
    expect(buyShopPower(rerolled, 0)).toBeNull();

    // Reorder & Sell
    const reordered = reorderOwnedJoker(rerolled, 0, 1)!;
    expect(reordered.jokers.map((j) => j.id)).toEqual(['columnist', 'collector_x']);
    const sold = sellOwnedJoker(reordered, 0)!;
    expect(sold.refund).toBe(getJokerSellValue(getJokerById('columnist')));

    // Start Round 2 -> carried powers persist!
    const next = startNextRound(sold.state)!;
    expect(next.state.phase).toBe('playing');
    expect(next.state.round).toBe(2);
    expect(next.state.powers).toHaveLength(MAX_POWER_CARDS);
  });

  it('executes all 4 Tactical Power Cards cleanly (Bomb, Row Laser, Golden 1x1, Double Mult)', () => {
    const { state: base } = createNewRun(Math.random, 'classic');

    // 1. Bomb 3x3 clears tiles + stones and grants 20 pts per tile
    const bombGrid = createEmptyGrid();
    bombGrid[3][3] = { kind: 'stone' };
    bombGrid[3][4] = { kind: 'filled', color: 'cyan' };
    const bombState = {
      ...base,
      grid: bombGrid,
      powers: [getPowerCardById('bomb_3x3')],
    };
    const bombRes = usePowerCard(bombState, 0, { row: 3, col: 3 })!;
    expect(bombRes.stonesBroken).toBe(1);
    expect(bombRes.instantPoints).toBe(40);
    expect(bombRes.state.roundScore).toBe(40);
    expect(bombRes.state.powers).toHaveLength(0);

    // 2. Row Laser vaporizes a row and runs Balatro scoring + Row Runner Joker!
    const laserGrid = createEmptyGrid();
    laserGrid[2][0] = { kind: 'filled', color: 'emerald' };
    laserGrid[7][7] = { kind: 'filled', color: 'amber' };
    const laserState = {
      ...base,
      grid: laserGrid,
      jokers: [getJokerById('row_runner')],
      powers: [getPowerCardById('row_laser')],
    };
    const laserRes = usePowerCard(laserState, 0, { row: 2, col: 0 })!;
    expect(laserRes.scoreResult).not.toBeNull();
    // 85 Chips * (1 + 1 line + 4 row_runner) = 85 * 6 = 510!
    expect(laserRes.scoreResult!.totalScore).toBe(510);
    expect(laserRes.state.streak).toBe(1);
    expect(laserRes.state.streakGraceLeft).toBe(STREAK_GRACE_MOVES);

    // 3. Golden 1x1 injects a rescue 1x1 block into an empty or largest hand slot
    const dotState = {
      ...base,
      powers: [getPowerCardById('golden_dot')],
      hand: [
        createPieceByShapeId('sq_3x3'),
        null,
        createPieceByShapeId('bar_4h'),
      ] as typeof base.hand,
    };
    const dotRes = usePowerCard(dotState, 0)!;
    expect(dotRes.targetSlotIndex).toBe(1);
    expect(dotRes.state.hand[1]?.shapeId).toBe('dot_1');

    // 4. Double Mult arms armedDoubleMult and doubles the next move's Mult, then resets
    const dblState = {
      ...base,
      powers: [getPowerCardById('double_mult')],
      hand: [
        createPieceByShapeId('dot_1'),
        createPieceByShapeId('bar_2h'),
        createPieceByShapeId('sq_2x2'),
      ] as typeof base.hand,
    };
    const armed = usePowerCard(dblState, 0)!;
    expect(armed.state.armedDoubleMult).toBe(true);
    const afterPlace = playRunMove(armed.state, 0, 4, 4)!;
    expect(afterPlace.move.scoreResult.finalMult).toBe(2); // 1 * 2
    expect(afterPlace.state.armedDoubleMult).toBe(false);
  });

  it('enforces max 5 Joker slots and configures all 3 Difficulty Stakes', () => {
    const classic = createNewRun(Math.random, 'classic').state;
    const gold = createNewRun(Math.random, 'gold').state;
    const crimson = createNewRun(Math.random, 'crimson').state;

    expect(classic.handsTotal).toBe(5);
    expect(classic.discardsTotal).toBe(2);
    expect(gold.targetScore).toBeGreaterThan(classic.targetScore);
    expect(crimson.targetScore).toBeGreaterThan(gold.targetScore);
    expect(crimson.handsTotal).toBe(4);

    const fiveJokers = [
      getJokerById('columnist'),
      getJokerById('row_runner'),
      getJokerById('open_sky'),
      getJokerById('heavyweight'),
      getJokerById('hot_streak'),
    ];
    expect(fiveJokers).toHaveLength(MAX_JOKERS);

    const fullShop = {
      ...classic,
      phase: 'shop' as const,
      gold: 50,
      jokers: fiveJokers,
      shop: {
        offers: [{ joker: getJokerById('twin_spark'), price: 7, sold: false }],
        powers: [],
        rerollCost: 3,
        lastReward: {
          baseGold: 4,
          unusedHands: 0,
          handsBonusGold: 0,
          interestGold: 0,
          bossBonusGold: 0,
          totalGold: 4,
        },
        upcomingBoss: null,
        roundEvents: [],
      },
    };
    expect(buyShopJoker(fullShop, 0)).toBeNull();
  });

  it('ends run with out_of_hands when the final hand finishes below targetScore', () => {
    const { state: base } = createNewRun();
    const lastPieceState = {
      ...base,
      handsRemaining: 1,
      roundScore: 100,
      targetScore: 400,
      hand: [null, null, createPieceByShapeId('dot_1', 'amber')] as typeof base.hand,
    };

    const res = playRunMove(lastPieceState, 2, 4, 4)!;
    expect(res.move.roundLost).toBe(true);
    expect(res.state.phase).toBe('game_over');
    expect(res.state.loseReason).toBe('out_of_hands');
  });

  it('previews exactly which owned Joker slots will trigger before dropping a piece', () => {
    const { state: base } = createNewRun();
    const stateWithJokers = {
      ...base,
      jokers: [
        getJokerById('corner_broker'),
        getJokerById('heavyweight'),
        getJokerById('open_sky'),
      ],
    };

    const dot = createPieceByShapeId('dot_1', 'amber');
    const cornerPreview = previewTriggeredJokerSlots(stateWithJokers, dot, 0, 0);
    expect(cornerPreview.sort()).toEqual([0, 2]);

    const centerPreview = previewTriggeredJokerSlots(stateWithJokers, dot, 3, 3);
    expect(centerPreview).toEqual([2]);
  });
});
