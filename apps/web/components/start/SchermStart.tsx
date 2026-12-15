'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { getInfo } from '@/lib/client/useRoom';

/** Geheime id voor deze koppeling. Blijft staan bij herladen (sessionStorage), zodat de QR niet verspringt. */
function koppelId(): string {
  const nieuw = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  try {
    const k = sessionStorage.getItem('embers:koppel');
    if (k && /^[a-z0-9]{16}$/.test(k)) return k;
    const n = nieuw();
    sessionStorage.setItem('embers:koppel', n);
    return n;
  } catch {
    return nieuw();
  }
}

/**
 * Start op het grote scherm (laptop aan beamer of tv). Toont één QR-code voor de gastheer.
 * Die scant, maakt de tafel op de telefoon, en dit scherm springt dan vanzelf naar de tafel
 * met de tafelcode en QR voor de andere spelers.
 */
export function SchermStart({ naarTelefoon }: { naarTelefoon?: () => void }) {
  const router = useRouter();
  const [qr, setQr] = useState('');
  const [url, setUrl] = useState('');
  const [beta, setBeta] = useState(false);

  useEffect(() => {
    const koppel = koppelId();
    let alive = true;
    (async () => {
      const info = await getInfo();
      const u = `${info.joinOrigin}/maak?k=${koppel}`;
      if (!alive) return;
      setUrl(u);
      setBeta(info.beta);
      setQr(await QRCode.toDataURL(u, { margin: 4, width: 520, color: { dark: '#1b120b', light: '#f6e8d2' } }));
    })();
    const kijk = async () => {
      try {
        const r = await fetch(`/api/scherm/${koppel}`, { cache: 'no-store' });
        const j = await r.json();
        if (alive && j.code) {
          try {
            sessionStorage.removeItem('embers:koppel');
          } catch {
            /* geen opslag */
          }
          router.replace(`/tafel/${j.code}`);
        }
      } catch {
        /* volgende keer opnieuw */
      }
    };
    const t = setInterval(kijk, 2000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [router]);

  return (
    <div className="tafel scherm-wacht">
      <div className="lobby">
        <div className="scherm-start">
          <div className="scherm-start-kop">
            <h1 className="met-logo"><img className="lobby-logo" src="/ui/logo.webp" alt="Embers of the March" /></h1>
            <p className="lobby-sub">De Nacht van de Doofpot</p>
          </div>
          <div className="scherm-start-qr">
            {qr ? <img className="lobby-qr" src={qr} alt="QR-code voor de gastheer" /> : <div className="lobby-qr leeg" />}
            {url && <p className="scherm-url">Geen camera? Ga naar <b>{url.replace(/^https?:\/\//, '')}</b></p>}
          </div>
          <div className="scherm-start-uitleg">
            <h2>Gastheer, scan deze code</h2>
            <ol>
              <li>Scan de QR-code met de camera van je telefoon.</li>
              <li>Kies beamer of tv{beta ? ', vul de toegangscode in' : ''} en maak de tafel.</li>
              <li>Dit scherm toont dan de tafelcode. De andere spelers scannen die en kiezen hun held.</li>
            </ol>
            <p className="scherm-start-spelers">Speler? Wacht even tot de gastheer de tafel heeft gemaakt.</p>
          </div>
        </div>
        {naarTelefoon && <button className="scherm-wissel" onClick={naarTelefoon}>Dit is een telefoon</button>}
      </div>
    </div>
  );
}
