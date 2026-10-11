export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface Piece {
  id: number;
  type: PieceType;
  color: Color;
  x: number;
  y: number;
  alive: boolean;
  /** A white piece that fell and now serves the dark. */
  fallen?: boolean;
  /** The Black King. */
  boss?: boolean;
}

export interface Move {
  piece: Piece;
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  capture: Piece | null;
  promote: PieceType | null;
}

export interface Square {
  x: number;
  y: number;
}
