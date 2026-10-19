import type { Color, Move, Piece, PieceType } from './types';

export const VALUE: Record<PieceType, number> = {
  p: 100,
  n: 300,
  b: 300,
  r: 500,
  q: 900,
  k: 10000,
};

type Off = readonly [number, number];

const KNIGHT: Off[] = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING: Off[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ORTH: Off[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG: Off[] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Tunable rules of the variant. */
export const RULES = {
  /** What a black pawn becomes when it reaches the white back rank. */
  blackPromotion: 'q' as PieceType | 'none',
};

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < 8 && y >= 0 && y < 8;
}

export class Board {
  cells: (Piece | null)[] = new Array<Piece | null>(64).fill(null);
  pieces: Piece[] = [];

  add(p: Piece): void {
    p.alive = true;
    this.pieces.push(p);
    this.cells[p.y * 8 + p.x] = p;
  }

  at(x: number, y: number): Piece | null {
    return inBounds(x, y) ? this.cells[y * 8 + x] : null;
  }

  moveTo(p: Piece, x: number, y: number): void {
    this.cells[p.y * 8 + p.x] = null;
    p.x = x;
    p.y = y;
    this.cells[y * 8 + x] = p;
  }

  remove(p: Piece): void {
    this.cells[p.y * 8 + p.x] = null;
    p.alive = false;
    const i = this.pieces.indexOf(p);
    if (i >= 0) this.pieces.splice(i, 1);
  }

  king(color: Color): Piece | null {
    for (const p of this.pieces) if (p.type === 'k' && p.color === color) return p;
    return null;
  }

  alive(color: Color): Piece[] {
    return this.pieces.filter((p) => p.color === color);
  }
}

/** Every piece of `color` that attacks the given square. */
export function attackersOf(b: Board, x: number, y: number, color: Color): Piece[] {
  const out: Piece[] = [];
  const py = color === 'w' ? y + 1 : y - 1;
  for (const dx of [-1, 1]) {
    const p = b.at(x + dx, py);
    if (p && p.color === color && p.type === 'p') out.push(p);
  }
  for (const [dx, dy] of KNIGHT) {
    const p = b.at(x + dx, y + dy);
    if (p && p.color === color && p.type === 'n') out.push(p);
  }
  // A Black King with no court left kneels: he neither moves nor strikes.
  const kneeling = color === 'b' && b.pieces.every((q) => q.color !== 'b' || q.type === 'k');
  if (!kneeling) {
    for (const [dx, dy] of KING) {
      const p = b.at(x + dx, y + dy);
      if (p && p.color === color && p.type === 'k') out.push(p);
    }
  }
  for (const [dx, dy] of ORTH) {
    let cx = x + dx;
    let cy = y + dy;
    while (inBounds(cx, cy)) {
      const p = b.at(cx, cy);
      if (p) {
        if (p.color === color && (p.type === 'r' || p.type === 'q')) out.push(p);
        break;
      }
      cx += dx;
      cy += dy;
    }
  }
  for (const [dx, dy] of DIAG) {
    let cx = x + dx;
    let cy = y + dy;
    while (inBounds(cx, cy)) {
      const p = b.at(cx, cy);
      if (p) {
        if (p.color === color && (p.type === 'b' || p.type === 'q')) out.push(p);
        break;
      }
      cx += dx;
      cy += dy;
    }
  }
  return out;
}

export function isAttacked(b: Board, x: number, y: number, color: Color): boolean {
  return attackersOf(b, x, y, color).length > 0;
}

export function inCheck(b: Board, color: Color): boolean {
  const k = b.king(color);
  if (!k) return true;
  return isAttacked(b, k.x, k.y, color === 'w' ? 'b' : 'w');
}

/** The Black King cannot be taken while another black piece protects him. */
export function blackKingGuarded(b: Board): boolean {
  const k = b.king('b');
  if (!k) return false;
  return attackersOf(b, k.x, k.y, 'b').some((p) => p !== k);
}

export function pseudoMoves(b: Board, p: Piece): Move[] {
  const out: Move[] = [];
  const mk = (tx: number, ty: number): Move | null => {
    if (!inBounds(tx, ty)) return null;
    const t = b.at(tx, ty);
    if (t && t.color === p.color) return null;
    let promote: PieceType | null = null;
    if (p.type === 'p') {
      if (p.color === 'w' && ty === 0) promote = 'q';
      else if (p.color === 'b' && ty === 7 && RULES.blackPromotion !== 'none') promote = RULES.blackPromotion;
    }
    return { piece: p, fx: p.x, fy: p.y, tx, ty, capture: t, promote };
  };
  const steps = (offs: Off[]) => {
    for (const [dx, dy] of offs) {
      const m = mk(p.x + dx, p.y + dy);
      if (m) out.push(m);
    }
  };
  const rays = (offs: Off[]) => {
    for (const [dx, dy] of offs) {
      let cx = p.x + dx;
      let cy = p.y + dy;
      while (inBounds(cx, cy)) {
        const m = mk(cx, cy);
        if (m) out.push(m);
        if (m && m.capture) break;
        cx += dx;
        cy += dy;
      }
    }
  };

  switch (p.type) {
    case 'p': {
      const dir = p.color === 'w' ? -1 : 1;
      const y1 = p.y + dir;
      if (inBounds(p.x, y1) && !b.at(p.x, y1)) {
        const m = mk(p.x, y1);
        if (m) out.push(m);
        // White pawns may sprint from their home rank. The dark only shambles.
        const y2 = p.y + 2 * dir;
        if (p.color === 'w' && p.y === 6 && !b.at(p.x, y2)) {
          const m2 = mk(p.x, y2);
          if (m2) out.push(m2);
        }
      }
      for (const dx of [-1, 1]) {
        const t = b.at(p.x + dx, y1);
        if (t && t.color !== p.color) {
          const m = mk(p.x + dx, y1);
          if (m) out.push(m);
        }
      }
      break;
    }
    case 'n':
      steps(KNIGHT);
      break;
    case 'k':
      steps(KING);
      break;
    case 'b':
      rays(DIAG);
      break;
    case 'r':
      rays(ORTH);
      break;
    case 'q':
      rays(ORTH);
      rays(DIAG);
      break;
  }
  return out;
}

export function applyMove(b: Board, m: Move): void {
  if (m.capture) b.remove(m.capture);
  b.moveTo(m.piece, m.tx, m.ty);
  if (m.promote) m.piece.type = m.promote;
}

export function undoMove(b: Board, m: Move): void {
  if (m.promote) m.piece.type = 'p';
  b.moveTo(m.piece, m.fx, m.fy);
  if (m.capture) b.add(m.capture);
}

/**
 * The horde moves as a swarm, but it plays fair in one respect: the white king
 * can only be taken when he is already in check. If he is safe after your move,
 * he stays safe for the whole of the dark's turn.
 */
export function legalMoves(b: Board, p: Piece, mayTakeKing = true): Move[] {
  const ms = pseudoMoves(b, p);
  if (p.color === 'w') {
    const guarded = blackKingGuarded(b);
    return ms.filter((m) => {
      if (m.capture && m.capture.type === 'k' && guarded) return false;
      applyMove(b, m);
      const ok = !inCheck(b, 'w');
      undoMove(b, m);
      return ok;
    });
  }
  const swarm = mayTakeKing ? ms : ms.filter((m) => !(m.capture && m.capture.type === 'k'));
  if (p.type === 'k' && p.color === 'b') {
    if (b.pieces.every((q) => q.color !== 'b' || q.type === 'k')) return [];
  }
  if (p.type === 'k') {
    return swarm.filter((m) => {
      applyMove(b, m);
      const ok = !isAttacked(b, m.tx, m.ty, 'w');
      undoMove(b, m);
      return ok;
    });
  }
  return swarm;
}

export function allLegalMoves(b: Board, color: Color): Move[] {
  const out: Move[] = [];
  for (const p of b.pieces.slice()) {
    if (p.color === color) out.push(...legalMoves(b, p));
  }
  return out;
}

export function findLegal(b: Board, p: Piece, tx: number, ty: number): Move | null {
  for (const m of legalMoves(b, p)) if (m.tx === tx && m.ty === ty) return m;
  return null;
}

export type Status = 'ok' | 'check' | 'checkmate' | 'stalemate' | 'kingless';

export function status(b: Board): Status {
  if (!b.king('w')) return 'kingless';
  const moves = allLegalMoves(b, 'w');
  // This survival variant treats stalemate as a lost action. Game.enemyTurn
  // advances the horde once, then gives the player another turn.
  if (moves.length === 0) return inCheck(b, 'w') ? 'checkmate' : 'stalemate';
  return inCheck(b, 'w') ? 'check' : 'ok';
}

// ---------------------------------------------------------------------------
// The dark's mind
// ---------------------------------------------------------------------------

export interface BlackAI {
  /** 0..1 — how much a piece fears walking into an attack. */
  caution: number;
  /** 0..1 — chance to overlook a capture entirely. */
  blind: number;
  /** Randomness added to every score. */
  noise: number;
}

export function aiForNight(night: number, chapter = 1): BlackAI {
  const t = Math.min(1, (night - 1) / 18 + (chapter - 1) * 0.035);
  return { caution: 0.25 + 0.62 * t, blind: Math.max(0.025, 0.3 - 0.275 * t), noise: 30 - 20 * t };
}

const cheb = (ax: number, ay: number, bx: number, by: number) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));

/** The order in which the swarm stirs: shuffled, with the Black King moving last. */
export function blackTurnOrder(b: Board, rng: () => number): Piece[] {
  const order = b.alive('b');
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  order.sort((p, q) => (p.type === 'k' ? 1 : 0) - (q.type === 'k' ? 1 : 0));
  return order;
}

/**
 * `mayTakeKing` must be decided once, before the first piece of the turn moves:
 * true only if the white king is already in check.
 */
export function chooseBlackMove(b: Board, p: Piece, ai: BlackAI, rng: () => number, mayTakeKing: boolean): Move | null {
  let ms = legalMoves(b, p, mayTakeKing);
  // One mind, one threat: once a piece has put the king in check, the rest of
  // the swarm may not pile on with a second check.
  if (mayTakeKing) {
    ms = ms.filter((m) => {
      applyMove(b, m);
      const still = inCheck(b, 'w');
      undoMove(b, m);
      return !still;
    });
  }
  if (ms.length === 0) return null;
  if (rng() < ai.blind && ms.some((m) => m.capture && m.capture.type !== 'k')) {
    ms = ms.filter((m) => !m.capture || m.capture.type === 'k');
  }

  // The swarm hunts your court. It only turns on the king once nothing else is left.
  const whites = b.alive('w');
  const prey = whites.filter((w) => w.type !== 'k');
  const hunting = prey.length === 0;
  const targets = hunting ? whites : prey;
  const king = b.king('w');

  let best: Move | null = null;
  let bestS = -Infinity;
  for (const m of ms) {
    let s = 0;
    if (m.capture) s += 200 + VALUE[m.capture.type] * 1.5;
    applyMove(b, m);
    const danger = isAttacked(b, m.tx, m.ty, 'w');
    let dmin = 20;
    let threats = 0;
    for (const w of targets) {
      if (!w.alive) continue;
      const d = cheb(w.x, w.y, m.tx, m.ty);
      if (d < dmin) dmin = d;
      if (attackersOf(b, w.x, w.y, 'b').includes(p)) threats += w.type === 'k' ? 2 : 1;
    }
    // When the king is the only prey left, close the net rather than merely checking.
    let squeeze = 0;
    if (hunting && king && king.alive && p.type !== 'p') {
      let safe = 0;
      for (const [dx, dy] of KING) {
        const sx = king.x + dx;
        const sy = king.y + dy;
        if (inBounds(sx, sy) && !b.at(sx, sy) && !isAttacked(b, sx, sy, 'b')) safe++;
      }
      squeeze = (8 - safe) * 35;
    }
    let guarded = false;
    if (p.type === 'k') guarded = attackersOf(b, p.x, p.y, 'b').some((q) => q !== p);
    undoMove(b, m);

    if (p.type === 'p') {
      s += m.ty * 8;
      if (m.ty === 7) s += 320;
      else if (m.ty === 6) s += 45;
      s += threats * 18;
    } else if (p.type === 'k') {
      s -= dmin * 5;
      if (!guarded) s -= 90;
      s += threats * 15;
    } else if (hunting) {
      s += squeeze - dmin * 10 + threats * 20;
    } else {
      s -= dmin * 10;
      s += threats * 28;
    }
    if (danger) s -= VALUE[p.type] * ai.caution;
    s += rng() * ai.noise;
    if (s > bestS) {
      bestS = s;
      best = m;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// A simple white player, used for balance simulation and as a hint fallback.
// ---------------------------------------------------------------------------

export function chooseWhiteMove(b: Board, rng: () => number): Move | null {
  const moves = allLegalMoves(b, 'w');
  if (moves.length === 0) return null;
  const blacks = b.alive('b');
  let best: Move | null = null;
  let bestS = -Infinity;
  for (const m of moves) {
    let s = 0;
    if (m.capture) s += VALUE[m.capture.type] * 1.3;
    if (m.promote) s += 800;
    applyMove(b, m);
    const danger = isAttacked(b, m.tx, m.ty, 'b');
    let dmin = 20;
    for (const e of blacks) {
      if (!e.alive) continue;
      const d = cheb(e.x, e.y, m.tx, m.ty);
      if (d < dmin) dmin = d;
    }
    undoMove(b, m);
    if (m.piece.type === 'p') s += (6 - m.ty) * 12;
    else if (m.piece.type !== 'k') s -= dmin * 6;
    else s -= dmin * 3;
    if (danger) s -= VALUE[m.piece.type] * 1.15;
    s += rng() * 20;
    if (s > bestS) {
      bestS = s;
      best = m;
    }
  }
  return best;
}
