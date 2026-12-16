'use client';
import { useRef, useState } from 'react';
import type { Throw } from '@embers/engine';

export const vibrate = (p: number | number[]) => {
  try {
    navigator.vibrate?.(p);
  } catch {
    /* niet elke telefoon kan trillen */
  }
};

/** Een steen om omhoog te vegen. Zonder onBack is er geen terugknop (Initiative). */
export function Werp({ titel, die, color, onBack, onThrow }: { titel: string; die: number; color: string; onBack?: () => void; onThrow: (t: Throw) => Promise<boolean> }) {
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [gone, setGone] = useState(false);
  const [hint, setHint] = useState('Veeg de steen omhoog, de tafel op');
  const s = useRef<{ x: number; y: number; t: number } | null>(null);
  const terugzetten = () => {
    s.current = null;
    setDrag({ x: 0, y: 0 });
  };
  return (
    <div className="modus gooi">
      <p className="modus-titel">{titel}</p>
      <div
        className="gooivlak"
        onPointerDown={e => {
          if (gone) return;
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          s.current = { x: e.clientX, y: e.clientY, t: performance.now() };
        }}
        onPointerMove={e => s.current && setDrag({ x: e.clientX - s.current.x, y: Math.min(40, e.clientY - s.current.y) })}
        onPointerCancel={terugzetten}
        onPointerUp={async e => {
          const st = s.current;
          s.current = null;
          if (!st) return;
          const dx = e.clientX - st.x;
          const dy = e.clientY - st.y;
          const dt = Math.max(60, performance.now() - st.t);
          if (dy > -60) {
            setDrag({ x: 0, y: 0 });
            setHint('Harder omhoog vegen!');
            return;
          }
          const len = Math.hypot(dx, dy);
          const power = Math.min(1, len / dt / 2 + 0.2);
          setGone(true);
          vibrate([30, 40, 20]);
          const ok = await onThrow({ dx: dx / len, dy: dy / len, power });
          if (!ok) {
            setGone(false);
            setDrag({ x: 0, y: 0 });
          }
        }}
      >
        <div className={`steen ${gone ? 'weg' : ''}`} style={{ transform: gone ? undefined : `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 3}deg)`, ['--steenkleur' as string]: color }}>
          <img src="/ui/d20.webp" alt="" draggable={false} />
          <b>d{die}</b>
        </div>
        <span className="gooi-hint" aria-live="polite">{gone ? 'Kijk naar het grote scherm!' : hint}</span>
      </div>
      {!gone && onBack && <div className="modus-knoppen"><button onClick={onBack}>Terug</button></div>}
    </div>
  );
}
