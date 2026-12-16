/**
 * Verhaalmotor voor avond 1. Loopt het draaiboek (data/avond-1) stap voor stap af en wacht
 * op de telefoons bij keuzes, proeven, namen, het raadsel en gesprekken.
 *
 * Alleen op de server laden: het draaiboek bevat geheime telefoonteksten. De server roept
 * `installeerVerhaal()` aan; de motor zelf kent alleen het haakje in game.ts.
 */
import { rollDice } from '@embers/rules-5e';
import { content, getHeld } from '@embers/content';
import { verhaal as data } from '@embers/content/verhaal';
import { emit, gebruikInspiratie, setVerhaalHook, startGevecht, verdienInspiratie, type Ctx } from './game';
import { GameError, type Frame, type GameState, type Throw, type VerhaalActie, type VerhaalStand, type Wacht } from './types';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const START_SCENE = 'lobby';
const KLOK_START = -20; // 23:40
const MAX_BERICHTEN = 30;
/** Uitlegstappen die de lobby al deed */
const UITLEG_OVERSLAAN = new Set(['u_scan', 'u_held', 'u_kleur', 'u_beweeg', 'u_gooi']);

// ---------------------------------------------------------------- hulpjes

function root(soort: string, id: string): Any {
  const lijst = soort === 'scene' ? data.scenes : soort === 'gevecht' ? data.gevechten : soort === 'einde' ? data.eindes : null;
  const r = lijst?.find((x: Any) => x.id === id);
  if (!r) throw new Error(`Onbekend in draaiboek: ${soort}:${id}`);
  return r;
}
/** "scene:proloog/stappen/3/keuze" -> het object op die plek */
function resolve(ref: string): Any {
  const [kop, ...pad] = ref.split('/');
  const [soort, id] = kop.split(':');
  let o = root(soort, id);
  for (const p of pad) o = o?.[p];
  return o;
}

const klokMin = (k: string) => {
  const [h, m] = k.split(':').map(Number);
  const t = h * 60 + m;
  return t >= 12 * 60 ? t - 24 * 60 : t;
};
export const klokTekst = (min: number) => {
  const t = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

const helden = (s: GameState) => {
  const order = content.helden.map(h => h.id);
  return s.players.map(p => p.heroId).sort((a, b) => order.indexOf(a) - order.indexOf(b));
};
const aanwezig = (s: GameState, h: string) => s.players.some(p => p.heroId === h);
const v = (s: GameState) => s.verhaal!;

function naamVan(s: GameState, spreker?: string): string | undefined {
  if (!spreker || spreker === 'verteller') return undefined;
  const p = data.personages.find(x => x.id === spreker);
  if (p) return p.naam;
  const h = content.helden.find(x => x.id === spreker);
  if (h) return h.naam;
  return spreker;
}

function tekst(s: GameState, t: string): string {
  return t.replace(/\{naam:([a-z0-9_]+)\}/g, (_, id) => v(s).namen[id] ?? id);
}

function kiesAanvoerder(s: GameState, voorkeur: string): string {
  const hs = helden(s);
  if (voorkeur !== 'rouleer' && hs.includes(voorkeur)) return voorkeur;
  const st = v(s);
  st.rouleer = (st.rouleer + 1) % Math.max(1, hs.length);
  return hs[st.rouleer] ?? hs[0];
}

function voorwaarde(s: GameState, w: Any): boolean {
  if (!w) return true;
  const st = v(s);
  const lijst = (x: Any) => (x == null ? [] : Array.isArray(x) ? x : [x]);
  if (lijst(w.vlag).some((f: string) => !st.vlaggen[f])) return false;
  if (lijst(w.niet_vlag).some((f: string) => st.vlaggen[f])) return false;
  if (w.aanvoerder && st.aanvoerder !== w.aanvoerder) return false;
  if (w.voorwerp && !st.voorwerpen.includes(w.voorwerp)) return false;
  if (w.klok_na && !(st.klok > klokMin(w.klok_na))) return false;
  if (w.klok_voor && !(st.klok < klokMin(w.klok_voor))) return false;
  if (w.of && !w.of.some((x: Any) => voorwaarde(s, x))) return false;
  return true;
}

function bericht(s: GameState, aan: string, t: string) {
  const st = v(s);
  const ontvangers = aan === 'allen' ? helden(s) : aan === 'aanvoerder' ? [st.aanvoerder] : aanwezig(s, aan) ? [aan] : [];
  // "Bericht >> korte notitie": het bericht komt één keer voorbij, de notitie blijft in het boekje staan.
  const [vol, kort] = t.split(/\s+>>\s+/);
  for (const h of ontvangers) {
    st.berichtNr += 1;
    const lijst = (st.telefoon[h] ??= []);
    lijst.push({ n: st.berichtNr, tekst: tekst(s, vol), ...(aan === 'allen' && ontvangers.length > 1 ? { groep: true } : {}) });
    if (lijst.length > MAX_BERICHTEN) lijst.splice(0, lijst.length - MAX_BERICHTEN);
    if (kort) {
      const boek = ((st.notities ??= {})[h] ??= []);
      const regel = tekst(s, kort);
      if (!boek.includes(regel)) boek.push(regel);
    }
  }
}

function vertel(ctx: Ctx, regels: Any[]) {
  for (const r of regels ?? []) {
    const wie: string | undefined = r.spreker && r.spreker !== 'verteller' ? r.spreker : undefined;
    const p = wie ? data.personages.find(x => x.id === wie) : undefined;
    // Eerste keer dat een personage spreekt: onthulling met wie het is.
    let nieuw: { rol: string } | undefined;
    if (p) {
      const st = v(ctx.s);
      inBeeld(ctx.s, p.id);
      const ontmoet = (st.ontmoet ??= []);
      if (!ontmoet.some(o => o.id === p.id)) {
        ontmoet.push({ id: p.id, naam: p.naam, rol: p.rol });
        nieuw = { rol: p.rol };
      }
    }
    emit(ctx, { t: 'narrate', spreker: naamVan(ctx.s, r.spreker), wie, nieuw, tekst: tekst(ctx.s, r.tekst) });
  }
}

/** Zet een personage in beeld op het grote scherm (tot de volgende scène). */
function inBeeld(s: GameState, id: string) {
  const st = v(s);
  const lijst = (st.aanwezig ??= []);
  if (!lijst.includes(id)) lijst.push(id);
}

/** Het verhaal rekent met het gewone leven van een held; het extra leven van een kleine groep telt naar rato mee. */
function naarVerhaalLeven(u: { id: string; maxHp: number }, hp: number) {
  return Math.max(1, Math.round((hp * maxHp(u.id)) / u.maxHp));
}

function maxHp(h: string) {
  return getHeld(h).leven;
}
function pasLevenAan(ctx: Ctx, wie: string, hoeveel: string) {
  const s = ctx.s;
  const st = v(s);
  const neg = hoeveel.trim().startsWith('-');
  const expr = hoeveel.replace(/^[+-]/, '').replace(/\s/g, '');
  const worp = rollDice(expr, ctx.rand).total;
  for (const h of wie === 'allen' ? helden(s) : aanwezig(s, wie) ? [wie] : []) {
    const nu = st.hp[h] ?? maxHp(h);
    st.hp[h] = Math.max(1, Math.min(maxHp(h), nu + (neg ? -worp : worp)));
  }
  emit(ctx, { t: 'toast', tekst: neg ? `${worp} schade. Au.` : `${worp} HP terug.` });
}

// ---------------------------------------------------------------- scènes en stappen

function naarScene(s: GameState, id: string) {
  const sc = root('scene', id);
  const st = v(s);
  st.scene = id;
  st.titel = sc.titel;
  st.kaart = sc.kaart;
  if (sc.klok) st.klok = klokMin(sc.klok);
  st.aanvoerder = kiesAanvoerder(s, sc.aanvoerder);
  st.stack = [{ ref: `scene:${id}/stappen`, i: 0 }];
  st.wacht = null;
  st.aanwezig = [];
  // Scène zonder eigen stap (zoals het einde): de oude stap verdwijnt, de hoofdopdracht ook.
  st.quest = sc.quest ? { hoofd: sc.quest.hoofd ?? st.quest?.hoofd, stap: sc.quest.stap } : undefined;
  if (sc.samenvatting) bericht(s, 'allen', `Waar staan we? ${sc.samenvatting}`);
}

/** Eerste zin: het nevendoel in het draaiboek bevat ook regeluitleg. */
const eersteZin = (t?: string) => t?.match(/^[^.!?]*[.!?]/)?.[0] ?? t;

/** Wisselt van scène of start een gevecht na een lijst gevolgen. */
interface Sprong { naar?: string; einde?: string; gevecht?: string }

function gevolgen(ctx: Ctx, gs: Any[] | undefined): Sprong {
  const s = ctx.s;
  const st = v(s);
  const sprong: Sprong = {};
  for (const g of gs ?? []) {
    if (g.vlag) st.vlaggen[g.vlag] = true;
    if (g.inspiratie) verdienInspiratie(ctx, g.inspiratie, false);
    else if (g.wis_vlag) delete st.vlaggen[g.wis_vlag];
    else if (g.voorwerp) { if (!st.voorwerpen.includes(g.voorwerp)) st.voorwerpen.push(g.voorwerp); }
    else if (g.neem_voorwerp) st.voorwerpen = st.voorwerpen.filter(x => x !== g.neem_voorwerp);
    else if (g.leven) pasLevenAan(ctx, g.leven.wie, g.leven.hoeveel);
    else if (g.gevecht) sprong.gevecht = g.gevecht;
    else if (g.naar) sprong.naar = g.naar;
    else if (g.tijd) st.klok += g.tijd;
    else if (g.mist) st.mist += g.mist;
    else if (g.telefoon) bericht(s, g.telefoon.aan, g.telefoon.tekst);
    else if (g.rust) {
      for (const h of helden(s)) {
        const max = maxHp(h);
        const nu = st.hp[h] ?? max;
        st.hp[h] = g.rust === 'lang' ? max : Math.min(max, nu + Math.ceil(max / 2));
      }
      emit(ctx, { t: 'toast', tekst: g.rust === 'lang' ? 'Long Rest: iedereen is weer fit.' : 'Short Rest: iedereen krijgt HP terug.' });
    } else if (g.einde) sprong.einde = g.einde;
    // vfx en voordeel: voor later
  }
  return sprong;
}

/** Voert een sprong uit. true = het verhaal gaat ergens anders verder (huidige lijst stopt). */
function spring(ctx: Ctx, sp: Sprong): boolean {
  const s = ctx.s;
  const st = v(s);
  if (sp.einde) {
    const e = root('einde', sp.einde);
    st.einde = sp.einde;
    naarScene(s, 'afsluiting');
    st.titel = e.titel;
    st.stack.push({ ref: `einde:${sp.einde}/stappen`, i: 0 });
    for (const [h, t] of Object.entries(e.per_held as Record<string, string>)) bericht(s, h, t);
    return true;
  }
  if (sp.naar) {
    naarScene(s, sp.naar);
    return true;
  }
  if (sp.gevecht) {
    begin(ctx, sp.gevecht);
    return false;
  }
  return false;
}

/** Gevecht en de verhaalscène waar het in zit (voor "Ga naar gevecht" in het gastheermenu). */
const GEVECHT_SCENE: Record<string, string> = { proloog_markt: 'proloog', taverne: 'taverne_aankomst' };

function begin(ctx: Ctx, id: string) {
  const s = ctx.s;
  const st = v(s);
  st.gevecht = id;
  st.wacht = null;
  const g = root('gevecht', id);
  st.quest = { ...st.quest, doel: g.doel, neven: eersteZin(g.nevendoel) };
  startGevecht(ctx, id);
}

function voerUit(ctx: Ctx, stap: Any, pad: string, frame: Frame): void {
  const s = ctx.s;
  const st = v(s);
  if (stap.vertel) {
    if (!frame.zonderVertel) vertel(ctx, stap.vertel);
  } else if (stap.telefoon) {
    for (const [aan, t] of Object.entries(stap.telefoon as Record<string, string>)) bericht(s, aan, t);
  } else if (stap.uitleg) {
    if (UITLEG_OVERSLAAN.has(stap.uitleg)) return;
    const u = data.uitleg.find(x => x.id === stap.uitleg);
    if (!u) return;
    // De beamer-regel in het draaiboek beschrijft het beeld, het is geen verteltekst. Alleen de telefoon krijgt uitleg.
    bericht(s, 'allen', `${u.titel}: ${u.telefoon}`);
  } else if (stap.gesprek) {
    const g = data.gesprekken.find(x => x.id === stap.gesprek)!;
    knoop(ctx, g.id, g.start, kiesAanvoerder(s, g.aanvoerder === 'rouleer' ? st.aanvoerder : g.aanvoerder));
  } else if (stap.keuze) {
    keuze(ctx, stap.keuze, `${pad}/keuze`);
  } else if (stap.proef) {
    const p = stap.proef;
    const wie = p.vorm === 'wie_doet_het' ? 'iemand' : p.vorm === 'groep' ? helden(s) : [aanwezig(s, p.vorm) ? p.vorm : st.aanvoerder];
    st.wacht = {
      t: 'proef', vraag: tekst(s, p.vraag), vaardigheid: p.vaardigheid, dc: p.dc, wie, groep: p.vorm === 'groep', worpen: {},
      na: { gelukt: `${pad}/proef/gelukt`, mislukt: `${pad}/proef/mislukt` },
    };
  } else if (stap.benoem) {
    const b = stap.benoem;
    st.wacht = { t: 'benoem', id: b.id, vraag: tekst(s, b.vraag), wie: b.wie === 'aanvoerder' || !aanwezig(s, b.wie) ? st.aanvoerder : b.wie, voorstellen: b.voorstellen };
  } else if (stap.raadsel) {
    const r = stap.raadsel;
    const stand = (st.raadsels[r.id] ??= { fouten: 0, teLaat: false, opgelost: false });
    if (stand.opgelost) return;
    st.wacht = {
      t: 'raadsel', id: r.id, uitleg: r.uitleg, ref: `${pad}/raadsel`, fouten: stand.fouten, max: r.max_fouten,
      ringen: r.ringen.map((x: Any) => ({ held: x.held, naam: x.naam, standen: x.standen, hint: x.hint })),
      // Ringen van helden die niet meespelen staan al goed.
      standen: Object.fromEntries(r.ringen.filter((x: Any) => !aanwezig(s, x.held)).map((x: Any) => [x.held, x.juist])),
    };
    emit(ctx, { t: 'narrate', tekst: r.uitleg });
  } else if (stap.gevecht) {
    begin(ctx, stap.gevecht);
  } else if (stap.gevolgen) {
    spring(ctx, gevolgen(ctx, stap.gevolgen));
  } else if (stap.als) {
    const ok = voorwaarde(s, stap.als);
    const lijst = ok ? stap.dan : stap.anders;
    if (lijst?.length) st.stack.push({ ref: `${pad}/${ok ? 'dan' : 'anders'}`, i: 0, zonderVertel: frame.zonderVertel });
  }
  // vfx en wacht: de beamer heeft er nog niets voor
}

/** Loopt door tot er iets te kiezen is, een gevecht begint of het verhaal klaar is. */
function loop(ctx: Ctx) {
  const s = ctx.s;
  for (let veilig = 0; veilig < 2000; veilig++) {
    const st = v(s);
    if (s.phase !== 'verhaal' || st.wacht || st.klaar) return;
    const f = st.stack[st.stack.length - 1];
    if (!f) {
      st.klaar = true;
      st.wacht = { t: 'verder', tekst: 'Einde van avond 1. Bedankt voor het spelen!' };
      return;
    }
    const lijst: Any[] = resolve(f.ref) ?? [];
    const end = f.end ?? lijst.length;
    if (f.i >= end) {
      st.stack.pop();
      continue;
    }
    const i = f.i;
    f.i += 1;
    voerUit(ctx, lijst[i], `${f.ref}/${i}`, f);
  }
  throw new Error('Verhaal loopt rond.');
}

// ---------------------------------------------------------------- keuzes

function keuze(ctx: Ctx, k: Any, ref: string) {
  const s = ctx.s;
  const st = v(s);
  const opties = (k.opties as Any[]).filter(o => voorwaarde(s, o.voorwaarde)).map(o => ({ id: o.id, tekst: tekst(s, o.tekst), ...(o.uitleg ? { uitleg: tekst(s, o.uitleg) } : {}) }));
  if (opties.length === 0) return;
  const wie = k.vorm === 'eigen' ? k.wie : st.aanvoerder;
  if (k.vorm === 'eigen' && !aanwezig(s, k.wie)) return kies(ctx, { t: 'keuze', id: k.id, vraag: k.vraag, vorm: k.vorm, wie, ref, opties, stemmen: {} }, opties[0].id);
  if (opties.length === 1 && k.vorm !== 'eigen') return kies(ctx, { t: 'keuze', id: k.id, vraag: k.vraag, vorm: k.vorm, wie, ref, opties, stemmen: {} }, opties[0].id);
  st.wacht = { t: 'keuze', id: k.id, vraag: tekst(s, k.vraag), vorm: k.vorm, wie, ref, opties, stemmen: {} };
}

function kies(ctx: Ctx, w: Extract<Wacht, { t: 'keuze' }>, optieId: string) {
  const s = ctx.s;
  const st = v(s);
  st.wacht = null;
  const k = resolve(w.ref);
  const idx = (k.opties as Any[]).findIndex(o => o.id === optieId);
  const o = k.opties[idx];
  if (w.vorm !== 'eigen') emit(ctx, { t: 'toast', tekst: `Gekozen: ${tekst(s, o.tekst)}` });
  if (o.dan?.length) st.stack.push({ ref: `${w.ref}/opties/${idx}/dan`, i: 0 });
  if (spring(ctx, gevolgen(ctx, o.gevolgen))) return;
}

function telStemmen(w: Extract<Wacht, { t: 'keuze' }>, aanvoerder: string): string {
  const tel: Record<string, number> = {};
  for (const o of Object.values(w.stemmen)) tel[o] = (tel[o] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(tel));
  const top = w.opties.filter(o => tel[o.id] === max).map(o => o.id);
  if (top.length === 0) return w.opties[0].id;
  if (top.length > 1 && w.stemmen[aanvoerder] && top.includes(w.stemmen[aanvoerder])) return w.stemmen[aanvoerder];
  return top[0];
}

// ---------------------------------------------------------------- proeven

const VAARDIGHEID_EN: Record<string, string> = {
  atletiek: 'Athletics', vingervlugheid: 'Sleight of Hand', sluipen: 'Stealth', religie: 'Religion',
  arcana: 'Arcana', overtuigen: 'Persuasion', intimideren: 'Intimidation', misleiden: 'Deception',
};

/** De held gooit een echte d20: de steen rolt over het grote scherm en laat zelf zien of het lukt. */
function gooi(ctx: Ctx, w: Extract<Wacht, { t: 'proef' }>, held: string, thr?: Throw) {
  const bonus = getHeld(held).proeven[w.vaardigheid] ?? 0;
  const worp = (t?: Throw) => {
    const d20 = 1 + Math.floor(ctx.rand() * 20);
    const totaal = d20 + bonus;
    const gelukt = d20 === 20 || (d20 !== 1 && totaal >= w.dc);
    emit(ctx, {
      t: 'roll', unitId: held, kind: 'proef', label: `${getHeld(held).roepnaam}: ${VAARDIGHEID_EN[w.vaardigheid] ?? w.vaardigheid}`,
      dice: [{ sides: 20, value: d20 }], bonus, total: totaal, vs: w.dc, outcome: gelukt ? 'gelukt' : 'mislukt', throw: t,
    });
    return { d20, totaal, gelukt };
  };
  let uit = worp(thr);
  // Mislukt met Heroic Inspiration op zak: de worp gaat één keer over en de nieuwe uitslag telt.
  if (!uit.gelukt && gebruikInspiratie(ctx, held)) uit = worp();
  if (uit.d20 === 20) verdienInspiratie(ctx, held);
  w.worpen[held] = uit;
}

function proefKlaar(ctx: Ctx, w: Extract<Wacht, { t: 'proef' }>) {
  const s = ctx.s;
  const st = v(s);
  const worpen = Object.values(w.worpen);
  const gelukt = w.groep ? worpen.filter(x => x.gelukt).length * 2 >= worpen.length : worpen.some(x => x.gelukt);
  st.wacht = null;
  if (w.groep) emit(ctx, { t: 'toast', tekst: gelukt ? 'De groep slaagt.' : 'De groep faalt.' });
  const na = gelukt ? w.na.gelukt : w.na.mislukt;
  if (typeof na === 'string') st.stack.push({ ref: na, i: 0 });
  else {
    // Proef in een gesprek: ref = "gesprek:<id>:<knoop>"
    const [, id, k] = na.ref.split(':');
    knoop(ctx, id, k, st.aanvoerder);
  }
}

// ---------------------------------------------------------------- gesprekken

function knoop(ctx: Ctx, gesprekId: string, knoopId: string, wie: string) {
  const s = ctx.s;
  const st = v(s);
  const g = data.gesprekken.find(x => x.id === gesprekId)!;
  for (let veilig = 0; veilig < 100; veilig++) {
    if (knoopId === 'einde') {
      st.wacht = null;
      return;
    }
    const k: Any = g.knopen[knoopId];
    if (!k) return;
    vertel(ctx, k.regels);
    for (const [aan, t] of Object.entries((k.telefoon ?? {}) as Record<string, string>)) bericht(s, aan, t);
    const sp = gevolgen(ctx, k.gevolgen);
    if (sp.naar || sp.einde) {
      st.wacht = null;
      spring(ctx, sp);
      return;
    }
    if (sp.gevecht) {
      st.wacht = null;
      begin(ctx, sp.gevecht);
      return;
    }
    const antwoorden = ((k.antwoorden ?? []) as Any[])
      .map((a, i) => ({ a, i }))
      .filter(x => voorwaarde(s, x.a.voorwaarde));
    if (antwoorden.length) {
      const met = data.personages.find(x => x.id === g.met)?.naam ?? g.met;
      if (data.personages.some(x => x.id === g.met)) inBeeld(s, g.met);
      st.wacht = {
        t: 'gesprek', id: g.id, met, knoop: knoopId, wie,
        antwoorden: antwoorden.map(x => ({ i: x.i, tekst: tekst(s, x.a.tekst), ...(x.a.proef ? { proef: `${x.a.proef.vaardigheid} DC ${x.a.proef.dc}` } : {}) })),
      };
      return;
    }
    if (!k.naar) {
      st.wacht = null;
      return;
    }
    knoopId = k.naar;
  }
}

function antwoord(ctx: Ctx, w: Extract<Wacht, { t: 'gesprek' }>, i: number) {
  const s = ctx.s;
  const st = v(s);
  const g = data.gesprekken.find(x => x.id === w.id)!;
  const a: Any = (g.knopen[w.knoop] as Any).antwoorden[i];
  if (!a || !w.antwoorden.some(x => x.i === i)) throw new GameError('Dat antwoord kan nu niet.');
  st.wacht = null;
  const spreker = getHeld(w.wie).naam;
  const t = tekst(s, a.tekst);
  // Wat een held zegt staat al tussen aanhalingstekens; regie tussen haakjes niet.
  const zegt = /[“]/.test(t);
  emit(ctx, { t: 'narrate', spreker: zegt ? spreker : undefined, wie: zegt ? w.wie : undefined, tekst: t });
  const sp = gevolgen(ctx, a.gevolgen);
  if (sp.naar || sp.einde) return void spring(ctx, sp);
  if (sp.gevecht) return void begin(ctx, sp.gevecht);
  if (a.proef) {
    const held = a.proef.wie === 'aanvoerder' || !aanwezig(s, a.proef.wie) ? w.wie : a.proef.wie;
    st.wacht = {
      t: 'proef', vraag: `${a.proef.vaardigheid}: gooi tegen DC ${a.proef.dc}`, vaardigheid: a.proef.vaardigheid, dc: a.proef.dc, wie: [held], groep: false, worpen: {},
      na: { gelukt: { ref: `gesprek:${w.id}:${a.proef.gelukt}`, i: 0 }, mislukt: { ref: `gesprek:${w.id}:${a.proef.mislukt}`, i: 0 } },
    };
    return;
  }
  knoop(ctx, w.id, a.naar ?? 'einde', w.wie);
}

// ---------------------------------------------------------------- raadsel

function raadselCheck(ctx: Ctx, w: Extract<Wacht, { t: 'raadsel' }>, forceer = false) {
  const s = ctx.s;
  const st = v(s);
  const r = resolve(w.ref);
  const klaar = r.ringen.every((x: Any) => w.standen[x.held]);
  if (!klaar && !forceer) return;
  const goed = forceer || r.ringen.every((x: Any) => w.standen[x.held] === x.juist);
  const stand = st.raadsels[w.id];
  // De raadselstap zelf staat in de lijst erboven; opnieuw uitvoeren = opnieuw proberen.
  const stapRef = w.ref.replace(/\/raadsel$/, '');
  const lijstRef = stapRef.replace(/\/\d+$/, '');
  const idx = Number(stapRef.split('/').pop());
  st.wacht = null;
  if (goed) {
    stand.opgelost = true;
    st.stack.push({ ref: `${w.ref}/gelukt`, i: 0 });
    return;
  }
  stand.fouten += 1;
  st.stack.push({ ref: lijstRef, i: idx, end: idx + 1 });
  if (stand.fouten >= r.max_fouten && !stand.teLaat) {
    stand.teLaat = true;
    st.stack.push({ ref: `${w.ref}/te_laat`, i: 0 });
  } else if (!stand.teLaat) {
    st.stack.push({ ref: `${w.ref}/fout`, i: 0 });
  } else {
    emit(ctx, { t: 'narrate', tekst: 'De ringen klikken terug. Nog niet goed. Probeer het opnieuw.' });
  }
}

// ---------------------------------------------------------------- na een gevecht

/** Speelveld leeg na een gevecht (of als de gastheer er middenin weggaat). */
function ruimGevechtOp(s: GameState) {
  s.phase = 'verhaal';
  s.afloop = undefined;
  s.units = [];
  s.fire = [];
  s.round = 0;
  s.activeHeroId = null;
  s.activeId = null;
  s.order = [];
  s.initWacht = false;
}

/** Zit gevecht `id` ergens in deze stap, ook diep in een keuze of tak? */
function bevatGevecht(x: unknown, id: string): boolean {
  if (Array.isArray(x)) return x.some(y => bevatGevecht(y, id));
  if (x && typeof x === 'object') return (x as Any).gevecht === id || Object.values(x).some(y => bevatGevecht(y, id));
  return false;
}

function naGevecht(ctx: Ctx) {
  const s = ctx.s;
  const st = v(s);
  const id = st.gevecht!;
  const gewonnen = s.afloop?.result === 'gewonnen';
  // Leven gaat mee naar het volgende gevecht, maar na een gevecht heb je altijd minstens de helft terug.
  for (const u of s.units) if (u.side === 'held') st.hp[u.id] = naarVerhaalLeven(u, Math.max(Math.ceil(u.maxHp / 2), u.hp));
  // Uitkomst van het gevecht naar verhaalvlaggen.
  for (const [f, aan] of Object.entries(s.flags)) if (aan && f !== 'voordeel_r1') st.vlaggen[f] = true;
  if (id === 'taverne') {
    if (s.flags.brand_geblust) st.vlaggen.taverne_brand_geblust = true;
    if (!s.flags.devos_leeft) st.vlaggen.vos_dood = true;
    st.vlaggen.weet_kaarsengilde = true;
  }
  st.gevecht = undefined;
  if (st.quest) { delete st.quest.doel; delete st.quest.neven; }
  ruimGevechtOp(s);
  // Tekst na afloop kwam al uit het gevecht; uit het draaiboek alleen de rest.
  st.stack.push({ ref: `gevecht:${id}/${gewonnen ? 'winst' : 'verlies'}`, i: 0, zonderVertel: true });
  loop(ctx);
}

// ---------------------------------------------------------------- haakje

export function nieuwVerhaal(s: GameState): VerhaalStand {
  return {
    scene: START_SCENE, titel: '', kaart: 'titel', stack: [], wacht: null,
    klok: KLOK_START, mist: 0, voorwerpen: [], namen: {}, vlaggen: {}, aanvoerder: helden(s)[0] ?? 'bram', rouleer: -1,
    hp: {}, telefoon: {}, berichtNr: 0, raadsels: {},
  };
}

function magKiezen(s: GameState, held: string, host: boolean, wie: string) {
  if (held !== wie && !host) throw new GameError(`${getHeld(wie).roepnaam} kiest dit.`);
}

export function installeerVerhaal() {
  setVerhaalHook({
    start(ctx) {
      const s = ctx.s;
      s.verhaal = nieuwVerhaal(s);
      s.phase = 'verhaal';
      s.units = [];
      naarScene(s, START_SCENE);
      loop(ctx);
    },
    command(ctx, held, actie: VerhaalActie, host) {
      const s = ctx.s;
      const st = v(s);
      if (actie.soort === 'verder') {
        if (s.phase === 'afloop' && st.gevecht) {
          if (!host) throw new GameError('De gastheer gaat verder.');
          return naGevecht(ctx);
        }
        if (st.wacht?.t === 'verder') {
          if (!host) throw new GameError('De gastheer gaat verder.');
          if (st.klaar) return;
          st.wacht = null;
          return loop(ctx);
        }
        throw new GameError('Er is nu niets om verder te gaan.');
      }
      if (s.phase !== 'verhaal') throw new GameError('Eerst het gevecht.');
      const w = st.wacht;
      if (!w) throw new GameError('Even wachten op de verteller.');
      switch (actie.soort) {
        case 'kies': {
          if (w.t !== 'keuze') throw new GameError('Er is nu geen keuze.');
          if (!w.opties.some(o => o.id === actie.optie)) throw new GameError('Die keuze kan niet.');
          if (w.vorm === 'stemming') {
            w.stemmen[held] = actie.optie;
            if (helden(s).every(h => w.stemmen[h])) kies(ctx, w, telStemmen(w, st.aanvoerder));
          } else {
            magKiezen(s, held, host && w.vorm !== 'eigen', w.wie);
            kies(ctx, w, actie.optie);
          }
          break;
        }
        case 'beslis': {
          if (!host) throw new GameError('Alleen de gastheer kan doorhakken.');
          if (w.t !== 'keuze') throw new GameError('Er is nu geen stemming.');
          kies(ctx, w, telStemmen(w, st.aanvoerder));
          break;
        }
        case 'gooi': {
          if (w.t !== 'proef') throw new GameError('Er hoeft nu niet gegooid te worden.');
          if (w.wie === 'iemand') {
            if (Object.keys(w.worpen).length) throw new GameError('Er is al gegooid.');
          } else if (!w.wie.includes(held)) throw new GameError(`${w.wie.map(h => getHeld(h).roepnaam).join(' en ')} gooit.`);
          if (w.worpen[held]) throw new GameError('Je hebt al gegooid.');
          gooi(ctx, w, held, actie.throw);
          if (w.wie === 'iemand' || w.wie.every(h => w.worpen[h])) proefKlaar(ctx, w);
          break;
        }
        case 'noem': {
          if (w.t !== 'benoem') throw new GameError('Er hoeft nu niets een naam te krijgen.');
          magKiezen(s, held, host, w.wie);
          const naam = actie.naam.trim().slice(0, 24);
          if (!naam) throw new GameError('Kies of typ een naam.');
          st.namen[w.id] = naam;
          st.wacht = null;
          emit(ctx, { t: 'toast', tekst: `Vanaf nu: ${naam}.` });
          break;
        }
        case 'ring': {
          if (w.t !== 'raadsel') throw new GameError('Er is nu geen raadsel.');
          const ring = w.ringen.find(r => r.held === held);
          if (!ring || !ring.standen.includes(actie.stand)) throw new GameError('Die ring is niet van jou.');
          w.standen[held] = actie.stand;
          emit(ctx, { t: 'toast', tekst: `${ring.naam} staat vast.` });
          raadselCheck(ctx, w);
          break;
        }
        case 'antwoord': {
          if (w.t !== 'gesprek') throw new GameError('Er loopt geen gesprek.');
          magKiezen(s, held, host, w.wie);
          antwoord(ctx, w, actie.i);
          break;
        }
      }
      loop(ctx);
    },
    naar(ctx, id, gevecht) {
      const s = ctx.s;
      s.verhaal ??= nieuwVerhaal(s);
      const st = v(s);
      // Weg uit een lopend gevecht: leven blijft zoals het nu is (minstens 1), het speelveld gaat leeg.
      for (const u of s.units) if (u.side === 'held') st.hp[u.id] = naarVerhaalLeven(u, Math.max(1, u.hp));
      st.klaar = false;
      st.gevecht = undefined;
      ruimGevechtOp(s);
      if (gevecht) {
        if (!data.gevechten.some(g => g.id === id)) throw new GameError('Dat gevecht bestaat niet.');
        const sc = GEVECHT_SCENE[id] ?? id;
        if (data.scenes.some(x => x.id === sc)) {
          naarScene(s, sc);
          // Na het gevecht gaat het verhaal verder met de stap erna, niet opnieuw vanaf het begin van de scène.
          const i = (root('scene', sc).stappen as Any[]).findIndex(x => bevatGevecht(x, id));
          if (i >= 0) st.stack[0].i = i + 1;
        }
        s.phase = 'verhaal';
        begin(ctx, id);
        return;
      }
      if (!data.scenes.some(x => x.id === id)) throw new GameError('Die scène bestaat niet.');
      naarScene(s, id);
      emit(ctx, { t: 'toast', tekst: `Naar ${st.titel}.` });
      loop(ctx);
    },
    overslaan(ctx) {
      const s = ctx.s;
      const st = v(s);
      if (s.phase === 'afloop' && st.gevecht) return naGevecht(ctx);
      if (s.phase === 'gevecht') throw new GameError('Gebruik "Win dit gevecht" om een gevecht over te slaan.');
      const w = st.wacht;
      if (!w) return loop(ctx);
      switch (w.t) {
        case 'keuze': kies(ctx, w, telStemmen(w, st.aanvoerder)); break;
        case 'proef': {
          const nog = w.wie === 'iemand' ? (Object.keys(w.worpen).length ? [] : [st.aanvoerder]) : w.wie.filter(h => !w.worpen[h]);
          for (const h of nog) gooi(ctx, w, h);
          proefKlaar(ctx, w);
          break;
        }
        case 'benoem': st.namen[w.id] = w.voorstellen[0]; st.wacht = null; break;
        case 'raadsel': raadselCheck(ctx, w, true); break;
        case 'gesprek': antwoord(ctx, w, w.antwoorden[0].i); break;
        case 'verder': if (st.klaar) return; st.wacht = null; break;
      }
      loop(ctx);
    },
  });
}
