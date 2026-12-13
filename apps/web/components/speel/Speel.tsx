'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { content, getHeld, getScene, getVaardigheid, type Vaardigheid } from '@embers/content';
import {
  abilityBlock,
  areaFor,
  distM,
  fmtM,
  hasSight,
  key,
  reachable,
  terrainOf,
  unkey,
  type Cell,
  type GameEvent,
  type GameState,
  type Throw,
  type Unit,
} from '@embers/engine';
import { useRoom } from '@/lib/client/useRoom';
import { authHeader, useAccount } from '@/lib/client/auth';
import { Inloggen, KiesNaam } from '@/components/account/Inloggen';
import type { PublicState } from '@/lib/shared/net';

type Mode =
  | { m: 'hand' }
  | { m: 'info'; v: Vaardigheid | 'lopen' }
  | { m: 'lopen' }
  | { m: 'doel'; v: Vaardigheid; targetId?: string }
  | { m: 'mik'; v: Vaardigheid }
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
function useHelden(code: string) {
  const k = `embers:${code}:helden`;
  const [mijn, setMijn] = useState<Mijn[]>([]);
  const [heroId, setHeroId] = useState<string | null>(null);
  const [nextToken, setNextToken] = useState('');
  useEffect(() => {
    let lijst: Mijn[] = [];
    try {
      lijst = JSON.parse(localStorage.getItem(k) ?? '[]');
    } catch {
      lijst = [];
    }
    // Oude opslag (één held per telefoon)
    const oudT = localStorage.getItem(`embers:${code}:token`), oudH = localStorage.getItem(`embers:${code}:held`);
    if (!lijst.length && oudT && oudH) lijst = [{ heroId: oudH, token: oudT }];
    setMijn(lijst);
    setHeroId(lijst[0]?.heroId ?? null);
    setNextToken(nieuwToken());
  }, [code, k]);
  const save = (l: Mijn[]) => {
    localStorage.setItem(k, JSON.stringify(l));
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
  const id = u.side === 'held' ? u.id : u.defId === 'huurling_devos' ? 'huurling' : u.defId;
  return `/tokens/${id}-groot.webp`;
}

const vibrate = (p: number | number[]) => {
  try {
    navigator.vibrate?.(p);
  } catch {
    /* niet elke telefoon kan trillen */
  }
};

export default function Speel({ code }: { code: string }) {
  const account = useAccount();
  if (account.laden) return <div className="tel"><div className="tel-midden">Even laden...</div></div>;
  if (account.aan && !account.session) return <div className="tel"><Inloggen /></div>;
  if (account.aan && !account.naam) return <div className="tel"><KiesNaam /></div>;
  return <SpeelTafel code={code} uid={account.session?.user.id} naam={account.naam} />;
}

function SpeelTafel({ code, uid, naam }: { code: string; uid?: string; naam: string }) {
  const helden = useHelden(code);
  const { token, heroId, setHeroId, mijn } = helden;
  const [erbij, setErbij] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string; bad?: boolean } | null>(null);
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
      if (e.t === 'toast' && (!e.heroId || e.heroId === me)) setToast({ id: e.seq, text: e.tekst });
      if (e.t === 'damage' && e.unitId && meer.includes(e.unitId)) vibrate(220);
      if (e.t === 'phase' && e.side === 'helden' && meer.length) vibrate([90, 60, 90]);
      if (e.t === 'roll' && (e.unitId === me || e.targetId === me)) {
        const u = st.units.find(x => x.id === e.unitId);
        const kept = e.dice.filter(d => !d.dropped).map(d => d.value).join('+');
        const res = e.outcome ? ` ${outcomeNl(e.outcome)}` : '';
        lines.push(`${u?.short ?? ''}: ${e.label}. ${kept}${e.bonus ? ` ${e.bonus > 0 ? '+' : '-'} ${Math.abs(e.bonus)}` : ''} = ${e.total}${e.vs ? ` tegen ${e.vs}` : ''}.${res}`);
      }
      if (e.t === 'damage' && e.unitId === me) lines.push(`Je krijgt ${e.amount} schade.`);
      if (e.t === 'heal' && e.unitId === me) lines.push(`Je geneest ${e.amount}.`);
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
    helden.keep(new Set(state.players.map(p => p.heroId)));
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

  if (room.error && !state) return <div className="tel"><div className="tel-midden">{room.error}</div></div>;
  if (!state || !token) return <div className="tel"><div className="tel-midden">Verbinden met tafel {code}...</div></div>;

  const me = heroId ? state.players.find(p => p.heroId === heroId) : undefined;
  const hostHeld = mijn.find(m => state.players.find(p => p.heroId === m.heroId)?.host);
  const isHost = !!hostHeld;
  const hostToken = hostHeld?.token ?? token;
  const kies = async (h: string, name: string) => {
    const t = uid ? `${uid}:${h}` : helden.nextToken;
    if (await act({ t: 'join', heroId: h, name: uid ? naam : name, token: t })) {
      helden.add(h, t);
      setErbij(false);
    }
  };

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
      {!me || erbij ? (
        <Kiezen state={state} onPick={kies} terug={erbij ? () => setErbij(false) : undefined} naamVast={uid ? naam : undefined} />
      ) : state.phase === 'lobby' ? (
        <Wachten
          state={state} heroId={me.heroId} token={token} isHost={isHost} corner={me.corner}
          onStart={() => act({ t: 'start', token: hostToken })}
          onLeave={async () => { if (await act({ t: 'leave', token })) helden.remove(me.heroId); }}
          onErbij={state.players.length < 4 ? () => setErbij(true) : undefined}
        />
      ) : (
        <Gevecht state={state} heroId={me.heroId} token={token} hostToken={hostToken} act={act} busyUntil={room.busyUntil} sendCursor={room.sendCursor} feed={feed} isHost={isHost} />
      )}
    </div>
  );
}

function outcomeNl(o: string) {
  return o === 'kritiek' ? 'Kritiek!' : o === 'raak' ? 'Raak!' : o === 'mis' ? 'Mis.' : o === 'blunder' ? 'Blunder.' : o === 'gered' ? 'Ontweken.' : o === 'mislukt' ? 'Geraakt.' : '';
}

// ------------------------------------------------------------------ held kiezen

function Kiezen({ state, onPick, terug, naamVast }: { state: PublicState; onPick: (heroId: string, name: string) => void; terug?: () => void; naamVast?: string }) {
  const [name, setName] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => setName(localStorage.getItem('embers:naam') ?? ''), []);
  if (state.phase !== 'lobby') {
    return <div className="tel-midden"><h2>Het avontuur is al begonnen</h2><p>Vraag de gastheer om terug te gaan naar de lobby als je nog mee wilt doen.</p></div>;
  }
  return (
    <div className="kiezen">
      <h1>{terug ? 'Kies nog een held' : 'Kies je held'}</h1>
      {terug && <p className="sub">Solo of met minder spelers: deze telefoon speelt dan meerdere helden.</p>}
      {naamVast ? <p className="sub">Je speelt als <b>{naamVast}</b>.</p> : (
      <label className="naam">
        Jouw naam
        <input value={name} maxLength={20} onChange={e => { setName(e.target.value); localStorage.setItem('embers:naam', e.target.value); }} placeholder="Bijvoorbeeld Scott" />
      </label>
      )}
      {content.helden.map(h => {
        const taken = state.players.find(p => p.heroId === h.id);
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
                <small>{taken ? `Gekozen door ${taken.name}` : h.rol}</small>
              </span>
            </button>
            {open === h.id && !taken && (
              <div className="heldkaart-meer">
                <p>{h.achtergrond}</p>
                <p><i>{h.speelstijl}</i></p>
                <div className="stats3"><span><b>{h.leven}</b>leven</span><span><b>{h.pantser}</b>pantser</span><span><b>{h.snelheid} m</b>snelheid</span></div>
                <button className="groot" onClick={() => onPick(h.id, name)}>Speel als {h.roepnaam}</button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Wachten({ state, heroId, token, isHost, onStart, onLeave, onErbij, corner }: { state: PublicState; heroId: string; token: string; isHost: boolean; onStart: () => void; onLeave: () => void; onErbij?: () => void; corner: string }) {
  const h = getHeld(heroId);
  return (
    <div className="wachten">
      <span className="ring"><img className="wachten-portret" src={`/tokens/${h.id}-groot.webp`} alt="" /></span>
      <h1>{h.naam}</h1>
      <p className="sub">{h.klasse}, {h.volk.toLowerCase()}</p>
      <p className="plek">Ga zitten op de hoek <b>{CORNER_NL[corner] ?? corner}</b>. Daar staat jouw heldenvak op de tafel.</p>
      <Geheim code={state.code} token={token} />
      <p className="spelers">Aan tafel: {state.players.map(p => `${p.name} (${getHeld(p.heroId).roepnaam})`).join(', ')}</p>
      {isHost ? (
        <button className="groot start" onClick={onStart}>Start het avontuur</button>
      ) : (
        <p className="wacht-tekst">Wachten tot de gastheer start...</p>
      )}
      {onErbij && <button className="keuze-knop" onClick={onErbij}>Nog een held spelen (solo)</button>}
      <button className="link" onClick={onLeave}>Andere held kiezen</button>
    </div>
  );
}

function Geheim({ code, token }: { code: string; token: string }) {
  const [open, setOpen] = useState(false);
  const [g, setG] = useState<{ geheim: string; band: string } | null>(null);
  useEffect(() => {
    if (!open || g) return;
    authHeader()
      .then(h => fetch(`/api/rooms/${code}/geheim`, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify({ token }) }))
      .then(r => (r.ok ? r.json() : null))
      .then(setG)
      .catch(() => {});
  }, [open, g, code, token]);
  return (
    <div className={`geheim ${open ? 'open' : ''}`}>
      <button onClick={() => { setOpen(!open); vibrate(30); }}>{open ? 'Verberg je geheim' : 'Tik voor je geheim (alleen voor jou)'}</button>
      {open && (g ? (
        <>
          <p><b>Geheim:</b> {g.geheim}</p>
          <p><b>Band:</b> {g.band}</p>
        </>
      ) : <p>Even ophalen...</p>)}
    </div>
  );
}

// ------------------------------------------------------------------ gevecht

function useNow(active: boolean) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(performance.now()), 200);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

function Gevecht(props: {
  state: PublicState;
  heroId: string;
  token: string;
  hostToken: string;
  act: (cmd: Parameters<ReturnType<typeof useRoom>['send']>[0]) => Promise<boolean>;
  busyUntil: number;
  sendCursor: ReturnType<typeof useRoom>['sendCursor'];
  feed: string[];
  isHost: boolean;
}) {
  const { state, heroId, token, hostToken, act, sendCursor } = props;
  const gs = state as GameState;
  const me = state.units.find(u => u.id === heroId);
  const [mode, setMode] = useState<Mode>({ m: 'hand' });
  const [tab, setTab] = useState<'acties' | 'verloop' | 'held'>('acties');
  const [regie, setRegie] = useState(false);
  const [splash, setSplash] = useState(0);
  const meU = state.units.find(u => u.id === heroId);
  const kanNu = state.phase === 'gevecht' && state.side === 'helden' && !!meU && !meU.down && !meU.turn.done && (!state.activeHeroId || state.activeHeroId === heroId);
  useEffect(() => {
    if (!kanNu) return;
    setSplash(Date.now());
    const t = setTimeout(() => setSplash(0), 1900);
    return () => clearTimeout(t);
  }, [kanNu]);
  const busy = props.busyUntil > performance.now();
  const now = useNow(busy);
  const waiting = props.busyUntil > now;

  // Terug naar de hand bij een nieuwe ronde of als het spel verandert.
  useEffect(() => {
    if (state.side !== 'helden' || state.phase !== 'gevecht') setMode({ m: 'hand' });
  }, [state.side, state.phase]);
  useEffect(() => {
    if (mode.m !== 'lopen' && mode.m !== 'mik' && mode.m !== 'doel') sendCursor({ heroId, mode: 'none', x: 0, y: 0 });
  }, [mode, heroId, sendCursor]);

  if (!me) return <div className="tel-midden">Je held doet niet mee in deze scène.</div>;
  const held = getHeld(heroId);

  if (state.phase === 'afloop' && state.afloop) {
    return (
      <div className="afloop-tel">
        <h1>{state.afloop.result === 'gewonnen' ? 'Overwinning!' : 'Verslagen'}</h1>
        {state.afloop.tekst.map((t, i) => <p key={i}>{t.spreker && <b>{t.spreker}: </b>}{t.tekst}</p>)}
        <Geheim code={state.code} token={token} />
        {props.isHost && (
          <div className="regie-knoppen">
            <button className="groot" onClick={() => act({ t: 'regie', token: hostToken, actie: 'herstart' })}>Speel het gevecht opnieuw</button>
            <button onClick={() => act({ t: 'regie', token: hostToken, actie: 'lobby' })}>Terug naar de lobby</button>
          </div>
        )}
      </div>
    );
  }

  const myTurnPossible = state.side === 'helden' && !me.down && !me.turn.done && (!state.activeHeroId || state.activeHeroId === heroId);
  const active = state.activeHeroId ? state.units.find(u => u.id === state.activeHeroId) : null;
  let status: string;
  if (waiting) status = 'Kijk naar de tafel.';
  else if (state.side === 'vijanden') status = 'De vijanden zijn aan zet. Kijk naar de tafel.';
  else if (me.down) status = `${held.roepnaam} ligt neer. Gerda kan je genezen.`;
  else if (me.turn.done) status = 'Je beurt is klaar. Wacht op de anderen.';
  else if (active && active.id !== heroId) status = `${active.short} is aan zet. Daarna mag jij.`;
  else if (active?.id === heroId) status = 'Jouw beurt!';
  else status = 'Jullie beurt: kies een actie.';

  const pct = Math.max(0, (100 * me.hp) / me.maxHp);

  return (
    <div className={`gevecht ${myTurnPossible ? 'mijn-beurt' : ''}`} style={{ ['--kleur' as string]: me.color }}>
      {splash !== 0 && (
        <div key={splash} className="beurt-splash" aria-hidden>
          <div>
            <span className="vlam" />
            <img src={`/tokens/${heroId}-groot.webp`} alt="" />
            <b>{state.activeHeroId ? 'Jouw beurt!' : 'Jullie beurt!'}</b>
          </div>
        </div>
      )}
      <header className="kop sierrand">
        <span className="ring"><img src={`/tokens/${heroId}-groot.webp`} alt="" /></span>
        <div className="kop-tekst">
          <div className="kop-rij">
            <b>{held.naam}</b>
            <span className="pantser" title="Pantser" aria-label={`Pantser ${me.ac}`}>{me.ac}</span>
          </div>
          <div className="hp"><i style={{ width: `${pct}%` }} /><span>{me.hp}/{me.maxHp} leven</span></div>
          {Object.keys(me.maxSlots).length > 0 && (
            <div className="kop-stats">
              <small>Spreuken</small>
              {Object.entries(me.maxSlots).map(([lvl, max]) => (
                <span key={lvl} className="slots">{Array.from({ length: max }, (_, i) => <i key={i} className={`orb l${lvl} ${i < (me.slots[lvl] ?? 0) ? '' : 'uit'}`} />)}</span>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className={`status ${myTurnPossible && !waiting ? 'aan' : ''}`}>{status}</div>
      {state.side === 'helden' && !me.down && !me.turn.done && (
        <div className="middelen">
          <span className={me.turn.move > 0 ? '' : 'op'}>Lopen {fmtM(me.turn.move)}</span>
          <span className={me.turn.action > 0 ? '' : 'op'}>Actie{me.turn.action > 1 ? ` x${me.turn.action}` : ''}</span>
          <span className={me.turn.bonus > 0 ? '' : 'op'}>Bonus</span>
        </div>
      )}

      <nav className="tabs">
        <button className={tab === 'acties' ? 'aan' : ''} onClick={() => setTab('acties')}>Acties</button>
        <button className={tab === 'verloop' ? 'aan' : ''} onClick={() => setTab('verloop')}>Verloop</button>
        <button className={tab === 'held' ? 'aan' : ''} onClick={() => setTab('held')}>Held</button>
        {props.isHost && <button className="regie-knop" onClick={() => setRegie(true)} aria-label="Regie">⚙</button>}
      </nav>

      {tab === 'verloop' && (
        <ol className="verloop">{props.feed.length ? props.feed.map((l, i) => <li key={i}>{l}</li>) : <li>Nog niets gebeurd.</li>}</ol>
      )}
      {tab === 'held' && (
        <div className="heldinfo">
          <p>{held.achtergrond}</p>
          <p><i>{held.speelstijl}</i></p>
          <Geheim code={state.code} token={token} />
          <h3>Doelen in deze scène</h3>
          <ul>{getScene(state.sceneId).doelen.map(d => <li key={d.id}>{d.tekst}</li>)}</ul>
        </div>
      )}
      {tab === 'acties' && (
        <div className="acties">
          {waiting && <div className="kijk">Even geduld...</div>}
          {!waiting && (
            <Acties
              gs={gs}
              me={me}
              mode={mode}
              setMode={setMode}
              canAct={myTurnPossible}
              onCursor={(m, x, y, abilityId) => sendCursor({ heroId, mode: m, x, y, abilityId })}
              send={async (cmd) => {
                const ok = await act({ ...cmd, token } as Parameters<typeof act>[0]);
                if (ok) setMode({ m: 'hand' });
                return ok;
              }}
            />
          )}
        </div>
      )}

      {myTurnPossible && !waiting && mode.m === 'hand' && tab === 'acties' && (
        <button className="einde" onClick={() => act({ t: 'endTurn', token })}>
          <img src="/ui/icoon-eindig-beurt.webp" alt="" /> Einde beurt
        </button>
      )}

      {regie && (
        <div className="regie" onClick={() => setRegie(false)}>
          <div className="regie-paneel" onClick={e => e.stopPropagation()}>
            <h2>Regieknop</h2>
            <p>Alleen jij ziet dit. Voor als er iets misgaat of de avond uitloopt.</p>
            <RegieKnop label="Vijanden nu aan zet" onClick={() => act({ t: 'regie', token: hostToken, actie: 'vijandbeurt' })} />
            <RegieKnop label="Gevecht winnen (inkorten)" onClick={() => act({ t: 'regie', token: hostToken, actie: 'winnen' })} />
            <RegieKnop label="Gevecht opnieuw" onClick={() => act({ t: 'regie', token: hostToken, actie: 'herstart' })} />
            <RegieKnop label={state.settings.stem ? 'Vertellersstem uit' : 'Vertellersstem aan'} onClick={() => act({ t: 'regie', token: hostToken, actie: 'stem' })} />
            <RegieKnop label="Terug naar de lobby" onClick={() => act({ t: 'regie', token: hostToken, actie: 'lobby' })} />
            <button className="link" onClick={() => setRegie(false)}>Sluiten</button>
          </div>
        </div>
      )}
    </div>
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

const KOSTEN_NL = { actie: 'Actie', bonus: 'Bonusactie', gratis: 'Gratis' };

/** Eigen icoon per vaardigheid waar dat kan, anders een icoon per soort. */
const ICOON: Record<string, string> = {
  handbijl: 'bijl',
  korte_boog: 'boog',
  strijdhamer: 'hamer',
  blussen: 'emmer',
  golf_van_actie: 'bliksem',
  sprinten: 'beweeg',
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

function Acties({ gs, me, mode, setMode, canAct, onCursor, send }: {
  gs: GameState;
  me: Unit;
  mode: Mode;
  setMode: (m: Mode) => void;
  canAct: boolean;
  onCursor: (m: 'move' | 'aim' | 'none', x: number, y: number, abilityId?: string) => void;
  send: Send;
}) {
  const held = getHeld(me.id);
  const vs = held.vaardigheden.map(getVaardigheid);

  if (mode.m === 'lopen') return <Lopen gs={gs} me={me} onCursor={onCursor} onBack={() => setMode({ m: 'hand' })} onGo={to => send({ t: 'move', to })} />;
  if (mode.m === 'doel') return <Doelen gs={gs} me={me} v={mode.v} onCursor={onCursor} onBack={() => setMode({ m: 'hand' })} onPick={targetId => (mode.v.gooien ? setMode({ m: 'gooi', v: mode.v, targetId }) : send({ t: 'ability', abilityId: mode.v.id, targetId }))} />;
  if (mode.m === 'mik') return <Mikken gs={gs} me={me} v={mode.v} onCursor={onCursor} onBack={() => setMode({ m: 'hand' })} onPick={point => (mode.v.gooien ? setMode({ m: 'gooi', v: mode.v, point }) : send({ t: 'ability', abilityId: mode.v.id, point }))} />;
  if (mode.m === 'gooi') return <Gooien v={mode.v} color={me.color} onBack={() => setMode({ m: 'hand' })} onThrow={thr => send({ t: 'ability', abilityId: mode.v.id, targetId: mode.targetId, point: mode.point, throw: thr })} />;

  const play = (v: Vaardigheid) => {
    if (v.doel === 'vijand' || (v.doel === 'bondgenoot' && v.doelen === 1)) setMode({ m: 'doel', v });
    else if (v.doel === 'gebied' || v.doel === 'plek') setMode({ m: 'mik', v });
    else if (v.doel === 'vuur') {
      const near = gs.fire.map(unkey).filter(c => distM(me, c) <= v.bereik);
      if (near.length) void send({ t: 'ability', abilityId: v.id, point: near[0] });
    } else if (v.gooien) setMode({ m: 'gooi', v });
    else void send({ t: 'ability', abilityId: v.id });
  };

  const info = mode.m === 'info' ? mode.v : null;
  const moveBlock = !canAct ? 'Niet jouw beurt.' : me.turn.move <= 0 ? 'Je beweging is op.' : null;

  return (
    <div className="hand">
      <Kaart
        naam="Lopen"
        icoon="beweeg"
        kosten={`${fmtM(me.turn.move)} over`}
        kleur="#3f6a3a"
        block={moveBlock}
        open={info === 'lopen'}
        uitleg="Sleep met je vinger over het vlak. Op tafel loopt een markering mee vanaf je held. Groen kan, rood kan niet."
        onOpen={() => setMode(info === 'lopen' ? { m: 'hand' } : { m: 'info', v: 'lopen' })}
        onPlay={() => setMode({ m: 'lopen' })}
      />
      {vs.map(v => {
        const block = !canAct ? 'Niet jouw beurt.' : abilityBlock(gs, me, v) ?? geenDoel(gs, me, v);
        const kosten = [KOSTEN_NL[v.kosten], v.plaats ? `plaats ${v.plaats}` : null, v.max ? `${v.max - (me.uses[v.id] ?? 0)}x over` : null, v.bereik > 1.5 ? fmtM(v.bereik) : null].filter(Boolean).join(' · ');
        return (
          <Kaart
            key={v.id}
            naam={v.naam}
            icoon={iconFor(v)}
            kosten={kosten}
            kleur={v.kleur}
            block={block}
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

/** Een aanval zonder vijand binnen bereik heeft geen zin: zeg dat al op de kaart. */
function geenDoel(gs: GameState, me: Unit, v: Vaardigheid): string | null {
  if (v.doel !== 'vijand') return null;
  const t = terrainOf(gs.sceneId);
  const ok = gs.units.some(u => u.side === 'vijand' && !u.dead && distM(me, u) <= v.bereik && hasSight(t, me, u));
  return ok ? null : `Geen vijand binnen bereik (${fmtM(v.bereik)}). Loop eerst dichterbij.`;
}

function Kaart(p: { naam: string; icoon: string; kosten: string; kleur: string; block: string | null; open: boolean; uitleg: string; onOpen: () => void; onPlay: () => void }) {
  const start = useRef<{ y: number; t: number } | null>(null);
  const [veeg, setVeeg] = useState<number | null>(null);
  return (
    <div
      className={`kaart ${p.block ? 'dicht' : ''} ${p.open ? 'open' : ''} ${veeg !== null && veeg < -8 && !p.block ? 'veeg' : veeg !== null ? 'vast' : ''}`}
      style={{ ['--kaartkleur' as string]: p.kleur, ['--veeg' as string]: Math.max(-90, veeg ?? 0) }}
      onPointerDown={e => {
        start.current = { y: e.clientY, t: performance.now() };
        setVeeg(0);
      }}
      onPointerMove={e => start.current && setVeeg(Math.min(0, e.clientY - start.current.y))}
      onPointerCancel={() => {
        start.current = null;
        setVeeg(null);
      }}
      onPointerLeave={() => !start.current && setVeeg(null)}
      onPointerUp={e => {
        const s = start.current;
        start.current = null;
        setVeeg(null);
        // Omhoog vegen speelt de kaart meteen.
        if (s && s.y - e.clientY > 50 && !p.block) {
          vibrate(25);
          p.onPlay();
        }
      }}
    >
      <span className="kaart-glans" aria-hidden />
      <button className="kaart-kop" onClick={p.onOpen}>
        <img src={`/ui/icoon-${p.icoon}.webp`} alt="" />
        <span>
          <b>{p.naam}</b>
          <small>{p.kosten}</small>
        </span>
      </button>
      {p.open && (
        <div className="kaart-meer">
          <p>{p.uitleg}</p>
          {p.block ? <p className="reden">{p.block}</p> : <button className="speel" onClick={() => { vibrate(25); p.onPlay(); }}>Speel {p.naam}</button>}
        </div>
      )}
    </div>
  );
}

/** Touchpad: slepen verplaatst een markering op de beamer. */
function Touchpad({ start, onMove, hint, bounds }: { start: Cell; onMove: (c: { x: number; y: number }) => void; hint: string; bounds: { cols: number; rows: number } }) {
  const cur = useRef({ x: start.x, y: start.y });
  const last = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    cur.current = { x: start.x, y: start.y };
    onMove(cur.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start.x, start.y]);
  return (
    <div
      className="touchpad"
      onPointerDown={e => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        last.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerMove={e => {
        if (!last.current) return;
        const k = 1 / 26; // vakken per pixel
        const nx = Math.max(0, Math.min(bounds.cols - 1, cur.current.x + (e.clientX - last.current.x) * k));
        const ny = Math.max(0, Math.min(bounds.rows - 1, cur.current.y + (e.clientY - last.current.y) * k));
        last.current = { x: e.clientX, y: e.clientY };
        const before = `${Math.round(cur.current.x)},${Math.round(cur.current.y)}`;
        cur.current = { x: nx, y: ny };
        if (`${Math.round(nx)},${Math.round(ny)}` !== before) vibrate(6);
        onMove(cur.current);
      }}
      onPointerUp={() => (last.current = null)}
      onPointerCancel={() => (last.current = null)}
    >
      <span>{hint}</span>
    </div>
  );
}

function Lopen({ gs, me, onCursor, onBack, onGo }: { gs: GameState; me: Unit; onCursor: (m: 'move', x: number, y: number) => void; onBack: () => void; onGo: (c: Cell) => Promise<boolean> }) {
  const reach = useMemo(() => reachable(gs, me, me.turn.move), [gs, me]);
  const t = terrainOf(gs.sceneId);
  const [cell, setCell] = useState<Cell>({ x: me.x, y: me.y });
  const ok = reach.has(key(cell)) && !(cell.x === me.x && cell.y === me.y);
  const cost = reach.get(key(cell))?.cost;
  return (
    <div className="modus">
      <Touchpad
        start={{ x: me.x, y: me.y }}
        bounds={{ cols: t.cols, rows: t.rows }}
        hint="Sleep hier met je vinger. Kijk op tafel waar je uitkomt."
        onMove={c => {
          const r = { x: Math.round(c.x), y: Math.round(c.y) };
          setCell(r);
          onCursor('move', c.x, c.y);
        }}
      />
      <div className="modus-knoppen">
        <button onClick={onBack}>Terug</button>
        <button className="ga" disabled={!ok} onClick={() => onGo(cell)}>{ok ? `Loop hierheen (${fmtM(cost ?? 0)})` : cell.x === me.x && cell.y === me.y ? 'Sleep eerst' : 'Kan daar niet heen'}</button>
      </div>
    </div>
  );
}

function Doelen({ gs, me, v, onCursor, onBack, onPick }: { gs: GameState; me: Unit; v: Vaardigheid; onCursor: (m: 'aim', x: number, y: number, abilityId?: string) => void; onBack: () => void; onPick: (id: string) => void }) {
  const t = terrainOf(gs.sceneId);
  const list = gs.units
    .filter(u => !u.dead && (v.doel === 'vijand' ? u.side === 'vijand' : u.side === 'held'))
    .map(u => {
      const d = distM(me, u);
      const sight = u.id === me.id || hasSight(t, me, u);
      const why = d > v.bereik ? `te ver (${fmtM(d)})` : !sight ? 'niet te zien' : v.genezing && u.hp >= u.maxHp ? 'helemaal fit' : null;
      return { u, d, why };
    })
    .sort((a, b) => Number(!!a.why) - Number(!!b.why) || a.d - b.d);
  const [sel, setSel] = useState<string | null>(list.find(x => !x.why)?.u.id ?? null);
  useEffect(() => {
    const u = gs.units.find(x => x.id === sel);
    if (u) onCursor('aim', u.x, u.y, v.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);
  return (
    <div className="modus">
      <p className="modus-titel">{v.naam}: kies een doel</p>
      {!list.some(x => !x.why) && <p className="modus-leeg">Niemand binnen bereik ({fmtM(v.bereik)}). Loop eerst dichterbij.</p>}
      <div className="doelen">
        {list.map(({ u, d, why }) => (
          <button key={u.id} className={`doel ${sel === u.id ? 'gekozen' : ''}`} disabled={!!why} onClick={() => setSel(u.id)}>
            <img className="doel-beeld" src={portret(u)} alt="" />
            <span className="doel-naam"><b>{u.short}{u.id === me.id ? ' (jij)' : ''}</b><small>{u.side === 'vijand' ? `${u.letter}${/(\d+)$/.exec(u.short)?.[1] ?? ''} op tafel · pantser ${u.ac}` : `${u.hp}/${u.maxHp} leven`}</small></span>
            <span className="afstand">{why ?? fmtM(d)}</span>
          </button>
        ))}
      </div>
      <div className="modus-knoppen">
        <button onClick={onBack}>Terug</button>
        <button className="ga" disabled={!sel} onClick={() => sel && onPick(sel)}>{v.gooien ? 'Kies en gooi' : 'Doen'}</button>
      </div>
    </div>
  );
}

function Mikken({ gs, me, v, onCursor, onBack, onPick }: { gs: GameState; me: Unit; v: Vaardigheid; onCursor: (m: 'aim', x: number, y: number, abilityId?: string) => void; onBack: () => void; onPick: (c: Cell) => void }) {
  const t = terrainOf(gs.sceneId);
  // Begin bij de dichtstbijzijnde vijand (gebied) of bij jezelf (plek).
  const start = useMemo(() => {
    if (v.doel === 'gebied') {
      const f = gs.units.filter(u => u.side === 'vijand' && !u.dead).sort((a, b) => distM(me, a) - distM(me, b))[0];
      if (f && distM(me, f) <= v.bereik) return { x: f.x, y: f.y };
    }
    return { x: me.x, y: me.y };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [cell, setCell] = useState<Cell>(start);
  const inRange = distM(me, cell) <= v.bereik && !(cell.x === me.x && cell.y === me.y);
  const hits = v.vorm && inRange ? areaFor(gs, me, cell, v.vorm).filter(c => gs.units.some(u => !u.dead && u.id !== me.id && u.x === c.x && u.y === c.y)).length : 0;
  const friends = v.vorm && inRange ? gs.units.filter(u => u.side === 'held' && u.id !== me.id && areaFor(gs, me, cell, v.vorm!).some(c => c.x === u.x && c.y === u.y)).length : 0;
  let label = inRange ? (v.doel === 'plek' ? 'Hierheen' : `Hier (${hits} geraakt)`) : 'Buiten bereik';
  if (friends) label += `, pas op: ${friends} vriend${friends > 1 ? 'en' : ''}`;
  return (
    <div className="modus">
      <p className="modus-titel">{v.naam}: mik op de tafel</p>
      <Touchpad start={start} bounds={{ cols: t.cols, rows: t.rows }} hint="Sleep om te mikken. De vorm staat op tafel." onMove={c => { setCell({ x: Math.round(c.x), y: Math.round(c.y) }); onCursor('aim', c.x, c.y, v.id); }} />
      <div className="modus-knoppen">
        <button onClick={onBack}>Terug</button>
        <button className="ga" disabled={!inRange} onClick={() => onPick(cell)}>{label}</button>
      </div>
    </div>
  );
}

/** De worp: veeg de steen omhoog, de tafel op. */
function Gooien({ v, color, onBack, onThrow }: { v: Vaardigheid; color: string; onBack: () => void; onThrow: (t: Throw) => Promise<boolean> }) {
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [gone, setGone] = useState(false);
  const [hint, setHint] = useState('Veeg de steen omhoog, de tafel op');
  const s = useRef<{ x: number; y: number; t: number } | null>(null);
  const die = v.aanval ? 20 : v.schade ? Number(v.schade.dobbel.match(/d(\d+)/)?.[1] ?? 20) : v.genezing ? Number(v.genezing.match(/d(\d+)/)?.[1] ?? 8) : 20;
  return (
    <div className="modus gooi">
      <p className="modus-titel">{v.naam}: gooi de d{die}</p>
      <div
        className="gooivlak"
        onPointerDown={e => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          s.current = { x: e.clientX, y: e.clientY, t: performance.now() };
        }}
        onPointerMove={e => s.current && setDrag({ x: e.clientX - s.current.x, y: Math.min(40, e.clientY - s.current.y) })}
        onPointerUp={async e => {
          const st = s.current;
          s.current = null;
          if (!st) return;
          const dx = e.clientX - st.x;
          const dy = e.clientY - st.y;
          const dt = Math.max(60, performance.now() - st.t);
          if (dy > -60) {
            setDrag({ x: 0, y: 0 });
            setHint('Harder omhoog vegen!');
            return;
          }
          const len = Math.hypot(dx, dy);
          const power = Math.min(1, len / dt / 2 + 0.2);
          setGone(true);
          vibrate([30, 40, 20]);
          const ok = await onThrow({ dx: dx / len, dy: dy / len, power });
          if (!ok) {
            setGone(false);
            setDrag({ x: 0, y: 0 });
          }
        }}
      >
        <div className={`steen ${gone ? 'weg' : ''}`} style={{ transform: gone ? undefined : `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 3}deg)`, ['--steenkleur' as string]: color }}>
          <img src="/ui/d20.webp" alt="" draggable={false} />
          <b>d{die}</b>
        </div>
        <span className="gooi-hint">{gone ? 'Kijk naar de tafel!' : hint}</span>
      </div>
      {!gone && <div className="modus-knoppen"><button onClick={onBack}>Terug</button></div>}
    </div>
  );
}
