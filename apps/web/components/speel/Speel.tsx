'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { content, getHeld, getScene, getVaardigheid, type Vaardigheid } from '@embers/content';
import {
  abilityBlock,
  areaFor,
  distM,
  eventMs,
  doelenVoor,
  HERO_CORNERS,
  fmtM,
  hasSight,
  GELUID_STANDAARD,
  idx,
  inBounds,
  key,
  ongelezen,
  pathTo,
  reachable,
  terrainOf,
  unkey,
  type Cell,
  type GameEvent,
  type GameState,
  type Throw,
  type Unit,
} from '@embers/engine';
import { useRoom, type RoomHandle } from '@/lib/client/useRoom';
import { opslag } from '@/lib/client/opslag';
import { TOKEN_TEX } from '@/lib/client/tokens';
import { authHeader, useAccount } from '@/lib/client/auth';
import { Inloggen, KiesNaam } from '@/components/account/Inloggen';
import type { PublicState } from '@/lib/shared/net';
import { VerhaalTel } from './Verhaal';
import { Werp, vibrate } from './Werp';
import { useWakker } from '@/lib/client/wakker';
import { tafelSpeelt, useNow } from '@/lib/client/tafelTijd';
import { Geheim } from './Geheim';
import { HeldIntro, UitlegKnop } from './Uitleg';
import { GEVECHT_KEUZE, SCENE_KEUZE } from '@/lib/shared/scenes';
import { QuestBalk } from '../Quest';

type Mode =
  | { m: 'hand' }
  | { m: 'info'; v: Vaardigheid | 'lopen' }
  | { m: 'lopen' }
  | { m: 'doel'; v: Vaardigheid; targetId?: string }
  | { m: 'mik'; v: Vaardigheid; point?: Cell }
  | { m: 'blus'; v: Vaardigheid; point?: Cell }
  | { m: 'gooi'; v: Vaardigheid; targetId?: string; point?: Cell };

const CORNER_NL: Record<string, string> = {
  linksonder: 'linksonder: onderkant van het beeld, links',
  rechtsonder: 'rechtsonder: onderkant van het beeld, rechts',
  linksboven: 'linksboven: bovenkant van het beeld, links',
  rechtsboven: 'rechtsboven: bovenkant van het beeld, rechts',
};

type Mijn = { heroId: string; token: string };
const nieuwToken = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Helden op deze telefoon. Normaal één, solo meerdere: elke held heeft een eigen token,
 * dus de server ziet gewoon losse spelers.
 */
/** ?proef=1&held=bram&naam=Speler 1: telefoon in de proefstand */
function proefKeuze(): { held: string; naam: string } | null {
  if (typeof location === 'undefined') return null;
  const q = new URLSearchParams(location.search);
  const held = q.get('held');
  if (!q.get('proef') || !held || !content.helden.some(h => h.id === held)) return null;
  return { held, naam: q.get('naam') ?? getHeld(held).roepnaam };
}

function useHelden(code: string) {
  const k = `embers:${code}:helden`;
  const [mijn, setMijn] = useState<Mijn[]>([]);
  const [heroId, setHeroId] = useState<string | null>(null);
  const [nextToken, setNextToken] = useState('');
  useEffect(() => {
    let lijst: Mijn[] = [];
    try {
      lijst = JSON.parse(opslag.get(k) ?? '[]');
    } catch {
      lijst = [];
    }
    // Oude opslag (één held per telefoon)
    const oudT = opslag.get(`embers:${code}:token`), oudH = opslag.get(`embers:${code}:held`);
    if (!lijst.length && oudT && oudH) lijst = [{ heroId: oudH, token: oudT }];
    setMijn(lijst);
    setHeroId(lijst[0]?.heroId ?? null);
    setNextToken(nieuwToken());
  }, [code, k]);
  const save = (l: Mijn[]) => {
    opslag.set(k, JSON.stringify(l));
    setMijn(l);
  };
  const add = (h: string, token: string) => {
    save([...mijn.filter(m => m.heroId !== h), { heroId: h, token }]);
    setHeroId(h);
    setNextToken(nieuwToken());
  };
  const remove = (h: string) => {
    const l = mijn.filter(m => m.heroId !== h);
    save(l);
    setHeroId(l[0]?.heroId ?? null);
  };
  const keep = (ids: Set<string>) => {
    const l = mijn.filter(m => ids.has(m.heroId));
    if (l.length !== mijn.length) {
      save(l);
      if (!l.some(m => m.heroId === heroId)) setHeroId(l[0]?.heroId ?? null);
    }
  };
  /** Met accounts: helden van dit account op een ander toestel overnemen. */
  const sync = (lijst: Mijn[]) => {
    const nieuw = lijst.filter(l => !mijn.some(m => m.heroId === l.heroId));
    if (nieuw.length) {
      save([...mijn, ...nieuw]);
      if (!heroId) setHeroId(nieuw[0].heroId);
    }
  };
  const token = mijn.find(m => m.heroId === heroId)?.token ?? nextToken;
  return { mijn, heroId, setHeroId, token, nextToken, add, remove, keep, sync };
}

/** Portret bij een eenheid (helden en vijanden hebben een groot token). */
function portret(u: Unit): string {
  if (u.side === 'held') return `/tokens/${u.id}-groot.webp`;
  // Soorten zonder eigen beeld (de schutter is een skelet met een boog) lenen het beeld van hun verwant.
  const klein = TOKEN_TEX[u.defId] ?? `/tokens/${u.defId}.webp`;
  return klein.replace(/\.webp$/, '-groot.webp');
}

export default function Speel({ code }: { code: string }) {
  const account = useAccount();
  if (account.laden) return <div className="tel"><div className="tel-midden">Even laden...</div></div>;
  if (account.aan && !account.session) return <div className="tel"><Inloggen /></div>;
  if (account.aan && !account.naam) return <div className="tel"><KiesNaam /></div>;
  return <SpeelTafel code={code} uid={account.session?.user.id} naam={account.naam} />;
}

function SpeelTafel({ code, uid, naam }: { code: string; uid?: string; naam: string }) {
  // Het scherm blijft aan zolang je meespeelt: niet steeds ontgrendelen.
  useWakker();
  const helden = useHelden(code);
  const { token, heroId, setHeroId, mijn } = helden;
  const [erbij, setErbij] = useState(false);
  const [regieOpen, setRegieOpen] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string; bad?: boolean } | null>(null);
  const proefBezig = useRef(false);
  const proefPogingen = useRef(0);
  const heroRef = useRef<string | null>(null);
  heroRef.current = heroId;
  const mijnRef = useRef<string[]>([]);
  mijnRef.current = mijn.map(m => m.heroId);
  const [feed, setFeed] = useState<string[]>([]);

  const onEvents = useCallback((events: GameEvent[], st: PublicState) => {
    const me = heroRef.current;
    const meer = mijnRef.current;
    const lines: string[] = [];
    for (const e of events) {
      if (e.t === 'toast' && (!e.heroId || e.heroId === me)) {
        // Een melding over een worp (met kop) wacht tot het grote scherm die worp heeft laten zien.
        const na = e.kop ? events.slice(0, events.indexOf(e)).reduce((a, x) => a + eventMs(x), 0) : 0;
        const toon = () => setToast({ id: e.seq, text: e.kop ? `${e.kop}: ${e.tekst}` : e.tekst });
        if (na > 0) setTimeout(toon, na);
        else toon();
      }
      if (e.t === 'damage' && e.unitId && meer.includes(e.unitId)) vibrate(220);
      if (e.t === 'roll' && (e.unitId === me || e.targetId === me)) {
        const u = st.units.find(x => x.id === e.unitId);
        const kept = e.dice.filter(d => !d.dropped).map(d => d.value).join('+');
        const res = e.outcome ? ` ${outcomeNl(e.outcome)}` : '';
        lines.push(`${u?.short ?? ''}: ${e.label}. ${kept}${e.bonus ? ` ${e.bonus > 0 ? '+' : '-'} ${Math.abs(e.bonus)}` : ''} = ${e.total}${e.vs ? ` tegen ${e.vs}` : ''}.${res}`);
      }
      if (e.t === 'damage' && e.unitId === me) lines.push(`Je krijgt ${e.amount} schade.`);
      if (e.t === 'heal' && e.unitId === me) lines.push(`Je geneest ${e.amount} HP.`);
      if (e.t === 'narrate') lines.push(`${e.spreker ? `${e.spreker}: ` : ''}${e.tekst}`);
    }
    if (lines.length) setFeed(f => [...lines.reverse(), ...f].slice(0, 30));
  }, []);

  const room = useRoom(code, { onEvents });
  const { state, send } = room;

  // Na herladen: vergeet helden die de tafel niet (meer) kent; met accounts neem je je eigen helden mee
  useEffect(() => {
    if (!state) return;
    if (uid) helden.sync(state.players.filter(p => p.uid === uid).map(p => ({ heroId: p.heroId, token: `${uid}:${p.heroId}` })));
    // Een vrije held (na hervatten) hoort bij geen enkele telefoon meer: opnieuw kiezen.
    helden.keep(new Set(state.players.filter(p => !p.vrij).map(p => p.heroId)));
  }, [state, helden, uid]);

  // Solo: spring naar de held die nu aan de beurt is
  const actief = state?.activeHeroId;
  useEffect(() => {
    if (actief && mijn.some(m => m.heroId === actief)) setHeroId(actief);
  }, [actief, mijn, setHeroId]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(x => (x?.id === toast.id ? null : x)), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const act = useCallback(async (cmd: Parameters<typeof send>[0]) => {
    const r = await send(cmd);
    if (!r.ok) {
      setToast({ id: Date.now(), text: r.error ?? 'Dat ging niet.', bad: true });
      vibrate(60);
    }
    return r.ok;
  }, [send]);

  if (room.error && !state) {
    const weg = /bestaat niet/.test(room.error);
    return (
      <div className="tel">
        <div className="tel-midden tel-fout">
          <h2>{weg ? 'Tafel niet gevonden' : 'Geen verbinding'}</h2>
          <p>{weg ? `Er is geen tafel met code ${code}. Controleer de vier letters.` : 'De tafel is even niet te bereiken.'}</p>
          <a className="keuze-knop" href={`/?code=${encodeURIComponent(code)}`}>Code wijzigen</a>
          {!weg && <button className="link" onClick={() => location.reload()}>Opnieuw verbinden</button>}
        </div>
      </div>
    );
  }
  if (!state || !token) return <div className="tel"><div className="tel-midden">Verbinden met tafel {code}...</div></div>;

  const me = heroId ? state.players.find(p => p.heroId === heroId) : undefined;
  const hostHeld = mijn.find(m => state.players.find(p => p.heroId === m.heroId)?.host);
  const isHost = !!hostHeld;
  const hostToken = hostHeld?.token ?? token;
  const kies = async (h: string, name: string) => {
    const t = uid ? `${uid}:${h}` : helden.nextToken;
    // Wie de tafel maakte of hervatte heeft een gastheersleutel op deze telefoon.
    let gastheer: string | undefined;
    try {
      gastheer = opslag.get(`embers:gastheer:${code}`) ?? undefined;
    } catch {
      /* geen opslag */
    }
    if (await act({ t: 'join', heroId: h, name: uid ? naam : name, token: t, ...(gastheer ? { gastheer } : {}) })) {
      helden.add(h, t);
      setErbij(false);
    }
  };

  // Proefstand (/proef): deze telefoon kiest zelf de held uit de url.
  const proefHeld = proefKeuze();
  // Hooguit drie pogingen, met een pauze ertussen: een mislukte join mag niet blijven herhalen.
  if (proefHeld && !me && state.phase === 'lobby' && !state.players.some(p => p.heroId === proefHeld.held) && !proefBezig.current && proefPogingen.current < 3) {
    proefBezig.current = true;
    proefPogingen.current++;
    void kies(proefHeld.held, proefHeld.naam).finally(() => setTimeout(() => { proefBezig.current = false; }, 2000));
  }

  return (
    <div className="tel">
      {toast && <div key={toast.id} className={`tel-toast ${toast.bad ? 'slecht' : ''}`}>{toast.text}</div>}
      {!room.connected && <div className="tel-verbinding">Verbinding herstellen...</div>}
      {mijn.length > 1 && me && (
        <div className="solo-wissel">
          {mijn.map(m => (
            <button key={m.heroId} className={m.heroId === heroId ? 'actief' : ''} onClick={() => setHeroId(m.heroId)}>
              <img src={`/tokens/${m.heroId}.webp`} alt="" />
              {getHeld(m.heroId).roepnaam}
            </button>
          ))}
        </div>
      )}
      {state.gestopt ? (
        <div className="tel-midden opgeslagen-tel">
          <img className="opgeslagen-logo" src="/ui/logo.webp" alt="Embers of the March" />
          <h2>De avond is opgeslagen</h2>
          <p>Tot de volgende keer! De gastheer kiest dan <b>Verder spelen</b> en jij neemt je held weer op.</p>
          <a className="keuze-knop" href="/">Naar de startpagina</a>
        </div>
      ) : !me || erbij ? (
        <Kiezen state={state} onPick={kies} terug={erbij ? () => setErbij(false) : undefined} naamVast={uid ? naam : undefined} />
      ) : state.phase === 'lobby' ? (
        <Wachten
          state={state} heroId={me.heroId} token={token} isHost={isHost} corner={me.corner}
          onStart={() => act({ t: 'start', token: hostToken })}
          onScherm={() => act({ t: 'regie', token: hostToken, actie: 'scherm' })}
          onLeave={async () => { if (await act({ t: 'leave', token })) helden.remove(me.heroId); }}
          onErbij={state.players.length < 4 ? () => setErbij(true) : undefined}
          klaar={!!me.klaar} onKlaar={k => act({ t: 'klaar', token, klaar: k })}
        />
      ) : (
        <>
        {state.players.some(p => p.vrij) && (
          <div className="terug-balk">
            <span>Wacht op: {state.players.filter(p => p.vrij).map(p => getHeld(p.heroId).roepnaam).join(', ')}</span>
            <button className="keuze-knop" onClick={() => setErbij(true)}>Speel er een bij</button>
          </div>
        )}
        <VerderBalk state={state} isHost={isHost} tafel={room.tafel} onVerder={alles => act({ t: 'gelezen', token: hostToken, alles })} />
        {state.phase === 'verhaal' && state.verhaal ? (
          <VerhaalTel state={state} heroId={me.heroId} token={token} hostToken={hostToken} isHost={isHost} act={act} onRegie={() => setRegieOpen(true)} busyUntil={room.busyUntil} tafel={room.tafel} />
        ) : (
          <Gevecht state={state} heroId={me.heroId} token={token} hostToken={hostToken} act={act} busyUntil={room.busyUntil} tafel={room.tafel} sendCursor={room.sendCursor} feed={feed} isHost={isHost} />
        )}
        {regieOpen && (
          <Regie onClose={() => setRegieOpen(false)}>
            <RegieKnop label="Sla deze stap over" onClick={() => { setRegieOpen(false); void act({ t: 'regie', token: hostToken, actie: 'overslaan' }); }} />
            <p className="regie-uitleg">Hangt het verhaal? Dit kiest, gooit of beslist voor de groep en gaat door.</p>
            <RegieKnop label="Sla op en stop" onClick={() => { setRegieOpen(false); void act({ t: 'regie', token: hostToken, actie: 'opslaan' }); }} />
            <label className="stem-schakel">
              <input type="checkbox" checked={state.settings.stem} onChange={() => act({ t: 'regie', token: hostToken, actie: 'stem' })} />
              Brabbelstemmen op het grote scherm
            </label>
            <VolumeRij label="Muziek" waarde={state.settings.muziek ?? GELUID_STANDAARD.muziek} onMin={() => act({ t: 'regie', token: hostToken, actie: 'muziek-' })} onPlus={() => act({ t: 'regie', token: hostToken, actie: 'muziek+' })} />
            <VolumeRij label="Effecten" waarde={state.settings.effecten ?? GELUID_STANDAARD.effecten} onMin={() => act({ t: 'regie', token: hostToken, actie: 'effecten-' })} onPlus={() => act({ t: 'regie', token: hostToken, actie: 'effecten+' })} />
            <GeluidStatus tafel={room.tafel} />
            <SchermKeuze tv={state.settings.scherm === 'tv'} onScherm={() => act({ t: 'regie', token: hostToken, actie: 'scherm' })} />
            <Casten aan={!!state.settings.casten} onWissel={() => act({ t: 'regie', token: hostToken, actie: 'casten' })} onTest={() => room.sendCursor({ heroId: '@gastheer', mode: 'geluidtest', x: 0, y: 0 })} />
            <SceneKiezer onKies={actie => { setRegieOpen(false); void act({ t: 'regie', token: hostToken, actie }); }} />
            <RegieKnop label="Terug naar de lobby" onClick={() => { setRegieOpen(false); void act({ t: 'regie', token: hostToken, actie: 'lobby' }); }} />
          </Regie>
        )}
        </>
      )}
    </div>
  );
}

/**
 * Verteltekst wacht op de gastheer. Die krijgt een grote knop Verder; de anderen lezen mee op het grote scherm.
 */
function VerderBalk({ state, isHost, tafel, onVerder }: { state: PublicState; isHost: boolean; tafel: RoomHandle['tafel']; onVerder: (alles: boolean) => Promise<boolean> }) {
  const wacht = ongelezen(state);
  const [bezig, setBezig] = useState(false);
  const nu = wacht[0];
  // Wanneer zag deze telefoon de regel voor het eerst (voor als de tafel niets laat horen).
  const [eerst, setEerst] = useState<{ seq: number; op: number } | null>(null);
  useEffect(() => {
    if (nu && eerst?.seq !== nu.seq) setEerst({ seq: nu.seq, op: performance.now() });
  }, [nu, eerst?.seq]);
  const klok = useNow(!!nu);
  if (!nu || state.phase === 'lobby') return null;
  // Verder pas als de tv de regel helemaal toont. Hoort de telefoon niets van de tafel, dan na een ruime wachttijd.
  const tafelLeeft = !!tafel && klok - tafel.op < 5000;
  const reserve = eerst?.seq === nu.seq ? klok - eerst.op > Math.max(6000, eventMs(nu) + 4000) : false;
  // Noodrem: het grote scherm leeft, speelt niets af en toont de regel toch niet. Dan mag de gastheer
  // na een ruime wachttijd verder; een avond mag nooit vastlopen op één regel.
  const noodrem = eerst?.seq === nu.seq && !tafel?.bezig && klok - eerst.op > Math.max(12000, eventMs(nu) + 8000);
  const klaar = tafelLeeft ? tafel!.getoond >= nu.seq || noodrem : reserve;
  // Het scherm speelt nog een aanval of worp af en is nog niet aan deze regel toe: dan valt er niets te lezen.
  const nogSpelen = !klaar && tafelLeeft && tafel!.bezig && tafel!.toont !== undefined && tafel!.toont < nu.seq;
  const klik = async (alles: boolean) => {
    if (bezig || !klaar) return;
    setBezig(true);
    try {
      await onVerder(alles);
    } finally {
      setBezig(false);
    }
  };
  return (
    <div className="verder-balk" role="status">
      <p className="vb-regel">{nogSpelen ? 'Kijk naar het grote scherm.' : <>{nu.spreker ? <><b>{nu.spreker}</b> spreekt.</> : 'De verteller spreekt.'} Lees mee op het grote scherm.</>}</p>
      {isHost ? (
        <div className="vb-knoppen">
          <button className="groot verder-knop" onClick={() => void klik(false)} disabled={bezig || !klaar}>{klaar ? 'Verder ▶' : nogSpelen ? 'Het scherm speelt nog...' : 'Even lezen...'}</button>
          {wacht.length > 2 && klaar && <button className="link" onClick={() => void klik(true)} disabled={bezig}>Sla alle {wacht.length} over</button>}
        </div>
      ) : (
        <p className="vb-wacht">{state.players.find(p => p.host)?.name ?? 'De gastheer'} klikt verder.</p>
      )}
    </div>
  );
}

function outcomeNl(o: string) {
  return o === 'kritiek' ? 'Voltreffer!' : o === 'raak' ? 'Raak!' : o === 'mis' ? 'Mis.' : o === 'blunder' ? 'Flater.' : o === 'gered' ? 'Saving throw gehaald.' : o === 'mislukt' ? 'Saving throw mislukt.' : '';
}

// ------------------------------------------------------------------ held kiezen

function Kiezen({ state, onPick, terug: terugKnop, naamVast }: { state: PublicState; onPick: (heroId: string, name: string) => void; terug?: () => void; naamVast?: string }) {
  const [name, setName] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => setName(opslag.get('embers:naam') ?? ''), []);
  // Na hervatten midden in het avontuur: alleen de wachtende helden zijn te kiezen.
  const terug = state.phase !== 'lobby' && state.players.some(p => p.vrij);
  if (state.phase !== 'lobby' && !terug) {
    return <div className="tel-midden"><h2>Het avontuur is al begonnen</h2><p>Vraag de gastheer om terug te gaan naar de lobby als je nog mee wilt doen.</p></div>;
  }
  return (
    <div className="kiezen">
      <h1>{terug ? 'Neem je held terug' : terugKnop ? 'Kies nog een held' : 'Kies je held'}</h1>
      {terug && <p className="sub">Jullie gaan verder waar je was gebleven.</p>}
      {terugKnop && <p className="sub">Solo of met minder spelers: deze telefoon speelt dan meerdere helden.</p>}
      {naamVast ? <p className="sub">Je speelt als <b>{naamVast}</b>.</p> : (
      <label className="naam">
        Jouw naam
        <input value={name} maxLength={20} onChange={e => { setName(e.target.value); opslag.set('embers:naam', e.target.value); }} placeholder="Bijvoorbeeld Scott" />
      </label>
      )}
      {content.helden.filter(h => !terug || state.players.some(p => p.heroId === h.id && p.vrij)).map(h => {
        const speler = state.players.find(p => p.heroId === h.id);
        const taken = speler?.vrij ? undefined : speler;
        return (
          <div key={h.id} className={`heldkaart ${taken ? 'bezet' : ''} ${open === h.id ? 'open' : ''}`} style={{ ['--kleur' as string]: h.kleur }}>
            <button
              className="heldkaart-kop"
              disabled={!!taken}
              onClick={e => {
                const kaart = e.currentTarget.parentElement;
                setOpen(open === h.id ? null : h.id);
                // De knop "Speel als" valt anders onder de rand van het scherm.
                if (open !== h.id) setTimeout(() => kaart?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
              }}
            >
              <span className="ring"><img src={`/tokens/${h.id}-groot.webp`} alt="" /></span>
              <span>
                <b>{h.naam}</b>
                <small>{h.klasse}, {h.volk.toLowerCase()}</small>
                <small>{taken ? `Gekozen door ${taken.name}` : speler?.vrij ? `Was van ${speler.name}` : h.rol}</small>
              </span>
            </button>
            {open === h.id && !taken && (
              <div className="heldkaart-meer">
                <p>{h.achtergrond}</p>
                <p><i>{h.speelstijl}</i></p>
                <div className="stats3"><span><b>{h.leven}</b>HP</span><span><b>{h.pantser}</b>AC</span><span><b>{h.snelheid} m</b>Speed</span></div>
                <button className="groot" onClick={() => onPick(h.id, name)}>{speler?.vrij ? `Neem ${h.roepnaam} terug` : `Speel als ${h.roepnaam}`}</button>
              </div>
            )}
          </div>
        );
      })}
      {terugKnop && <button className="link" onClick={terugKnop}>Terug</button>}
    </div>
  );
}

function Wachten({ state, heroId, token, isHost, onStart, onScherm, onLeave, onErbij, corner, klaar, onKlaar }: { state: PublicState; heroId: string; token: string; isHost: boolean; onStart: () => void; onScherm: () => void; onLeave: () => void; onErbij?: () => void; corner: string; klaar: boolean; onKlaar: (k: boolean) => void }) {
  const h = getHeld(heroId);
  const tv = state.settings.scherm === 'tv';
  if (!klaar) return <div className="wachten"><HeldIntro key={heroId} heroId={heroId} code={state.code} token={token} onKlaar={() => onKlaar(true)} /></div>;
  const nogNiet = state.players.filter(p => !p.klaar).map(p => getHeld(p.heroId).roepnaam);
  return (
    <div className="wachten">
      <UitlegKnop />
      {!tv && <TafelPlan state={state} heroId={heroId} />}
      <div className="wachten-held">
        <span className="ring"><img className="wachten-portret" src={`/tokens/${h.id}-groot.webp`} alt="" /></span>
        <div>
          <h1>{h.roepnaam}</h1>
          <p className="sub">{h.klasse}, {h.rol.toLowerCase()}</p>
        </div>
      </div>
      {tv
        ? <p className="plek">Ga lekker zitten en kijk naar de tv. Daar staat jouw held onderin.</p>
        : <p className="plek">Ga zitten op de hoek <b>{CORNER_NL[corner] ?? corner}</b>. Daar staat jouw naam op de tafel.</p>}
      <Geheim key={heroId} code={state.code} token={token} />
      <p className="spelers">Aan tafel: {state.players.map(p => { const r = getHeld(p.heroId).roepnaam; return !p.name || p.name === r ? r : `${p.name} (${r})`; }).join(', ')}</p>
      {nogNiet.length > 0 && <p className="wacht-tekst">Nog aan het lezen: {nogNiet.join(', ')}</p>}
      {isHost ? (
        <button className="groot start" onClick={onStart}>Start het avontuur</button>
      ) : (
        <p className="wacht-tekst">Wachten tot de gastheer start...</p>
      )}
      <details className="wachten-meer">
        <summary>{isHost ? 'Scherm en andere opties' : 'Andere opties'}</summary>
        {isHost && <SchermKeuze tv={tv} onScherm={onScherm} />}
        {onErbij && <button className="keuze-knop" onClick={onErbij}>Nog een held spelen (solo)</button>}
        <button className="link" onClick={() => onKlaar(false)}>Lees je held nog eens</button>
        <button className="link" onClick={onLeave}>Andere held kiezen</button>
      </details>
    </div>
  );
}

/** Gastheer kiest waar het grote scherm staat: beamer plat boven tafel, of een tv rechtop. */
/** Volume van muziek of effecten op het grote scherm, in stappen van 20%. 0 = uit. */
function VolumeRij({ label, waarde, onMin, onPlus }: { label: string; waarde: number; onMin: () => void; onPlus: () => void }) {
  return (
    <div className="volume-rij">
      <span>{label} op het grote scherm</span>
      <button className="keuze-knop" onClick={onMin} disabled={waarde <= 0} aria-label={`${label} zachter`}>−</button>
      <b>{waarde <= 0 ? 'Uit' : `${waarde}%`}</b>
      <button className="keuze-knop" onClick={onPlus} disabled={waarde >= 100} aria-label={`${label} harder`}>+</button>
    </div>
  );
}

/** Laat de gastheer zien of het grote scherm al geluid geeft. Browsers willen daar eerst één klik of toets. */
function GeluidStatus({ tafel }: { tafel: RoomHandle['tafel'] }) {
  const leeft = !!tafel && performance.now() - tafel.op < 6000;
  if (!leeft || tafel!.geluid === undefined) return null;
  return tafel!.geluid
    ? <p className="geluid-status aan">Geluid op het grote scherm staat aan.</p>
    : <p className="geluid-status">Het grote scherm geeft nog geen geluid. De browser wil daar eerst één klik of toets: klik één keer in dat venster.</p>;
}

/** Casten naar een Chromecast: lichter beeld op het grote scherm, korte uitleg en een geluidstest. */
function Casten({ aan, onWissel, onTest }: { aan: boolean; onWissel: () => void; onTest: () => void }) {
  const [uitleg, setUitleg] = useState(false);
  return (
    <div className="casten-blok">
      <label className="stem-schakel">
        <input type="checkbox" checked={aan} onChange={onWissel} />
        Ik cast naar een Chromecast (lichter beeld)
      </label>
      <div className="casten-knoppen">
        <button className="keuze-knop" onClick={() => setUitleg(u => !u)}>{uitleg ? 'Verberg' : 'Hoe cast ik?'}</button>
        <button className="keuze-knop" onClick={onTest}>Test geluid</button>
      </div>
      {uitleg && (
        <ol className="casten-uitleg">
          <li>Open het grote scherm in Chrome op je laptop.</li>
          <li>Menu ⋮ › Casten › Bronnen › <b>Tabblad casten</b>, kies je Chromecast.</li>
          <li>Zet het vinkje hierboven aan en druk op de laptop op <b>F</b> voor volledig scherm.</li>
          <li>Tik op Test geluid. Hoor je niets op de tv? Klik één keer in het tabblad op de laptop.</li>
        </ol>
      )}
    </div>
  );
}

function SchermKeuze({ tv, onScherm }: { tv: boolean; onScherm: () => void }) {
  return (
    <div className="scherm-keuze" role="radiogroup" aria-label="Groot scherm">
      <span>Groot scherm</span>
      <button role="radio" aria-checked={!tv} className={`keuze-knop ${!tv ? 'gekozen' : ''}`} onClick={() => tv && onScherm()}>{!tv ? '✓ ' : ''}Beamer</button>
      <button role="radio" aria-checked={tv} className={`keuze-knop ${tv ? 'gekozen' : ''}`} onClick={() => !tv && onScherm()}>{tv ? '✓ ' : ''}Tv</button>
    </div>
  );
}

/** Klein tafelplan: vier stoelen, de jouwe gemarkeerd. Bezette stoel uit de spelers, vrije uit de engine. */
function TafelPlan({ state, heroId }: { state: PublicState; heroId: string }) {
  const hoeken = ['linksboven', 'rechtsboven', 'linksonder', 'rechtsonder'];
  return (
    <div className="tafelplan" role="img" aria-label={`Tafelplan. ${state.players.length} van 4 helden gekozen.`}>
      <span className="tafelplan-blad">tafel</span>
      {hoeken.map(c => {
        const p = state.players.find(x => x.corner === c);
        const hid = p?.heroId ?? Object.entries(HERO_CORNERS).find(([, h]) => h === c)?.[0] ?? '';
        const held = hid ? getHeld(hid) : null;
        return (
          <span key={c} className={`tafelplan-stoel ${c} ${hid === heroId ? 'jij' : ''} ${p ? 'bezet' : ''}`}>
            {held?.roepnaam}{hid === heroId ? ' (jij)' : p ? '' : ' · vrij'}
          </span>
        );
      })}
    </div>
  );
}


// ------------------------------------------------------------------ gevecht

function Gevecht(props: {
  state: PublicState;
  heroId: string;
  token: string;
  hostToken: string;
  act: (cmd: Parameters<ReturnType<typeof useRoom>['send']>[0]) => Promise<boolean>;
  busyUntil: number;
  tafel: RoomHandle['tafel'];
  sendCursor: ReturnType<typeof useRoom>['sendCursor'];
  feed: string[];
  isHost: boolean;
}) {
  const { state, heroId, token, hostToken, act, sendCursor } = props;
  const gs = state as GameState;
  const me = state.units.find(u => u.id === heroId);
  const [mode, setMode] = useState<Mode>({ m: 'hand' });
  // Een nieuw scherm (doel kiezen, lopen, gooien) begint bovenaan, niet waar de kaartenlijst stond.
  const middenRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mode.m !== 'hand' && mode.m !== 'info') middenRef.current?.scrollTo({ top: 0 });
  }, [mode.m]);
  const [tab, setTab] = useState<'acties' | 'held'>('acties');
  const [regie, setRegie] = useState(false);
  const [splash, setSplash] = useState(0);
  const [eindVraag, setEindVraag] = useState(false);
  const [bezig, setBezig] = useState(false);
  const tafelBezig = tafelSpeelt(props.tafel);
  const busy = props.busyUntil > performance.now() || tafelBezig;
  // De klok tikt alleen om opnieuw te tekenen; `busy` zelf komt van de echte tijd (zie useTafelBezig).
  useNow(busy);
  // Nooit voor op de tv: wacht op de geschatte animatietijd én op het seintje van de tafel zelf.
  const waiting = busy || ongelezen(state).length > 0;
  // Eigen HP pas aanpassen als de tafel de klap heeft laten zien.
  const hpNu = me?.hp ?? 0;
  const hpGezien = useRef(hpNu);
  if (!waiting) hpGezien.current = hpNu;
  const toonHp = waiting ? hpGezien.current : hpNu;
  const beurt = beurtStatus(state, heroId, waiting);
  const kanNu = beurt.kan;

  // "Jouw beurt" één keer per beurt, pas als de tafel klaar is met animeren.
  const beurtSleutel = state.activeHeroId === heroId ? `${state.sceneId}:${state.round}:${state.beurt ?? 0}:${heroId}` : '';
  const gesplasht = useRef('');
  useEffect(() => {
    if (!beurtSleutel || !kanNu || gesplasht.current === beurtSleutel) return;
    gesplasht.current = beurtSleutel;
    vibrate([90, 60, 90]);
    setSplash(Date.now());
  }, [beurtSleutel, kanNu]);
  useEffect(() => {
    if (!splash) return;
    const t = setTimeout(() => setSplash(0), 1600);
    return () => clearTimeout(t);
  }, [splash]);

  // Beurt kwijt (andere held, nieuwe ronde, herstart): open keuzes sluiten, niets ouds meer versturen.
  const sleutel = `${heroId}:${state.round}:${state.side}:${state.phase}:${state.activeHeroId ?? ''}`;
  useEffect(() => {
    setMode(m => (m.m === 'hand' || m.m === 'info' ? m : { m: 'hand' }));
    setEindVraag(false);
  }, [sleutel]);
  useEffect(() => {
    if (!kanNu) setMode(m => (m.m === 'hand' || m.m === 'info' ? m : { m: 'hand' }));
  }, [kanNu]);
  useEffect(() => {
    if (mode.m !== 'lopen' && mode.m !== 'mik' && mode.m !== 'doel' && mode.m !== 'blus') sendCursor({ heroId, mode: 'none', x: 0, y: 0 });
  }, [mode, heroId, sendCursor]);

  if (!me) return <div className="tel-midden">Je held doet niet mee in deze scène.</div>;
  const held = getHeld(heroId);

  // De afloop pas tonen als het grote scherm het gevecht helemaal heeft laten zien: geen spoiler op de telefoon.
  if (state.phase === 'afloop' && state.afloop && !waiting) {
    return (
      <div className="afloop-tel">
        <h1>{state.afloop.result === 'gewonnen' ? 'Overwinning!' : 'Verslagen'}</h1>
        {state.afloop.tekst.map((t, i) => <p key={i}>{t.spreker && <b>{t.spreker}: </b>}{t.tekst}</p>)}
        <Geheim key={heroId} code={state.code} token={token} />
 {props.isHost && state.verhaal && (
          <button className="groot afloop-verder" onClick={() => act({ t: 'verhaal', token: hostToken, actie: { soort: 'verder' } })}>Verder met het verhaal</button>
        )}
        {!props.isHost && state.verhaal && <p className="afloop-wacht">{state.players.find(p => p.host)?.name ?? 'De gastheer'} gaat verder met het verhaal.</p>}
        {props.isHost && (() => {
          const knoppen = (
            <div className="regie-knoppen">
              <RegieKnop label="Speel het gevecht opnieuw" onClick={() => act({ t: 'regie', token: hostToken, actie: 'herstart' })} />
              <RegieKnop label="Terug naar de lobby" onClick={() => act({ t: 'regie', token: hostToken, actie: 'lobby' })} />
              <SceneKiezer onKies={actie => { setRegie(false); void act({ t: 'regie', token: hostToken, actie }); }} />
              <RegieKnop label="Sla op en stop" onClick={() => act({ t: 'regie', token: hostToken, actie: 'opslaan' })} />
            </div>
          );
          // Gewonnen, midden in het verhaal: er is één logische stap, verder. De rest zit een tik dieper.
          return state.verhaal && state.afloop.result === 'gewonnen' ? <details className="wachten-meer afloop-meer"><summary>Andere opties</summary>{knoppen}</details> : knoppen;
        })()}
      </div>
    );
  }

  // Begin van het gevecht: iedereen gooit Initiative.
  if (state.phase === 'gevecht' && state.initWacht) {
    const gegooid = state.init?.[heroId] !== undefined;
    const nog = state.units.filter(u => u.side === 'held' && state.init?.[u.id] === undefined);
    return (
      <div className="gevecht init-tel" style={{ ['--kleur' as string]: me.color }}>
        <header className="kop2">
          <span className="kop2-portret"><img src={`/tokens/${heroId}-groot.webp`} alt="" /></span>
          <div className="kop2-tekst"><div className="kop2-rij"><b>{held.roepnaam}</b><span className="kop2-pantser">AC {me.ac}</span></div></div>
          <UitlegKnop />
        {props.isHost && <button className="regie-knop" onClick={() => setRegie(true)} aria-label="Regie" aria-haspopup="dialog">⚙</button>}
        </header>
        {!gegooid && !ongelezen(state).length ? (
          <Werp titel={`Initiative: gooi de d20 (${bonusTekst(initBonusVan(heroId))})`} die={20} color={me.color} onThrow={thr => act({ t: 'initiatief', token, throw: thr })} />
        ) : (
          <div className="init-wacht">
            <h2>{gegooid ? `Initiative ${state.init![heroId]}` : 'Kijk naar het grote scherm'}</h2>
            <p>{nog.length ? `Wacht op ${nog.map(u => u.short).join(', ')}.` : 'De volgorde komt op het grote scherm.'}</p>
          </div>
        )}
        {regie && (
          <Regie onClose={() => setRegie(false)}>
            <RegieKnop label="Gooi voor wie nog niet gooide" onClick={() => { setRegie(false); void act({ t: 'regie', token: hostToken, actie: 'initiatief' }); }} />
            <p className="regie-uitleg">Handig als iemand even weg is. Het spel gooit dan voor die held.</p>
          </Regie>
        )}
      </div>
    );
  }

  const myTurnPossible = kanNu;
  const pct = Math.max(0, (100 * toonHp) / me.maxHp);
  /** Eén opdracht tegelijk: een tweede tik doet niets tot de eerste terug is. */
  const verstuur = async (cmd: Parameters<typeof act>[0]) => {
    if (bezig) return false;
    setBezig(true);
    try {
      return await act(cmd);
    } finally {
      setBezig(false);
    }
  };
  const actieOver = me.turn.action > 0;
  const eindig = () => {
    if (actieOver && !eindVraag) return setEindVraag(true);
    setEindVraag(false);
    void verstuur({ t: 'endTurn', token });
  };

  return (
    <div className={`gevecht ${myTurnPossible ? 'mijn-beurt' : ''}`} style={{ ['--kleur' as string]: me.color }}>
      {splash !== 0 && (
        <div key={splash} className="beurt-splash" aria-hidden>
          <div>
            <img src={`/tokens/${heroId}-groot.webp`} alt="" />
            <b>Jouw beurt!</b>
          </div>
        </div>
      )}
      <header className="kop2">
        <span className="kop2-portret"><img src={`/tokens/${heroId}-groot.webp`} alt="" /></span>
        <div className="kop2-tekst">
          <div className="kop2-rij">
            <b>{held.roepnaam}{!waiting && state.inspiratie?.includes(heroId) && <i className="insp" title="Heroic Inspiration" aria-label="Heroic Inspiration" />}</b>
            <span className="kop2-pantser" aria-label={`Armor Class ${me.ac}`}>AC {me.ac}</span>
            {Object.keys(me.maxSlots).length > 0 && <span className="slots-label">Spell slots</span>}
            {Object.entries(me.maxSlots).map(([lvl, max]) => (
              <span key={lvl} className="slots" aria-label={`Level ${lvl} spell slots: ${me.slots[lvl] ?? 0} van ${max}`}>{Array.from({ length: max }, (_, i) => <i key={i} className={`orb l${lvl} ${i < (me.slots[lvl] ?? 0) ? '' : 'uit'}`} />)}</span>
            ))}
          </div>
          <div className="kop2-hp" role="meter" aria-valuemin={0} aria-valuemax={me.maxHp} aria-valuenow={toonHp} aria-label="Hit Points"><i className={pct > 50 ? 'ruim' : pct > 25 ? 'krap' : 'laag'} style={{ width: `${pct}%` }} /><span>{toonHp}/{me.maxHp} HP</span></div>
        </div>
        <UitlegKnop />
        {props.isHost && <button className="regie-knop" onClick={() => setRegie(true)} aria-label="Regie" aria-haspopup="dialog">⚙</button>}
      </header>

      <QuestBalk state={state} />

      <div className={`status2 ${beurt.kan ? 'aan' : ''}`} role="status" aria-live="polite">
        <span>{beurt.tekst}</span>
        {beurt.kan && (
          <span className="middelen2">
            <span className={me.turn.move > 0 ? '' : 'op'}>Move {fmtM(me.turn.move)}</span>
            <span className={me.turn.action > 0 ? '' : 'op'}>Action {me.turn.action}</span>
            <span className={me.turn.bonus > 0 ? '' : 'op'}>Bonus {me.turn.bonus}</span>
          </span>
        )}
      </div>

      <nav className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'acties'} className={tab === 'acties' ? 'aan' : ''} onClick={() => setTab('acties')}>Acties</button>
        <button role="tab" aria-selected={tab === 'held'} className={tab === 'held' ? 'aan' : ''} onClick={() => setTab('held')}>Held</button>
      </nav>

      <div className="midden" ref={middenRef}>
        {tab === 'held' && (
          <div className="heldinfo">
            <p><b>{held.naam}</b>, {held.klasse}. AC {me.ac}, Speed {me.speed} m.</p>
            <p>{held.achtergrond}</p>
            <p><i>{held.speelstijl}</i></p>
            <Geheim key={heroId} code={state.code} token={token} />
            <h3>Doelen in deze scène</h3>
            <ul>{getScene(state.sceneId).doelen.map(d => <li key={d.id}>{d.tekst}</li>)}</ul>
          </div>
        )}
        {tab === 'acties' && (
          <div className="acties">
            {waiting && <div className="kijk">Kijk naar het grote scherm</div>}
            {!waiting && (
              <Acties
                gs={gs}
                me={me}
                mode={mode}
                setMode={setMode}
                canAct={myTurnPossible}
                block={beurt.kan ? null : beurt.kort}
                flip={state.settings.scherm !== 'tv' && /boven/.test(state.players.find(p => p.heroId === heroId)?.corner ?? '')}
                onCursor={(m, x, y, abilityId) => sendCursor({ heroId, mode: m, x, y, abilityId })}
                send={async (cmd) => {
                  const ok = await verstuur({ ...cmd, token } as Parameters<typeof act>[0]);
                  if (ok) setMode({ m: 'hand' });
                  return ok;
                }}
              />
            )}
          </div>
        )}
      </div>

      {myTurnPossible && !waiting && (mode.m === 'hand' || mode.m === 'info') && tab === 'acties' && (
        <div className="onder">
          {eindVraag ? (
            <div className="eind-vraag" role="alertdialog" aria-label="Beurt eindigen?">
              <p>Je hebt nog een Action over.</p>
              <div className="modus-knoppen">
                <button onClick={() => setEindVraag(false)} autoFocus>Verder spelen</button>
                <button onClick={eindig} disabled={bezig}>Toch eindigen</button>
              </div>
            </div>
          ) : (
            <div className="onder-knoppen">
              {kanWachten(gs, me) && (
                <button className="wacht2" onClick={() => void verstuur({ t: 'wacht', token })} disabled={bezig} title="Schuif je beurt één plek op in de volgorde">
                  Wacht even
                </button>
              )}
              <button className="einde2" onClick={eindig} disabled={bezig}>
                <img src="/ui/lakzegel.webp" alt="" /> Einde beurt
              </button>
            </div>
          )}
        </div>
      )}

      {regie && (
        <Regie onClose={() => setRegie(false)}>
          <RegieKnop label="Sla op en stop" onClick={() => { setRegie(false); void act({ t: 'regie', token: hostToken, actie: 'opslaan' }); }} />
          <p className="regie-uitleg">Stopt de avond voor iedereen. Volgende keer kies je bij het maken van een tafel <b>Verder spelen</b>.</p>
          <RegieKnop label="Sla de held over die aan zet is" onClick={() => act({ t: 'regie', token: hostToken, actie: 'vijandbeurt' })} />
          <RegieKnop label="Gevecht winnen (inkorten)" onClick={() => act({ t: 'regie', token: hostToken, actie: 'winnen' })} />
          <RegieKnop label="Gevecht opnieuw" onClick={() => act({ t: 'regie', token: hostToken, actie: 'herstart' })} />
          <RegieKnop label="Terug naar de lobby" onClick={() => act({ t: 'regie', token: hostToken, actie: 'lobby' })} />
          <SceneKiezer onKies={actie => { setRegie(false); void act({ t: 'regie', token: hostToken, actie }); }} />
          <label className="stem-schakel">
            <input type="checkbox" checked={state.settings.stem} onChange={() => act({ t: 'regie', token: hostToken, actie: 'stem' })} />
            Brabbelstemmen op het grote scherm
          </label>
          <VolumeRij label="Muziek" waarde={state.settings.muziek ?? GELUID_STANDAARD.muziek} onMin={() => act({ t: 'regie', token: hostToken, actie: 'muziek-' })} onPlus={() => act({ t: 'regie', token: hostToken, actie: 'muziek+' })} />
          <VolumeRij label="Effecten" waarde={state.settings.effecten ?? GELUID_STANDAARD.effecten} onMin={() => act({ t: 'regie', token: hostToken, actie: 'effecten-' })} onPlus={() => act({ t: 'regie', token: hostToken, actie: 'effecten+' })} />
          <GeluidStatus tafel={props.tafel} />
          <SchermKeuze tv={state.settings.scherm === 'tv'} onScherm={() => act({ t: 'regie', token: hostToken, actie: 'scherm' })} />
          <Casten aan={!!state.settings.casten} onWissel={() => act({ t: 'regie', token: hostToken, actie: 'casten' })} onTest={() => sendCursor({ heroId: '@gastheer', mode: 'geluidtest', x: 0, y: 0 })} />
        </Regie>
      )}
    </div>
  );
}

/**
 * De beurt in één controle. Tonen en verzenden gebruiken allebei deze uitkomst.
 * `kort` is de reden op een actierij als je nu niets kunt doen.
 */
function beurtStatus(state: PublicState, heroId: string, wachten: boolean): { kan: boolean; tekst: string; kort: string } {
  const me = state.units.find(u => u.id === heroId);
  const nu = state.activeId ? state.units.find(u => u.id === state.activeId) : null;
  if (!me || state.phase !== 'gevecht') return { kan: false, tekst: 'Kijk naar het grote scherm.', kort: 'Even wachten' };
  if (wachten) return { kan: false, tekst: 'Kijk naar het grote scherm.', kort: 'Even wachten' };
  if (me.down) return { kan: false, tekst: 'Je bent Unconscious.', kort: 'Unconscious' };
  if (state.activeHeroId === heroId) return { kan: true, tekst: 'Jij bent aan zet.', kort: '' };
  const wie = nu ? `${nu.short} is aan zet` : 'Even wachten';
  const n = beurtenTot(state, heroId);
  const later = n === 0 ? 'Volgende ronde weer.' : n === 1 ? 'Jij bent hierna.' : `Jij bent over ${n} beurten.`;
  return { kan: false, tekst: `${wie}. ${later}`, kort: wie };
}

/** Hoeveel beurten nog tot deze held deze ronde aan zet is (0 = deze ronde niet meer). */
function beurtenTot(state: PublicState, heroId: string): number {
  const order = state.order ?? [];
  const i = state.beurt ?? 0;
  let n = 0;
  for (let j = i + 1; j < order.length; j++) {
    const u = state.units.find(x => x.id === order[j]);
    if (!u || u.dead || (u.side === 'held' && (u.down || u.turn.done))) continue;
    n++;
    if (u.id === heroId) return n;
  }
  return 0;
}

/** Wacht even kan alleen aan het begin van je beurt, en niet als je al de laatste bent. */
function kanWachten(gs: GameState, me: Unit): boolean {
  if (me.turn.action < 1 || me.turn.bonus < 1 || me.turn.move < me.speed) return false;
  return (gs.order ?? []).slice((gs.beurt ?? 0) + 1).some(id => {
    const u = gs.units.find(x => x.id === id);
    return u && !u.dead && !(u.side === 'held' && (u.down || u.turn.done));
  });
}

const bonusTekst = (b: number) => (b >= 0 ? `+${b}` : `${b}`);
function initBonusVan(heroId: string) {
  const h = getHeld(heroId);
  return h.initiatief ?? h.redding.beh;
}

/** Regiepaneel als echt dialoogvenster: focus erin, Escape sluit, focus terug naar de knop. */
function Regie({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const paneel = useRef<HTMLDivElement>(null);
  const sluit = useRef(onClose);
  sluit.current = onClose;
  useEffect(() => {
    const vorige = document.activeElement as HTMLElement | null;
    paneel.current?.querySelector<HTMLElement>('button')?.focus();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && sluit.current();
    window.addEventListener('keydown', k);
    return () => {
      window.removeEventListener('keydown', k);
      vorige?.focus?.();
    };
  }, []);
  return (
    <div className="regie" onClick={onClose}>
      <div ref={paneel} className="regie-paneel" role="dialog" aria-modal="true" aria-labelledby="regie-titel" onClick={e => e.stopPropagation()}>
        <h2 id="regie-titel">Regieknop</h2>
        <p>Alleen jij ziet dit. Voor als er iets misgaat of de avond uitloopt. Elke knop vraagt eerst of je het zeker weet.</p>
        {children}
        <button className="link" onClick={onClose}>Sluiten</button>
      </div>
    </div>
  );
}

/** Gastheermenu: spring naar een scène of meteen naar een gevecht. */
function SceneKiezer({ onKies }: { onKies: (actie: `naar:${string}`) => void }) {
  const [zeker, setZeker] = useState<string | null>(null);
  const rij = (actie: `naar:${string}`, naam: string) => (
    <li key={actie}>
      <button className={zeker === actie ? 'zeker' : ''} onClick={() => { if (zeker === actie) { setZeker(null); onKies(actie); } else setZeker(actie); }}>
        <span>{naam}</span>
        <em>{zeker === actie ? 'Tik nog eens' : '›'}</em>
      </button>
    </li>
  );
  return (
    <details className="scene-kiezer">
      <summary>Ga naar scène of gevecht</summary>
      <p className="regie-uitleg">Het verhaal springt meteen. Leven, vlaggen en voorwerpen blijven zoals ze zijn.</p>
      <div className="sk-kolommen">
        <section>
          <h3>Verhaal</h3>
          <ul>{SCENE_KEUZE.map(k => rij(`naar:scene:${k.id}`, k.naam))}</ul>
        </section>
        <section>
          <h3>Gevecht</h3>
          <ul>{GEVECHT_KEUZE.map(k => rij(`naar:gevecht:${k.id}`, k.naam))}</ul>
        </section>
      </div>
    </details>
  );
}

function RegieKnop({ label, onClick }: { label: string; onClick: () => void }) {
  const [zeker, setZeker] = useState(false);
  return (
    <button className={`regie-actie ${zeker ? 'zeker' : ''}`} onClick={() => { if (zeker) { setZeker(false); onClick(); } else { setZeker(true); setTimeout(() => setZeker(false), 3000); } }}>
      {zeker ? `Zeker? Tik nog eens: ${label}` : label}
    </button>
  );
}

const KOSTEN_NL = { actie: 'Action', bonus: 'Bonus Action', gratis: 'Gratis' };

/** Eigen icoon per vaardigheid waar dat kan, anders een icoon per soort. */
const ICOON: Record<string, string> = {
  handbijl: 'bijl',
  korte_boog: 'boog',
  gericht_mikken: 'boog',
  strijdhamer: 'hamer',
  blussen: 'emmer',
  golf_van_actie: 'bliksem',
  sprinten: 'beweeg',
};

/** Spreuken delen één icoon: een eigen kleur maakt ze uit elkaar te houden. */
const TINT: Record<string, string> = {
  brandende_handen: 'rood',
  verbrijzelen: 'paars',
  mistige_stap: 'blauw',
  heilige_vlam: 'goud',
  leidende_schicht: 'wit',
  zegen: 'goud',
  gericht_mikken: 'goud',
};

function iconFor(v: Vaardigheid): string {
  if (ICOON[v.id]) return ICOON[v.id];
  if (v.genezing) return 'drankje';
  if (v.plaats || v.redding || v.id === 'vuurschicht' || v.id === 'heilige_vlam') return 'spreuk';
  if (v.doel === 'zelf') return 'verdedig';
  if (v.doel === 'vuur') return 'help';
  return 'aanval';
}

type Send = (cmd: { t: 'move'; to: Cell } | { t: 'ability'; abilityId: string; targetId?: string; point?: Cell; throw?: Throw }) => Promise<boolean>;

function Acties({ gs, me, mode, setMode, canAct, block: beurtBlock, flip, onCursor, send }: {
  gs: GameState;
  me: Unit;
  mode: Mode;
  setMode: (m: Mode) => void;
  canAct: boolean;
  /** Korte reden waarom je nu niets kunt (beurt van een ander, neer, klaar) */
  block: string | null;
  /** Bovenste stoelen zitten aan de overkant: vegen en pijlen draaien mee */
  flip: boolean;
  onCursor: (m: 'move' | 'aim' | 'none', x: number, y: number, abilityId?: string) => void;
  send: Send;
}) {
  const held = getHeld(me.id);
  // Blussen staat pas in je hand als er iets brandt: een kaart die nooit kan, leidt alleen af.
  const vs = held.vaardigheden.map(getVaardigheid).filter(v => v.doel !== 'vuur' || gs.fire.length > 0);
  const hand = () => setMode({ m: 'hand' });

  if (mode.m === 'lopen') return <Lopen gs={gs} me={me} flip={flip} onCursor={onCursor} onBack={hand} onGo={to => send({ t: 'move', to })} />;
  if (mode.m === 'doel') {
    const v = mode.v;
    return <Doelen gs={gs} me={me} v={v} start={mode.targetId} onCursor={onCursor} onBack={hand} onPick={targetId => (v.gooien ? setMode({ m: 'gooi', v, targetId }) : send({ t: 'ability', abilityId: v.id, targetId }))} />;
  }
  if (mode.m === 'mik') {
    const v = mode.v;
    return <Mikken gs={gs} me={me} v={v} flip={flip} startPunt={mode.point} onCursor={onCursor} onBack={hand} onPick={point => (v.gooien ? setMode({ m: 'gooi', v, point }) : send({ t: 'ability', abilityId: v.id, point }))} />;
  }
  if (mode.m === 'blus') {
    const v = mode.v;
    return <Blussen gs={gs} me={me} v={v} start={mode.point} onCursor={onCursor} onBack={hand} onPick={point => send({ t: 'ability', abilityId: v.id, point })} />;
  }
  if (mode.m === 'gooi') {
    const { v, targetId, point } = mode;
    const doel = targetId ? gs.units.find(u => u.id === targetId) : undefined;
    // Terug gaat één stap terug, met de keuze van daarnet nog geselecteerd.
    const terug = () => (targetId ? setMode({ m: 'doel', v, targetId }) : point ? setMode({ m: 'mik', v, point }) : hand());
    return <Gooien v={v} color={me.color} doel={doel ? `${tafelLetter(doel)} · ${doel.short}` : undefined} onBack={terug} onThrow={thr => send({ t: 'ability', abilityId: v.id, targetId, point, throw: thr })} />;
  }

  const play = (v: Vaardigheid) => {
    if (v.doel === 'vijand' || (v.doel === 'bondgenoot' && v.doelen === 1)) setMode({ m: 'doel', v });
    else if (v.doel === 'gebied' || v.doel === 'plek') setMode({ m: 'mik', v });
    else if (v.doel === 'vuur') {
      const near = gs.fire.map(unkey).filter(c => distM(me, c) <= v.bereik);
      if (near.length > 1) setMode({ m: 'blus', v });
      else if (near.length) void send({ t: 'ability', abilityId: v.id, point: near[0] });
    } else if (v.gooien) setMode({ m: 'gooi', v });
    else void send({ t: 'ability', abilityId: v.id });
  };

  const info = mode.m === 'info' ? mode.v : null;
  const moveBlock = beurtBlock ?? (!canAct ? 'Niet jouw beurt' : me.turn.move <= 0 ? 'Je beweging is op' : null);

  return (
    <div className="hand2">
      <Kaart
        naam="Move"
        icoon="beweeg"
        badge="Move"
        kosten={`Nog ${fmtM(me.turn.move)}`}
        knop="Kies plek"
        block={moveBlock}
        wacht={!!beurtBlock}
        open={info === 'lopen'}
        uitleg="Tik op het kaartje waar je heen wilt. Groen kan. Het grote scherm toont de route."
        onOpen={() => setMode(info === 'lopen' ? { m: 'hand' } : { m: 'info', v: 'lopen' })}
        onPlay={() => setMode({ m: 'lopen' })}
      />
      {vs.map(v => {
        const block = beurtBlock ?? (!canAct ? 'Niet jouw beurt' : abilityBlock(gs, me, v) ?? geenDoel(gs, me, v));
        const kosten = [v.plaats ? `level ${v.plaats} slot` : null, v.max ? `${v.max - (me.uses[v.id] ?? 0)}x over` : null, v.bereik > 1.5 ? fmtM(v.bereik) : null].filter(Boolean).join(' · ');
        return (
          <Kaart
            key={v.id}
            naam={v.naam}
            icoon={iconFor(v)}
            tint={TINT[v.id]}
            badge={v.kosten === 'bonus' ? 'Bonus' : v.kosten === 'actie' ? 'Action' : 'Gratis'}
            kosten={kosten || KOSTEN_NL[v.kosten]}
            knop={knopVoor(v)}
            block={block}
            wacht={!!beurtBlock}
            open={info !== null && info !== 'lopen' && info.id === v.id}
            uitleg={v.uitleg}
            onOpen={() => setMode(info !== null && info !== 'lopen' && info.id === v.id ? { m: 'hand' } : { m: 'info', v })}
            onPlay={() => play(v)}
          />
        );
      })}
    </div>
  );
}

/** De knop onder de uitleg zegt wat er daarna gebeurt. */
function knopVoor(v: Vaardigheid): string {
  if (v.doel === 'vijand' || (v.doel === 'bondgenoot' && v.doelen === 1)) return 'Kies doel';
  if (v.doel === 'gebied' || v.doel === 'plek') return 'Kies plek';
  if (v.doel === 'vuur') return 'Kies vuur';
  return v.naam;
}

/** Letter en nummer zoals op de beamer, bijvoorbeeld K2. */
function tafelLetter(u: Unit): string {
  return u.side === 'vijand' ? `${u.letter}${/(\d+)$/.exec(u.short)?.[1] ?? ''}` : u.short;
}

/** Een aanval zonder vijand binnen bereik heeft geen zin: zeg dat al op de kaart. */
function geenDoel(gs: GameState, me: Unit, v: Vaardigheid): string | null {
  if (v.doel !== 'vijand') return null;
  const doelen = doelenVoor(gs, me, v);
  if (doelen.some(d => !d.reden)) return null;
  // Wel binnen bereik maar iets staat ertussen: zeg dat, anders lijkt het een rekenfout.
  if (doelen.some(d => d.reden === 'Geen zicht')) return 'Geen vijand in zicht. Loop eromheen';
  return `Geen vijand binnen ${fmtM(v.bereik)}`;
}

function Kaart(p: { naam: string; icoon: string; tint?: string; badge?: string; kosten: string; knop: string; block: string | null; /** Niet jouw beurt: de reden staat al boven de kaarten, de kaart toont gewoon wat hij kost. */ wacht?: boolean; open: boolean; uitleg: string; onOpen: () => void; onPlay: () => void }) {
  return (
    <div className={`rij ${p.block ? 'dicht' : ''} ${p.block && p.wacht ? 'wacht' : ''} ${p.open ? 'open' : ''}`}>
      <button className="rij-kop" aria-expanded={p.open} onClick={p.onOpen}>
        <img src={`/ui/icoon-${p.icoon}.webp`} alt="" className={p.tint ? `tint-${p.tint}` : ''} />
        <span>
          <b>{p.naam}</b>
          <small>{p.block && !p.wacht ? p.block : p.kosten}</small>
        </span>
        {p.badge && <span className={`rij-badge ${p.badge.toLowerCase().replace(/\s.*/, '')}`}>{p.badge}</span>}
        <span className="rij-pijl" aria-hidden>{p.open ? '▴' : '▾'}</span>
      </button>
      {p.open && (
        <div className="rij-meer">
          <p>{p.uitleg}</p>
          {p.block ? <p className="reden">{p.block}{p.block.endsWith('.') ? '' : '.'}</p> : <button className="speel" onClick={() => { vibrate(25); p.onPlay(); }}>{p.knop}</button>}
        </div>
      )}
    </div>
  );
}

/**
 * Touchpad: slepen verplaatst een markering op de beamer. Pijlen en pijltjestoetsen doen
 * hetzelfde per vak. Aan de bovenkant van de tafel zit je andersom, dus draaien de assen om.
 */
function Touchpad({ start, onMove, hint, bounds, flip }: { start: Cell; onMove: (c: { x: number; y: number }) => void; hint: string; bounds: { cols: number; rows: number }; flip: boolean }) {
  const cur = useRef({ x: start.x, y: start.y });
  const last = useRef<{ x: number; y: number } | null>(null);
  const zet = (nx: number, ny: number) => {
    const before = `${Math.round(cur.current.x)},${Math.round(cur.current.y)}`;
    cur.current = { x: Math.max(0, Math.min(bounds.cols - 1, nx)), y: Math.max(0, Math.min(bounds.rows - 1, ny)) };
    if (`${Math.round(cur.current.x)},${Math.round(cur.current.y)}` !== before) vibrate(6);
    onMove(cur.current);
  };
  const r = flip ? -1 : 1;
  const stap = (dx: number, dy: number) => zet(Math.round(cur.current.x) + dx * r, Math.round(cur.current.y) + dy * r);
  useEffect(() => {
    cur.current = { x: start.x, y: start.y };
    onMove(cur.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start.x, start.y]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
      if (!d) return;
      e.preventDefault();
      stap(d[0], d[1]);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  return (
    <div className="touch-blok">
      <div
        className="touchpad"
        onPointerDown={e => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          last.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={e => {
          if (!last.current) return;
          const k = (1 / 26) * r; // vakken per pixel
          const dx = (e.clientX - last.current.x) * k;
          const dy = (e.clientY - last.current.y) * k;
          last.current = { x: e.clientX, y: e.clientY };
          zet(cur.current.x + dx, cur.current.y + dy);
        }}
        onPointerUp={() => (last.current = null)}
        onPointerCancel={() => (last.current = null)}
      >
        <span>{hint}</span>
      </div>
      <div className="pijlen" aria-label="Eén vak verschuiven">
        <button onClick={() => stap(-1, 0)} aria-label="Naar links">←</button>
        <button onClick={() => stap(0, -1)} aria-label="Naar voren">↑</button>
        <button onClick={() => stap(0, 1)} aria-label="Naar achteren">↓</button>
        <button onClick={() => stap(1, 0)} aria-label="Naar rechts">→</button>
      </div>
    </div>
  );
}

/** Waarom een vak niet kan, in gewone woorden. */
function vakReden(gs: GameState, me: Unit, c: Cell): string {
  const t = terrainOf(gs.sceneId);
  if (!inBounds(t, c)) return 'buiten de kaart';
  if (!t.walk[idx(t, c)]) return 'daar kun je niet staan';
  if (gs.fire.includes(key(c))) return 'daar brandt het';
  if (gs.units.some(u => !u.dead && u.id !== me.id && u.x === c.x && u.y === c.y)) return 'daar staat iemand';
  return 'te ver';
}

function Lopen({ gs, me, flip, onCursor, onBack, onGo }: { gs: GameState; me: Unit; flip: boolean; onCursor: (m: 'move', x: number, y: number) => void; onBack: () => void; onGo: (c: Cell) => Promise<boolean> }) {
  const reach = useMemo(() => reachable(gs, me, me.turn.move), [gs, me]);
  const [cell, setCell] = useState<Cell>({ x: me.x, y: me.y });
  const thuis = cell.x === me.x && cell.y === me.y;
  const ok = reach.has(key(cell)) && !thuis;
  const pad = ok ? pathTo(gs, me, me.turn.move, cell) : null;
  const cost = ok ? pad?.cost ?? reach.get(key(cell))?.cost ?? 0 : 0;
  const kies = (c: Cell) => {
    setCell(c);
    vibrate(8);
    onCursor('move', c.x, c.y);
  };
  // Kaartje of slepen (touchpad met markering op het grote scherm). De telefoon onthoudt de keuze.
  const [sleep, setSleep] = useState(() => opslag.get('embers:lopen') === 'slepen');
  const wissel = (v: boolean) => { setSleep(v); opslag.set('embers:lopen', v ? 'slepen' : 'kaartje'); };
  const t = terrainOf(gs.sceneId);
  const [beginPunt] = useState<Cell>({ x: me.x, y: me.y });
  return (
    <div className="modus">
      <p className="modus-titel">Move: nog {fmtM(me.turn.move)}</p>
      <div className="lopen-wissel" role="radiogroup" aria-label="Plek kiezen">
        <button role="radio" aria-checked={!sleep} className={!sleep ? 'aan' : ''} onClick={() => wissel(false)}>Kaartje</button>
        <button role="radio" aria-checked={sleep} className={sleep ? 'aan' : ''} onClick={() => wissel(true)}>Slepen</button>
      </div>
      {sleep
        ? <Touchpad start={beginPunt} flip={flip} bounds={{ cols: t.cols, rows: t.rows }} hint="Sleep met je duim. Kijk naar het grote scherm: groen kan, rood niet." onMove={c => { const n = { x: Math.round(c.x), y: Math.round(c.y) }; if (n.x !== cell.x || n.y !== cell.y) setCell(n); onCursor('move', c.x, c.y); }} />
        : <MiniKaart gs={gs} me={me} reach={reach} cell={cell} pad={pad?.path ?? null} flip={flip} onPick={kies} />}
      <p className="modus-uitleg" aria-live="polite">{thuis ? 'Tik op een groen vak.' : ok ? `Loop ${fmtM(cost)} · daarna nog ${fmtM(me.turn.move - cost)}` : `Kan niet: ${vakReden(gs, me, cell)}.`}</p>
      <div className="modus-knoppen">
        <button onClick={onBack}>Terug</button>
        <button className="ga" disabled={!ok} onClick={() => onGo(cell)}>{ok ? 'Loop hierheen' : thuis ? 'Kies een plek' : 'Kan niet'}</button>
      </div>
    </div>
  );
}

/**
 * Kaartje van het stuk kaart rond je held. Groen = daar kun je heen. Tik een vak aan;
 * het grote scherm toont de route. Aan de overkant van een tafel staat het kaartje andersom.
 */
function MiniKaart({ gs, me, reach, cell, pad, flip, onPick }: {
  gs: GameState; me: Unit; reach: Map<string, unknown>; cell: Cell; pad: Cell[] | null; flip: boolean; onPick: (c: Cell) => void;
}) {
  const scene = getScene(gs.sceneId);
  const t = terrainOf(gs.sceneId);
  // Uitsnede: alle bereikbare vakken plus een rand, minstens 9 x 6 vakken, binnen de kaart.
  const xs = [me.x, ...[...reach.keys()].map(k => unkey(k).x)];
  const ys = [me.y, ...[...reach.keys()].map(k => unkey(k).y)];
  const span = (lo: number, hi: number, min: number, max: number) => {
    let a = lo - 1, b = hi + 1;
    while (b - a + 1 < min) { a--; b++; }
    a = Math.max(0, a);
    b = Math.min(max - 1, b);
    if (b - a + 1 < min) { if (a === 0) b = Math.min(max - 1, min - 1); else a = Math.max(0, max - min); }
    return [a, b - a + 1] as const;
  };
  const [x0, bw] = span(Math.min(...xs), Math.max(...xs), 9, t.cols);
  const [y0, bh] = span(Math.min(...ys), Math.max(...ys), 6, t.rows);
  const svg = useRef<SVGSVGElement>(null);
  const tik = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    let fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    if (flip) { fx = 1 - fx; fy = 1 - fy; }
    const c = { x: x0 + Math.floor(fx * bw), y: y0 + Math.floor(fy * bh) };
    if (inBounds(t, c)) onPick(c);
  };
  const vakken = [...reach.keys()].map(unkey);
  const levend = gs.units.filter(u => !u.dead);
  return (
    // Nooit hoger dan ongeveer de helft van het scherm: anders vallen vakken achter de knoppen onderaan.
    <div className={`minikaart ${flip ? 'om' : ''}`} style={{ aspectRatio: `${bw} / ${bh}`, width: `min(100%, calc(48svh * ${(bw / bh).toFixed(3)}))`, marginInline: 'auto' }}>
      <div className="mk-binnen">
      <img src={scene.kaart.beeld} alt="" draggable={false} style={{ width: `${(t.cols / bw) * 100}%`, height: `${(t.rows / bh) * 100}%`, left: `${(-x0 / bw) * 100}%`, top: `${(-y0 / bh) * 100}%` }} />
      <svg ref={svg} viewBox={`${x0} ${y0} ${bw} ${bh}`} onPointerDown={tik} role="img" aria-label="Kies waar je heen loopt">
        {vakken.map(c => <rect key={key(c)} className="mk-vak" x={c.x + 0.06} y={c.y + 0.06} width={0.88} height={0.88} rx={0.15} />)}
        {pad && <polyline className="mk-pad" points={[{ x: me.x, y: me.y }, ...pad].map(p => `${p.x + 0.5},${p.y + 0.5}`).join(' ')} />}
        {levend.map(u => (
          <g key={u.id} className={`mk-eenheid ${u.side}`}>
            <circle cx={u.x + 0.5} cy={u.y + 0.5} r={0.42} style={{ fill: u.color }} />
            <text x={u.x + 0.5} y={u.y + 0.5} transform={flip ? `rotate(180 ${u.x + 0.5} ${u.y + 0.5})` : undefined}>{u.side === 'held' ? u.short[0] : u.letter}</text>
          </g>
        ))}
        <rect className={`mk-keus ${reach.has(key(cell)) ? '' : 'nee'}`} x={cell.x} y={cell.y} width={1} height={1} rx={0.15} />
      </svg>
      </div>
    </div>
  );
}

const REDEN_NL: Record<string, string> = { 'Te ver': 'Te ver', 'Geen zicht': 'Geen zicht', 'Al fit': 'Al fit', 'Al verslagen': 'Verslagen' };

function Doelen({ gs, me, v, start, onCursor, onBack, onPick }: { gs: GameState; me: Unit; v: Vaardigheid; start?: string; onCursor: (m: 'aim', x: number, y: number, abilityId?: string) => void; onBack: () => void; onPick: (id: string) => void }) {
  const list = doelenVoor(gs, me, v);
  const geldig = list.filter(x => !x.reden);
  const [sel, setSel] = useState<string | null>(start && geldig.some(x => x.unit.id === start) ? start : geldig[0]?.unit.id ?? null);
  useEffect(() => {
    const u = gs.units.find(x => x.id === sel);
    if (u) onCursor('aim', u.x, u.y, v.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);
  const gekozen = list.find(x => x.unit.id === sel);
  let leeg = '';
  if (!geldig.length) {
    if (v.genezing && list.every(x => x.reden === 'Al fit' || x.reden === 'Te ver') && list.some(x => x.reden === 'Al fit') && !list.some(x => x.reden === 'Te ver' && x.unit.hp < x.unit.maxHp)) leeg = 'Iedereen is fit.';
    else leeg = `Niemand binnen ${fmtM(v.bereik)}. Loop eerst dichterbij.`;
  }
  return (
    <div className="modus">
      <p className="modus-titel">{v.naam}: kies een doel</p>
      {leeg && <p className="modus-leeg">{leeg}</p>}
      <div className="doelen2" role="listbox" aria-label="Doelen">
        {list.map(({ unit: u, afstand, reden, pantser, dekking, kant, sluip }) => (
          <button key={u.id} role="option" aria-selected={sel === u.id} className={`doel2 ${sel === u.id ? 'gekozen' : ''}`} disabled={!!reden} onClick={() => setSel(u.id)}>
            <img className="doel-beeld" src={portret(u)} alt="" />
            <span className="doel-naam">
              <b>{u.side === 'vijand' ? `${tafelLetter(u)} · ${u.short}` : `${u.short}${u.id === me.id ? ' (jij)' : ''}`} · {fmtM(afstand)}</b>
              <small>
                {reden ? REDEN_NL[reden] ?? reden : v.aanval ? (dekking ? `AC ${pantser} + ${dekking} cover = ${pantser + dekking}` : `AC ${pantser}`) : u.side === 'held' ? `${u.hp}/${u.maxHp} HP${u.down ? ' · Unconscious' : ''}` : `AC ${pantser}`}
                {!reden && kant === 'voordeel' && <em className="doel-plus"> · Advantage</em>}
                {!reden && kant === 'nadeel' && <em className="doel-min"> · Disadvantage</em>}
                {!reden && sluip && <em className="doel-plus"> · + Sneak Attack</em>}
              </small>
            </span>
          </button>
        ))}
      </div>
      <div className="modus-knoppen">
        <button onClick={onBack}>Terug</button>
        <button className="ga" disabled={!gekozen || !!gekozen.reden} onClick={() => sel && onPick(sel)}>{v.gooien ? 'Kies en gooi' : 'Doen'}</button>
      </div>
    </div>
  );
}

/** Waarom een plek voor Mistige Stap niet kan. */
function plekReden(gs: GameState, me: Unit, v: Vaardigheid, c: Cell): string | null {
  const t = terrainOf(gs.sceneId);
  if (c.x === me.x && c.y === me.y) return 'Daar sta je al';
  if (!inBounds(t, c)) return 'Buiten de kaart';
  if (distM(me, c) > v.bereik) return 'Te ver';
  if (!t.walk[idx(t, c)]) return 'Daar kun je niet staan';
  if (gs.fire.includes(key(c))) return 'Daar brandt het';
  if (gs.units.some(u => !u.dead && u.x === c.x && u.y === c.y)) return 'Daar staat iemand';
  if (!hasSight(t, me, c)) return 'Geen zicht';
  return null;
}

function Mikken({ gs, me, v, flip, startPunt, onCursor, onBack, onPick }: { gs: GameState; me: Unit; v: Vaardigheid; flip: boolean; startPunt?: Cell; onCursor: (m: 'aim', x: number, y: number, abilityId?: string) => void; onBack: () => void; onPick: (c: Cell) => void }) {
  const t = terrainOf(gs.sceneId);
  // Begin bij de vorige keuze, de dichtstbijzijnde vijand (gebied) of bij jezelf (plek).
  const start = useMemo(() => {
    if (startPunt) return startPunt;
    if (v.doel === 'gebied') {
      const f = gs.units.filter(u => u.side === 'vijand' && !u.dead).sort((a, b) => distM(me, a) - distM(me, b))[0];
      if (f && distM(me, f) <= v.bereik) return { x: f.x, y: f.y };
    }
    return { x: me.x, y: me.y };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [cell, setCell] = useState<Cell>(start);
  let reden: string | null;
  let tekst: string;
  if (v.doel === 'plek') {
    reden = plekReden(gs, me, v, cell);
    tekst = reden ? `Kan niet: ${reden.toLowerCase()}.` : `Hierheen · ${fmtM(distM(me, cell))}`;
  } else {
    reden = cell.x === me.x && cell.y === me.y ? 'Mik weg van jezelf' : distM(me, cell) > v.bereik ? 'Te ver' : v.vorm?.type === 'bol' && !hasSight(t, me, cell) ? 'Geen zicht' : null;
    // Zelfde telling als de server: levende figuren behalve jijzelf en neergehaalde helden.
    const area = v.vorm && !reden ? new Set(areaFor(gs, me, cell, v.vorm).map(key)) : new Set<string>();
    const in_ = gs.units.filter(u => !u.dead && !u.down && u.id !== me.id && area.has(key(u)));
    const vijanden = in_.filter(u => u.side === 'vijand').length;
    const vrienden = in_.filter(u => u.side === 'held').map(u => u.short);
    const vos = in_.some(u => u.id === 'devos');
    const delen = [`${vijanden} ${vijanden === 1 ? 'vijand' : 'vijanden'} in het gebied`];
    if (vrienden.length) delen.push(`ook ${vrienden.join(' en ')}`);
    tekst = reden ? `Kan niet: ${reden.toLowerCase()}.` : delen.join(' · ') + (vos ? '. Let op: The Fox staat erin.' : '');
  }
  return (
    <div className="modus">
      <p className="modus-titel">{v.naam}: mik op het grote scherm</p>
      <Touchpad start={start} flip={flip} bounds={{ cols: t.cols, rows: t.rows }} hint="Sleep om te mikken. De vorm staat op tafel." onMove={c => { setCell({ x: Math.round(c.x), y: Math.round(c.y) }); onCursor('aim', c.x, c.y, v.id); }} />
      <p className={`modus-uitleg ${reden ? 'fout' : ''}`} aria-live="polite">{tekst}</p>
      <div className="modus-knoppen">
        <button onClick={onBack}>Terug</button>
        <button className="ga" disabled={!!reden} onClick={() => onPick(cell)}>{v.doel === 'plek' ? 'Hierheen' : 'Hier'}</button>
      </div>
    </div>
  );
}

/** Blussen: bij meer brandende vakken kies je zelf welk vuur. */
function Blussen({ gs, me, v, start, onCursor, onBack, onPick }: { gs: GameState; me: Unit; v: Vaardigheid; start?: Cell; onCursor: (m: 'aim', x: number, y: number, abilityId?: string) => void; onBack: () => void; onPick: (c: Cell) => Promise<boolean> }) {
  const vuren = gs.fire.map(unkey).filter(c => distM(me, c) <= v.bereik);
  const [sel, setSel] = useState<Cell | null>(start ?? vuren[0] ?? null);
  useEffect(() => {
    if (sel) onCursor('aim', sel.x, sel.y, v.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel?.x, sel?.y]);
  const r = v.blus ?? 0;
  const dooft = (c: Cell) => gs.fire.map(unkey).filter(f => Math.max(Math.abs(f.x - c.x), Math.abs(f.y - c.y)) <= r).length;
  return (
    <div className="modus">
      <p className="modus-titel">{v.naam}: welk vuur?</p>
      <div className="doelen2" role="listbox" aria-label="Brandende vakken">
        {vuren.map(c => (
          <button key={key(c)} role="option" aria-selected={sel ? key(sel) === key(c) : false} className={`doel2 ${sel && key(sel) === key(c) ? 'gekozen' : ''}`} onClick={() => setSel(c)}>
            <img className="doel-beeld" src="/ui/icoon-emmer.webp" alt="" />
            <span className="doel-naam"><b>Vuur op {c.x + 1},{c.y + 1} · {fmtM(distM(me, c))}</b><small>Dooft {dooft(c)} {dooft(c) === 1 ? 'vak' : 'vakken'}</small></span>
          </button>
        ))}
      </div>
      <div className="modus-knoppen">
        <button onClick={onBack}>Terug</button>
        <button className="ga" disabled={!sel} onClick={() => sel && onPick(sel)}>Blussen</button>
      </div>
    </div>
  );
}

/** De worp: veeg de steen omhoog, de tafel op. */
function Gooien({ v, color, doel, onBack, onThrow }: { v: Vaardigheid; color: string; doel?: string; onBack: () => void; onThrow: (t: Throw) => Promise<boolean> }) {
  const die = v.aanval ? 20 : v.schade ? Number(v.schade.dobbel.match(/d(\d+)/)?.[1] ?? 20) : v.genezing ? Number(v.genezing.match(/d(\d+)/)?.[1] ?? 8) : 20;
  return <Werp titel={`${v.naam}${doel ? ` op ${doel}` : ''}: gooi de d${die}`} die={die} color={color} onBack={onBack} onThrow={onThrow} />;
}

