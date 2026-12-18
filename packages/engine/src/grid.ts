import { CELL_M } from '@embers/rules-5e';
import { getScene, type Scene } from '@embers/content';
import type { Cell, GameState, Unit } from './types';

export const key = (c: Cell) => `${c.x},${c.y}`;
export const unkey = (k: string): Cell => {
  const [x, y] = k.split(',').map(Number);
  return { x, y };
};

export interface Terrain {
  cols: number;
  rows: number;
  walk: boolean[];
  sight: boolean[];
  cover: boolean[];
  hard: boolean[];
  burn: boolean[];
  /** Gewijde grond: ondoden hebben hier Disadvantage */
  holy: boolean[];
}

const cache = new Map<string, Terrain>();

export function terrainOf(sceneOrId: Scene | string): Terrain {
  const scene = typeof sceneOrId === 'string' ? getScene(sceneOrId) : sceneOrId;
  const hit = cache.get(scene.id);
  if (hit) return hit;
  const rows = scene.kaart.terrein.replace(/\n$/, '').split('\n');
  const { kolommen: cols, rijen } = scene.kaart;
  const t: Terrain = { cols, rows: rijen, walk: [], sight: [], cover: [], hard: [], burn: [], holy: [] };
  for (let y = 0; y < rijen; y++) {
    for (let x = 0; x < cols; x++) {
      const l = scene.kaart.legenda[rows[y][x]];
      const i = y * cols + x;
      t.walk[i] = l.begaanbaar;
      t.sight[i] = l.zicht;
      t.cover[i] = l.dekking;
      t.hard[i] = l.moeilijk;
      t.burn[i] = l.brandbaar;
      t.holy[i] = l.gewijd;
    }
  }
  cache.set(scene.id, t);
  return t;
}

export const inBounds = (t: Terrain, c: Cell) => c.x >= 0 && c.y >= 0 && c.x < t.cols && c.y < t.rows;
export const idx = (t: Terrain, c: Cell) => c.y * t.cols + c.x;

export function distM(a: Cell, b: Cell): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * CELL_M;
}
export const adjacent = (a: Cell, b: Cell) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) === 1;

export const living = (s: GameState) => s.units.filter(u => !u.dead);
export function unitAt(s: GameState, c: Cell): Unit | undefined {
  return s.units.find(u => !u.dead && u.x === c.x && u.y === c.y);
}

/** Alle cellen die een lijn tussen twee celmiddens raakt (zonder begin en eind). */
export function lineCells(a: Cell, b: Cell): Cell[] {
  const out: Cell[] = [];
  const seen = new Set<string>();
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * 4;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const c = { x: Math.round(a.x + (b.x - a.x) * t), y: Math.round(a.y + (b.y - a.y) * t) };
    const k = key(c);
    if ((c.x === a.x && c.y === a.y) || (c.x === b.x && c.y === b.y) || seen.has(k)) continue;
    seen.add(k);
    out.push(c);
  }
  return out;
}

export function hasSight(t: Terrain, a: Cell, b: Cell): boolean {
  return lineCells(a, b).every(c => !t.sight[idx(t, c)]);
}

/** Halve dekking: er staat een tafel, toog of iets dergelijks tussen schutter en doel. */
export function hasCover(t: Terrain, from: Cell, to: Cell): boolean {
  if (adjacent(from, to)) return false;
  return lineCells(from, to).some(c => t.cover[idx(t, c)] && !adjacent(c, from));
}

export interface Reach {
  cost: number;
  prev: string | null;
}

const DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/** Kortste paden vanaf een eenheid. Vijanden blokkeren, bondgenoten mag je door, vuur blokkeert. */
function search(s: GameState, unit: Unit, budget: number) {
  const t = terrainOf(s.sceneId);
  const fire = new Set(s.fire);
  const occupant = new Map<string, Unit>();
  for (const u of living(s)) if (u.id !== unit.id) occupant.set(key(u), u);
  const isFoe = (u: Unit) => (unit.side === 'vijand' ? u.side !== 'vijand' : u.side === 'vijand');
  const best = new Map<string, Reach>();
  const startK = key(unit);
  best.set(startK, { cost: 0, prev: null });
  const open: { k: string; cost: number }[] = [{ k: startK, cost: 0 }];
  while (open.length) {
    open.sort((a, b) => a.cost - b.cost);
    const cur = open.shift()!;
    if (cur.cost > (best.get(cur.k)?.cost ?? Infinity)) continue;
    const c = unkey(cur.k);
    for (const [dx, dy] of DIRS) {
      const n = { x: c.x + dx, y: c.y + dy };
      if (!inBounds(t, n)) continue;
      const i = idx(t, n);
      if (!t.walk[i] || fire.has(key(n))) continue;
      // Niet schuin langs een muurhoek glippen.
      if (dx && dy && (!t.walk[idx(t, { x: c.x + dx, y: c.y })] || !t.walk[idx(t, { x: c.x, y: c.y + dy })])) continue;
      const occ = occupant.get(key(n));
      if (occ && isFoe(occ)) continue;
      const cost = cur.cost + CELL_M * (t.hard[i] ? 2 : 1);
      if (cost > budget + 1e-6) continue;
      if (cost < (best.get(key(n))?.cost ?? Infinity)) {
        best.set(key(n), { cost, prev: cur.k });
        open.push({ k: key(n), cost });
      }
    }
  }
  return { best, occupant, startK };
}

/** Waar kan deze eenheid eindigen met `budget` meter beweging. */
export function reachable(s: GameState, unit: Unit, budget: number): Map<string, Reach> {
  const { best, occupant, startK } = search(s, unit, budget);
  for (const k of [...best.keys()]) if (k !== startK && occupant.has(k)) best.delete(k);
  return best;
}

/** Volledig pad (incl. start) naar een vak waar je kunt eindigen. */
export function pathTo(s: GameState, unit: Unit, budget: number, to: Cell): { path: Cell[]; cost: number } | null {
  const { best, occupant, startK } = search(s, unit, budget);
  const end = best.get(key(to));
  if (!end || (key(to) !== startK && occupant.has(key(to)))) return null;
  const path: Cell[] = [];
  let k: string | null = key(to);
  while (k) {
    path.unshift(unkey(k));
    k = best.get(k)!.prev;
  }
  return { path, cost: end.cost };
}

/** Vakken in een kegel vanaf `from` richting `toward`, lengte in meters (5e: 53 graden). */
export function coneCells(t: Terrain, from: Cell, toward: Cell, lengthM: number): Cell[] {
  const len = lengthM / CELL_M;
  const ang = Math.atan2(toward.y - from.y, toward.x - from.x);
  const out: Cell[] = [];
  for (let y = from.y - len - 1; y <= from.y + len + 1; y++) {
    for (let x = from.x - len - 1; x <= from.x + len + 1; x++) {
      const c = { x, y };
      if (!inBounds(t, c) || (x === from.x && y === from.y)) continue;
      const dx = x - from.x;
      const dy = y - from.y;
      const d = Math.hypot(dx, dy);
      if (d > len + 0.5) continue;
      let da = Math.atan2(dy, dx) - ang;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) <= 0.47 + 0.5 / Math.max(d, 1)) {
        if (hasSight(t, from, c)) out.push(c);
      }
    }
  }
  return out;
}

/** Vakken in een bol rond `center`, straal in meters. */
export function sphereCells(t: Terrain, center: Cell, radiusM: number): Cell[] {
  const r = radiusM / CELL_M;
  const out: Cell[] = [];
  for (let y = center.y - r; y <= center.y + r; y++) {
    for (let x = center.x - r; x <= center.x + r; x++) {
      const c = { x, y };
      if (inBounds(t, c) && distM(center, c) <= radiusM && !t.sight[idx(t, c)]) out.push(c);
    }
  }
  return out;
}

export function areaFor(s: GameState, caster: Cell, point: Cell, vorm: { type: 'kegel'; lengte: number } | { type: 'bol'; straal: number }): Cell[] {
  const t = terrainOf(s.sceneId);
  return vorm.type === 'kegel' ? coneCells(t, caster, point, vorm.lengte) : sphereCells(t, point, vorm.straal);
}
