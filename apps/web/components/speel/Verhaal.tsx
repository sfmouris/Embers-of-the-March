'use client';
import { useEffect, useRef, useState } from 'react';
import { getHeld } from '@embers/content';
import { UitlegKnop } from './Uitleg';
import { ongelezen, type Command, type VerhaalActie, type VerhaalStand, type Wacht } from '@embers/engine';
import type { PublicState } from '@/lib/shared/net';
import { Geheim } from './Geheim';
import { QuestBalk } from '../Quest';
import { portretSpreker } from '@/lib/client/tokens';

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
}) {
  const { state, heroId, token, hostToken, isHost, act } = props;
  const st = state.verhaal as VerhaalStand;
  const [bezig, setBezig] = useState(false);
  const held = getHeld(heroId);
  const hp = st.hp[heroId] ?? held.leven;
  const berichten = [...(st.telefoon[heroId] ?? [])].reverse();
  const laatste = berichten[0]?.n ?? 0;
  const gezien = useRef(laatste);
  const [nieuw, setNieuw] = useState(0);
  useEffect(() => {
    if (laatste > gezien.current) {
      setNieuw(laatste);
      gezien.current = laatste;
      if ('vibrate' in navigator) navigator.vibrate?.([80, 50, 80]);
    }
  }, [laatste]);

  const doe = async (actie: VerhaalActie, alsGastheer = false) => {
    if (bezig) return;
    setBezig(true);
    try {
      await act({ t: 'verhaal', token: alsGastheer ? hostToken : token, actie });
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
            <b>{held.roepnaam}</b>
          </div>
          <div className="kop2-hp" role="meter" aria-valuemin={0} aria-valuemax={held.leven} aria-valuenow={hp} aria-label="Hit Points"><i style={{ width: `${(100 * hp) / held.leven}%` }} /><span>{hp}/{held.leven} HP</span></div>
        </div>
        <UitlegKnop />
        {isHost && <button className="regie-knop" onClick={props.onRegie} aria-label="Regie" aria-haspopup="dialog">⚙</button>}
      </header>

      <QuestBalk state={state} />

      <section className="vt-nu">
        {st.wacht && !ongelezen(state).length ? <WachtKaart w={st.wacht} st={st} heroId={heroId} isHost={isHost} bezig={bezig} doe={doe} /> : <p className="vt-luister">Kijk en luister naar het grote scherm.</p>}
      </section>

      <section className="vt-berichten" aria-label="Alleen voor jou">
        <h3>Alleen voor jou</h3>
        <Geheim key={heroId} code={state.code} token={token} />
        {berichten.length === 0 && <p className="vt-leeg">Nog geen berichten.</p>}
        {berichten[0] && <Bericht tekst={berichten[0].tekst} nieuw={berichten[0].n === nieuw} groot />}
        {berichten.length > 1 && (
          <details className="vt-eerder">
            <summary>Eerdere berichten ({berichten.length - 1})</summary>
            {berichten.slice(1).map(b => <Bericht key={b.n} tekst={b.tekst} />)}
          </details>
        )}
      </section>

      {(st.ontmoet?.length ?? 0) > 0 && (
        <section className="vt-personages" aria-label="Personages">
          <details>
            <summary>Personages ({st.ontmoet!.length})</summary>
            <ul>
              {[...st.ontmoet!].reverse().map(p => (
                <li key={p.id}>
                  {portretSpreker(p.id) ? <img src={portretSpreker(p.id)!} alt="" /> : <span className="vt-p-leeg">{p.naam[0]}</span>}
                  <div><b>{p.naam}</b><span>{p.rol}</span></div>
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
    </div>
  );
}

/** Wat je ziet als een ander aan zet is: wie het is, groot, en wat jij intussen kunt doen. */
function AndereAanZet({ wie, tekst }: { wie: string[]; tekst: string }) {
  return (
    <div className="vt-ander">
      <div className="vt-ander-portretten">
        {wie.map(h => <img key={h} src={`/tokens/${h}-groot.webp`} alt="" style={{ ['--kleur' as string]: getHeld(h).kleur }} />)}
      </div>
      <p>{tekst}</p>
    </div>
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

function WachtKaart({ w, st, heroId, isHost, bezig, doe }: { w: Wacht; st: VerhaalStand; heroId: string; isHost: boolean; bezig: boolean; doe: (a: VerhaalActie, host?: boolean) => void }) {
  const [naam, setNaam] = useState('');
  switch (w.t) {
    case 'keuze': {
      const ik = w.vorm === 'stemming' || w.wie === heroId || (isHost && w.vorm === 'aanvoerder');
      const stemmen = Object.keys(w.stemmen).length;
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
          ) : (
            <AndereAanZet wie={[w.wie]} tekst={w.vorm === 'eigen' ? `${roep(w.wie)} denkt na...` : `${roep(w.wie)} kiest. Denk mee en overleg hardop!`} />
          )}
          {isHost && w.vorm === 'stemming' && stemmen > 0 && <button className="link" onClick={() => doe({ soort: 'beslis' }, true)}>Niet iedereen stemt? Tel de stemmen nu.</button>}
        </div>
      );
    }
    case 'proef': {
      const mag = w.wie === 'iemand' ? Object.keys(w.worpen).length === 0 : w.wie.includes(heroId) && !w.worpen[heroId];
      const mijn = w.worpen[heroId];
      return (
        <div className="vt-kaart">
          <h2>{w.vraag}</h2>
          <p className="vt-sub">{vaardigheidEn(w.vaardigheid)} check, DC {w.dc}. Jouw bonus: {bonusTekst(getHeld(heroId).proeven[w.vaardigheid] ?? 0)}.</p>
          {w.wie === 'iemand' && mag && <p className="vt-sub">Wie doet het? Wie het eerst gooit.</p>}
          {w.wie !== 'iemand' && !w.wie.includes(heroId) && <AndereAanZet wie={w.wie} tekst={`${w.wie.map(roep).join(' en ')} gooit. Kijk naar het grote scherm.`} />}
          {mag && <button className="groot vt-gooi" disabled={bezig} onClick={() => doe({ soort: 'gooi' })}><img src="/ui/d20.webp" alt="" /> Gooi d20</button>}
          {mijn && <p className={`vt-worp ${mijn.gelukt ? 'ok' : 'mis'}`}>{mijn.d20} → {mijn.totaal}. {mijn.gelukt ? 'Gelukt!' : 'Mislukt.'}</p>}
          {w.groep && <p className="vt-sub">{Object.keys(w.worpen).length} van {w.wie === 'iemand' ? 1 : w.wie.length} gegooid. De helft moet slagen.</p>}
        </div>
      );
    }
    case 'benoem':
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
          ) : <AndereAanZet wie={[w.wie]} tekst={`${roep(w.wie)} kiest een naam. Roep gerust ideeën!`} />}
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
      return (
        <div className="vt-kaart">
          <h2>In gesprek met {w.met}</h2>
          <p className="vt-sub">{roep(w.wie)} voert het woord. De rest: fluister je voorstel!</p>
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
