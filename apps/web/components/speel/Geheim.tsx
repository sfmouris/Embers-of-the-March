'use client';
import { useEffect, useState } from 'react';
import { authHeader } from '@/lib/client/auth';

const vibrate = (p: number | number[]) => {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(p);
};

/** Geheim, band, doel en beloning van je held. Pas zichtbaar na een tik, zodat buren niet meelezen. */
export function Geheim({ code, token, kort = false }: { code: string; token: string; kort?: boolean }) {
  // Het geheim hoort bij tafel én held. Wisselt de held (solo), dan geeft de ouder een nieuwe key
  // en begint dit onderdeel dicht en leeg. Een laat antwoord voor een andere held telt niet.
  const [open, setOpen] = useState(false);
  const [g, setG] = useState<{ voor: string; geheim: string; band: string; doel?: string; beloning?: string; onthoud?: string[] } | null>(null);
  /** In het notitieboekje: eerst alleen de korte regels, de hele tekst op verzoek. */
  const [alles, setAlles] = useState(false);
  const [fout, setFout] = useState(false);
  const [poging, setPoging] = useState(0);
  const voor = `${code}:${token}`;
  useEffect(() => {
    if (!open || (g && g.voor === voor)) return;
    let geldig = true;
    setFout(false);
    authHeader()
      .then(h => fetch(`/api/rooms/${code}/geheim`, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify({ token }) }))
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(j => geldig && setG({ voor, geheim: j.geheim, band: j.band, doel: j.doel, beloning: j.beloning, onthoud: j.onthoud }))
      .catch(() => geldig && setFout(true));
    return () => {
      geldig = false;
    };
  }, [open, g, code, token, voor, poging]);
  const zichtbaar = g && g.voor === voor ? g : null;
  return (
    <div className={`geheim ${open ? 'open' : ''}`}>
      <button aria-expanded={open} onClick={() => { setOpen(!open); vibrate(30); }}>
        <img src="/ui/lakzegel.webp" alt="" />
        <span><b>{open ? 'Verberg je geheim' : 'Jouw geheim en doel'}</b>{!open && <small>Tik om te lezen. Laat niemand meekijken.</small>}</span>
      </button>
      {open && (zichtbaar ? kort && !alles && zichtbaar.onthoud?.length ? (
        <>
          <ul className="geheim-kort">
            {zichtbaar.onthoud.map(r => {
              const i = r.indexOf(': ');
              return <li key={r}>{i > 0 ? <><b>{r.slice(0, i)}</b>{r.slice(i + 1)}</> : r}</li>;
            })}
          </ul>
          <p><button className="link" onClick={() => setAlles(true)}>Lees het hele geheim</button></p>
        </>
      ) : (
        <>
          {zichtbaar.doel && <p className="geheim-doel"><b>Je doel:</b> {zichtbaar.doel}</p>}
          {zichtbaar.beloning && <p><b>Beloning:</b> {zichtbaar.beloning}</p>}
          <p><b>Geheim:</b> {zichtbaar.geheim}</p>
          <p><b>Band:</b> {zichtbaar.band}</p>
        </>
      ) : fout ? (
        <p>Ophalen mislukt. <button className="link" onClick={() => setPoging(p => p + 1)}>Opnieuw proberen</button></p>
      ) : <p>Even ophalen...</p>)}
    </div>
  );
}
