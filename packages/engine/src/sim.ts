/**
 * Nagespeelde gevechten met domme helden, voor de balans.
 * Gebruik: pnpm --filter @embers/engine sim [aantal] [helden,komma,gescheiden] [gevecht]
 * Of alle gevechten bij 1 tot 4 helden: pnpm --filter @embers/engine sim tabel [aantal] [oud]
 */
import { getHeld, getVaardigheid } from '@embers/content';
import { applyCommand, createGame, GameError, abilityBlock } from './index';
import { adjacent, distM, hasSight, reachable, terrainOf, unkey } from './grid';
import { knoppen } from './schaal';
import type { GameState, Unit } from './types';

function tryCmd(s: GameState, cmd: Parameters<typeof applyCommand>[1]): GameState {
  try {
    return applyCommand(s, cmd).state;
  } catch (e) {
    if (e instanceof GameError) return s;
    throw e;
  }
}

function heroTurn(s: GameState, h: Unit): GameState {
  const token = `t-${h.id}`;
  const foes = () => s.units.filter(u => u.side === 'vijand' && !u.dead);
  const me = () => s.units.find(u => u.id === h.id)!;
  const held = getHeld(h.id);
  const vs = held.vaardigheden.map(getVaardigheid);

  // Genezen als iemand neer ligt of laag staat.
  const heal = vs.find(v => v.genezing && v.doel === 'bondgenoot');
  if (heal && !abilityBlock(s, me(), heal)) {
    const hurt = s.units.filter(u => u.side === 'held' && (u.down || u.hp < u.maxHp * 0.35) && distM(me(), u) <= heal.bereik)[0];
    if (hurt) s = tryCmd(s, { t: 'ability', token, abilityId: heal.id, targetId: hurt.id });
  }
  const self = vs.find(v => v.genezing && v.doel === 'zelf');
  if (self && me().hp < me().maxHp * 0.5 && !abilityBlock(s, me(), self)) s = tryCmd(s, { t: 'ability', token, abilityId: self.id });

  const attacks = vs.filter(v => v.doel === 'vijand');
  const ranged = attacks.filter(v => v.bereik > 1.5);
  const melee = attacks.find(v => v.bereik <= 1.5);
  const t = terrainOf(s.sceneId);
  const nearest = foes().sort((a, b) => distM(me(), a) - distM(me(), b))[0];
  if (!nearest) return s;

  // Sparrow: staat er geen vijand naast haar en is er een doel voor de boog, dan Steady Aim + schieten.
  const mik = vs.find(v => v.mikken);
  if (mik && !adjacent(me(), nearest) && !abilityBlock(s, me(), mik) && ranged.some(r => foes().some(f => distM(me(), f) <= r.bereik && hasSight(t, me(), f)))) {
    s = tryCmd(s, { t: 'ability', token, abilityId: mik.id });
  } else if (melee && (held.id === 'bram' || held.id === 'gerda' || held.id === 'mus')) {
    if (!adjacent(me(), nearest)) {
      const reach = reachable(s, me(), me().turn.move);
      let best: string | null = null;
      let bestD = Infinity;
      for (const [k] of reach) {
        const c = unkey(k);
        const d = distM(c, nearest);
        if (d < bestD) { bestD = d; best = k; }
      }
      if (best && best !== `${me().x},${me().y}`) s = tryCmd(s, { t: 'move', token, to: unkey(best) });
    }
    const n2 = foes().sort((a, b) => distM(me(), a) - distM(me(), b))[0];
    if (n2 && adjacent(me(), n2)) s = tryCmd(s, { t: 'ability', token, abilityId: melee.id, targetId: n2.id });
  }
  if (me().turn.action > 0) {
    for (const r of ranged) {
      if (abilityBlock(s, me(), r)) continue;
      const tg = foes().filter(f => distM(me(), f) <= r.bereik && hasSight(t, me(), f)).sort((a, b) => a.hp - b.hp)[0];
      if (tg) { s = tryCmd(s, { t: 'ability', token, abilityId: r.id, targetId: tg.id }); break; }
    }
  }
  return tryCmd(s, { t: 'endTurn', token });
}

export function simulate(heroes: string[], seed: number, sceneId = 'taverne') {
  let s = createGame('SIM', seed, sceneId);
  for (const h of heroes) s = applyCommand(s, { t: 'join', heroId: h, name: h, token: `t-${h}` }).state;
  s = applyCommand(s, { t: 'start', token: `t-${heroes[0]}` }).state;
  s = applyCommand(s, { t: 'regie', token: `t-${heroes[0]}`, actie: 'initiatief' }).state;
  let guard = 0;
  const schade: Record<string, number> = {};
  while (s.phase === 'gevecht' && guard++ < 400) {
    const next = s.units.find(u => u.id === s.activeHeroId);
    if (!next) break;
    const before = s.version;
    const hpVoor = s.units.filter(u => u.side === 'vijand').reduce((a, u) => a + Math.max(0, u.hp), 0);
    s = heroTurn(s, next);
    const hpNa = s.units.filter(u => u.side === 'vijand').reduce((a, u) => a + Math.max(0, u.hp), 0);
    schade[next.id] = (schade[next.id] ?? 0) + Math.max(0, hpVoor - hpNa);
    if (s.version === before) s = tryCmd(s, { t: 'endTurn', token: `t-${next.id}` });
  }
  const downs = s.events.filter(e => e.t === 'down').length;
  const hs = s.units.filter(u => u.side === 'held');
  const verlies = 1 - hs.reduce((a, u) => a + Math.max(0, u.hp), 0) / hs.reduce((a, u) => a + u.maxHp, 0);
  return { verlies, result: s.afloop?.result ?? 'onbeslist', rounds: s.round, downs, devos: s.flags.devos_leeft, fire: s.fire.length, schade };
}

const HELDEN = ['bram', 'mus', 'gerda', 'aelwen'];
function groepen(k: number): string[][] {
  const uit: string[][] = [];
  const stap = (i: number, c: string[]) => {
    if (c.length === k) { uit.push(c); return; }
    for (let j = i; j < HELDEN.length; j++) stap(j + 1, [...c, HELDEN[j]]);
  };
  stap(0, []);
  return uit;
}

/** Elk gevecht met 1, 2, 3 en 4 helden, over alle samenstellingen: is de druk gelijk? */
function tabel(n: number) {
  console.log('Per gevecht en aantal helden: gewonnen %, deel van het leven kwijt %, keer neer per held');
  for (const sc of ['proloog_markt', 'taverne', 'riool', 'knekelhof', 'smidswijk', 'sterrentoren', 'grot_voorhal', 'grot_ysolde']) {
    const cellen: string[] = [];
    for (let k = 1; k <= 4; k++) {
      let won = 0, tot = 0, neer = 0, kwijt = 0;
      for (const g of groepen(k)) {
        for (let i = 0; i < n; i++) {
          const r = simulate(g, 500 + i, sc);
          tot++;
          if (r.result === 'gewonnen') won++;
          neer += r.downs / k;
          kwijt += r.verlies;
        }
      }
      cellen.push(`${k}: ${Math.round((won / tot) * 100)}% / ${Math.round((kwijt / tot) * 100)}% / ${(neer / tot).toFixed(2)}`);
    }
    console.log(`  ${sc.padEnd(14)} ${cellen.join('   ')}`);
  }
}

const isMain = process.argv[1]?.endsWith('sim.ts');
if (isMain && process.argv[2] === 'tabel') {
  if (process.argv[4] === 'oud') knoppen.aan = false;
  tabel(Number(process.argv[3] ?? 40));
} else if (isMain) {
  const n = Number(process.argv[2] ?? 300);
  const heroes = (process.argv[3] ?? 'bram,mus,gerda,aelwen').split(',');
  const scene = process.argv[4] ?? 'taverne';
  const res = Array.from({ length: n }, (_, i) => simulate(heroes, 1000 + i, scene));
  const won = res.filter(r => r.result === 'gewonnen').length;
  const avg = (f: (r: (typeof res)[0]) => number) => (res.reduce((a, r) => a + f(r), 0) / n).toFixed(1);
  console.log(`${heroes.join(', ')} in ${scene}: ${n} gevechten`);
  console.log(`  gewonnen ${((won / n) * 100).toFixed(0)}%, gemiddeld ${avg(r => r.rounds)} rondes, ${avg(r => r.downs)} keer een held neer`);
  console.log(`  schade per held: ${heroes.map(h => `${h} ${avg(r => r.schade[h] ?? 0)}`).join(', ')}`);
  console.log(`  De Vos leeft ${((res.filter(r => r.devos).length / n) * 100).toFixed(0)}%, brandende vakken aan het eind ${avg(r => r.fire)}`);
}
