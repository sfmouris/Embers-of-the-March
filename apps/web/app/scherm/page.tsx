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
 * Het grote scherm (beamer of tv) begint hier. Het toont alleen een QR-code. De gastheer scant die,
 * regelt alles op de telefoon, en zodra de tafel er is springt dit scherm er vanzelf heen.
 */
export default function Scherm() {
  const router = useRouter();
  const [qr, setQr] = useState('');
  const [url, setUrl] = useState('');

  useEffect(() => {
    const koppel = koppelId();
    let alive = true;
    (async () => {
      const info = await getInfo();
      const u = `${info.joinOrigin}/maak?k=${koppel}`;
      if (!alive) return;
      setUrl(u);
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
        <div className="lobby-kaart">
          <h1 className="met-logo"><img className="lobby-logo" src="/ui/logo.webp" alt="Embers of the March" /></h1>
          <p className="lobby-sub">De Nacht van de Doofpot</p>
          {qr && <img className="lobby-qr" src={qr} alt="QR-code om de tafel te maken" />}
          <p className="lobby-code"><b className="scherm-stap">Gastheer: scan met je telefoon</b></p>
          <p className="lobby-hint">Op je telefoon kies je beamer of tv, maak je de tafel en kies je je held. Dit scherm volgt vanzelf.</p>
          {url && <p className="lobby-url scherm-url">{url.replace(/^https?:\/\//, '')}</p>}
        </div>
      </div>
    </div>
  );
}
