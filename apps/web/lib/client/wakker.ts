'use client';
import { useEffect } from 'react';

type Slot = { release: () => Promise<void>; addEventListener: (t: 'release', f: () => void) => void };

/**
 * Houdt het scherm aan zolang deze pagina open is: de telefoon valt tijdens het spelen niet op slot.
 * Eerst de Wake Lock API van de browser. Kan die niet (oudere iPhone, energiebesparing), dan de
 * bekende omweg met een onzichtbaar filmpje (nosleep.js), die bij de eerste aanraking start.
 */
export function useWakker(aan = true) {
  useEffect(() => {
    if (!aan || typeof navigator === 'undefined') return;
    let weg = false;
    let slot: Slot | null = null;
    let nood: { enable: () => Promise<unknown>; disable: () => void } | null = null;
    let noodAan = false;

    const viaFilmpje = async () => {
      if (weg || noodAan) return;
      try {
        nood ??= new (await import('nosleep.js')).default();
        await nood.enable();
        noodAan = true;
      } catch {
        /* nog geen aanraking gehad: de volgende tik probeert het opnieuw */
      }
    };
    const vraag = async () => {
      if (weg || slot || document.visibilityState !== 'visible') return;
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Slot> } }).wakeLock;
      if (!wl) return viaFilmpje();
      try {
        const s = await wl.request('screen');
        if (weg) return void s.release();
        slot = s;
        // De browser laat het slot los als de pagina uit beeld gaat; bij terugkomst vragen we het opnieuw.
        s.addEventListener('release', () => { if (slot === s) slot = null; });
      } catch {
        await viaFilmpje();
      }
    };
    const zichtbaar = () => { if (document.visibilityState === 'visible') void vraag(); };
    const tik = () => void vraag();
    void vraag();
    document.addEventListener('visibilitychange', zichtbaar);
    window.addEventListener('pointerdown', tik);
    return () => {
      weg = true;
      document.removeEventListener('visibilitychange', zichtbaar);
      window.removeEventListener('pointerdown', tik);
      void slot?.release().catch(() => {});
      if (noodAan) nood?.disable();
    };
  }, [aan]);
}
