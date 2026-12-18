import type { GameEventBody } from './types';

/**
 * Hoe lang de beamer ongeveer over een gebeurtenis doet (ms). De server telt dit op,
 * zodat telefoons pas weer knoppen tonen als de animatie klaar is.
 * De beamer gebruikt dezelfde tabel om zijn animaties te timen.
 */
export const VFX_MS: Record<string, number> = {
  zwaard: 700,
  dolk: 600,
  hamer: 750,
  slag: 650,
  bijl: 800,
  pijl: 750,
  vuurschicht: 1100,
  brandende_handen: 1300,
  verbrijzelen: 1300,
  heilige_vlam: 1200,
  leidende_schicht: 1100,
  helend_woord: 1200,
  zegen: 1400,
  tweede_adem: 1100,
  golf: 1000,
  water: 1000,
  sprint: 600,
  schaduwstap: 700,
  mistige_stap: 900,
};

/** Vijandbeurten: deze soorten gaan sneller, de rest (vallen, sterven, tekst) houdt zijn tijd. */
const SNEL: Partial<Record<GameEventBody['t'], number>> = { turn: 0.4, move: 0.6, roll: 0.55, vfx: 0.7, damage: 0.7, condition: 0.6 };

export function eventMs(e: GameEventBody): number {
  const f = e.snel ? SNEL[e.t] ?? 1 : 1;
  return Math.round(basisMs(e) * f);
}

function basisMs(e: GameEventBody): number {
  switch (e.t) {
    case 'narrate':
      // Alleen het uittypen: daarna wacht de tekst op "Verder" van de gastheer.
      return Math.min(3500, 400 + e.tekst.length * 18);
    case 'phase':
      return 1600;
    case 'turn':
      return 500;
    case 'volgorde':
      return 1200;
    case 'move':
      return e.teleport ? 900 : 200 + Math.max(1, e.path.length - 1) * 170;
    case 'roll':
      return e.dice.some(d => d.sides === 20) ? (e.throw ? 2600 : 1700) : 2200;
    case 'vfx':
      return VFX_MS[e.name] ?? 900;
    case 'damage':
      return 650;
    case 'heal':
      return 800;
    case 'down':
      return 1100;
    case 'death':
      return 1000;
    case 'revive':
      return 900;
    case 'fire':
      return 500;
    case 'spawn':
      return 1000;
    case 'kreet':
      // Leestijd voor één korte zin.
      return Math.min(2600, 1100 + e.tekst.length * 30);
    case 'condition':
      return 600;
    case 'end':
      return 1500;
    case 'toast':
      // Een melding met kop staat ook groot op het scherm: die krijgt leestijd.
      return e.kop ? 1600 : 0;
  }
}
