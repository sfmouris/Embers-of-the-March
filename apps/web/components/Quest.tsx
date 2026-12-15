'use client';
import { getScene } from '@embers/content';
import type { Quest } from '@embers/engine';
import type { PublicState } from '@/lib/shared/net';

/** De opdracht van nu. Zonder verhaal (alleen het taverne-gevecht) komen de doelen uit de scène. */
export function questVan(state: PublicState): Quest | null {
  const q = state.verhaal?.quest;
  if (q && (q.hoofd || q.stap || q.doel)) return q;
  if (!state.verhaal && (state.phase === 'gevecht' || state.phase === 'afloop')) {
    const d = getScene(state.sceneId).doelen.map(x => x.tekst);
    if (!d.length) return null;
    return { doel: d.slice(0, 2).join('. ') + '.', neven: d[2] ? d[2] + '.' : undefined };
  }
  return null;
}

/** Opdracht bovenaan de telefoon. */
export function QuestBalk({ state }: { state: PublicState }) {
  const q = questVan(state);
  if (!q) return null;
  const gevecht = state.phase === 'gevecht' || state.phase === 'afloop';
  return (
    <section className="quest-balk" aria-label="Quest">
      <span className="quest-label">{gevecht && q.doel ? 'Doel' : 'Quest'}</span>
      <div>
        {gevecht && q.doel ? (
          <>
            <b>{q.doel}</b>
            {q.neven && <small>Bonus: {q.neven}</small>}
          </>
        ) : (
          <>
            {q.stap && <b>{q.stap}</b>}
            {q.hoofd && <small>{q.hoofd}</small>}
          </>
        )}
      </div>
    </section>
  );
}

/** Opdracht op het grote scherm tijdens het verhaal. */
export function QuestBord({ state }: { state: PublicState }) {
  const q = questVan(state);
  if (!q || (!q.stap && !q.hoofd)) return null;
  return (
    <aside className="quest-bord" aria-label="Quest">
      <span className="quest-label">Quest</span>
      {q.hoofd && <p className="quest-hoofd">{q.hoofd}</p>}
      {q.stap && <p className="quest-stap">{q.stap}</p>}
    </aside>
  );
}
