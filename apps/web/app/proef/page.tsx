'use client';
import { useEffect, useState } from 'react';
import { content } from '@embers/content';
import { getInfo } from '@/lib/client/useRoom';

type Scherm = 'tafel' | 'tv';
const HELDEN = content.helden.map(h => h.id);
const OPSLAG = 'embers:proef';

/**
 * Proefstand voor op de desktop: het grote scherm en de telefoons naast elkaar in één venster.
 * Elke telefoon is een iframe met ?proef=N, zodat hij een eigen opslag (held, token) heeft.
 * Telefoon 1 is de gastheer.
 */
export default function Proef() {
  const [beta, setBeta] = useState('');
  const [betaNodig, setBetaNodig] = useState(false);
  const [aantal, setAantal] = useState(4);
  const [scherm, setScherm] = useState<Scherm>('tv');
  const [code, setCode] = useState<string | null>(null);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

  useEffect(() => {
    getInfo().then(i => setBetaNodig(i.beta));
    try {
      setBeta(localStorage.getItem('embers:beta') ?? '');
      const b = JSON.parse(localStorage.getItem(OPSLAG) ?? 'null');
      if (b?.code) {
        setCode(b.code);
        setAantal(b.aantal ?? 4);
      }
    } catch {
      /* geen opslag */
    }
  }, []);

  const start = async () => {
    setBezig(true);
    setFout('');
    try {
      const r = await fetch(`/api/rooms?scherm=${scherm}`, { method: 'POST', headers: betaNodig ? { 'x-beta-code': beta } : {} });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      localStorage.setItem('embers:beta', beta);
      // De gastheersleutel hoort bij telefoon 1.
      if (j.gastheer) localStorage.setItem(`proef1:embers:gastheer:${j.code}`, j.gastheer);
      localStorage.setItem(OPSLAG, JSON.stringify({ code: j.code, aantal }));
      setCode(j.code);
    } catch (e) {
      setFout((e as Error).message || 'Er ging iets mis.');
    } finally {
      setBezig(false);
    }
  };

  const stop = () => {
    localStorage.removeItem(OPSLAG);
    setCode(null);
  };

  if (!code) {
    return (
      <main className="proef-start">
        <h1>Proefstand</h1>
        <p>Speel op deze computer: links het grote scherm, rechts de telefoons. Telefoon 1 is de gastheer.</p>
        {betaNodig && (
          <label>Toegangscode<input value={beta} onChange={e => setBeta(e.target.value)} autoComplete="off" /></label>
        )}
        <label>Aantal helden
          <select value={aantal} onChange={e => setAantal(Number(e.target.value))}>
            {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label>Groot scherm
          <select value={scherm} onChange={e => setScherm(e.target.value as Scherm)}>
            <option value="tv">Tv</option>
            <option value="tafel">Beamer op tafel</option>
          </select>
        </label>
        <button className="groot" onClick={start} disabled={bezig || (betaNodig && !beta)}>{bezig ? 'Even geduld...' : 'Start proef'}</button>
        {fout && <p className="fout">{fout}</p>}
      </main>
    );
  }

  const helden = HELDEN.slice(0, aantal);
  return (
    <main className="proef">
      <header className="proef-kop">
        <b>Proefstand</b>
        <span>Tafel {code}</span>
        <a href={`/tafel/${code}`} target="_blank" rel="noreferrer">Groot scherm los openen</a>
        <button className="link" onClick={stop}>Nieuwe proef</button>
      </header>
      <section className="proef-scherm">
        <iframe title="Groot scherm" src={`/tafel/${code}`} allow="autoplay; fullscreen" />
      </section>
      <section className="proef-telefoons">
        {helden.map((h, i) => (
          <div key={h} className="proef-telefoon">
            <iframe title={`Telefoon ${i + 1}`} src={`/speel/${code}?proef=${i + 1}&held=${h}&naam=${encodeURIComponent(`Speler ${i + 1}`)}`} allow="autoplay; vibrate" />
            <span>{i === 0 ? 'Gastheer' : `Telefoon ${i + 1}`}</span>
          </div>
        ))}
      </section>
    </main>
  );
}
