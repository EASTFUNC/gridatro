import { describe, expect, it } from 'vitest';
import {
  applyStoneGridBoss,
  buildBossOrder,
  countRemainingStones,
  getBossById,
  isBossRound,
} from '../bosses';
import { createEmptyGrid } from '../grid';
import { createPieceByShapeId } from '../pieces';
import {
  BOSS_BONUS_GOLD_REWARD,
  continueEndlessMode,
  createNewRun,
  playRunMove,
  startNextRound,
  VICTORY_ROUND,
} from '../run';
import { GRID_SIZE } from '../types';
import { getJokerById } from '../../jokers/registry';

describe('Phase 3 Boss Rounds, Victory & Endless Mode', () => {
  it('identifies every 3rd round as a Boss round and builds distinct Boss order', () => {
    expect(isBossRound(1)).toBe(false);
    expect(isBossRound(2)).toBe(false);
    expect(isBossRound(3)).toBe(true);
    expect(isBossRound(6)).toBe(true);
    expect(isBossRound(9)).toBe(true);
    expect(isBossRound(12)).toBe(true);

    const order = buildBossOrder();
    expect(new Set(order.slice(0, 3)).size).toBe(3);
  });

  it('Stone Grid Boss spawns 4 stones on distinct rows/cols and breaks them on line clear', () => {
    const grid = applyStoneGridBoss(createEmptyGrid(), 4);
    expect(countRemainingStones(grid)).toBe(4);

    // Find one stone and complete its row
    let stoneRow = -1;
    let stoneCol = -1;
    for (let r = 0; r < GRID_SIZE && stoneRow === -1; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (grid[r][c].kind === 'stone') {
          stoneRow = r;
          stoneCol = c;
          break;
        }
      }
    }
    expect(stoneRow).toBeGreaterThanOrEqual(0);

    const fillCol = stoneCol === 0 ? 1 : 0;
    for (let c = 0; c < GRID_SIZE; c++) {
      if (c !== stoneCol && c !== fillCol) {
        grid[stoneRow][c] = { kind: 'filled', color: 'cyan' };
      }
    }

    const { state: base } = createNewRun();
    const bossRun = {
      ...base,
      round: 3,
      targetScore: 1500,
      grid,
      activeBoss: getBossById('stone_grid'),
      hand: [
        createPieceByShapeId('dot_1', 'amber'),
        createPieceByShapeId('bar_2h', 'cyan'),
        createPieceByShapeId('sq_2x2', 'emerald'),
      ] as typeof base.hand,
    };

    const res = playRunMove(bossRun, 0, stoneRow, fillCol)!;
    expect(res.move.outcome.stonesBroken).toBe(1);
    expect(countRemainingStones(res.state.grid)).toBe(3);
    expect(res.state.stats.stonesBroken).toBe(1);
  });

  it('Heavy Hand Boss deals only 4+ cell pieces while Pocket Cube Joker can still break the rule', () => {
    const { state: base } = createNewRun();
    const preBossShop = {
      ...base,
      phase: 'shop' as const,
      round: 2,
      bossOrder: ['heavy_hand', 'stone_grid', 'cold_open', 'short_fuse'] as const,
      shop: {
        offers: [],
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
        upcomingBoss: getBossById('heavy_hand'),
        roundEvents: [],
      },
    };

    // Without Pocket Cube: every piece must be >= 4 cells
    const started = startNextRound(preBossShop)!;
    expect(started.enteredBoss?.id).toBe('heavy_hand');
    for (const p of started.state.hand) {
      expect(p!.cellCount).toBeGreaterThanOrEqual(4);
    }

    // With Pocket Cube and deterministic rng < 0.6: slot 3 becomes 1x1 rescue block
    const withCube = {
      ...preBossShop,
      jokers: [getJokerById('pocket_cube')],
    };
    const startedWithCube = startNextRound(withCube, () => 0.1)!;
    expect(startedWithCube.state.hand.some((p) => p?.shapeId === 'dot_1')).toBe(true);
  });

  it('Cold Open Boss suppresses base +Mult for the first 2 cleared lines but still allows Joker Mult', () => {
    const { state: base } = createNewRun();
    const grid = createEmptyGrid();
    // Prepare rows 0, 1, 2 each missing only col 7
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < GRID_SIZE - 1; c++) {
        grid[r][c] = { kind: 'filled', color: 'cobalt' };
      }
    }

    const coldRun = {
      ...base,
      round: 3,
      targetScore: 5000,
      grid,
      activeBoss: getBossById('cold_open'),
      coldLinesRemaining: 2,
      jokers: [getJokerById('row_runner')], // +4 Mult per row still works!
      hand: [
        createPieceByShapeId('dot_1', 'amber'),
        createPieceByShapeId('dot_1', 'cyan'),
        createPieceByShapeId('dot_1', 'magenta'),
      ] as typeof base.hand,
    };

    // Clear 1 (suppressed base +1 Mult, Row Runner still adds +4 -> mult = 1 + 0 + 4 = 5)
    grid[7][0] = { kind: 'filled', color: 'amber' };
    const r1 = playRunMove(coldRun, 0, 0, 7)!;
    expect(r1.move.scoreResult.finalMult).toBe(5);
    expect(r1.state.coldLinesRemaining).toBe(1);

    // Clear 2 (suppressed base +1 Mult, streak 2 gives +2, Row Runner +4 -> mult = 1 + 0 + 2 + 4 = 7)
    const r2 = playRunMove(r1.state, 1, 1, 7)!;
    expect(r2.move.scoreResult.finalMult).toBe(7);
    expect(r2.state.coldLinesRemaining).toBe(0);

    // Clear 3 (Cold Open broken! Base +1 Mult restored, streak 3 gives +4, Row Runner +4 -> mult = 1 + 1 + 4 + 4 = 10)
    const r3 = playRunMove(r2.state, 2, 2, 7)!;
    expect(r3.move.scoreResult.finalMult).toBe(10);
  });

  it('Short Fuse Boss sets hands to 4', () => {
    const { state: base } = createNewRun();
    const preShop = {
      ...base,
      phase: 'shop' as const,
      round: 2,
      bossOrder: ['short_fuse', 'stone_grid', 'heavy_hand', 'cold_open'] as const,
      shop: {
        offers: [],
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
        upcomingBoss: getBossById('short_fuse'),
        roundEvents: [],
      },
    };

    const started = startNextRound(preShop)!;
    expect(started.state.handsTotal).toBe(4);
    expect(started.state.handsRemaining).toBe(4);
  });

  it('triggers Victory on clearing Round 9 Final Boss, grants Boss bounty, and supports continuing into Endless Mode', () => {
    const { state: base } = createNewRun();
    const grid = createEmptyGrid();
    for (let c = 0; c < GRID_SIZE - 1; c++) {
      grid[0][c] = { kind: 'filled', color: 'cyan' };
    }

    const finalBossState = {
      ...base,
      round: VICTORY_ROUND,
      ante: 3,
      targetScore: 25000,
      roundScore: 24950,
      handsRemaining: 2, // 1 unused hand
      activeBoss: getBossById('stone_grid'),
      grid,
      hand: [
        createPieceByShapeId('dot_1', 'amber'),
        null,
        null,
      ] as typeof base.hand,
    };

    const won = playRunMove(finalBossState, 0, 0, 7)!;
    expect(won.move.roundCleared).toBe(true);
    expect(won.move.runWon).toBe(true);
    expect(won.state.phase).toBe('run_won');
    expect(won.state.stats.bossesDefeated).toBe(1);
    expect(won.state.shop!.lastReward.bossBonusGold).toBe(BOSS_BONUS_GOLD_REWARD);

    // Continue into Endless Mode -> opens Round 9 Shop with endlessMode = true
    const endlessShop = continueEndlessMode(won.state)!;
    expect(endlessShop.phase).toBe('shop');
    expect(endlessShop.endlessMode).toBe(true);

    // Start Round 10 in Endless Mode
    const round10 = startNextRound(endlessShop)!;
    expect(round10.state.phase).toBe('playing');
    expect(round10.state.round).toBe(10);
    expect(round10.state.endlessMode).toBe(true);
    expect(round10.state.targetScore).toBeGreaterThan(25000);
  });
});
