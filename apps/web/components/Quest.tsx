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

export type DoelVorm = 'lint' | 'kaart' | 'kaal';

/**
 * Stand van het gevecht op de tv: ronde, doel en wat er nog moet. Vijanden zijn stippen die doven,
 * een bondgenoot die moet blijven leven heeft een portret met een levensbalk.
 */
export function GevechtDoel({ state, titel, vorm }: { state: PublicState; titel: string; vorm: DoelVorm }) {
  const q = questVan(state);
  const vijanden = state.units.filter(u => u.side === 'vijand');
  const over = vijanden.filter(u => !u.dead).length;
  const vos = state.sceneId === 'taverne' ? state.units.find(u => u.id === 'devos') : undefined;
  const vosLeeft = !!state.flags.devos_leeft;
  const brand = state.fire.length > 0 || !!state.flags.brand_geblust;
  return (
    <aside className={`gd gd-${vorm}`} data-dek aria-label="Doel van het gevecht">
      <div className="gd-kop">
        <span className="gd-ronde">{state.phase === 'gevecht' && state.round > 0 ? `Ronde ${state.round}` : titel}</span>
        {q?.doel && <b className="gd-doel">{q.doel}</b>}
      </div>
      <ul className="gd-lijst">
        <li className={over === 0 ? 'klaar' : ''}>
          <svg className="gd-ico" viewBox="0 0 24 24" aria-hidden><path d="M4 20l5-5M7 13l4 4M9.5 14.5L19 5l1-1-.2 2.2L10.5 15.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span className="gd-pips">{vijanden.map(u => <i key={u.id} className={u.dead ? 'weg' : ''} />)}</span>
          <span className="gd-tekst">{over ? `${over} ${over === 1 ? 'vijand' : 'vijanden'}` : 'Verslagen'}</span>
        </li>
        {state.sceneId === 'taverne' && (
          <li className={vosLeeft ? '' : 'mislukt'}>
            <img className="gd-portret" src="/portret/vos.webp" alt="" />
            <span className="gd-balk"><i style={{ width: `${vos && vosLeeft ? Math.max(4, Math.round((vos.hp / vos.maxHp) * 100)) : 0}%` }} /></span>
            <span className="gd-tekst">{vosLeeft ? 'The Fox leeft' : 'The Fox gevallen'}</span>
          </li>
        )}
        {brand && (
          <li className={state.flags.brand_geblust ? 'klaar' : 'vuur'}>
            <svg className="gd-ico" viewBox="0 0 24 24" aria-hidden><path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 01-10 0c0-2 1-3.2 2-4.2.3 1.6 1 2.4 1.8 2.6C10.200 8.500 11 5.500 12 3z" fill="currentColor" /></svg>
            <span className="gd-tekst">{state.flags.brand_geblust ? 'Brand geblust' : `${state.fire.length} ${state.fire.length === 1 ? 'vak' : 'vakken'} vuur`}</span>
          </li>
        )}
      </ul>
    </aside>
  );
}
