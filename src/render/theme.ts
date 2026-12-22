import { type BlockColorId } from '../core/types';

export interface BlockPalette {
  readonly base: string;
  readonly light: string;
  readonly dark: string;
  readonly glow: string;
  readonly border: string;
  readonly spec: string;
}

/**
 * Punchy, saturated vintage casino-arcade tile palette.
 * High-contrast fills paired with dark ink outlines & sturdy 3D bevels.
 */
export const BLOCK_PALETTES: Record<BlockColorId | 'stone', BlockPalette> = {
  cyan: {
    base: '#19bdd6',
    light: '#64e5f7',
    dark: '#0c778f',
    glow: 'rgba(100, 229, 247, 0.72)',
    border: '#b8f6ff',
    spec: 'rgba(255, 255, 255, 0.5)',
  },
  magenta: {
    base: '#fe4c40', // Signature Balatro Red
    light: '#ff8075',
    dark: '#b32420',
    glow: 'rgba(254, 76, 64, 0.75)',
    border: '#ffc2bc',
    spec: 'rgba(255, 255, 255, 0.45)',
  },
  amber: {
    base: '#f5a623', // Signature Balatro Gold
    light: '#ffd56b',
    dark: '#ad6809',
    glow: 'rgba(245, 166, 35, 0.75)',
    border: '#ffebb3',
    spec: 'rgba(255, 255, 255, 0.5)',
  },
  emerald: {
    base: '#28c274',
    light: '#6ae8a6',
    dark: '#147a46',
    glow: 'rgba(40, 194, 116, 0.7)',
    border: '#b4f7d3',
    spec: 'rgba(255, 255, 255, 0.45)',
  },
  violet: {
    base: '#9b5cff',
    light: '#c79eff',
    dark: '#5f29bd',
    glow: 'rgba(155, 92, 255, 0.72)',
    border: '#e2ccff',
    spec: 'rgba(255, 255, 255, 0.45)',
  },
  coral: {
    base: '#ff7b29',
    light: '#ffb075',
    dark: '#b54608',
    glow: 'rgba(255, 123, 41, 0.72)',
    border: '#ffd6b8',
    spec: 'rgba(255, 255, 255, 0.48)',
  },
  cobalt: {
    base: '#0093ff', // Signature Balatro Chips Blue
    light: '#5cc2ff',
    dark: '#0056a8',
    glow: 'rgba(0, 147, 255, 0.75)',
    border: '#b5e3ff',
    spec: 'rgba(255, 255, 255, 0.48)',
  },
  lime: {
    base: '#8ed929',
    light: '#c3f567',
    dark: '#51870c',
    glow: 'rgba(142, 217, 41, 0.7)',
    border: '#e0fab0',
    spec: 'rgba(255, 255, 255, 0.46)',
  },
  stone: {
    base: '#596375',
    light: '#818da1',
    dark: '#2c3340',
    glow: 'rgba(148, 163, 184, 0.4)',
    border: '#b5bfcf',
    spec: 'rgba(241, 245, 249, 0.3)',
  },
};

export const BOARD_THEME = {
  chassisOuter: '#2b313d',
  chassisShadow: 'rgba(6, 10, 14, 0.56)',
  chassisInk: '#0e1118',
  wellBg: '#161b24',
  inlayCream: '#d8ceb8',
  inlayStreak: '#f5a623',
  inlayBoss: '#fe4c40',
  cellEmptyBg: '#1e2532',
  cellEmptyAltBg: '#222a38',
  cellEmptyShadow: 'rgba(7, 10, 16, 0.55)',
  cellEmptyBorder: 'rgba(255, 255, 255, 0.05)',
  trayDockBg: '#252b36',
  traySlotBg: '#171c25',
  traySlotBorder: '#0f1219',
  traySlotActiveBorder: '#f5a623',
} as const;
