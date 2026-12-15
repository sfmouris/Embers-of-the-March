'use client';
import { useCallback, useEffect, useState } from 'react';

/** Wat voor apparaat dit is: het grote scherm (laptop aan beamer of tv) of een telefoon. */
export type Apparaat = 'scherm' | 'telefoon';

const SLEUTEL = 'embers:apparaat';

/** Raden: aanraakscherm met een korte kant onder 700 px is een telefoon, de rest is een groot scherm. */
function raad(): Apparaat {
  const grof = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  const kort = Math.min(screen.width, screen.height) < 700;
  return grof && kort ? 'telefoon' : 'scherm';
}

/**
 * Herkent het apparaat. Volgorde: ?als=scherm|telefoon, dan een eerdere keuze op dit apparaat, dan raden.
 * Geeft null tot het in de browser bekend is (geen flits van de verkeerde start).
 */
export function useApparaat(): [Apparaat | null, (a: Apparaat) => void] {
  const [apparaat, setApparaat] = useState<Apparaat | null>(null);
  useEffect(() => {
    const als = new URLSearchParams(location.search).get('als');
    let bewaard: string | null = null;
    try {
      bewaard = localStorage.getItem(SLEUTEL);
    } catch {
      /* geen opslag */
    }
    setApparaat(als === 'scherm' || als === 'telefoon' ? als : bewaard === 'scherm' || bewaard === 'telefoon' ? bewaard : raad());
  }, []);
  const kies = useCallback((a: Apparaat) => {
    setApparaat(a);
    try {
      localStorage.setItem(SLEUTEL, a);
    } catch {
      /* bewaren mag mislukken */
    }
  }, []);
  return [apparaat, kies];
}
