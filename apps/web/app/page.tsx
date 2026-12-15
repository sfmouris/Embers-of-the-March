'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAccount } from '@/lib/client/auth';
import { useApparaat } from '@/lib/client/apparaat';
import { SchermStart } from '@/components/start/SchermStart';

/**
 * Eén adres voor iedereen. Het grote scherm (laptop aan beamer of tv) krijgt de QR voor de gastheer.
 * Een telefoon krijgt meedoen met de tafelcode, en uitleg voor wie de gastheer is.
 */
export default function Home() {
  const [apparaat, kies] = useApparaat();
  if (apparaat === 'scherm') return <SchermStart naarTelefoon={() => kies('telefoon')} />;
  return <TelefoonStart klaar={apparaat === 'telefoon'} naarScherm={() => kies('scherm')} />;
}

function TelefoonStart({ klaar, naarScherm }: { klaar: boolean; naarScherm: () => void }) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const account = useAccount();
  // Terug van een verkeerde code: vorige invoer staat er weer.
  useEffect(() => {
    const c = new URLSearchParams(location.search).get('code');
    if (c) setCode(c.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4));
  }, []);
  const adres = account.info ? account.info.joinOrigin.replace(/^https?:\/\//, '') : '';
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
      {klaar && (
        <div className="home-blokken een">
          <section className="home-blok home-mee">
            <h2>Meedoen</h2>
            <p className="home-scan">Scan de QR-code op het grote scherm met je camera. Of typ de tafelcode:</p>
            <form className="home-code" onSubmit={e => { e.preventDefault(); if (code.length === 4) router.push(`/speel/${code.toUpperCase()}`); }}>
              <label htmlFor="tafelcode" className="verborgen">Tafelcode</label>
              <input id="tafelcode" value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))} placeholder="ABCD" autoCapitalize="characters" autoComplete="off" inputMode="text" />
              <button className="keuze-knop" disabled={code.length !== 4}>Meedoen</button>
            </form>
          </section>
          <section className="home-blok home-gastheer">
            <h2>Ben jij de gastheer?</h2>
            <ol className="maak-lijst">
              <li>Open <b>{adres || 'deze site'}</b> op de laptop die aan de beamer of tv hangt.</li>
              <li>Daar staat een QR-code. Scan die met deze telefoon.</li>
              <li>Maak de tafel en kies je held. De rest doet mee via het grote scherm.</li>
            </ol>
          </section>
          {account.session && <p className="home-klein">Ingelogd als {account.naam || account.session.user.email}. <button className="link" onClick={account.uitloggen}>Uitloggen</button></p>}
          <button className="link home-wissel" onClick={naarScherm}>Dit is het grote scherm</button>
        </div>
      )}
      <p className="home-voet">Regels: D&amp;D 5e SRD 5.2.1 (CC-BY-4.0), Wizards of the Coast. Verhaal, namen en beelden zijn eigen werk.</p>
    </main>
  );
}
