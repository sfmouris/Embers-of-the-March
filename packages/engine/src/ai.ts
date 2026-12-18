import { attackRoll, rollDice } from '@embers/rules-5e';
import { getMonster, getScene } from '@embers/content';
import { adjacent, distM, hasCover, hasSight, idx, living, pathTo, reachable, terrainOf, unkey } from './grid';
import type { Ctx } from './game';
import { damage, emit } from './game';
import type { Cell, Unit } from './types';

/**
 * Eenvoudige gedragsregels voor vijanden:
 * - dichtstbij: loop naar de dichtstbijzijnde staande held en sla.
 * - zwakste: kies de held met het minste leven die je deze beurt kunt halen.
 * - devos: ga achter De Vos aan zolang hij leeft.
 * Wie niet bij zijn doel kan, schiet als hij een afstandswapen heeft, anders loopt hij dichterbij.
 */
export function runEnemyTurn(ctx: Ctx, e: Unit) {
  const { s } = ctx;
  const m = getMonster(e.defId);
  const melee = m.aanvallen.find(a => a.bereik <= 1.5);
  const ranged = m.aanvallen.find(a => a.bereik > 1.5);
  const heroes = living(s).filter(u => u.side === 'held' && !u.down);
  const devos = living(s).find(u => u.side === 'npc' && !u.helpt);
  const reach = reachable(s, e, e.speed);
  const far = reachable(s, e, 90);
  const canEverReach = (t: Unit) => adjacent(e, t) || [...far.keys()].some(k => adjacent(unkey(k), t));
  let candidates: Unit[] = heroes;
  // Achter De Vos aan, tenzij er geen plek naast hem vrij is: dan de helden.
  if (m.gedrag === 'devos' && devos && canEverReach(devos)) candidates = [devos];
  // Altaar: wie op het altaar staat eerst (het ritueel breken).
  if ((e.gedrag ?? m.gedrag) === 'altaar') {
    const op = heroes.filter(h => opAltaar(s.sceneId, h));
    if (op.length) candidates = op;
  }
  // Aartsvijand: staat die held binnen 9 m en is hij te bereiken, dan gaat deze vijand op hem af.
  if (m.aartsvijand) {
    const av = heroes.find(h => h.id === m.aartsvijand);
    if (av && distM(e, av) <= 9 && canEverReach(av)) candidates = [av];
  }
  if (!candidates.length) return;

  // Kosten om naast elk doel te komen (alleen binnen deze beurt).
  const standFor = (target: Unit): { cell: Cell; cost: number } | null => {
    if (adjacent(e, target)) return { cell: { x: e.x, y: e.y }, cost: 0 };
    let best: { cell: Cell; cost: number } | null = null;
    for (const [k, r] of reach) {
      const c = unkey(k);
      if (!adjacent(c, target)) continue;
      if (!best || r.cost < best.cost) best = { cell: c, cost: r.cost };
    }
    return best;
  };

  let target: Unit | undefined;
  let stand: { cell: Cell; cost: number } | null = null;
  if (melee) {
    const options = candidates
      .map(t => ({ t, st: standFor(t) }))
      .filter(o => o.st)
      .sort((a, b) => (m.gedrag === 'zwakste' ? a.t.hp - b.t.hp : 0) || a.st!.cost - b.st!.cost || distM(e, a.t) - distM(e, b.t));
    if (options[0]) {
      target = options[0].t;
      stand = options[0].st;
    }
  }

  if (target && stand) {
    if (stand.cost > 0) moveTo(ctx, e, stand.cell);
    const times = e.meervoudig ?? m.meervoudig;
    for (let i = 0; i < times; i++) {
      if (target.dead || target.down) break;
      enemyAttack(ctx, e, target, melee!);
    }
    return;
  }

  const t = terrainOf(s.sceneId);
  if (ranged) {
    const shootable = candidates
      .filter(c => distM(e, c) <= ranged.bereik && hasSight(t, e, c))
      .sort((a, b) => (m.gedrag === 'zwakste' ? a.hp - b.hp : distM(e, a) - distM(e, b)));
    if (shootable[0]) {
      enemyAttack(ctx, e, shootable[0], ranged);
      return;
    }
  }

  // Niet bereikbaar deze beurt: volg het echte kortste pad richting het dichtstbijzijnde doel.
  let goalCell: Cell | null = null;
  let goalCost = Infinity;
  for (const c of candidates) {
    for (const [k, r] of far) {
      const cc = unkey(k);
      if (adjacent(cc, c) && r.cost < goalCost) {
        goalCost = r.cost;
        goalCell = cc;
      }
    }
  }
  if (goalCell) {
    const full = pathTo(s, e, 90, goalCell);
    if (full) {
      // Loop het pad af zo ver als je snelheid toelaat, en eindig op een vrij vak.
      for (let i = full.path.length - 1; i > 0; i--) {
        const c = full.path[i];
        if (reach.has(`${c.x},${c.y}`)) {
          moveTo(ctx, e, c);
          break;
        }
      }
    }
  }
  if (ranged) {
    const shoot = candidates.find(c => distM(e, c) <= ranged.bereik && hasSight(t, e, c));
    if (shoot) enemyAttack(ctx, e, shoot, ranged);
  }
}

/**
 * Beurt van een bondgenoot: loop naar de dichtstbijzijnde vijand (of alleen naar `doelwit`) en sla één keer.
 * Met `markeer` wijst een treffer de zwakke plek aan: de volgende aanval op dat doel heeft Advantage.
 */
export function runAllyTurn(ctx: Ctx, e: Unit, b: { aanval: { naam: string; bonus: number; schade: string; type: string; bereik: number; vfx: string }; doelwit?: string; markeer?: boolean }) {
  const { s } = ctx;
  const t = terrainOf(s.sceneId);
  const foes = living(s).filter(u => u.side === 'vijand' && (!b.doelwit || u.defId === b.doelwit));
  if (!foes.length) return;
  const sla = (doel: Unit) => {
    const voor = doel.hp;
    enemyAttack(ctx, e, doel, b.aanval);
    if (b.markeer && doel.hp < voor && !doel.dead) {
      doel.marked = true;
      emit(ctx, { t: 'toast', tekst: `Zwakke plek! Advantage op de volgende aanval op ${doel.short}.` });
    }
  };
  const inBereik = (van: Cell, doel: Unit) => (b.aanval.bereik <= 1.5 ? adjacent(van, doel) : distM(van, doel) <= b.aanval.bereik && hasSight(t, van, doel));
  const nu = foes.filter(f => inBereik(e, f)).sort((x, y) => distM(e, x) - distM(e, y))[0];
  if (nu) return sla(nu);
  // Dichtstbijzijnde plek vanwaar hij kan slaan; deze beurt zo ver als hij komt.
  const far = reachable(s, e, 90);
  let best: { cell: Cell; cost: number; doel: Unit } | null = null;
  for (const [k, r] of far) {
    const c = unkey(k);
    for (const f of foes) if (inBereik(c, f) && (!best || r.cost < best.cost)) best = { cell: c, cost: r.cost, doel: f };
  }
  if (!best) return;
  const pad = pathTo(s, e, 90, best.cell);
  if (!pad) return;
  const reach = reachable(s, e, e.speed);
  for (let i = pad.path.length - 1; i > 0; i--) {
    const c = pad.path[i];
    if (reach.has(`${c.x},${c.y}`)) {
      moveTo(ctx, e, c);
      break;
    }
  }
  if (inBereik(e, best.doel)) sla(best.doel);
}

function moveTo(ctx: Ctx, e: Unit, c: Cell) {
  const p = pathTo(ctx.s, e, e.speed, c);
  if (!p) return;
  e.x = c.x;
  e.y = c.y;
  emit(ctx, { t: 'move', unitId: e.id, path: p.path });
}

function enemyAttack(ctx: Ctx, e: Unit, target: Unit, a: { naam: string; bonus: number; schade: string; type: string; bereik: number; vfx: string }) {
  const { s, rand } = ctx;
  const cover = a.bereik > 1.5 && hasCover(terrainOf(s.sceneId), e, target) ? 2 : 0;
  const adv = target.marked;
  if (adv) target.marked = false;
  // Gewijde grond: een ondode die erop staat, of een held erop aanvalt, heeft Disadvantage.
  const t = terrainOf(s.sceneId);
  const dis = e.side === 'vijand' && getMonster(e.defId).ondood && (t.holy[idx(t, e)] || t.holy[idx(t, target)]);
  const edge = adv === dis ? null : adv ? 'voordeel' : 'nadeel';
  const r = attackRoll(rand, a.bonus, target.ac + cover, { edge });
  emit(ctx, {
    t: 'roll', unitId: e.id, kind: 'aanval', label: `${e.short}: ${a.naam} op ${target.short}${cover ? ' (cover +2)' : ''}${dis && edge ? ', Disadvantage (gewijde grond)' : ''}`,
    dice: r.dice, bonus: r.bonus, total: r.total, vs: r.ac, outcome: r.outcome, targetId: target.id,
  });
  const hit = r.outcome === 'raak' || r.outcome === 'kritiek';
  const crit = r.outcome === 'kritiek';
  emit(ctx, { t: 'vfx', name: a.vfx, unitId: e.id, from: { x: e.x, y: e.y }, to: { x: target.x, y: target.y }, targetIds: [target.id], hit, crit });
  if (!hit) return;
  const d = rollDice(a.schade, rand, { crit });
  emit(ctx, { t: 'roll', unitId: e.id, kind: 'schade', label: `${a.naam}: schade${crit ? ' (Critical hit)' : ''}`, dice: d.dice, bonus: d.bonus, total: d.total, targetId: target.id });
  damage(ctx, target, d.total, a.type, crit);
}

function opAltaar(sceneId: string, c: Cell): boolean {
  const scene = getScene(sceneId);
  const rows = scene.kaart.terrein.replace(/\n$/, '').split('\n');
  return !!scene.kaart.legenda[rows[c.y]?.[c.x]]?.ritueel;
}
