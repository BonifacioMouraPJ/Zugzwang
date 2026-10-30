import type { Board } from './engine';
import type { PieceType, Square } from './types';

export interface Placement {
  type: PieceType;
  x: number;
  y: number;
  /** A white piece that fell and now serves the dark. */
  fallen?: boolean;
}

export interface NightPlan {
  night: number;
  boss: boolean;
  /** Pieces already on the board when the night begins. */
  initial: Placement[];
  /** Pieces still to crawl in from the edges. */
  reserve: PieceType[];
  /** Black turns between reinforcements. */
  interval: number;
  /** After this many turns the night deepens and the dark sends more. */
  patience: number;
  /** How many pieces the deepening may add. A night always ends. */
  deepenMax: number;
  title: string;
  subtitle: string;
}

export interface LevelDef {
  id: number;
  name: string;
  subtitle: string;
  nights: number;
}

export const BOARDS_PER_CAMPAIGN = 8;
export const LEVELS_PER_BOARD = 64;
export const MAX_LEVELS = BOARDS_PER_CAMPAIGN * LEVELS_PER_BOARD;

const BOARD_NAMES = ['Cemitério', 'Bosque dos Sussurros', 'Catacumbas', 'Catedral', 'Fortaleza Negra', 'Mar de Cinzas', 'Trono do Rei Negro', 'Além da Escuridão'];

interface LevelPattern {
  pieces: string;
  boss?: boolean;
  reserve?: number;
}

// Enemy formations for the first 64-level board. Letters: p pawn, n knight,
// b bishop, r rook, q queen. The boss flag adds the Black King.
const BOARD_ONE: LevelPattern[] = [
  { pieces: 'p' }, { pieces: 'pppp' }, { pieces: 'n' }, { pieces: 'npp' },
  { pieces: 'b' }, { pieces: 'bpp' }, { pieces: 'nb' }, { pieces: 'nbpp' },
  { pieces: 'r' }, { pieces: 'rpp' }, { pieces: 'rn' }, { pieces: 'rnpp' },
  { pieces: 'rb' }, { pieces: 'rbpp' }, { pieces: 'rbn' }, { pieces: 'rbnpp' },
  { pieces: 'q' }, { pieces: 'qpp' }, { pieces: 'qn' }, { pieces: 'qb' },
  { pieces: 'qr' }, { pieces: 'qpppp' }, { pieces: 'qnb' }, { pieces: 'qrbnpppp' },
  { pieces: 'pppppp' }, { pieces: 'pppppppp' }, { pieces: 'nn' }, { pieces: 'bb' },
  { pieces: 'rppp' }, { pieces: 'qppp' }, { pieces: 'qnbpp' }, { pieces: 'qrbnpppp', reserve: 2 },
  { pieces: 'nppppp' }, { pieces: 'bppppp' }, { pieces: 'rpppp' }, { pieces: 'nbpppp' },
  { pieces: 'rnpppp' }, { pieces: 'rbpppp' }, { pieces: 'qnb' }, { pieces: 'qpppp', reserve: 2 },
  { pieces: 'nnpp' }, { pieces: 'bbpp' }, { pieces: 'rbppp' }, { pieces: 'qnpp' },
  { pieces: 'qrpp' }, { pieces: 'qrbpp', reserve: 2 }, { pieces: 'qrbnpppp', reserve: 3 },
  { pieces: 'pp', boss: true }, { pieces: 'pp', boss: true }, { pieces: 'np', boss: true },
  { pieces: 'bp', boss: true }, { pieces: 'nppp', boss: true }, { pieces: 'bppp', boss: true },
  { pieces: 'nb', boss: true }, { pieces: 'rppp', boss: true }, { pieces: 'qpp', boss: true },
  { pieces: 'qnp', boss: true }, { pieces: 'qbp', boss: true }, { pieces: 'qrbpp', boss: true, reserve: 2 },
  { pieces: 'rbpppp', boss: true, reserve: 3 }, { pieces: 'qrbpp', boss: true, reserve: 4 },
  { pieces: 'qrbnpppp', boss: true, reserve: 5 }, { pieces: 'qrbnpppppp', boss: true, reserve: 6 },
];

const PIECE_BY_CODE: Record<string, PieceType> = { p: 'p', n: 'n', b: 'b', r: 'r', q: 'q' };

export function levelComposition(level: number): PieceType[] {
  const square = ((Math.max(1, level) - 1) % LEVELS_PER_BOARD);
  const pattern = BOARD_ONE[square] ?? BOARD_ONE[0];
  return [...pattern.pieces].map((code) => PIECE_BY_CODE[code] ?? 'p');
}

function levelPattern(level: number): LevelPattern {
  return BOARD_ONE[(Math.max(1, level) - 1) % LEVELS_PER_BOARD] ?? BOARD_ONE[0];
}

export function levelIsBoss(level: number): boolean {
  return levelPattern(level).boss === true;
}

export function levelDef(id: number): LevelDef {
  const n = Math.max(1, Math.min(MAX_LEVELS, Math.floor(id)));
  const board = Math.floor((n - 1) / LEVELS_PER_BOARD) + 1;
  const square = ((n - 1) % LEVELS_PER_BOARD) + 1;
  const pattern = levelPattern(n);
  const composition = levelComposition(n);
  const pieceNames: Record<PieceType, string> = { p: 'peões', n: 'cavalos', b: 'bispos', r: 'torres', q: 'damas', k: 'Rei Negro' };
  const counts = new Map<PieceType, number>();
  composition.forEach((piece) => counts.set(piece, (counts.get(piece) ?? 0) + 1));
  const description = [...counts].map(([piece, count]) => `${count} ${pieceNames[piece]}`).join(', ');
  const subtitle = `${pattern.boss ? 'Rei Negro e corte: ' : 'Inimigos: '}${description}.${pattern.reserve ? ` ${pattern.reserve} reforços anunciados.` : ''}`;
  return {
    id: n,
    name: `${BOARD_NAMES[board - 1]} · Casa ${square}`,
    subtitle,
    nights: 1,
  };
}

/** Each level is one challenge; global night is the level number. */
export function globalNight(level: number, _stage: number): number {
  return Math.max(1, level);
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
export function roman(n: number): string {
  if (n >= 1 && n < ROMAN.length) return ROMAN[n];
  return String(n);
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function lineup(types: PieceType[], rng: () => number): PieceType[] {
  return shuffle(types.slice(), rng);
}

export function isBossNight(night: number): boolean {
  return night % 3 === 0;
}

/** Index of the latest piece lesson completed in this 64-level board. */
export function pieceLesson(level: number): number {
  const square = ((Math.max(1, level) - 1) % LEVELS_PER_BOARD) + 1;
  if (square <= 2) return 0;
  if (square <= 4) return 1;
  if (square <= 8) return 2;
  if (square <= 16) return 3;
  return 4;
}

export function recruitLimit(level: number): number {
  const lesson = pieceLesson(level);
  if (lesson < 1) return 1; // pawn
  if (lesson < 2) return 2; // pawn, knight
  if (lesson < 3) return 3; // pawn, knight, bishop
  if (lesson < 4) return 4; // add rook
  return 5; // queen joins the recruit pool
}

function stagedFormation(level: number, rng: () => number): PieceType[] {
  const formation = levelComposition(level);
  const campaignBoard = Math.floor((level - 1) / LEVELS_PER_BOARD);
  // Later boards reuse the curated 64 lessons with gradually larger formations.
  for (let i = 0; i < campaignBoard && formation.length < 30; i++) {
    formation.push(formation[Math.floor(rng() * formation.length)]);
  }
  return formation;
}

export function planNight(night: number, fallen: PieceType[], rng: () => number, campaignLevel?: number): NightPlan {
  const level = Math.max(1, campaignLevel ?? Math.floor((night - 1) / 3) + 1);
  const pattern = levelPattern(level);
  const boss = pattern.boss === true;
  const subtitle = boss
    ? 'Derrota o Rei Negro. A sua corte protege-o até ser afastada.'
    : levelDef(level).subtitle;

  let initialTypes: PieceType[] = [];
  let reserve: PieceType[] = [];
  let interval = 2;

  const formation = stagedFormation(level, rng);
  if (boss) {
    const reserveCount = Math.min(pattern.reserve ?? 1, formation.length);
    initialTypes = lineup(formation.slice(0, formation.length - reserveCount), rng);
    reserve = lineup(formation.slice(formation.length - reserveCount), rng);
    interval = 3;
  } else if (level <= 31 || pattern.reserve === undefined) {
    initialTypes = formation.slice();
  } else {
    const randomized = lineup(formation, rng);
    const initialCount = Math.max(1, randomized.length - (pattern.reserve ?? 0));
    initialTypes = randomized.slice(0, initialCount);
    reserve = randomized.slice(initialCount);
  }

  const initial: Placement[] = [];
  const used = new Set<number>();
  const reservedSquares: Square[] = [];
  const place = (type: PieceType, rows: number[], isFallen = false) => {
    const preferred: Square[] = [];
    for (let tries = 0; tries < 60; tries++) {
      const x = Math.floor(rng() * 8);
      const y = rows[Math.floor(rng() * rows.length)];
      const key = y * 8 + x;
      if (used.has(key) || reservedSquares.some((s) => s.x === x && s.y === y) || initial.some((p) => p.x === x && p.y === y)) continue;
      if (type === 'p' && y === 0) continue;
      const square = { x, y };
      used.add(key);
      preferred.push(square);
    }
    if (preferred.length) {
      const square = preferred[Math.floor(rng() * preferred.length)];
      used.add(square.y * 8 + square.x);
      initial.push({ type, ...square, fallen: isFallen });
      return;
    }
    // Extremely crowded late runs may have no open square in the preferred
    // rows. Fall back to any empty square so a planned enemy is never silently lost.
    const fallback: Square[] = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const key = y * 8 + x;
      if (!used.has(key) && !reservedSquares.some((s) => s.x === x && s.y === y) && !initial.some((p) => p.x === x && p.y === y) && !(type === 'p' && y === 0)) fallback.push({ x, y });
    }
    if (fallback.length) {
      const square = fallback[Math.floor(rng() * fallback.length)];
      used.add(square.y * 8 + square.x);
      initial.push({ type, ...square, fallen: isFallen });
    }
  };
  if (boss) {
    initial.push({ type: 'k', x: 3 + Math.floor(rng() * 2), y: 0 });
    used.add(3);
    used.add(4);
    reservedSquares.push({ x: 3, y: 0 }, { x: 4, y: 0 });
  }
  for (const t of fallen) place(t, [2, 3], true);
  for (const t of initialTypes) {
    if (t === 'p') place(t, [1, 2]);
    else place(t, [0, 0, 1]);
  }

  return {
    night,
    boss,
    initial,
    reserve,
    interval,
    patience: Math.max(8, 16 - Math.floor(level / 8)),
    deepenMax: boss ? Math.min(7, 2 + Math.floor(level / 16)) : Math.min(8, 1 + Math.floor(level / 12)),
    title: boss ? 'O REI NEGRO' : `NÍVEL ${roman(level)}`,
    subtitle,
  };
}

/** Early on, a pawn that crosses is knighted. Later, it is crowned. */
export function promotionForNight(night: number): PieceType {
  return night >= 5 ? 'q' : 'n';
}

/** Where the white court lines up at dusk. The king keeps his square. */
export const HOME_RANKS: Square[] = [
  { x: 3, y: 7 },
  { x: 5, y: 7 },
  { x: 2, y: 7 },
  { x: 6, y: 7 },
  { x: 1, y: 7 },
  { x: 7, y: 7 },
  { x: 0, y: 7 },
  { x: 4, y: 6 },
  { x: 3, y: 6 },
  { x: 5, y: 6 },
  { x: 2, y: 6 },
  { x: 6, y: 6 },
  { x: 1, y: 6 },
  { x: 7, y: 6 },
  { x: 0, y: 6 },
];

export function pickHomeSquare(b: Board, pawn: boolean): Square | null {
  const order = pawn ? HOME_RANKS.slice(7) : HOME_RANKS;
  for (const s of order) if (!b.at(s.x, s.y)) return s;
  for (let y = 5; y < 8; y++) for (let x = 0; x < 8; x++) if (!b.at(x, y)) return { x, y };
  return null;
}

/** An edge square where the dark may open. */
export function pickSpawnSquare(b: Board, type: PieceType, rng: () => number, taken: Square[]): Square | null {
  const whites = b.alive('w');
  const far: Square[] = [];
  const any: Square[] = [];
  const desperate: Square[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      if (b.at(x, y)) continue;
      if (taken.some((s) => s.x === x && s.y === y)) continue;
      if (type === 'p' && y > 3) continue;
      if ((type === 'k' || type === 'q' || type === 'r' || type === 'b') && y > 1) continue;
      if (y > 5) continue;
      if (type !== 'p' && type !== 'n' && whites.some((w) => w.type === 'k' && Math.max(Math.abs(w.x - x), Math.abs(w.y - y)) <= 1)) continue;
      const onEdge = y === 0 || x === 0 || x === 7;
      if (!onEdge) {
        desperate.push({ x, y });
        continue;
      }
      const near = whites.some((w) => Math.max(Math.abs(w.x - x), Math.abs(w.y - y)) <= 2);
      // Keep pawns in the upper half even when the edge is crowded.
      (near ? any : far).push({ x, y });
    }
  }
  if (far.length) return far[Math.floor(rng() * far.length)];
  if (any.length) return any[Math.floor(rng() * any.length)];
  if (desperate.length) return desperate[Math.floor(rng() * desperate.length)];
  // A full board has no legal place to materialize a reinforcement. Returning
  // null is safer than spawning on top of a piece and corrupting board state.
  return null;
}
