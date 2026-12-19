import {
  attackRoll,
  rollDice,
  savingThrow,
  type DieResult,
} from '@embers/rules-5e';
import { getHeld, getMonster, getScene, getVaardigheid, content, type Vaardigheid } from '@embers/content';
import { makeRand } from './rng';
import { extraLeven, opstaan, schaalGroep } from './schaal';
import {
  adjacent,
  areaFor,
  distM,
  hasCover,
  hasSight,
  inBounds,
  idx,
  key,
  living,
  pathTo,
  terrainOf,
  unitAt,
  unkey,
} from './grid';
import { eventMs } from './timing';
import { runAllyTurn, runEnemyTurn } from './ai';
import { aanvalKant, sluipKans } from './target';
import {
  GameError,
  GELUID_STANDAARD,
  type Cell,
  type Command,
  type Corner,
  type GameEventBody,
  type GameState,
  type Throw,
  type Unit,
  type Scherm,
  type RegieActie,
  type VerhaalActie,
} from './types';

/** Het verhaal hangt zich hier in (alleen op de server, zie verhaal.ts). */
export interface VerhaalHook {
  start(ctx: Ctx): void;
  command(ctx: Ctx, heroId: string, actie: VerhaalActie, host: boolean): void;
  overslaan(ctx: Ctx): void;
  /** Gastheer springt naar een scène (verhaal) of meteen naar een gevecht. */
  naar(ctx: Ctx, id: string, gevecht: boolean): void;
}
let verhaalHook: VerhaalHook | null = null;
export function setVerhaalHook(h: VerhaalHook | null) {
  verhaalHook = h;
}

/** Vlag uit het verhaal of uit het gevecht. "!naam" = niet gezet. */
export function vlagKlopt(s: GameState, f: string): boolean {
  const neg = f.startsWith('!');
  const naam = neg ? f.slice(1) : f;
  const aan = !!(s.flags[naam] || s.verhaal?.vlaggen[naam]);
  return neg ? !aan : aan;
}
const allesKlopt = (s: GameState, als: string[] | undefined) => (als ?? []).every(f => vlagKlopt(s, f));
function zetVlag(s: GameState, f: string) {
  s.flags[f] = true;
  if (s.verhaal) s.verhaal.vlaggen[f] = true;
}

export const HERO_CORNERS: Record<string, Corner> = {
  bram: 'linksonder',
  mus: 'rechtsonder',
  gerda: 'linksboven',
  aelwen: 'rechtsboven',
};

const MAX_EVENTS = 300;

/** Context voor één commando: de stand, de dobbelsteen-bron en de nieuwe gebeurtenissen. */
export interface Ctx {
  s: GameState;
  rand: () => number;
  out: GameEventBody[];
}

export function emit(ctx: Ctx, e: GameEventBody) {
  ctx.out.push(e);
}

/**
 * Een 20 op de d20 geeft Heroic Inspiration (SRD 5.2.1). Je kunt er maar één hebben:
 * heb je het al, dan gaat het naar een maat die het nog niet heeft.
 */
export function verdienInspiratie(ctx: Ctx, heroId: string, door20 = true) {
  const s = ctx.s;
  const lijst = (s.inspiratie ??= []);
  const mee = s.players.map(p => p.heroId);
  if (!mee.includes(heroId)) return;
  const naar = !lijst.includes(heroId) ? heroId : mee.find(h => !lijst.includes(h));
  if (!naar) return;
  lijst.push(naar);
  const naam = getHeld(heroId).roepnaam;
  emit(ctx, {
    t: 'toast',
    kop: 'Heroic Inspiration',
    tekst: naar === heroId
      ? `${naam} ${door20 ? 'gooit 20 en ' : ''}mag de volgende mislukte worp overdoen.`
      : `${naam} ${door20 ? 'gooit 20 en ' : ''}heeft het al: ${getHeld(naar).roepnaam} mag de volgende mislukte worp overdoen.`,
  });
}

/** Mislukte d20-worp van een held: Heroic Inspiration gaat op aan één nieuwe worp. Geeft terug of dat kon. */
export function gebruikInspiratie(ctx: Ctx, heroId: string): boolean {
  const lijst = ctx.s.inspiratie ?? [];
  const i = lijst.indexOf(heroId);
  if (i < 0) return false;
  lijst.splice(i, 1);
  emit(ctx, { t: 'toast', kop: 'Heroic Inspiration', tekst: `${getHeld(heroId).roepnaam} gooit opnieuw.` });
  return true;
}

export function createGame(code: string, seed: number, sceneId = 'taverne', owner?: string, scherm: Scherm = 'tafel'): GameState {
  getScene(sceneId);
  return {
    code,
    ...(owner ? { owner } : {}),
    version: 0,
    rng: seed >>> 0,
    phase: 'lobby',
    sceneId,
    players: [],
    round: 0,
    side: 'helden',
    activeHeroId: null,
    units: [],
    fire: [],
    flags: {},
    events: [],
    seq: 0,
    gelezen: 0,
    settings: { stem: true, scherm },
    busyMs: 0,
    secret: { tokens: {} },
  };
}

/**
 * Een opgeslagen avond weer openen. Alle helden wachten tot een telefoon ze terugneemt
 * (oude tokens vervallen, want het kunnen andere telefoons zijn). Wie de `gastheer`-sleutel
 * meestuurt bij het terugnemen, wordt gastheer; anders de eerste die terugkomt.
 */
export function hervat(prev: GameState, opts: { scherm?: Scherm; koppel?: string; gastheer: string }): GameState {
  const s: GameState = structuredClone(prev);
  s.gestopt = false;
  s.bewaard = true;
  for (const p of s.players) {
    p.vrij = true;
    p.host = false;
    delete p.uid;
  }
  s.secret = { tokens: {}, gastheer: opts.gastheer, ...(opts.koppel ? { koppel: opts.koppel } : {}) };
  if (opts.scherm) s.settings.scherm = opts.scherm;
  // Wat de beamer nog moest afspelen is oud nieuws.
  s.busyMs = 0;
  s.version += 1;
  return s;
}

/** Vertelteksten die nog op "Verder" van de gastheer wachten, oudste eerst. */
export function ongelezen(s: Pick<GameState, 'events' | 'gelezen' | 'seq'>) {
  const tot = s.gelezen ?? s.seq;
  return s.events.filter((e): e is Extract<GameState['events'][number], { t: 'narrate' }> => e.t === 'narrate' && e.seq > tot);
}

/** De stand zoals schermen hem zien: zonder geheimen. */
export function publicState(s: GameState): Omit<GameState, 'secret'> {
  const { secret: _secret, ...rest } = s;
  return rest;
}

export interface ApplyResult {
  state: GameState;
  events: GameState['events'];
  busyMs: number;
}

/**
 * Voert één commando uit. Gooit GameError met een Nederlandse uitleg als het niet mag.
 * De invoer wordt niet aangepast.
 */
export function applyCommand(prev: GameState, cmd: Command): ApplyResult {
  const s: GameState = structuredClone(prev);
  // Oude stand zonder "gelezen": alles wat er al was, telt als gelezen.
  s.gelezen ??= s.seq;
  const ctx: Ctx = { s, rand: makeRand(s), out: [] };
  handle(ctx, cmd);
  const first = s.seq + 1;
  const events = ctx.out.map((e, i) => ({ ...e, seq: first + i }));
  s.seq += events.length;
  s.events = [...s.events, ...events].slice(-MAX_EVENTS);
  s.version += 1;
  const busyMs = events.reduce((a, e) => a + eventMs(e), 0);
  s.busyMs = busyMs;
  return { state: s, events, busyMs };
}

function heroOf(s: GameState, token: string): string {
  const id = s.secret.tokens[token];
  if (!id) throw new GameError('Je doet nog niet mee. Kies eerst een held.');
  return id;
}
function unit(s: GameState, id: string): Unit {
  const u = s.units.find(x => x.id === id);
  if (!u) throw new GameError('Die is er niet.');
  return u;
}
function isHost(s: GameState, token: string) {
  const id = s.secret.tokens[token];
  return !!s.players.find(p => p.heroId === id)?.host;
}

function handle(ctx: Ctx, cmd: Command) {
  const { s } = ctx;
  if (s.gestopt) throw new GameError('Deze avond is opgeslagen. Ga verder via "Verder spelen" bij het maken van een tafel.');
  switch (cmd.t) {
    case 'klaar': {
      const p = s.players.find(x => x.heroId === heroOf(s, cmd.token));
      if (p) p.klaar = cmd.klaar !== false;
      return;
    }
    case 'join': {
      const known = s.secret.tokens[cmd.token];
      const vrij = s.players.find(p => p.heroId === cmd.heroId && p.vrij);
      if (vrij && !known) {
        // Na hervatten: een telefoon neemt een wachtende held terug.
        s.secret.tokens[cmd.token] = cmd.heroId;
        vrij.vrij = false;
        vrij.name = cmd.name.trim().slice(0, 20) || vrij.name;
        const uid = cmd.token.includes(':') ? cmd.token.split(':')[0] : undefined;
        if (uid) vrij.uid = uid;
        else delete vrij.uid;
        const sleutel = !!cmd.gastheer && cmd.gastheer === s.secret.gastheer;
        if (sleutel) {
          // Zelfde regel als bij een nieuwe tafel: alle helden van de gastheertelefoon zijn gastheer.
          s.secret.gastheerTokens = [...(s.secret.gastheerTokens ?? []), cmd.token];
          const vanGastheer = new Set(s.secret.gastheerTokens.map(t => s.secret.tokens[t]).filter(Boolean));
          for (const p of s.players) p.host = vanGastheer.has(p.heroId);
        } else vrij.host = !s.players.some(p => p.host && !p.vrij);
        emit(ctx, { t: 'toast', tekst: `${getHeld(cmd.heroId).roepnaam} is terug aan tafel.` });
        return;
      }
      if (known) {
        // Opnieuw verbonden: dezelfde held.
        if (known !== cmd.heroId && s.phase !== 'lobby') throw new GameError('Je speelt al met een andere held.');
        if (known === cmd.heroId) return;
        s.players = s.players.filter(p => p.heroId !== known);
        delete s.secret.tokens[cmd.token];
      }
      if (s.phase !== 'lobby') throw new GameError('Het avontuur is al begonnen.');
      getHeld(cmd.heroId);
      if (s.players.some(p => p.heroId === cmd.heroId)) throw new GameError('Die held is al gekozen.');
      s.secret.tokens[cmd.token] = cmd.heroId;
      const uid = cmd.token.includes(':') ? cmd.token.split(':')[0] : undefined;
      s.players.push({
        heroId: cmd.heroId,
        name: cmd.name.trim().slice(0, 20) || getHeld(cmd.heroId).roepnaam,
        // Met accounts is de partyleider de gastheer, anders wie het eerst instapt.
        host: s.players.length === 0 || (!!s.owner && uid === s.owner),
        ...(uid ? { uid } : {}),
        corner: HERO_CORNERS[cmd.heroId] ?? 'linksonder',
      });
      if (s.owner && uid === s.owner) for (const p of s.players) p.host = p.uid === s.owner;
      // Zonder accounts: de telefoon die de tafel maakte stuurt de gastheersleutel mee. Die wordt gastheer,
      // ook als een ander al eerder instapte. Meerdere helden op die telefoon (solo) blijven allemaal gastheer.
      if (!s.owner && s.secret.gastheer && cmd.gastheer === s.secret.gastheer) {
        const vanGastheer = new Set(Object.entries(s.secret.tokens).filter(([t]) => s.secret.gastheerTokens?.includes(t)).map(([, h]) => h));
        vanGastheer.add(cmd.heroId);
        for (const p of s.players) p.host = vanGastheer.has(p.heroId);
        s.secret.gastheerTokens = [...(s.secret.gastheerTokens ?? []), cmd.token];
      }
      emit(ctx, { t: 'toast', tekst: `${getHeld(cmd.heroId).roepnaam} schuift aan.` });
      return;
    }
    case 'leave': {
      const id = heroOf(s, cmd.token);
      if (s.phase !== 'lobby') throw new GameError('Tijdens het avontuur kun je niet weg. Je held wacht op je.');
      const wasHost = s.players.find(p => p.heroId === id)?.host;
      s.players = s.players.filter(p => p.heroId !== id);
      delete s.secret.tokens[cmd.token];
      if (wasHost && s.players[0]) s.players[0].host = true;
      return;
    }
    case 'start': {
      if (!isHost(s, cmd.token)) throw new GameError('Alleen de gastheer kan starten.');
      if (s.phase !== 'lobby') throw new GameError('Het avontuur loopt al.');
      if (s.players.length === 0) throw new GameError('Er doet nog niemand mee.');
      if (verhaalHook) verhaalHook.start(ctx);
      else startScene(ctx);
      return;
    }
    case 'verhaal': {
      if (!verhaalHook || !s.verhaal) throw new GameError('Er loopt geen verhaal.');
      verhaalHook.command(ctx, heroOf(s, cmd.token), cmd.actie, isHost(s, cmd.token));
      return;
    }
    case 'regie': {
      if (!isHost(s, cmd.token)) throw new GameError('Alleen de gastheer heeft de regieknop.');
      regie(ctx, cmd.actie);
      return;
    }
    case 'move':
      doMove(ctx, heroOf(s, cmd.token), cmd.to);
      return naActie(ctx);
    case 'ability':
      doAbility(ctx, heroOf(s, cmd.token), cmd.abilityId, cmd.targetId, cmd.point, cmd.throw);
      return naActie(ctx);
    case 'endTurn':
      return endTurn(ctx, heroOf(s, cmd.token));
    case 'gelezen': {
      if (!isHost(s, cmd.token)) throw new GameError('Alleen de gastheer klikt verder.');
      const wacht = ongelezen(s);
      if (!wacht.length) return;
      s.gelezen = cmd.alles ? wacht[wacht.length - 1].seq : wacht[0].seq;
      return;
    }
    case 'initiatief':
      return gooiInitiatief(ctx, heroOf(s, cmd.token), cmd.throw);
    case 'wacht':
      return wachtEven(ctx, heroOf(s, cmd.token));
  }
}

// ---------------------------------------------------------------- scène en gevecht

function freshTurn(u: Unit) {
  u.turn = { move: u.speed, action: 1, bonus: 1, done: false, sneak: false };
}

function makeHero(id: string, c: [number, number], hp?: number, extra = 0): Unit {
  const h = getHeld(id);
  const max = h.leven + extra;
  const u: Unit = {
    id,
    side: 'held',
    defId: id,
    name: h.naam,
    short: h.roepnaam,
    x: c[0],
    y: c[1],
    // Het verhaal rekent met het gewone leven; het extra leven van een kleine groep telt naar rato mee.
    hp: Math.max(1, Math.min(max, Math.round(((hp ?? h.leven) * max) / h.leven))),
    maxHp: max,
    ac: h.pantser,
    speed: h.snelheid,
    color: h.kleur,
    letter: h.letter,
    down: false,
    dead: false,
    conditions: {},
    marked: false,
    slots: { ...h.spreukplaatsen },
    maxSlots: { ...h.spreukplaatsen },
    uses: {},
    turn: { move: 0, action: 0, bonus: 0, done: false, sneak: false },
  };
  freshTurn(u);
  return u;
}

export function makeMonster(monsterId: string, id: string, c: [number, number], schaal?: { leven: number; minder: boolean }): Unit {
  const m = getMonster(monsterId);
  const leven = Math.max(1, Math.round(m.leven * (schaal?.leven ?? 1)));
  // Nummer uit het id (huurling_2 -> Huurling 2), zodat spelers vijanden uit elkaar houden.
  const nr = /_(?:r\d+_)?(\d+)$/.exec(id)?.[1];
  const short = nr ? `${m.naam} ${nr}` : m.naam;
  return {
    id,
    side: 'vijand',
    defId: monsterId,
    name: short,
    short,
    x: c[0],
    y: c[1],
    hp: leven,
    maxHp: leven,
    ...(schaal && schaal.leven < 1 ? { kracht: schaal.leven } : {}),
    ...(schaal?.minder ? { minder: true, meervoudig: Math.ceil(m.meervoudig / 2) } : {}),
    ac: m.pantser,
    speed: m.snelheid,
    color: m.kleur,
    letter: m.letter,
    down: false,
    dead: false,
    conditions: {},
    marked: false,
    slots: {},
    maxSlots: {},
    uses: {},
    turn: { move: m.snelheid, action: 1, bonus: 1, done: false, sneak: false },
  };
}

/** Start een gevecht vanuit het verhaal. Leven van de helden komt uit het verhaal. */
export function startGevecht(ctx: Ctx, sceneId: string) {
  getScene(sceneId);
  ctx.s.sceneId = sceneId;
  startScene(ctx);
}

function startScene(ctx: Ctx) {
  const { s } = ctx;
  if (s.players.length === 0) throw new GameError('Er doet nog niemand mee.');
  const scene = getScene(s.sceneId);
  const n = s.players.length;
  s.units = [];
  for (const p of s.players) s.units.push(makeHero(p.heroId, scene.helden[p.heroId] ?? [1, 1], s.verhaal?.hp[p.heroId], extraLeven(n)));
  s.opgestaan = 0;
  // Vaste volgorde van de helden, zoals in de content.
  const order = content.helden.map(h => h.id);
  s.units.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  let i = 0;
  for (const { v, leven, minder } of schaalGroep(scene.vijanden.filter(v => allesKlopt(s, v.als)), n)) {
    const u = makeMonster(v.monster, v.id ?? `${v.monster}_${++i}`, v.cel, { leven, minder });
    if (v.gedrag) u.gedrag = v.gedrag;
    s.units.push(u);
  }
  for (const npc of scene.npc) {
    s.units.push({
      id: npc.id, side: 'npc', defId: npc.id, name: npc.naam, short: npc.naam,
      x: npc.cel[0], y: npc.cel[1], hp: npc.leven, maxHp: npc.leven, ac: npc.pantser, speed: 0,
      color: npc.kleur, letter: npc.letter, down: false, dead: false, conditions: {}, marked: false,
      slots: {}, maxSlots: {}, uses: {}, turn: { move: 0, action: 0, bonus: 0, done: true, sneak: false },
    });
  }
  // Bondgenoten die meevechten (Greta, Soot): alleen als het verhaal dat zo liet lopen.
  for (const b of scene.bondgenoten.filter(b => allesKlopt(s, b.als))) {
    const cel = freeCellNear(s, { x: b.cel[0], y: b.cel[1] });
    if (!cel) continue;
    s.units.push({
      id: b.id, side: 'npc', defId: b.id, name: b.naam, short: b.naam, helpt: true,
      x: cel.x, y: cel.y, hp: 1, maxHp: 1, ac: 10, speed: 9,
      color: b.kleur, letter: b.letter, down: false, dead: false, conditions: {}, marked: false,
      slots: {}, maxSlots: {}, uses: {}, turn: { move: 0, action: 0, bonus: 0, done: true, sneak: false },
    });
  }
  s.fire = (scene.vuur?.start ?? []).map(c => key({ x: c[0], y: c[1] }));
  s.flags = { devos_leeft: true, brand_geblust: false, ...(scene.doelen.some(d => d.id === 'kapel_vrij') ? { kapel_vrij: true } : {}), ...(scene.voordeelRonde1.some(f => vlagKlopt(s, f)) ? { voordeel_r1: true } : {}) };
  s.ritueel = 0;
  s.phase = 'gevecht';
  s.afloop = undefined;
  s.activeHeroId = null;
  s.activeId = null;
  s.round = 0;
  s.order = [];
  s.beurt = 0;
  s.init = {};
  s.initWacht = true;
  for (const t of scene.intro) emit(ctx, { t: 'narrate', spreker: t.spreker, tekst: t.tekst });
  // Gewond uit een eerder gevecht of een val: zeg het hardop, zodat niemand denkt dat het een fout is.
  const gewond = s.units.filter(u => u.side === 'held' && u.hp < u.maxHp);
  if (gewond.length) emit(ctx, { t: 'toast', tekst: `Nog gewond van eerder: ${gewond.map(u => `${u.short} ${u.hp}/${u.maxHp} HP`).join(', ')}.` });
  if (s.fire.length) emit(ctx, { t: 'fire', add: s.fire.map(unkey), remove: [] });
  // Vijanden gooien meteen, één worp per soort (SRD 5.2.1). De helden gooien zelf op hun telefoon.
  rolVijanden(ctx);
}

// ---------------------------------------------------------------- initiative

/** Initiative-bonus: Dexterity-modifier (of een eigen waarde in de content). */
function initBonus(u: Unit): number {
  if (u.side === 'held') {
    const h = getHeld(u.defId);
    return h.initiatief ?? h.redding.beh;
  }
  if (u.side === 'vijand') {
    const m = getMonster(u.defId);
    return m.initiatief ?? m.redding.beh;
  }
  return 0;
}

/** Vijanden zonder worp gooien, één worp per soort. */
function rolVijanden(ctx: Ctx) {
  const { s } = ctx;
  s.init ??= {};
  const perSoort: Record<string, number> = {};
  for (const u of s.units) {
    if (u.side !== 'vijand' || u.dead || s.init[u.id] !== undefined) continue;
    perSoort[u.defId] ??= rollDice('1d20', ctx.rand).total + initBonus(u);
    s.init[u.id] = perSoort[u.defId];
  }
}

function gooiInitiatief(ctx: Ctx, heroId: string, thr?: Throw) {
  const { s } = ctx;
  if (s.phase !== 'gevecht' || !s.initWacht) throw new GameError('Initiative is al gegooid.');
  s.init ??= {};
  if (s.init[heroId] !== undefined) throw new GameError('Je hebt Initiative al gegooid.');
  const u = unit(s, heroId);
  rolHeld(ctx, u, thr);
  const nog = s.units.filter(x => x.side === 'held' && s.init![x.id] === undefined);
  if (nog.length === 0) begin(ctx);
}

function rolHeld(ctx: Ctx, u: Unit, thr?: Throw) {
  const d = rollDice('1d20', ctx.rand);
  const bonus = initBonus(u);
  ctx.s.init![u.id] = d.total + bonus;
  emit(ctx, { t: 'roll', unitId: u.id, kind: 'initiatief', label: `${u.short}: Initiative`, dice: d.dice, bonus, total: d.total + bonus, throw: thr });
  if (d.total === 20) verdienInspiratie(ctx, u.id);
}

/** Alle worpen binnen: volgorde maken en de eerste ronde beginnen. */
function begin(ctx: Ctx) {
  const { s } = ctx;
  for (const u of s.units) if (u.side === 'held' && s.init![u.id] === undefined) rolHeld(ctx, u);
  rolVijanden(ctx);
  s.initWacht = false;
  maakVolgorde(s);
  emit(ctx, { t: 'volgorde', order: s.order! });
  startRound(ctx);
}

/** Hoog naar laag. Gelijk: hoogste bonus eerst, dan helden voor vijanden, dan vaste volgorde. */
function maakVolgorde(s: GameState) {
  const init = s.init ?? {};
  const deelnemers = s.units.filter(u => u.side !== 'npc');
  const plek = new Map(deelnemers.map((u, i) => [u.id, i]));
  s.order = deelnemers
    .sort((a, b) =>
      (init[b.id] ?? 0) - (init[a.id] ?? 0) ||
      initBonus(b) - initBonus(a) ||
      (a.side === 'held' ? 0 : 1) - (b.side === 'held' ? 0 : 1) ||
      plek.get(a.id)! - plek.get(b.id)!)
    .map(u => u.id);
}

/** Nieuwe vijand midden in een gevecht: gooit en schuift op zijn plek in de volgorde. */
function voegInVolgorde(ctx: Ctx, u: Unit) {
  const { s } = ctx;
  if (!s.order || s.initWacht) return;
  rolVijanden(ctx);
  const mijn = s.init![u.id] ?? 0;
  let i = s.order.findIndex(id => (s.init![id] ?? 0) < mijn);
  if (i < 0) i = s.order.length;
  s.order.splice(i, 0, u.id);
  if (i <= (s.beurt ?? 0)) s.beurt = (s.beurt ?? 0) + 1;
}

/** Oude stand (van voor initiative) midden in een gevecht: volgorde nu maken. */
function zorgVoorVolgorde(ctx: Ctx) {
  const { s } = ctx;
  if (s.phase !== 'gevecht' || s.initWacht || s.order?.length) return;
  s.init ??= {};
  for (const u of s.units) if (u.side === 'held' && s.init[u.id] === undefined) s.init[u.id] = rollDice('1d20', ctx.rand).total + initBonus(u);
  rolVijanden(ctx);
  maakVolgorde(s);
  s.beurt = -1;
  volgende(ctx);
}

/**
 * Naar wie hierna aan zet is. Vijanden spelen meteen hun beurt; bij een held stopt het
 * tot die speler zijn beurt beëindigt. Na de laatste in de volgorde begint een nieuwe ronde.
 */
function volgende(ctx: Ctx) {
  const { s } = ctx;
  for (let guard = 0; guard < 200; guard++) {
    if (s.phase !== 'gevecht') return;
    s.beurt = (s.beurt ?? -1) + 1;
    const order = s.order ?? [];
    if (s.beurt >= order.length) {
      s.activeHeroId = null;
      s.activeId = null;
      // Aan het eind van de ronde slaan de bondgenoten.
      const van = ctx.out.length;
      for (const b of getScene(s.sceneId).bondgenoten) {
        const u = s.units.find(x => x.id === b.id && x.helpt && !x.dead);
        if (u && (!b.rondes || s.round < b.rondes)) runAllyTurn(ctx, u, b);
      }
      for (const e of ctx.out.slice(van)) e.snel = true;
      checkEnd(ctx);
      if (s.phase !== 'gevecht') return;
      spreadFire(ctx);
      startRound(ctx);
      return;
    }
    const u = s.units.find(x => x.id === order[s.beurt!]);
    if (!u || u.dead) continue;
    if (u.side === 'held') {
      if (u.down || u.turn.done) continue;
      s.side = 'helden';
      s.activeHeroId = u.id;
      s.activeId = u.id;
      emit(ctx, { t: 'turn', unitId: u.id });
      return;
    }
    s.side = 'vijanden';
    s.activeHeroId = null;
    s.activeId = u.id;
    const van = ctx.out.length;
    emit(ctx, { t: 'turn', unitId: u.id });
    kreet(ctx, u);
    runEnemyTurn(ctx, u);
    // Bonusdoel "Houd de kapel vrij": een ondode die zijn beurt op gewijde grond eindigt, ontwijdt de kapel.
    if (s.flags.kapel_vrij && !u.dead && getMonster(u.defId).ondood) {
      const tr = terrainOf(s.sceneId);
      if (tr.holy[idx(tr, u)]) s.flags.kapel_vrij = false;
    }
    // Vijanden spelen sneller af: anders kijkt de groep 30 seconden naar een rij vijandbeurten.
    for (const e of ctx.out.slice(van)) e.snel = true;
    checkEnd(ctx);
  }
}

/**
 * Kreet van een vijand (scene.kreten). Per ronde roept van elke soort alleen de eerste in de volgorde,
 * en elke regel klinkt één keer per gevecht: ronde 1 de eerste regel, ronde 2 de tweede.
 */
function kreet(ctx: Ctx, u: Unit) {
  const { s } = ctx;
  const regels = getScene(s.sceneId).kreten[u.defId];
  const tekst = regels?.[s.round - 1];
  if (!tekst) return;
  // Onthoud wie deze ronde al riep: sneuvelt de roeper, dan roept de volgende van zijn soort niet nog eens.
  if (s.geroepen?.ronde !== s.round) s.geroepen = { ronde: s.round, soorten: [] };
  if (s.geroepen.soorten.includes(u.defId)) return;
  s.geroepen.soorten.push(u.defId);
  emit(ctx, { t: 'kreet', unitId: u.id, tekst });
}

/** "Wacht even" (Delay): schuif je beurt één plek op, achter wie na jou komt. */
function wachtEven(ctx: Ctx, heroId: string) {
  const { s } = ctx;
  const u = claimTurn(ctx, heroId);
  if (u.turn.action < 1 || u.turn.bonus < 1 || u.turn.move < u.speed) throw new GameError('Wachten kan alleen aan het begin van je beurt.');
  const order = s.order ?? [];
  const i = s.beurt ?? 0;
  // Volgende die deze ronde nog aan zet komt.
  let j = i + 1;
  while (j < order.length) {
    const n = s.units.find(x => x.id === order[j]);
    if (n && !n.dead && !(n.side === 'held' && (n.down || n.turn.done))) break;
    j++;
  }
  if (j >= order.length) throw new GameError('Je bent al de laatste deze ronde.');
  order.splice(i, 1);
  order.splice(j, 0, heroId);
  emit(ctx, { t: 'volgorde', order: [...order] });
  emit(ctx, { t: 'toast', tekst: `${u.short} wacht even.` });
  s.beurt = i - 1;
  volgende(ctx);
}

function startRound(ctx: Ctx) {
  const { s } = ctx;
  s.round += 1;
  s.activeHeroId = null;
  s.activeId = null;
  for (const u of s.units) {
    if (u.side === 'held') freshTurn(u);
    for (const [c, left] of Object.entries(u.conditions)) {
      if (left === 1) delete u.conditions[c];
      else if (left > 1) u.conditions[c] = left - 1;
    }
  }
  const scene = getScene(s.sceneId);
  // Ritueel: genoeg helden op het altaar aan het begin van een ronde telt als een ritueelronde.
  if (scene.ritueel && s.round > 1 && allesKlopt(s, scene.ritueel.vereist)) {
    const t = terrainOf(s.sceneId);
    const rows = scene.kaart.terrein.replace(/\n$/, '').split('\n');
    const opAltaar = s.units.filter(u => u.side === 'held' && !u.down && scene.kaart.legenda[rows[u.y]?.[u.x]]?.ritueel).length;
    void t;
    if (opAltaar >= Math.min(scene.ritueel.helden, s.players.length)) {
      s.ritueel = (s.ritueel ?? 0) + 1;
      const snel = scene.ritueel.snelAls.some(f => vlagKlopt(s, f));
      const nodig = snel && scene.ritueel.rondesSnel ? scene.ritueel.rondesSnel : scene.ritueel.rondes;
      const tekst = s.ritueel >= nodig ? scene.ritueel.tekst[scene.ritueel.tekst.length - 1] : scene.ritueel.tekst.find(x => x.ronde === s.ritueel);
      if (tekst) emit(ctx, { t: 'narrate', spreker: tekst.tekst.spreker, tekst: tekst.tekst.tekst });
      if (s.ritueel >= nodig) {
        zetVlag(s, scene.ritueel.vlag);
        return winNu(ctx);
      }
      emit(ctx, { t: 'toast', tekst: `Ritueel: ronde ${s.ritueel} van ${nodig}. Blijf op het altaar.` });
    }
  }
  if (scene.maxRondes && s.round > scene.maxRondes) {
    if (scene.ritueel && allesKlopt(s, scene.ritueel.vereist) && scene.ritueel.vereist.length === 0) zetVlag(s, scene.ritueel.vlag);
    return winNu(ctx);
  }
  for (const g of scene.gebeurtenissen.filter(g => g.ronde === s.round && allesKlopt(s, g.als))) {
    if (g.tekst) emit(ctx, { t: 'narrate', spreker: g.tekst.spreker, tekst: g.tekst.tekst });
    let i = 0;
    for (const { v, leven, minder } of schaalGroep(g.versterking, s.players.length)) {
      const cel = freeCellNear(s, { x: v.cel[0], y: v.cel[1] });
      if (!cel) continue;
      const u = makeMonster(v.monster, v.id ?? `${v.monster}_r${s.round}_${++i}`, [cel.x, cel.y], { leven, minder });
      if (v.gedrag) u.gedrag = v.gedrag;
      s.units.push(u);
      emit(ctx, { t: 'spawn', unitId: u.id });
      voegInVolgorde(ctx, u);
    }
  }
  emit(ctx, { t: 'phase', side: 'helden', round: s.round });
  s.beurt = -1;
  volgende(ctx);
}

function freeCellNear(s: GameState, c: Cell): Cell | null {
  const t = terrainOf(s.sceneId);
  const fire = new Set(s.fire);
  for (let r = 0; r < 4; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const n = { x: c.x + dx, y: c.y + dy };
        if (inBounds(t, n) && t.walk[idx(t, n)] && !fire.has(key(n)) && !unitAt(s, n)) return n;
      }
    }
  }
  return null;
}

/** Gevecht meteen gewonnen (inkortknop, ritueel, laatste ronde). */
function winNu(ctx: Ctx) {
  for (const u of ctx.s.units) if (u.side === 'vijand' && !u.dead) {
    u.hp = 0;
    u.dead = true;
    emit(ctx, { t: 'death', unitId: u.id });
  }
  checkEnd(ctx);
}

function regie(ctx: Ctx, actie: RegieActie) {
  const { s } = ctx;
  if (actie.startsWith('naar:')) {
    if (!verhaalHook) throw new GameError('Scène kiezen kan alleen met het verhaal.');
    const [, soort, id] = actie.split(':');
    // Wat nog op Verder wachtte, vervalt.
    s.gelezen = s.seq;
    verhaalHook.naar(ctx, id, soort === 'gevecht');
    return;
  }
  if (actie === 'overslaan') {
    if (!verhaalHook || !s.verhaal) throw new GameError('Er is niets om over te slaan.');
    verhaalHook.overslaan(ctx);
    return;
  }
  if (actie === 'opslaan') {
    s.bewaard = true;
    s.gestopt = true;
    emit(ctx, { t: 'toast', tekst: 'De avond is opgeslagen. Tot de volgende keer!' });
    return;
  }
  if (actie === 'casten') {
    s.settings.casten = !s.settings.casten;
    emit(ctx, { t: 'toast', tekst: s.settings.casten ? 'Casten aan: het grote scherm tekent lichter.' : 'Casten uit: volle kwaliteit.' });
    return;
  }
  if (actie === 'scherm') {
    s.settings.scherm = s.settings.scherm === 'tv' ? 'tafel' : 'tv';
    emit(ctx, { t: 'toast', tekst: s.settings.scherm === 'tv' ? 'Groot scherm: tv.' : 'Groot scherm: beamer.' });
    return;
  }
  if (actie === 'muziek+' || actie === 'muziek-' || actie === 'effecten+' || actie === 'effecten-') {
    const soort = actie.startsWith('muziek') ? 'muziek' : 'effecten';
    const nu = s.settings[soort] ?? GELUID_STANDAARD[soort];
    const nieuw = Math.max(0, Math.min(100, nu + (actie.endsWith('+') ? 20 : -20)));
    s.settings[soort] = nieuw;
    emit(ctx, { t: 'toast', tekst: `${soort === 'muziek' ? 'Muziek' : 'Effecten'}: ${nieuw === 0 ? 'uit' : `${nieuw}%`}.` });
    return;
  }
  if (actie === 'stem') {
    s.settings.stem = !s.settings.stem;
    emit(ctx, { t: 'toast', tekst: s.settings.stem ? 'Brabbelstemmen aan.' : 'Brabbelstemmen uit.' });
    return;
  }
  if (actie === 'lobby') {
    s.phase = 'lobby';
    s.units = [];
    s.fire = [];
    s.afloop = undefined;
    s.round = 0;
    emit(ctx, { t: 'toast', tekst: 'Terug naar de lobby.' });
    return;
  }
  if (actie === 'herstart') {
    if (s.phase === 'verhaal') throw new GameError('Er loopt geen gevecht om opnieuw te starten.');
    startScene(ctx);
    return;
  }
  if (s.phase !== 'gevecht') throw new GameError('Er loopt geen gevecht.');
  if (actie === 'initiatief') {
    if (!s.initWacht) throw new GameError('Initiative is al gegooid.');
    begin(ctx);
    return;
  }
  if (actie === 'vijandbeurt') {
    // Sla de held over die nu aan zet is (speler weg of twijfelt te lang).
    zorgVoorVolgorde(ctx);
    if (s.initWacht) return begin(ctx);
    const u = s.activeHeroId ? unit(s, s.activeHeroId) : null;
    if (!u) throw new GameError('Er is nu geen held aan zet.');
    u.turn.done = true;
    emit(ctx, { t: 'toast', tekst: `${u.short} slaat de beurt over.` });
    volgende(ctx);
    return;
  }
  // winnen: inkortknop
  winNu(ctx);
}

// ---------------------------------------------------------------- beurten van helden

function claimTurn(ctx: Ctx, heroId: string): Unit {
  const { s } = ctx;
  if (s.phase !== 'gevecht') throw new GameError('Er loopt geen gevecht.');
  if (s.initWacht) throw new GameError('Gooi eerst Initiative.');
  zorgVoorVolgorde(ctx);
  const u = unit(s, heroId);
  if (u.down) throw new GameError(`${u.short} is Unconscious. Een genezer kan helpen.`);
  if (s.activeHeroId !== heroId) {
    const nu = s.activeId ? s.units.find(x => x.id === s.activeId) : null;
    throw new GameError(nu ? `Het is de beurt van ${nu.short}.` : 'Je bent nog niet aan de beurt.');
  }
  return u;
}

function doMove(ctx: Ctx, heroId: string, to: Cell) {
  const u = claimTurn(ctx, heroId);
  if (to.x === u.x && to.y === u.y) throw new GameError('Daar sta je al.');
  const p = pathTo(ctx.s, u, u.turn.move, to);
  if (!p) throw new GameError('Daar kun je niet komen met je beweging.');
  u.turn.move = Math.max(0, u.turn.move - p.cost);
  u.x = to.x;
  u.y = to.y;
  emit(ctx, { t: 'move', unitId: u.id, path: p.path });
}

export function abilityBlock(s: GameState, u: Unit, v: Vaardigheid): string | null {
  if (v.kosten === 'actie' && u.turn.action <= 0) return 'Je actie is op.';
  if (v.kosten === 'bonus' && u.turn.bonus <= 0) return 'Je bonusactie is op.';
  if (v.plaats && (u.slots[String(v.plaats)] ?? 0) <= 0) return `Geen level ${v.plaats} spell slot meer.`;
  if (v.max && (u.uses[v.id] ?? 0) >= v.max) return 'Al gebruikt dit gevecht.';
  if (v.genezing && v.doel === 'zelf' && u.hp >= u.maxHp) return 'Je bent nog helemaal fit.';
  if (v.mikken && u.turn.mikken) return 'Je mikt al.';
  if (v.mikken && u.turn.move < u.speed) return 'Alleen als je deze beurt nog niet bewogen hebt.';
  if (v.doel === 'vuur' && s.fire.length === 0) return 'Er brandt niets.';
  if (v.doel === 'vuur' && !s.fire.some(k => distM(u, unkey(k)) <= v.bereik)) return 'Er is geen vuur naast je.';
  return null;
}

function spend(u: Unit, v: Vaardigheid) {
  if (v.kosten === 'actie') u.turn.action -= 1;
  if (v.kosten === 'bonus') u.turn.bonus -= 1;
  if (v.plaats) u.slots[String(v.plaats)] -= 1;
  if (v.max) u.uses[v.id] = (u.uses[v.id] ?? 0) + 1;
}

function doAbility(ctx: Ctx, heroId: string, abilityId: string, targetId?: string, point?: Cell, thr?: Throw) {
  const { s } = ctx;
  const u = claimTurn(ctx, heroId);
  const held = getHeld(heroId);
  if (!held.vaardigheden.includes(abilityId)) throw new GameError('Dat kan jouw held niet.');
  const v = getVaardigheid(abilityId);
  const block = abilityBlock(s, u, v);
  if (block) throw new GameError(block);
  const t = terrainOf(s.sceneId);

  switch (v.doel) {
    case 'vijand': {
      const target = targetId ? unit(s, targetId) : undefined;
      if (!target || target.side !== 'vijand' || target.dead) throw new GameError('Kies een vijand.');
      if (distM(u, target) > v.bereik) throw new GameError(`Te ver weg. Bereik is ${fmtM(v.bereik)}.`);
      if (!hasSight(t, u, target)) throw new GameError('Je kunt die vijand niet zien.');
      spend(u, v);
      if (v.aanval) heroAttack(ctx, u, target, v, thr);
      else if (v.redding) heroSaveSpell(ctx, u, [target], v, thr, target);
      break;
    }
    case 'gebied': {
      if (!point || !v.vorm) throw new GameError('Mik eerst op de kaart.');
      if (distM(u, point) > v.bereik) throw new GameError(`Te ver weg. Bereik is ${fmtM(v.bereik)}.`);
      if (v.vorm.type === 'bol' && !hasSight(t, u, point)) throw new GameError('Daar kun je niet zien.');
      const area = areaFor(s, u, point, v.vorm);
      const areaKeys = new Set(area.map(key));
      // Een bondgenoot die meevecht duikt weg: hij kan niet neergaan.
      const hit = living(s).filter(x => x.id !== u.id && !x.down && !x.helpt && areaKeys.has(key(x)));
      spend(u, v);
      heroSaveSpell(ctx, u, hit, v, thr, undefined, point, area);
      break;
    }
    case 'bondgenoot': {
      if (v.doelen > 1) {
        // Zegen: de dichtstbijzijnde helden binnen bereik, jijzelf eerst.
        const allies = s.units
          .filter(x => x.side === 'held' && !x.down && distM(u, x) <= v.bereik)
          .sort((a, b) => (a.id === u.id ? -1 : b.id === u.id ? 1 : distM(u, a) - distM(u, b)))
          .slice(0, v.doelen);
        spend(u, v);
        emit(ctx, { t: 'vfx', name: v.vfx, unitId: u.id, targetIds: allies.map(a => a.id) });
        if (v.toestand) {
          for (const a of allies) a.conditions[v.toestand.naam] = v.toestand.rondes ?? 0;
          emit(ctx, { t: 'condition', unitIds: allies.map(a => a.id), naam: v.toestand.naam });
        }
        break;
      }
      const target = targetId ? unit(s, targetId) : undefined;
      // Genezen mag ook op een bondgenoot die geen held is, zoals The Fox.
      if (!target || target.dead || !(target.side === 'held' || (target.side === 'npc' && !target.helpt && v.genezing))) throw new GameError('Kies een held of bondgenoot.');
      if (distM(u, target) > v.bereik) throw new GameError(`Te ver weg. Bereik is ${fmtM(v.bereik)}.`);
      if (v.genezing && target.hp >= target.maxHp) throw new GameError(`${target.short} is nog helemaal fit.`);
      spend(u, v);
      emit(ctx, { t: 'vfx', name: v.vfx, unitId: u.id, from: cell(u), to: cell(target), targetIds: [target.id] });
      if (v.genezing) heal(ctx, u, target, v, thr);
      break;
    }
    case 'zelf': {
      spend(u, v);
      emit(ctx, { t: 'vfx', name: v.vfx, unitId: u.id });
      if (v.genezing) heal(ctx, u, u, v, thr);
      if (v.extraBeweging) {
        u.turn.move += v.extraBeweging;
        emit(ctx, { t: 'toast', heroId: u.id, tekst: `${fmtM(v.extraBeweging)} extra beweging.` });
      }
      if (v.extraActie) {
        u.turn.action += 1;
        emit(ctx, { t: 'toast', heroId: u.id, tekst: 'Je krijgt een extra Action!' });
      }
      if (v.mikken) {
        u.turn.move = 0;
        u.turn.mikken = true;
        emit(ctx, { t: 'toast', heroId: u.id, tekst: 'Je mikt. Je volgende aanval krijgt Advantage.' });
      }
      break;
    }
    case 'vuur': {
      const target = point ?? s.fire.map(unkey).filter(c => distM(u, c) <= v.bereik)[0];
      if (!target || !s.fire.includes(key(target))) throw new GameError('Kies een brandend vak.');
      if (distM(u, target) > v.bereik) throw new GameError('Dat vuur is te ver weg.');
      spend(u, v);
      const r = v.blus ?? 0;
      const removed = s.fire.map(unkey).filter(c => Math.max(Math.abs(c.x - target.x), Math.abs(c.y - target.y)) <= r);
      const rm = new Set(removed.map(key));
      s.fire = s.fire.filter(k => !rm.has(k));
      emit(ctx, { t: 'vfx', name: v.vfx, unitId: u.id, from: cell(u), to: target, area: removed });
      emit(ctx, { t: 'fire', add: [], remove: removed });
      if (s.fire.length === 0 && !s.flags.brand_geblust) {
        s.flags.brand_geblust = true;
        emit(ctx, { t: 'narrate', tekst: 'Sissend dooft de laatste vlam. The Cracked Tankard blijft staan.' });
      }
      break;
    }
    case 'plek': {
      if (!point) throw new GameError('Kies eerst een plek op de kaart.');
      if (distM(u, point) > v.bereik) throw new GameError(`Te ver weg. Bereik is ${fmtM(v.bereik)}.`);
      if (!inBounds(t, point) || !t.walk[idx(t, point)] || s.fire.includes(key(point)) || unitAt(s, point)) throw new GameError('Daar kun je niet staan.');
      if (!hasSight(t, u, point)) throw new GameError('Je moet de plek kunnen zien.');
      spend(u, v);
      const from = cell(u);
      u.x = point.x;
      u.y = point.y;
      emit(ctx, { t: 'move', unitId: u.id, path: [from, point], teleport: true });
      break;
    }
  }
  checkEnd(ctx);
}

const cell = (u: Unit): Cell => ({ x: u.x, y: u.y });
/** Officiële Engelse D&D-termen voor wat spelers zien. */
const EDGE_EN = { voordeel: 'Advantage', nadeel: 'Disadvantage' } as const;
const SAVE_EN = { kra: 'Strength', beh: 'Dexterity', gez: 'Constitution', int: 'Intelligence', wij: 'Wisdom', cha: 'Charisma' } as const;

export const fmtM = (m: number) => `${String(Math.round(m * 10) / 10).replace('.', ',')} m`;

function heroAttack(ctx: Ctx, u: Unit, target: Unit, v: Vaardigheid, thr?: Throw) {
  const { s, rand } = ctx;
  const held = getHeld(u.id);
  const t = terrainOf(s.sceneId);
  const ranged = v.bereik > 1.5;
  const edge = aanvalKant(s, u, v, target);
  const sneakOk = sluipKans(s, u, v, target);
  u.turn.mikken = false;
  if (target.marked) target.marked = false;
  const cover = ranged && hasCover(t, u, target) ? 2 : 0;
  const rays = v.aanval!.stralen;
  for (let r = 0; r < rays; r++) {
    if (target.dead) break;
    const bless = u.conditions.gezegend !== undefined ? rollDice('1d4', rand) : null;
    const worp = () => attackRoll(rand, v.aanval!.bonus, target.ac + cover, {
      edge,
      critFrom: held.kritiekVanaf,
      luckyOnes: held.geluk,
      extraBonus: bless?.total ?? 0,
    });
    const label = `${v.naam} tegen ${target.short}${cover ? ' (cover +2)' : ''}${edge ? `, ${EDGE_EN[edge]}` : ''}`;
    const toon = (x: ReturnType<typeof worp>, t?: Throw) =>
      emit(ctx, { t: 'roll', unitId: u.id, kind: 'aanval', label, dice: [...x.dice, ...(bless?.dice ?? [])] as DieResult[], bonus: x.bonus, total: x.total, vs: x.ac, outcome: x.outcome, throw: t, targetId: target.id });
    let a = worp();
    toon(a, r === 0 ? thr : undefined);
    // Mis met Heroic Inspiration op zak: de worp gaat één keer over en de nieuwe uitslag telt.
    if ((a.outcome === 'mis' || a.outcome === 'blunder') && gebruikInspiratie(ctx, u.id)) {
      a = worp();
      toon(a);
    }
    if (a.natural === 20) verdienInspiratie(ctx, u.id);
    u.lastRoll = { label: v.naam, natural: a.natural, total: a.total, outcome: a.outcome };
    const hit = a.outcome === 'raak' || a.outcome === 'kritiek';
    const crit = a.outcome === 'kritiek';
    emit(ctx, { t: 'vfx', name: v.vfx, unitId: u.id, from: cell(u), to: cell(target), targetIds: [target.id], hit, crit });
    if (!v.schade) continue;
    if (hit || v.halfBijMis) {
      const extra = hit && sneakOk && !u.turn.sneak ? [held.sluipaanval!] : [];
      if (extra.length) u.turn.sneak = true;
      const d = rollDice(v.schade.dobbel, rand, { crit, extra });
      let amount = d.total;
      let label2 = `${v.naam}: schade${extra.length ? ' + Sneak Attack' : ''}${crit ? ' (Critical hit)' : ''}`;
      if (!hit) {
        amount = Math.floor(d.total / 2);
        label2 = `${v.naam}: miss, toch de helft`;
      }
      emit(ctx, { t: 'roll', unitId: u.id, kind: 'schade', label: label2, dice: d.dice, bonus: d.bonus, total: amount, targetId: target.id });
      damage(ctx, target, amount, v.schade.type, crit);
    }
    if (hit && v.markeer && !target.dead) target.marked = true;
  }
}

function heroSaveSpell(ctx: Ctx, u: Unit, targets: Unit[], v: Vaardigheid, thr: Throw | undefined, single?: Unit, point?: Cell, area?: Cell[]) {
  const { rand } = ctx;
  emit(ctx, { t: 'vfx', name: v.vfx, unitId: u.id, from: cell(u), to: point ?? (single ? cell(single) : undefined), targetIds: targets.map(x => x.id), area });
  if (!v.schade || !v.redding) return;
  if (targets.length === 0) {
    emit(ctx, { t: 'toast', heroId: u.id, tekst: 'Niemand geraakt.' });
    return;
  }
  // Eén schadeworp voor iedereen, zoals in 5e. De speler gooit die.
  const d = rollDice(v.schade.dobbel, rand);
  emit(ctx, { t: 'roll', unitId: u.id, kind: 'schade', label: `${v.naam}: schade`, dice: d.dice, bonus: d.bonus, total: d.total, throw: thr });
  u.lastRoll = { label: v.naam, natural: d.total, total: d.total };
  for (const target of targets) {
    const bonus = saveBonus(target, v.redding.stat);
    // Gewijde grond: een ondode die erop staat, redt zich met Disadvantage.
    const tr = terrainOf(ctx.s.sceneId);
    const zwak = target.side === 'vijand' && getMonster(target.defId).ondood && tr.holy[idx(tr, target)];
    const sv = savingThrow(rand, bonus, v.redding.dc, zwak ? 'nadeel' : null);
    emit(ctx, { t: 'roll', unitId: target.id, kind: 'redding', label: `${target.short}: ${SAVE_EN[v.redding.stat]} saving throw${zwak ? ', Disadvantage (gewijde grond)' : ''}`, dice: sv.dice, bonus: sv.bonus, total: sv.total, vs: sv.dc, outcome: sv.success ? 'gered' : 'mislukt' });
    const amount = sv.success ? (v.redding.half ? Math.floor(d.total / 2) : 0) : d.total;
    if (amount > 0) damage(ctx, target, amount, v.schade.type, false);
  }
}

function saveBonus(u: Unit, stat: 'kra' | 'beh' | 'gez' | 'int' | 'wij' | 'cha'): number {
  if (u.side === 'held') return getHeld(u.id).redding[stat];
  if (u.side === 'vijand') return getMonster(u.defId).redding[stat];
  return 0;
}

function heal(ctx: Ctx, u: Unit, target: Unit, v: Vaardigheid, thr?: Throw) {
  const d = rollDice(v.genezing!, ctx.rand);
  emit(ctx, { t: 'roll', unitId: u.id, kind: 'genezing', label: `${v.naam} voor ${target.short}`, dice: d.dice, bonus: d.bonus, total: d.total, throw: thr, targetId: target.id });
  const wasDown = target.down;
  const before = target.hp;
  target.hp = Math.min(target.maxHp, target.hp + d.total);
  if (wasDown) {
    target.down = false;
    // Wie opstaat voor zijn plek in de volgorde deze ronde, speelt die beurt nog.
    const plek = (ctx.s.order ?? []).indexOf(target.id);
    if (target.side === 'held' && plek > (ctx.s.beurt ?? -1)) target.turn.done = false;
    emit(ctx, { t: 'revive', unitId: target.id });
  }
  emit(ctx, { t: 'heal', unitId: target.id, amount: target.hp - before, hp: target.hp });
}

export function damage(ctx: Ctx, target: Unit, amount: number, type: string, crit: boolean) {
  const { s } = ctx;
  if (target.dead || target.down || target.helpt) return;
  const m = target.side === 'vijand' ? getMonster(target.defId) : null;
  if (m) {
    if (m.immuun.includes(type)) amount = 0;
    else if (m.kwetsbaar.includes(type)) amount *= 2;
    else if (m.weerstand.includes(type)) amount = Math.floor(amount / 2);
  }
  const voor = target.hp;
  target.hp = Math.max(0, target.hp - amount);
  emit(ctx, { t: 'damage', unitId: target.id, amount, type, hp: target.hp, crit });
  const kracht = target.kracht ?? 1;
  if (m?.fase2 && voor > m.fase2.bijLeven * kracht && target.hp <= m.fase2.bijLeven * kracht && target.hp > 0) {
    target.meervoudig = target.minder ? Math.ceil(m.fase2.meervoudig / 2) : m.fase2.meervoudig;
    for (const l of m.fase2.tekst) emit(ctx, { t: 'narrate', spreker: l.spreker, tekst: l.tekst });
  }
  if (m?.geeftOp && target.hp > 0 && target.hp <= m.geeftOp.bijLeven * kracht) {
    // Geeft zich over: telt als verslagen, maar leeft.
    target.dead = true;
    if (m.geeftOp.vlag) zetVlag(s, m.geeftOp.vlag);
    for (const l of m.geeftOp.tekst) emit(ctx, { t: 'narrate', spreker: l.spreker, tekst: l.tekst });
    emit(ctx, { t: 'death', unitId: target.id });
    return;
  }
  if (target.hp > 0) return;
  if (target.defId === 'ysolde') zetVlag(s, 'ysolde_verslagen');
  if (target.side === 'held') {
    target.down = true;
    target.turn.done = true;
    target.conditions = {};
    emit(ctx, { t: 'down', unitId: target.id });
  } else {
    target.dead = true;
    emit(ctx, { t: 'death', unitId: target.id });
    if (target.id === 'devos') {
      s.flags.devos_leeft = false;
      emit(ctx, { t: 'narrate', tekst: 'The Fox zakt achter de toog in elkaar. Zijn geheim gaat met hem mee.' });
    }
  }
}

function endTurn(ctx: Ctx, heroId: string) {
  const u = claimTurn(ctx, heroId);
  u.turn.done = true;
  volgende(ctx);
}

/** Na een actie: ligt de held die aan zet is neer, dan gaat de beurt door. */
function naActie(ctx: Ctx) {
  const { s } = ctx;
  if (s.phase !== 'gevecht' || !s.activeHeroId) return;
  if (s.units.find(x => x.id === s.activeHeroId)?.down) volgende(ctx);
}

function spreadFire(ctx: Ctx) {
  const { s, rand } = ctx;
  const vuur = getScene(s.sceneId).vuur;
  if (!vuur || s.fire.length === 0) return;
  if (s.fire.length >= vuur.grens) return;
  const t = terrainOf(s.sceneId);
  const burning = new Set(s.fire);
  const add: Cell[] = [];
  for (let n = 0; n < vuur.perRonde; n++) {
    const options: Cell[] = [];
    for (const k of burning) {
      const c = unkey(k);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nb = { x: c.x + dx, y: c.y + dy };
        if (!inBounds(t, nb) || burning.has(key(nb))) continue;
        if (!t.burn[idx(t, nb)] || unitAt(s, nb)) continue;
        options.push(nb);
      }
    }
    if (!options.length) break;
    const pick = options[Math.floor(rand() * options.length)];
    burning.add(key(pick));
    add.push(pick);
  }
  if (!add.length) return;
  s.fire = [...burning];
  emit(ctx, { t: 'fire', add, remove: [] });
  if (s.fire.length >= vuur.grens) {
    emit(ctx, { t: 'narrate', tekst: 'De voorraadkamer staat in lichterlaaie. Nog even en het dak gaat.' });
  }
}

export function checkEnd(ctx: Ctx) {
  const { s } = ctx;
  if (s.phase !== 'gevecht') return;
  const scene = getScene(s.sceneId);
  const foes = s.units.filter(u => u.side === 'vijand' && !u.dead);
  const heroes = s.units.filter(u => u.side === 'held' && !u.down);
  if (foes.length && heroes.length) return;
  const won = foes.length === 0;
  // Kleine groep: niemand kan je overeind helpen, dus je staat zelf nog één keer op.
  if (!won && (s.opgestaan ?? 0) < opstaan(s.players.length)) {
    const h = s.units.find(u => u.side === 'held' && u.down);
    if (h) {
      s.opgestaan = (s.opgestaan ?? 0) + 1;
      h.down = false;
      h.hp = Math.ceil(h.maxHp / 2);
      if ((s.order ?? []).indexOf(h.id) > (s.beurt ?? -1)) h.turn.done = false;
      emit(ctx, { t: 'revive', unitId: h.id });
      emit(ctx, { t: 'heal', unitId: h.id, amount: h.hp, hp: h.hp });
      emit(ctx, { t: 'toast', tekst: `${h.short} krabbelt overeind. Nog één kans.` });
      return;
    }
  }
  s.phase = 'afloop';
  s.activeHeroId = null;
  s.activeId = null;
  if (won) {
    const variant = scene.afloop.gewonnen.find(g => g.als.every(f => vlagKlopt(s, f))) ?? scene.afloop.gewonnen[scene.afloop.gewonnen.length - 1];
    s.afloop = { result: 'gewonnen', tekst: variant.tekst };
  } else {
    s.afloop = { result: 'verloren', tekst: scene.afloop.verloren };
  }
  emit(ctx, { t: 'end', result: s.afloop.result });
  for (const l of s.afloop.tekst) emit(ctx, { t: 'narrate', spreker: l.spreker, tekst: l.tekst });
}
