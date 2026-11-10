import { AudioEngine } from './audio';
import { rollBoons, type BoonDef, type BoonId, type BoonState } from './boons';
import { RULES, Board, VALUE, aiForNight, applyMove, attackersOf, blackKingGuarded, blackTurnOrder, chooseBlackMove, inCheck, legalMoves, status } from './engine';
import { globalNight, levelDef, MAX_LEVELS, recruitLimit, pickHomeSquare, pickSpawnSquare, planNight, promotionForNight, roman, type NightPlan } from './nights';
import { ease, Renderer, type Light, type Mark, type RenderState, type ViewPiece } from './renderer';
import { completeLevel, loadLevelProgress, loadName, loadScores, loadSettings, renameScore, saveName, saveScore, saveSettings, type LevelProgress, type ScoreEntry, type Settings } from './storage';
import type { Move, Piece, PieceType } from './types';

const NAMES: Record<PieceType, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
/** Capture this soon after your turn begins and it pays half as much again. */
const SWIFT_MS = 2500;
const ORDER: Record<PieceType, number> = { k: 0, q: 1, r: 2, b: 3, n: 4, p: 5 };

function mergeProgress(a: LevelProgress, b: LevelProgress): LevelProgress {
  return { unlocked: Math.max(a.unlocked, b.unlocked), completed: [...new Set([...a.completed, ...b.completed])] };
}

class Cancelled extends Error {}
interface Token {
  dead: boolean;
}
interface Tween {
  t: number;
  dur: number;
  fn: (k: number) => void;
  done: (e?: unknown) => void;
}
interface Tg {
  x: number;
  y: number;
  type: PieceType;
}

type Turn = 'you' | 'dark' | 'none';
export type Phase = 'title' | 'levels' | 'prepare' | 'intro' | 'play' | 'reward' | 'gameover';

export interface Banner {
  title: string;
  subtitle: string;
  kind: 'night' | 'boss' | 'dawn' | 'stir' | 'over';
  key: number;
}

export interface Result {
  reason: string;
  score: number;
  night: number;
  kills: number;
  bestStreak: number;
  rank: number;
  newBest: boolean;
}

export interface UiState {
  phase: Phase;
  level: number;
  stage: number;
  stages: number;
  maxLevels: number;
  levelProgress: LevelProgress;
  paused: boolean;
  help: boolean;
  turn: Turn;
  score: number;
  best: number;
  night: number;
  mult: number;
  streak: number;
  horde: PieceType[];
  approaching: PieceType[];
  boss: boolean;
  guarded: boolean;
  kneeling: boolean;
  inCheck: boolean;
  army: PieceType[];
  fallen: PieceType[];
  status: string;
  banner: Banner | null;
  rewards: BoonDef[] | null;
  picks: number;
  result: Result | null;
  scores: ScoreEntry[];
  name: string;
  settings: Settings;
  timerFrac: number;
  timerOn: boolean;
}

export class Game {
  readonly renderer: Renderer;
  readonly audio = new AudioEngine();
  /** Per-frame hook for the DOM: candle fraction (or -1 when idle) and screen shake. */
  onFrame: ((timerFrac: number, shakeX: number, shakeY: number) => void) | null = null;

  private board = new Board();
  private pieces = new Map<number, Piece>();
  private views = new Map<number, ViewPiece>();
  private nextId = 1;

  private phase: Phase = 'title';
  private paused = false;
  private help = false;
  private busy = false;
  private turn: Turn = 'none';
  private night = 1;
  private level = 1;
  private stage = 1;
  private levelProgress = loadLevelProgress();
  private score = 0;
  private streak = 0;
  private bestStreak = 0;
  private kills = 0;
  private turnNo = 0;
  private movesTonight = 0;
  private lostTonight = 0;
  private roster: PieceType[] = ['n', 'r'];
  private fallen: PieceType[] = [];
  private boons: BoonState = { candleLevel: 0, wardLevel: 0, nerve: false, pyreLevel: 0 };
  private wardLeft = 0;
  private plan: NightPlan | null = null;
  private reserve: PieceType[] = [];
  private telegraphs: Tg[] = [];
  private deepened = 0;
  private deadKing: Piece | null = null;

  private selected: Piece | null = null;
  private legal: Move[] = [];
  private marks: Mark[] = [];
  private hover: { x: number; y: number } | null = null;
  private cursor: { x: number; y: number } | null = null;
  private dragCandidate: Piece | null = null;
  private dragStart = { x: 0, y: 0 };
  private dragging: Piece | null = null;
  private last: { fx: number; fy: number; tx: number; ty: number } | null = null;
  private hint: { x: number; y: number } | null = null;
  private pre: { piece: Piece; tx: number; ty: number; target: boolean } | null = null;
  private turnAt = 0;
  private inCheckNow = false;

  private timeLeft = 0;
  private turnTime = 10;
  private timerArmed = false;
  private lastTick = 0;
  private heartAt = 0;

  private tweens: Tween[] = [];
  private token: Token = { dead: false };
  private timeScale = 1;
  private freeze = 0;
  private zoomPunch = 0;
  private darkness = 0.82;
  private glow = 0.9;
  private dread = 1;
  private eyes = 14;

  private settings: Settings = loadSettings();
  private name = loadName();
  private scores: ScoreEntry[] = loadScores();
  private result: Result | null = null;
  private rewards: BoonDef[] | null = null;
  private picks = 0;
  private banner: Banner | null = null;
  private bannerKey = 0;
  private status = '';

  private rs: RenderState;
  private ui: UiState;
  private listeners = new Set<() => void>();
  private area: { left: number; top: number; width: number; height: number } | null = null;
  private pointer = { x: 0, y: 0, active: false };
  private lastTs = 0;
  private raf = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new Renderer(canvas);
    this.rs = {
      time: 0,
      pieces: [],
      selected: -1,
      dragged: -1,
      dragX: 0,
      dragY: 0,
      marks: [],
      hover: null,
      cursor: null,
      last: null,
      check: false,
      king: null,
      boss: null,
      hint: null,
      pre: null,
      telegraphs: [],
      darkness: 0.82,
      lights: [],
      pointer: null,
      dread: 1,
      eyes: 14,
      glow: 1,
    };
    this.audio.setMuted(!this.settings.sound);
    this.ui = this.snapshot();
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('resize', this.layout);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.titleScene();
    this.layout();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    this.cancelAll();
    cancelAnimationFrame(this.raf);
    const c = this.renderer.canvas;
    c.removeEventListener('pointerdown', this.onPointerDown);
    c.removeEventListener('pointermove', this.onPointerMove);
    c.removeEventListener('pointerup', this.onPointerUp);
    c.removeEventListener('pointercancel', this.onPointerUp);
    c.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('resize', this.layout);
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  // ------------------------------------------------------------ React glue

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  getSnapshot = (): UiState => this.ui;

  private publish(): void {
    this.ui = this.snapshot();
    this.listeners.forEach((l) => l());
  }

  private snapshot(): UiState {
    const bk = this.board.king('b');
    const horde = [...this.board.alive('b').map((p) => p.type), ...this.reserve, ...this.telegraphs.map((t) => t.type)].sort((a, b) => ORDER[a] - ORDER[b]);
    const best = Math.max(this.score, this.scores.length ? this.scores[0].score : 0);
    const showTimer = this.settings.timer && this.phase === 'play' && this.turn === 'you';
    return {
      phase: this.phase,
      level: this.level,
      stage: this.stage,
      stages: levelDef(this.level).nights,
      maxLevels: MAX_LEVELS,
      levelProgress: this.levelProgress,
      paused: this.paused,
      help: this.help,
      turn: this.turn,
      score: this.score,
      best,
      night: this.night,
      mult: this.mult(),
      streak: this.streak,
      horde,
      approaching: this.telegraphs.map((t) => t.type),
      boss: !!bk,
      guarded: bk ? blackKingGuarded(this.board) : false,
      kneeling: bk ? this.board.alive('b').length === 1 : false,
      inCheck: this.inCheckNow,
      army: this.board.alive('w').map((p) => p.type).sort((a, b) => ORDER[a] - ORDER[b]),
      fallen: this.fallen.slice(),
      status: this.status,
      banner: this.banner,
      rewards: this.rewards,
      picks: this.picks,
      result: this.result,
      scores: this.scores,
      name: this.name,
      settings: this.settings,
      timerFrac: showTimer ? Math.max(0, this.timeLeft / this.turnTime) : -1,
      timerOn: showTimer,
    };
  }

  setBoardArea(area: { left: number; top: number; width: number; height: number } | null): void {
    this.area = area;
    this.layout();
  }

  private layout = (): void => {
    const w = document.documentElement.clientWidth || window.innerWidth;
    const h = document.documentElement.clientHeight || window.innerHeight;
    this.renderer.resize(w, h, Math.min(2, window.devicePixelRatio || 1));
    const a = this.area;
    if (a && a.width > 40 && a.height > 40) {
      const size = Math.floor(Math.min(a.width, a.height) - 12);
      this.renderer.setBoard(Math.round(a.left + (a.width - size) / 2), Math.round(a.top + (a.height - size) / 2), size);
    }
  };

  // ------------------------------------------------------------- utilities

  private mult(): number {
    return Math.max(1, Math.min(8, this.streak));
  }

  private addPiece(type: PieceType, color: 'w' | 'b', x: number, y: number, opts: { fallen?: boolean; boss?: boolean } = {}): Piece {
    const p: Piece = { id: this.nextId++, type, color, x, y, alive: true, ...opts };
    this.board.add(p);
    this.pieces.set(p.id, p);
    this.views.set(p.id, {
      id: p.id,
      type: p.type,
      variant: color === 'w' ? 'w' : p.boss ? 'boss' : p.fallen ? 'fallen' : 'b',
      rx: x,
      ry: y,
      scale: p.boss ? 1.16 : 1,
      lift: 0,
      alpha: 1,
      rot: 0,
      eye: color === 'b' ? 1 : 0,
      blink: 0,
      lookX: 0,
      lookY: 0,
      flash: 0,
      squash: 0,
    });
    return p;
  }

  private dropView(p: Piece): void {
    this.pieces.delete(p.id);
    this.views.delete(p.id);
  }

  private run(fn: (tk: Token) => Promise<void>): void {
    const tk = this.token;
    void fn(tk).catch((e) => {
      if (!(e instanceof Cancelled)) console.error(e);
    });
  }

  private cancelAll(): void {
    this.token.dead = true;
    this.token = { dead: false };
    const ts = this.tweens;
    this.tweens = [];
    for (const tw of ts) tw.done(new Cancelled());
  }

  private tween(tk: Token, dur: number, fn: (k: number) => void): Promise<void> {
    if (tk.dead) return Promise.reject(new Cancelled());
    return new Promise<void>((resolve, reject) => {
      this.tweens.push({ t: 0, dur: Math.max(0.001, dur), fn, done: (e) => (e ? reject(e) : resolve()) });
    });
  }

  private sleep(tk: Token, sec: number): Promise<void> {
    return this.tween(tk, sec, () => {});
  }

  private setBanner(title: string, subtitle: string, kind: Banner['kind']): void {
    this.bannerKey++;
    this.banner = { title, subtitle, kind, key: this.bannerKey };
  }

  // ------------------------------------------------------------- run flow

  startRun(): void {
    this.showLevels();
  }

  closeResult(): void {
    if (this.phase !== 'gameover') return;
    this.showLevels();
  }

  showLevels(): void {
    this.cancelAll();
    this.audio.unlock();
    this.audio.setPaused(false);
    this.paused = false;
    this.help = false;
    this.phase = 'levels';
    this.turn = 'none';
    this.busy = false;
    this.levelProgress = mergeProgress(this.levelProgress, loadLevelProgress());
    this.result = null;
    this.rewards = null;
    this.banner = null;
    this.titleScene();
    this.phase = 'levels';
    this.publish();
  }

  startLevel(level: number): void {
    this.levelProgress = mergeProgress(this.levelProgress, loadLevelProgress());
    if (!Number.isInteger(level) || level < 1 || level > this.levelProgress.unlocked) return;
    this.audio.unlock();
    this.audio.setPaused(false);
    this.cancelAll();
    this.paused = false;
    this.help = false;
    this.level = level;
    this.stage = 1;
    this.night = globalNight(level, 1);
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.kills = 0;
    this.roster = ['n', 'r'];
    this.fallen = [];
    this.boons = { candleLevel: 0, wardLevel: 0, nerve: false, pyreLevel: 0 };
    this.result = null;
    this.rewards = null;
    this.picks = 0;
    this.timeScale = 1;
    this.freeze = 0;
    if (level > 1) {
      this.rewards = rollBoons(this.night, 0, this.boons, Math.random, recruitLimit(level));
      this.picks = 1;
      this.phase = 'prepare';
      this.turn = 'none';
      this.busy = false;
      this.titleScene();
      this.phase = 'prepare';
      this.publish();
    } else this.beginNight();
  }

  quitToTitle(): void {
    this.cancelAll();
    this.paused = false;
    this.audio.setPaused(false);
    this.result = null;
    this.rewards = null;
    this.banner = null;
    this.renderer.clearEffects();
    this.titleScene();
    this.phase = 'title';
    this.publish();
  }

  private titleScene(): void {
    this.board = new Board();
    this.pieces.clear();
    this.views.clear();
    this.selected = null;
    this.legal = [];
    this.marks = [];
    this.last = null;
    this.telegraphs = [];
    this.dragging = null;
    this.dragCandidate = null;
    this.inCheckNow = false;
    this.addPiece('k', 'w', 4, 7);
    this.addPiece('n', 'w', 5, 5);
    this.addPiece('r', 'w', 3, 7);
    this.addPiece('b', 'w', 2, 6);
    this.addPiece('k', 'b', 4, 0, { boss: true });
    this.addPiece('q', 'b', 3, 1);
    this.addPiece('r', 'b', 6, 0);
    this.addPiece('b', 'b', 1, 1);
    this.addPiece('n', 'b', 5, 2);
    this.addPiece('p', 'b', 2, 3);
    this.addPiece('p', 'b', 6, 3);
    this.darkness = 0.95;
    this.dread = 1;
    this.eyes = 14;
    this.glow = 0.9;
    this.phase = 'title';
    this.turn = 'none';
    this.busy = false;
  }

  private beginNight(): void {
    this.cancelAll();
    this.run(async (tk) => {
      this.phase = 'intro';
      this.busy = true;
      this.turn = 'none';
      this.board = new Board();
      this.pieces.clear();
      this.views.clear();
      this.renderer.clearEffects();
      this.selected = null;
      this.legal = [];
      this.marks = [];
      this.last = null;
      this.telegraphs = [];
      this.dragging = null;
      this.dragCandidate = null;
      this.hint = null;
      this.pre = null;
      this.turnNo = 0;
      this.movesTonight = 0;
      this.lostTonight = 0;
      this.deepened = 0;
      this.streak = 0;
      this.inCheckNow = false;
      this.wardLeft = this.boons.wardLevel;
      this.night = globalNight(this.level, this.stage);
      RULES.blackPromotion = promotionForNight(this.night);

      this.addPiece('k', 'w', 4, 7);
      if (this.night === 1) {
        this.addPiece('n', 'w', 5, 5);
        this.addPiece('r', 'w', 3, 7);
      } else {
        for (const t of this.roster) {
          const s = pickHomeSquare(this.board, t === 'p');
          if (s) this.addPiece(t, 'w', s.x, s.y);
        }
      }

      this.plan = planNight(this.night, this.fallen.slice(-6), Math.random, this.level);
      this.reserve = this.plan.reserve.slice();
      const taken: { x: number; y: number }[] = [];
      for (const pl of this.plan.initial) {
        // Fallen pieces and randomized formations can overlap. Relocate a
        // colliding piece to a free square rather than overwriting the board.
        const square = this.board.at(pl.x, pl.y)
          ? pickSpawnSquare(this.board, pl.type, Math.random, taken)
          : pl;
        if (square && !this.board.at(square.x, square.y)) {
          this.addPiece(pl.type, 'b', square.x, square.y, { fallen: pl.fallen, boss: pl.type === 'k' });
          taken.push(square);
        }
      }

      const whites: ViewPiece[] = [];
      const blacks: ViewPiece[] = [];
      for (const p of this.board.pieces) {
        const v = this.views.get(p.id);
        if (!v) continue;
        (p.color === 'w' ? whites : blacks).push(v);
        v.alpha = 0;
        if (p.color === 'b') v.eye = 0;
      }

      this.darkness = 0.985;
      this.glow = 0.25;
      this.dread = 0;
      this.eyes = Math.min(24, 6 + this.night * 2);
      this.setBanner(this.plan.title, this.plan.subtitle, this.plan.boss ? 'boss' : 'night');
      this.status = '';
      this.publish();
    if (this.plan.boss) {
        this.audio.play('roar');
        this.renderer.shake(0.7);
        this.renderer.red = 0.45;
      } else {
        this.audio.play('bell');
      }

      // The eyes open in the dark first; then the candlelight finds them.
      await this.sleep(tk, 0.3);
      await this.tween(tk, 0.85, (k) => {
        blacks.forEach((v, i) => {
          const e = Math.max(0, Math.min(1, k * 2.2 - i * 0.06));
          v.eye = e;
          v.alpha = Math.max(0, Math.min(1, k * 2 - 0.5 - i * 0.05));
        });
        whites.forEach((v, i) => {
          v.alpha = Math.max(0, Math.min(1, k * 2.4 - i * 0.12));
        });
        const nightDark = Math.min(0.985, 0.968 + (this.night - 1) * 0.003);
        this.darkness = 0.992 - (0.992 - nightDark) * ease.outCubic(k);
        this.glow = 0.25 + 0.7 * k;
      });

      // Pyre: the nearest pawns burn before they can march.
      const king = this.board.king('w');
      for (let i = 0; i < this.boons.pyreLevel * 2 && king; i++) {
        let best: Piece | null = null;
        let bd = 99;
        for (const p of this.board.alive('b')) {
          if (p.type !== 'p') continue;
          const d = Math.abs(p.x - king.x) + Math.abs(p.y - king.y);
          if (d < bd) {
            bd = d;
            best = p;
          }
        }
        if (!best) break;
        this.board.remove(best);
        this.dropView(best);
        this.renderer.burst('ember', best.x + 0.5, best.y + 0.5, 26, '#ffb347', 1.4);
        this.renderer.burst('ash', best.x + 0.5, best.y + 0.5, 12);
        this.renderer.ring(best.x, best.y, 'rgba(255,170,80,0.9)');
        this.score += 50;
        this.audio.play('spawn');
      }

      await this.sleep(tk, this.plan.boss ? 0.6 : 0.3);
      this.banner = null;
      this.phase = 'play';
      this.timerArmed = false;
      if (this.night === 1) this.hint = { x: 5, y: 5 };
      await this.beginTurn(tk);
    });
  }

  private async beginTurn(tk: Token): Promise<void> {
    this.busy = false;
    this.turn = 'you';
    if (this.isDrawByUncapturableMaterial()) return this.gameOver(tk, 'draw');
    const st = status(this.board);
    this.inCheckNow = st === 'check';

    if (st === 'checkmate') {
      const k = this.board.king('w');
      this.phase = 'intro';
      this.turn = 'none';
      this.busy = true;
      this.status = 'Xeque-mate.';
      this.publish();
      await this.sleep(tk, 0.35);
      if (tk.dead) return;
      if (k) {
        const att = attackersOf(this.board, k.x, k.y, 'b')[0];
        if (att) {
          const vp = this.views.get(att.id);
          const fx = att.x;
          const fy = att.y;
          const m: Move = { piece: att, fx, fy, tx: k.x, ty: k.y, capture: k, promote: null };
          applyMove(this.board, m);
          this.deadKing = k;
          this.dropView(k);
          if (vp) await this.tween(tk, 0.32, (t) => { const e = ease.inOut(t); vp.rx = fx + (k.x - fx) * e; vp.ry = fy + (k.y - fy) * e; });
        }
      }
      return this.gameOver(tk, 'checkmate');
    }
    if (st === 'stalemate') {
      // The swarm never gives a free pass: a stalemated king loses one turn,
      // then the horde advances. Explain the special rule in the HUD.
      this.status = 'ZUGZWANG — sem jogadas legais. A horda avança e tentas outra vez.';
      this.publish();
      await this.sleep(tk, 0.9);
      return this.enemyTurn(tk, false);
    }

    const bk = this.board.king('b');
    if (st === 'check') {
      this.status = 'XEQUE — o teu Rei está sob ataque.';
      this.audio.play('check');
      this.renderer.red = 0.3;
    } else if (bk && this.board.alive('b').length === 1) {
      this.status = 'O Rei Negro ajoelha-se, sozinho. Captura-o.';
    } else if (bk && blackKingGuarded(this.board)) {
      this.status = 'O Rei Negro está protegido. Elimina as peças que o guardam.';
    } else if (bk) {
      this.status = 'O Rei Negro está exposto — ataca!';
    } else if (this.night === 1 && this.movesTonight === 0) {
      this.status = 'Escolhe uma peça e depois uma casa iluminada. Captura-os.';
    } else {
      this.status = 'A tua vez.';
    }
    this.turnTime = Math.max(3, 8 - 0.18 * this.night - 0.3 * (this.level - 1)) + 1.5 * this.boons.candleLevel;
    this.timeLeft = this.turnTime;
    this.lastTick = 99;
    // The first move of each night is free, so you can read the new board.
    this.timerArmed = this.settings.timer && this.movesTonight > 0;
    this.turnAt = performance.now();
    this.publish();

    // A move queued during the dark's turn fires the moment it is your turn.
    const pre = this.pre;
    this.pre = null;
    if (pre && pre.piece.alive && this.board.at(pre.piece.x, pre.piece.y) === pre.piece) {
      this.select(pre.piece);
      if (pre.target) {
        const m = this.legal.find((mm) => mm.tx === pre.tx && mm.ty === pre.ty);
        if (m) this.doMove(m);
      }
    }
  }

  private isDrawByUncapturableMaterial(): boolean {
    const white = this.board.alive('w');
    if (white.length !== 1 || white[0]?.type !== 'k') return false;
    const blackCanHaveUncapturablePiece = [
      ...this.board.alive('b').map((piece) => piece.type),
      ...this.reserve,
      ...this.telegraphs.map((piece) => piece.type),
    ];
    return blackCanHaveUncapturablePiece.some((type) => type === 'q' || type === 'b');
  }

  private doMove(m: Move): void {
    if (this.busy || this.phase !== 'play' || this.turn !== 'you') return;
    const swift = performance.now() - this.turnAt < SWIFT_MS;
    this.busy = true;
    this.timerArmed = false;
    this.pre = null;
    const p = m.piece;
    const vp = this.views.get(p.id);
    this.selected = null;
    this.legal = [];
    this.marks = [];
    this.dragging = null;
    this.dragCandidate = null;
    this.hint = null;
    this.last = { fx: m.fx, fy: m.fy, tx: m.tx, ty: m.ty };
    this.movesTonight++;
    const cap = m.capture;
    applyMove(this.board, m);
    this.turn = 'dark';
    this.status = 'A horda avança…';
    this.publish();
    if (!vp) return;
    const fx = vp.rx;
    const fy = vp.ry;
    this.run(async (tk) => {
      await this.tween(tk, cap ? 0.12 : 0.13, (k) => {
        const e = ease.inOut(k);
        vp.rx = fx + (m.tx - fx) * e;
        vp.ry = fy + (m.ty - fy) * e;
        vp.lift = Math.sin(Math.PI * k) * 0.8 + 0.1 * (1 - k);
        vp.scale = 1 + 0.1 * (1 - k);
      });
      vp.rx = m.tx;
      vp.ry = m.ty;
      vp.lift = 0;
      vp.scale = 1;
      vp.squash = 1;
      this.renderer.burst('dust', m.tx + 0.5, m.ty + 0.8, 5);
      this.audio.play('move');
      this.renderer.shake(0.08);
      if (cap) this.whiteCaptures(cap, m.tx, m.ty, swift);
      if (m.promote) {
        vp.type = 'q';
        vp.flash = 1;
        this.score += 500;
        this.renderer.text(m.tx, m.ty - 0.3, 'COROADO', '#ffe2a0', 1);
        this.renderer.burst('ember', m.tx + 0.5, m.ty + 0.5, 30, '#ffd27a', 1.5);
        this.audio.play('promote');
      }
      await this.tween(tk, 0.08, (k) => {
        vp.squash = 1 - k;
        vp.flash = Math.max(0, vp.flash - k * 0.4);
      });
      if (cap && cap.type === 'k') return this.nightClear(tk, true);
      if (this.board.alive('b').length === 0 && this.reserve.length === 0 && this.telegraphs.length === 0) return this.nightClear(tk, false);
      await this.enemyTurn(tk, false);
    });
  }

  private whiteCaptures(cap: Piece, x: number, y: number, swift: boolean): void {
    this.dropView(cap);
    this.freeze = 0.05;
    const val = cap.type === 'k' ? 3000 : VALUE[cap.type];
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.kills++;
    const mult = this.mult();
    const pts = Math.round((val * mult * (swift ? 1.5 : 1)) / 10) * 10;
    this.score += pts;
    const r = this.renderer;
    r.shake(0.32 + val / 2600);
    r.white = 0.4;
    r.splat(x, y, cap.type === 'p' ? 1 : 1.9);
    r.burst('blood', x + 0.5, y + 0.5, 22 + Math.round(val / 40));
    r.burst('ember', x + 0.5, y + 0.5, 9);
    r.burst('shard', x + 0.5, y + 0.5, 7, '#1c0d0c');
    r.burst('ash', x + 0.5, y + 0.5, 8);
    r.ring(x, y, 'rgba(255,96,60,0.9)');
    r.text(x, y - 0.25, `+${pts}`, '#ffdca6', 1 + Math.min(0.8, mult * 0.12));
    const tag = swift ? `SWIFT${mult > 1 ? ` ×${mult}` : ''}` : mult > 1 ? `×${mult}` : '';
    if (tag) r.text(x, y - 0.95, tag, swift ? '#bfe0ff' : '#ff6a4a', 0.8);
    this.audio.play('capture', 0.7 + val / 900);
    if (swift) this.audio.play('swift');
    let reclaimed = false;
    if (cap.fallen) {
      const i = this.fallen.indexOf(cap.type);
      if (i >= 0) {
        this.fallen.splice(i, 1);
        this.roster.push(cap.type);
        reclaimed = true;
        this.renderer.text(x, y - 1.25, 'RECLAIMED', '#ffe2a0', 0.85);
      }
    }
    if (reclaimed) this.status = `Recuperaste a tua peça ${NAMES[cap.type]}. Junta-se à corte na próxima noite.`;
    if (cap.type === 'k') {
      r.shake(1);
      r.text(x, y - 1.5, 'REGICIDE', '#ffe2a0', 1.5);
      this.audio.play('slam');
    }
  }

  /** Returns true if the white king was taken. */
  private darkCaptures(cap: Piece, attacker: Piece, x: number, y: number): boolean {
    const r = this.renderer;
    if (cap.type === 'k') {
      this.deadKing = cap;
      this.dropView(cap);
      r.shake(0.7);
      return true;
    }
    if (this.wardLeft > 0) {
      this.wardLeft--;
      this.board.remove(attacker);
      this.dropView(attacker);
      this.board.add(cap);
      r.white = 0.5;
      r.shake(0.35);
      r.ring(x, y, 'rgba(255,214,130,0.95)', 0.2, 1.8, 5);
      r.burst('ember', x + 0.5, y + 0.5, 34, '#ffd27a', 1.6);
      r.burst('shard', x + 0.5, y + 0.5, 10, '#1c0d0c');
      r.text(x, y - 0.3, 'WARDED', '#ffe2a0', 1.1);
      this.audio.play('ward');
      return false;
    }
    this.dropView(cap);
    const i = this.roster.indexOf(cap.type);
    if (i >= 0) this.roster.splice(i, 1);
    this.fallen.push(cap.type);
    // The piece will be available to rejoin the court after it returns as an
    // enemy and is defeated; keep the run's roster as a true reserve list.
    this.lostTonight++;
    if (!this.boons.nerve) this.streak = 0;
    r.red = 0.75;
    r.shake(0.6);
    this.zoomPunch = 0.05;
    r.burst('shard', x + 0.5, y + 0.5, 18, '#efe5cf');
    r.burst('wisp', x + 0.5, y + 0.5, 12);
    r.burst('blood', x + 0.5, y + 0.5, 10);
    r.splat(x, y, 1.3);
    r.text(x, y - 0.3, `${NAMES[cap.type].toUpperCase()} LOST`, '#ff5a4a', 0.8);
    this.audio.play('lost');
    this.status = `A tua peça ${NAMES[cap.type]} caiu. Regressará noutra noite.`;
    return false;
  }

  private async enemyTurn(tk: Token, extra: boolean): Promise<void> {
    this.turn = 'dark';
    this.busy = true;
    this.timerArmed = false;
    this.inCheckNow = false;
    if (extra) {
      this.streak = 0;
      this.status = 'A horda prepara-se…';
      this.setBanner('A HORDA DESPERTA', 'A vela apagou-se.', 'stir');
      this.audio.play('stir');
      this.publish();
      await this.sleep(tk, 0.5);
      this.banner = null;
    } else {
      this.status = 'A horda avança…';
      this.publish();
      await this.sleep(tk, 0.05);
    }

    const ai = this.level <= 7
      ? { caution: 0.18 + this.level * 0.075, blind: 0.38 - this.level * 0.03, noise: 35 - this.level * 2 }
      : aiForNight(this.night, this.level);
    const mayTake = inCheck(this.board, 'w');
    const order = blackTurnOrder(this.board, Math.random);
    let kingTaken = false;
    const jobs: Promise<void>[] = [];
    for (let i = 0; i < order.length; i++) {
      const p = order[i];
      jobs.push(
        (async () => {
          await this.sleep(tk, i * 0.028);
          if (!p.alive) return;
          const m = chooseBlackMove(this.board, p, ai, Math.random, mayTake);
          if (!m) return;
          const vp = this.views.get(p.id);
          if (!vp) return;
          const cap = m.capture;
          const fx = m.fx;
          const fy = m.fy;
          applyMove(this.board, m);
          const lean = m.tx > fx ? 1 : -1;
          await this.tween(tk, 0.15, (k) => {
            const e = ease.inOut(k);
            vp.rx = fx + (m.tx - fx) * e;
            vp.ry = fy + (m.ty - fy) * e;
            vp.rot = Math.sin(Math.PI * k) * 0.14 * lean;
          });
          vp.rot = 0;
          vp.squash = 1;
          this.renderer.burst('dust', m.tx + 0.5, m.ty + 0.8, 3, 'rgba(90,30,30,1)');
          this.audio.play('move');
          if (m.promote) {
            vp.type = m.promote;
            vp.flash = 1;
            this.renderer.text(m.tx, m.ty - 0.3, m.promote === 'q' ? 'COROADO' : 'CAVALEIRO', '#ff6a4a', 1);
            this.renderer.burst('ember', m.tx + 0.5, m.ty + 0.5, 26, '#ff4a2a', 1.4);
            this.audio.play('promote');
            this.status = m.promote === 'q' ? 'Um peão inimigo chegou à última fila: agora é uma dama.' : 'Um peão inimigo chegou à última fila: agora é um cavalo.';
          }
          if (cap && this.darkCaptures(cap, p, m.tx, m.ty)) kingTaken = true;
          void this.tween(tk, 0.12, (k) => {
            vp.squash = 1 - k;
            vp.flash = Math.max(0, 1 - k);
          }).catch(() => {});
        })().catch((e) => {
          if (!(e instanceof Cancelled)) throw e;
        }),
      );
    }
    await Promise.all(jobs);
    if (kingTaken) return this.gameOver(tk, 'taken');

    await this.reinforce(tk);
    this.turnNo++;
    await this.beginTurn(tk);
  }

  private async reinforce(tk: Token): Promise<void> {
    if (this.telegraphs.length) {
      const spawned: Tg[] = [];
      for (const tg of this.telegraphs) {
        let { x, y } = tg;
        if (this.board.at(x, y)) {
          const s = pickSpawnSquare(this.board, tg.type, Math.random, [
            ...spawned.map(({ x: sx, y: sy }) => ({ x: sx, y: sy })),
            ...this.telegraphs.map(({ x: tx, y: ty }) => ({ x: tx, y: ty })),
          ]);
          if (!s) continue;
          x = s.x;
          y = s.y;
        }
        if (this.board.at(x, y)) continue;
        const p = this.addPiece(tg.type, 'b', x, y);
        spawned.push({ x, y, type: tg.type });
        const vp = this.views.get(p.id);
        if (!vp) continue;
        vp.alpha = 0;
        vp.scale = 0.4;
        vp.eye = 0;
        this.renderer.burst('ash', x + 0.5, y + 0.5, 12);
        this.renderer.burst('dust', x + 0.5, y + 0.6, 8, 'rgba(70,12,16,1)');
        this.audio.play('spawn');
        void this.tween(tk, 0.36, (k) => {
          vp.alpha = k;
          vp.scale = 0.4 + 0.6 * ease.outBack(k);
          vp.eye = k;
        }).catch(() => {});
      }
      this.telegraphs = [];
      await this.sleep(tk, 0.12);
    }

    const plan = this.plan;
    if (!plan) return;
    const alive = this.board.alive('b').length;
    let next: PieceType | null = null;
    let fromReserve = false;
    if (this.reserve.length > 0) {
      const alone = plan.boss && alive <= 1;
      if (this.turnNo % plan.interval === 0 || alone || (alive <= 1 && this.turnNo > 2)) {
        next = this.reserve[0] ?? null;
        fromReserve = !!next;
      }
    } else if (this.deepened < plan.deepenMax && this.turnNo >= plan.patience && (this.turnNo - plan.patience) % 3 === 0) {
      const cycle: PieceType[] = this.night >= 5 ? ['p', 'n', 'b', 'r', 'q'] : ['p', 'n', 'b', 'n'];
      next = cycle[this.deepened++ % cycle.length];
      this.status = 'A noite adensa-se. Mais inimigos aproximam-se.';
    }
    if (next) {
      const s = pickSpawnSquare(this.board, next, Math.random, []);
      if (s) {
        if (fromReserve) this.reserve.shift();
        this.telegraphs.push({ x: s.x, y: s.y, type: next });
        if (alive > 1) this.status = `${NAMES[next]} anunciado na margem — surge após o próximo turno da horda.`;
        this.publish();
      } else {
        // Keep the reinforcement queued until a legal empty square is open.
      }
    }
  }

  private async nightClear(tk: Token, regicide: boolean): Promise<void> {
    this.phase = 'intro';
    this.turn = 'none';
    this.busy = true;
    this.timerArmed = false;
    this.inCheckNow = false;
    this.publish();
    await this.tween(tk, 0.2, (k) => {
      this.timeScale = 0.3 + 0.7 * k;
    });
    this.timeScale = 1;
    if (regicide) {
      for (const p of this.board.alive('b')) {
        this.renderer.burst('ash', p.x + 0.5, p.y + 0.5, 16);
        this.renderer.burst('ember', p.x + 0.5, p.y + 0.5, 10, '#ff5a2a');
        this.board.remove(p);
        this.dropView(p);
      }
    }
    this.audio.play('dawn');
    this.renderer.fadeDecals();
    this.renderer.white = 0.35;
    const bonus = 500 * this.night + (regicide ? 3000 : 0) + (this.lostTonight === 0 ? 250 * this.night : 0);
    this.score += bonus;
    const flawless = this.lostTonight === 0 ? ' · flawless' : '';
    this.setBanner('AURORA', `Sobreviveste à noite ${roman(this.night)}${flawless}  ·  +${bonus.toLocaleString()}`, 'dawn');
    this.status = '';
    this.publish();
    const d0 = this.darkness;
    await this.tween(tk, 1.1, (k) => {
      this.darkness = d0 - 0.55 * Math.sin(Math.PI * k);
      this.glow = 1 + 0.8 * Math.sin(Math.PI * k);
    });
    this.darkness = d0;
    this.glow = 1;

    this.stage++;
    if (this.stage > levelDef(this.level).nights) {
      this.levelProgress = completeLevel(this.level);
      const saved = saveScore({ name: this.name, score: this.score, night: this.night, date: Date.now() });
      this.scores = saved.scores;
      this.turn = 'none';
      this.busy = false;
      this.result = null;
      this.rewards = null;
      this.renderer.clearEffects();
      this.titleScene();
      this.phase = 'levels';
      const completionText = this.level === MAX_LEVELS
        ? `Venceste todos os ${MAX_LEVELS} níveis.`
        : `Nível ${this.level + 1} desbloqueado — escolhe a próxima casa.`;
      this.setBanner(this.level === MAX_LEVELS ? 'CAMPANHA CONCLUÍDA' : 'NÍVEL CONCLUÍDO', completionText, 'dawn');
      this.publish();
      return;
    }
    this.night = globalNight(this.level, this.stage);
    this.rewards = rollBoons(this.night, this.fallen.length, this.boons, Math.random, recruitLimit(this.level));
    this.phase = 'reward';
    this.publish();
  }

  chooseBoon(index: number): void {
    if ((this.phase !== 'reward' && this.phase !== 'prepare') || !this.rewards || this.paused) return;
    const b = this.rewards[index];
    if (!b) return;
    this.audio.play('boon');
    this.applyBoon(b.id);
    if (this.phase === 'prepare') {
      this.picks = 0;
      this.rewards = null;
      this.beginNight();
      return;
    }
    this.picks--;
    if (this.picks > 0) {
      this.rewards = rollBoons(this.night, this.fallen.length, this.boons, Math.random, recruitLimit(this.level));
      this.publish();
      return;
    }
    this.rewards = null;
    this.beginNight();
  }

  private applyBoon(id: BoonId): void {
    switch (id) {
      case 'knight':
      case 'bishop':
      case 'rook':
      case 'queen':
      case 'peasant':
        this.roster.push(({ knight: 'n', bishop: 'b', rook: 'r', queen: 'q', peasant: 'p' } as Record<string, PieceType>)[id]);
        break;
      case 'return': {
        let best = -1;
        for (let i = 0; i < this.fallen.length; i++) if (best < 0 || VALUE[this.fallen[i]] > VALUE[this.fallen[best]]) best = i;
        if (best >= 0) this.roster.push(this.fallen.splice(best, 1)[0]);
        break;
      }
      case 'candle':
        this.boons.candleLevel++;
        break;
      case 'ward':
        this.boons.wardLevel++;
        break;
      case 'nerve':
        this.boons.nerve = true;
        break;
      case 'pyre':
        this.boons.pyreLevel++;
        break;
    }
  }

  private async gameOver(tk: Token, reason: string): Promise<void> {
    this.phase = 'intro';
    this.turn = 'none';
    this.busy = true;
    this.timerArmed = false;
    this.inCheckNow = false;
    this.selected = null;
    this.legal = [];
    this.marks = [];
    this.pre = null;
    this.status = reason === 'draw' ? 'Empate: só resta o teu Rei contra uma dama ou bispo.' : reason === 'checkmate' ? 'Xeque-mate.' : reason === 'stalemate' ? 'ZUGZWANG — sem jogadas legais.' : 'O teu Rei foi capturado.';
    const r = this.renderer;
    const k = this.deadKing;
    this.deadKing = null;
    if (k) {
      r.burst('shard', k.x + 0.5, k.y + 0.5, 40, '#efe5cf', 1.5);
      r.burst('blood', k.x + 0.5, k.y + 0.5, 40, undefined, 1.4);
      r.burst('wisp', k.x + 0.5, k.y + 0.5, 24);
      r.splat(k.x, k.y, 3);
      r.ring(k.x, k.y, 'rgba(255,60,40,0.95)', 0.2, 3.2, 6, 0.8);
    }
    r.red = 1;
    r.shake(1);
    this.zoomPunch = 0.08;
    this.audio.play('over');
    const outcome = reason === 'draw' ? 'Só resta o teu Rei contra uma dama ou bispo. A partida termina em empate.' : reason === 'taken' ? 'O teu Rei foi capturado.' : reason === 'stalemate' ? 'Não tens jogadas legais. A escuridão venceu.' : 'O teu Rei não tem saída.';
    const title = reason === 'draw' ? 'EMPATE' : reason === 'stalemate' ? 'ZUGZWANG' : reason === 'taken' ? 'O REI CAIU' : 'XEQUE-MATE';
    this.setBanner(title, outcome, 'over');
    this.publish();
    const d0 = this.darkness;
    await this.tween(tk, 0.25, (t) => {
      this.timeScale = 0.3 + 0.7 * t;
    });
    this.timeScale = 1;
    await this.tween(tk, 1.1, (t) => {
      this.darkness = d0 + (0.975 - d0) * ease.outCubic(t);
      this.eyes = 14 + 12 * t;
      this.glow = 1 - 0.78 * t;
    });
    const prevBest = this.scores.length ? this.scores[0].score : 0;
    const saved = saveScore({ name: this.name, score: this.score, night: this.night, date: Date.now() });
    this.scores = saved.scores;
    this.result = {
      reason: reason === 'draw' ? outcome : reason === 'checkmate' ? 'Xeque-mate: o Rei não tem saída.' : reason === 'stalemate' ? 'ZUGZWANG — sem jogadas legais.' : outcome,
      score: this.score,
      night: this.night,
      kills: this.kills,
      bestStreak: this.bestStreak,
      rank: saved.rank,
      newBest: this.score > 0 && this.score > prevBest,
    };
    this.banner = null;
    this.phase = 'gameover';
    this.publish();
  }

  private timeUp(): void {
    if (this.busy || this.phase !== 'play' || this.turn !== 'you') return;
    this.run((tk) => this.enemyTurn(tk, true));
  }

  // ---------------------------------------------------------------- input

  togglePause(): void {
    if (this.phase === 'title' || this.phase === 'gameover') return;
    this.paused = !this.paused;
    this.pre = null;
    this.audio.setPaused(this.paused);
    this.publish();
  }

  setHelp(open: boolean): void {
    this.help = open;
    if (open && this.phase === 'play' && !this.paused) {
      this.paused = true;
      this.audio.setPaused(true);
    }
    this.publish();
  }

  setSetting(key: keyof Settings, value: boolean): void {
    this.settings = { ...this.settings, [key]: value };
    saveSettings(this.settings);
    this.audio.setMuted(!this.settings.sound);
    if (key === 'timer') {
      this.timerArmed = this.settings.timer && this.movesTonight > 0 && this.phase === 'play' && this.turn === 'you' && !this.busy;
      if (this.timerArmed) this.timeLeft = this.turnTime;
    }
    this.publish();
  }

  rename(name: string): void {
    this.name = name.slice(0, 12);
    saveName(this.name);
    if (this.result && this.result.rank >= 0) this.scores = renameScore(this.result.rank, this.name);
    this.publish();
  }

  private squareAt(cx: number, cy: number): { x: number; y: number } | null {
    const r = this.renderer;
    const x = Math.floor((cx - r.bx) / r.cell);
    const y = Math.floor((cy - r.by) / r.cell);
    return x >= 0 && x < 8 && y >= 0 && y < 8 ? { x, y } : null;
  }

  private canAct(): boolean {
    return this.phase === 'play' && !this.busy && this.turn === 'you' && !this.paused && !this.help;
  }

  private select(p: Piece): void {
    if (this.selected && this.selected !== p) this.unlift(this.selected);
    this.selected = p;
    this.legal = legalMoves(this.board, p);
    this.marks = this.legal.map((m) => ({ x: m.tx, y: m.ty, capture: !!m.capture, king: !!m.capture && m.capture.type === 'k' }));
    const vp = this.views.get(p.id);
    if (vp) {
      vp.lift = 0.55;
      vp.scale = 1.08;
    }
    this.hint = null;
    this.audio.play('select');
    const bk = this.board.king('b');
    if (bk && blackKingGuarded(this.board)) this.renderer.text(bk.x, bk.y - 0.4, 'GUARDED', '#ff6a5a', 0.7);
  }

  private unlift(p: Piece): void {
    const vp = this.views.get(p.id);
    if (vp) {
      vp.lift = 0;
      vp.scale = 1;
    }
  }

  private deselect(): void {
    if (this.selected) this.unlift(this.selected);
    this.selected = null;
    this.legal = [];
    this.marks = [];
    this.dragCandidate = null;
    this.audio.play('deselect');
  }

  private activate(x: number, y: number): boolean {
    if (!this.canAct()) return false;
    const p = this.board.at(x, y);
    if (this.selected) {
      const m = this.legal.find((mm) => mm.tx === x && mm.ty === y);
      if (m) {
        this.doMove(m);
        return true;
      }
      if (p && p.color === 'w' && p !== this.selected) {
        this.select(p);
        return true;
      }
      this.deselect();
      return false;
    }
    if (p && p.color === 'w') {
      if (legalMoves(this.board, p).length) {
        this.select(p);
        return true;
      }
      this.audio.play('invalid');
    }
    return false;
  }

  /** Queues a move while the dark is moving. */
  private queuePre(sq: { x: number; y: number }): void {
    if (this.phase !== 'play' || this.turn !== 'dark' || this.paused || this.help) return;
    const p = this.board.at(sq.x, sq.y);
    const cur = this.pre;
    if (p && p.color === 'w') this.pre = { piece: p, tx: sq.x, ty: sq.y, target: false };
    else if (cur) this.pre = { ...cur, tx: sq.x, ty: sq.y, target: true };
    else return;
    this.audio.play('select');
  }

  private cyclePiece(dir: number): void {
    if (!this.canAct()) return;
    const list = this.board.alive('w').filter((p) => legalMoves(this.board, p).length > 0);
    if (!list.length) return;
    const cur = this.selected ? list.indexOf(this.selected) : -1;
    const next = list[(cur + dir + list.length) % list.length];
    this.select(next);
    this.cursor = { x: next.x, y: next.y };
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    this.pointer = { x: e.clientX, y: e.clientY, active: true };
    this.cursor = null;
    if (this.paused || this.help) return;
    const sq = this.squareAt(e.clientX, e.clientY);
    if (!sq) {
      if (this.selected) this.deselect();
      return;
    }
    if (this.phase === 'play' && this.turn === 'dark') {
      this.queuePre(sq);
      return;
    }
    const p = this.board.at(sq.x, sq.y);
    if (this.canAct() && p && p.color === 'w' && legalMoves(this.board, p).length) {
      this.dragCandidate = p;
      this.dragStart = { x: e.clientX, y: e.clientY };
      try {
        this.renderer.canvas.setPointerCapture(e.pointerId);
      } catch {
        /* capture is optional */
      }
    } else {
      this.dragCandidate = null;
    }
    this.activate(sq.x, sq.y);
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.pointer = { x: e.clientX, y: e.clientY, active: true };
    if (e.pointerType !== 'touch') this.hover = this.squareAt(e.clientX, e.clientY);
    const dc = this.dragCandidate;
    if (dc && !this.dragging && this.selected === dc && Math.hypot(e.clientX - this.dragStart.x, e.clientY - this.dragStart.y) > 9) {
      this.dragging = dc;
      const vp = this.views.get(dc.id);
      if (vp) {
        vp.scale = 1.16;
        vp.lift = 1;
      }
    }
    const d = this.dragging;
    if (d) {
      const vp = this.views.get(d.id);
      if (vp) {
        vp.rx = (e.clientX - this.renderer.bx) / this.renderer.cell - 0.5;
        vp.ry = (e.clientY - this.renderer.by) / this.renderer.cell - 0.5 - 0.3;
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    const d = this.dragging;
    this.dragging = null;
    this.dragCandidate = null;
    if (!d) return;
    const vp = this.views.get(d.id);
    if (!vp) return;
    const sq = this.squareAt(e.clientX, e.clientY);
    const m = sq && this.selected === d ? this.legal.find((mm) => mm.tx === sq.x && mm.ty === sq.y) : null;
    if (m) {
      vp.scale = 1;
      vp.lift = 0.6;
      this.doMove(m);
      return;
    }
    const fx = vp.rx;
    const fy = vp.ry;
    const tk = this.token;
    void this.tween(tk, 0.14, (k) => {
      const e2 = ease.outCubic(k);
      vp.rx = fx + (d.x - fx) * e2;
      vp.ry = fy + (d.y - fy) * e2;
      vp.lift = (1 - k) * 0.9;
      vp.scale = 1 + (1 - k) * 0.16;
    }).catch(() => {});
    if (!sq || this.board.at(sq.x, sq.y) !== d) this.deselect();
  };

  private onPointerLeave = (): void => {
    this.hover = null;
    this.pointer.active = false;
  };

  private onVisibility = (): void => {
    if (document.hidden && !this.paused && (this.phase === 'play' || this.phase === 'intro')) this.togglePause();
  };

  private onKey = (e: KeyboardEvent): void => {
    const tgt = e.target as HTMLElement | null;
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    this.audio.unlock();
    if (k === 'Escape') {
      this.pre = null;
      if (this.help) this.setHelp(false);
      else if (this.selected) this.deselect();
      else this.togglePause();
      e.preventDefault();
      return;
    }
    if (k === 'm' || k === 'M') {
      this.setSetting('sound', !this.settings.sound);
      return;
    }
    if (k === 'h' || k === 'H' || k === '?') {
      this.setHelp(!this.help);
      return;
    }
    if (this.help) return;
    if (k === 'p' || k === 'P') {
      this.togglePause();
      return;
    }
    if (this.phase === 'title') {
      if (k === 'Enter' || k === ' ') {
        e.preventDefault();
        this.startRun();
      }
      return;
    }
    if (this.phase === 'levels') {
      const selected = Number(k);
      if (Number.isInteger(selected) && selected >= 1 && selected <= 9) this.startLevel(selected);
      if (k === 'Escape') this.quitToTitle();
      return;
    }
    if (this.phase === 'gameover') {
      if (k === 'r' || k === 'R' || k === 'Enter' || k === ' ') {
        e.preventDefault();
        this.startLevel(this.level);
      }
      return;
    }
    if (this.paused) {
      if (k === 'r' || k === 'R') this.startRun();
      else if (k === 'Enter' || k === ' ') {
        e.preventDefault();
        this.togglePause();
      }
      return;
    }
    if (this.phase === 'reward') {
      const n = ['1', '2', '3'].indexOf(k);
      if (n >= 0) this.chooseBoon(n);
      return;
    }
    if (this.phase !== 'play') return;
    const queuing = this.turn === 'dark';
    const dirs: Record<string, [number, number]> = {
      ArrowUp: [0, -1],
      w: [0, -1],
      W: [0, -1],
      ArrowDown: [0, 1],
      s: [0, 1],
      S: [0, 1],
      ArrowLeft: [-1, 0],
      a: [-1, 0],
      A: [-1, 0],
      ArrowRight: [1, 0],
      d: [1, 0],
      D: [1, 0],
    };
    const dir = dirs[k];
    if (dir) {
      e.preventDefault();
      const c = this.cursor ?? { x: 4, y: 6 };
      this.cursor = { x: Math.max(0, Math.min(7, c.x + dir[0])), y: Math.max(0, Math.min(7, c.y + dir[1])) };
      this.hover = null;
      return;
    }
    if (k === 'Tab') {
      e.preventDefault();
      if (!queuing) this.cyclePiece(e.shiftKey ? -1 : 1);
      return;
    }
    if (k === 'Enter' || k === ' ') {
      e.preventDefault();
      if (!this.cursor) this.cursor = { x: 4, y: 6 };
      if (queuing) this.queuePre(this.cursor);
      else this.activate(this.cursor.x, this.cursor.y);
    }
  };

  // ----------------------------------------------------------------- frame

  private frame = (ts: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const real = Math.min(0.05, this.lastTs ? (ts - this.lastTs) / 1000 : 0.016);
    this.lastTs = ts;
    const active = !this.paused && !this.help;
    let dt = active ? real * this.timeScale : 0;
    if (this.freeze > 0) {
      this.freeze -= real;
      dt = 0;
    }
    if (dt > 0) {
      for (let i = this.tweens.length - 1; i >= 0; i--) {
        const tw = this.tweens[i];
        tw.t += dt / tw.dur;
        const k = Math.min(1, tw.t);
        tw.fn(k);
        if (k >= 1) {
          this.tweens.splice(i, 1);
          tw.done();
        }
      }
    }
    if (active) this.tick(real);
    if (!this.settings.shake) this.renderer.trauma = 0;
    this.renderer.update(dt, active ? real : 0);
    this.fill();
    this.renderer.draw(this.rs);
    if (this.onFrame) {
      const show = this.settings.timer && this.phase === 'play' && this.turn === 'you' && this.timerArmed;
      this.onFrame(show ? Math.max(0, this.timeLeft / this.turnTime) : -1, this.renderer.shakeX, this.renderer.shakeY);
    }
  };

  private tick(real: number): void {
    if (this.settings.timer && this.phase === 'play' && this.turn === 'you' && !this.busy && this.timerArmed) {
      this.timeLeft -= real;
      const whole = Math.ceil(this.timeLeft);
      if (whole <= 3 && whole > 0 && whole !== this.lastTick) {
        this.lastTick = whole;
        this.audio.play('tick');
      }
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.timeUp();
      }
    }
    if (this.inCheckNow && this.phase === 'play') {
      this.heartAt -= real;
      if (this.heartAt <= 0) {
        this.heartAt = 0.9;
        this.audio.play('heart');
      }
    }
    this.zoomPunch = Math.max(0, this.zoomPunch - real * 0.35);
    this.renderer.zoom = 1 + this.zoomPunch;
    for (const v of this.views.values()) {
      if (v.variant === 'w') continue;
      v.blink = Math.max(0, v.blink - real * 7);
      if (Math.random() < real * 0.28) v.blink = 1;
    }
    const low = this.timerArmed && this.timeLeft < 3 ? 1 : 0;
    this.audio.setTension(this.phase === 'title' ? 0.15 : Math.min(1, 0.1 + this.night * 0.05 + (this.inCheckNow ? 0.5 : 0) + low * 0.4));
    this.audio.update(performance.now() / 1000);
  }

  private fill(): void {
    const rs = this.rs;
    const r = this.renderer;
    const now = performance.now() / 1000;
    rs.time = now;
    rs.pieces = [...this.views.values()];
    rs.selected = this.selected ? this.selected.id : -1;
    rs.dragged = this.dragging ? this.dragging.id : -1;
    rs.marks = this.marks;
    rs.hover = this.hover;
    rs.cursor = this.cursor;
    rs.last = this.last;
    rs.hint = this.hint;
    rs.pre = this.pre ? { x: this.pre.piece.x, y: this.pre.piece.y, tx: this.pre.tx, ty: this.pre.ty, target: this.pre.target } : null;
    const k = this.board.king('w');
    rs.king = k ? { x: k.x, y: k.y } : null;
    rs.check = this.inCheckNow && this.phase !== 'title';
    const bk = this.board.king('b');
    rs.boss = bk ? { x: bk.x, y: bk.y, guarded: blackKingGuarded(this.board), kneel: this.board.alive('b').length === 1 } : null;
    rs.telegraphs = this.telegraphs;
    rs.darkness = this.darkness;
    rs.glow = this.glow;
    rs.dread = this.dread;
    rs.eyes = this.eyes;

    const candleFrac = this.timerArmed ? Math.max(0, Math.min(1, this.timeLeft / this.turnTime)) : 1;
    const candleScale = this.timerArmed ? 0.76 + 0.24 * candleFrac : 1;
    const sputter = this.timerArmed && candleFrac < 0.3 ? 0.9 + 0.1 * Math.sin(now * 31) : 1;
    const flicker = (0.92 + 0.08 * Math.sin(now * 11) * Math.sin(now * 7.3)) * sputter;
    const lights: Light[] = [];
    for (const p of this.board.pieces) {
      if (p.color !== 'w') continue;
      const v = this.views.get(p.id);
      if (!v) continue;
      const isK = p.type === 'k';
      lights.push({ x: v.rx, y: v.ry, r: (isK ? 2.4 : 1.8) * flicker * candleScale, a: (isK ? 0.95 : 0.88) * v.alpha });
    }
    if (this.selected) {
      const v = this.views.get(this.selected.id);
      if (v) lights.push({ x: v.rx, y: v.ry, r: 2.1 * flicker, a: 0.42 });
    }
    const px = (this.pointer.x - r.bx) / r.cell;
    const py = (this.pointer.y - r.by) / r.cell;
    if (this.pointer.active && this.phase === 'play' && px > -1 && px < 9 && py > -1 && py < 9) lights.push({ x: px - 0.5, y: py - 0.5, r: 1.1, a: 0.15 });
    rs.lights = lights;
    rs.pointer = this.pointer.active ? this.pointer : null;

    const tx = this.pointer.active ? px : k ? k.x + 0.5 : 4;
    const ty = this.pointer.active ? py : k ? k.y + 0.5 : 4;
    for (const v of rs.pieces) {
      if (v.variant === 'w') continue;
      const dx = tx - (v.rx + 0.5);
      const dy = ty - (v.ry + 0.5);
      const d = Math.hypot(dx, dy) || 1;
      v.lookX += (dx / d - v.lookX) * 0.2;
      v.lookY += (dy / d - v.lookY) * 0.2;
    }
  }
}
