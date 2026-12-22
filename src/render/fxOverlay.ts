/**
 * Full-viewport transparent FX overlay canvas.
 * Renders cross-UI homing plasma orbs (Jokers -> Chips/Mult -> Target Counter),
 * animated Balatro flame tongues on score counters, shockwave rings,
 * mega-score fireworks, and slam callout banners.
 */

export type HypeTier = 0 | 1 | 2 | 3;

interface FxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  rotation: number;
  vRot: number;
  color: string;
  glow: string;
  life: number;
  maxLife: number;
  shape: 'star' | 'spark' | 'confetti' | 'flame';
}

interface FxShockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  life: number;
  maxLife: number;
}

interface HomingOrb {
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  endX: number;
  endY: number;
  x: number;
  y: number;
  trail: { x: number; y: number }[];
  color: string;
  glow: string;
  size: number;
  elapsed: number;
  duration: number;
  isCoin?: boolean;
  onArrive?: () => void;
}

interface ScreenLightningArc {
  points: readonly { x: number; y: number }[];
  color: string;
  life: number;
  maxLife: number;
}

interface HypeBanner {
  text: string;
  subText?: string;
  tier: HypeTier;
  life: number;
  maxLife: number;
}

interface FlameZone {
  el: HTMLElement;
  colorCore: string;
  colorMid: string;
  colorOuter: string;
  intensity: number; // 0..1
  timeLeft: number;
  emitAcc: number;
}

function getElementCenter(el: HTMLElement): { x: number; y: number; w: number; h: number } | null {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    w: rect.width,
    h: rect.height,
  };
}

export class FxOverlay {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private width = 800;
  private height = 600;
  private dpr = 1;

  private particles: FxParticle[] = [];
  private shockwaves: FxShockwave[] = [];
  private orbs: HomingOrb[] = [];
  private lightningArcs: ScreenLightningArc[] = [];
  private banners: HypeBanner[] = [];
  private flameZones: FlameZone[] = [];

  private flashAlpha = 0;
  private flashColor = '#fde047';
  private wasActive = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize FX overlay 2D context');
    }
    this.ctx = ctx;
  }

  public resize(cssWidth: number, cssHeight: number): void {
    this.width = Math.max(320, Math.floor(cssWidth));
    this.height = Math.max(400, Math.floor(cssHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, this.width < 520 ? 1.5 : 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
  }

  public clear(): void {
    this.particles = [];
    this.shockwaves = [];
    this.orbs = [];
    this.lightningArcs = [];
    this.banners = [];
    this.flameZones = [];
    this.flashAlpha = 0;
    this.wasActive = true; // Force one clean clear
  }

  /**
   * Fires a jagged electric lightning arc across the screen between any two points/elements
   * (e.g. Blueprint -> Right Neighbor Joker, or Twin Spark Joker -> 8x8 Board!).
   */
  public spawnLightningArc(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    color = '#ffd55a'
  ): void {
    const pts: { x: number; y: number }[] = [{ x: fromX, y: fromY }];
    const dx = toX - fromX;
    const dy = toY - fromY;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const steps = 10;

    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const env = Math.sin(t * Math.PI);
      const jitter = (Math.random() - 0.5) * 44 * env;
      pts.push({
        x: fromX + dx * t + nx * jitter,
        y: fromY + dy * t + ny * jitter,
      });
    }
    pts.push({ x: toX, y: toY });

    this.lightningArcs.push({
      points: pts,
      color,
      life: 0,
      maxLife: 0.34,
    });
    this.spawnMicroPop(toX, toY, color, 8);
  }

  public spawnLightningBetweenElements(
    fromEl: HTMLElement | null,
    toEl: HTMLElement | null,
    color = '#5cc2ff'
  ): void {
    if (!fromEl || !toEl) return;
    const a = getElementCenter(fromEl);
    const b = getElementCenter(toEl);
    if (!a || !b) return;
    this.spawnLightningArc(a.x, a.y, b.x, b.y, color);
  }

  /**
   * Launches physical spinning coins or rising glowing embers from a viewport coordinate
   * directly into a target UI element (e.g. Board Corner -> $ ALTIN, or Cleared Cells -> Growth Ember card!).
   */
  public spawnPointToElementStream(
    fromX: number,
    fromY: number,
    toEl: HTMLElement | null,
    color: string,
    count = 5,
    options: { isCoin?: boolean; onArrive?: () => void } = {}
  ): void {
    if (!toEl) return;
    const to = getElementCenter(toEl);
    if (!to) return;

    for (let i = 0; i < count; i++) {
      const isLast = i === count - 1;
      const spreadX = (Math.random() - 0.5) * 34;
      const spreadY = (Math.random() - 0.5) * 24;
      const midX = (fromX + to.x) / 2 + (Math.random() - 0.5) * 140;
      const midY = Math.min(fromY, to.y) - 40 - Math.random() * 70;

      this.orbs.push({
        startX: fromX + spreadX,
        startY: fromY + spreadY,
        ctrlX: midX,
        ctrlY: midY,
        endX: to.x,
        endY: to.y,
        x: fromX,
        y: fromY,
        trail: [],
        color,
        glow: color,
        size: options.isCoin ? 6.5 : 4.5 + Math.random() * 2,
        elapsed: -i * 0.05,
        duration: 0.36 + Math.random() * 0.1,
        isCoin: options.isCoin,
        onArrive: () => {
          this.spawnMicroPop(to.x, to.y, color, 6);
          if (isLast) options.onArrive?.();
        },
      });
    }
  }

  /**
   * Launches a glowing meteor from a UI element (like Pocket Cube Joker) down onto a viewport coordinate (like Hand Tray slot 3)!
   */
  public spawnElementToPointStream(
    fromEl: HTMLElement | null,
    toX: number,
    toY: number,
    color: string,
    count = 4
  ): void {
    if (!fromEl) return;
    const from = getElementCenter(fromEl);
    if (!from) return;

    for (let i = 0; i < count; i++) {
      const midX = (from.x + toX) / 2 + (Math.random() - 0.5) * 110;
      const midY = (from.y + toY) / 2 - 40;
      const isLast = i === count - 1;

      this.orbs.push({
        startX: from.x,
        startY: from.y,
        ctrlX: midX,
        ctrlY: midY,
        endX: toX,
        endY: toY,
        x: from.x,
        y: from.y,
        trail: [],
        color,
        glow: color,
        size: 5,
        elapsed: -i * 0.045,
        duration: 0.34,
        onArrive: () => {
          if (isLast) {
            this.burstAtPoint(toX, toY, 1, color);
          }
        },
      });
    }
  }

  public triggerScreenFlash(color: string, alpha: number): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  /**
   * Launches curved homing plasma orbs from one DOM element to another
   * (e.g. from a triggered Joker card to the Mult box, or from +SCORE to the Target Bar).
   */
  public spawnOrbStream(
    fromEl: HTMLElement | null,
    toEl: HTMLElement | null,
    color: string,
    count = 3,
    onFinalArrive?: () => void
  ): void {
    if (!fromEl || !toEl) {
      onFinalArrive?.();
      return;
    }
    const from = getElementCenter(fromEl);
    const to = getElementCenter(toEl);
    if (!from || !to) {
      onFinalArrive?.();
      return;
    }

    for (let i = 0; i < count; i++) {
      const spreadX = (Math.random() - 0.5) * 18;
      const spreadY = (Math.random() - 0.5) * 12;
      const midX = (from.x + to.x) / 2 + (Math.random() - 0.5) * 120;
      const midY = Math.min(from.y, to.y) - 35 - Math.random() * 65;

      const isLast = i === count - 1;
      this.orbs.push({
        startX: from.x + spreadX,
        startY: from.y + spreadY,
        ctrlX: midX,
        ctrlY: midY,
        endX: to.x + (Math.random() - 0.5) * Math.min(48, to.w * 0.45),
        endY: to.y + (Math.random() - 0.5) * 8,
        x: from.x,
        y: from.y,
        trail: [],
        color,
        glow: color,
        size: 4.5 + Math.random() * 2.5,
        elapsed: -i * 0.042,
        duration: 0.28 + Math.random() * 0.08,
        onArrive: () => {
          this.spawnMicroPop(to.x, to.y, color, 6);
          if (isLast) {
            onFinalArrive?.();
          }
        },
      });
    }
  }

  /**
   * Ignites live procedural Balatro flames off a UI box (Chips, Mult, or Target Counter).
   */
  public igniteElement(
    el: HTMLElement | null,
    style: 'blue' | 'fire' | 'gold',
    durationSec: number,
    intensity = 1
  ): void {
    if (!el) return;
    const palette =
      style === 'blue'
        ? { core: '#ffffff', mid: '#38bdf8', outer: '#2563eb' }
        : style === 'gold'
          ? { core: '#ffffff', mid: '#fde047', outer: '#f97316' }
          : { core: '#fef08a', mid: '#fb923c', outer: '#e11d48' };

    const existing = this.flameZones.find((z) => z.el === el);
    if (existing) {
      existing.timeLeft = Math.max(existing.timeLeft, durationSec);
      existing.intensity = Math.max(existing.intensity, intensity);
      existing.colorCore = palette.core;
      existing.colorMid = palette.mid;
      existing.colorOuter = palette.outer;
      return;
    }

    this.flameZones.push({
      el,
      colorCore: palette.core,
      colorMid: palette.mid,
      colorOuter: palette.outer,
      intensity,
      timeLeft: durationSec,
      emitAcc: 0,
    });
  }

  /**
   * Celebratory shockwave + star/spark firework burst directly on any UI element
   * (used on the Chips/Mult boxes and the Target Score Counter!).
   */
  public burstAtElement(
    el: HTMLElement | null,
    tier: HypeTier,
    primaryColor = '#fde047'
  ): void {
    if (!el) return;
    const pt = getElementCenter(el);
    if (!pt) return;
    this.burstAtPoint(pt.x, pt.y, tier, primaryColor);
  }

  public burstAtPoint(
    x: number,
    y: number,
    tier: HypeTier,
    primaryColor = '#fde047'
  ): void {
    if (tier <= 0) return;

    // Expanding shockwave ring(s)
    this.shockwaves.push({
      x,
      y,
      radius: 12,
      maxRadius: tier === 3 ? 210 : tier === 2 ? 135 : 72,
      color: primaryColor,
      lineWidth: tier === 3 ? 5.5 : tier === 2 ? 4 : 2.5,
      life: 0,
      maxLife: tier === 3 ? 0.56 : 0.4,
    });

    if (tier >= 2) {
      this.shockwaves.push({
        x,
        y,
        radius: 6,
        maxRadius: tier === 3 ? 290 : 185,
        color: '#ffffff',
        lineWidth: 2.5,
        life: -0.05,
        maxLife: 0.52,
      });
    }

    const colors =
      tier === 3
        ? ['#fde047', '#38bdf8', '#f43f5e', '#34d399', '#c084fc', '#ffffff']
        : tier === 2
          ? [primaryColor, '#fde047', '#fb7185', '#67e8f9', '#ffffff']
          : [primaryColor, '#ffffff', '#7dd3fc'];

    const count = tier === 3 ? 40 : tier === 2 ? 24 : 12;

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed =
        (tier === 3 ? 190 : tier === 2 ? 135 : 85) +
        Math.random() * (tier === 3 ? 340 : 195);
      const color = colors[i % colors.length];
      const shape: FxParticle['shape'] =
        i % 4 === 0 ? 'star' : i % 3 === 0 ? 'confetti' : 'spark';

      this.particles.push({
        x: x + (Math.random() - 0.5) * 20,
        y: y + (Math.random() - 0.5) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (tier >= 2 ? 95 : 40),
        gravity: shape === 'confetti' ? 240 : 360,
        drag: shape === 'confetti' ? 0.14 : 0.22,
        size:
          shape === 'star'
            ? 6 + Math.random() * (tier * 2.5)
            : shape === 'confetti'
              ? 5 + Math.random() * 5
              : 2.5 + Math.random() * 3.5,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 14,
        color,
        glow: color,
        life: 0,
        maxLife: 0.52 + Math.random() * (tier === 3 ? 0.65 : 0.38),
        shape,
      });
    }
  }

  /**
   * Big kinetic arcade banner slam across the upper-center viewport for mega scores!
   */
  public spawnHypeBanner(text: string, subText: string | undefined, tier: HypeTier): void {
    if (tier < 2) return;
    this.banners.push({
      text,
      subText,
      tier,
      life: 0,
      maxLife: tier === 3 ? 1.45 : 1.12,
    });
  }

  private spawnMicroPop(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 90;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 20,
        gravity: 160,
        drag: 0.18,
        size: 2.2 + Math.random() * 2.5,
        rotation: 0,
        vRot: 0,
        color: i % 2 === 0 ? '#ffffff' : color,
        glow: color,
        life: 0,
        maxLife: 0.25 + Math.random() * 0.18,
        shape: 'spark',
      });
    }
  }

  public update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);

    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - clampedDt * 1.9);
    }

    // Active flame zones emit rising neon fire particles from UI boxes
    for (let i = this.flameZones.length - 1; i >= 0; i--) {
      const z = this.flameZones[i];
      z.timeLeft -= clampedDt;
      if (z.timeLeft <= 0) {
        this.flameZones.splice(i, 1);
        continue;
      }

      const rect = z.el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      const rate = 26 * z.intensity;
      z.emitAcc += rate * clampedDt;
      while (z.emitAcc >= 1) {
        z.emitAcc -= 1;
        const px = rect.left + Math.random() * rect.width;
        const py = rect.top + Math.random() * Math.min(12, rect.height * 0.45);
        const roll = Math.random();
        const color =
          roll < 0.22 ? z.colorCore : roll < 0.68 ? z.colorMid : z.colorOuter;

        this.particles.push({
          x: px,
          y: py,
          vx: (Math.random() - 0.5) * 34,
          vy: -55 - Math.random() * 95 * z.intensity,
          gravity: -55, // flames accelerate upward slightly!
          drag: 0.65,
          size: 4 + Math.random() * 5.5 * z.intensity,
          rotation: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 4,
          color,
          glow: z.colorMid,
          life: 0,
          maxLife: 0.26 + Math.random() * 0.26,
          shape: 'flame',
        });
      }
    }

    // Update homing orbs
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.elapsed += clampedDt;
      if (o.elapsed < 0) continue;

      const t = Math.min(1, o.elapsed / o.duration);
      const u = 1 - t;
      // Quadratic Bezier
      o.x = u * u * o.startX + 2 * u * t * o.ctrlX + t * t * o.endX;
      o.y = u * u * o.startY + 2 * u * t * o.ctrlY + t * t * o.endY;
      o.trail.push({ x: o.x, y: o.y });
      if (o.trail.length > 9) o.trail.shift();

      if (t >= 1) {
        o.onArrive?.();
        this.orbs.splice(i, 1);
      }
    }

    // Update lightning arcs
    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      const arc = this.lightningArcs[i];
      arc.life += clampedDt;
      if (arc.life >= arc.maxLife) {
        this.lightningArcs.splice(i, 1);
      }
    }

    // Update shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life += clampedDt;
      if (s.life < 0) continue;
      if (s.life >= s.maxLife) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = 1 - Math.pow(1 - s.life / s.maxLife, 3);
      s.radius = 10 + (s.maxRadius - 10) * p;
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += clampedDt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;
      p.vy += p.gravity * clampedDt;
      p.vx *= Math.pow(p.drag, clampedDt);
      p.rotation += p.vRot * clampedDt;
    }

    // Update hype banners
    for (let i = this.banners.length - 1; i >= 0; i--) {
      const b = this.banners[i];
      b.life += clampedDt;
      if (b.life >= b.maxLife) {
        this.banners.splice(i, 1);
      }
    }
  }

  public render(): void {
    const isActive =
      this.flashAlpha > 0.005 ||
      this.shockwaves.length > 0 ||
      this.particles.length > 0 ||
      this.orbs.length > 0 ||
      this.lightningArcs.length > 0 ||
      this.banners.length > 0;

    if (!isActive) {
      if (this.wasActive) {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.wasActive = false;
      }
      return;
    }
    this.wasActive = true;

    const { ctx, width: w, height: h } = this;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, w, h);

    // 1. Full-screen mega impact flash
    if (this.flashAlpha > 0.005) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha * 0.7;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // 2. Shockwaves (zero shadowBlur!)
    for (const s of this.shockwaves) {
      if (s.life < 0) continue;
      const t = s.life / s.maxLife;
      const alpha = Math.pow(1 - t, 1.5);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(1.2, s.lineWidth * (1 - t * 0.65));
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Particles (flames, stars, confetti, sparks — zero shadowBlur!)
    for (const p of this.particles) {
      const t = p.life / p.maxLife;
      const alpha = p.shape === 'flame' ? Math.pow(1 - t, 1.2) * 0.85 : 1 - t * t;
      const scale = p.shape === 'flame' ? 1 - t * 0.72 : 1 - t * 0.45;

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;

      const s = p.size * scale;
      if (p.shape === 'star') {
        this.drawFourPointStar(ctx, s);
      } else if (p.shape === 'confetti') {
        ctx.fillRect(-s * 0.7, -s * 0.32, s * 1.4, s * 0.64);
      } else if (p.shape === 'flame') {
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.65, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Homing plasma orbs + glowing comet trails
    for (const o of this.orbs) {
      if (o.elapsed < 0 || o.trail.length === 0) continue;

      ctx.save();
      ctx.lineCap = 'round';
      for (let k = 1; k < o.trail.length; k++) {
        const prev = o.trail[k - 1];
        const curr = o.trail[k];
        const frac = k / o.trail.length;
        ctx.strokeStyle = o.color;
        ctx.globalAlpha = frac * 0.75;
        ctx.lineWidth = o.size * frac * 1.3;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      if (o.isCoin) {
        const flip = Math.max(0.3, Math.abs(Math.cos(o.elapsed * 22)));
        ctx.translate(o.x, o.y);
        ctx.scale(flip, 1);
        ctx.fillStyle = '#ffd55a';
        ctx.strokeStyle = '#120f0d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, o.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = o.color;
        ctx.globalAlpha = 0.4;
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.size * 1.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.size * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4b. Cross-screen electric lightning arcs (layered halo stroke, zero shadowBlur!)
    for (const arc of this.lightningArcs) {
      const t = arc.life / arc.maxLife;
      const alpha = Math.pow(1 - t, 1.35);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      arc.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.globalAlpha = alpha * 0.35;
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 10 * (1 - t * 0.4);
      ctx.stroke();

      ctx.globalAlpha = alpha;
      ctx.lineWidth = 3.8 * (1 - t * 0.45);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }

    // 5. Kinetic mega-score callout banners
    for (const b of this.banners) {
      const t = b.life / b.maxLife;
      const enterScale =
        t < 0.14
          ? 0.35 + (t / 0.14) * 0.85
          : t < 0.24
            ? 1.2 - ((t - 0.14) / 0.1) * 0.2
            : 1;
      const alpha = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;
      const riseY = t * 18;
      const tilt = b.tier === 3 ? -0.045 : -0.025;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(w / 2, h * 0.28 - riseY);
      ctx.rotate(tilt);
      ctx.scale(enterScale, enterScale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const fontSize = b.tier === 3 ? (w < 480 ? 30 : 40) : w < 480 ? 24 : 31;
      ctx.font = `900 ${fontSize}px "Segoe UI", system-ui, sans-serif`;

      // Chromatic shadow offset on Tier 3 Supernova!
      if (b.tier === 3) {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.72)';
        ctx.fillText(b.text, -3, 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.72)';
        ctx.fillText(b.text, 3, -2);
      }

      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(12, 10, 8, 0.96)';
      ctx.strokeText(b.text, 0, 0);

      const grad = ctx.createLinearGradient(0, -fontSize / 2, 0, fontSize / 2);
      if (b.tier === 3) {
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.45, '#fde047');
        grad.addColorStop(1, '#fb923c');
      } else {
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.5, '#67e8f9');
        grad.addColorStop(1, '#38bdf8');
      }
      ctx.fillStyle = grad;
      ctx.fillText(b.text, 0, 0);

      if (b.subText) {
        ctx.font = `800 ${w < 480 ? 13 : 16}px "Segoe UI", system-ui, sans-serif`;
        ctx.lineWidth = 4;
        ctx.strokeText(b.subText, 0, fontSize * 0.72);
        ctx.fillStyle = '#fef08a';
        ctx.fillText(b.subText, 0, fontSize * 0.72);
      }

      ctx.restore();
    }

    ctx.restore();
  }

  private drawFourPointStar(ctx: CanvasRenderingContext2D, r: number): void {
    const inner = r * 0.34;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const dist = i % 2 === 0 ? r : inner;
      const x = Math.cos(a) * dist;
      const y = Math.sin(a) * dist;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }
}
