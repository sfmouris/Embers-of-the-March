'use client';
import { memo, useEffect, useRef } from 'react';
import { portretSpreker } from '@/lib/client/tokens';

export interface Narration {
  id: number;
  spreker?: string;
  wie?: string;
  nieuw?: { rol: string };
  tekst: string;
  /** Meteen helemaal tonen (tafel net geopend) */
  direct?: boolean;
}

/** Hoe lang het uittypen duurt. Kort: lezen gaat sneller dan letters zien verschijnen. */
export const typeDuur = (tekst: string) => Math.min(2400, 250 + tekst.length * 16);

/**
 * Verteltekst onderin. Typt zichzelf uit zonder de rest van de tafel opnieuw te tekenen
 * (de tekst gaat rechtstreeks in de DOM), en meldt via onKlaar wanneer alles in beeld staat.
 */
export const Verteller = memo(function Verteller({ narr, wachtOpVerder, onKlaar }: { narr: Narration; wachtOpVerder: boolean; onKlaar: (id: number) => void }) {
  const zichtbaar = useRef<HTMLSpanElement>(null);
  const rest = useRef<HTMLSpanElement>(null);
  const doos = useRef<HTMLDivElement>(null);
  const pijl = useRef<HTMLDivElement>(null);
  const klaarRef = useRef(onKlaar);
  klaarRef.current = onKlaar;

  useEffect(() => {
    const { tekst } = narr;
    const duur = narr.direct ? 0 : typeDuur(tekst);
    const t0 = performance.now();
    let raf = 0;
    let vorige = -1;
    const stap = () => {
      const n = duur ? Math.min(tekst.length, Math.ceil(((performance.now() - t0) / duur) * tekst.length)) : tekst.length;
      if (n !== vorige) {
        vorige = n;
        if (zichtbaar.current) zichtbaar.current.textContent = tekst.slice(0, n);
        if (rest.current) rest.current.textContent = tekst.slice(n);
        // Lange tekst: scroll mee met het uittypen.
        const el = doos.current;
        if (el && el.scrollHeight > el.clientHeight) el.scrollTop = (el.scrollHeight - el.clientHeight) * (n / Math.max(1, tekst.length));
      }
      if (n < tekst.length) raf = requestAnimationFrame(stap);
      else {
        if (pijl.current) pijl.current.hidden = false;
        klaarRef.current(narr.id);
      }
    };
    stap();
    return () => cancelAnimationFrame(raf);
  }, [narr]);

  const portret = portretSpreker(narr.wie, narr.spreker);
  return (
    <div className={`verteller ${narr.nieuw ? 'onthul' : ''} ${portret ? 'met-portret' : ''}`} data-dek>
      {portret && (
        <div className="vt-portret">
          <img src={portret} alt="" />
          {narr.nieuw && <div className="vt-onthul"><b>{narr.spreker}</b><span>{narr.nieuw.rol}</span></div>}
        </div>
      )}
      {narr.spreker && <div className="spreker">{narr.spreker}</div>}
      <div className="verteller-tekst" ref={doos}><span ref={zichtbaar} /><span className="rest" ref={rest}>{narr.tekst}</span></div>
      {wachtOpVerder && <div className="verteller-verder" aria-hidden ref={pijl} hidden>▼</div>}
    </div>
  );
});
