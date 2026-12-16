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
    if (!active) return;
    const t = setInterval(() => setNow(performance.now()), 200);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/** true zolang het grote scherm nog bezig is met wat er net gebeurde: de telefoon verklapt dan niets. */
export function useTafelBezig(busyUntil: number, tafel: RoomHandle['tafel']) {
  const now = useNow(busyUntil > performance.now() || tafelSpeelt(tafel));
  return busyUntil > now || tafelSpeelt(tafel, now);
}
