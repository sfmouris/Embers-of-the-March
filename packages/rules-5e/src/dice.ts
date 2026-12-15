/** Een willekeurige bron die een getal in [0,1) geeft. De engine geeft een vaste (seeded) bron mee. */
export type Rand = () => number;

export const DIE_SIDES = [4, 6, 8, 10, 12, 20] as const;
export type DieSides = (typeof DIE_SIDES)[number];

export interface DiceExpr {
  count: number;
  sides: DieSides;
  bonus: number;
}

export interface DieResult {
  sides: DieSides;
  value: number;
  /** true als deze steen niet meetelt (laagste bij voordeel, hoogste bij nadeel) */
  dropped?: boolean;
}

/** Leest "2d6+3", "1d10", "3d8-1" of "4". */
export function parseDice(expr: string): DiceExpr {
  const s = expr.replace(/\s+/g, '');
  const m = /^(?:(\d*)d(\d+))?([+-]\d+)?$/.exec(s);
  if (!m || (!m[2] && !m[3])) {
    const n = Number(s);
    if (Number.isFinite(n)) return { count: 0, sides: 6, bonus: n };
    throw new Error(`Onbekende dobbelsteen: ${expr}`);
  }
  const count = m[2] ? (m[1] ? Number(m[1]) : 1) : 0;
  const sides = (m[2] ? Number(m[2]) : 6) as DieSides;
  if (m[2] && !DIE_SIDES.includes(sides)) throw new Error(`Geen D&D-steen: d${sides}`);
  return { count, sides, bonus: m[3] ? Number(m[3]) : 0 };
}

export function rollDie(sides: DieSides, rand: Rand): number {
  return 1 + Math.floor(rand() * sides);
}

export interface DiceRoll {
  dice: DieResult[];
  bonus: number;
  total: number;
}

/** Gooit een uitdrukking. `extraDice` verdubbelt het aantal stenen (kritieke treffer). */
export function rollDice(expr: string | DiceExpr, rand: Rand, opts: { crit?: boolean; extra?: string[] } = {}): DiceRoll {
  const e = typeof expr === 'string' ? parseDice(expr) : expr;
  const dice: DieResult[] = [];
  const count = opts.crit ? e.count * 2 : e.count;
  for (let i = 0; i < count; i++) dice.push({ sides: e.sides, value: rollDie(e.sides, rand) });
  let bonus = e.bonus;
  for (const x of opts.extra ?? []) {
    const ex = parseDice(x);
    const n = opts.crit ? ex.count * 2 : ex.count;
    for (let i = 0; i < n; i++) dice.push({ sides: ex.sides, value: rollDie(ex.sides, rand) });
    bonus += ex.bonus;
  }
  const total = Math.max(0, dice.reduce((a, d) => a + d.value, 0) + bonus);
  return { dice, bonus, total };
}

/** Gemiddelde van een uitdrukking, handig voor de AI en balanstests. */
export function averageDice(expr: string): number {
  const e = parseDice(expr);
  return e.count * (e.sides + 1) / 2 + e.bonus;
}
