'use client';
import { useState } from 'react';
import { getHeld, getVaardigheid } from '@embers/content';
import { TERMEN, ZO_SPEEL_JE } from '@/lib/shared/termen';
import { Geheim } from './Geheim';

/**
 * Introductie van je held in vijf korte kaarten: wie je bent, je verhaal, je kaarten, je geheim, zo speel je.
 * Iedereen leest op de eigen telefoon; op het grote scherm verschijnt een vinkje als je klaar bent.
 */
export function HeldIntro({ heroId, code, token, onKlaar }: { heroId: string; code: string; token: string; onKlaar: () => void }) {
  const h = getHeld(heroId);
  const [i, setI] = useState(0);
  const kaarten: { titel: string; inhoud: React.ReactNode }[] = [
    {
      titel: h.naam,
      inhoud: (
        <>
          <img className="intro-portret" src={`/tokens/${h.id}-groot.webp`} alt="" />
          <p className="intro-sub">{h.volk} · {h.klasse}</p>
          {h.uiterlijk && <p>{h.uiterlijk}</p>}
          <dl className="intro-stats">
            <div><dt>HP</dt><dd>{h.leven}</dd></div>
            <div><dt>AC</dt><dd>{h.pantser}</dd></div>
            <div><dt>Speed</dt><dd>{h.snelheid} m</dd></div>
          </dl>
          <p><b>{h.rol}.</b> {h.speelstijl}</p>
        </>
      ),
    },
    { titel: 'Jouw verhaal', inhoud: <>{(h.intro.length ? h.intro : [h.achtergrond]).map((t, n) => <p key={n}>{t}</p>)}</> },
    {
      titel: 'Wat je kunt',
      inhoud: (
        <ul className="intro-kaarten">
          {h.vaardigheden.map(id => {
            const v = getVaardigheid(id);
            return <li key={id}><b>{v.naam}</b><span>{v.uitleg}</span></li>;
          })}
        </ul>
      ),
    },
    { titel: 'Alleen voor jou', inhoud: <><p>Je hebt een geheim en een eigen doel. Lees het zonder dat anderen meekijken. Vertellen mag, zwijgen ook.</p><Geheim key={heroId} code={code} token={token} /></> },
    { titel: 'Zo speel je', inhoud: <ol className="intro-zo">{ZO_SPEEL_JE.map((t, n) => <li key={n}>{t}</li>)}</ol> },
  ];
  const k = kaarten[i];
  const laatste = i === kaarten.length - 1;
  return (
    <div className="held-intro">
      <button className="link intro-over" onClick={onKlaar}>Overslaan</button>
      <div className="intro-stip" aria-label={`Kaart ${i + 1} van ${kaarten.length}`}>{kaarten.map((_, n) => <i key={n} className={n === i ? 'aan' : ''} />)}</div>
      <h2>{k.titel}</h2>
      <div className="intro-inhoud" key={i}>{k.inhoud}</div>
      <div className="intro-knoppen">
        {i > 0 ? <button className="keuze-knop" onClick={() => setI(i - 1)}>Terug</button> : <span />}
        {laatste ? <button className="groot" onClick={onKlaar}>Klaar, ik ken mijn held</button> : <button className="groot" onClick={() => setI(i + 1)}>Volgende</button>}
      </div>
    </div>
  );
}

/** Uitleg van termen en spel, altijd op te roepen met de knop "?". */
export function Woordenlijst({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'zo' | 'termen'>('termen');
  return (
    <div className="woordenlijst" role="dialog" aria-modal="true" aria-label="Uitleg">
      <div className="wl-kop">
        <div className="wl-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'termen'} className={tab === 'termen' ? 'aan' : ''} onClick={() => setTab('termen')}>Termen</button>
          <button role="tab" aria-selected={tab === 'zo'} className={tab === 'zo' ? 'aan' : ''} onClick={() => setTab('zo')}>Zo speel je</button>
        </div>
        <button className="wl-sluit" onClick={onClose} aria-label="Sluiten">✕</button>
      </div>
      {tab === 'termen' ? (
        <dl className="wl-termen">{TERMEN.map(t => <div key={t.term}><dt>{t.term}</dt><dd>{t.uitleg}</dd></div>)}</dl>
      ) : (
        <ol className="intro-zo">{ZO_SPEEL_JE.map((t, n) => <li key={n}>{t}</li>)}</ol>
      )}
    </div>
  );
}

/** Ronde knop "?" voor in de kop. */
export function UitlegKnop() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="uitleg-knop" onClick={() => setOpen(true)} aria-label="Uitleg van termen en spel">?</button>
      {open && <Woordenlijst onClose={() => setOpen(false)} />}
    </>
  );
}
