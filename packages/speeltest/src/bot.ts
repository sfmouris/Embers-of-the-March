/**
 * Speelbots: spelers die alleen zien wat een telefoon ziet (de publieke stand) en daarmee kiezen.
 * Ze gebruiken dezelfde controles als de telefoon (abilityBlock, doelenVoor, reachable). Weigert de
 * server toch een zet, dan klopt telefoon en server niet met elkaar: dat telt als bevinding.
 */
import { getHeld, getMonster, getScene, getVaardigheid, type Vaardigheid } from '@embers/content';
import { verhaal as draaiboek } from '@embers/content/verhaal';
import {
  abilityBlock,
  adjacent,
  areaFor,
  distM,
  doelenVoor,
  hasSight,
  idx,
  inBounds,
  key,
  pathTo,
  reachable,
  terrainOf,
  unkey,
  vlagKlopt,
  type Cell,
  type Command,
  type GameState,
  type Unit,
  type VerhaalActie,
  type Wacht,
} from '@embers/engine';

export type Rand = () => number;
type ZonderToken<T> = T extends unknown ? Omit<T, 'token'> : never;
export type Zet = ZonderToken<Extract<Command, { t: 'move' | 'ability' | 'endTurn' | 'wacht' }>>;

/** Hoe iemand speelt. Kansen tussen 0 en 1. */
export interface Persona {
  naam: 'slim' | 'beginner' | 'haastig' | 'voorzichtig';
  /** Kiest een willekeurige zet in plaats van de beste */
  gok: number;
  /** Vergeet de Bonus Action en gratis kaarten */
  vergeet: number;
  /** Eindigt de beurt na alleen lopen */
  stopVroeg: number;
  /** Begrijpt het doel van het gevecht (altaar, brand) */
  kentDoel: number;
  /** Geneest een maat die neer ligt of laag staat */
  helpt: number;
  /** Lost zijn ring van het raadsel goed op bij de eerste poging */
  raadsel: number;
  /** Denktijd per zet in een gevecht (ms): kaart openen, doel kiezen, vegen */
  denkMs: number;
  /** Leessnelheid in tekens per seconde */
  leesTps: number;
}

export const PERSONAS: Record<Persona['naam'], Persona> = {
  slim: { naam: 'slim', gok: 0.05, vergeet: 0.1, stopVroeg: 0, kentDoel: 0.95, helpt: 0.95, raadsel: 0.8, denkMs: 7000, leesTps: 17 },
  beginner: { naam: 'beginner', gok: 0.45, vergeet: 0.6, stopVroeg: 0.15, kentDoel: 0.4, helpt: 0.5, raadsel: 0.45, denkMs: 14000, leesTps: 14 },
  haastig: { naam: 'haastig', gok: 0.2, vergeet: 0.4, stopVroeg: 0.05, kentDoel: 0.6, helpt: 0.6, raadsel: 0.5, denkMs: 4500, leesTps: 24 },
  voorzichtig: { naam: 'voorzichtig', gok: 0.1, vergeet: 0.2, stopVroeg: 0, kentDoel: 0.85, helpt: 1, raadsel: 0.7, denkMs: 11000, leesTps: 15 },
};

/** Wat de bot binnen één beurt onthoudt. */
export interface BeurtGeheugen {
  zetten: number;
  stappen: number;
  vergeet: boolean;
  stopVroeg: boolean;
  kentDoel: boolean;
  helpt: boolean;
  gok: boolean;
}

export function nieuweBeurt(p: Persona, rand: Rand): BeurtGeheugen {
  return { zetten: 0, stappen: 0, vergeet: rand() < p.vergeet, stopVroeg: rand() < p.stopVroeg, kentDoel: rand() < p.kentDoel, helpt: rand() < p.helpt, gok: rand() < p.gok };
}

// ---------------------------------------------------------------- rekenhulp

function gemiddeld(dobbel: string): number {
  const m = /^(\d*)d(\d+)([+-]\d+)?$/.exec(dobbel) ?? /^()()([+-]?\d+)$/.exec(dobbel);
  if (!m) return 0;
  const n = m[2] ? Number(m[1] || 1) : 0;
  return n * ((Number(m[2] || 0) + 1) / 2) + Number(m[3] ?? 0);
}

const vijanden = (s: GameState) => s.units.filter(u => u.side === 'vijand' && !u.dead);
const maten = (s: GameState) => s.units.filter(u => u.side === 'held');

interface Optie { zet: Zet; score: number; afstand: boolean; soort: 'aanval' | 'gebied' }

function schadeFactor(doel: Unit, type: string): number {
  const m = getMonster(doel.defId);
  if (m.immuun.includes(type)) return 0;
  if (m.kwetsbaar.includes(type)) return 2;
  if (m.weerstand.includes(type)) return 0.5;
  return 1;
}

/** Alle aanvallen die nu kunnen, met een ruwe verwachte schade. */
export function aanvalOpties(s: GameState, me: Unit, slim: boolean): Optie[] {
  const held = getHeld(me.id);
  const uit: Optie[] = [];
  const t = terrainOf(s.sceneId);
  for (const v of held.vaardigheden.map(getVaardigheid)) {
    if (!v.schade || abilityBlock(s, me, v)) continue;
    const dmg = gemiddeld(v.schade.dobbel);
    const slotKost = v.plaats ? 1.5 * v.plaats : 0;
    if (v.doel === 'vijand') {
      for (const d of doelenVoor(s, me, v)) {
        if (d.reden) continue;
        let kans: number;
        if (v.aanval) {
          const p = Math.max(0.05, Math.min(0.95, (21 - (d.pantser + d.dekking - v.aanval.bonus)) / 20));
          kans = d.kant === 'voordeel' ? 1 - (1 - p) ** 2 : d.kant === 'nadeel' ? p ** 2 : p;
        } else {
          const bonus = getMonster(d.unit.defId).redding[v.redding!.stat];
          const mis = Math.max(0.05, Math.min(0.95, (v.redding!.dc - bonus - 1) / 20));
          kans = mis + (v.redding!.half ? (1 - mis) * 0.5 : 0);
        }
        const sluip = d.sluip && held.sluipaanval ? gemiddeld(held.sluipaanval) : 0;
        let score = kans * (dmg * (v.aanval?.stralen ?? 1) + sluip) * (slim ? schadeFactor(d.unit, v.schade.type) : 1);
        if (dmg + sluip >= d.unit.hp) score += 2;
        // Geen dure spreuk op een vijand die al bijna om is.
        if (v.plaats && d.unit.hp <= 6) score -= 4;
        uit.push({ zet: { t: 'ability', abilityId: v.id, targetId: d.unit.id }, score: score - slotKost, afstand: v.bereik > 1.5, soort: 'aanval' });
      }
    } else if (v.doel === 'gebied' && v.vorm) {
      for (const f of vijanden(s)) {
        const punt = { x: f.x, y: f.y };
        if (distM(me, punt) > v.bereik) continue;
        if (v.vorm.type === 'bol' && !hasSight(t, me, punt)) continue;
        const vakken = new Set(areaFor(s, me, punt, v.vorm).map(key));
        const geraakt = s.units.filter(u => !u.dead && !u.down && u.id !== me.id && vakken.has(key(u)));
        const vij = geraakt.filter(u => u.side === 'vijand');
        const vrienden = geraakt.filter(u => u.side !== 'vijand');
        if (!vij.length) continue;
        const score = vij.reduce((a, u) => a + dmg * 0.75 * (slim ? schadeFactor(u, v.schade!.type) : 1), 0) - vrienden.length * dmg * 1.5 - slotKost;
        uit.push({ zet: { t: 'ability', abilityId: v.id, point: punt }, score: vij.length < 2 ? score - 3 : score, afstand: true, soort: 'gebied' });
      }
    }
  }
  return uit.sort((a, b) => b.score - a.score);
}

/** Loop zo ver als deze beurt kan richting het goedkoopste vak dat aan `past` voldoet. */
function loopRichting(s: GameState, me: Unit, past: (c: Cell) => boolean): Cell | null {
  const ver = reachable(s, me, 300);
  let doel: Cell | null = null;
  let kost = Infinity;
  for (const [k, r] of ver) {
    const c = unkey(k);
    if (r.cost < kost && past(c)) {
      kost = r.cost;
      doel = c;
    }
  }
  if (!doel || kost === 0) return null;
  const pad = pathTo(s, me, 300, doel)?.path ?? [];
  const nu = reachable(s, me, me.turn.move);
  for (let i = pad.length - 1; i > 0; i--) {
    const c = pad[i];
    if (nu.has(key(c))) return c;
  }
  return null;
}

/** Altaarvakken van een ritueelscène, als het ritueel nu kan. */
function altaar(s: GameState): Cell[] {
  const scene = getScene(s.sceneId);
  if (!scene.ritueel || !scene.ritueel.vereist.every(f => vlagKlopt(s, f))) return [];
  const rijen = scene.kaart.terrein.replace(/\n$/, '').split('\n');
  const uit: Cell[] = [];
  rijen.forEach((rij, y) => [...rij].forEach((ch, x) => scene.kaart.legenda[ch]?.ritueel && uit.push({ x, y })));
  return uit;
}

const opVak = (lijst: Cell[], u: Cell) => lijst.some(c => c.x === u.x && c.y === u.y);

// ---------------------------------------------------------------- gevecht

/** De volgende zet van de held die aan de beurt is. */
export function gevechtZet(s: GameState, heroId: string, p: Persona, rand: Rand, mem: BeurtGeheugen): Zet {
  const me = s.units.find(u => u.id === heroId)!;
  const held = getHeld(heroId);
  const slim = p.naam !== 'beginner';
  const vs = held.vaardigheden.map(getVaardigheid);
  const kan = (v: Vaardigheid) => !abilityBlock(s, me, v);
  const einde: Zet = { t: 'endTurn' };
  mem.zetten += 1;
  if (mem.zetten > 12 || !vijanden(s).length) return einde;
  const magBonus = !mem.vergeet;
  const naast = vijanden(s).some(f => adjacent(f, me));

  // 1. Genezen: een maat die neer ligt eerst, dan wie laag staat, dan jezelf.
  if (mem.helpt) {
    const ziek = maten(s)
      .filter(u => u.down || u.hp < u.maxHp * 0.4)
      .sort((a, b) => Number(b.down) - Number(a.down) || a.hp / a.maxHp - b.hp / b.maxHp);
    for (const doel of ziek) {
      for (const v of vs.filter(x => x.genezing && kan(x))) {
        if (v.kosten === 'bonus' && !magBonus && !doel.down) continue;
        if (v.doel === 'zelf') {
          if (doel.id === me.id) return { t: 'ability', abilityId: v.id };
          continue;
        }
        if (distM(me, doel) <= v.bereik && doel.hp < doel.maxHp) return { t: 'ability', abilityId: v.id, targetId: doel.id };
      }
    }
  }

  // 2. Ritueel: genoeg helden op het altaar houden.
  const vakken = mem.kentDoel ? altaar(s) : [];
  const nodig = getScene(s.sceneId).ritueel?.helden ?? 0;
  let blijfStaan = false;
  if (vakken.length && nodig) {
    const staand = maten(s).filter(u => !u.down);
    const kandidaten = [...staand].sort((a, b) => Math.min(...vakken.map(c => distM(a, c))) - Math.min(...vakken.map(c => distM(b, c)))).slice(0, nodig);
    if (kandidaten.some(u => u.id === me.id)) {
      if (opVak(vakken, me)) blijfStaan = true;
      else if (me.turn.move > 0 && mem.stappen < 2) {
        const naar = loopRichting(s, me, c => opVak(vakken, c));
        if (naar) {
          mem.stappen += 1;
          return { t: 'move', to: naar };
        }
      }
    }
  }

  // 3. Brand blussen als er geen vijand naast je staat (nevendoel in de taverne).
  const blus = vs.find(v => v.doel === 'vuur' && kan(v));
  if (blus && mem.kentDoel && !naast && rand() < 0.5) return { t: 'ability', abilityId: blus.id };

  // 4. Wegstappen met Misty Step als een tovenaar klem staat.
  const stap = vs.find(v => v.doel === 'plek' && kan(v));
  if (stap && naast && magBonus && me.hp < me.maxHp * 0.6 && p.naam !== 'beginner') {
    const t = terrainOf(s.sceneId);
    let beste: Cell | null = null;
    let ver = 0;
    for (let y = 0; y < t.rows; y++) {
      for (let x = 0; x < t.cols; x++) {
        const c = { x, y };
        if (!inBounds(t, c) || !t.walk[idx(t, c)] || distM(me, c) > stap.bereik || s.fire.includes(key(c))) continue;
        if (s.units.some(u => !u.dead && u.x === x && u.y === y) || !hasSight(t, me, c)) continue;
        const d = Math.min(...vijanden(s).map(f => distM(f, c)));
        if (d > ver) {
          ver = d;
          beste = c;
        }
      }
    }
    if (beste && ver > 3) return { t: 'ability', abilityId: stap.id, point: beste };
  }

  // 5. Aanvallen.
  if (me.turn.action > 0) {
    const opties = aanvalOpties(s, me, slim);
    if (opties.length) {
      const keus = mem.gok ? opties[Math.floor(rand() * opties.length)] : opties[0];
      // Steady Aim voor een schot, als je nog niet bewoog.
      const mik = vs.find(v => v.mikken && kan(v));
      if (mik && magBonus && keus.afstand && keus.soort === 'aanval' && !naast) return { t: 'ability', abilityId: mik.id };
      // Bless in de eerste ronde, als de groep bij elkaar staat.
      const zegen = vs.find(v => v.doel === 'bondgenoot' && v.doelen > 1 && kan(v));
      if (zegen && s.round === 1 && !naast && me.conditions.gezegend === undefined && maten(s).filter(u => !u.down && distM(me, u) <= zegen.bereik).length >= 3 && rand() < 0.5) {
        return { t: 'ability', abilityId: zegen.id };
      }
      if (keus.score > -2 || mem.gok) return keus.zet;
    }
  } else {
    // Actie op: Action Surge als er nog iets te slaan valt.
    const golf = vs.find(v => v.extraActie && kan(v));
    if (golf && magBonus) {
      const proef = structuredClone(s);
      proef.units.find(u => u.id === me.id)!.turn.action = 1;
      if (aanvalOpties(proef, proef.units.find(u => u.id === me.id)!, slim).length) return { t: 'ability', abilityId: golf.id };
    }
    return einde;
  }

  // 6. Niets te raken: dichterbij komen.
  if (blijfStaan || me.turn.mikken) return einde;
  if (me.turn.move > 0 && mem.stappen < 2) {
    if (mem.stopVroeg && mem.stappen > 0) return einde;
    const t = terrainOf(s.sceneId);
    const schot = vs.filter(v => v.doel === 'vijand' && v.schade && v.bereik > 1.5 && kan(v)).sort((a, b) => b.bereik - a.bereik)[0];
    const slag = vs.find(v => v.doel === 'vijand' && v.schade && v.bereik <= 1.5);
    const vecht = heroId === 'bram' || (heroId === 'gerda' && p.naam !== 'voorzichtig') || !schot;
    let naar: Cell | null = null;
    if (!vecht && schot) naar = loopRichting(s, me, c => vijanden(s).some(f => distM(c, f) <= schot.bereik && hasSight(t, c, f)) && !vijanden(s).some(f => adjacent(f, c)));
    if (!naar && slag) naar = loopRichting(s, me, c => vijanden(s).some(f => adjacent(f, c)));
    if (!naar && schot) naar = loopRichting(s, me, c => vijanden(s).some(f => distM(c, f) <= schot.bereik && hasSight(t, c, f)));
    if (naar) {
      mem.stappen += 1;
      return { t: 'move', to: naar };
    }
  }
  // Beweging op en nog niemand te raken: Dash.
  const dash = vs.find(v => v.extraBeweging && v.kosten === 'actie' && kan(v));
  if (dash && me.turn.move <= 0 && me.turn.action > 0 && mem.stappen < 2 && !mem.stopVroeg && slim) return { t: 'ability', abilityId: dash.id };
  return einde;
}

// ---------------------------------------------------------------- verhaal

let ringen: Record<string, Record<string, string>> | null = null;
/** Het goede antwoord per ring (alleen de bot kent het; een speler leidt het af uit de hint). */
function juisteRing(raadselId: string, held: string): string | undefined {
  if (!ringen) {
    ringen = {};
    JSON.stringify(draaiboek, (k, x) => {
      if (k === 'raadsel' && x?.id && Array.isArray(x.ringen)) ringen![x.id] = Object.fromEntries(x.ringen.map((r: { held: string; juist: string }) => [r.held, r.juist]));
      return x;
    });
  }
  return ringen[raadselId]?.[held];
}

export interface VerhaalZet { held: string; actie: VerhaalActie; soort: Wacht['t'] }

/** Wat de spelers nu doen in het verhaal. Leeg = de gastheer moet op Verder tikken. */
export function verhaalZetten(s: GameState, personas: Record<string, Persona>, rand: Rand): VerhaalZet[] {
  const w = s.verhaal?.wacht;
  if (!w) return [];
  const helden = s.players.map(p => p.heroId);
  const kies = <T,>(l: T[]) => l[Math.floor(rand() * l.length)];
  switch (w.t) {
    case 'keuze': {
      if (w.vorm !== 'stemming') return [{ held: w.wie, actie: { soort: 'kies', optie: kies(w.opties).id }, soort: w.t }];
      // De groep praat: meestal volgt men de eerste stem.
      const eerste = Object.values(w.stemmen)[0] ?? kies(w.opties).id;
      return helden.filter(h => !w.stemmen[h]).map(h => ({ held: h, actie: { soort: 'kies', optie: rand() < 0.65 ? eerste : kies(w.opties).id }, soort: w.t }));
    }
    case 'proef': {
      if (w.wie === 'iemand') {
        const beste = [...helden].sort((a, b) => (getHeld(b).proeven[w.vaardigheid] ?? 0) - (getHeld(a).proeven[w.vaardigheid] ?? 0))[0];
        const wie = rand() < 0.7 ? beste : kies(helden);
        return [{ held: wie, actie: { soort: 'gooi', throw: { dx: 0, dy: -1, power: 0.6 } }, soort: w.t }];
      }
      return w.wie.filter(h => !w.worpen[h]).map(h => ({ held: h, actie: { soort: 'gooi', throw: { dx: 0, dy: -1, power: 0.6 } }, soort: w.t }));
    }
    case 'benoem':
      return [{ held: w.wie, actie: { soort: 'noem', naam: kies(w.voorstellen) }, soort: w.t }];
    case 'raadsel':
      return w.ringen
        .filter(r => helden.includes(r.held) && !w.standen[r.held])
        .map(r => {
          const goed = juisteRing(w.id, r.held);
          const weet = rand() < personas[r.held].raadsel + 0.25 * w.fouten;
          return { held: r.held, actie: { soort: 'ring', stand: weet && goed ? goed : kies(r.standen) }, soort: w.t };
        });
    case 'gesprek':
      return [{ held: w.wie, actie: { soort: 'antwoord', i: kies(w.antwoorden).i }, soort: w.t }];
    case 'verder':
      return [];
  }
}
