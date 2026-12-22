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
 * Handcrafted tabletop-arcade tile palette: rich enameled wood/bakelite colors
 * paired with warm ink outlines and solid 3D bevels (zero generic neon glare).
 */
export const BLOCK_PALETTES: Record<BlockColorId | 'stone', BlockPalette> = {
  cyan: {
    base: '#1ea8bf',
    light: '#68d9e8',
    dark: '#0e6678',
    glow: 'rgba(104, 217, 232, 0.72)',
    border: '#c2f3fa',
    spec: 'rgba(255, 255, 255, 0.45)',
  },
  magenta: {
    base: '#e8483c', // Vermilion Red
    light: '#ff8075',
    dark: '#9c201b',
    glow: 'rgba(232, 72, 60, 0.75)',
    border: '#ffc7c2',
    spec: 'rgba(255, 255, 255, 0.42)',
  },
  amber: {
    base: '#eba021', // Brass Gold
    light: '#ffd46e',
    dark: '#9c5f08',
    glow: 'rgba(235, 160, 33, 0.75)',
    border: '#ffecb8',
    spec: 'rgba(255, 255, 255, 0.48)',
  },
  emerald: {
    base: '#2ab36b',
    light: '#6ee0a0',
    dark: '#146e3f',
    glow: 'rgba(42, 179, 107, 0.7)',
    border: '#baf5d3',
    spec: 'rgba(255, 255, 255, 0.42)',
  },
  violet: {
    base: '#8d55e8',
    light: '#be98ff',
    dark: '#52269e',
    glow: 'rgba(141, 85, 232, 0.72)',
    border: '#e2d0ff',
    spec: 'rgba(255, 255, 255, 0.42)',
  },
  coral: {
    base: '#f07126',
    light: '#ffad73',
    dark: '#a13e08',
    glow: 'rgba(240, 113, 38, 0.72)',
    border: '#ffd6b8',
    spec: 'rgba(255, 255, 255, 0.45)',
  },
  cobalt: {
    base: '#1782e6', // Enamel Chips Blue
    light: '#64b8ff',
    dark: '#0b4e94',
    glow: 'rgba(23, 130, 230, 0.75)',
    border: '#bce2ff',
    spec: 'rgba(255, 255, 255, 0.46)',
  },
  lime: {
    base: '#84c926',
    light: '#bce866',
    dark: '#4a7a0c',
    glow: 'rgba(132, 201, 38, 0.7)',
    border: '#dff5b0',
    spec: 'rgba(255, 255, 255, 0.44)',
  },
  stone: {
    base: '#5d626b',
    light: '#868d99',
    dark: '#2e3138',
    glow: 'rgba(150, 158, 170, 0.4)',
    border: '#b8bec9',
    spec: 'rgba(241, 245, 249, 0.28)',
  },
};

export const BOARD_THEME = {
  // Warm espresso-walnut wood & matte charcoal tabletop board
  chassisOuter: '#2d2824',
  chassisHi: '#3d3630',
  chassisShadow: 'rgba(7, 10, 8, 0.56)',
  chassisInk: '#120f0d',
  wellBg: '#171513',
  inlayCream: '#d6c198', // Antique brass inlay
  inlayStreak: '#f2b138',
  inlayBoss: '#e8483c',
  cellEmptyBg: '#221f1c',
  cellEmptyAltBg: '#26231f',
  cellEmptyShadow: 'rgba(9, 8, 7, 0.58)',
  cellEmptyBorder: 'rgba(240, 224, 195, 0.055)',
  trayDockBg: '#282420',
  traySlotBg: '#191714',
  traySlotBorder: '#100e0c',
  traySlotActiveBorder: '#f2b138',
} as const;
