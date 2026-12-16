/**
 * Gevechten schalen naar het aantal helden.
 *
 * De gevechten in de content zijn gemaakt voor vier helden. Elke vijand heeft een gewicht
 * (de XP bij zijn Challenge Rating, SRD 5.2.1). Met minder helden krijgt het gevecht een
 * evenredig deel van dat gewicht: helden / 4.
 *
 * 1. Aantal: vijanden komen in volgorde van `vanafHelden` op het veld tot het doel vol is.
 * 2. Kracht: past de kleinste opstelling nog niet (één zware vijand), dan krijgen de vijanden
 *    minder leven, en wie meer dan één keer slaat, slaat minder vaak.
 * 3. Kleine groep: wie alleen of met zijn tweeën speelt, heeft geen genezer of muur naast zich.
 *    Daarom extra leven, en een held die alleen speelt staat één keer per gevecht weer op.
 */
import { getMonster } from '@embers/content';

/** Aantal helden waarvoor de gevechten geschreven zijn. */
export const VOL = 4;
/** Niveau van de helden op avond 1. */
export const NIVEAU = 3;

/** XP per held per niveau (D&D 2024, Dungeon Master's Guide): licht, gemiddeld, zwaar. */
export const XP_PER_HELD: Record<number, [number, number, number]> = {
  1: [50, 75, 100],
  2: [100, 150, 200],
  3: [150, 225, 400],
  4: [250, 375, 500],
  5: [500, 750, 1100],
};

/** Gewicht per vijand: XP bij de CR van het SRD-monster, lager waar wij hem zwakker maakten. */
const GEWICHT: Record<string, number> = {
  asflard: 10, // Zombie met 4 leven
  huurling: 25,
  huurling_devos: 25,
  kaarsknecht: 25,
  kaarsdrager: 25,
  kleerkast: 100,
  skelet: 50,
  skelet_schutter: 50,
  schaduw: 100,
  magma_mefiet: 100,
  ghoul: 200,
  bezield_harnas: 200,
  roet: 700,
  ysolde: 450,
};

export const gewicht = (monsterId: string) => GEWICHT[monsterId] ?? 50;

/** Draaiknoppen. De simulatie (sim.ts) zet ze om varianten te vergelijken. */
export const knoppen = {
  aan: true,
  /** Extra leven per niveau voor een held, per groepsgrootte (index = aantal helden). */
  extraLeven: [0, 5, 2, 0, 0],
  /** Zo vaak staat een held weer op als de hele groep neer ligt (index = aantal helden). */
  opstaan: [0, 1, 0, 0, 0],
  /** Onder dit deel van het doel worden vijanden niet zwakker gemaakt dan dit. */
  minKracht: 0.3,
};

export interface Geschaald<T> {
  v: T;
  /** Factor op het leven (1 = zoals in de content). */
  leven: number;
  /** Slaat minder vaak (meervoudig gehalveerd). */
  minder: boolean;
}

interface Regel { monster: string; vanafHelden: number; id?: string }

/** Kies en verzwak een groep vijanden (de start van een gevecht, of één versterking) voor n helden. */
export function schaalGroep<T extends Regel>(lijst: T[], n: number): Geschaald<T>[] {
  if (!knoppen.aan) return lijst.filter(v => v.vanafHelden <= n).map(v => ({ v, leven: 1, minder: false }));
  if (n >= VOL || lijst.length === 0) return lijst.map(v => ({ v, leven: 1, minder: false }));
  const totaal = lijst.reduce((a, v) => a + gewicht(v.monster), 0);
  const doel = (totaal * n) / VOL;
  const volgorde = lijst.map((v, i) => ({ v, i })).sort((a, b) => a.v.vanafHelden - b.v.vanafHelden || a.i - b.i);
  const gekozen: T[] = [];
  let som = 0;
  let vol = false;
  for (const { v } of volgorde) {
    const g = gewicht(v.monster);
    // Een vijand met een eigen naam (roet, ysolde, rioolwacht) hoort bij het verhaal en staat er altijd.
    const vast = gekozen.length === 0 || (v.vanafHelden <= 1 && !!v.id && !/_\d+$/.test(v.id));
    if (!vast && (vol || som + g / 2 > doel)) { vol = true; continue; }
    gekozen.push(v);
    som += g;
  }
  const q = doel / som;
  const terug = lijst.filter(v => gekozen.includes(v));
  if (q >= 0.85) return terug.map(v => ({ v, leven: 1, minder: false }));
  return terug.map(v => {
    const m = getMonster(v.monster);
    // Deel van zijn aanvallen dat overblijft als hij minder vaak slaat, gemiddeld over zijn fases.
    const fases = [m.meervoudig, ...(m.fase2 ? [m.fase2.meervoudig] : [])];
    const slagen = fases.reduce((a, x) => a + Math.ceil(x / 2) / x, 0) / fases.length;
    if (q <= 0.6 && slagen < 1) return { v, leven: Math.min(1, Math.max(knoppen.minKracht, q / slagen)), minder: true };
    return { v, leven: Math.max(knoppen.minKracht, q), minder: false };
  });
}

/** Extra leven voor een held in een kleine groep. */
export const extraLeven = (n: number) => (knoppen.aan ? (knoppen.extraLeven[n] ?? 0) * NIVEAU : 0);
/** Hoe vaak een held weer opstaat als iedereen neer ligt. */
export const opstaan = (n: number) => (knoppen.aan ? knoppen.opstaan[n] ?? 0 : 0);
