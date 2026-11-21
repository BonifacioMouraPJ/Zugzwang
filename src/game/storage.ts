import { MAX_LEVELS } from './nights';

export interface ScoreEntry {
  name: string;
  score: number;
  night: number;
  date: number;
}

export interface Settings {
  sound: boolean;
  timer: boolean;
  shake: boolean;
}

const SCORES_KEY = 'zugzwang.scores.v1';
const SETTINGS_KEY = 'zugzwang.settings.v1';
const NAME_KEY = 'zugzwang.name.v1';
const LEVEL_KEY = 'zugzwang.levels.v1';
export const MAX_SCORES = 8;

export interface LevelProgress {
  unlocked: number;
  completed: number[];
}


export function loadLevelProgress(): LevelProgress {
  const saved = read<Partial<LevelProgress>>(LEVEL_KEY, {});
  const completed = Array.isArray(saved.completed)
    ? [...new Set(saved.completed.filter((n) => Number.isInteger(n) && n >= 1 && n <= MAX_LEVELS))]
    : [];
  // Recover the unlock even if a previous app version wrote the completion
  // list but failed before updating the next-level pointer.
  const recoveredUnlock = completed.length ? Math.max(...completed) + 1 : 1;
  const unlocked = Math.max(1, Math.min(MAX_LEVELS, Math.max(Math.floor(saved.unlocked ?? 1), recoveredUnlock)));
  return { unlocked, completed };
}

export function completeLevel(level: number): LevelProgress {
  const progress = loadLevelProgress();
  if (!progress.completed.includes(level)) progress.completed.push(level);
  progress.unlocked = Math.max(progress.unlocked, Math.min(MAX_LEVELS, level + 1));
  write(LEVEL_KEY, progress);
  return progress;
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage may be unavailable (private mode); the game still works */
  }
}

export function loadScores(): ScoreEntry[] {
  const list = read<ScoreEntry[]>(SCORES_KEY, []);
  if (!Array.isArray(list)) return [];
  return list
    .filter((e) => e && typeof e.score === 'number')
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_SCORES);
}

/** Inserts an entry and returns its rank (0-based) or -1 if it did not place. */
export function saveScore(entry: ScoreEntry): { scores: ScoreEntry[]; rank: number } {
  const list = loadScores();
  list.push(entry);
  list.sort((a, b) => b.score - a.score || a.date - b.date);
  const rank = list.indexOf(entry);
  const scores = list.slice(0, MAX_SCORES);
  write(SCORES_KEY, scores);
  return { scores, rank: rank < MAX_SCORES ? rank : -1 };
}

export function renameScore(index: number, name: string): ScoreEntry[] {
  const list = loadScores();
  if (list[index]) {
    list[index].name = name;
    write(SCORES_KEY, list);
  }
  return list;
}

export function loadSettings(): Settings {
  return { sound: true, timer: true, shake: true, ...read<Partial<Settings>>(SETTINGS_KEY, {}) };
}

export function saveSettings(s: Settings): void {
  write(SETTINGS_KEY, s);
}

export function loadName(): string {
  const n = read<string>(NAME_KEY, 'WANDERER');
  return typeof n === 'string' && n.trim() ? n.slice(0, 12) : 'WANDERER';
}

export function saveName(name: string): void {
  write(NAME_KEY, name.slice(0, 12));
}
