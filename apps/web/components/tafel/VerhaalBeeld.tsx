'use client';
import { getHeld } from '@embers/content';
import { ongelezen, type VerhaalStand, type Wacht } from '@embers/engine';
import type { PublicState } from '@/lib/shared/net';
import { QuestBord } from '../Quest';
import { portretSpreker } from '@/lib/client/tokens';

/** Achtergrond per verhaalscène of kaart-id uit het draaiboek. */
const BEELD: Record<string, string> = {
  kapel: '/kaarten/kapel-bij-de-haard.jpg',
  markt: '/kaarten/markt.jpg',
  taverne: '/kaarten/taverne.jpg',
  stad: '/kaarten/stad.jpg',
  smidswijk: '/kaarten/smidswijk-gildehuis.jpg',
  knekelhof: '/kaarten/knekelhof-kerkhof.jpg',
  sterrentoren: '/kaarten/sterrentoren-werkkamer.jpg',
  riool: '/kaarten/rioolingang.jpg',
  sintelgrot: '/kaarten/sintelgrot-voorhal.jpg',
  grot: '/kaarten/sintelgrot-voorhal.jpg',
};
export const beeldVoor = (st: VerhaalStand) => BEELD[st.scene] ?? BEELD[st.kaart] ?? null;

const klok = (min: number) => {
  const t = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
const roep = (h: string) => getHeld(h).roepnaam;

/** Groot scherm tijdens het verhaal: de plek, de klok, de helden en waar de groep nu over beslist. */
export function VerhaalBeeld({ state, spreekt, verborgen = [] }: { state: PublicState; spreekt?: string; verborgen?: string[] }) {
  const st = state.verhaal as VerhaalStand;
  const beeld = beeldVoor(st);
  return (
    <div className="verhaal-beeld">
      {beeld ? <div className="vb-achter" style={{ backgroundImage: `url(${beeld})` }} /> : <div className="vb-achter vb-titel"><img src="/ui/logo.webp" alt="Embers of the March" /></div>}
      <div className="vb-kop">
        <span className="vb-titel-tekst">{st.titel}</span>
        <span className="vb-klok">{klok(st.klok)}</span>
      </div>
      <QuestBord state={state} />
      <Veld state={state} spreekt={spreekt} verborgen={verborgen} />
      {st.wacht && !ongelezen(state).length && <WachtBord w={st.wacht} st={st} />}
      <div className="vb-helden">
        {state.players.map(p => {
          const h = getHeld(p.heroId);
          const hp = st.hp[p.heroId] ?? h.leven;
          const aan = st.aanvoerder === p.heroId;
          return (
            <div key={p.heroId} className={`vb-held ${aan ? 'aanvoerder' : ''}`} style={{ ['--kleur' as string]: h.kleur }}>
              <img src={`/tokens/${p.heroId}-groot.webp`} alt="" />
              <div>
                <b>{h.roepnaam}</b>
                <span className="vb-hp"><i style={{ width: `${(100 * hp) / h.leven}%` }} /><em>{hp}/{h.leven}</em></span>
                {aan && <small>Aanvoerder</small>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WachtBord({ w, st }: { w: Wacht; st: VerhaalStand }) {
  switch (w.t) {
    case 'keuze': {
      if (w.vorm === 'eigen') return <div className="vb-bord stil"><p>{roep(w.wie)} maakt een geheime keuze op de telefoon...</p></div>;
      const tel: Record<string, number> = {};
      for (const o of Object.values(w.stemmen)) tel[o] = (tel[o] ?? 0) + 1;
      return (
        <div className="vb-bord">
          <h2>{w.vraag}</h2>
          <p className="vb-sub">{w.vorm === 'stemming' ? 'Stem op je telefoon.' : `${roep(w.wie)} beslist. Overleg hardop!`}</p>
          <ul className="vb-opties">
            {w.opties.map(o => (
              <li key={o.id}>
                <b>{o.tekst}</b>
                {o.uitleg && <span>{o.uitleg}</span>}
                {w.vorm === 'stemming' && <em>{'●'.repeat(tel[o.id] ?? 0)}</em>}
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case 'proef':
      return (
        <div className="vb-bord">
          <h2>{w.vraag}</h2>
          <p className="vb-sub">DC {w.dc}. {w.wie === 'iemand' ? 'Wie waagt het? Gooi op je telefoon.' : `${w.wie.map(roep).join(', ')}: gooi op je telefoon.`}</p>
          <ul className="vb-worpen">
            {Object.entries(w.worpen).map(([h, r]) => (
              <li key={h} className={r.gelukt ? 'ok' : 'mis'}>{roep(h)}: <b>{r.d20}</b> → {r.totaal} {r.gelukt ? '✓' : '✗'}</li>
            ))}
          </ul>
        </div>
      );
    case 'benoem':
      return <div className="vb-bord"><h2>{w.vraag}</h2><p className="vb-sub">{roep(w.wie)} kiest op de telefoon.</p></div>;
    case 'raadsel':
      return (
        <div className="vb-bord">
          <h2>De sterrenvloer</h2>
          <p className="vb-sub">Elke speler draait een ring. Lees je hint hardop en overleg.</p>
          <ul className="vb-ringen">
            {w.ringen.map(r => <li key={r.held} className={w.standen[r.held] ? 'vast' : ''}>{r.naam}: {w.standen[r.held] ? 'vast' : '...'}</li>)}
          </ul>
          {w.fouten > 0 && <p className="vb-sub">Fouten: {w.fouten}</p>}
        </div>
      );
    case 'gesprek':
      return <div className="vb-bord stil"><p>In gesprek met <b>{w.met}</b>. {roep(w.wie)} voert het woord.</p></div>;
    case 'verder':
      return <div className="vb-bord"><h2>{w.tekst}</h2>{st.klaar && <p className="vb-sub">Embers of the March. Wordt vervolgd.</p>}</div>;
  }
}

/**
 * Wie er in de scène is, staat op de kaart: de personages boven, de helden eronder, naar elkaar toe.
 * Wie spreekt licht op. Personages zonder token staan er met hun portret in een ring.
 */
function Veld({ state, spreekt, verborgen }: { state: PublicState; spreekt?: string; verborgen: string[] }) {
  const st = state.verhaal as VerhaalStand;
  const npcs = (st.aanwezig ?? []).filter(id => id === spreekt || !verborgen.includes(id)).map(id => ({ id, src: portretSpreker(id), naam: st.ontmoet?.find(o => o.id === id)?.naam ?? '' })).filter(n => n.src);
  const helden = state.players.map(p => p.heroId);
  return (
    <div className={`vb-veld ${spreekt ? 'iemand-spreekt' : ''}`} aria-hidden>
      <div className="vb-rij npcs">
        {npcs.map(n => (
          <div key={n.id} className={`vb-figuur npc ${spreekt === n.id ? 'spreekt' : ''}`}>
            <img src={n.src!} alt="" />
            <span>{n.naam}</span>
          </div>
        ))}
      </div>
      <div className="vb-rij helden">
        {helden.map(h => (
          <div key={h} className={`vb-figuur held ${spreekt === h ? 'spreekt' : ''}`} style={{ ['--kleur' as string]: getHeld(h).kleur }}>
            <img src={`/tokens/${h}.webp`} alt="" />
          </div>
        ))}
      </div>
    </div>
  );
}

