'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { content, getHeld, getScene } from '@embers/content';
import { eventMs, type Corner, type GameEvent, type Unit } from '@embers/engine';
import { useRoom } from '@/lib/client/useRoom';
import type { CursorMsg, PublicState } from '@/lib/shared/net';
import type { Stage } from './pixi/stage';

interface Narration {
  id: number;
  spreker?: string;
  tekst: string;
  shown: number;
  /** Hoe lang deze tekst in beeld blijft (gelijk aan de tijd die de server rekent) */
  ms: number;
}

const CORNERS: Corner[] = ['linksboven', 'rechtsboven', 'linksonder', 'rechtsonder'];

export default function Tafel({ code }: { code: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const [stageReady, setStageReady] = useState(false);
  const [narr, setNarr] = useState<Narration | null>(null);
  const [banner, setBanner] = useState<{ id: number; text: string; sub?: string } | null>(null);
  const [hpOverride, setHpOverride] = useState<Record<string, number>>({});
  const [flashes, setFlashes] = useState<Record<string, 'schade' | 'genezing'>>({});
  const [lastRolls, setLastRolls] = useState<Record<string, string>>({});
  const [qr, setQr] = useState<string>('');
  const pendingRef = useRef<{ events: GameEvent[]; state: PublicState }[]>([]);
  const stateRef = useRef<PublicState | null>(null);
  const [showEnd, setShowEnd] = useState(false);

  const onEvents = useCallback((events: GameEvent[], state: PublicState) => {
    if (stageRef.current) stageRef.current.play(events, state);
    else pendingRef.current.push({ events, state });
  }, []);
  const onCursor = useCallback((c: CursorMsg) => stageRef.current?.cursor(c), []);
  const room = useRoom(code, { onEvents, onCursor });
  const { state, info } = room;
  stateRef.current = state;

  // Pixi starten zodra we weten welke scène er speelt.
  const sceneId = state?.sceneId;
  useEffect(() => {
    if (!sceneId || !hostRef.current) return;
    let alive = true;
    let st: Stage | null = null;
    (async () => {
      const { Stage } = await import('./pixi/stage');
      st = new Stage();
      await st.init(hostRef.current!, sceneId);
      if (!alive) return st.destroy();
      stageRef.current = st;
      st.onEvent = e => handleEvent(e);
      st.onIdle = () => {
        setHpOverride({});
        if (stateRef.current?.phase === 'afloop') setShowEnd(true);
      };
      if (stateRef.current) st.sync(stateRef.current);
      for (const p of pendingRef.current.splice(0)) st.play(p.events, p.state);
      setStageReady(true);
    })();
    return () => {
      alive = false;
      st?.destroy();
      stageRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneId]);

  useEffect(() => {
    if (state && stageRef.current && !stageRef.current.busy) stageRef.current.sync(state);
    if (state?.phase !== 'afloop') setShowEnd(false);
    else if (stageRef.current && !stageRef.current.busy) setShowEnd(true);
  }, [state]);

  // QR-code naar de telefoonpagina
  useEffect(() => {
    if (!info) return;
    const url = `${info.joinOrigin}/speel/${code}`;
    QRCode.toDataURL(url, { margin: 1, width: 520, color: { dark: '#1b120b', light: '#f6e8d2' } }).then(setQr);
  }, [info, code]);

  const speak = useCallback((text: string, spreker?: string) => {
    if (!stateRef.current?.settings.stem || typeof speechSynthesis === 'undefined') return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'nl-NL';
    const voices = speechSynthesis.getVoices().filter(v => v.lang.startsWith('nl'));
    if (voices.length) u.voice = voices[spreker ? Math.min(1, voices.length - 1) : 0];
    u.rate = 1.02;
    u.pitch = spreker ? 0.85 : 1;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }, []);

  const handleEvent = (e: GameEvent) => {
    switch (e.t) {
      case 'narrate':
        setNarr({ id: e.seq, spreker: e.spreker, tekst: e.tekst, shown: 0, ms: eventMs(e) });
        speak(e.tekst, e.spreker);
        break;
      case 'phase':
        setBanner({ id: e.seq, text: e.side === 'helden' ? `Ronde ${e.round}` : 'De vijanden', sub: e.side === 'helden' ? 'De helden zijn aan zet. Kies zelf wie begint.' : 'Houd je vast.' });
        break;
      case 'damage':
      case 'heal':
        setHpOverride(o => ({ ...o, [e.unitId]: e.hp }));
        setFlashes(f => ({ ...f, [e.unitId]: e.t === 'damage' ? 'schade' : 'genezing' }));
        setTimeout(() => setFlashes(f => {
          const n = { ...f };
          delete n[e.unitId];
          return n;
        }), 700);
        break;
      case 'roll':
        if (e.kind === 'aanval' || e.kind === 'schade' || e.kind === 'genezing') {
          const kept = e.dice.find(d => d.sides === 20 && !d.dropped);
          setLastRolls(r => ({ ...r, [e.unitId]: kept ? `d20: ${kept.value} (${e.total})` : `${e.total}` }));
        }
        break;
      case 'end':
        break;
    }
  };

  // Typemachine voor de verteller
  useEffect(() => {
    if (!narr || narr.shown >= narr.tekst.length) return;
    const step = Math.max(12, Math.min(40, (narr.ms * 0.55) / narr.tekst.length));
    const t = setTimeout(() => setNarr(n => (n && n.id === narr.id ? { ...n, shown: Math.min(n.tekst.length, n.shown + 1) } : n)), step);
    return () => clearTimeout(t);
  }, [narr]);
  const narrId = narr?.id;
  const narrMs = narr?.ms ?? 0;
  useEffect(() => {
    if (narrId === undefined) return;
    const t = setTimeout(() => setNarr(n => (n?.id === narrId ? null : n)), narrMs + 200);
    return () => clearTimeout(t);
  }, [narrId, narrMs]);
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(b => (b?.id === banner.id ? null : b)), 1700);
    return () => clearTimeout(t);
  }, [banner]);

  // F = volledig scherm
  useEffect(() => {
    const k = (ev: KeyboardEvent) => {
      if (ev.key === 'f' || ev.key === 'F') {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  if (room.error && !state) return <div className="tafel-fout">{room.error}</div>;
  if (!state) return <div className="tafel-fout">Tafel {code} laden...</div>;

  const scene = getScene(state.sceneId);
  const heroes = state.units.filter(u => u.side === 'held');
  const foesLeft = state.units.filter(u => u.side === 'vijand' && !u.dead).length;
  const joinUrl = info ? `${info.joinOrigin}/speel/${code}` : '';

  return (
    <div className="tafel">
      <div ref={hostRef} className="tafel-canvas" />
      {!stageReady && <div className="tafel-laden">De taverne wordt opgebouwd...</div>}

      {state.phase === 'lobby' && (
        <div className="lobby">
          <div className="lobby-kaart">
            <h1 className="met-logo"><img className="lobby-logo" src="/ui/logo.webp" alt="Embers of the March" /></h1>
            <p className="lobby-sub">De Nacht van de Doofpot</p>
            {qr && <img className="lobby-qr" src={qr} alt={`QR-code naar ${joinUrl}`} />}
            <p className="lobby-url">Scan met je telefoon of ga naar <b>{joinUrl.replace(/^https?:\/\//, '')}</b></p>
            <p className="lobby-code">Tafelcode <b>{code}</b></p>
            <p className="lobby-hint">
              {state.players.length === 0
                ? 'Kies je held op je telefoon. Ga zitten op de hoek van je held.'
                : `${state.players.find(p => p.host)?.name ?? 'De gastheer'} start het avontuur op de telefoon.`}
            </p>
            {info?.warning && <p className="lobby-waarschuwing">{info.warning}</p>}
          </div>
          {CORNERS.map(c => {
            const held = content.helden.find(h => (HERO_CORNER as Record<string, Corner>)[h.id] === c)!;
            const p = state.players.find(x => x.heroId === held.id);
            return (
              <div key={c} className={`stoel ${c} ${p ? 'bezet' : ''}`}>
                <img src={`/tokens/${held.id}-groot.webp`} alt="" />
                <div>
                  <b>{held.naam}</b>
                  <span>{held.klasse}</span>
                  <em>{p ? `${p.name}${p.host ? ' (gastheer)' : ''}` : 'Nog vrij'}</em>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {state.phase !== 'lobby' && (
        <>
          <div className="tafel-top">
            <span className="scene-naam">{scene.naam}</span>
            {state.phase === 'gevecht' && <span>Ronde {state.round}</span>}
            <span className={`doel ${foesLeft === 0 ? 'klaar' : ''}`}>{foesLeft ? `Nog ${foesLeft} vijanden` : 'Vijanden verslagen'}</span>
            <span className={`doel ${state.flags.devos_leeft ? '' : 'mislukt'}`}>{state.flags.devos_leeft ? 'De Vos leeft' : 'De Vos is gevallen'}</span>
            <span className={`doel ${state.flags.brand_geblust ? 'klaar' : ''}`}>{state.flags.brand_geblust ? 'Brand geblust' : `Brand: ${state.fire.length} vakken`}</span>
          </div>
          {heroes.map(u => (
            <HeldenVak
              key={u.id}
              unit={u}
              corner={state.players.find(p => p.heroId === u.id)?.corner ?? 'linksonder'}
              player={state.players.find(p => p.heroId === u.id)?.name}
              hp={hpOverride[u.id] ?? u.hp}
              active={state.activeHeroId === u.id}
              flash={flashes[u.id]}
              lastRoll={lastRolls[u.id]}
              side={state.side}
            />
          ))}
        </>
      )}

      {banner && (
        <div key={banner.id} className="banner">
          <div className="banner-tekst">{banner.text}</div>
          {banner.sub && <div className="banner-sub">{banner.sub}</div>}
        </div>
      )}

      {narr && (
        <div key={narr.id} className="verteller">
          {narr.spreker && <div className="spreker">{narr.spreker}</div>}
          <div className="verteller-tekst">{narr.tekst.slice(0, narr.shown)}<span className="rest">{narr.tekst.slice(narr.shown)}</span></div>
        </div>
      )}

      {showEnd && state.afloop && (
        <div className={`afloop ${state.afloop.result}`}>
          <h2>{state.afloop.result === 'gewonnen' ? 'Overwinning' : 'Verslagen'}</h2>
          {state.afloop.tekst.map((t, i) => (
            <p key={i}>{t.spreker && <b>{t.spreker}: </b>}{t.tekst}</p>
          ))}
          <p className="afloop-hint">Dit was de taverne. De rest van de nacht volgt in de volgende versie.</p>
        </div>
      )}

      {!room.connected && state && <div className="verbinding">Verbinding herstellen...</div>}
      <button className="volledig" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>
        Volledig scherm (F)
      </button>
    </div>
  );
}

const HERO_CORNER = { bram: 'linksonder', mus: 'rechtsonder', gerda: 'linksboven', aelwen: 'rechtsboven' };

function HeldenVak(props: { unit: Unit; corner: Corner; player?: string; hp: number; active: boolean; flash?: string; lastRoll?: string; side: string }) {
  const { unit: u, corner, hp } = props;
  const h = getHeld(u.id);
  const pct = Math.max(0, Math.min(100, (100 * hp) / u.maxHp));
  const orbs: { kind: string; on: boolean; title: string }[] = [];
  for (const [lvl, max] of Object.entries(u.maxSlots)) {
    for (let i = 0; i < max; i++) orbs.push({ kind: `l${lvl}`, on: i < (u.slots[lvl] ?? 0), title: `Spreukplaats niveau ${lvl}` });
  }
  for (const vid of h.vaardigheden) {
    const v = content.vaardigheden.find(x => x.id === vid);
    if (!v?.max) continue;
    for (let i = 0; i < v.max; i++) orbs.push({ kind: 'kracht', on: i < v.max - (u.uses[vid] ?? 0), title: v.naam });
  }
  const done = props.side === 'helden' && u.turn.done && !u.down;
  return (
    <div className={`heldenvak ${corner} ${props.active ? 'actief' : ''} ${props.flash ?? ''} ${u.down ? 'neer' : ''} ${done ? 'klaar' : ''}`}>
      <img className="hv-portret" src={`/tokens/${u.id}-groot.webp`} alt="" />
      <div className="hv-inhoud">
        <div className="hv-rij">
          <b className="hv-naam">{h.naam}</b>
          <span className="hv-ac" title="Pantser">{u.ac}</span>
        </div>
        <div className="hv-rij hv-klein">
          <span>{props.player ?? h.klasse}</span>
          <span>{u.speed} m</span>
        </div>
        <div className="hv-hp"><i style={{ width: `${pct}%` }} /><span>{hp}/{u.maxHp}</span></div>
        <div className="hv-orbs">
          {orbs.map((o, i) => <span key={i} className={`orb ${o.kind} ${o.on ? '' : 'uit'}`} title={o.title} />)}
          {u.conditions.gezegend !== undefined && <span className="toestand">Gezegend</span>}
          {u.down && <span className="toestand neer">Neer</span>}
        </div>
        <div className="hv-worp">{props.active ? 'Aan zet' : done ? 'Klaar deze ronde' : props.lastRoll ? `Laatste worp ${props.lastRoll}` : ' '}</div>
      </div>
    </div>
  );
}
