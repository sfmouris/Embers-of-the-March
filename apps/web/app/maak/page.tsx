'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { authHeader, useAccount } from '@/lib/client/auth';
import { Inloggen, KiesNaam } from '@/components/account/Inloggen';
import { VerderSpelen } from '@/components/home/VerderSpelen';

type Scherm = 'tafel' | 'tv';

/**
 * Telefoon van de gastheer, na het scannen van de QR op het grote scherm.
 * Stap 1: beamer of tv. Stap 2: scherm goed zetten. Stap 3: tafel maken (met toegangscode in de beta).
 * Daarna door naar het kiezen van je held: wie de tafel maakt is de gastheer.
 */
function Maak() {
  const router = useRouter();
  const koppel = useSearchParams().get('k') ?? '';
  const account = useAccount();
  const [stap, setStap] = useState(1);
  const [scherm, setScherm] = useState<Scherm>('tafel');
  const [beta, setBeta] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    try {
      setBeta(localStorage.getItem('embers:beta') ?? '');
      if (localStorage.getItem('embers:scherm') === 'tv') setScherm('tv');
    } catch {
      /* geen opslag */
    }
  }, []);

  const kies = (s: Scherm) => {
    setScherm(s);
    try {
      localStorage.setItem('embers:scherm', s);
    } catch {
      /* bewaren mag mislukken */
    }
    setStap(2);
  };

  const maak = async () => {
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
      const q = new URLSearchParams({ scherm });
      if (/^[a-z0-9]{16}$/.test(koppel)) q.set('koppel', koppel);
      const r = await fetch(`/api/rooms?${q}`, { method: 'POST', headers: { ...(await authHeader()), ...(account.beta ? { 'x-beta-code': beta } : {}) } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      if (j.gastheer) {
        try {
          localStorage.setItem(`embers:gastheer:${j.code}`, j.gastheer);
        } catch {
          /* zonder opslag wordt de eerste speler gastheer */
        }
      }
      router.push(`/speel/${j.code}`);
    } catch (e) {
      setErr((e as Error).message || 'Er ging iets mis.');
      setBusy(false);
    }
  };

  const tv = scherm === 'tv';
  return (
    <main className="home maak">
      <div className="home-achter" aria-hidden />
      <h1 className="home-logo"><img src="/ui/logo.webp" alt="Embers of the March" /></h1>
      <section className="home-blok home-maak">
        {account.aan && !account.session ? (
          <Inloggen titel="Log in om de tafel te maken" />
        ) : account.aan && !account.naam ? (
          <KiesNaam />
        ) : stap === 1 ? (
          <>
            <p className="maak-stap">Stap 1 van 3</p>
            <h2>Waar speel je op?</h2>
            <div className="maak-keuzes">
              <button type="button" className="keuze-knop" onClick={() => kies('tafel')}>
                <span><b>Beamer op tafel</b><small>Beeld plat op tafel, iedereen zit eromheen.</small></span>
              </button>
              <button type="button" className="keuze-knop" onClick={() => kies('tv')}>
                <span><b>Tv</b><small>Iedereen kijkt naar de tv, bijvoorbeeld vanaf de bank.</small></span>
              </button>
            </div>
          </>
        ) : stap === 2 ? (
          <>
            <p className="maak-stap">Stap 2 van 3</p>
            <h2>{tv ? 'Zet de tv klaar' : 'Zet de beamer klaar'}</h2>
            <ol className="maak-lijst">
              {tv ? (
                <>
                  <li>Laat het scherm met de QR-code op de tv staan. Gecast vanuit Chrome of via een HDMI-kabel kan allebei.</li>
                  <li>Zet het geluid van de tv aan: de verteller praat.</li>
                  <li>Zorg dat iedereen de tv goed ziet.</li>
                </>
              ) : (
                <>
                  <li>Richt de beamer plat op de tafel. Met een spiegel van 45° zet je de beamer op &ldquo;achterprojectie&rdquo; zodat het beeld niet gespiegeld is.</li>
                  <li>Het beeld moet de hele tafel vullen. Maak de kamer zo donker mogelijk.</li>
                  <li>Iedereen zit rond de tafel. Je held staat straks op een hoek.</li>
                </>
              )}
            </ol>
            <div className="maak-knoppen">
              <button type="button" className="link" onClick={() => setStap(1)}>Terug</button>
              <button type="button" className="groot" onClick={() => setStap(3)}>Staat klaar</button>
            </div>
          </>
        ) : (
          <>
            <p className="maak-stap">Stap 3 van 3</p>
            <h2>Maak de tafel</h2>
            <p>Daarna kies je je held. Jij bent de gastheer: jij start het avontuur.</p>
            {account.beta && (
              <input className="home-beta" value={beta} onChange={e => setBeta(e.target.value)} placeholder="Toegangscode" aria-label="Toegangscode" autoCapitalize="characters" autoComplete="off" />
            )}
            <div className="maak-knoppen">
              <button type="button" className="link" onClick={() => setStap(2)}>Terug</button>
              <button type="button" className="groot" onClick={maak} disabled={busy || (account.beta && !beta.trim())}>Maak tafel</button>
            </div>
            <VerderSpelen koppel={koppel} scherm={scherm} beta={beta} betaNodig={account.beta} />
            {!koppel && <p className="home-klein">Tip: open op het grote scherm <b>/scherm</b> en scan de QR, dan springt dat scherm vanzelf mee.</p>}
          </>
        )}
        {err && <p className="fout">{err}</p>}
      </section>
    </main>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Maak />
    </Suspense>
  );
}
