'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import { eventMs, type Command, type GameEvent } from '@embers/engine';
import { isTafelMsg, type CursorMsg, type InfoMsg, type KanaalMsg, type PublicState, type StateMsg, type TafelMsg } from '../shared/net';
import { authHeader } from './auth';

let infoPromise: Promise<InfoMsg> | null = null;
export function getInfo(): Promise<InfoMsg> {
  infoPromise ??= fetch('/api/info').then(r => r.json());
  return infoPromise;
}

/** fetch met tijdslimiet: een haperende verbinding mag een knop of het ophalen van de stand nooit laten hangen. */
async function haal(url: string, init: RequestInit, ms: number): Promise<Response> {
  const stop = new AbortController();
  const t = setTimeout(() => stop.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: stop.signal });
  } finally {
    clearTimeout(t);
  }
}

/** Zo vaak haalt elk scherm de stand zelf op, als vangnet voor een gemist bericht. */
const VANGNET_MS = 2500;

export interface RoomHandle {
  state: PublicState | null;
  error: string | null;
  connected: boolean;
  info: InfoMsg | null;
  /** Lokale klok (performance.now) tot wanneer de beamer nog animeert */
  busyUntil: number;
  /** Laatste seintje van het grote scherm, met ontvangsttijd (performance.now) */
  tafel: (TafelMsg & { op: number }) | null;
  send: (cmd: Command) => Promise<{ ok: boolean; error?: string }>;
  sendCursor: (msg: KanaalMsg) => void;
}

/**
 * Verbindt met een tafel: haalt de stand op, luistert naar nieuwe standen (SSE lokaal of Supabase Realtime)
 * en geeft nieuwe gebeurtenissen door aan `onEvents` voor de animaties.
 */
export function useRoom(
  code: string,
  opts: { onEvents?: (events: GameEvent[], state: PublicState) => void; onCursor?: (c: CursorMsg) => void } = {},
): RoomHandle {
  const [state, setState] = useState<PublicState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [info, setInfo] = useState<InfoMsg | null>(null);
  const [busyUntil, setBusyUntil] = useState(0);
  const [tafel, setTafel] = useState<(TafelMsg & { op: number }) | null>(null);
  const versionRef = useRef(-1);
  const seqRef = useRef(0);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const cursorRef = useRef<(m: KanaalMsg) => void>(() => {});
  /** Laatste bericht van het grote scherm (performance.now); 0 = nog nooit iets gehoord. */
  const tafelOpRef = useRef(0);
  const refreshRef = useRef<() => void>(() => {});
  const achterOpRef = useRef(0);
  const kanaal = useCallback((m: KanaalMsg) => {
    // Meerdere grote schermen (proefstand, tweede tabblad): de verste verteltekst telt.
    if (isTafelMsg(m)) {
      // Alleen een kloppend seintje telt; een getal hoger dan de laatste stand kan niet van het grote scherm komen.
      if (!Number.isFinite(m.getoond) || typeof m.bezig !== 'boolean') return;
      tafelOpRef.current = performance.now();
      // Het grote scherm is verder dan wij: er is een stand gemist. Meteen ophalen, niet wachten op het vangnet.
      if (m.getoond > seqRef.current && performance.now() - achterOpRef.current > 1000) {
        achterOpRef.current = performance.now();
        refreshRef.current();
      }
      const getoond = Math.min(m.getoond, seqRef.current);
      setTafel(t => ({ ...m, getoond: Math.max(getoond, t && performance.now() - t.op < 5000 ? t.getoond : 0), op: performance.now() }));
    }
    else optsRef.current.onCursor?.(m);
  }, []);

  const accept = useCallback((msg: StateMsg, initial = false) => {
    if (msg.version <= versionRef.current) return;
    versionRef.current = msg.version;
    const nieuw = (l: GameEvent[]) => l.filter(e => e.seq > seqRef.current);
    let fresh: GameEvent[] = [];
    let gemistMs = 0;
    if (!initial) {
      const eigen = nieuw(msg.events);
      // Gat: gebeurtenissen die dit scherm nooit kreeg. Een bericht is gemist, of de zelf opgehaalde stand
      // (zonder gebeurtenissen) was het bericht voor. De stand bewaart de laatste gebeurtenissen: daaruit
      // spelen we alsnog af wat ontbreekt. Anders verdwijnt een animatie of, erger, een vertelregel.
      const eerste = eigen[0]?.seq ?? Infinity;
      const gemist = nieuw(msg.state.events ?? []).filter(e => e.seq < eerste);
      gemistMs = gemist.reduce((a, e) => a + eventMs(e), 0);
      fresh = [...gemist, ...eigen];
    }
    seqRef.current = Math.max(seqRef.current, msg.state.seq);
    setState(msg.state);
    if (fresh.length) {
      setBusyUntil(performance.now() + msg.busyMs + gemistMs);
      optsRef.current.onEvents?.(fresh, msg.state);
    }
  }, []);

  /** De vraag om de stand die nu loopt. Eén tegelijk: het vangnet stapelt geen vragen op als het netwerk traag is. */
  const looptRef = useRef<Promise<boolean> | null>(null);
  /** Haalt de stand op. Loopt er al een vraag, dan lift deze mee. Geeft terug of er een stand binnenkwam. */
  const refresh = useCallback((initial = false): Promise<boolean> => {
    if (looptRef.current && !initial) return looptRef.current;
    const vraag = async (): Promise<boolean> => {
      try {
        const r = await haal(`/api/rooms/${code}`, { cache: 'no-store' }, 8000);
        const j = await r.json();
        if (!r.ok) {
          setError(j.error ?? 'Kan de tafel niet laden.');
          return false;
        }
        setError(null);
        accept(j as StateMsg, initial);
        return true;
      } catch {
        setError('Geen verbinding. Even geduld...');
        return false;
      }
    };
    const p: Promise<boolean> = vraag().finally(() => {
      if (looptRef.current === p) looptRef.current = null;
    });
    looptRef.current = p;
    return p;
  }, [code, accept]);
  /**
   * Haalt de stand op met een vraag die zeker pas nu vertrekt. Een vraag die al onderweg was, kan een stand
   * van voor een net verstuurde opdracht teruggeven: die wachten we af en daarna vragen we opnieuw.
   */
  const vers = useCallback(async (): Promise<boolean> => {
    if (looptRef.current) await looptRef.current;
    return refresh();
  }, [refresh]);
  refreshRef.current = () => void refresh();

  useEffect(() => {
    let closed = false;
    let es: EventSource | null = null;
    let channel: RealtimeChannel | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let stilte: ReturnType<typeof setInterval> | null = null;
    let herverbind: () => void = () => {};
    let cursorTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingCursor: KanaalMsg | null = null;

    (async () => {
      const inf = await getInfo();
      if (closed) return;
      setInfo(inf);
      await refresh(true);
      if (inf.mode === 'supabase' && inf.supabaseUrl && inf.supabaseKey) {
        const sb = createClient(inf.supabaseUrl, inf.supabaseKey, { auth: { persistSession: false } });
        let poging = 0;
        const verbind = () => {
          if (closed) return;
          const mijn = sb
            .channel(`room:${code}`, { config: { broadcast: { self: false } } })
            .on('broadcast', { event: 'state' }, ({ payload }) => accept(payload as StateMsg))
            .on('broadcast', { event: 'cursor' }, ({ payload }) => kanaal(payload as KanaalMsg))
            .subscribe(status => {
              if (closed || channel !== mijn) return;
              setConnected(status === 'SUBSCRIBED');
              if (status === 'SUBSCRIBED') {
                poging = 0;
                refresh();
              } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                // Het kanaal is stuk (slaapstand, ander netwerk): een nieuw kanaal opzetten, steeds iets later.
                herstel(Math.min(8000, 1000 * 2 ** poging++));
              }
            });
          channel = mijn;
        };
        let herstelTimer: ReturnType<typeof setTimeout> | null = null;
        const herstel = (na: number) => {
          if (closed || herstelTimer) return;
          herstelTimer = setTimeout(() => {
            herstelTimer = null;
            const oud = channel;
            channel = null;
            if (oud) void sb.removeChannel(oud);
            verbind();
          }, na);
        };
        verbind();
        herverbind = () => {
          if (channel?.state !== 'joined' && channel?.state !== 'joining') herstel(0);
        };
        // Het grote scherm stuurt elke 2 seconden een seintje. Blijft dat weg terwijl het kanaal "goed" zegt te zijn,
        // dan is de lijn stil gevallen: opnieuw verbinden (hooguit eens per 20 seconden).
        let laatsteHerstel = 0;
        stilte = setInterval(() => {
          const nu = performance.now();
          if (document.visibilityState !== 'visible' || !tafelOpRef.current) return;
          if (nu - tafelOpRef.current > 8000 && nu - laatsteHerstel > 20000) {
            laatsteHerstel = nu;
            herstel(0);
          }
        }, 2000);
        cursorRef.current = m => channel?.send({ type: 'broadcast', event: 'cursor', payload: m });
      } else {
        const open = () => {
          if (closed) return;
          const mijn = new EventSource(`/api/rooms/${code}/stream`);
          es = mijn;
          mijn.addEventListener('open', () => {
            setConnected(true);
            refresh();
          });
          mijn.addEventListener('state', ev => accept(JSON.parse((ev as MessageEvent).data)));
          mijn.addEventListener('cursor', ev => kanaal(JSON.parse((ev as MessageEvent).data)));
          mijn.addEventListener('error', () => {
            setConnected(false);
            // Meestal verbindt de browser zelf opnieuw. Geeft hij het op (CLOSED), dan doen wij het.
            if (mijn.readyState === EventSource.CLOSED && es === mijn) setTimeout(open, 1500);
          });
        };
        open();
        herverbind = () => {
          if (es?.readyState === EventSource.CLOSED) open();
        };
        // Cursor maximaal ~15 keer per seconde.
        cursorRef.current = m => {
          pendingCursor = m;
          if (cursorTimer) return;
          cursorTimer = setTimeout(() => {
            cursorTimer = null;
            const c = pendingCursor;
            pendingCursor = null;
            if (c) fetch(`/api/rooms/${code}/cursor`, { method: 'POST', body: JSON.stringify(c), keepalive: true }).catch(() => {});
          }, 66);
        };
      }
      // Vangnet: de stand vaak zelf ophalen, voor als een bericht gemist is. Zo komt je beurt altijd binnen een paar tellen door.
      poll = setInterval(() => document.visibilityState === 'visible' && refresh(), VANGNET_MS);
    })();

    // Terug uit slaapstand, van tabblad gewisseld of weer bereik: meteen de stand ophalen en de lijn nakijken.
    const wakker = () => {
      if (document.visibilityState !== 'visible') return;
      refresh();
      herverbind();
    };
    document.addEventListener('visibilitychange', wakker);
    window.addEventListener('online', wakker);
    window.addEventListener('focus', wakker);
    window.addEventListener('pageshow', wakker);
    return () => {
      closed = true;
      es?.close();
      channel?.unsubscribe();
      if (poll) clearInterval(poll);
      if (stilte) clearInterval(stilte);
      document.removeEventListener('visibilitychange', wakker);
      window.removeEventListener('online', wakker);
      window.removeEventListener('focus', wakker);
      window.removeEventListener('pageshow', wakker);
    };
  }, [code, refresh, accept, kanaal]);

  const send = useCallback(async (cmd: Command) => {
    const voor = versionRef.current;
    try {
      const r = await haal(`/api/rooms/${code}/command`, { method: 'POST', body: JSON.stringify(cmd), headers: { 'content-type': 'application/json', ...(await authHeader()) } }, 12000);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        // De stand kan intussen veranderd zijn (iemand was je voor): meteen ophalen, dan klopt het scherm weer.
        void vers();
        return { ok: false, error: (j.error as string) ?? 'Dat ging niet. Probeer het nog eens.' };
      }
      accept(j as StateMsg);
      return { ok: true };
    } catch {
      // Geen antwoord gekregen. De opdracht kan toch zijn aangekomen: kijk eerst naar de nieuwe stand.
      const bereikt = await vers();
      if (versionRef.current > voor) return { ok: true };
      if (bereikt) {
        // De server leeft, maar de opdracht staat er nog niet in. Misschien is hij er nog mee bezig: kijk nog één keer.
        await new Promise(r => setTimeout(r, 1200));
        await vers();
        if (versionRef.current > voor) return { ok: true };
      }
      return { ok: false, error: 'Geen verbinding. Probeer het nog eens.' };
    }
  }, [code, accept, vers]);

  const sendCursor = useCallback((m: KanaalMsg) => cursorRef.current(m), []);

  return { state, error, connected, info, busyUntil, tafel, send, sendCursor };
}
