'use client';
import { useEffect, useState } from 'react';
import type { RoomHandle } from './useRoom';

/** Het grote scherm meldt dat het nog animeert (seintje niet ouder dan 5 seconden). */
export function tafelSpeelt(t: RoomHandle['tafel'], now = performance.now()) {
  return !!t && now - t.op < 5000 && t.bezig;
}

/** Tikt elke 200 ms zolang `active` waar is, voor alles wat op de klok wacht. */
export function useNow(active: boolean) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    // Stopt de klok, dan nog één keer de echte tijd: de laatste tik kan 200 ms oud zijn.
    if (!active) return setNow(performance.now());
    const t = setInterval(() => setNow(performance.now()), 200);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/**
 * true zolang het grote scherm nog bezig is met wat er net gebeurde: de telefoon verklapt dan niets.
 * Het antwoord komt van de echte tijd; de klok tikt alleen om opnieuw te tekenen. Vergelijken met de laatste tik
 * ging mis: was het scherm net na die tik klaar, dan stopte de klok en bleef de telefoon wachten.
 */
export function useTafelBezig(busyUntil: number, tafel: RoomHandle['tafel']) {
  const bezig = busyUntil > performance.now() || tafelSpeelt(tafel);
  useNow(bezig);
  return bezig;
}
