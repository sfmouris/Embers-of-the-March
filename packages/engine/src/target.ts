import { getHeld, type Vaardigheid } from '@embers/content';
import { adjacent, distM, hasCover, hasSight, terrainOf } from './grid';
import type { GameState, Unit } from './types';

/**
 * Wat een doel kost en of het mag. Telefoon en beamer gebruiken dezelfde regels als de server
 * (doAbility en heroAttack), zodat ze nooit iets anders laten zien dan wat er gebeurt.
 * Verandert niets en gooit geen dobbelsteen.
 */
export interface DoelInfo {
  /** Afstand in meters (vakken × 1,5, diagonaal telt als één vak) */
  afstand: number;
  /** Korte reden als het doel niet kan, anders null */
  reden: string | null;
  /** Pantser van het doel */
  pantser: number;
  /** Extra pantser door dekking (alleen bij aanvallen op afstand) */
  dekking: number;
  /** Advantage of Disadvantage op deze aanval */
  kant: 'voordeel' | 'nadeel' | null;
  /** Sneak Attack telt bij een treffer */
  sluip: boolean;
}

/** Advantage/Disadvantage voor een aanval, zoals heroAttack die rekent. */
export function aanvalKant(s: GameState, u: Unit, v: Vaardigheid, doel: Unit): 'voordeel' | 'nadeel' | null {
  const adv = !!doel.marked || !!u.turn.mikken || (s.round === 1 && !!s.flags.voordeel_r1);
  const dis = v.bereik > 1.5 && s.units.some(x => !x.dead && x.side === 'vijand' && adjacent(x, u));
  return adv === dis ? null : adv ? 'voordeel' : 'nadeel';
}

/** Telt Sneak Attack bij een treffer? Rogue, één keer per beurt, met Advantage of een bondgenoot naast het doel. */
export function sluipKans(s: GameState, u: Unit, v: Vaardigheid, doel: Unit): boolean {
  if (u.side !== 'held' || !v.aanval || !v.schade || u.turn.sneak) return false;
  let held;
  try { held = getHeld(u.id); } catch { return false; }
  if (!held.sluipaanval) return false;
  const kant = aanvalKant(s, u, v, doel);
  if (kant === 'nadeel') return false;
  return kant === 'voordeel' || s.units.some(x => x.id !== u.id && !x.dead && !x.down && x.side !== 'vijand' && adjacent(x, doel));
}

export function doelInfo(s: GameState, u: Unit, v: Vaardigheid, doel: Unit): DoelInfo {
  const t = terrainOf(s.sceneId);
  const afstand = distM(u, doel);
  const zicht = doel.id === u.id || hasSight(t, u, doel);
  let reden: string | null = null;
  if (doel.dead) reden = 'Al verslagen';
  else if (afstand > v.bereik) reden = 'Te ver';
  else if (v.doel === 'vijand' && !zicht) reden = 'Geen zicht';
  else if (v.genezing && doel.hp >= doel.maxHp) reden = 'Al fit';
  const dekking = v.aanval && v.bereik > 1.5 && hasCover(t, u, doel) ? 2 : 0;
  const aanval = !!v.aanval && doel.side === 'vijand';
  return { afstand, reden, pantser: doel.ac, dekking, kant: aanval ? aanvalKant(s, u, v, doel) : null, sluip: aanval && sluipKans(s, u, v, doel) };
}

/** Alle mogelijke doelen voor een vaardigheid, geldige eerst en dan op afstand. */
export function doelenVoor(s: GameState, u: Unit, v: Vaardigheid): (DoelInfo & { unit: Unit })[] {
  return s.units
    .filter(x => !x.dead && (v.doel === 'vijand' ? x.side === 'vijand' : x.side === 'held' || (x.side === 'npc' && !x.helpt && !!v.genezing)))
    .map(x => ({ unit: x, ...doelInfo(s, u, v, x) }))
    .sort((a, b) => Number(!!a.reden) - Number(!!b.reden) || a.afstand - b.afstand);
}
