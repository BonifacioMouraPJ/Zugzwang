import type { PieceType } from './types';

// All pieces are drawn in a 100x100 box, facing left, with the base resting on y = 92.

const BASE_R = 'L72,77 L72,80 L78,83 Q82,85 82,89 L82,92 L18,92 L18,89 Q18,85 22,83 L28,80 L28,77';
const BALL = (x: number, y: number, r: number) => ` M${x - r},${y} a${r},${r} 0 1 1 ${r * 2},0 a${r},${r} 0 1 1 ${-r * 2},0 Z`;

export const PIECE_PATHS: Record<PieceType, string> = {
  p: 'M37,30 A13,13 0 0 1 63,30 A13,13 0 0 1 60,38.4 L70,42 L70,47 L63,51 L70,77 ' + BASE_R + ' L30,77 L37,51 L30,47 L30,42 L40,38.4 A13,13 0 0 1 37,30 Z',
  r: 'M26,14 L38,14 L38,22 L44,22 L44,14 L56,14 L56,22 L62,22 L62,14 L74,14 L74,34 L66,38 L68,77 ' + BASE_R + ' L32,77 L34,38 L26,34 Z',
  b: 'M50,14 C58,22 66,30 66,39 C66,45 62,49 58,52 L64,54 L64,59 L60,62 L68,77 ' + BASE_R + ' L32,77 L40,62 L36,59 L36,54 L42,52 C38,49 34,45 34,39 C34,30 42,22 50,14 Z' + BALL(50, 11, 4.5),
  n: 'M30,77 C33,67 44,60 46,50 L30,53 L21,57 Q14,53 17,45 L24,36 C28,28 36,21 45,17 L47,6 L55,15 C66,20 74,34 74,50 C74,62 72,70 70,77 ' + BASE_R + ' L30,77 Z',
  q: 'M24,26 L30,38 L34,20 L43,36 L50,16 L57,36 L66,20 L70,38 L76,26 L70,52 L66,56 L66,60 L70,77 ' + BASE_R + ' L30,77 L34,60 L34,56 L30,52 Z' + BALL(23, 23, 3.5) + BALL(34, 17, 3.5) + BALL(50, 13, 3.5) + BALL(66, 17, 3.5) + BALL(77, 23, 3.5),
  k: 'M47,4 L53,4 L53,9 L59,9 L59,15 L53,15 L53,21 C60,22 68,24 72,30 L68,50 L64,55 L64,60 L70,77 ' + BASE_R + ' L30,77 L36,60 L36,55 L32,50 L28,30 C32,24 40,22 47,21 L47,15 L41,15 L41,9 L47,9 Z',
};

export const PIECE_DETAIL: Record<PieceType, string> = {
  p: 'M31,47 H69 M30,80 H70',
  r: 'M27,34 H73 M35,38 H65 M29,80 H71',
  b: 'M53,24 L58,35 M37,59 H63 M29,80 H71',
  n: 'M58,22 C66,30 68,44 66,60 M29,80 H71',
  q: 'M31,52 H69 M35,56 H65 M29,80 H71',
  k: 'M33,50 H67 M36,55 H64 M29,80 H71',
};

/** Where the eyes sit, in piece units. */
export const EYES: Record<PieceType, ReadonlyArray<readonly [number, number]>> = {
  p: [[44, 29], [56, 29]],
  r: [[41, 28], [59, 28]],
  b: [[44, 37], [56, 37]],
  n: [[33, 31]],
  q: [[43, 43], [57, 43]],
  k: [[43, 38], [57, 38]],
};

/** Small glyphs for the boons that are not pieces. */
export const ICON_PATHS: Record<string, string> = {
  candle: 'M44,46 H56 V84 H44 Z M50,6 C59,18 61,30 50,42 C39,30 41,18 50,6 Z M34,84 H66 V92 H34 Z',
  ward: 'M50,5 L59,31 L87,31 L65,48 L73,76 L50,60 L27,76 L35,48 L13,31 L41,31 Z',
  nerve: 'M50,90 C18,66 6,48 6,33 C6,18 17,8 30,8 C39,8 46,13 50,22 C54,13 61,8 70,8 C83,8 94,18 94,33 C94,48 82,66 50,90 Z',
  pyre: 'M50,3 C57,22 80,34 80,60 C80,80 67,93 50,93 C33,93 20,80 20,60 C20,48 26,40 33,33 C33,44 37,50 44,53 C39,34 44,16 50,3 Z',
  return: 'M50,6 L80,40 H62 V64 H38 V40 H20 Z M38,72 H62 V92 H38 Z',
};

export type Variant = 'w' | 'b' | 'fallen' | 'boss' | 'flash' | 'shadow';

interface Palette {
  a: string;
  b: string;
  c: string;
  d: string;
  line: string;
  detail: string;
  rim: string | null;
}

const PALETTES: Record<Variant, Palette> = {
  w: { a: '#fff9ea', b: '#ebe0c9', c: '#b9aa8c', d: '#7a6c57', line: '#17110d', detail: 'rgba(40,28,20,0.5)', rim: null },
  b: { a: '#381513', b: '#1a0c0b', c: '#0b0606', d: '#040202', line: '#741212', detail: 'rgba(150,30,26,0.45)', rim: 'rgba(205,40,28,0.42)' },
  fallen: { a: '#948da3', b: '#5e586e', c: '#332f3e', d: '#17141d', line: '#0b0910', detail: 'rgba(15,10,20,0.55)', rim: 'rgba(190,40,60,0.28)' },
  boss: { a: '#4f1414', b: '#230909', c: '#0e0505', d: '#040202', line: '#cc2626', detail: 'rgba(220,64,40,0.6)', rim: 'rgba(245,64,40,0.55)' },
  flash: { a: '#ffffff', b: '#ffffff', c: '#ffffff', d: '#ffffff', line: '#ffffff', detail: 'rgba(255,255,255,0)', rim: null },
  shadow: { a: '#000000', b: '#000000', c: '#000000', d: '#000000', line: 'rgba(0,0,0,0)', detail: 'rgba(0,0,0,0)', rim: null },
};

const pathCache = new Map<string, Path2D>();
function cachedPath(d: string): Path2D {
  let p = pathCache.get(d);
  if (!p) {
    p = new Path2D(d);
    pathCache.set(d, p);
  }
  return p;
}

/** Paints a piece into a `size` x `size` box. */
export function paintPiece(ctx: CanvasRenderingContext2D, type: PieceType, variant: Variant, size: number): void {
  const pal = PALETTES[variant];
  const path = cachedPath(PIECE_PATHS[type]);
  ctx.save();
  ctx.scale(size / 100, size / 100);
  if (variant === 'shadow') {
    const sg = ctx.createLinearGradient(0, 92, 0, 4);
    sg.addColorStop(0, 'rgba(0,0,0,0.88)');
    sg.addColorStop(0.45, 'rgba(0,0,0,0.48)');
    sg.addColorStop(1, 'rgba(0,0,0,0.04)');
    ctx.fillStyle = sg;
    ctx.fill(path);
    ctx.restore();
    return;
  }
  const g = ctx.createLinearGradient(22, 0, 80, 0);
  g.addColorStop(0, pal.a);
  g.addColorStop(0.35, pal.b);
  g.addColorStop(0.75, pal.c);
  g.addColorStop(1, pal.d);
  ctx.fillStyle = g;
  ctx.fill(path);

  ctx.save();
  ctx.clip(path);
  const v = ctx.createLinearGradient(0, 0, 0, 92);
  v.addColorStop(0, 'rgba(255,255,255,0.10)');
  v.addColorStop(0.55, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, 100, 100);
  if (pal.rim) {
    const r = ctx.createLinearGradient(16, 0, 44, 0);
    r.addColorStop(0, pal.rim);
    r.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = r;
    ctx.fillRect(0, 0, 100, 100);
  }
  if (variant === 'w' || variant === 'fallen') {
    // hairline cracks
    ctx.strokeStyle = variant === 'w' ? 'rgba(60,44,30,0.4)' : 'rgba(10,6,14,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(40, 62);
    ctx.lineTo(45, 67);
    ctx.lineTo(42, 73);
    ctx.moveTo(45, 67);
    ctx.lineTo(51, 68);
    ctx.moveTo(58, 22);
    ctx.lineTo(61, 29);
    ctx.stroke();
  }
  ctx.restore();

  ctx.lineJoin = 'round';
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = pal.line;
  ctx.stroke(path);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = pal.detail;
  ctx.stroke(cachedPath(PIECE_DETAIL[type]));

  if (variant === 'w' || variant === 'fallen') {
    // hollow sockets
    ctx.fillStyle = variant === 'w' ? 'rgba(14,9,8,0.88)' : 'rgba(6,3,8,0.92)';
    for (const [ex, ey] of EYES[type]) {
      ctx.beginPath();
      ctx.ellipse(ex, ey, 3.1, 4.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
