'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getHeld, getScene } from '@embers/content';
import { authHeader } from '@/lib/client/auth';
import type { BewaardeAvond } from '@/lib/shared/net';

const datum = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const waar = (a: BewaardeAvond) => {
  let scene = a.sceneId;
  try {
    scene = getScene(a.sceneId).naam;
  } catch {
    /* onbekende scène: id tonen */
  }
  if (a.phase === 'gevecht' && a.round > 0) return `${scene}, ronde ${a.round}`;
  if (a.phase === 'afloop') return `${scene}, afgelopen`;
  if (a.phase === 'lobby') return `${scene}, nog niet begonnen`;
  return scene;
};

/**
 * "Verder spelen": opgeslagen avonden van deze gastheer (in de beta: wie de toegangscode kent).
 * Kiezen opent de avond; het grote scherm (`koppel`) springt mee en deze telefoon wordt gastheer.
 */
export function VerderSpelen({ koppel, scherm, beta, betaNodig }: { koppel?: string; scherm: 'tafel' | 'tv'; beta: string; betaNodig: boolean }) {
  const router = useRouter();
  const [avonden, setAvonden] = useState<BewaardeAvond[] | null>(null);
  const [err, setErr] = useState('');
  const [bezig, setBezig] = useState('');

  const headers = useCallback(async () => ({ ...(await authHeader()), ...(betaNodig ? { 'x-beta-code': beta } : {}) }), [beta, betaNodig]);

  useEffect(() => {
    if (betaNodig && !beta.trim()) return setAvonden(null);
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const r = await fetch('/api/bewaard', { headers: await headers(), cache: 'no-store' });
        const j = await r.json();
        if (!alive) return;
        if (!r.ok) {
          setAvonden(null);
          setErr(r.status === 403 ? '' : j.error);
          return;
        }
        setErr('');
        setAvonden(j.avonden);
      } catch {
        if (alive) setErr('De bewaarde avonden zijn even niet te laden.');
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [beta, betaNodig, headers]);

  const hervat = async (code: string) => {
    setBezig(code);
    setErr('');
    try {
      const q = new URLSearchParams({ scherm });
      if (koppel && /^[a-z0-9]{16}$/.test(koppel)) q.set('koppel', koppel);
      const r = await fetch(`/api/rooms/${code}/hervat?${q}`, { method: 'POST', headers: await headers() });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      try {
        localStorage.setItem(`embers:gastheer:${j.code}`, j.gastheer);
        if (betaNodig) localStorage.setItem('embers:beta', beta);
      } catch {
        /* bewaren mag mislukken */
      }
      router.push(`/speel/${j.code}`);
    } catch (e) {
      setErr((e as Error).message || 'Er ging iets mis.');
      setBezig('');
    }
  };

  if (betaNodig && !beta.trim()) return null;
  if (!avonden?.length && !err) return null;
  return (
    <div className="verder">
      <h3>Verder spelen</h3>
      <p className="home-klein">Ga verder met een opgeslagen avond. Iedereen neemt daarna zijn eigen held weer op.</p>
      <ul className="verder-lijst">
        {(avonden ?? []).map(a => (
          <li key={a.code}>
            <button type="button" className="verder-avond" onClick={() => hervat(a.code)} disabled={!!bezig}>
              <span className="verder-helden" aria-hidden>
                {a.helden.slice(0, 4).map(h => <img key={h.heroId} src={`/tokens/${h.heroId}.webp`} alt="" />)}
              </span>
              <span className="verder-tekst">
                <b>{waar(a)}</b>
                <small>{a.helden.map(h => { const r = getHeld(h.heroId).roepnaam; return !h.name || h.name === r ? r : `${h.name} (${r})`; }).join(', ') || 'Nog geen helden'}</small>
                <small>{datum(a.op)}{bezig === a.code ? ' · openen...' : ''}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {err && <p className="fout">{err}</p>}
    </div>
  );
}
