'use client';
import { content, getHeld } from '@embers/content';
import { NPC_TOKEN, veldPlan, type Plek } from '@/lib/client/veld';
import { ongelezen, type VerhaalStand, type Wacht } from '@embers/engine';
import type { PublicState } from '@/lib/shared/net';
import { QuestBord } from '../Quest';
import { portretSpreker } from '@/lib/client/tokens';
import { vaardigheidEn } from '@/lib/shared/termen';

/** Zelfde volgorde als de heldenstrook in een gevecht, zodat iedereen op zijn plek blijft. */
const HOEKEN = ['linksboven', 'rechtsboven', 'linksonder', 'rechtsonder'];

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
export function VerhaalBeeld({ state, spreekt, verborgen = [], rolt = [], insp = [] }: { state: PublicState; spreekt?: string; verborgen?: string[]; rolt?: string[]; insp?: string[] }) {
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
      {st.wacht && !ongelezen(state).length && <WachtBord w={st.wacht} st={st} rolt={rolt} />}
      <div className="vb-helden">
        {[...state.players].sort((a, b) => HOEKEN.indexOf(a.corner) - HOEKEN.indexOf(b.corner)).map(p => {
          const h = getHeld(p.heroId);
          const hp = st.hp[p.heroId] ?? h.leven;
          const pct = (100 * hp) / h.leven;
          const aan = st.aanvoerder === p.heroId;
          return (
            <div key={p.heroId} className={`vb-held ${aan ? 'aanvoerder' : ''}`} style={{ ['--kleur' as string]: h.kleur }}>
              <img src={`/tokens/${p.heroId}-groot.webp`} alt="" />
              <div>
                <b>{h.roepnaam}{insp.includes(p.heroId) && <i className="insp" title="Heroic Inspiration" aria-label="Heroic Inspiration" />}</b>
                <span className="vb-hp"><i className={pct > 50 ? 'ruim' : pct > 25 ? 'krap' : 'laag'} style={{ width: `${pct}%` }} /><em>{hp}/{h.leven}</em></span>
                {aan && <small>Aanvoerder</small>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WachtBord({ w, st, rolt }: { w: Wacht; st: VerhaalStand; rolt: string[] }) {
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
          <p className="vb-sub">{vaardigheidEn(w.vaardigheid)} check, DC {w.dc}. {w.wie === 'iemand' ? 'Wie waagt het? Gooi op je telefoon.' : `${w.wie.map(roep).join(', ')}: gooi op je telefoon.`}</p>
          <ul className="vb-worpen">
            {Object.entries(w.worpen).filter(([h]) => !rolt.includes(h)).map(([h, r]) => (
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
 * Wie er in de scène is, staat op het scènebeeld, van bovenaf, op een vrije plek (zie lib/client/veld.ts).
 * Helden kijken naar wie er spreekt. Wie spreekt licht op. Personages zonder eigen poppetje staan er met een portret.
 */
function Veld({ state, spreekt, verborgen }: { state: PublicState; spreekt?: string; verborgen: string[] }) {
  const st = state.verhaal as VerhaalStand;
  const plan = veldPlan(st.scene, st.kaart);
  const vrij = [...plan.npc];
  const npcs = (st.aanwezig ?? [])
    .filter(id => id !== 'menigte' && (id === spreekt || !verborgen.includes(id)))
    .map((id, i) => {
      const plek = plan.vast?.[id] ?? vrij.shift() ?? ([50 + (i - 2) * 7, 30] as Plek);
      return { id, plek, token: NPC_TOKEN[id], src: NPC_TOKEN[id] ?? portretSpreker(id), naam: st.ontmoet?.find(o => o.id === id)?.naam ?? '' };
    })
    .filter(n => n.src);
  const helden = content.helden.map(h => h.id).filter(h => state.players.some(p => p.heroId === h));
  // De helden kijken naar wie spreekt, anders naar het midden van de personages (of gewoon naar boven).
  const doel: Plek | null = npcs.find(n => n.id === spreekt)?.plek ?? (npcs.length ? [npcs.reduce((a, n) => a + n.plek[0], 0) / npcs.length, npcs.reduce((a, n) => a + n.plek[1], 0) / npcs.length] : plan.blikpunt ?? null);
  const hoek = (van: Plek, naar: Plek | null) => (naar ? (Math.atan2((naar[1] - van[1]) * 9, (naar[0] - van[0]) * 16) * 180) / Math.PI + 90 : 0);
  const heldPlek = (h: string) => plan.helden[content.helden.findIndex(x => x.id === h)] ?? plan.helden[0];
  const heldMidden: Plek = helden.length ? [helden.reduce((a, h) => a + heldPlek(h)[0], 0) / helden.length, helden.reduce((a, h) => a + heldPlek(h)[1], 0) / helden.length] : [50, 80];
  return (
    <div className={`vb-veld ${spreekt ? 'iemand-spreekt' : ''}`} style={{ ['--schaal' as string]: plan.schaal ?? 1 }} aria-hidden>
      {plan.menigte && <Menigte plekken={plan.menigte} blikpunt={plan.blikpunt ?? [50, 50]} roept={spreekt === 'menigte'} />}
      {npcs.map(n => (
        <div key={n.id} className={`vb-figuur npc ${n.token ? 'token' : 'portret'} ${spreekt === n.id ? 'spreekt' : ''}`} style={{ left: `${n.plek[0]}%`, top: `${n.plek[1]}%` }}>
          <img src={n.src!} alt="" style={n.token ? { transform: `rotate(${hoek(n.plek, heldMidden)}deg)` } : undefined} />
          <span>{n.naam}</span>
        </div>
      ))}
      {helden.map(h => {
        const plek = heldPlek(h);
        return (
          <div key={h} className={`vb-figuur held ${spreekt === h ? 'spreekt' : ''}`} style={{ left: `${plek[0]}%`, top: `${plek[1]}%`, ['--kleur' as string]: getHeld(h).kleur }}>
            <img src={`/tokens/${h}.webp`} alt="" style={{ transform: `rotate(${hoek(plek, doel)}deg)` }} />
          </div>
        );
      })}
    </div>
  );
}

const KLEED = ['#8a3a2a', '#3f6a4a', '#3a5a86', '#8a6a2e', '#6a3f6e', '#a8763a', '#4a6a70', '#9a4a3a', '#5a5046'];
const HAAR = ['#3a2416', '#5a3a1e', '#1f1712', '#8a6a3a', '#b8b0a0', '#7a3a1a'];
const HUID = ['#e8b88a', '#c8935e', '#f0c8a0', '#a8703e'];

/** Vast toevalsgetal per plek: de menigte ziet er elke keer hetzelfde uit. */
const toeval = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Burgers op het plein, van bovenaf getekend: schouders, hoofd, soms een hoed, een vlaggetje of een lantaarn.
 * Ze staan los van elkaar rond de Hearth, wiegen een beetje en veren op als de menigte iets roept.
 */
function Menigte({ plekken, blikpunt, roept }: { plekken: Plek[]; blikpunt: Plek; roept: boolean }) {
  return (
    <div className={`vb-menigte ${roept ? 'roept' : ''}`}>
      {plekken.map((p, i) => {
        const kijk = (Math.atan2((blikpunt[1] - p[1]) * 9, (blikpunt[0] - p[0]) * 16) * 180) / Math.PI + 90 + (toeval(i, 1) - 0.5) * 50;
        const kind = toeval(i, 2) < 0.2;
        const hoofddeksel = toeval(i, 3);
        const ding = toeval(i, 4);
        const kleed = KLEED[Math.floor(toeval(i, 5) * KLEED.length)];
        const haar = HAAR[Math.floor(toeval(i, 6) * HAAR.length)];
        const huid = HUID[Math.floor(toeval(i, 7) * HUID.length)];
        return (
          <span key={i} className="vb-burger" style={{ left: `${p[0]}%`, top: `${p[1]}%`, ['--kijk' as string]: `${kijk}deg`, ['--maat' as string]: kind ? 0.68 : 0.9 + toeval(i, 8) * 0.2, animationDelay: `${-toeval(i, 9) * 4}s`, animationDuration: `${3.2 + toeval(i, 10) * 2.4}s` }}>
            <svg viewBox="-50 -50 100 100">
              <ellipse cx="4" cy="7" rx="36" ry="24" fill="#000" opacity=".3" />
              {/* armen en schouders */}
              <circle cx="-31" cy="-4" r="9" fill={huid} stroke="#2a1a0e" strokeWidth="3" />
              <circle cx="31" cy="-4" r="9" fill={huid} stroke="#2a1a0e" strokeWidth="3" />
              <ellipse cx="0" cy="2" rx="33" ry="19" fill={kleed} stroke="#2a1a0e" strokeWidth="3.5" />
              <path d="M -24 6 Q 0 18 24 6" fill="none" stroke="#000" strokeOpacity=".22" strokeWidth="5" strokeLinecap="round" />
              <path d="M -22 -8 Q 0 -17 22 -8" fill="none" stroke="#fff" strokeOpacity=".2" strokeWidth="4" strokeLinecap="round" />
              {/* hoofd: haar, kap of hoed */}
              {hoofddeksel < 0.3 ? (
                <>
                  <circle cx="0" cy="-2" r="22" fill="#9a7a4a" stroke="#2a1a0e" strokeWidth="3" />
                  <circle cx="0" cy="-2" r="12" fill="#b8935a" stroke="#2a1a0e" strokeWidth="2.5" />
                </>
              ) : hoofddeksel < 0.5 ? (
                <>
                  <circle cx="0" cy="-2" r="16" fill={kleed} stroke="#2a1a0e" strokeWidth="3" />
                  <path d="M -9 -13 Q 0 -19 9 -13" fill="none" stroke="#fff" strokeOpacity=".25" strokeWidth="3" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <circle cx="0" cy="-2" r="15" fill={haar} stroke="#2a1a0e" strokeWidth="3" />
                  <path d="M -8 -10 Q 0 -16 8 -10" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="3" strokeLinecap="round" />
                  <path d="M -6 -16 Q 0 -20 6 -16 L 4 -13 Q 0 -15 -4 -13 Z" fill={huid} stroke="#2a1a0e" strokeWidth="1.5" />
                </>
              )}
              {/* in de hand: rood vlaggetje of lantaarn */}
              {ding < 0.3 && <><path d="M 31 -6 L 37 -34" stroke="#3a2416" strokeWidth="3" strokeLinecap="round" /><path d="M 37 -34 L 54 -28 L 36 -21 Z" fill="#c8321e" stroke="#2a1a0e" strokeWidth="2" /></>}
              {ding > 0.78 && <><circle cx="-33" cy="-16" r="13" fill="#ffd27a" opacity=".35" /><circle cx="-33" cy="-16" r="6" fill="#ffe9a8" stroke="#6a4a1e" strokeWidth="2" /></>}
            </svg>
          </span>
        );
      })}
    </div>
  );
}
