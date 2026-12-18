import type { DieResult } from '@embers/rules-5e';

export interface Cell { x: number; y: number }
export type Side = 'held' | 'vijand' | 'npc';
/** Hoek van de tafel waar een speler zit. Boven = gedraaid naar de overkant. */
export type Corner = 'linksonder' | 'rechtsonder' | 'linksboven' | 'rechtsboven';

export interface TurnState {
  /** Resterende beweging in meters */
  move: number;
  action: number;
  bonus: number;
  done: boolean;
  /** Sluipaanval al gebruikt deze beurt */
  sneak: boolean;
  /** Steady Aim actief: volgende aanval deze beurt met Advantage */
  mikken?: boolean;
}

export interface Unit {
  id: string;
  side: Side;
  defId: string;
  name: string;
  short: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  ac: number;
  speed: number;
  color: string;
  letter: string;
  /** Held op 0: ligt neer en kan opgeholpen worden */
  down: boolean;
  /** Vijand of npc op 0 */
  dead: boolean;
  /** Toestand -> resterende rondes (0 = rest van het gevecht) */
  conditions: Record<string, number>;
  /** Volgende aanval op deze eenheid krijgt voordeel */
  marked: boolean;
  slots: Record<string, number>;
  maxSlots: Record<string, number>;
  /** Gebruikt per gevecht, per vaardigheid */
  uses: Record<string, number>;
  turn: TurnState;
  lastRoll?: { label: string; natural: number; total: number; outcome?: string };
  /** Aantal aanvallen per beurt als het afwijkt van het monster (tweede fase) */
  meervoudig?: number;
  /** Verzwakt voor een kleine groep: factor op leven en drempels (zie schaal.ts) */
  kracht?: number;
  /** Verzwakt voor een kleine groep: slaat minder vaak */
  minder?: boolean;
  /** Gedrag als het afwijkt van het monster (versterking met eigen gedrag) */
  gedrag?: string;
  /** Bondgenoot die meevecht (scene.bondgenoten). Vijanden laten hem met rust; hij kan niet neergaan. */
  helpt?: boolean;
}

export interface Player {
  heroId: string;
  name: string;
  host: boolean;
  /** Account-id van de speler (alleen met accounts). Token is dan "<uid>:<heroId>". */
  uid?: string;
  corner: Corner;
  /** Na hervatten: de held wacht tot een telefoon hem terugneemt. */
  vrij?: boolean;
  /** Heeft de introductie van zijn held gelezen (lobby) */
  klaar?: boolean;
}

export interface Throw {
  /** Richting van de veeg op het scherm van de speler, genormaliseerd */
  dx: number;
  dy: number;
  /** 0..1 */
  power: number;
}

/** proef = vaardigheidsworp in het verhaal (outcome 'gelukt' of 'mislukt', vs = DC) */
export type RollKind = 'aanval' | 'redding' | 'schade' | 'genezing' | 'initiatief' | 'proef';

/** Vijandbeurt: snel = de beamer speelt het sneller af (zie timing.ts). */
export type GameEventBody = GameEventKern & { snel?: boolean };

export type GameEventKern =
  /** wie = id van held of personage (voor portret en stemgeluid); nieuw = eerste keer in beeld */
  | { t: 'narrate'; spreker?: string; wie?: string; nieuw?: { rol: string }; tekst: string }
  | { t: 'phase'; side: 'helden' | 'vijanden'; round: number }
  | { t: 'turn'; unitId: string }
  | { t: 'volgorde'; order: string[] }
  | { t: 'move'; unitId: string; path: Cell[]; teleport?: boolean }
  | {
      t: 'roll';
      unitId: string;
      kind: RollKind;
      label: string;
      dice: DieResult[];
      bonus: number;
      total: number;
      vs?: number;
      outcome?: string;
      throw?: Throw;
      targetId?: string;
    }
  | { t: 'vfx'; name: string; unitId?: string; from?: Cell; to?: Cell; targetIds?: string[]; area?: Cell[]; hit?: boolean; crit?: boolean }
  | { t: 'damage'; unitId: string; amount: number; type: string; hp: number; crit?: boolean }
  | { t: 'heal'; unitId: string; amount: number; hp: number }
  | { t: 'down'; unitId: string }
  | { t: 'death'; unitId: string }
  | { t: 'revive'; unitId: string }
  | { t: 'fire'; add: Cell[]; remove: Cell[] }
  | { t: 'spawn'; unitId: string }
  /** Korte kreet van een vijand (scene.kreten): tekstballon boven het figuur, niemand hoeft te tikken */
  | { t: 'kreet'; unitId: string; tekst: string }
  | { t: 'condition'; unitIds: string[]; naam: string }
  | { t: 'end'; result: 'gewonnen' | 'verloren' }
  | { t: 'toast'; tekst: string; heroId?: string; /** Ook groot in beeld op het grote scherm, met deze kop */ kop?: string };

export type GameEvent = GameEventBody & { seq: number };

export type Phase = 'lobby' | 'verhaal' | 'gevecht' | 'afloop';

export interface GameState {
  code: string;
  version: number;
  /** Stand van de dobbelsteen-generator */
  rng: number;
  phase: Phase;
  sceneId: string;
  players: Player[];
  /** Account-id van de partyleider die het spel aanmaakte (alleen met accounts) */
  owner?: string;
  round: number;
  side: 'helden' | 'vijanden';
  /** Held die nu aan zet is (null als een vijand aan zet is of het gevecht nog niet loopt) */
  activeHeroId: string | null;
  /** Wie nu aan zet is, held of vijand (SRD 5.2.1: Initiative, één volgorde voor iedereen) */
  activeId?: string | null;
  /** Initiative-volgorde van dit gevecht: unit-ids, helden en vijanden door elkaar */
  order?: string[];
  /** Plek in `order` van wie nu aan zet is */
  beurt?: number;
  /** Initiative per unit-id */
  init?: Record<string, number>;
  /** Begin van een gevecht: wacht tot de helden Initiative gooien */
  initWacht?: boolean;
  units: Unit[];
  /** Brandende vakken als "x,y" */
  fire: string[];
  flags: Record<string, boolean>;
  events: GameEvent[];
  seq: number;
  /** Laatste verteltekst (seq) die de gastheer heeft doorgeklikt. Tekst erna staat te wachten op "Verder". */
  gelezen?: number;
  afloop?: { result: 'gewonnen' | 'verloren'; tekst: { spreker?: string; tekst: string }[] };
  /**
   * Helden met Heroic Inspiration (SRD 5.2.1). Verdiend met een 20 op de d20;
   * de eerstvolgende mislukte d20-worp van die held gaat één keer over.
   */
  inspiratie?: string[];
  /** Soorten vijanden (defId) die deze ronde hun kreet al riepen. Ontbreekt in oude standen. */
  geroepen?: { ronde: number; soorten: string[] };
  /** scherm: 'tafel' = beamer plat boven tafel (spelers rondom), 'tv' = scherm rechtop voor de bank. Ontbreekt in oude standen = 'tafel'. */
  settings: {
    stem: boolean;
    scherm?: Scherm;
    /** Volume muziek en effecten op het grote scherm, 0 (uit) tot 100. Ontbreekt in oude standen: zie GELUID_STANDAARD. */
    muziek?: number;
    effecten?: number;
    /** Casten naar Chromecast: lichter beeld (lagere resolutie, 30 fps, minder deeltjes). */
    casten?: boolean;
  };
  /** Hoe lang de beamer nog bezig is met de laatste reeks (ms), gezet door de server */
  busyMs: number;
  /** Geheimen die nooit naar een scherm gaan */
  /** koppel: geheime id van het grote scherm dat op deze tafel wacht (zie /scherm) */
  secret: {
    tokens: Record<string, string>;
    koppel?: string;
    /** Sleutel van wie de tafel maakte zonder account. Wie hem meestuurt bij 'join' wordt gastheer. */
    gastheer?: string;
    /** Tokens van helden die met de gastheersleutel instapten. */
    gastheerTokens?: string[];
  };
  /** Het verhaal van de avond (data/avond-1). Ontbreekt bij alleen het taverne-gevecht. */
  verhaal?: VerhaalStand;
  /** Zo vaak stond een held in dit gevecht al weer op (kleine groep, zie schaal.ts) */
  opgestaan?: number;
  /** Rondes van het ritueel die al gelukt zijn in dit gevecht */
  ritueel?: number;
  /** Ooit opgeslagen met "Sla op en stop": staat in de lijst "Verder spelen". */
  bewaard?: boolean;
  /** Opgeslagen en gestopt: niemand speelt tot iemand hervat. */
  gestopt?: boolean;
}

export type Scherm = 'tafel' | 'tv';

export type Command =
  | { t: 'join'; heroId: string; name: string; token: string; gastheer?: string }
  | { t: 'leave'; token: string }
  | { t: 'klaar'; token: string; klaar?: boolean }
  | { t: 'start'; token: string }
  | { t: 'move'; token: string; to: Cell }
  | { t: 'ability'; token: string; abilityId: string; targetId?: string; point?: Cell; throw?: Throw }
  | { t: 'endTurn'; token: string }
  | { t: 'initiatief'; token: string; throw?: Throw }
  | { t: 'wacht'; token: string }
  /** Gastheer klikt de verteltekst door. alles = sla alle wachtende tekst over. */
  | { t: 'gelezen'; token: string; alles?: boolean }
  | { t: 'regie'; token: string; actie: RegieActie }
  | { t: 'verhaal'; token: string; actie: VerhaalActie };

/** Wat een telefoon in het verhaal doet. */
export type VerhaalActie =
  | { soort: 'kies'; optie: string }
  | { soort: 'beslis' }
  | { soort: 'gooi'; throw?: Throw }
  | { soort: 'noem'; naam: string }
  | { soort: 'ring'; stand: string }
  | { soort: 'antwoord'; i: number }
  | { soort: 'verder' };

/** Plek in het draaiboek: een lijst stappen ("scene:proloog/stappen") en de volgende stap. */
export interface Frame { ref: string; i: number; end?: number; zonderVertel?: boolean }

export type Wacht =
  | { t: 'keuze'; id: string; vraag: string; vorm: 'stemming' | 'aanvoerder' | 'eigen'; wie: string; ref: string; opties: { id: string; tekst: string; uitleg?: string }[]; stemmen: Record<string, string> }
  | { t: 'proef'; vraag: string; vaardigheid: string; dc: number; wie: string[] | 'iemand'; groep: boolean; worpen: Record<string, { d20: number; totaal: number; gelukt: boolean }>; na: { gelukt: Frame | string; mislukt: Frame | string } }
  | { t: 'benoem'; id: string; vraag: string; wie: string; voorstellen: string[] }
  | { t: 'raadsel'; id: string; uitleg: string; ref: string; ringen: { held: string; naam: string; standen: string[]; hint: string }[]; standen: Record<string, string>; fouten: number; max: number }
  | { t: 'gesprek'; id: string; met: string; knoop: string; wie: string; antwoorden: { i: number; tekst: string; proef?: string }[] }
  | { t: 'verder'; tekst: string };

export interface VerhaalStand {
  scene: string;
  titel: string;
  kaart: string;
  stack: Frame[];
  wacht: Wacht | null;
  /** Nachtklok in minuten na middernacht (23:40 = -20) */
  klok: number;
  mist: number;
  voorwerpen: string[];
  namen: Record<string, string>;
  vlaggen: Record<string, boolean>;
  aanvoerder: string;
  rouleer: number;
  /** Leven van de helden tussen gevechten */
  hp: Record<string, number>;
  /** Berichten per held op de telefoon, nieuwste laatst. `groep`: iedereen kreeg hetzelfde bericht. */
  telefoon: Record<string, { n: number; tekst: string; groep?: boolean }[]>;
  /** Notitieboekje per held: alleen wat je moet onthouden, in een paar woorden. Oudste eerst. */
  notities?: Record<string, string[]>;
  berichtNr: number;
  raadsels: Record<string, { fouten: number; teLaat: boolean; opgelost: boolean }>;
  gevecht?: string;
  einde?: string;
  klaar?: boolean;
  /** Opdracht in beeld: hoofdopdracht, stap van deze scène en het doel van het gevecht */
  quest?: Quest;
  /** Personages die de groep al ontmoette, in volgorde van verschijnen */
  ontmoet?: { id: string; naam: string; rol: string }[];
  /** Personages die in deze scène in beeld zijn (wie sprak of met wie je praat); leeg bij een nieuwe scène */
  aanwezig?: string[];
}

export interface Quest { hoofd?: string; stap?: string; doel?: string; neven?: string }

export type RegieActie = `naar:${string}` | 'overslaan' | 'herstart' | 'winnen' | 'stem' | 'scherm' | 'lobby' | 'vijandbeurt' | 'opslaan' | 'muziek+' | 'muziek-' | 'effecten+' | 'effecten-' | 'initiatief' | 'casten';

/** Volume als een oude stand nog geen waarde heeft */
export const GELUID_STANDAARD = { muziek: 40, effecten: 80 } as const;

export class GameError extends Error {}
