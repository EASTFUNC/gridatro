/**
 * Authentic Balatro-inspired psychedelic swirling casino-felt marble backdrop.
 * Renders a chunky, warm, low-res domain-warped swirl scaled up smoothly
 * (authentic retro shader vibe without external WebGL shaders or heavy CPU load).
 */

export type BackdropMood = 'normal' | 'boss' | 'shop' | 'victory';

interface SwirlPalette {
  readonly c1: [number, number, number]; // Primary deep felt
  readonly c2: [number, number, number]; // Secondary vivid swirl band
  readonly c3: [number, number, number]; // Dark contrast shadow band
}

const PALETTES: Record<BackdropMood, SwirlPalette> = {
  // Classic Balatro emerald-teal felt swirl
  normal: {
    c1: [30, 108, 86],
    c2: [18, 72, 62],
    c3: [10, 36, 36],
  },
  // Menacing crimson-plum Boss Blind swirl
  boss: {
    c1: [118, 22, 42],
    c2: [66, 14, 34],
    c3: [26, 7, 18],
  },
  // Warm velvet teal-burgundy Shop mood
  shop: {
    c1: [26, 86, 82],
    c2: [48, 34, 68],
    c3: [15, 22, 32],
  },
  // Royal emerald-gold Victory swirl
  victory: {
    c1: [34, 122, 92],
    c2: [148, 104, 24],
    c3: [14, 42, 38],
  },
};

const BUF_W = 112;
const BUF_H = 84;

export class BackdropRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly offscreen: HTMLCanvasElement;
  private readonly offCtx: CanvasRenderingContext2D;
  private readonly imgData: ImageData;

  private width = 800;
  private height = 600;
  private mood: BackdropMood = 'normal';
  private hypeEnergy = 0;
  private streakHeat = 0;
  private targetStreakHeat = 0;
  private phase = 0;

  // Smoothly blended active colors
  private curC1: [number, number, number] = [...PALETTES.normal.c1];
  private curC2: [number, number, number] = [...PALETTES.normal.c2];
  private curC3: [number, number, number] = [...PALETTES.normal.c3];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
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
    this.width = Math.max(320, Math.floor(cssWidth));
    this.height = Math.max(400, Math.floor(cssHeight));
    this.canvas.width = this.width;
    this.canvas.height = this.height;
  }

  public setMood(mood: BackdropMood): void {
    this.mood = mood;
  }

  public setStreakHeat(streak: number): void {
    this.targetStreakHeat = Math.min(1, Math.max(0, (streak - 1) / 4));
  }

  public pulseHype(amount: number): void {
    this.hypeEnergy = Math.min(1.4, Math.max(this.hypeEnergy, amount));
  }

  public update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    this.streakHeat +=
      (this.targetStreakHeat - this.streakHeat) * Math.min(1, clampedDt * 2.5);
    this.hypeEnergy = Math.max(0, this.hypeEnergy - clampedDt * 0.75);

    const speed = 0.52 + this.streakHeat * 0.42 + this.hypeEnergy * 1.15;
    this.phase += clampedDt * speed;

    // Smoothly transition swirl palette between Normal / Boss / Shop / Victory
    const target = PALETTES[this.mood];
    const blend = Math.min(1, clampedDt * 3.5);
    for (let i = 0; i < 3; i++) {
      this.curC1[i] += (target.c1[i] - this.curC1[i]) * blend;
      this.curC2[i] += (target.c2[i] - this.curC2[i]) * blend;
      this.curC3[i] += (target.c3[i] - this.curC3[i]) * blend;
    }
  }

  public render(): void {
    const data = this.imgData.data;
    const t = this.phase;
    const hypeBoost = this.hypeEnergy * 38;
    const streakGold = this.streakHeat * 24;

    const c1r = this.curC1[0] + streakGold + hypeBoost;
    const c1g = this.curC1[1] + hypeBoost * 0.65;
    const c1b = this.curC1[2];

    const c2r = this.curC2[0] + hypeBoost * 0.45;
    const c2g = this.curC2[1] + streakGold * 0.4;
    const c2b = this.curC2[2] + hypeBoost * 0.25;

    const c3r = this.curC3[0];
    const c3g = this.curC3[1];
    const c3b = this.curC3[2];

    // Balatro-style polar vortex + domain-warped marble bands
    let ptr = 0;
    for (let py = 0; py < BUF_H; py++) {
      const ny = (py / BUF_H - 0.5) * 2.1;
      for (let px = 0; px < BUF_W; px++) {
        const nx = (px / BUF_W - 0.5) * 2.6;

        const dist = Math.sqrt(nx * nx + ny * ny);
        const angle = Math.atan2(ny, nx);
        const twist = angle + dist * 2.35 - t * 0.68;

        // Domain warp
        const wx = nx + 0.45 * Math.sin(ny * 2.4 + t * 0.85) + 0.25 * Math.cos(twist * 2);
        const wy = ny + 0.45 * Math.cos(nx * 2.2 - t * 0.72) + 0.25 * Math.sin(twist * 2);

        const wave =
          Math.sin(wx * 2.9 + wy * 2.2 + Math.sin(dist * 3.8 - t) * 1.4) * 0.5 + 0.5;
        const band =
          Math.sin((wx - wy) * 3.4 + t * 0.9 + wave * 2.4) * 0.5 + 0.5;

        // Crisp stylized 3-tone felt bands (gives authentic Balatro graphic look!)
        let r: number;
        let g: number;
        let b: number;

        if (band > 0.64) {
          const k = Math.min(1, (band - 0.64) / 0.36);
          r = c2r + (c1r - c2r) * k;
          g = c2g + (c1g - c2g) * k;
          b = c2b + (c1b - c2b) * k;
        } else if (band > 0.28) {
          const k = (band - 0.28) / 0.36;
          r = c3r + (c2r - c3r) * k;
          g = c3g + (c2g - c3g) * k;
          b = c3b + (c2b - c3b) * k;
        } else {
          r = c3r * 0.85;
          g = c3g * 0.85;
          b = c3b * 0.85;
        }

        // Subtle CRT warm vignette toward edges
        const vig = Math.max(0.38, 1 - dist * dist * 0.24);
        data[ptr++] = Math.min(255, r * vig);
        data[ptr++] = Math.min(255, g * vig);
        data[ptr++] = Math.min(255, b * vig);
        data[ptr++] = 255;
      }
    }

    this.offCtx.putImageData(this.imgData, 0, 0);

    // Draw scaled up with smooth retro softness
    const { ctx, width: w, height: h } = this;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.offscreen, 0, 0, w, h);

    // Ultra-subtle tactile felt grain + horizontal CRT scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.13)';
    for (let y = 0; y < h; y += 3) {
      ctx.fillRect(0, y, w, 1);
    }
  }
}
