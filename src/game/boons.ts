import type { PieceType } from './types';

export type BoonId = 'knight' | 'bishop' | 'rook' | 'queen' | 'peasant' | 'return' | 'candle' | 'ward' | 'nerve' | 'pyre';

export type BoonIcon = PieceType | 'candle' | 'ward' | 'nerve' | 'pyre' | 'return';

export interface BoonDef {
  id: BoonId;
  name: string;
  desc: string;
  icon: BoonIcon;
  /** Relative likelihood of being offered. */
  weight: number;
}

export const BOONS: Record<BoonId, BoonDef> = {
  knight: { id: 'knight', name: 'Cavaleiro', desc: 'Um cavaleiro junta-se à tua corte.', icon: 'n', weight: 3 },
  bishop: { id: 'bishop', name: 'Bispo', desc: 'Um bispo junta-se à tua corte.', icon: 'b', weight: 3 },
  rook: { id: 'rook', name: 'Torre', desc: 'Uma torre junta-se à tua corte.', icon: 'r', weight: 3 },
  queen: { id: 'queen', name: 'Dama', desc: 'Uma dama junta-se à tua corte.', icon: 'q', weight: 1.3 },
  peasant: { id: 'peasant', name: 'Peão', desc: 'Um peão marcha por ti. Ao chegar à última fila, transforma-se em dama.', icon: 'p', weight: 1.5 },
  return: { id: 'return', name: 'Ritual de Regresso', desc: 'A tua peça caída mais forte regressa à tua corte.', icon: 'return', weight: 2.5 },
  candle: { id: 'candle', name: 'Vela de Cera', desc: 'A vela dura um pouco mais em cada turno.', icon: 'candle', weight: 1.6 },
  ward: { id: 'ward', name: 'Sigilo Guardião', desc: 'Uma vez por noite, a primeira peça que a horda capturar sobrevive e destrói o atacante.', icon: 'ward', weight: 1.6 },
  nerve: { id: 'nerve', name: 'Nervo de Ferro', desc: 'Perder uma peça deixa de quebrar o teu combo.', icon: 'nerve', weight: 1 },
  pyre: { id: 'pyre', name: 'Pira', desc: 'Ao anoitecer, os dois peões inimigos mais próximos do teu Rei ardem.', icon: 'pyre', weight: 1.5 },
};

export const RECRUITS: BoonId[] = ['knight', 'bishop', 'rook', 'queen', 'peasant'];

export interface BoonState {
  candleLevel: number;
  wardLevel: number;
  nerve: boolean;
  pyreLevel: number;
}

export function rollBoons(night: number, fallen: number, state: BoonState, rng: () => number, maxRecruits = 5): BoonDef[] {
  const pool: BoonDef[] = [BOONS.knight, BOONS.bishop, BOONS.rook, BOONS.peasant];
  if (maxRecruits >= 5 && night >= 3) pool.push(BOONS.queen);
  if (maxRecruits < 5) {
    for (let i = pool.length - 1; i >= 0; i--) {
      const piece = pool[i].id === 'knight' ? 'n' : pool[i].id === 'bishop' ? 'b' : pool[i].id === 'rook' ? 'r' : 'p';
      if (!['p', 'n', 'b', 'r', 'q'].slice(0, maxRecruits).includes(piece)) pool.splice(i, 1);
    }
  }
  if (fallen > 0) pool.push(BOONS.return);
  if (state.candleLevel < 3) pool.push(BOONS.candle);
  if (state.wardLevel < 2) pool.push(BOONS.ward);
  if (!state.nerve) pool.push(BOONS.nerve);
  if (state.pyreLevel < 3) pool.push(BOONS.pyre);

  const picks: BoonDef[] = [];
  const bag = pool.slice();
  while (picks.length < 3 && bag.length) {
    let total = 0;
    for (const b of bag) total += b.weight;
    let r = rng() * total;
    let idx = 0;
    for (let i = 0; i < bag.length; i++) {
      r -= bag[i].weight;
      if (r <= 0) {
        idx = i;
        break;
      }
    }
    picks.push(bag[idx]);
    bag.splice(idx, 1);
  }
  // Always make sure at least one recruit is on offer.
  if (!picks.some((b) => RECRUITS.includes(b.id))) {
    const recruits = pool.filter((b) => RECRUITS.includes(b.id) && !picks.includes(b));
    if (recruits.length) picks[picks.length - 1] = recruits[Math.floor(rng() * recruits.length)];
  }
  return picks;
}
