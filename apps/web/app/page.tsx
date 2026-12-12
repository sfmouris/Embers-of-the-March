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
  return (
    <main className="home">
      <h1>Embers of the March</h1>
      <p>Een avond vol avontuur. De beamer is de tafel, je telefoon is je held.</p>
      {account.aan && !account.session ? (
        <Inloggen titel="Log in als partyleider" />
      ) : account.aan && !account.naam ? (
        <KiesNaam />
      ) : (
      <div className="home-knoppen">
        <button className="groot" onClick={nieuw} disabled={busy}>Nieuwe tafel op deze beamer</button>
        <form onSubmit={e => { e.preventDefault(); if (code.length === 4) router.push(`/speel/${code.toUpperCase()}`); }}>
          <input value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))} placeholder="CODE" aria-label="Tafelcode" />
          <button disabled={code.length !== 4}>Meedoen</button>
        </form>
      </div>
      )}
      {account.session && <p className="home-klein">Ingelogd als {account.naam || account.session.user.email}. <button className="link" onClick={account.uitloggen}>Uitloggen</button></p>}
      {err && <p className="fout">{err}</p>}
      <p className="home-klein">Regels: D&amp;D 5e SRD 5.2.1 (CC-BY-4.0), Wizards of the Coast. Verhaal, namen en beelden zijn eigen werk.</p>
    </main>
  );
}
