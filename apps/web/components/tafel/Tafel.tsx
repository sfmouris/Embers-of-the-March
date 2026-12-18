'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { content, getHeld, getScene } from '@embers/content';
import { eventMs, GELUID_STANDAARD, HERO_CORNERS, ongelezen, type Corner, type GameEvent, type Unit } from '@embers/engine';
import { geluid, sceneMuziek, type Track } from '@/lib/client/geluid';
import { geluidBijEvent } from './geluidBijEvent';
import { useRoom } from '@/lib/client/useRoom';
import type { CursorMsg, PublicState } from '@/lib/shared/net';
import type { Stage } from './pixi/stage';
import { VerhaalBeeld } from './VerhaalBeeld';
import { Verteller, typeDuur, type Narration } from './Verteller';
import { portretVoor } from '@/lib/client/tokens';
import { questVan, GevechtDoel, type DoelVorm } from '../Quest';
import { useWakker } from '@/lib/client/wakker';


const CORNERS: Corner[] = ['linksboven', 'rechtsboven', 'linksonder', 'rechtsonder'];

export default function Tafel({ code }: { code: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const [stageReady, setStageReady] = useState(false);
  const [narr, setNarr] = useState<Narration | null>(null);
  const [banner, setBanner] = useState<{ id: number; text: string; sub?: string } | null>(null);
  /** Wie Heroic Inspiration heeft, zoals het grote scherm het al heeft laten zien (loopt niet voor op de worp). */
  const [insp, setInsp] = useState<string[]>([]);
  const [hpOverride, setHpOverride] = useState<Record<string, number>>({});
  const [flashes, setFlashes] = useState<Record<string, 'schade' | 'genezing'>>({});
  const [lastRolls, setLastRolls] = useState<Record<string, string>>({});
  const [qr, setQr] = useState<string>('');
  const pendingRef = useRef<{ events: GameEvent[]; state: PublicState }[]>([]);
  const stateRef = useRef<PublicState | null>(null);
  const [showEnd, setShowEnd] = useState(false);
  /** Het gevecht zelf is begonnen (eerste ronde-banner gezien); daarvoor speelt de rustige scènemuziek */
  const [gevechtLoopt, setGevechtLoopt] = useState(false);
  const [volledig, setVolledig] = useState(false);
  useWakker();
  /** Worpen (Initiative, proef in het verhaal) die nog over het scherm rollen: het getal pas tonen als de steen ligt */
  const [initRolt, setInitRolt] = useState<string[]>([]);
  /** Personages die nog gaan spreken maar nog niet op het scherm aan de beurt waren: die staan nog niet op de kaart. */
  const [komtNog, setKomtNog] = useState<string[]>([]);

  const onEvents = useCallback((events: GameEvent[], state: PublicState) => {
    const rollen = events.filter(e => e.t === 'roll' && (e.kind === 'initiatief' || e.kind === 'proef')).map(e => (e as Extract<GameEvent, { t: 'roll' }>).unitId);
    if (rollen.length) setInitRolt(r => [...r, ...rollen]);
    const sprekers = events.flatMap(e => (e.t === 'narrate' && e.wie ? [e.wie] : []));
    if (sprekers.length) setKomtNog(k => [...k, ...sprekers]);
    // HP-balken houden de oude waarde tot de treffer echt te zien is (damage/heal-event), daarna volgt de stand.
    const oud = stateRef.current;
    if (oud && events.some(e => e.t === 'damage' || e.t === 'heal')) {
      setHpOverride(o => {
        const n = { ...o };
        for (const u of oud.units) if (n[u.id] === undefined) n[u.id] = u.hp;
        return n;
      });
    }
    if (stageRef.current) stageRef.current.play(events, state);
    else pendingRef.current.push({ events, state });
  }, []);
  const onCursor = useCallback((c: CursorMsg) => {
    // De gastheer test vanaf zijn telefoon of het geluid via de tv/Chromecast komt.
    if (c.mode === 'geluidtest') return void geluid.speel('natuurlijk-20');
    stageRef.current?.cursor(c);
  }, []);
  const room = useRoom(code, { onEvents, onCursor });
  const { state, info } = room;
  stateRef.current = state;

  // Pixi starten zodra we weten welke scène er speelt.
  const sceneId = state?.sceneId;
  // Begint er een gevecht terwijl een proefworp nog rolt, dan wacht het nieuwe veld tot de steen ligt.
  // Anders verdwijnt de worp midden in de lucht en ziet de groep de uitslag niet.
  const [veldScene, setVeldScene] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!sceneId || sceneId === veldScene) return;
    const t0 = performance.now();
    const kijk = () => {
      // Gooit de hele groep tegelijk, dan rollen er vier stenen na elkaar: ruim 10 seconden. Daarna is het een vangnet.
      if (stageRef.current?.proefLoopt && performance.now() - t0 < 15000) return;
      setVeldScene(sceneId);
    };
    const t = setInterval(kijk, 100);
    kijk();
    return () => clearInterval(t);
  }, [sceneId, veldScene]);
  const wisselt = !!sceneId && !!veldScene && sceneId !== veldScene;
  useEffect(() => {
    const sceneId = veldScene;
    if (!sceneId || !hostRef.current) return;
    let alive = true;
    let st: Stage | null = null;
    (async () => {
      const { Stage } = await import('./pixi/stage');
      st = new Stage();
      await st.init(hostRef.current!, sceneId);
      if (!alive) return st.destroy();
      stageRef.current = st;
      st.setCasten(!!stateRef.current?.settings.casten);
      st.setVerhaal(stateRef.current?.phase === 'verhaal');
      st.onEvent = e => handleEvent(e);
      st.leesTot = () => stateRef.current?.gelezen ?? Infinity;
      st.onIdle = () => {
        setInsp(stateRef.current?.inspiratie ?? []);
        setHpOverride({});
        setKomtNog([]);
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
  }, [veldScene]);

  const casten = !!state?.settings.casten;
  useEffect(() => {
    if (stageReady) stageRef.current?.setCasten(casten);
  }, [casten, stageReady]);

  const inVerhaal = state?.phase === 'verhaal' || (wisselt && !!state?.verhaal);
  useEffect(() => {
    if (stageReady) stageRef.current?.setVerhaal(inVerhaal);
  }, [inVerhaal, stageReady]);

  useEffect(() => {
    if (state && stageRef.current) stageRef.current.sync(state);
    if (state && !stageRef.current?.busy) setInsp(state.inspiratie ?? []);
    if (state?.phase !== 'afloop') setShowEnd(false);
    else if (stageRef.current && !stageRef.current.busy) setShowEnd(true);
    if (state?.phase !== 'gevecht') setGevechtLoopt(false);
    // Pagina herladen midden in een gevecht: geen intro meer, dus meteen gevechtsmuziek.
    else if (state.round > 0 && stageRef.current && !stageRef.current.busy) setGevechtLoopt(true);
  }, [state]);

  // Geluid: browsers willen eerst een klik of toets op dit scherm. Dat gebeurt stil, zonder knop in beeld;
  // de gastheer ziet in zijn instellingen of het grote scherm al geluid geeft.
  const geluidAanRef = useRef(false);
  useEffect(() => {
    const go = () => geluid.ontgrendel();
    go();
    const off = geluid.onChange(() => { geluidAanRef.current = geluid.aan; });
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


  const handleEvent = (e: GameEvent) => {
    geluidBijEvent(e, stateRef.current);
    switch (e.t) {
      case 'roll':
        if (e.kind === 'initiatief' || e.kind === 'proef') {
          const id = e.unitId;
          setTimeout(() => setInitRolt(r => r.filter(x => x !== id)), Math.min(1600, eventMs(e) * 0.65));
        }
        break;
      case 'narrate': {
        // Al weggetikt voor het scherm eraan toe was (tekst overgeslagen): niet meer tonen of laten horen.
        const al = (stateRef.current?.gelezen ?? -1) >= e.seq;
        if (!al) setNarr({ id: e.seq, spreker: e.spreker, wie: e.wie, nieuw: e.nieuw, tekst: e.tekst });
        if (e.wie) {
          const wie = e.wie;
          setKomtNog(k => { const i = k.indexOf(wie); return i < 0 ? k : [...k.slice(0, i), ...k.slice(i + 1)]; });
        }
        // Brabbelstem zolang de tekst uittypt.
        if (!al && stateRef.current?.settings.stem !== false) geluid.brabbel(e.wie ?? e.spreker, e.tekst.length, typeDuur(e.tekst));
        break;
      }
      case 'kreet':
        // Vijand roept iets: zelfde brabbelstem als bij verteltekst.
        if (stateRef.current?.settings.stem !== false) geluid.brabbel(stateRef.current?.units.find(u => u.id === e.unitId)?.defId, e.tekst.length, 1200);
        break;
      case 'toast':
        if (e.kop) {
          setBanner({ id: e.seq, text: e.kop, sub: e.tekst });
          setInsp(stateRef.current?.inspiratie ?? []);
        }
        break;
      case 'phase':
        setGevechtLoopt(true);
        setBanner({ id: e.seq, text: `Ronde ${e.round}`, sub: 'Volg de volgorde bovenaan.' });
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

  // Tafel net geopend of herladen: toon de verteltekst die nog op de gastheer wacht.
  // Speelt het veld nog, dan komt de regel meestal vanzelf uit de wachtrij. Maar niet altijd (gemist bericht):
  // daarom blijven we kijken tot de regel er staat. Anders wacht de gastheer op een regel die nooit komt.
  const eersteOngelezen = state ? ongelezen(state)[0] : undefined;
  const eersteSeq = eersteOngelezen?.seq;
  useEffect(() => {
    if (!eersteOngelezen) return;
    const r = eersteOngelezen;
    const toon = () => {
      if (stageRef.current?.busy) return;
      setNarr(n => (n && n.id >= r.seq ? n : { id: r.seq, spreker: r.spreker, wie: r.wie, nieuw: r.nieuw, tekst: r.tekst, direct: true }));
    };
    toon();
    const t = setInterval(toon, 400);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eersteSeq]);

  // Seintje aan de telefoons: welke verteltekst staat helemaal in beeld en speelt de tafel nog.
  // Verder op de telefoon van de gastheer werkt pas als de tv zover is.
  const getoondRef = useRef(0);
  const toontRef = useRef(0);
  toontRef.current = narr?.id ?? 0;
  const narrKlaar = useCallback((id: number) => { getoondRef.current = Math.max(getoondRef.current, id); }, []);
  const sendSein = room.sendCursor;
  useEffect(() => {
    let vorige = '';
    let laatst = 0;
    const t = setInterval(() => {
      // Zonder speelveld (laden, of WebGL werkt niet) houdt de tafel niemand tegen.
      const bezig = !!stageRef.current?.busy;
      const msg = { heroId: '@tafel' as const, mode: 'tafel' as const, getoond: getoondRef.current, bezig, toont: toontRef.current, geluid: geluidAanRef.current };
      const sleutel = `${msg.getoond}:${msg.bezig}:${msg.toont}:${msg.geluid}`;
      const nu = performance.now();
      if (sleutel !== vorige || nu - laatst > 2000) {
        vorige = sleutel;
        laatst = nu;
        sendSein(msg);
      }
    }, 200);
    return () => clearInterval(t);
  }, [sendSein]);

  // Verteltekst verdwijnt pas als de gastheer verder klikt (of als er nieuwe tekst komt).
  const gelezen = state?.gelezen;
  useEffect(() => {
    if (gelezen === undefined) return;
    const t = setTimeout(() => setNarr(n => (n && n.id <= gelezen ? null : n)), 150);
    return () => clearTimeout(t);
  }, [gelezen, narr?.id]);
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(b => (b?.id === banner.id ? null : b)), 1700);
    return () => clearTimeout(t);
  }, [banner]);

  // De knop voor volledig scherm verdwijnt zodra het scherm al gevuld is (ook via F11 of een kiosk-venster).
  useEffect(() => {
    const mq = window.matchMedia('(display-mode: fullscreen)');
    const kijk = () => setVolledig(!!document.fullscreenElement || mq.matches || (window.innerHeight >= screen.height - 1 && window.innerWidth >= screen.width - 1));
    kijk();
    document.addEventListener('fullscreenchange', kijk);
    window.addEventListener('resize', kijk);
    mq.addEventListener?.('change', kijk);
    return () => {
      document.removeEventListener('fullscreenchange', kijk);
      window.removeEventListener('resize', kijk);
      mq.removeEventListener?.('change', kijk);
    };
  }, []);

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
  const quest = questVan(state);
  const joinUrl = info ? `${info.joinOrigin}/speel/${code}` : '';
  const actief = state.activeHeroId ? heroes.find(u => u.id === state.activeHeroId) : null;
  // Tv: alles rechtop voor mensen op de bank. Tafel: beamer van boven, spelers rondom.
  const tv = state.settings.scherm === 'tv';
  // Proefvormen van het doelblok: ?doel=lint, kaart of kaal.
  const doelVorm: DoelVorm = typeof location !== 'undefined' && /[?&]doel=(lint|kaal)/.test(location.search) ? (RegExp.$1 as DoelVorm) : 'kaart';
  // Na hervatten: helden wachten tot hun speler ze terugneemt.
  const terug = state.phase !== 'lobby' && state.players.some(p => p.vrij);
  const nu = state.activeId ? state.units.find(u => u.id === state.activeId) : null;
  // Initiative komt pas in beeld als de laatste regel van de dialoog is weggeklikt en de tafel klaar is met spelen.
  const dialoogBezig = ongelezen(state).length > 0;
  const beurtTekst = state.phase !== 'gevecht' ? '' : state.initWacht ? (dialoogBezig ? '' : 'Gooi Initiative') : nu ? `${nu.short} aan zet` : actief ? `${actief.short} aan zet` : '';

  return (
    <div className={`tafel ${tv ? 'tv' : 'beamer'} ${state.settings.casten ? 'casten' : ''} ${inVerhaal ? 'in-verhaal' : ''} ${!inVerhaal && (state.phase === 'gevecht' || state.phase === 'afloop') ? 'met-stroken' : ''}`}>
      <div ref={hostRef} className="tafel-canvas" />
      {!stageReady && <div className="tafel-laden">De taverne wordt opgebouwd...</div>}

      {state.gestopt && (
        <div className="lobby opgeslagen">
          <div className="lobby-kaart">
            <h1 className="met-logo"><img className="lobby-logo" src="/ui/logo.webp" alt="Embers of the March" /></h1>
            <p className="lobby-sub">De avond is opgeslagen</p>
            <p className="lobby-hint">{scene.naam}{state.phase === 'gevecht' && state.round > 0 ? `, round ${state.round}` : ''}. {state.players.map(p => { const r = getHeld(p.heroId).roepnaam; return !p.name || p.name === r ? r : `${p.name} (${r})`; }).join(', ')}.</p>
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
                  <em>{p?.vrij ? `Wacht op ${p.name}` : p ? `${p.name}${p.host ? ' (gastheer)' : ''}${p.klaar ? ' ✓' : ' · leest nog'}` : 'Nog vrij'}</em>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {inVerhaal && state.verhaal && !state.gestopt && !terug && <VerhaalBeeld state={state} spreekt={narr?.wie} verborgen={komtNog} rolt={initRolt} insp={insp} />}

      {!inVerhaal && (state.phase === 'gevecht' || state.phase === 'afloop') && (
        <>
          {(() => {
            const vak = (c: Corner) => {
              const u = heroes.find(h => (state.players.find(p => p.heroId === h.id)?.corner ?? HERO_CORNERS[h.id]) === c);
              return u ? (
                <HeldenVak key={c} unit={u} hp={hpOverride[u.id] ?? u.hp} active={state.activeHeroId === u.id} flash={flashes[u.id]} side={state.side} insp={insp.includes(u.id)} />
              ) : <div key={c} className="strook-held leeg" />;
            };
            const midden = (
              <div className="strook-midden">
                <span className="strook-ronde">{state.phase === 'gevecht' && state.round > 0 ? `Ronde ${state.round}` : scene.naam}</span>
                <span className="strook-beurt">{beurtTekst}</span>
                {quest?.doel && <span className="strook-quest">{quest.doel}</span>}
                <span className="strook-doelen">
                  <span className={foesLeft === 0 ? 'klaar' : ''}>{foesLeft ? `${foesLeft} ${foesLeft === 1 ? 'vijand' : 'vijanden'}` : 'Vijanden verslagen'}</span>
                  {state.sceneId === 'taverne' && <span className={state.flags.devos_leeft ? '' : 'mislukt'}>{state.flags.devos_leeft ? 'The Fox leeft' : 'The Fox gevallen'}</span>}
                  {(state.fire.length > 0 || state.flags.brand_geblust) && <span className={state.flags.brand_geblust ? 'klaar' : 'vuur'}>{state.flags.brand_geblust ? 'Brand geblust' : `${state.fire.length} ${state.fire.length === 1 ? 'vak' : 'vakken'} vuur`}</span>}
                </span>
              </div>
            );
            if (tv) {
              // Tv: de kaart vult het hele scherm. De stand staat in een hoek, de helden zweven onderaan.
              return (
                <>
                  <GevechtDoel state={state} titel={scene.naam} vorm={doelVorm} />
                  <div className="strook onder" data-dek>{CORNERS.filter(c => heroes.some(h => (state.players.find(p => p.heroId === h.id)?.corner ?? HERO_CORNERS[h.id]) === c)).map(vak)}</div>
                </>
              );
            }
            return (['boven', 'onder'] as const).map(kant => {
              // Boven zit je aan de overkant: de strook staat 180° gedraaid, dus rechts komt eerst.
              const hoeken: Corner[] = kant === 'boven' ? ['rechtsboven', 'linksboven'] : ['linksonder', 'rechtsonder'];
              return (
                <div key={kant} className={`strook ${kant}`} data-dek>
                  {vak(hoeken[0])}
                  {midden}
                  {vak(hoeken[1])}
                </div>
              );
            });
          })()}
        </>
      )}

      {!inVerhaal && state.phase === 'gevecht' && !state.gestopt && !terug && (state.initWacht ? !dialoogBezig && <InitWacht state={state} rolt={initRolt} /> : <Volgorde state={state} />)}

      {banner && (
        <div key={banner.id} className="banner">
          <div className="banner-tekst">{banner.text}</div>
          {banner.sub && <div className="banner-sub">{banner.sub}</div>}
        </div>
      )}

      {narr && <Verteller key={narr.id} narr={narr} wachtOpVerder={(state.gelezen ?? Infinity) < narr.id} onKlaar={narrKlaar} />}

      {showEnd && state.afloop && (
        <div className={`afloop ${state.afloop.result}`}>
          <h2>{state.afloop.result === 'gewonnen' ? 'Overwinning' : 'Verslagen'}</h2>
          {state.afloop.tekst.map((t, i) => (
            <p key={i}>{t.spreker && <b>{t.spreker}: </b>}{t.tekst}</p>
          ))}
          <p className="afloop-hint">{state.verhaal ? 'De gastheer gaat verder op de telefoon.' : 'Dit was de taverne.'}</p>
        </div>
      )}

      {!room.connected && state && <div className="verbinding">Verbinding herstellen...</div>}
      {!volledig && <button className="volledig" title="Volledig scherm (F)" aria-label="Volledig scherm" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>
        ⛶
      </button>}
    </div>
  );
}

/** Heldenzone in de strook: portret, roepnaam, leven en één status. De rest staat op de telefoon. */
function HeldenVak(props: { unit: Unit; hp: number; active: boolean; flash?: string; side: string; insp?: boolean }) {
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
          <b className="sh-naam">{h.roepnaam}{props.insp && <i className="insp" title="Heroic Inspiration" aria-label="Heroic Inspiration" />}</b>
          {status && <span className={`sh-status ${u.down ? 'neer' : props.active ? 'aan' : ''}`}>{status}</span>}
        </div>
        <div className="sh-hp"><i className={pct > 50 ? 'ruim' : pct > 25 ? 'krap' : 'laag'} style={{ width: `${pct}%` }} /><span>{hp}/{u.maxHp}</span></div>
      </div>
    </div>
  );
}

/** Begin van een gevecht: wie heeft Initiative al gegooid? */
function InitWacht({ state, rolt }: { state: PublicState; rolt: string[] }) {
  const helden = state.units.filter(u => u.side === 'held');
  return (
    <div className="init-bord">
      <h2>Initiative</h2>
      <p>Gooi de d20 op je telefoon. Hoog begint.</p>
      <ul>
        {helden.map(u => (
          <li key={u.id} className={state.init?.[u.id] !== undefined && !rolt.includes(u.id) ? 'klaar' : ''} style={{ ['--kleur' as string]: u.color }}>
            <img src={`/tokens/${u.id}-groot.webp`} alt="" />
            <b>{u.short}</b>
            <em>{rolt.includes(u.id) ? '🎲' : state.init?.[u.id] ?? '...'}</em>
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
    <ol className={`volgorde ${rij.length > 7 ? 'veel' : ''}`} data-dek aria-label="Beurtvolgorde">
      {rij.map((u, n) => {
        const portret = u.side === 'held' ? `/tokens/${u.id}-groot.webp` : portretVoor(u.defId);
        const geweest = n > 0 && n >= order.length - i;
        return (
          <li key={u.id} className={`${n === 0 ? 'nu' : ''} ${u.side} ${u.down ? 'neer' : ''} ${geweest ? 'geweest' : ''}`} style={{ ['--kleur' as string]: u.color }}>
            {portret ? <img src={portret} alt="" /> : <span className="vg-letter">{u.letter}</span>}
            {n === 0 && <b>{u.short}</b>}
            {u.side === 'vijand' && <em>{u.letter}{/(\d+)$/.exec(u.short)?.[1] ?? ''}</em>}
          </li>
        );
      })}
    </ol>
  );
}
