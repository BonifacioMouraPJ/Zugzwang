import { EYES, paintPiece, type Variant } from './pieces';
import type { PieceType } from './types';

export interface ViewPiece {
  id: number;
  type: PieceType;
  variant: Variant;
  rx: number;
  ry: number;
  scale: number;
  lift: number;
  alpha: number;
  rot: number;
  eye: number;
  blink: number;
  lookX: number;
  lookY: number;
  flash: number;
  squash: number;
}

export interface Mark {
  x: number;
  y: number;
  capture: boolean;
  king: boolean;
}

export interface Telegraph {
  x: number;
  y: number;
  type: PieceType;
}

export interface Light {
  x: number;
  y: number;
  r: number;
  a: number;
}

export interface RenderState {
  time: number;
  pieces: ViewPiece[];
  selected: number;
  dragged: number;
  dragX: number;
  dragY: number;
  marks: Mark[];
  hover: { x: number; y: number } | null;
  cursor: { x: number; y: number } | null;
  last: { fx: number; fy: number; tx: number; ty: number } | null;
  check: boolean;
  king: { x: number; y: number } | null;
  boss: { x: number; y: number; guarded: boolean; kneel: boolean } | null;
  hint: { x: number; y: number } | null;
  pre: { x: number; y: number; tx: number; ty: number; target: boolean } | null;
  telegraphs: Telegraph[];
  darkness: number;
  lights: Light[];
  pointer: { x: number; y: number } | null;
  dread: number;
  eyes: number;
  glow: number;
}

interface Particle {
  k: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  rot: number;
  vr: number;
  g: number;
  drag: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  life: number;
  max: number;
}

interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  color: string;
  life: number;
  max: number;
  width: number;
}

interface EyePair {
  x: number;
  y: number;
  s: number;
  ph: number;
}

const K_BLOOD = 0;
const K_EMBER = 1;
const K_DUST = 2;
const K_SHARD = 3;
const K_WISP = 4;
const K_ASH = 5;

const TAU = Math.PI * 2;
const UNIT = 1.08; // one piece unit, in cells
const SPRITE = 1.4; // sprite resolution headroom
const FRAME = 0.34; // board frame, in cells
const VARIANTS: Variant[] = ['w', 'b', 'fallen', 'boss', 'flash', 'shadow'];
const TYPES: PieceType[] = ['p', 'n', 'b', 'r', 'q', 'k'];

function seeded(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

function radial(size: number, stops: Array<[number, string]>): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

const ease = {
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inOut: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outBack: (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2),
};
export { ease };

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  W = 0;
  H = 0;
  dpr = 1;
  bx = 0;
  by = 0;
  size = 0;
  cell = 0;

  particles: Particle[] = [];
  texts: FloatText[] = [];
  rings: Ring[] = [];
  trauma = 0;
  shakeX = 0;
  shakeY = 0;
  zoom = 1;
  red = 0;
  white = 0;

  private sprites = new Map<string, HTMLCanvasElement>();
  private boardSprite: HTMLCanvasElement | null = null;
  private decal: HTMLCanvasElement;
  private decalCtx: CanvasRenderingContext2D;
  private decalAlpha = 1;
  private decalFading = false;
  private light: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;
  private glow: HTMLCanvasElement;
  private eyeGlow: HTMLCanvasElement;
  private grain: HTMLCanvasElement;
  private grainPattern: CanvasPattern | null = null;
  private eyePairs: EyePair[] = [];
  private clock = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;
    [this.decal, this.decalCtx] = makeCanvas(8, 8);
    [this.light, this.lightCtx] = makeCanvas(8, 8);
    this.glow = radial(160, [
      [0, 'rgba(255,186,110,0.55)'],
      [0.35, 'rgba(255,130,64,0.2)'],
      [1, 'rgba(0,0,0,0)'],
    ]);
    this.eyeGlow = radial(64, [
      [0, 'rgba(255,240,225,1)'],
      [0.16, 'rgba(255,96,60,0.95)'],
      [0.48, 'rgba(220,22,18,0.34)'],
      [1, 'rgba(120,0,0,0)'],
    ]);
    const [grain, gctx] = makeCanvas(192, 192);
    const img = gctx.createImageData(192, 192);
    const rnd = seeded(77);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(rnd() * 255);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    gctx.putImageData(img, 0, 0);
    this.grain = grain;
  }

  resize(w: number, h: number, dpr: number): void {
    this.W = w;
    this.H = h;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    const [light, lctx] = makeCanvas(Math.ceil(w / 4), Math.ceil(h / 4));
    this.light = light;
    this.lightCtx = lctx;
    this.grainPattern = this.ctx.createPattern(this.grain, 'repeat');
  }

  setBoard(x: number, y: number, size: number): void {
    if (size < 40) return;
    const changed = Math.abs(size - this.size) > 0.5 || Math.abs(x - this.bx) > 0.5 || Math.abs(y - this.by) > 0.5;
    this.bx = x;
    this.by = y;
    this.size = size;
    this.cell = size / 8;
    if (!changed) return;
    this.buildBoard();
    this.buildSprites();
    const [decal, dctx] = makeCanvas(size * this.dpr, size * this.dpr);
    this.decal = decal;
    this.decalCtx = dctx;
    this.decalAlpha = 1;
    this.decalFading = false;
    this.placeEyes();
  }

  private placeEyes(): void {
    const rnd = seeded(1234);
    const pairs: EyePair[] = [];
    const pad = this.cell * 0.5;
    for (let i = 0; i < 400 && pairs.length < 30; i++) {
      const x = rnd() * this.W;
      const y = rnd() * this.H;
      if (x > this.bx - pad && x < this.bx + this.size + pad && y > this.by - pad && y < this.by + this.size + pad) continue;
      pairs.push({ x, y, s: 0.6 + rnd() * 0.8, ph: rnd() * 10 });
    }
    this.eyePairs = pairs;
  }

  private buildBoard(): void {
    const { size, cell, dpr } = this;
    const f = cell * FRAME;
    const [c, ctx] = makeCanvas((size + f * 2) * dpr, (size + f * 2) * dpr);
    ctx.scale(dpr, dpr);
    ctx.translate(f, f);
    const rnd = seeded(9001);

    // frame
    const fg = ctx.createLinearGradient(0, -f, 0, size + f);
    fg.addColorStop(0, '#241a17');
    fg.addColorStop(1, '#0c0807');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.roundRect(-f, -f, size + f * 2, size + f * 2, cell * 0.16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(170,34,26,0.4)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-f + cell * 0.1, -f + cell * 0.1, size + f * 2 - cell * 0.2, size + f * 2 - cell * 0.2);

    // squares
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const light = (x + y) % 2 === 0;
        const px = x * cell;
        const py = y * cell;
        const g = ctx.createLinearGradient(px, py, px + cell, py + cell);
        if (light) {
          g.addColorStop(0, '#56473e');
          g.addColorStop(1, '#463932');
        } else {
          g.addColorStop(0, '#201916');
          g.addColorStop(1, '#16110f');
        }
        ctx.fillStyle = g;
        ctx.fillRect(px, py, cell, cell);
        for (let i = 0; i < 7; i++) {
          ctx.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,220,190,0.045)';
          const r = 1 + rnd() * cell * 0.05;
          ctx.fillRect(px + rnd() * cell, py + rnd() * cell, r, r);
        }
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, cell - 1, cell - 1);
      }
    }

    // cracks
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 7; i++) {
      let x = rnd() * size;
      let y = rnd() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let j = 0; j < 6; j++) {
        x += (rnd() - 0.5) * cell * 0.7;
        y += (rnd() - 0.5) * cell * 0.7;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // coordinates
    ctx.fillStyle = 'rgba(196,84,60,0.6)';
    ctx.font = `700 ${Math.max(8, cell * 0.2)}px Cinzel, "Times New Roman", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 8; i++) {
      ctx.fillText(String.fromCharCode(97 + i), i * cell + cell / 2, size + f * 0.52);
      ctx.fillText(String(8 - i), -f * 0.52, i * cell + cell / 2);
    }

    // inner shadow
    const sh = ctx.createLinearGradient(0, 0, 0, size);
    sh.addColorStop(0, 'rgba(0,0,0,0.58)');
    sh.addColorStop(0.18, 'rgba(0,0,0,0)');
    sh.addColorStop(0.84, 'rgba(0,0,0,0)');
    sh.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = sh;
    ctx.fillRect(0, 0, size, size);
    const shH = ctx.createLinearGradient(0, 0, size, 0);
    shH.addColorStop(0, 'rgba(0,0,0,0.42)');
    shH.addColorStop(0.14, 'rgba(0,0,0,0)');
    shH.addColorStop(0.86, 'rgba(0,0,0,0)');
    shH.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = shH;
    ctx.fillRect(0, 0, size, size);
    this.boardSprite = c;
  }

  private buildSprites(): void {
    const px = Math.ceil(this.cell * UNIT * SPRITE * this.dpr);
    this.sprites.clear();
    for (const t of TYPES) {
      for (const v of VARIANTS) {
        const [c, ctx] = makeCanvas(px, px);
        paintPiece(ctx, t, v, px);
        this.sprites.set(t + v, c);
      }
    }
  }

  // ---------------------------------------------------------------- effects

  burst(kind: 'blood' | 'ember' | 'dust' | 'shard' | 'wisp' | 'ash', x: number, y: number, n: number, color?: string, speed = 1): void {
    for (let i = 0; i < n; i++) {
      if (this.particles.length > 700) return;
      const a = Math.random() * TAU;
      const r = Math.random();
      let p: Particle;
      switch (kind) {
        case 'blood':
          p = { k: K_BLOOD, x, y, vx: Math.cos(a) * (1.5 + r * 5) * speed, vy: Math.sin(a) * (1.5 + r * 5) * speed - 1.5, life: 0.45 + Math.random() * 0.45, max: 0.9, size: 0.03 + Math.random() * 0.06, color: color ?? (Math.random() < 0.5 ? '#b00e16' : '#5e0509'), rot: 0, vr: 0, g: 13, drag: 1.2 };
          break;
        case 'ember':
          p = { k: K_EMBER, x, y, vx: Math.cos(a) * r * 1.6 * speed, vy: -0.8 - Math.random() * 2.6 * speed, life: 0.5 + Math.random() * 0.8, max: 1.3, size: 0.025 + Math.random() * 0.04, color: color ?? (Math.random() < 0.5 ? '#ff8a34' : '#ff3a1c'), rot: 0, vr: 0, g: -0.6, drag: 1.4 };
          break;
        case 'dust':
          p = { k: K_DUST, x: x + (Math.random() - 0.5) * 0.3, y: y + (Math.random() - 0.5) * 0.2, vx: Math.cos(a) * r * 1.2 * speed, vy: Math.sin(a) * r * 0.6 * speed - 0.3, life: 0.35 + Math.random() * 0.35, max: 0.7, size: 0.1 + Math.random() * 0.12, color: color ?? 'rgba(210,190,170,1)', rot: 0, vr: 0, g: -0.3, drag: 3 };
          break;
        case 'shard':
          p = { k: K_SHARD, x, y, vx: Math.cos(a) * (1.5 + r * 5) * speed, vy: Math.sin(a) * (1.5 + r * 5) * speed - 2, life: 0.5 + Math.random() * 0.5, max: 1, size: 0.05 + Math.random() * 0.09, color: color ?? '#e9dfca', rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 18, g: 14, drag: 0.8 };
          break;
        case 'wisp':
          p = { k: K_WISP, x: x + (Math.random() - 0.5) * 0.4, y, vx: (Math.random() - 0.5) * 0.8, vy: -0.6 - Math.random() * 1.2, life: 0.9 + Math.random() * 0.8, max: 1.7, size: 0.05 + Math.random() * 0.07, color: color ?? '#cfe4ff', rot: Math.random() * TAU, vr: 2, g: -0.5, drag: 0.6 };
          break;
        default:
          p = { k: K_ASH, x: x + (Math.random() - 0.5) * 0.6, y: y + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 0.9, vy: -0.3 - Math.random() * 0.9, life: 0.8 + Math.random() * 1.2, max: 2, size: 0.02 + Math.random() * 0.03, color: color ?? '#8d8580', rot: 0, vr: 0, g: -0.2, drag: 0.8 };
      }
      p.max = p.life;
      this.particles.push(p);
    }
  }

  /** A stain that stays on the board until the night ends. */
  splat(x: number, y: number, amount: number): void {
    const ctx = this.decalCtx;
    const d = this.dpr;
    const cx = (x + 0.5) * this.cell * d;
    const cy = (y + 0.5) * this.cell * d;
    const u = this.cell * d;
    for (let i = 0; i < 9 * amount; i++) {
      const a = Math.random() * TAU;
      const r = Math.pow(Math.random(), 1.6) * u * 0.42;
      ctx.fillStyle = Math.random() < 0.4 ? 'rgba(58,2,5,0.7)' : 'rgba(120,6,12,0.55)';
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r, (1 + Math.random() * 5) * u * 0.02 * (1 + amount * 0.3), (1 + Math.random() * 4) * u * 0.02 * (1 + amount * 0.3), a, 0, TAU);
      ctx.fill();
    }
  }

  fadeDecals(): void {
    this.decalFading = true;
  }

  text(x: number, y: number, text: string, color: string, size = 1): void {
    this.texts.push({ x, y, text, color, size, life: 1.1, max: 1.1 });
  }

  ring(x: number, y: number, color: string, r0 = 0.2, r1 = 1.4, width = 3, life = 0.45): void {
    this.rings.push({ x, y, r0, r1, color, life, max: life, width });
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  clearEffects(): void {
    this.particles.length = 0;
    this.texts.length = 0;
    this.rings.length = 0;
  }

  update(dt: number, real: number): void {
    this.clock += real;
    this.trauma = Math.max(0, this.trauma - real * 1.7);
    const s = this.trauma * this.trauma * 15;
    this.shakeX = (Math.sin(this.clock * 97.3) + Math.sin(this.clock * 61.7 + 1.3)) * 0.5 * s;
    this.shakeY = (Math.sin(this.clock * 83.1 + 2.1) + Math.sin(this.clock * 71.9 + 0.4)) * 0.5 * s;
    this.red = Math.max(0, this.red - real * 1.6);
    this.white = Math.max(0, this.white - real * 4);
    if (this.decalFading) {
      this.decalAlpha -= dt * 0.9;
      if (this.decalAlpha <= 0) {
        this.decalAlpha = 1;
        this.decalFading = false;
        this.decalCtx.clearRect(0, 0, this.decal.width, this.decal.height);
      }
    }

    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) {
        ps[i] = ps[ps.length - 1];
        ps.pop();
        continue;
      }
      p.vy += p.g * dt;
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.k === K_DUST) p.size += dt * 0.5;
      if (p.k === K_WISP) p.vx += Math.sin(p.rot * 3) * dt * 1.5;
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const ft = this.texts[i];
      ft.life -= dt;
      ft.y -= dt * 0.7;
      if (ft.life <= 0) this.texts.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) this.rings.splice(i, 1);
    }
  }

  // ------------------------------------------------------------------ draw

  draw(rs: RenderState): void {
    const { ctx, W, H, dpr, cell, size } = this;
    if (W === 0 || size === 0) return;
    const t = rs.time;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#050304';
    ctx.fillRect(0, 0, W, H);
    const fog = ctx.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.72);
    fog.addColorStop(0, `rgba(${Math.round(64 + 50 * rs.dread)},10,12,${0.3 + 0.3 * rs.dread})`);
    fog.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, 0, W, H);
    this.drawFigure(rs, t);
    this.drawDarkEyes(rs, t);

    const z = this.zoom;
    const c = cell * z;
    const ox = this.bx + size / 2 - (size / 2) * z + this.shakeX;
    const oy = this.by + size / 2 - (size / 2) * z + this.shakeY;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(z, z);
    const f = cell * FRAME;
    if (this.boardSprite) ctx.drawImage(this.boardSprite, -f, -f, size + f * 2, size + f * 2);
    if (this.decalAlpha < 1) ctx.globalAlpha = Math.max(0, this.decalAlpha);
    ctx.drawImage(this.decal, 0, 0, size, size);
    ctx.globalAlpha = 1;

    this.drawMarks(rs, t);
    this.drawTelegraphs(rs, t);

    const order = rs.pieces.slice().sort((a, b) => a.ry - b.ry || a.id - b.id);
    for (const p of order) if (p.id !== rs.dragged) this.drawShadow(p, rs, t);
    for (const p of order) if (p.id !== rs.dragged) this.drawPiece(p, p.id === rs.selected);
    this.drawParticles(false);
    this.drawRings();
    ctx.restore();

    // darkness with tight pools of candlelight and drifting shadow mist
    const k = 1 / 4;
    const lctx = this.lightCtx;
    const lw = this.light.width;
    const lh = this.light.height;
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, lw, lh);
    lctx.fillStyle = `rgba(2,1,2,${rs.darkness})`;
    lctx.fillRect(0, 0, lw, lh);
    lctx.globalCompositeOperation = 'destination-out';
    for (const L of rs.lights) {
      const x = (ox + (L.x + 0.5) * c) * k;
      const y = (oy + (L.y + 0.5) * c) * k;
      const r = L.r * c * k;
      const g = lctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(0,0,0,${L.a})`);
      g.addColorStop(0.36, `rgba(0,0,0,${L.a * 0.56})`);
      g.addColorStop(0.7, `rgba(0,0,0,${L.a * 0.16})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = g;
      lctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // drifting shadow clouds that curl into the edges of the candlelight
    lctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 4; i++) {
      const mx = (ox + (4 + Math.sin(t * 0.27 + i * 1.9) * 3.4) * c) * k;
      const my = (oy + (2.6 + Math.cos(t * 0.21 + i * 2.3) * 2.6) * c) * k;
      const mr = c * 2.8 * k;
      const mg = lctx.createRadialGradient(mx, my, 0, mx, my, mr);
      mg.addColorStop(0, `rgba(2,0,2,${0.32 * rs.darkness})`);
      mg.addColorStop(1, 'rgba(2,0,2,0)');
      lctx.fillStyle = mg;
      lctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    }
    ctx.drawImage(this.light, 0, 0, W, H);

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(z, z);
    this.drawNightMarks(rs, t);
    ctx.restore();

    ctx.globalCompositeOperation = 'lighter';
    for (const L of rs.lights) {
      const r = L.r * c * 0.9;
      ctx.globalAlpha = Math.min(1, L.a * 0.4 * rs.glow);
      ctx.drawImage(this.glow, ox + (L.x + 0.5) * c - r, oy + (L.y + 0.5) * c - r, r * 2, r * 2);
    }
    // the eyes of the dark are not dimmed by it
    for (const p of rs.pieces) {
      if (p.variant === 'w' || p.eye <= 0.02 || p.alpha <= 0.02) continue;
      const e = p.eye * p.alpha * (1 - p.blink * 0.85);
      const unit = c * UNIT * p.scale;
      const bx = ox + (p.rx + 0.5) * c;
      const by = oy + (p.ry + 0.5) * c + c * 0.42 * p.scale - p.lift * c * 0.22;
      const big = p.variant === 'boss' ? 0.13 : 0.09;
      const u = unit / 100;
      for (const [ex, ey] of EYES[p.type]) {
        const x = bx + (ex - 50 + p.lookX * 1.5) * u;
        const y = by + (ey - 92 + p.lookY * 1.1) * u;
        const r = unit * big * (0.55 + 0.45 * e);
        const open = 1 - p.blink * 0.85;
        ctx.globalAlpha = Math.min(1, e);
        ctx.drawImage(this.eyeGlow, x - r, y - r * open, r * 2, r * 2 * open);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (rs.dragged >= 0) {
      const p = rs.pieces.find((q) => q.id === rs.dragged);
      if (p) {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(z, z);
        this.drawPiece(p, true);
        ctx.restore();
      }
    }

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(z, z);
    this.drawParticles(true);
    ctx.restore();

    this.drawTexts(ox, oy, c);

    // Heavy horror vignette closing in around the edges
    const vcx = this.bx + size / 2;
    const vcy = this.by + size * 0.58;
    const vr = Math.hypot(Math.max(vcx, W - vcx), Math.max(vcy, H - vcy));
    const vg = ctx.createRadialGradient(vcx, vcy, 0, vcx, vcy, vr);
    vg.addColorStop(0.32, 'rgba(0,0,0,0)');
    vg.addColorStop(0.68, 'rgba(0,0,0,0.56)');
    vg.addColorStop(1, 'rgba(0,0,0,0.95)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    if (this.grainPattern) {
      const gx = Math.floor(Math.random() * 192);
      const gy = Math.floor(Math.random() * 192);
      ctx.save();
      ctx.globalAlpha = 0.065;
      ctx.translate(-gx, -gy);
      ctx.fillStyle = this.grainPattern;
      ctx.fillRect(0, 0, W + 192, H + 192);
      ctx.restore();
    }
    if (this.red > 0.01) {
      ctx.fillStyle = `rgba(170,0,8,${Math.min(0.6, this.red * 0.6)})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.white > 0.01) {
      ctx.fillStyle = `rgba(255,238,224,${Math.min(0.5, this.white * 0.5)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  private drawFigure(rs: RenderState, t: number): void {
    if (rs.dread <= 0.01) return;
    const { ctx, W, H } = this;
    const sc = (H / 400) * (0.9 + 0.1 * rs.dread);
    const cx = W / 2 + Math.sin(t * 0.31) * 5;
    const top = H * 0.05 + (1 - rs.dread) * H * 0.12;
    ctx.save();
    ctx.translate(cx, top);
    ctx.scale(sc, sc);
    ctx.globalAlpha = Math.min(1, rs.dread);
    const body = new Path2D('M-70,130 C-70,60 -46,22 -20,2 L-24,-18 L-15,-46 L-7,-27 L0,-56 L7,-27 L15,-46 L24,-18 L20,2 C46,22 70,60 70,130 Z');
    const g = ctx.createLinearGradient(0, -56, 0, 130);
    g.addColorStop(0, '#1c0809');
    g.addColorStop(1, '#040203');
    ctx.fillStyle = g;
    ctx.fill(body);
    ctx.strokeStyle = 'rgba(190,30,24,0.28)';
    ctx.lineWidth = 1.2;
    ctx.stroke(body);
    ctx.globalCompositeOperation = 'lighter';
    const blink = Math.sin(t * 0.9) > 0.985 ? 0.1 : 1;
    ctx.globalAlpha = rs.dread;
    for (const sx of [-9, 9]) ctx.drawImage(this.eyeGlow, sx - 9, -16 - 9 * blink, 18, 18 * blink);
    ctx.restore();
  }

  private drawDarkEyes(rs: RenderState, t: number): void {
    const { ctx } = this;
    const n = Math.min(this.eyePairs.length, Math.round(rs.eyes));
    if (n <= 0) return;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const e = this.eyePairs[i];
      const fade = Math.max(0, Math.min(1, (rs.eyes - i) * 0.6));
      const a = (0.3 + 0.3 * Math.sin(t * 0.7 + e.ph * 3)) * fade;
      if (a <= 0.02) continue;
      const blink = (t * 0.21 + e.ph) % 1 < 0.035 ? 0.1 : 1;
      let lx = 0;
      let ly = 0;
      if (rs.pointer) {
        const dx = rs.pointer.x - e.x;
        const dy = rs.pointer.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        lx = (dx / d) * 2;
        ly = (dy / d) * 1.5;
      }
      const r = 4.2 * e.s;
      const gap = 6.5 * e.s;
      ctx.globalAlpha = a;
      ctx.drawImage(this.eyeGlow, e.x - gap - r + lx, e.y - r * blink + ly, r * 2, r * 2 * blink);
      ctx.drawImage(this.eyeGlow, e.x + gap - r + lx, e.y - r * blink + ly, r * 2, r * 2 * blink);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawMarks(rs: RenderState, t: number): void {
    const { ctx, cell } = this;
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    if (rs.last) {
      ctx.fillStyle = 'rgba(210,80,44,0.16)';
      ctx.fillRect(rs.last.fx * cell, rs.last.fy * cell, cell, cell);
      ctx.fillRect(rs.last.tx * cell, rs.last.ty * cell, cell, cell);
    }
    if (rs.check && rs.king) {
      const x = (rs.king.x + 0.5) * cell;
      const y = (rs.king.y + 0.5) * cell;
      const g = ctx.createRadialGradient(x, y, 0, x, y, cell * 1.1);
      g.addColorStop(0, `rgba(255,30,24,${0.45 + 0.3 * pulse})`);
      g.addColorStop(1, 'rgba(255,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - cell * 1.1, y - cell * 1.1, cell * 2.2, cell * 2.2);
    }
    if (rs.boss) {
      const x = (rs.boss.x + 0.5) * cell;
      const y = (rs.boss.y + 0.5) * cell;
      ctx.save();
      ctx.translate(x, y);
      if (rs.boss.guarded) {
        ctx.rotate(t * 0.7);
        ctx.strokeStyle = 'rgba(200,26,22,0.6)';
        ctx.lineWidth = cell * 0.045;
        ctx.setLineDash([cell * 0.16, cell * 0.1]);
        ctx.beginPath();
        ctx.arc(0, 0, cell * 0.62, 0, TAU);
        ctx.stroke();
      } else {
        ctx.strokeStyle = `rgba(255,196,96,${0.55 + 0.45 * pulse})`;
        ctx.lineWidth = cell * 0.05;
        ctx.beginPath();
        ctx.arc(0, 0, cell * (0.56 + 0.08 * pulse), 0, TAU);
        ctx.stroke();
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, cell);
        g.addColorStop(0, 'rgba(255,180,80,0.3)');
        g.addColorStop(1, 'rgba(255,180,80,0)');
        ctx.fillStyle = g;
        ctx.fillRect(-cell, -cell, cell * 2, cell * 2);
      }
      ctx.restore();
    }
    if (rs.hint) {
      const x = (rs.hint.x + 0.5) * cell;
      const y = (rs.hint.y + 0.5) * cell;
      ctx.strokeStyle = `rgba(255,206,120,${0.35 + 0.5 * pulse})`;
      ctx.lineWidth = cell * 0.05;
      ctx.beginPath();
      ctx.arc(x, y, cell * (0.44 + 0.08 * pulse), 0, TAU);
      ctx.stroke();
    }
    if (rs.selected >= 0) {
      const p = rs.pieces.find((q) => q.id === rs.selected);
      if (p) {
        const x = (p.rx + 0.5) * cell;
        const y = (p.ry + 0.5) * cell;
        const g = ctx.createRadialGradient(x, y, 0, x, y, cell * 0.9);
        g.addColorStop(0, 'rgba(255,196,110,0.42)');
        g.addColorStop(1, 'rgba(255,196,110,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - cell, y - cell, cell * 2, cell * 2);
      }
    }
    for (const m of rs.marks) {
      const x = (m.x + 0.5) * cell;
      const y = (m.y + 0.5) * cell;
      if (m.capture) {
        ctx.strokeStyle = m.king ? `rgba(255,200,100,${0.7 + 0.3 * pulse})` : `rgba(255,50,40,${0.6 + 0.4 * pulse})`;
        ctx.lineWidth = cell * 0.07;
        ctx.beginPath();
        ctx.arc(x, y, cell * (0.4 + 0.04 * pulse), 0, TAU);
        ctx.stroke();
      } else {
        const r = cell * (0.14 + 0.025 * pulse);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2);
        g.addColorStop(0, 'rgba(255,214,140,0.95)');
        g.addColorStop(0.5, 'rgba(255,160,70,0.5)');
        g.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r * 2, y - r * 2, r * 4, r * 4);
      }
    }
    if (rs.pre) {
      ctx.strokeStyle = `rgba(160,205,255,${0.5 + 0.4 * pulse})`;
      ctx.lineWidth = cell * 0.05;
      ctx.beginPath();
      ctx.arc((rs.pre.x + 0.5) * cell, (rs.pre.y + 0.5) * cell, cell * 0.44, 0, TAU);
      ctx.stroke();
      if (rs.pre.target) {
        ctx.setLineDash([cell * 0.12, cell * 0.09]);
        ctx.beginPath();
        ctx.arc((rs.pre.tx + 0.5) * cell, (rs.pre.ty + 0.5) * cell, cell * 0.34, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    const target = rs.cursor ?? rs.hover;
    if (target) {
      const x = target.x * cell;
      const y = target.y * cell;
      const l = cell * 0.24;
      ctx.strokeStyle = rs.cursor ? 'rgba(255,220,160,0.95)' : 'rgba(255,220,160,0.5)';
      ctx.lineWidth = cell * 0.045;
      ctx.beginPath();
      for (const [sx, sy, dx, dy] of [
        [x, y, 1, 1],
        [x + cell, y, -1, 1],
        [x, y + cell, 1, -1],
        [x + cell, y + cell, -1, -1],
      ]) {
        ctx.moveTo(sx + dx * l, sy);
        ctx.lineTo(sx, sy);
        ctx.lineTo(sx, sy + dy * l);
      }
      ctx.stroke();
    }
  }

  private drawTelegraphs(rs: RenderState, t: number): void {
    const { ctx, cell } = this;
    for (const tg of rs.telegraphs) {
      const x = (tg.x + 0.5) * cell;
      const y = (tg.y + 0.5) * cell;
      const g = ctx.createRadialGradient(x, y, 0, x, y, cell * 0.62);
      g.addColorStop(0, 'rgba(0,0,0,0.92)');
      g.addColorStop(0.7, 'rgba(40,0,4,0.6)');
      g.addColorStop(1, 'rgba(40,0,4,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - cell * 0.7, y - cell * 0.7, cell * 1.4, cell * 1.4);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * 2.2);
      ctx.strokeStyle = 'rgba(220,40,30,0.75)';
      ctx.lineWidth = cell * 0.035;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, cell * (0.2 + i * 0.1), i * 2.1, i * 2.1 + 1.9);
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalCompositeOperation = 'lighter';
      const open = 0.6 + 0.4 * Math.sin(t * 5 + tg.x);
      ctx.globalAlpha = 0.85;
      const r = cell * 0.1;
      ctx.drawImage(this.eyeGlow, x - cell * 0.13 - r, y - r * open, r * 2, r * 2 * open);
      ctx.drawImage(this.eyeGlow, x + cell * 0.13 - r, y - r * open, r * 2, r * 2 * open);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  /** Faint tactical glimmers and portal eyes that pierce through deep darkness. */
  private drawNightMarks(rs: RenderState, t: number): void {
    const { ctx, cell } = this;
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);

    for (const tg of rs.telegraphs) {
      const x = (tg.x + 0.5) * cell;
      const y = (tg.y + 0.5) * cell;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * 2.2);
      ctx.strokeStyle = 'rgba(205,34,26,0.55)';
      ctx.lineWidth = cell * 0.032;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, cell * (0.2 + i * 0.1), i * 2.1, i * 2.1 + 1.9);
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalCompositeOperation = 'lighter';
      const open = 0.6 + 0.4 * Math.sin(t * 5 + tg.x);
      ctx.globalAlpha = 0.9;
      const r = cell * 0.11;
      ctx.drawImage(this.eyeGlow, x - cell * 0.13 - r, y - r * open, r * 2, r * 2 * open);
      ctx.drawImage(this.eyeGlow, x + cell * 0.13 - r, y - r * open, r * 2, r * 2 * open);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    if (rs.boss) {
      const x = (rs.boss.x + 0.5) * cell;
      const y = (rs.boss.y + 0.5) * cell;
      ctx.save();
      ctx.translate(x, y);
      if (rs.boss.guarded) {
        ctx.rotate(t * 0.7);
        ctx.strokeStyle = 'rgba(190,24,20,0.38)';
        ctx.lineWidth = cell * 0.04;
        ctx.setLineDash([cell * 0.16, cell * 0.1]);
        ctx.beginPath();
        ctx.arc(0, 0, cell * 0.62, 0, TAU);
        ctx.stroke();
      } else {
        ctx.strokeStyle = `rgba(255,190,88,${0.38 + 0.32 * pulse})`;
        ctx.lineWidth = cell * 0.045;
        ctx.beginPath();
        ctx.arc(0, 0, cell * (0.56 + 0.08 * pulse), 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const m of rs.marks) {
      const x = (m.x + 0.5) * cell;
      const y = (m.y + 0.5) * cell;
      if (m.capture) {
        ctx.strokeStyle = m.king ? `rgba(255,200,100,${0.55 + 0.3 * pulse})` : `rgba(235,44,34,${0.5 + 0.35 * pulse})`;
        ctx.lineWidth = cell * 0.06;
        ctx.beginPath();
        ctx.arc(x, y, cell * (0.4 + 0.04 * pulse), 0, TAU);
        ctx.stroke();
      } else {
        const r = cell * (0.12 + 0.02 * pulse);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.9);
        g.addColorStop(0, 'rgba(255,206,128,0.68)');
        g.addColorStop(0.5, 'rgba(255,146,58,0.3)');
        g.addColorStop(1, 'rgba(255,110,30,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r * 2, y - r * 2, r * 4, r * 4);
      }
    }

    if (rs.pre) {
      ctx.strokeStyle = `rgba(160,205,255,${0.42 + 0.3 * pulse})`;
      ctx.lineWidth = cell * 0.045;
      ctx.beginPath();
      ctx.arc((rs.pre.x + 0.5) * cell, (rs.pre.y + 0.5) * cell, cell * 0.44, 0, TAU);
      ctx.stroke();
      if (rs.pre.target) {
        ctx.setLineDash([cell * 0.12, cell * 0.09]);
        ctx.beginPath();
        ctx.arc((rs.pre.tx + 0.5) * cell, (rs.pre.ty + 0.5) * cell, cell * 0.34, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    const target = rs.cursor ?? rs.hover;
    if (target) {
      const x = target.x * cell;
      const y = target.y * cell;
      const l = cell * 0.24;
      ctx.strokeStyle = rs.cursor ? 'rgba(255,220,160,0.78)' : 'rgba(255,220,160,0.36)';
      ctx.lineWidth = cell * 0.04;
      ctx.beginPath();
      for (const [sx, sy, dx, dy] of [
        [x, y, 1, 1],
        [x + cell, y, -1, 1],
        [x, y + cell, 1, -1],
        [x + cell, y + cell, -1, -1],
      ]) {
        ctx.moveTo(sx + dx * l, sy);
        ctx.lineTo(sx, sy);
        ctx.lineTo(sx, sy + dy * l);
      }
      ctx.stroke();
    }
  }

  /** Elongated directional shadow cast across the stone away from the candlelight. */
  private drawShadow(p: ViewPiece, rs: RenderState, t: number): void {
    if (p.alpha <= 0.01) return;
    const sh = this.sprites.get(p.type + 'shadow');
    if (!sh) return;
    const { ctx, cell } = this;
    const unit = cell * UNIT * p.scale;
    const cx = (p.rx + 0.5) * cell;
    const base = (p.ry + 0.5) * cell + cell * 0.42 * p.scale;
    const swayX = Math.sin(t * 7.3 + p.id * 1.7) * 0.06;
    const swayY = Math.cos(t * 5.9 + p.id * 1.1) * 0.04;

    let dx = 0;
    let dy = -0.75;
    if (p.variant === 'w') {
      const kx = rs.king ? rs.king.x : 4;
      dx = (p.rx - kx) * 0.24 + swayX;
      dy = -0.72 + swayY;
    } else if (rs.lights.length > 0) {
      let best = rs.lights[0];
      let bd = 999;
      for (const L of rs.lights) {
        const d = Math.hypot(p.rx - L.x, p.ry - L.y);
        if (d < bd) {
          bd = d;
          best = L;
        }
      }
      dx = p.rx - (best.x + swayX);
      dy = p.ry - (best.y + swayY);
      if (Math.hypot(dx, dy) < 0.25) dy = -0.6;
    }
    const dist = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const len = (0.62 + Math.min(0.75, dist * 0.18)) * (1 - p.lift * 0.25);

    ctx.save();
    ctx.globalAlpha = 0.62 * p.alpha * (1 - p.lift * 0.4);
    ctx.translate(cx + p.lift * cell * 0.08, base);
    ctx.rotate(angle + Math.PI / 2);
    ctx.scale(0.86, len);
    ctx.drawImage(sh, -unit * 0.5, -unit * 0.92, unit, unit);
    ctx.restore();
  }

  private drawPiece(p: ViewPiece, selected: boolean): void {
    if (p.alpha <= 0.01) return;
    const { ctx, cell } = this;
    const sprite = this.sprites.get(p.type + p.variant);
    if (!sprite) return;
    const unit = cell * UNIT * p.scale;
    const cx = (p.rx + 0.5) * cell;
    const base = (p.ry + 0.5) * cell + cell * 0.42 * p.scale;
    const liftPx = p.lift * cell * 0.22;

    ctx.fillStyle = `rgba(0,0,0,${0.68 * p.alpha * (1 - p.lift * 0.45)})`;
    ctx.beginPath();
    const sr = cell * 0.36 * p.scale * (1 - p.lift * 0.2);
    ctx.ellipse(cx + p.lift * cell * 0.06, base + cell * 0.015, sr, sr * 0.32, 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.translate(cx, base - liftPx);
    if (p.rot) ctx.rotate(p.rot);
    ctx.scale(1 + p.squash * 0.14, 1 - p.squash * 0.18);
    ctx.drawImage(sprite, -unit * 0.5, -unit * 0.92, unit, unit);
    if (p.flash > 0.02) {
      const fs = this.sprites.get(p.type + 'flash');
      if (fs) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(1, p.flash) * p.alpha;
        ctx.drawImage(fs, -unit * 0.5, -unit * 0.92, unit, unit);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.restore();
    if (selected && p.lift < 0.05) {
      ctx.strokeStyle = 'rgba(255,214,140,0.5)';
      ctx.lineWidth = cell * 0.03;
      ctx.beginPath();
      ctx.ellipse(cx, base, cell * 0.36, cell * 0.11, 0, 0, TAU);
      ctx.stroke();
    }
  }

  private drawParticles(additive: boolean): void {
    const { ctx, cell } = this;
    for (const p of this.particles) {
      const isAdd = p.k === K_EMBER;
      if (isAdd !== additive) continue;
      const a = Math.max(0, Math.min(1, (p.life / p.max) * 1.6));
      const x = p.x * cell;
      const y = p.y * cell;
      const s = p.size * cell;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      switch (p.k) {
        case K_BLOOD:
          ctx.beginPath();
          ctx.arc(x, y, s, 0, TAU);
          ctx.fill();
          break;
        case K_EMBER:
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillRect(x - s, y - s, s * 2, s * 2);
          ctx.globalCompositeOperation = 'source-over';
          break;
        case K_DUST:
          ctx.globalAlpha = a * 0.22;
          ctx.beginPath();
          ctx.arc(x, y, s, 0, TAU);
          ctx.fill();
          break;
        case K_SHARD:
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(p.rot);
          ctx.beginPath();
          ctx.moveTo(-s, s * 0.6);
          ctx.lineTo(0, -s);
          ctx.lineTo(s, s * 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          break;
        case K_WISP:
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a * 0.5;
          ctx.beginPath();
          ctx.arc(x, y, s * (1.4 - a * 0.6), 0, TAU);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
          break;
        default:
          ctx.fillRect(x - s, y - s, s * 2, s * 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawRings(): void {
    const { ctx, cell } = this;
    for (const r of this.rings) {
      const k = 1 - r.life / r.max;
      const rad = (r.r0 + (r.r1 - r.r0) * ease.outCubic(k)) * cell;
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - k * 0.6);
      ctx.beginPath();
      ctx.arc((r.x + 0.5) * cell, (r.y + 0.5) * cell, rad, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawTexts(ox: number, oy: number, c: number): void {
    const { ctx } = this;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const ft of this.texts) {
      const k = ft.life / ft.max;
      const a = Math.max(0, Math.min(1, k * 2.2));
      const pop = k > 0.85 ? 1 + (k - 0.85) * 3 : 1;
      ctx.font = `900 ${Math.round(c * 0.3 * ft.size * pop)}px Cinzel, "Times New Roman", serif`;
      const x = ox + (ft.x + 0.5) * c;
      const y = oy + (ft.y + 0.5) * c;
      ctx.globalAlpha = a;
      ctx.lineWidth = Math.max(3, c * 0.08);
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(ft.text, x, y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, x, y);
    }
    ctx.globalAlpha = 1;
  }
}
