import { describe, expect, it } from 'vitest';
import { applyPlacement, createEmptyGrid } from '../grid';
import { createPieceByShapeId } from '../pieces';
import { getTargetScoreForRound, ROUND_TARGET_TABLE } from '../run';
import { evaluateMoveScore } from '../scoring';
import { GRID_SIZE } from '../types';
import { getJokerById } from '../../jokers/registry';
import { type JokerMemoryMap } from '../../jokers/types';

function simulateSingleLineClear(
  jokerIds: readonly string[],
  streak: number,
  handsRemaining: number,
  gold = 10,
  jokerMemory: JokerMemoryMap = {},
  armedDoubleMult = false
): number {
  const grid = createEmptyGrid();
  for (let c = 0; c < GRID_SIZE - 1; c++) {
    grid[3][c] = { kind: 'filled', color: 'cyan' };
  }
  grid[7][7] = { kind: 'filled', color: 'amber' };
  const outcome = applyPlacement(grid, createPieceByShapeId('dot_1'), 3, 7);
  return evaluateMoveScore({
    outcome,
    streak,
    handsRemaining,
    gold,
    jokers: jokerIds.map(getJokerById),
    jokerMemory,
    armedDoubleMult,
  }).totalScore;
}

function simulateDoubleLineClear(
  jokerIds: readonly string[],
  streak: number,
  handsRemaining: number,
  gold = 10,
  jokerMemory: JokerMemoryMap = {},
  armedDoubleMult = false
): number {
  const grid = createEmptyGrid();
  for (let c = 0; c < GRID_SIZE; c++) {
    if (c !== 4) grid[4][c] = { kind: 'filled', color: 'cyan' };
  }
  for (let r = 0; r < GRID_SIZE; r++) {
    if (r !== 4) grid[r][4] = { kind: 'filled', color: 'magenta' };
  }
  grid[7][7] = { kind: 'filled', color: 'amber' };
  const outcome = applyPlacement(grid, createPieceByShapeId('dot_1'), 4, 4);
  return evaluateMoveScore({
    outcome,
    streak,
    handsRemaining,
    gold,
    jokers: jokerIds.map(getJokerById),
    jokerMemory,
    armedDoubleMult,
  }).totalScore;
}

describe('Score Curve, Archetype Synergies & Stake Balance', () => {
  it('has a strictly increasing target curve across Rounds 1..15 and across all 3 Stakes', () => {
    for (let r = 1; r < 15; r++) {
      expect(getTargetScoreForRound(r + 1, 'classic')).toBeGreaterThan(
        getTargetScoreForRound(r, 'classic')
      );
      expect(getTargetScoreForRound(r, 'gold')).toBeGreaterThan(
        getTargetScoreForRound(r, 'classic')
      );
      expect(getTargetScoreForRound(r, 'crimson')).toBeGreaterThan(
        getTargetScoreForRound(r, 'gold')
      );
    }
    expect(ROUND_TARGET_TABLE).toHaveLength(9);
  });

  it('makes Round 1 welcoming with 2 line clears while rejecting pure zero-clear spam', () => {
    const r1Target = getTargetScoreForRound(1, 'classic');
    expect(15 * 20).toBeLessThan(r1Target);

    const single = simulateSingleLineClear([], 1, 4, 4);
    expect(single * 2 + 13 * 15).toBeGreaterThanOrEqual(r1Target);
  });

  it('makes Round 6 Boss (6.800) achievable with mid-game Scaling / Synergy build', () => {
    const r6Target = getTargetScoreForRound(6, 'classic');
    const midBuild = ['open_sky', 'growth_ember', 'cross_master'];
    const mem = { growth_ember: 8 };

    const doubleClear = simulateDoubleLineClear(midBuild, 2, 3, 12, mem);
    const singleClear = simulateSingleLineClear(midBuild, 1, 4, 12, mem);
    expect(doubleClear * 2 + singleClear * 2).toBeGreaterThanOrEqual(r6Target);
  });

  it('makes Round 9 Final Boss (25.000) thrillingly beatable with Scaling + Blueprint / xMult synergy', () => {
    const r9Target = getTargetScoreForRound(9, 'classic');
    const lateBuild = [
      'cross_master',
      'growth_ember',
      'blueprint',
      'twin_spark',
      'echo_chamber',
    ];
    const mem = { growth_ember: 14 };

    const doubleS2 = simulateDoubleLineClear(lateBuild, 2, 3, 15, mem);
    expect(doubleS2 * 2).toBeGreaterThanOrEqual(r9Target);

    // 0-Joker baseline still cannot brute-force Round 9
    const zeroJokerDouble = simulateDoubleLineClear([], 2, 3, 0);
    expect(zeroJokerDouble * 4).toBeLessThan(r9Target);
  });
});
