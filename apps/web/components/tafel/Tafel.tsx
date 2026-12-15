'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { content, getHeld, getScene } from '@embers/content';
import { eventMs, GELUID_STANDAARD, HERO_CORNERS, type Corner, type GameEvent, type Unit } from '@embers/engine';
import { geluid, sceneMuziek, type Track } from '@/lib/client/geluid';
import { geluidBijEvent } from './geluidBijEvent';
import { useRoom } from '@/lib/client/useRoom';
import type { CursorMsg, PublicState } from '@/lib/shared/net';
import type { Stage } from './pixi/stage';
import { VerhaalBeeld } from './VerhaalBeeld';
import { portretVoor } from '@/lib/client/tokens';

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
  /** Het gevecht zelf is begonnen (eerste ronde-banner gezien); daarvoor speelt de rustige scènemuziek */
  const [gevechtLoopt, setGevechtLoopt] = useState(false);
  const [geluidAan, setGeluidAan] = useState(false);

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
    if (state?.phase !== 'gevecht') setGevechtLoopt(false);
    // Pagina herladen midden in een gevecht: geen intro meer, dus meteen gevechtsmuziek.
    else if (state.round > 0 && stageRef.current && !stageRef.current.busy) setGevechtLoopt(true);
  }, [state]);

  // Geluid: browsers willen eerst een klik of toets. Daarna houdt de geluidsmodule het bij.
  useEffect(() => {
    const go = () => geluid.ontgrendel();
    go();
    const off = geluid.onChange(() => setGeluidAan(geluid.aan));
    window.addEventListener('pointerdown', go);
    window.addEventListener('keydown', go);
    window.addEventListener('touchstart', go);
    return () => {
      off();
      window.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
      window.removeEventListener('touchstart', go);
      geluid.muziek(null);
    };
  }, []);
  const muziekVol = state?.settings.muziek ?? GELUID_STANDAARD.muziek;
  const effectVol = state?.settings.effecten ?? GELUID_STANDAARD.effecten;
  useEffect(() => geluid.volume(muziekVol, effectVol), [muziekVol, effectVol]);
  const track: Track | null = !state ? null
    : state.gestopt || state.phase === 'lobby' || state.players.some(p => p.vrij) ? 'lobby'
    : state.phase === 'afloop' && showEnd && state.afloop ? (state.afloop.result === 'gewonnen' ? 'overwinning' : 'verloren')
    : state.phase === 'verhaal' && state.verhaal ? sceneMuziek(state.verhaal.scene).rust
    : gevechtLoopt || state.phase === 'afloop' ? sceneMuziek(state.sceneId).gevecht
    : sceneMuziek(state.sceneId).rust;
  useEffect(() => geluid.muziek(track), [track]);

  // QR-code naar de telefoonpagina
  useEffect(() => {
    if (!info) return;
    const url = `${info.joinOrigin}/speel/${code}`;
    QRCode.toDataURL(url, { margin: 4, width: 520, color: { dark: '#1b120b', light: '#f6e8d2' } }).then(setQr);
  }, [info, code]);

  const speak = useCallback((text: string, spreker?: string) => {
    if (!stateRef.current?.settings.stem || typeof speechSynthesis === 'undefined') return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'nl-NL';
    const voices = speechSynthesis.getVoices().filter(v => v.lang.startsWith('nl'));
    if (voices.length) u.voice = voices[spreker ? Math.min(1, voices.length - 1) : 0];
    u.rate = 1.02;
    u.pitch = spreker ? 0.85 : 1;
    // Muziek zakt onder de stem en komt daarna rustig terug.
    const terug = setTimeout(() => geluid.duik(false), Math.min(15000, 2500 + text.length * 90));
    u.onstart = () => geluid.duik(true);
    u.onend = u.onerror = () => {
      clearTimeout(terug);
      geluid.duik(false);
    };
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }, []);

  const handleEvent = (e: GameEvent) => {
    geluidBijEvent(e, stateRef.current);
    switch (e.t) {
      case 'narrate':
        setNarr({ id: e.seq, spreker: e.spreker, tekst: e.tekst, shown: 0, ms: eventMs(e) });
        speak(e.tekst, e.spreker);
        break;
      case 'phase':
        setGevechtLoopt(true);
        setBanner({ id: e.seq, text: `Round ${e.round}`, sub: 'Volg de volgorde bovenaan.' });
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
  const actief = state.activeHeroId ? heroes.find(u => u.id === state.activeHeroId) : null;
  // Tv: alles rechtop voor mensen op de bank. Tafel: beamer van boven, spelers rondom.
  const tv = state.settings.scherm === 'tv';
  // Na hervatten: helden wachten tot hun speler ze terugneemt.
  const terug = state.phase !== 'lobby' && state.players.some(p => p.vrij);
  const nu = state.activeId ? state.units.find(u => u.id === state.activeId) : null;
  const beurtTekst = state.phase !== 'gevecht' ? '' : state.initWacht ? 'Gooi Initiative' : nu ? `${nu.short} aan zet` : actief ? `${actief.short} aan zet` : '';

  return (
    <div className={`tafel ${tv ? 'tv' : 'beamer'} ${state.phase === 'gevecht' || state.phase === 'afloop' ? 'met-stroken' : ''}`}>
      <div ref={hostRef} className="tafel-canvas" />
      {!stageReady && <div className="tafel-laden">De taverne wordt opgebouwd...</div>}

      {state.gestopt && (
        <div className="lobby opgeslagen">
          <div className="lobby-kaart">
            <h1 className="met-logo"><img className="lobby-logo" src="/ui/logo.webp" alt="Embers of the March" /></h1>
            <p className="lobby-sub">De avond is opgeslagen</p>
            <p className="lobby-hint">{scene.naam}{state.phase === 'gevecht' && state.round > 0 ? `, round ${state.round}` : ''}. {state.players.map(p => `${p.name} (${getHeld(p.heroId).roepnaam})`).join(', ')}.</p>
            <p className="lobby-url">Volgende keer: scan de QR op het grote scherm, kies <b>Verder spelen</b> en dan deze avond.</p>
            <p className="lobby-code">Tot de volgende keer!</p>
          </div>
        </div>
      )}

      {!state.gestopt && (state.phase === 'lobby' || terug) && (
        <div className={`lobby ${terug ? 'terug' : ''}`}>
          <div className="lobby-kaart">
            <h1 className="met-logo"><img className="lobby-logo" src="/ui/logo.webp" alt="Embers of the March" /></h1>
            {terug && <p className="lobby-sub">Welkom terug! Neem je held weer op.</p>}
            <h2 className="lobby-oproep">Spelers, scan deze code</h2>
            {qr && <img className="lobby-qr" src={qr} alt={`QR-code naar ${joinUrl}`} />}
            <p className="lobby-url">Scan met je telefoon of ga naar <b>{joinUrl.replace(/^https?:\/\//, '')}</b></p>
            <p className="lobby-code">Tafelcode <b>{code}</b></p>
            <p className="lobby-hint">
              {terug
                ? `Nog terug te nemen: ${state.players.filter(p => p.vrij).map(p => getHeld(p.heroId).roepnaam).join(', ')}. Speelt iemand niet mee? Neem die held erbij op een andere telefoon.`
                : state.players.length === 0
                ? tv ? 'Kies je held op je telefoon.' : 'Kies je held op je telefoon. Ga zitten op de hoek van je held.'
                : `${state.players.length} van 4 helden gekozen. ${state.players.find(p => p.host)?.name ?? 'De gastheer'} start op de telefoon.`}
            </p>
            {info?.warning && <p className="lobby-waarschuwing">{info.warning}</p>}
          </div>
          {CORNERS.map(c => {
            const held = content.helden.find(h => HERO_CORNERS[h.id] === c)!;
            const p = state.players.find(x => x.heroId === held.id);
            if (terug && !p) return null;
            return (
              <div key={c} className={`stoel ${c} ${p && !p.vrij ? 'bezet' : ''}`}>
                <img src={`/tokens/${held.id}-groot.webp`} alt="" />
                <div>
                  <b>{held.naam}</b>
                  <span>{held.klasse}</span>
                  <em>{p?.vrij ? `Wacht op ${p.name}` : p ? `${p.name}${p.host ? ' (gastheer)' : ''}` : 'Nog vrij'}</em>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {state.phase === 'verhaal' && state.verhaal && !state.gestopt && !terug && <VerhaalBeeld state={state} />}

      {(state.phase === 'gevecht' || state.phase === 'afloop') && (
        <>
          {(() => {
            const vak = (c: Corner) => {
              const u = heroes.find(h => (state.players.find(p => p.heroId === h.id)?.corner ?? HERO_CORNERS[h.id]) === c);
              return u ? (
                <HeldenVak key={c} unit={u} hp={hpOverride[u.id] ?? u.hp} active={state.activeHeroId === u.id} flash={flashes[u.id]} side={state.side} />
              ) : <div key={c} className="strook-held leeg" />;
            };
            const midden = (
              <div className="strook-midden">
                <span className="strook-ronde">{state.phase === 'gevecht' && state.round > 0 ? `Round ${state.round}` : scene.naam}</span>
                <span className="strook-beurt">{beurtTekst}</span>
                <span className="strook-doelen">
                  <span className={foesLeft === 0 ? 'klaar' : ''}>{foesLeft ? `${foesLeft} vijanden` : 'Vijanden verslagen'}</span>
                  <span className={state.flags.devos_leeft ? '' : 'mislukt'}>{state.flags.devos_leeft ? 'The Fox leeft' : 'The Fox gevallen'}</span>
                  <span className={state.flags.brand_geblust ? 'klaar' : 'vuur'}>{state.flags.brand_geblust ? 'Brand geblust' : `${state.fire.length} vakken vuur`}</span>
                </span>
              </div>
            );
            if (tv) {
              // Tv: bovenaan de stand, onderaan alle vier de helden naast elkaar, alles rechtop.
              return (
                <>
                  <div className="strook boven">{midden}</div>
                  <div className="strook onder">{CORNERS.filter(c => heroes.some(h => (state.players.find(p => p.heroId === h.id)?.corner ?? HERO_CORNERS[h.id]) === c)).map(vak)}</div>
                </>
              );
            }
            return (['boven', 'onder'] as const).map(kant => {
              // Boven zit je aan de overkant: de strook staat 180° gedraaid, dus rechts komt eerst.
              const hoeken: Corner[] = kant === 'boven' ? ['rechtsboven', 'linksboven'] : ['linksonder', 'rechtsonder'];
              return (
                <div key={kant} className={`strook ${kant}`}>
                  {vak(hoeken[0])}
                  {midden}
                  {vak(hoeken[1])}
                </div>
              );
            });
          })()}
        </>
      )}

      {state.phase === 'gevecht' && !state.gestopt && !terug && (state.initWacht ? <InitWacht state={state} /> : <Volgorde state={state} />)}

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
          <p className="afloop-hint">{state.verhaal ? 'De gastheer gaat verder op de telefoon.' : 'Dit was de taverne.'}</p>
        </div>
      )}

      {!geluidAan && (muziekVol > 0 || effectVol > 0) && (
        <button className="geluid-aan" onClick={() => geluid.ontgrendel()}>Klik hier voor muziek en geluid</button>
      )}

      {!room.connected && state && <div className="verbinding">Verbinding herstellen...</div>}
      <button className="volledig" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>
        Volledig scherm (F)
      </button>
    </div>
  );
}

/** Heldenzone in de strook: portret, roepnaam, leven en één status. De rest staat op de telefoon. */
function HeldenVak(props: { unit: Unit; hp: number; active: boolean; flash?: string; side: string }) {
  const { unit: u, hp } = props;
  const h = getHeld(u.id);
  const pct = Math.max(0, Math.min(100, (100 * hp) / u.maxHp));
  const done = u.turn.done && !u.down;
  const status = u.down ? 'Unconscious' : props.active ? 'Aan zet' : done ? 'Klaar' : '';
  return (
    <div className={`strook-held ${props.active ? 'actief' : ''} ${props.flash ?? ''} ${u.down ? 'neer' : ''} ${done ? 'klaar' : ''}`} style={{ ['--kleur' as string]: u.color }}>
      <img className="sh-portret" src={`/tokens/${u.id}-groot.webp`} alt="" />
      <div className="sh-inhoud">
        <div className="sh-rij">
          <b className="sh-naam">{h.roepnaam}</b>
          {status && <span className={`sh-status ${u.down ? 'neer' : props.active ? 'aan' : ''}`}>{status}</span>}
        </div>
        <div className="sh-hp"><i style={{ width: `${pct}%` }} /><span>{hp}/{u.maxHp}</span></div>
      </div>
    </div>
  );
}

/** Begin van een gevecht: wie heeft Initiative al gegooid? */
function InitWacht({ state }: { state: PublicState }) {
  const helden = state.units.filter(u => u.side === 'held');
  return (
    <div className="init-bord">
      <h2>Initiative</h2>
      <p>Gooi de d20 op je telefoon. Hoog begint.</p>
      <ul>
        {helden.map(u => (
          <li key={u.id} className={state.init?.[u.id] !== undefined ? 'klaar' : ''} style={{ ['--kleur' as string]: u.color }}>
            <img src={`/tokens/${u.id}-groot.webp`} alt="" />
            <b>{u.short}</b>
            <em>{state.init?.[u.id] ?? '...'}</em>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Beurtvolgorde: wie nu aan zet is staat groot, daarna de rest van de ronde, dan wie al geweest is. */
function Volgorde({ state }: { state: PublicState }) {
  const order = (state.order ?? []).map(id => state.units.find(u => u.id === id)).filter((u): u is Unit => !!u && !u.dead);
  if (!order.length) return null;
  const i = Math.max(0, order.findIndex(u => u.id === state.activeId));
  // Draai de lijst zodat wie aan zet is vooraan staat.
  const rij = [...order.slice(i), ...order.slice(0, i)];
  return (
    <ol className="volgorde" aria-label="Beurtvolgorde">
      {rij.map((u, n) => {
        const portret = u.side === 'held' ? `/tokens/${u.id}-groot.webp` : portretVoor(u.defId);
        const geweest = n > 0 && n >= order.length - i;
        return (
          <li key={u.id} className={`${n === 0 ? 'nu' : ''} ${u.side} ${u.down ? 'neer' : ''} ${geweest ? 'geweest' : ''}`} style={{ ['--kleur' as string]: u.color }}>
            {portret ? <img src={portret} alt="" /> : <span className="vg-letter">{u.letter}</span>}
            {n === 0 && <b>{u.short}</b>}
            <em>{state.init?.[u.id] ?? ''}</em>
          </li>
        );
      })}
    </ol>
  );
}
