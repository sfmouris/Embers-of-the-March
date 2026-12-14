'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { authHeader, useAccount } from '@/lib/client/auth';
import { Inloggen, KiesNaam } from '@/components/account/Inloggen';

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const account = useAccount();
  const nieuw = async () => {
    setBusy(true);
    setErr('');
    try {
      const r = await fetch('/api/rooms', { method: 'POST', headers: await authHeader() });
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
      <img className="home-embleem" src="/ui/embleem.webp" alt="" />
      <h1>Embers of the March</h1>
      <p className="home-titel">De Nacht van de Doofpot</p>
      <p className="home-sub">Een avond vol avontuur. De beamer is de tafel, je telefoon is je held.</p>
      <div className="home-blokken">
        <section className="home-blok">
          {account.aan && !account.session ? (
            <Inloggen titel="Een tafel maken" />
          ) : account.aan && !account.naam ? (
            <KiesNaam />
          ) : (
            <>
              <h2>Een tafel maken</h2>
              <p>Open dit op de laptop aan de beamer.</p>
              <button className="groot" onClick={nieuw} disabled={busy}>Nieuwe tafel op deze beamer</button>
              {account.session && <p className="home-klein">Ingelogd als {account.naam || account.session.user.email}. <button className="link" onClick={account.uitloggen}>Uitloggen</button></p>}
            </>
          )}
        </section>
        <section className="home-blok">
          <h2>Meedoen</h2>
          <p>Scan de QR-code op de tafel, of typ de code.</p>
          <form className="home-code" onSubmit={e => { e.preventDefault(); if (code.length === 4) router.push(`/speel/${code.toUpperCase()}`); }}>
            <input value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))} placeholder="CODE" aria-label="Tafelcode" autoCapitalize="characters" />
            <button className="keuze-knop" disabled={code.length !== 4}>Meedoen</button>
          </form>
        </section>
      </div>
      {err && <p className="fout">{err}</p>}
      <p className="home-voet">Regels: D&amp;D 5e SRD 5.2.1 (CC-BY-4.0), Wizards of the Coast. Verhaal, namen en beelden zijn eigen werk.</p>
    </main>
  );
}
