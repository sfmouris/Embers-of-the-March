'use client';
import { useEffect, useRef, useState } from 'react';
import { getHeld } from '@embers/content';
import { UitlegKnop } from './Uitleg';
import { ongelezen, type Command, type VerhaalActie, type VerhaalStand, type Wacht } from '@embers/engine';
import type { PublicState } from '@/lib/shared/net';
import { Geheim } from './Geheim';
import { QuestBalk } from '../Quest';
import { portretSpreker } from '@/lib/client/tokens';
import { opslag } from '@/lib/client/opslag';
import { useTafelBezig } from '@/lib/client/tafelTijd';
import type { RoomHandle } from '@/lib/client/useRoom';
import { Werp } from './Werp';

const roep = (h: string) => getHeld(h).roepnaam;
const VAARDIGHEID: Record<string, string> = {
  atletiek: 'Athletics', vingervlugheid: 'Sleight of Hand', sluipen: 'Stealth', religie: 'Religion',
  arcana: 'Arcana', overtuigen: 'Persuasion', intimideren: 'Intimidation', misleiden: 'Deception',
};
const bonusTekst = (b: number) => (b >= 0 ? `+${b}` : `${b}`);
export const vaardigheidEn = (v: string) => VAARDIGHEID[v] ?? v;

/** Telefoon tijdens het verhaal: berichten, keuzes, stemmen, worpen, het raadsel en gesprekken. */
export function VerhaalTel(props: {
  state: PublicState;
  heroId: string;
  token: string;
  hostToken: string;
  isHost: boolean;
  act: (cmd: Command) => Promise<boolean>;
  onRegie: () => void;
  busyUntil: number;
  tafel: RoomHandle['tafel'];
}) {
  const { state, heroId, token, hostToken, isHost, act } = props;
  // Het grote scherm speelt nog (een worp rolt): de telefoon verklapt de uitslag niet.
  const tafelBezig = useTafelBezig(props.busyUntil, props.tafel);
  const [boek, setBoek] = useState(false);
  const st = state.verhaal as VerhaalStand;
  const [bezig, setBezig] = useState(false);
  const held = getHeld(heroId);
  const hp = st.hp[heroId] ?? held.leven;
  const berichten = [...(st.telefoon[heroId] ?? [])].reverse();
  const laatste = berichten[0]?.n ?? 0;
  // Berichten die je nog niet hebt weggetikt staan in beeld; daarna zitten ze in je dagboek.
  const sleutel = `embers:${state.code}:${heroId}:gelezen`;
  const [gelezenNr, setGelezenNr] = useState<number | null>(null);
  useEffect(() => setGelezenNr(Number(opslag.get(sleutel) ?? 0) || 0), [sleutel]);
  const ongelezenBerichten = gelezenNr === null ? [] : berichten.filter(b => b.n > gelezenNr);
  const gezien = useRef(laatste);
  useEffect(() => {
    if (laatste > gezien.current) {
      gezien.current = laatste;
      if ('vibrate' in navigator) navigator.vibrate?.([80, 50, 80]);
    }
  }, [laatste]);
  /** Eén bericht tegelijk: het oudste ongelezen bericht staat in beeld, "Gelezen" haalt het volgende op. */
  const volgende = [...ongelezenBerichten].sort((a, b) => a.n - b.n)[0];
  const leesTot = (n: number) => {
    opslag.set(sleutel, String(n));
    setGelezenNr(n);
  };
  const notities = [...(st.notities?.[heroId] ?? [])].reverse();
  // De tafel wacht op jouw worp: die staat bovenaan, een bericht voor jou komt eronder.
  const w0 = st.wacht;
  const moetGooien = !!w0 && w0.t === 'proef' && !ongelezen(state).length
    && (w0.wie === 'iemand' ? Object.keys(w0.worpen).length === 0 : w0.wie.includes(heroId) && !w0.worpen[heroId]);

  const doe = async (actie: VerhaalActie, alsGastheer = false) => {
    if (bezig) return false;
    setBezig(true);
    try {
      return await act({ t: 'verhaal', token: alsGastheer ? hostToken : token, actie });
    } finally {
      setBezig(false);
    }
  };

  return (
    <div className="verhaal-tel" style={{ ['--kleur' as string]: held.kleur }}>
      <header className="kop2">
        <span className="kop2-portret"><img src={`/tokens/${heroId}-groot.webp`} alt="" /></span>
        <div className="kop2-tekst">
          <div className="kop2-rij">
            <b>{held.roepnaam}{state.inspiratie?.includes(heroId) && <i className="insp" title="Heroic Inspiration" aria-label="Heroic Inspiration" />}</b>
          </div>
          <div className="kop2-hp" role="meter" aria-valuemin={0} aria-valuemax={held.leven} aria-valuenow={hp} aria-label="Hit Points"><i className={hp * 2 > held.leven ? 'ruim' : hp * 4 > held.leven ? 'krap' : 'laag'} style={{ width: `${(100 * hp) / held.leven}%` }} /><span>{hp}/{held.leven} HP</span></div>
        </div>
        <button className="regie-knop boek-knop" onClick={() => setBoek(true)} aria-label="Notities" aria-haspopup="dialog">
          <svg viewBox="0 0 24 24" aria-hidden><path d="M4 5.5C6.5 4.3 9.5 4.3 12 6c2.5-1.7 5.5-1.7 8-.5v13c-2.5-1.2-5.5-1.2-8 .5-2.5-1.7-5.5-1.7-8-.5z M12 6v13" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
        </button>
        <UitlegKnop />
        {isHost && <button className="regie-knop" onClick={props.onRegie} aria-label="Regie" aria-haspopup="dialog">⚙</button>}
      </header>

      <QuestBalk state={state} />

      {moetGooien && (
        <section className="vt-nu">
          <WachtKaart w={st.wacht!} st={st} heroId={heroId} isHost={isHost} bezig={bezig} doe={doe} tafelBezig={tafelBezig} />
        </section>
      )}

      {volgende && (
        <section className={`vt-post ${volgende.groep ? 'groep' : ''}`} aria-label={volgende.groep ? 'Voor iedereen' : 'Alleen voor jou'}>
          <h3>{volgende.groep ? 'Voor iedereen' : 'Alleen voor jou'}{ongelezenBerichten.length > 1 && <small>nog {ongelezenBerichten.length - 1}</small>}</h3>
          <Bericht key={volgende.n} tekst={volgende.tekst} />
          <button className="keuze-knop" onClick={() => leesTot(volgende.n)}>Gelezen</button>
        </section>
      )}

      {!moetGooien && <section className="vt-nu">
        {st.wacht && !ongelezen(state).length
          ? <WachtKaart w={st.wacht} st={st} heroId={heroId} isHost={isHost} bezig={bezig} doe={doe} tafelBezig={tafelBezig} />
          : ongelezenBerichten.length === 0 && <p className="vt-luister">Kijk en luister naar het grote scherm.</p>}
      </section>}

      {boek && (
        <div className="regie boek" onClick={() => setBoek(false)}>
          <div className="regie-paneel" role="dialog" aria-modal="true" aria-labelledby="boek-titel" onClick={e => e.stopPropagation()}>
            <h2 id="boek-titel">Notities van {held.roepnaam}</h2>
            <Geheim key={heroId} code={state.code} token={token} kort />
            <h3>Onthoud</h3>
            {notities.length === 0
              ? <p className="vt-leeg">Nog niets om te onthouden.</p>
              : <ul className="boek-notities">{notities.map(n => <li key={n}>{n}</li>)}</ul>}
            {(st.ontmoet?.length ?? 0) > 0 && (
              <>
                <h3>Wie je ontmoette</h3>
                <ul className="boek-personages">
                  {[...st.ontmoet!].reverse().map(p => (
                    <li key={p.id}>
                      {portretSpreker(p.id) ? <img src={portretSpreker(p.id)!} alt="" /> : <span className="vt-p-leeg">{p.naam[0]}</span>}
                      <div><b>{p.naam}</b><span>{p.rol}</span></div>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {berichten.length > 0 && (
              <details className="boek-alles">
                <summary>Alle berichten teruglezen ({berichten.length})</summary>
                <div className="boek-lijst">{berichten.map(b => <Bericht key={b.n} tekst={b.tekst} />)}</div>
              </details>
            )}
            <button className="link" onClick={() => setBoek(false)}>Sluiten</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Kleine statusregel: wie is er aan zet en wat gebeurt er. Subtiel, zodat het grote scherm de aandacht houdt. */
function Status({ wie, children }: { wie?: string[]; children: React.ReactNode }) {
  return (
    <p className="vt-status">
      {wie?.map(h => <img key={h} src={`/tokens/${h}-groot.webp`} alt="" style={{ ['--kleur' as string]: getHeld(h).kleur }} />)}
      <span>{children}</span>
    </p>
  );
}

/** Een bericht. "Titel: tekst" krijgt een kop. */
function Bericht({ tekst, nieuw, groot }: { tekst: string; nieuw?: boolean; groot?: boolean }) {
  const m = /^([^:“"]{2,40}?):\s+(.*)$/s.exec(tekst);
  return (
    <article className={`vt-bericht ${groot ? 'vt-groot' : ''} ${nieuw ? 'nieuw' : ''}`}>
      {nieuw && <span className="vt-nieuw">Nieuw</span>}
      {m ? <><h4>{m[1]}</h4><p>{m[2]}</p></> : <p>{tekst}</p>}
    </article>
  );
}

function WachtKaart({ w, st, heroId, isHost, bezig, doe, tafelBezig }: { w: Wacht; st: VerhaalStand; heroId: string; isHost: boolean; bezig: boolean; doe: (a: VerhaalActie, host?: boolean) => Promise<boolean>; tafelBezig: boolean }) {
  const [naam, setNaam] = useState('');
  switch (w.t) {
    case 'keuze': {
      const ik = w.vorm === 'stemming' || w.wie === heroId || (isHost && w.vorm === 'aanvoerder');
      const stemmen = Object.keys(w.stemmen).length;
      if (!ik) return <Status wie={[w.wie]}>{w.vorm === 'eigen' ? `${roep(w.wie)} denkt even na.` : `${roep(w.wie)} kiest. Denk hardop mee!`}</Status>;
      return (
        <div className="vt-kaart">
          <h2>{w.vraag}</h2>
          {w.vorm === 'stemming' && <p className="vt-sub">Stem allemaal. Bij gelijke stand beslist {roep(st.aanvoerder)}. {stemmen} gestemd.</p>}
          {w.vorm === 'aanvoerder' && <p className="vt-sub">{roep(w.wie)} beslist. Overleg hardop!</p>}
          {w.vorm === 'eigen' && w.wie === heroId && <p className="vt-sub">Geheim. Alleen jij ziet dit.</p>}
          {ik ? (
            <div className="vt-opties">
              {w.opties.map(o => (
                <button key={o.id} className={`keuze-knop ${w.stemmen[heroId] === o.id ? 'gekozen' : ''}`} disabled={bezig} onClick={() => doe({ soort: 'kies', optie: o.id }, w.vorm === 'aanvoerder' && w.wie !== heroId)}>
                  <b>{o.tekst}</b>
                  {o.uitleg && <small>{o.uitleg}</small>}
                  {w.vorm === 'stemming' && <em>{Object.values(w.stemmen).filter(x => x === o.id).length || ''}</em>}
                </button>
              ))}
            </div>
          ) : null}
          {isHost && w.vorm === 'stemming' && stemmen > 0 && <button className="link" onClick={() => doe({ soort: 'beslis' }, true)}>Niet iedereen stemt? Tel de stemmen nu.</button>}
        </div>
      );
    }
    case 'proef': {
      const mag = w.wie === 'iemand' ? Object.keys(w.worpen).length === 0 : w.wie.includes(heroId) && !w.worpen[heroId];
      const mijn = w.worpen[heroId];
      const bonus = bonusTekst(getHeld(heroId).proeven[w.vaardigheid] ?? 0);
      if (mag) {
        // Echte worp: veeg de d20 omhoog, hij rolt over het grote scherm.
        return (
          <div className="vt-kaart vt-proef">
            <p className="vt-oog">{vaardigheidEn(w.vaardigheid)} check · DC {w.dc} · jouw bonus {bonus}{w.wie === 'iemand' ? ' · wie het eerst gooit' : ''}</p>
            <h2>{w.vraag}</h2>
            <Werp titel="Gooi de d20" die={20} color={getHeld(heroId).kleur} onThrow={thr => doe({ soort: 'gooi', throw: thr })} />
          </div>
        );
      }
      if (mijn) return <Status wie={[heroId]}>{tafelBezig ? 'Je steen rolt. Kijk naar het grote scherm!' : `Je gooide ${mijn.d20}, samen ${mijn.totaal}. ${mijn.gelukt ? 'Gelukt!' : 'Mislukt.'}${w.groep ? ` ${Object.keys(w.worpen).length} van ${w.wie === 'iemand' ? 1 : w.wie.length} gegooid.` : ''}`}</Status>;
      return <Status wie={w.wie === 'iemand' ? undefined : w.wie}>{w.wie === 'iemand' ? 'Er is al gegooid. Kijk naar het grote scherm.' : `${w.wie.map(roep).join(' en ')} gooit. Kijk naar het grote scherm.`}</Status>;
    }
    case 'benoem':
      if (w.wie !== heroId && !isHost) return <Status wie={[w.wie]}>{roep(w.wie)} kiest een naam. Roep gerust ideeën!</Status>;
      return (
        <div className="vt-kaart">
          <h2>{w.vraag}</h2>
          {w.wie === heroId || isHost ? (
            <>
              <div className="vt-opties">
                {w.voorstellen.map(v => <button key={v} className="keuze-knop" disabled={bezig} onClick={() => doe({ soort: 'noem', naam: v }, w.wie !== heroId)}><b>{v}</b></button>)}
              </div>
              <form className="vt-naam" onSubmit={e => { e.preventDefault(); if (naam.trim()) doe({ soort: 'noem', naam }, w.wie !== heroId); }}>
                <input value={naam} onChange={e => setNaam(e.target.value)} maxLength={24} placeholder="Of typ zelf een naam" />
                <button className="keuze-knop" disabled={bezig || !naam.trim()}>OK</button>
              </form>
            </>
          ) : null}
        </div>
      );
    case 'raadsel': {
      const ring = w.ringen.find(r => r.held === heroId);
      const klaar = w.ringen.filter(r => w.standen[r.held]).length;
      return (
        <div className="vt-kaart">
          <h2>De sterrenvloer</h2>
          <p className="vt-sub">{w.uitleg}</p>
          {ring ? (
            <>
              <p className="vt-hint">{ring.hint}</p>
              <div className="vt-opties rij">
                {ring.standen.map(s => <button key={s} className={`keuze-knop ${w.standen[heroId] === s ? 'gekozen' : ''}`} disabled={bezig} onClick={() => doe({ soort: 'ring', stand: s })}><b>{s}</b></button>)}
              </div>
            </>
          ) : <p className="vt-luister">Jij hebt geen ring. Help de anderen nadenken.</p>}
          <p className="vt-sub">{klaar} van {w.ringen.length} ringen vast. Fouten: {w.fouten}.</p>
        </div>
      );
    }
    case 'gesprek': {
      const ik = w.wie === heroId || isHost;
      if (!ik) return <Status wie={[w.wie]}>In gesprek met {w.met}. {roep(w.wie)} voert het woord.</Status>;
      return (
        <div className="vt-kaart">
          <p className="vt-oog">In gesprek met {w.met} · {w.wie === heroId ? 'jij voert het woord' : `${roep(w.wie)} voert het woord`}</p>
          {ik ? (
            <div className="vt-opties">
              {w.antwoorden.map(a => (
                <button key={a.i} className="keuze-knop" disabled={bezig} onClick={() => doe({ soort: 'antwoord', i: a.i }, w.wie !== heroId)}>
                  <b>{a.tekst}</b>
                  {a.proef && <small>Check: {a.proef.replace(/^(\w+)/, m => vaardigheidEn(m))}</small>}
                </button>
              ))}
            </div>
          ) : <p className="vt-luister">{roep(w.wie)} kiest wat er gezegd wordt.</p>}
        </div>
      );
    }
    case 'verder':
      return (
        <div className="vt-kaart">
          <h2>{w.tekst}</h2>
          {isHost && !st.klaar && <button className="groot" disabled={bezig} onClick={() => doe({ soort: 'verder' }, true)}>Verder</button>}
        </div>
      );
  }
}
