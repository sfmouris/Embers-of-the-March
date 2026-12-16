/**
 * Waar helden en personages op het scènebeeld staan tijdens het verhaal, in procenten van het beeld
 * (x van links, y van boven). Onder 68% liggen de tekstrol en de heldenstrook: daar staat niemand. Elke plek is met de hand op vrije vloer gelegd: niet op de Hearth, een kraam,
 * een tafel, lava of een muur. Nieuwe kaart? Leg eerst een raster over het beeld en kies vrije plekken.
 */
export type Plek = [number, number];

export interface VeldPlan {
  /** Vier plekken voor de helden, in de vaste volgorde Bram, Sparrow, Gerda, Aelwen */
  helden: Plek[];
  /** Vrije plekken voor personages, in volgorde van verschijnen */
  npc: Plek[];
  /** Vaste plek per personage (de waard achter zijn tap) */
  vast?: Record<string, Plek>;
  /** Burgers op het plein: losse mensen van bovenaf */
  menigte?: Plek[];
  /** Punt waar de menigte omheen staat en naar kijkt */
  blikpunt?: Plek;
  /** Poppetjes kleiner dan normaal (stadsoverzicht) */
  schaal?: number;
}

const STANDAARD: VeldPlan = {
  helden: [[41, 58], [47, 58], [53, 58], [59, 58]],
  npc: [[50, 34], [41, 35], [59, 35], [32, 37], [68, 37]],
};

const PLANNEN: Record<string, VeldPlan> = {
  // Marktplein: de Hearth ligt in het midden (38-60, 36-72), kramen in de vier hoeken.
  markt: {
    helden: [[28.5, 49], [34.5, 51], [28.5, 59], [34.5, 61]],
    npc: [[49.5, 29], [42, 31], [57, 31], [36, 36], [63, 36]],
    blikpunt: [50, 57],
    menigte: [
      [38, 27], [45.5, 24.5], [53.5, 24.5], [61, 27], [64.5, 33], [34.5, 33],
      [23.5, 46.5], [22.5, 61], [36.5, 67],
      [67, 50], [70, 56.5], [66, 61], [72.5, 61.5],
      [77, 53], [13, 52], [87.5, 57],
      [14, 30], [86, 34],
    ],
  },
  // Taverne: haard in het midden, tap bovenin, tafels links en rechts, deur onderin.
  taverne: {
    helden: [[27, 44], [33, 44], [30, 51.5], [36, 51.5]],
    npc: [[40, 37], [58, 37], [63, 40], [47, 38]],
    vast: { joost: [48, 21], vos: [73, 31], huurling: [75, 65] },
  },
  // Smederij: grote smeedhaard in het midden, ovens bovenin, deur onderin.
  smidswijk: {
    helden: [[27, 53], [31.5, 55.5], [39, 51], [40.5, 57.5]],
    npc: [[46, 33], [56, 33], [61, 35], [38, 34]],
    vast: { roet: [51.5, 32], grete: [41.5, 32] },
  },
  // Kerkhof: poort onderin, pad naar boven, open graf in het midden.
  knekelhof: {
    helden: [[60.5, 50], [62, 56.5], [58.5, 64.5], [63.5, 63.5]],
    npc: [[47, 39], [55, 36], [59, 43]],
  },
  // Torenkamer: ronde sterrenvloer in het midden, trap rechtsonder.
  sterrentoren: {
    helden: [[44.5, 57], [48, 60.5], [52, 60.5], [55.5, 57]],
    npc: [[50, 41], [45, 44], [55, 44]],
  },
  // Kapel: lange loper tussen de banken, altaar rechts.
  kapel: {
    helden: [[40, 50], [46, 50], [52, 50], [58, 50]],
    npc: [[72, 43], [72, 57], [66, 50]],
    vast: { anselm: [86, 50] },
  },
  // Riool: kade boven het kanaal, de helden komen links binnen.
  riool: {
    helden: [[11.7, 38], [11.7, 32], [21.7, 38], [21.7, 32]],
    npc: [[33, 36], [41, 33], [48, 37]],
  },
  // Sintelgrot: gang links, altaar in het midden tussen de lava, hoge richel rechtsboven.
  sintelgrot: {
    helden: [[8.3, 44], [5, 44], [8.3, 56], [5, 56]],
    npc: [[20, 50], [25, 42], [31, 50]],
    vast: { ysolde: [65, 26], roet: [14, 50] },
  },
  // Stadsoverzicht: pionnen op de kaart, onder het marktplein.
  stad: {
    helden: [[43, 68], [47.5, 68], [52, 68], [56.5, 68]],
    npc: [[50, 36], [42, 40], [58, 40]],
    schaal: 0.75,
  },
};
PLANNEN.grot = PLANNEN.sintelgrot;

/** Plan voor een verhaalscène: eerst op scène-id, dan op kaart-id (zoals het achtergrondbeeld). */
export const veldPlan = (scene: string, kaart: string): VeldPlan => PLANNEN[scene] ?? PLANNEN[kaart] ?? STANDAARD;

/** Token van bovenaf voor personages die er een hebben; de rest staat er met een portret. */
export const NPC_TOKEN: Record<string, string> = {
  joost: '/tokens/joost.webp',
  vos: '/tokens/devos.webp',
  roet: '/tokens/roet.webp',
  ysolde: '/tokens/ysolde.webp',
  huurling: '/tokens/huurling.webp',
};
