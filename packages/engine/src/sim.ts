/**
 * Nagespeelde gevechten met domme helden, voor de balans.
 * Gebruik: pnpm --filter @embers/engine sim [aantal] [helden,komma,gescheiden]
 */
import { getHeld, getVaardigheid } from '@embers/content';
import { applyCommand, createGame, GameError, abilityBlock } from './index';
import { adjacent, distM, hasSight, reachable, terrainOf, unkey } from './grid';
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

export function simulate(heroes: string[], seed: number) {
  let s = createGame('SIM', seed);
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
  return { result: s.afloop?.result ?? 'onbeslist', rounds: s.round, downs, devos: s.flags.devos_leeft, fire: s.fire.length, schade };
}

const isMain = process.argv[1]?.endsWith('sim.ts');
if (isMain) {
  const n = Number(process.argv[2] ?? 300);
  const heroes = (process.argv[3] ?? 'bram,mus,gerda,aelwen').split(',');
  const res = Array.from({ length: n }, (_, i) => simulate(heroes, 1000 + i));
  const won = res.filter(r => r.result === 'gewonnen').length;
  const avg = (f: (r: (typeof res)[0]) => number) => (res.reduce((a, r) => a + f(r), 0) / n).toFixed(1);
  console.log(`${heroes.join(', ')}: ${n} gevechten`);
  console.log(`  gewonnen ${((won / n) * 100).toFixed(0)}%, gemiddeld ${avg(r => r.rounds)} rondes, ${avg(r => r.downs)} keer een held neer`);
  console.log(`  schade per held: ${heroes.map(h => `${h} ${avg(r => r.schade[h] ?? 0)}`).join(', ')}`);
  console.log(`  De Vos leeft ${((res.filter(r => r.devos).length / n) * 100).toFixed(0)}%, brandende vakken aan het eind ${avg(r => r.fire)}`);
}
