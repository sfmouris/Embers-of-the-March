/**
 * Speelt één hele avond uit met speelbots en meet wat een speler ervan merkt:
 * wachttijd, lege beurten, leeswerk, fouten, neerliggen, uitkomsten.
 *
 * Tijd is een model. Vast staat hoe lang het grote scherm over elke gebeurtenis doet (timing.ts,
 * dezelfde tabel als de beamer). Leestijd en denktijd zijn aannames per soort speler (zie bot.ts).
 */
import { getHeld, getScene, getVaardigheid } from '@embers/content';
import {
  abilityBlock,
  applyCommand,
  createGame,
  doelenVoor,
  eventMs,
  GameError,
  ongelezen,
  type Command,
  type GameEvent,
  type GameState,
} from '@embers/engine';
import { installeerVerhaal } from '@embers/engine/verhaal';
import { makeRand } from '@embers/engine';
import { gevechtZet, nieuweBeurt, PERSONAS, verhaalZetten, type Persona, type Rand } from './bot';

installeerVerhaal();

export interface PotjeOpties {
  seed: number;
  helden: string[];
  /** Persona per held, zelfde volgorde als `helden` */
  personas: Persona['naam'][];
  /** Houd een leesbaar verslag bij */
  verslag?: boolean;
}

export interface GevechtRapport {
  id: string;
  helden: number;
  uitslag: 'gewonnen' | 'verloren' | 'onbeslist';
  rondes: number;
  /** Tijd op de klok van begin tot einde (ms, model) */
  duurMs: number;
  /** Tijd dat het grote scherm animeert (ms, vast) */
  schermMs: number;
  /** Daarvan: beurten van vijanden */
  vijandMs: number;
  beurten: number;
  /** Beurten waarin de held niets raakte, genas of bluste: alleen lopen of niets */
  legeBeurten: number;
  /** Beurten die begonnen zonder één aanval die meteen kon (eerst lopen) */
  startZonderDoel: number;
  /** Zo vaak ging een held neer */
  neer: number;
  /** Beurten die een held miste omdat hij neer lag */
  gemisteBeurten: number;
  /** Helden die aan het eind nog neer lagen */
  eindNeer: number;
  /** Wachttijd tussen twee eigen beurten (ms), per beurt */
  wachtMs: number[];
  /** Hoe lang het scherm speelt na "Einde beurt" tot de volgende held kan (ms) */
  tussenMs: number[];
  /** Langste reeks missers achter elkaar van één held */
  misReeks: number;
  aanvallen: number;
  raak: number;
  /** Verteltekst tijdens het gevecht (regels) */
  vertelRegels: number;
  /** Leven van de helden aan het eind, als deel van het maximum */
  levenOver: number;
}

export interface PotjeRapport {
  seed: number;
  helden: string[];
  personas: string[];
  einde?: string;
  klaar: boolean;
  /** Totale tijd van de avond (ms, model) */
  duurMs: number;
  schermMs: number;
  leesMs: number;
  denkMs: number;
  commandos: number;
  /** Tikken van de gastheer op Verder */
  verderTikken: number;
  vertelRegels: number;
  vertelTekens: number;
  /** Langste reeks vertelregels zonder dat iemand iets mag doen, en in welke scène */
  langsteReeks: { regels: number; tekens: number; scene: string };
  /** Tijd per scène (ms, model) en per soort */
  scenes: { id: string; duurMs: number; gevechtMs: number; regels: number }[];
  gevechten: GevechtRapport[];
  /** Beslissingen in het verhaal per held */
  inbreng: Record<string, { keuze: number; stem: number; proef: number; gesprek: number; benoem: number; ring: number }>;
  proeven: { vaardigheid: string; dc: number; gelukt: boolean; groep: boolean }[];
  raadselFouten: number;
  /** Berichten op de telefoon per held: aantal, tekens, en hoeveel daarvan aan de hele groep gingen */
  berichten: Record<string, { n: number; tekens: number; groep: number }>;
  inspiratie: number;
  /** Nachtklok aan het eind (minuten na middernacht) */
  nachtklok: number;
  /** Zetten die de telefoon toeliet en de server weigerde */
  geweigerd: { fout: string; cmd: string; scene: string }[];
  /** Dingen die niet horen te gebeuren */
  afwijkingen: string[];
  verslag?: string[];
}

const KLIK_MS = 700;
const VEEG_MS = 2500;

export function speelPotje(o: PotjeOpties): PotjeRapport {
  const persona: Record<string, Persona> = Object.fromEntries(o.helden.map((h, i) => [h, PERSONAS[o.personas[i] ?? 'slim']]));
  // Eigen dobbelsteen voor de keuzes van de bots, los van die van het spel.
  const botStand = { rng: (o.seed * 2654435761) >>> 0 };
  const rand: Rand = makeRand(botStand as unknown as GameState);
  const tok = (h: string) => `tok-${h}`;
  const verslag: string[] | undefined = o.verslag ? [] : undefined;

  const r: PotjeRapport = {
    seed: o.seed, helden: o.helden, personas: o.personas, klaar: false,
    duurMs: 0, schermMs: 0, leesMs: 0, denkMs: 0, commandos: 0, verderTikken: 0, vertelRegels: 0, vertelTekens: 0,
    langsteReeks: { regels: 0, tekens: 0, scene: '' }, scenes: [], gevechten: [],
    inbreng: Object.fromEntries(o.helden.map(h => [h, { keuze: 0, stem: 0, proef: 0, gesprek: 0, benoem: 0, ring: 0 }])),
    proeven: [], raadselFouten: 0, berichten: {}, inspiratie: 0, nachtklok: 0, geweigerd: [], afwijkingen: [], verslag,
  };

  let s = createGame('SPEL', o.seed);
  let klok = 0;
  let reeks = { regels: 0, tekens: 0 };
  let scene: PotjeRapport['scenes'][number] | null = null;
  let gevecht: (GevechtRapport & { begin: number; laatste: Record<string, number>; mis: Record<string, number>; deed: Record<string, boolean> }) | null = null;
  const post: Record<string, Map<number, number>> = Object.fromEntries(o.helden.map(h => [h, new Map()]));
  const groepPost: Record<string, Set<number>> = Object.fromEntries(o.helden.map(h => [h, new Set()]));
  const gastheer = () => tok(s.players.find(p => p.host)!.heroId);
  const leesTps = () => persona[s.players.find(p => p.host)!.heroId].leesTps;

  const wissel = () => {
    if (!s.verhaal) return;
    const id = s.verhaal.scene;
    if (scene?.id === id) return;
    scene = { id, duurMs: 0, gevechtMs: 0, regels: 0 };
    r.scenes.push(scene);
    verslag?.push(`\n=== ${s.verhaal?.titel || id} ===`);
  };
  const tik = (ms: number, soort: 'scherm' | 'lees' | 'denk') => {
    klok += ms;
    if (soort === 'scherm') r.schermMs += ms;
    else if (soort === 'lees') r.leesMs += ms;
    else r.denkMs += ms;
    if (scene) {
      scene.duurMs += ms;
      if (gevecht) scene.gevechtMs += ms;
    }
  };

  const controleer = (wat: string) => {
    const bezet = new Map<string, string>();
    for (const u of s.units) {
      if (u.dead) continue;
      if (u.hp < 0 || u.hp > u.maxHp) r.afwijkingen.push(`${wat}: ${u.id} heeft ${u.hp}/${u.maxHp} HP`);
      const k = `${u.x},${u.y}`;
      if (bezet.has(k)) r.afwijkingen.push(`${wat}: ${u.id} en ${bezet.get(k)} staan op hetzelfde vak ${k} (${s.sceneId})`);
      bezet.set(k, u.id);
    }
    if (s.phase === 'gevecht' && !s.initWacht && s.activeHeroId) {
      const a = s.units.find(u => u.id === s.activeHeroId);
      if (!a || a.down) r.afwijkingen.push(`${wat}: held aan zet (${s.activeHeroId}) ligt neer of bestaat niet`);
    }
    for (const [h, hp] of Object.entries(s.verhaal?.hp ?? {})) if (hp < 1 || hp > getHeld(h).leven) r.afwijkingen.push(`${wat}: verhaal-HP van ${h} is ${hp}`);
  };

  const verwerk = (events: GameEvent[], busyMs: number, vanHeld?: string) => {
    tik(busyMs, 'scherm');
    for (const e of events) {
      if (e.t === 'narrate') {
        r.vertelRegels += 1;
        r.vertelTekens += e.tekst.length;
        if (scene) scene.regels += 1;
        if (gevecht) gevecht.vertelRegels += 1;
        reeks.regels += 1;
        reeks.tekens += e.tekst.length;
        if (reeks.regels > r.langsteReeks.regels) r.langsteReeks = { ...reeks, scene: s.verhaal?.scene ?? s.sceneId };
        if (/\{naam:|undefined|\bnull\b|NaN/.test(e.tekst)) r.afwijkingen.push(`Tekst met een gat: "${e.tekst.slice(0, 80)}"`);
        verslag?.push(`  ${e.spreker ?? 'Verteller'}: ${e.tekst}`);
      }
      if (e.t === 'toast') {
        if (e.kop === 'Heroic Inspiration' && /mag de volgende/.test(e.tekst)) r.inspiratie += 1;
        if (/undefined|NaN/.test(e.tekst)) r.afwijkingen.push(`Melding met een gat: "${e.tekst}"`);
        verslag?.push(`  [melding] ${e.kop ? `${e.kop}: ` : ''}${e.tekst}`);
      }
      if (gevecht) {
        if (e.snel) gevecht.vijandMs += eventMs(e);
        if (e.t === 'down') gevecht.neer += 1;
        if (e.t === 'roll' && e.kind === 'aanval' && s.units.find(u => u.id === e.unitId)?.side === 'held') {
          gevecht.aanvallen += 1;
          const raak = e.outcome === 'raak' || e.outcome === 'kritiek';
          if (raak) gevecht.raak += 1;
          gevecht.mis[e.unitId] = raak ? 0 : (gevecht.mis[e.unitId] ?? 0) + 1;
          gevecht.misReeks = Math.max(gevecht.misReeks, gevecht.mis[e.unitId]);
        }
        if (vanHeld && (e.t === 'roll' || e.t === 'heal' || e.t === 'fire' || e.t === 'condition') && !e.snel) gevecht.deed[vanHeld] = true;
        if (e.t === 'phase') gevecht.gemisteBeurten += s.units.filter(u => u.side === 'held' && u.down).length;
      }
      if (verslag && e.t === 'roll' && !e.snel) verslag.push(`  [worp] ${e.label}: ${e.total}${e.vs ? ` tegen ${e.vs}` : ''}${e.outcome ? ` (${e.outcome})` : ''}`);
      if (verslag && e.t === 'phase') verslag.push(`  -- ronde ${e.round} --`);
      if (verslag && (e.t === 'down' || e.t === 'death')) verslag.push(`  [${e.t === 'down' ? 'neer' : 'verslagen'}] ${e.unitId}`);
    }
  };

  /** Stuurt een commando. Geeft false als de server het weigert. */
  const doe = (cmd: Command, vanHeld?: string): boolean => {
    try {
      const uit = applyCommand(s, cmd);
      s = uit.state;
      r.commandos += 1;
      wissel();
      verwerk(uit.events, uit.busyMs, vanHeld);
      controleer(cmd.t);
      for (const h of o.helden) for (const b of s.verhaal?.telefoon[h] ?? []) { post[h].set(b.n, b.tekst.length); if (b.groep) groepPost[h].add(b.n); }
      return true;
    } catch (e) {
      if (e instanceof GameError) {
        r.geweigerd.push({ fout: e.message, cmd: JSON.stringify({ ...cmd, token: undefined }), scene: s.verhaal?.scene ?? s.sceneId });
        return false;
      }
      r.afwijkingen.push(`Crash bij ${JSON.stringify({ ...cmd, token: undefined })} in ${s.verhaal?.scene ?? s.sceneId}: ${(e as Error).message}`);
      throw e;
    }
  };

  /** De gastheer tikt de verteltekst door: lezen (hardop) en tikken. */
  const lees = () => {
    for (let i = 0; i < 400; i++) {
      const wacht = ongelezen(s);
      if (!wacht.length) return;
      const regel = wacht[0];
      // Uittypen zit al in de schermtijd; de rest is uitlezen.
      tik(Math.max(0, (regel.tekst.length / leesTps()) * 1000 - eventMs(regel)) + KLIK_MS, 'lees');
      r.verderTikken += 1;
      if (!doe({ t: 'gelezen', token: gastheer() })) return;
    }
  };
  const actie = () => {
    reeks = { regels: 0, tekens: 0 };
  };

  const beginGevecht = () => {
    gevecht = {
      id: s.sceneId, helden: s.players.length, uitslag: 'onbeslist', rondes: 0, duurMs: 0, schermMs: 0, vijandMs: 0, beurten: 0, legeBeurten: 0,
      startZonderDoel: 0, neer: 0, gemisteBeurten: 0, eindNeer: 0, wachtMs: [], tussenMs: [], misReeks: 0, aanvallen: 0, raak: 0, vertelRegels: 0, levenOver: 0,
      begin: klok, laatste: {}, mis: {}, deed: {},
    };
    verslag?.push(`\n--- gevecht: ${getScene(s.sceneId).naam} (${s.units.filter(u => u.side === 'vijand').map(u => u.short).join(', ')}) ---`);
  };
  const eindeGevecht = () => {
    if (!gevecht) return;
    const g = gevecht;
    const hs = s.units.filter(u => u.side === 'held');
    g.uitslag = s.afloop?.result ?? 'onbeslist';
    g.rondes = s.round;
    g.duurMs = klok - g.begin;
    g.eindNeer = hs.filter(u => u.down).length;
    g.levenOver = hs.reduce((a, u) => a + Math.max(0, u.hp), 0) / Math.max(1, hs.reduce((a, u) => a + u.maxHp, 0));
    const { begin: _b, laatste: _l, mis: _m, deed: _d, ...rapport } = g;
    r.gevechten.push(rapport);
    verslag?.push(`--- ${g.uitslag} na ${g.rondes} rondes, ${Math.round(g.duurMs / 60000)} min ---`);
    gevecht = null;
  };

  // ------------------------------------------------------------ de avond
  try {
    const volgorde = [...o.helden];
    for (const h of volgorde) doe({ t: 'join', heroId: h, name: `Speler ${h}`, token: tok(h) });
    for (const h of volgorde) doe({ t: 'klaar', token: tok(h) });
    doe({ t: 'start', token: gastheer() });

    let stil = 0;
    for (let stap = 0; stap < 6000; stap++) {
      const st = s.verhaal!;
      if (st.klaar) {
        lees();
        r.klaar = true;
        break;
      }
      const voor = s.version;
      if (s.phase === 'gevecht') {
        if (!gevecht) {
          beginGevecht();
        }
        const g = gevecht!;
        const schermVoor = r.schermMs;
        lees();
        if (s.phase !== 'gevecht') { g.schermMs += r.schermMs - schermVoor; continue; }
        if (s.initWacht) {
          // Iedereen veegt tegelijk.
          tik(VEEG_MS + 1500, 'denk');
          for (const u of s.units.filter(x => x.side === 'held' && s.init?.[x.id] === undefined)) doe({ t: 'initiatief', token: tok(u.id), throw: { dx: 0, dy: -1, power: 0.5 } }, u.id);
          for (const h of o.helden) g.laatste[h] = klok;
          actie();
        } else if (s.activeHeroId) {
          const h = s.activeHeroId;
          const p = persona[h];
          const mem = nieuweBeurt(p, rand);
          g.beurten += 1;
          g.wachtMs.push(klok - (g.laatste[h] ?? g.begin));
          g.deed[h] = false;
          // Kan er meteen iets, of moet de speler eerst lopen?
          const me = s.units.find(u => u.id === h)!;
          const kanMeteen = getHeld(h).vaardigheden.map(getVaardigheid).some(v => v.doel === 'vijand' && !abilityBlock(s, me, v) && doelenVoor(s, me, v).some(d => !d.reden));
          if (!kanMeteen) g.startZonderDoel += 1;
          for (let z = 0; z < 16 && s.phase === 'gevecht' && s.activeHeroId === h; z++) {
            lees();
            if (s.phase !== 'gevecht' || s.activeHeroId !== h) break;
            const zet = gevechtZet(s, h, p, rand, mem);
            tik(zet.t === 'endTurn' ? 1500 : zet.t === 'move' ? p.denkMs * 0.8 : p.denkMs, 'denk');
            const schermNu = r.schermMs;
            const ok = doe({ ...zet, token: tok(h) } as Command, h);
            if (zet.t === 'endTurn' && ok) g.tussenMs.push(r.schermMs - schermNu);
            if (verslag && ok && zet.t !== 'endTurn') verslag.push(`  > ${h}: ${zet.t === 'move' ? `loopt naar ${zet.to.x},${zet.to.y}` : zet.t === 'ability' ? `${getVaardigheid(zet.abilityId).naam}${zet.targetId ? ` op ${zet.targetId}` : ''}` : zet.t}`);
            if (!ok) {
              // De server zei nee: de speler ziet een foutmelding en eindigt de beurt.
              if (zet.t === 'endTurn') break;
              doe({ t: 'endTurn', token: tok(h) }, h);
              break;
            }
          }
          if (!g.deed[h]) g.legeBeurten += 1;
          g.laatste[h] = klok;
          actie();
        }
        g.schermMs += r.schermMs - schermVoor;
      } else if (s.phase === 'afloop') {
        lees();
        eindeGevecht();
        tik(KLIK_MS + 3000, 'denk');
        doe({ t: 'verhaal', token: gastheer(), actie: { soort: 'verder' } });
        actie();
      } else {
        lees();
        const w = s.verhaal!.wacht;
        if (!w) {
          if (s.verhaal!.klaar) continue;
          if (s.phase === 'verhaal') r.afwijkingen.push(`Verhaal staat stil zonder vraag in ${s.verhaal!.scene}`);
          break;
        }
        if (w.t === 'verder') {
          tik(KLIK_MS, 'denk');
          if (s.verhaal!.klaar) continue;
          doe({ t: 'verhaal', token: gastheer(), actie: { soort: 'verder' } });
          continue;
        }
        const zetten = verhaalZetten(s, persona, rand);
        // Lezen en overleggen gaat samen: de traagste lezer telt, niet de som.
        const tekst = w.t === 'keuze' ? w.vraag.length + w.opties.reduce((a, x) => a + x.tekst.length + (x.uitleg?.length ?? 0), 0)
          : w.t === 'gesprek' ? w.antwoorden.reduce((a, x) => a + x.tekst.length, 0)
          : w.t === 'proef' ? w.vraag.length : w.t === 'raadsel' ? 400 : w.t === 'benoem' ? w.vraag.length + 60 : 0;
        const traagst = Math.min(...zetten.map(z => persona[z.held].leesTps), 17);
        tik((tekst / traagst) * 1000 + (w.t === 'raadsel' ? 25000 : w.t === 'keuze' && w.vorm === 'stemming' ? 8000 : w.t === 'proef' ? VEEG_MS : 3000), 'denk');
        if (verslag) verslag.push(`  ? ${w.t === 'keuze' ? `${w.vraag} [${w.vorm}: ${w.opties.map(x => x.tekst).join(' | ')}]` : w.t === 'proef' ? `Proef ${w.vaardigheid} DC ${w.dc}: ${w.vraag}` : w.t === 'gesprek' ? `Gesprek met ${w.met} [${w.antwoorden.map(x => x.tekst).join(' | ')}]` : w.t === 'benoem' ? w.vraag : 'Raadsel'}`);
        const foutenVoor = w.t === 'raadsel' ? w.fouten : 0;
        for (const z of zetten) {
          if (s.verhaal!.wacht !== w && JSON.stringify(s.verhaal!.wacht) !== JSON.stringify(w) && s.verhaal!.wacht?.t !== w.t) break;
          const ok = doe({ t: 'verhaal', token: tok(z.held), actie: z.actie }, z.held);
          if (!ok) continue;
          const i = r.inbreng[z.held];
          if (z.soort === 'keuze') (w.t === 'keuze' && w.vorm === 'stemming' ? i.stem++ : i.keuze++);
          else if (z.soort === 'proef') i.proef++;
          else if (z.soort === 'gesprek') i.gesprek++;
          else if (z.soort === 'benoem') i.benoem++;
          else if (z.soort === 'raadsel') i.ring++;
          if (verslag) verslag.push(`  > ${z.held}: ${JSON.stringify(z.actie).replace(/"throw":\{[^}]*\},?/, '')}`);
        }
        if (w.t === 'proef') {
          const na = s.events.filter(e => e.t === 'roll' && e.kind === 'proef').slice(-zetten.length);
          for (const e of na) if (e.t === 'roll') r.proeven.push({ vaardigheid: w.vaardigheid, dc: w.dc, gelukt: e.outcome === 'gelukt', groep: w.groep });
        }
        if (w.t === 'raadsel') {
          const nu = s.verhaal!.raadsels[w.id];
          if (nu && nu.fouten > foutenVoor) r.raadselFouten += nu.fouten - foutenVoor;
        }
        actie();
      }
      stil = s.version === voor ? stil + 1 : 0;
      if (stil > 5) {
        r.afwijkingen.push(`Geen voortgang in ${s.verhaal?.scene ?? s.sceneId} (fase ${s.phase}, wacht ${s.verhaal?.wacht?.t ?? 'niets'})`);
        break;
      }
    }
  } catch (e) {
    if (!(e instanceof GameError)) r.afwijkingen.push(`Gestopt: ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`);
  }
  if (gevecht) eindeGevecht();
  if (!r.klaar && !r.afwijkingen.length) r.afwijkingen.push(`Niet uitgespeeld: bleef in ${s.verhaal?.scene ?? s.sceneId}`);
  r.einde = s.verhaal?.einde;
  r.duurMs = klok;
  r.nachtklok = s.verhaal?.klok ?? 0;
  for (const h of o.helden) {
    r.berichten[h] = { n: post[h].size, tekens: [...post[h].values()].reduce((a, b) => a + b, 0), groep: groepPost[h].size };
  }
  return r;
}
