'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { authHeader, useAccount } from '@/lib/client/auth';
import { Inloggen, KiesNaam } from '@/components/account/Inloggen';

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const account = useAccount();
  // Terug van een verkeerde code: vorige invoer staat er weer.
  useEffect(() => {
    const c = new URLSearchParams(location.search).get('code');
    if (c) setCode(c.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4));
  }, []);
  const [beta, setBeta] = useState('');
  // Groot scherm: beamer plat boven tafel, of een tv waar je voor zit. Onthouden per apparaat.
  const [scherm, setScherm] = useState<'tafel' | 'tv'>('tafel');
  useEffect(() => {
    try {
      if (localStorage.getItem('embers:scherm') === 'tv') setScherm('tv');
    } catch {
      /* geen opslag */
    }
  }, []);
  const kiesScherm = (s: 'tafel' | 'tv') => {
    setScherm(s);
    try {
      localStorage.setItem('embers:scherm', s);
    } catch {
      /* bewaren mag mislukken */
    }
  };
  useEffect(() => {
    try {
      setBeta(localStorage.getItem('embers:beta') ?? '');
    } catch {
      /* geen opslag */
    }
  }, []);
  const nieuw = async () => {
    setBusy(true);
    setErr('');
    try {
      if (account.beta) {
        try {
          localStorage.setItem('embers:beta', beta);
        } catch {
          /* bewaren mag mislukken */
        }
      }
      const r = await fetch(`/api/rooms${scherm === 'tv' ? '?scherm=tv' : ''}`, { method: 'POST', headers: { ...(await authHeader()), ...(account.beta ? { 'x-beta-code': beta } : {}) } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      router.push(`/tafel/${j.code}`);
    } catch (e) {
      setErr((e as Error).message || 'Er ging iets mis.');
      setBusy(false);
    }
  };
  const vonken = Array.from({ length: 14 }, (_, i) => ({
    left: `${(i * 37) % 100}%`,
    animationDelay: `${(i * 0.73) % 6}s`,
    animationDuration: `${6 + ((i * 1.7) % 5)}s`,
  }));
  return (
    <main className="home">
      <div className="home-achter" aria-hidden />
      <div className="home-vonken" aria-hidden>{vonken.map((v, i) => <span key={i} style={v} />)}</div>
      <h1 className="home-logo"><img src="/ui/logo.webp" alt="Embers of the March" /></h1>
      <p className="home-titel">De Nacht van de Doofpot</p>
      <p className="home-sub">Een avond vol avontuur. De beamer is de tafel, je telefoon is je held.</p>
      <div className="home-blokken">
        <section className="home-blok home-mee">
          <h2>Meedoen</h2>
          <form className="home-code" onSubmit={e => { e.preventDefault(); if (code.length === 4) router.push(`/speel/${code.toUpperCase()}`); }}>
            <label htmlFor="tafelcode">Tafelcode</label>
            <input id="tafelcode" value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))} autoCapitalize="characters" autoComplete="off" inputMode="text" aria-describedby="tafelcode-uitleg" />
            <button className="keuze-knop" disabled={code.length !== 4}>Meedoen</button>
          </form>
          <p id="tafelcode-uitleg">Vier letters, staan op de tafel. Of scan de QR-code.</p>
        </section>
        <section className="home-blok home-maak">
          {account.aan && !account.session ? (
            <Inloggen titel="Een tafel maken" />
          ) : account.aan && !account.naam ? (
            <KiesNaam />
          ) : (
            <>
              <h2>Een tafel maken</h2>
              <p>{scherm === 'tv' ? 'Voor de laptop die je op de tv zet.' : 'Voor de laptop bij de beamer.'}</p>
              <div className="scherm-keuze" role="radiogroup" aria-label="Groot scherm">
                <span>Waar speel je op?</span>
                <button type="button" role="radio" aria-checked={scherm === 'tafel'} className={`keuze-knop ${scherm === 'tafel' ? 'gekozen' : ''}`} onClick={() => kiesScherm('tafel')}>Beamer</button>
                <button type="button" role="radio" aria-checked={scherm === 'tv'} className={`keuze-knop ${scherm === 'tv' ? 'gekozen' : ''}`} onClick={() => kiesScherm('tv')}>Tv</button>
              </div>
              {account.beta && (
                <input className="home-beta" value={beta} onChange={e => setBeta(e.target.value)} placeholder="Toegangscode" aria-label="Toegangscode" autoCapitalize="characters" autoComplete="off" />
              )}
              <button className="groot" onClick={nieuw} disabled={busy || (account.beta && !beta.trim())}>Nieuwe tafel</button>
              <p className="home-klein">Liever alles vanaf je telefoon? Open op de tv of beamer <a href="/scherm"><b>{account.info ? account.info.joinOrigin.replace(/^https?:\/\//, '') : ''}/scherm</b></a> en scan de QR-code.</p>
              {account.session && <p className="home-klein">Ingelogd als {account.naam || account.session.user.email}. <button className="link" onClick={account.uitloggen}>Uitloggen</button></p>}
            </>
          )}
        </section>
      </div>
      {err && <p className="fout">{err}</p>}
      <p className="home-voet">Regels: D&amp;D 5e SRD 5.2.1 (CC-BY-4.0), Wizards of the Coast. Verhaal, namen en beelden zijn eigen werk.</p>
    </main>
  );
}
