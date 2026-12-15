import { DieResult, Rand, rollDie } from './dice';

export type Edge = 'voordeel' | 'nadeel' | null;

/** Combineert bronnen van voordeel en nadeel volgens 5e: beide heffen elkaar op. */
export function combineEdge(adv: boolean, dis: boolean): Edge {
  if (adv && !dis) return 'voordeel';
  if (dis && !adv) return 'nadeel';
  return null;
}

export interface D20Roll {
  dice: DieResult[];
  natural: number;
}

/** Gooit een d20 met voordeel of nadeel. `luckyOnes`: halflingen gooien een 1 opnieuw. */
export function rollD20(rand: Rand, edge: Edge = null, luckyOnes = false): D20Roll {
  const one = () => {
    let v = rollDie(20, rand);
    if (luckyOnes && v === 1) v = rollDie(20, rand);
    return v;
  };
  if (!edge) {
    const v = one();
    return { dice: [{ sides: 20, value: v }], natural: v };
  }
  const a = one();
  const b = one();
  const keepA = edge === 'voordeel' ? a >= b : a <= b;
  return {
    dice: [
      { sides: 20, value: a, dropped: !keepA },
      { sides: 20, value: b, dropped: keepA },
    ],
    natural: keepA ? a : b,
  };
}

export type AttackOutcome = 'kritiek' | 'raak' | 'mis' | 'blunder';

export interface AttackCheck extends D20Roll {
  bonus: number;
  total: number;
  ac: number;
  outcome: AttackOutcome;
}

/** Aanvalsworp tegen pantser. Een 20 (of vanaf `critFrom`) raakt altijd kritiek, een 1 mist altijd. */
export function attackRoll(
  rand: Rand,
  bonus: number,
  ac: number,
  opts: { edge?: Edge; critFrom?: number; luckyOnes?: boolean; extraBonus?: number } = {},
): AttackCheck {
  const r = rollD20(rand, opts.edge ?? null, opts.luckyOnes);
  const b = bonus + (opts.extraBonus ?? 0);
  const total = r.natural + b;
  let outcome: AttackOutcome;
  if (r.natural === 1) outcome = 'blunder';
  else if (r.natural >= (opts.critFrom ?? 20)) outcome = 'kritiek';
  else outcome = total >= ac ? 'raak' : 'mis';
  return { ...r, bonus: b, total, ac, outcome };
}

export interface SaveCheck extends D20Roll {
  bonus: number;
  total: number;
  dc: number;
  success: boolean;
}

/** Reddingsworp tegen een moeilijkheidsgraad (DC). */
export function savingThrow(rand: Rand, bonus: number, dc: number, edge: Edge = null): SaveCheck {
  const r = rollD20(rand, edge);
  const total = r.natural + bonus;
  return { ...r, bonus, total, dc, success: total >= dc };
}

/** Afstand in meters op het verborgen raster: elk vak, ook schuin, telt 1,5 m (SRD-variant). */
export const CELL_M = 1.5;
export function gridDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * CELL_M;
}
