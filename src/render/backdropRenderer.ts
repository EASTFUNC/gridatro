/**
 * High-performance tactile casino-baize tabletop backdrop.
 * Uses a tiny 64x48 offscreen swirl buffer throttled to ~18 FPS plus a cached
 * low-res canvas so mid-range Android WebViews stay locked at 60 FPS!
 */

export type BackdropMood = 'normal' | 'boss' | 'shop' | 'victory';

interface FeltPalette {
  readonly c1: [number, number, number];
  readonly c2: [number, number, number];
  readonly c3: [number, number, number];
}

const PALETTES: Record<BackdropMood, FeltPalette> = {
  // Warm antique emerald-baize card table felt
  normal: {
    c1: [27, 94, 72],
    c2: [17, 64, 51],
    c3: [10, 35, 30],
  },
  // Deep oxblood velvet Boss table
  boss: {
    c1: [106, 24, 38],
    c2: [62, 15, 28],
    c3: [26, 8, 16],
  },
  // Warm teal-mahogany Shop table
  shop: {
    c1: [26, 76, 72],
    c2: [44, 34, 54],
    c3: [16, 20, 26],
  },
  // Royal forest-gold Victory felt
  victory: {
    c1: [34, 108, 78],
    c2: [128, 92, 26],
    c3: [14, 38, 32],
  },
};

const BUF_W = 64;
const BUF_H = 48;
const RENDER_INTERVAL_SEC = 1 / 18; // Smooth ambient drift at 1/3rd CPU cost

export class BackdropRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly offscreen: HTMLCanvasElement;
  private readonly offCtx: CanvasRenderingContext2D;
  private readonly imgData: ImageData;

  private width = 360;
  private height = 640;
  private mood: BackdropMood = 'normal';
  private hypeEnergy = 0;
  private streakHeat = 0;
  private targetStreakHeat = 0;
  private phase = 0;
  private renderAcc = RENDER_INTERVAL_SEC; // Force first frame immediately
  private dirty = true;

  private curC1: [number, number, number] = [...PALETTES.normal.c1];
  private curC2: [number, number, number] = [...PALETTES.normal.c2];
  private curC3: [number, number, number] = [...PALETTES.normal.c3];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not initialize backdrop 2D context');
    }
    this.ctx = ctx;

    this.offscreen = document.createElement('canvas');
    this.offscreen.width = BUF_W;
    this.offscreen.height = BUF_H;
    const octx = this.offscreen.getContext('2d');
    if (!octx) {
      throw new Error('Could not initialize offscreen backdrop context');
    }
    this.offCtx = octx;
    this.imgData = octx.createImageData(BUF_W, BUF_H);
  }

  public resize(cssWidth: number, cssHeight: number): void {
    // Render backdrop at 0.5x logical resolution (soft ambient felt needs zero retina sharpness)
    this.width = Math.max(160, Math.floor(cssWidth * 0.5));
    this.height = Math.max(200, Math.floor(cssHeight * 0.5));
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.dirty = true;
  }

  public setMood(mood: BackdropMood): void {
    if (this.mood !== mood) {
      this.mood = mood;
      this.dirty = true;
    }
  }

  public setStreakHeat(streak: number): void {
    this.targetStreakHeat = Math.min(1, Math.max(0, (streak - 1) / 4));
  }

  public pulseHype(amount: number): void {
    this.hypeEnergy = Math.min(1.25, Math.max(this.hypeEnergy, amount));
    this.dirty = true;
  }

  public update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    this.streakHeat +=
      (this.targetStreakHeat - this.streakHeat) * Math.min(1, clampedDt * 2.5);
    this.hypeEnergy = Math.max(0, this.hypeEnergy - clampedDt * 0.85);

    const speed = 0.36 + this.streakHeat * 0.32 + this.hypeEnergy * 0.85;
    this.phase += clampedDt * speed;
    this.renderAcc += clampedDt;

    const target = PALETTES[this.mood];
    const blend = Math.min(1, clampedDt * 3.5);
    for (let i = 0; i < 3; i++) {
      this.curC1[i] += (target.c1[i] - this.curC1[i]) * blend;
      this.curC2[i] += (target.c2[i] - this.curC2[i]) * blend;
      this.curC3[i] += (target.c3[i] - this.curC3[i]) * blend;
    }
  }

  public render(): void {
    if (!this.dirty && this.renderAcc < RENDER_INTERVAL_SEC) {
      return;
    }
    this.renderAcc = 0;
    this.dirty = false;

    const data = this.imgData.data;
    const t = this.phase;
    const hypeBoost = this.hypeEnergy * 32;
    const streakGold = this.streakHeat * 20;

    const c1r = this.curC1[0] + streakGold + hypeBoost;
    const c1g = this.curC1[1] + hypeBoost * 0.6;
    const c1b = this.curC1[2];

    const c2r = this.curC2[0] + hypeBoost * 0.4;
    const c2g = this.curC2[1] + streakGold * 0.35;
    const c2b = this.curC2[2] + hypeBoost * 0.2;

    const c3r = this.curC3[0];
    const c3g = this.curC3[1];
    const c3b = this.curC3[2];

    let ptr = 0;
    for (let py = 0; py < BUF_H; py++) {
      const ny = (py / BUF_H - 0.5) * 2.0;
      const nySq = ny * ny;
      const sinNy = Math.sin(ny * 2.2 + t * 0.75) * 0.4;

      for (let px = 0; px < BUF_W; px++) {
        const nx = (px / BUF_W - 0.5) * 2.3;
        const distSq = nx * nx + nySq;

        const wx = nx + sinNy;
        const wy = ny + Math.cos(nx * 2.0 - t * 0.65) * 0.4;
        const wave = Math.sin(wx * 2.6 + wy * 2.1 + distSq * 1.4 - t) * 0.5 + 0.5;
        const band = Math.sin((wx - wy) * 3.0 + t * 0.75 + wave * 2.1) * 0.5 + 0.5;

        let r: number;
        let g: number;
        let b: number;

        if (band > 0.64) {
          const k = Math.min(1, (band - 0.64) / 0.36);
          r = c2r + (c1r - c2r) * k;
          g = c2g + (c1g - c2g) * k;
          b = c2b + (c1b - c2b) * k;
        } else if (band > 0.26) {
          const k = (band - 0.26) / 0.38;
          r = c3r + (c2r - c3r) * k;
          g = c3g + (c2g - c3g) * k;
          b = c3b + (c2b - c3b) * k;
        } else {
          r = c3r * 0.84;
          g = c3g * 0.84;
          b = c3b * 0.84;
        }

        // Soft tabletop spotlight vignette baked right into the buffer (zero extra CSS/Canvas passes!)
        const vig = Math.max(0.36, 1 - distSq * 0.24);
        data[ptr++] = Math.min(255, r * vig);
        data[ptr++] = Math.min(255, g * vig);
        data[ptr++] = Math.min(255, b * vig);
        data[ptr++] = 255;
      }
    }

    this.offCtx.putImageData(this.imgData, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.drawImage(this.offscreen, 0, 0, this.width, this.height);
  }
}
