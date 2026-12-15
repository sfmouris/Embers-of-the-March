import type { Vaardigheid } from '@embers/content';
import { distM, hasCover, hasSight, terrainOf } from './grid';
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
  return { afstand, reden, pantser: doel.ac, dekking };
}

/** Alle mogelijke doelen voor een vaardigheid, geldige eerst en dan op afstand. */
export function doelenVoor(s: GameState, u: Unit, v: Vaardigheid): (DoelInfo & { unit: Unit })[] {
  return s.units
    .filter(x => !x.dead && (v.doel === 'vijand' ? x.side === 'vijand' : x.side === 'held' || (x.side === 'npc' && !!v.genezing)))
    .map(x => ({ unit: x, ...doelInfo(s, u, v, x) }))
    .sort((a, b) => Number(!!a.reden) - Number(!!b.reden) || a.afstand - b.afstand);
}
