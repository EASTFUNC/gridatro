import { describe, expect, it } from 'vitest';
import { applyPlacement, createEmptyGrid } from '../grid';
import { createPieceByShapeId } from '../pieces';
import {
  ALL_CLEAR_BONUS_CHIPS,
  ALL_CLEAR_BONUS_MULT,
  CHIPS_PER_CLEARED_LINE,
  evaluateMoveScore,
} from '../scoring';
import { GRID_SIZE } from '../types';
import { getJokerById, JOKER_REGISTRY } from '../../jokers/registry';

describe('Balatro Scoring Engine & All 18 Jokers', () => {
  it('registers 18 unique build-defining Jokers', () => {
    expect(JOKER_REGISTRY.length).toBe(18);
    const ids = new Set(JOKER_REGISTRY.map((j) => j.id));
    expect(ids.size).toBe(18);
  });

  it('computes base Chips x Mult with Multi-Clear, Streak, All Clear, and Double Mult Power', () => {
    const grid = createEmptyGrid();
    for (let c = 0; c < GRID_SIZE; c++) {
      if (c !== 4) grid[3][c] = { kind: 'filled', color: 'cyan' };
    }
    for (let r = 0; r < GRID_SIZE; r++) {
      if (r !== 3) grid[r][4] = { kind: 'filled', color: 'magenta' };
    }
    // Keep one stray block at (0,0) so this test checks non-All-Clear base scoring first
    grid[0][0] = { kind: 'filled', color: 'cobalt' };

    const dot = createPieceByShapeId('dot_1', 'amber');
    const outcome = applyPlacement(grid, dot, 3, 4);

    const baseRes = evaluateMoveScore({
      outcome,
      streak: 3,
      handsRemaining: 5,
      gold: 0,
      jokers: [],
    });
    // Placement 5 + 2 * 85 = 175 Chips; Mult: 1 + 2 (lines) + 2 (multi) + 4 (streak 3) = 9
    expect(baseRes.isAllClear).toBe(false);
    expect(baseRes.finalChips).toBe(5 + 2 * CHIPS_PER_CLEARED_LINE);
    expect(baseRes.finalMult).toBe(9);

    // Armed Double Mult Power doubles total Mult!
    const doubledRes = evaluateMoveScore({
      outcome,
      streak: 3,
      handsRemaining: 5,
      gold: 0,
      jokers: [],
      armedDoubleMult: true,
    });
    expect(doubledRes.finalMult).toBe(18);

    // Without stray block -> TAHTA TEMİZ! (All Clear bonus +250 Chips, +3 Mult)
    grid[0][0] = { kind: 'empty' };
    const allClearOutcome = applyPlacement(grid, dot, 3, 4);
    const allClearRes = evaluateMoveScore({
      outcome: allClearOutcome,
      streak: 3,
      handsRemaining: 5,
      gold: 0,
      jokers: [],
    });
    expect(allClearRes.isAllClear).toBe(true);
    expect(allClearRes.finalChips).toBe(
      5 + 2 * CHIPS_PER_CLEARED_LINE + ALL_CLEAR_BONUS_CHIPS
    );
    expect(allClearRes.finalMult).toBe(9 + ALL_CLEAR_BONUS_MULT);
  });

  it('executes Blueprint (copy right) and Echo Chamber (retrigger slot 0) safely', () => {
    const grid = createEmptyGrid();
    for (let c = 0; c < GRID_SIZE; c++) {
      if (c !== 2) grid[2][c] = { kind: 'filled', color: 'cobalt' };
    }
    for (let r = 0; r < GRID_SIZE; r++) {
      if (r !== 2) grid[r][2] = { kind: 'filled', color: 'emerald' };
    }
    grid[7][7] = { kind: 'filled', color: 'amber' };
    const outcome = applyPlacement(grid, createPieceByShapeId('dot_1'), 2, 2);

    // [Columnist (+4M), Blueprint -> copies Twin Spark (x2), Twin Spark (x2), Echo Chamber -> retriggers Slot 0 (+4M)]
    const result = evaluateMoveScore({
      outcome,
      streak: 1,
      handsRemaining: 4,
      gold: 0,
      jokers: [
        getJokerById('columnist'),
        getJokerById('blueprint'),
        getJokerById('twin_spark'),
        getJokerById('echo_chamber'),
      ],
    });

    // Base mult = 1 + 2 (lines) + 2 (multi) = 5
    // Slot 0 Columnist: 5 + 4 = 9
    // Slot 1 Blueprint (Twin Spark): 9 * 2 = 18
    // Slot 2 Twin Spark: 18 * 2 = 36
    // Slot 3 Echo Chamber (Columnist): 36 + 4 = 40
    expect(result.finalMult).toBe(40);
  });

  it('grows Growth Ember permanently per cleared line and triggers Collector X from memory', () => {
    const grid = createEmptyGrid();
    for (let c = 0; c < GRID_SIZE - 1; c++) {
      grid[0][c] = { kind: 'filled', color: 'cyan' };
    }
    grid[7][7] = { kind: 'filled', color: 'amber' };
    const outcome = applyPlacement(grid, createPieceByShapeId('dot_1'), 0, 7);

    const result = evaluateMoveScore({
      outcome,
      streak: 1,
      handsRemaining: 4,
      gold: 0,
      jokers: [getJokerById('growth_ember'), getJokerById('collector_x')],
      jokerMemory: { growth_ember: 5, collector_x: 4 }, // Collector 1 + 4*0.25 = x2.0
    });

    // Growth Ember grows 5 -> 6 on this 1-line clear and scores +6 Mult immediately!
    expect(result.updatedJokerMemory.growth_ember).toBe(6);
    expect(result.growEvents).toHaveLength(1);
    // Base mult 1 + 1 = 2 -> +6 (Growth Ember) = 8 -> *2 (Collector) = 16
    expect(result.finalMult).toBe(16);
  });

  it('triggers Cross Master, Daredevil (packed board), Glass Cannon & core Jokers properly', () => {
    const grid = createEmptyGrid();
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 7; c++) {
        grid[r][c] = { kind: 'filled', color: 'violet' };
      }
    }
    grid[0][7] = { kind: 'filled', color: 'cyan' };
    grid[6][0] = { kind: 'filled', color: 'cyan' };
    grid[7][0] = { kind: 'filled', color: 'cyan' };
    for (let c = 1; c <= 5; c++) {
      grid[6][c] = { kind: 'filled', color: 'emerald' };
    }
    grid[0][0] = { kind: 'empty' };

    const outcome = applyPlacement(grid, createPieceByShapeId('dot_1'), 0, 0);
    expect(outcome.clearedRows).toEqual([0]);
    expect(outcome.clearedCols).toEqual([0]);
    expect(outcome.emptyCellCountAfter).toBe(29);

    const res = evaluateMoveScore({
      outcome,
      streak: 1,
      handsRemaining: 4,
      gold: 0,
      jokers: [
        getJokerById('cross_master'), // +120C, +8M
        getJokerById('daredevil'),    // x1.8
        getJokerById('glass_cannon'), // x2.2
      ],
    });

    // Chips: 5 + 2*85 + 120 = 295
    expect(res.finalChips).toBe(295);
    // Mult: (1 + 2 + 2 + 8) * 1.8 * 2.2 = 13 * 1.8 = 23.4 * 2.2 = 51.48
    expect(res.finalMult).toBe(51.48);
  });

  it('triggers Open Sky, Heavyweight, Corner Broker, Bullion Mult, Hot Streak, Row Runner, Last Stand & Pocket Cube', () => {
    const grid = createEmptyGrid();
    grid[0][5] = { kind: 'filled', color: 'cyan' };
    grid[0][6] = { kind: 'filled', color: 'cyan' };
    grid[0][7] = { kind: 'filled', color: 'cyan' };
    grid[7][7] = { kind: 'filled', color: 'amber' };

    const bar5 = createPieceByShapeId('bar_5h', 'magenta');
    const outcome = applyPlacement(grid, bar5, 0, 0);

    const result = evaluateMoveScore({
      outcome,
      streak: 2,
      handsRemaining: 2,
      gold: 8,
      jokers: [
        getJokerById('open_sky'),      // +55 Chips
        getJokerById('heavyweight'),   // +65 Chips, +3 Mult
        getJokerById('row_runner'),    // +4 Mult
        getJokerById('hot_streak'),    // +6 Mult
        getJokerById('corner_broker'), // +$2 -> liveGold 10
        getJokerById('bullion_mult'),  // +4 Mult
        getJokerById('last_stand'),    // x1.75
      ],
    });

    // Chips: 25 + 85 + 55 + 65 = 230
    expect(result.finalChips).toBe(230);
    // Mult: (1 + 1 + 2 + 3 + 4 + 6 + 4) * 1.75 = 21 * 1.75 = 36.75
    expect(result.finalMult).toBe(36.75);
    expect(result.totalGoldEarned).toBe(2);

    const dotOutcome = applyPlacement(
      createEmptyGrid(),
      createPieceByShapeId('dot_1'),
      4,
      4
    );
    const cubeScore = evaluateMoveScore({
      outcome: dotOutcome,
      streak: 0,
      handsRemaining: 5,
      gold: 0,
      jokers: [getJokerById('pocket_cube')],
    });
    expect(cubeScore.finalChips).toBe(40); // 5 + 35
  });
});
