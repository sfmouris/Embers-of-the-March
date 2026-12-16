'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import type { Command, GameEvent } from '@embers/engine';
import { isTafelMsg, type CursorMsg, type InfoMsg, type KanaalMsg, type PublicState, type StateMsg, type TafelMsg } from '../shared/net';
import { authHeader } from './auth';

let infoPromise: Promise<InfoMsg> | null = null;
export function getInfo(): Promise<InfoMsg> {
  infoPromise ??= fetch('/api/info').then(r => r.json());
  return infoPromise;
}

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
  const kanaal = useCallback((m: KanaalMsg) => {
    // Meerdere grote schermen (proefstand, tweede tabblad): de verste verteltekst telt.
    if (isTafelMsg(m)) {
      // Alleen een kloppend seintje telt; een getal hoger dan de laatste stand kan niet van het grote scherm komen.
      if (!Number.isFinite(m.getoond) || typeof m.bezig !== 'boolean') return;
      const getoond = Math.min(m.getoond, seqRef.current);
      setTafel(t => ({ ...m, getoond: Math.max(getoond, t && performance.now() - t.op < 5000 ? t.getoond : 0), op: performance.now() }));
    }
    else optsRef.current.onCursor?.(m);
  }, []);

  const accept = useCallback((msg: StateMsg, initial = false) => {
    if (msg.version <= versionRef.current) return;
    versionRef.current = msg.version;
    const fresh = initial ? [] : msg.events.filter(e => e.seq > seqRef.current);
    seqRef.current = Math.max(seqRef.current, msg.state.seq);
    setState(msg.state);
    if (fresh.length) {
      setBusyUntil(performance.now() + msg.busyMs);
      optsRef.current.onEvents?.(fresh, msg.state);
    }
  }, []);

  const refresh = useCallback(async (initial = false) => {
    try {
      const r = await fetch(`/api/rooms/${code}`, { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) {
        setError(j.error ?? 'Kan de tafel niet laden.');
        return;
      }
      setError(null);
      accept(j as StateMsg, initial);
    } catch {
      setError('Geen verbinding. Even geduld...');
    }
  }, [code, accept]);

  useEffect(() => {
    let closed = false;
    let es: EventSource | null = null;
    let channel: RealtimeChannel | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let cursorTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingCursor: KanaalMsg | null = null;

    (async () => {
      const inf = await getInfo();
      if (closed) return;
      setInfo(inf);
      await refresh(true);
      if (inf.mode === 'supabase' && inf.supabaseUrl && inf.supabaseKey) {
        const sb = createClient(inf.supabaseUrl, inf.supabaseKey, { auth: { persistSession: false } });
        channel = sb
          .channel(`room:${code}`, { config: { broadcast: { self: false } } })
          .on('broadcast', { event: 'state' }, ({ payload }) => accept(payload as StateMsg))
          .on('broadcast', { event: 'cursor' }, ({ payload }) => kanaal(payload as KanaalMsg))
          .subscribe(status => {
            setConnected(status === 'SUBSCRIBED');
            if (status === 'SUBSCRIBED') refresh();
          });
        cursorRef.current = m => channel?.send({ type: 'broadcast', event: 'cursor', payload: m });
      } else {
        const open = () => {
          es = new EventSource(`/api/rooms/${code}/stream`);
          es.addEventListener('open', () => {
            setConnected(true);
            refresh();
          });
          es.addEventListener('state', ev => accept(JSON.parse((ev as MessageEvent).data)));
          es.addEventListener('cursor', ev => kanaal(JSON.parse((ev as MessageEvent).data)));
          es.addEventListener('error', () => setConnected(false));
        };
        open();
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
      // Vangnet: af en toe de stand ophalen, voor als een bericht gemist is.
      poll = setInterval(() => refresh(), 8000);
    })();

    const onVis = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      closed = true;
      es?.close();
      channel?.unsubscribe();
      if (poll) clearInterval(poll);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [code, refresh, accept, kanaal]);

  const send = useCallback(async (cmd: Command) => {
    try {
      const r = await fetch(`/api/rooms/${code}/command`, { method: 'POST', body: JSON.stringify(cmd), headers: { 'content-type': 'application/json', ...(await authHeader()) } });
      const j = await r.json();
      if (!r.ok) return { ok: false, error: j.error as string };
      accept(j as StateMsg);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Geen verbinding. Probeer het nog eens.' };
    }
  }, [code, accept]);

  const sendCursor = useCallback((m: KanaalMsg) => cursorRef.current(m), []);

  return { state, error, connected, info, busyUntil, tafel, send, sendCursor };
}
