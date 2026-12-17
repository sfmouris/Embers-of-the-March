import { z } from 'zod';
import * as V from './verhaal-schema';

/** Dobbelsteen-uitdrukking zoals "2d6+3". De bouwstap controleert of hij leesbaar is. */
const Dice = z.string().regex(/^(\d*d(4|6|8|10|12|20))?([+-]\d+)?$/, 'Gebruik iets als 2d6+3');
const Id = z.string().regex(/^[a-z0-9_]+$/, 'Alleen kleine letters, cijfers en _');

export const Kosten = z.enum(['actie', 'bonus', 'gratis']);
/** gebied en plek mik je met het touchpad op de telefoon */
export const DoelSoort = z.enum(['vijand', 'bondgenoot', 'zelf', 'vuur', 'gebied', 'plek']);

export const Vorm = z.discriminatedUnion('type', [
  z.object({ type: z.literal('kegel'), lengte: z.number().positive() }),
  z.object({ type: z.literal('bol'), straal: z.number().positive() }),
]);

export const Vaardigheid = z.object({
  id: Id,
  naam: z.string(),
  /** Korte uitleg op de kaart in de hand */
  uitleg: z.string(),
  kosten: Kosten,
  doel: DoelSoort,
  /** Bereik in meters. 1,5 = naast het doel. */
  bereik: z.number().nonnegative().default(1.5),
  /** Spreukplaats die het kost (1 of 2). Leeg = gratis te gebruiken. */
  plaats: z.number().int().min(1).max(2).optional(),
  /** Hoe vaak per gevecht. Leeg = onbeperkt. */
  max: z.number().int().positive().optional(),
  vorm: Vorm.optional(),
  aanval: z.object({ bonus: z.number().int(), stralen: z.number().int().positive().default(1) }).optional(),
  redding: z.object({ stat: z.enum(['kra', 'beh', 'gez', 'int', 'wij', 'cha']), dc: z.number().int(), half: z.boolean().default(true) }).optional(),
  schade: z.object({ dobbel: Dice, type: z.string() }).optional(),
  /** Opwekker: halve schade bij een misser */
  halfBijMis: z.boolean().default(false),
  genezing: Dice.optional(),
  /** Aantal bondgenoten dat het effect krijgt (Zegen) */
  doelen: z.number().int().positive().default(1),
  toestand: z.object({ naam: z.string(), rondes: z.number().int().positive().optional() }).optional(),
  extraBeweging: z.number().optional(),
  extraActie: z.boolean().default(false),
  /** Steady Aim: alleen als je nog niet bewoog; Speed wordt 0, je volgende aanval deze beurt krijgt Advantage */
  mikken: z.boolean().default(false),
  /** Volgende aanval op dit doel krijgt voordeel (Leidende Schicht) */
  markeer: z.boolean().default(false),
  /** Blussen: haalt vuur weg in deze straal (vakken) rond het gekozen vuurvak */
  blus: z.number().int().nonnegative().optional(),
  /** Naam van het effect op de beamer, zie vfx in de web-app */
  vfx: z.string(),
  /** Toon een gooiveeg op de telefoon */
  gooien: z.boolean().default(true),
  kleur: z.string().default('#a2402c'),
  icoon: z.string().default('⚔️'),
});
export type Vaardigheid = z.infer<typeof Vaardigheid>;

export const Held = z.object({
  id: Id,
  naam: z.string(),
  roepnaam: z.string(),
  klasse: z.string(),
  volk: z.string(),
  niveau: z.number().int().default(3),
  leven: z.number().int().positive(),
  pantser: z.number().int().positive(),
  snelheid: z.number().positive(),
  kleur: z.string(),
  letter: z.string().max(2),
  portret: z.string().optional(),
  /** Reddingsworp-bonussen */
  redding: z.object({ kra: z.number(), beh: z.number(), gez: z.number(), int: z.number(), wij: z.number(), cha: z.number() }),
  /** Initiative-bonus (Dexterity-modifier). Leeg = de Dexterity saving throw. */
  initiatief: z.number().int().optional(),
  spreukplaatsen: z.record(z.string(), z.number().int()).default({}),
  kritiekVanaf: z.number().int().min(18).max(20).default(20),
  sluipaanval: Dice.optional(),
  /** Halfling: gooit een 1 opnieuw */
  geluk: z.boolean().default(false),
  vaardigheden: z.array(Id),
  rol: z.string(),
  speelstijl: z.string(),
  achtergrond: z.string(),
  geheim: z.string(),
  band: z.string(),
  intro: z.array(z.string()).default([]),
  uiterlijk: z.string().optional(),
  /** Geheim doel en beloning: alleen op de server, net als geheim en band */
  doel: z.string().optional(),
  beloning: z.string().optional(),
  /** Doel, geheim en band in een paar woorden, voor het notitieboekje. Ook alleen op de server. */
  onthoud: z.array(z.string()).default([]),
  citaten: z.array(z.string()).default([]),
  /** Bonus per proef-id: atletiek, vingervlugheid, sluipen, religie, arcana, overtuigen, intimideren, misleiden */
  proeven: z.record(Id, z.number().int()).default({}),
});
export type Held = z.infer<typeof Held>;

export const Tekst = z.object({ spreker: z.string().optional(), tekst: z.string() });
/** Vlagnamen. "!naam" betekent: niet gezet. Alles moet kloppen. Leeg = altijd. */
const Als = z.array(z.string()).default([]);
export const Gedrag = z.enum(['dichtstbij', 'zwakste', 'devos', 'afstand', 'altaar']);

export const MonsterAanval = z.object({
  naam: z.string(),
  bonus: z.number().int(),
  schade: Dice,
  type: z.string(),
  bereik: z.number().positive().default(1.5),
  vfx: z.string().default('slag'),
});

export const Monster = z.object({
  id: Id,
  naam: z.string(),
  /** Herkomst in de SRD 5.2.1, voor de bronvermelding */
  srd: z.string(),
  leven: z.number().int().positive(),
  pantser: z.number().int().positive(),
  snelheid: z.number().positive(),
  redding: z.object({ kra: z.number(), beh: z.number(), gez: z.number(), int: z.number(), wij: z.number(), cha: z.number() }),
  /** Initiative-bonus. Leeg = de Dexterity saving throw. */
  initiatief: z.number().int().optional(),
  aanvallen: z.array(MonsterAanval).min(1),
  /** Aantal aanvallen per beurt */
  meervoudig: z.number().int().positive().default(1),
  gedrag: Gedrag.default('dichtstbij'),
  kleur: z.string().default('#8a2a22'),
  letter: z.string().max(2),
  ondood: z.boolean().default(false),
  /** Dubbele schade van dit type */
  kwetsbaar: z.array(z.string()).default([]),
  /** Halve schade */
  weerstand: z.array(z.string()).default([]),
  immuun: z.array(z.string()).default([]),
  /** Valt deze held aan zolang die binnen 9 m staat */
  aartsvijand: Id.optional(),
  /** Op dit leven of minder stopt hij met vechten en blijft hij staan */
  geeftOp: z.object({ bijLeven: z.number().int().positive(), vlag: Id.optional(), tekst: z.array(Tekst).default([]) }).optional(),
  /** Tweede fase op dit leven of minder */
  fase2: z.object({ bijLeven: z.number().int().positive(), meervoudig: z.number().int().positive(), tekst: z.array(Tekst).default([]) }).optional(),
});
export type Monster = z.infer<typeof Monster>;

const Cel = z.tuple([z.number().int(), z.number().int()]);

export const Terreinsoort = z.object({
  naam: z.string(),
  /** Kan je hier staan of doorheen lopen */
  begaanbaar: z.boolean(),
  /** Blokkeert het zicht */
  zicht: z.boolean().default(false),
  /** Geeft dekking (+2 pantser) als het tussen schutter en doel staat */
  dekking: z.boolean().default(false),
  /** Kost dubbel beweging */
  moeilijk: z.boolean().default(false),
  /** Kan vlam vatten */
  brandbaar: z.boolean().default(false),
  /** Schade bij betreden en aan het begin van elke beurt erin */
  schade: Dice.optional(),
  schadeType: z.string().optional(),
  /** Ondoden hebben hier Disadvantage */
  gewijd: z.boolean().default(false),
  /** Altaarvak: hier kan een held zijn Action aan het ritueel geven */
  ritueel: z.boolean().default(false),
});

export const Gebeurtenis = z.object({
  ronde: z.number().int().positive(),
  tekst: Tekst.optional(),
  als: Als,
  versterking: z.array(z.object({
    monster: Id, cel: Cel, id: Id.optional(),
    vanafHelden: z.number().int().default(1),
    gedrag: Gedrag.optional(),
  })).default([]),
});

export const Scene = z.object({
  id: Id,
  naam: z.string(),
  kaart: z.object({
    beeld: z.string(),
    kolommen: z.number().int().positive(),
    rijen: z.number().int().positive(),
    /** Eén regel per rij, één teken per vak. Zie `legenda`. */
    terrein: z.string(),
    legenda: z.record(z.string().length(1), Terreinsoort),
    /** Lichtbronnen op de kaart: [x, y, straal in vakken, kleur] */
    lichten: z.array(z.object({ cel: Cel, straal: z.number(), kleur: z.string(), flakker: z.number().default(0.15) })).default([]),
  }),
  intro: z.array(Tekst),
  helden: z.record(Id, Cel),
  vijanden: z.array(z.object({ monster: Id, cel: Cel, id: Id.optional(), vanafHelden: z.number().int().default(1), als: Als, gedrag: Gedrag.optional() })),
  npc: z.array(z.object({ id: Id, naam: z.string(), leven: z.number().int(), pantser: z.number().int(), cel: Cel, kleur: z.string(), letter: z.string() })).default([]),
  vuur: z.object({
    start: z.array(Cel),
    /** Vakken die per vijandbeurt vlam vatten */
    perRonde: z.number().int().nonnegative(),
    /** Bij zoveel brandende vakken stopt het vuur met groeien; blussen kan nog (doel brand_geblust) */
    grens: z.number().int().positive(),
  }).optional(),
  gebeurtenissen: z.array(Gebeurtenis).default([]),
  doelen: z.array(z.object({ id: Id, tekst: z.string() })).default([]),
  /** gewonnen[].als mag naast doel-id's ook verhaalvlaggen bevatten */
  afloop: z.object({
    gewonnen: z.array(z.object({ als: z.array(z.string()).default([]), tekst: z.array(Tekst) })),
    verloren: z.array(Tekst),
  }),
  bondgenoten: z.array(z.object({
    id: Id, naam: z.string(), cel: Cel, kleur: z.string(), letter: z.string(),
    als: Als,
    aanval: MonsterAanval,
    /** Alleen vijanden van dit monster-id */
    doelwit: Id.optional(),
    /** Stapt na zoveel rondes uit het gevecht */
    rondes: z.number().int().positive().optional(),
    /** Wie zegt wat hij doet (Roet volgt Bram) */
    volgt: Id.optional(),
    /** Een treffer wijst de zwakke plek aan: de volgende aanval op dat doel heeft Advantage */
    markeer: z.boolean().default(false),
  })).default([]),
  /** Is een van deze vlaggen gezet, dan hebben alle helden Advantage in ronde 1 */
  voordeelRonde1: z.array(Id).default([]),
  /** Na zoveel rondes eindigt het gevecht als gewonnen */
  maxRondes: z.number().int().positive().optional(),
  ritueel: z.object({
    helden: z.number().int().positive().default(2),
    rondes: z.number().int().positive(),
    rondesSnel: z.number().int().positive().optional(),
    /** Een van deze vlaggen is genoeg */
    snelAls: z.array(Id).default([]),
    vereist: Als,
    vlag: Id,
    tekst: z.array(z.object({ ronde: z.number().int().positive(), tekst: Tekst })).default([]),
  }).optional(),
  /** Korte kreten per monster-id tijdens het gevecht */
  kreten: z.record(Id, z.array(z.string())).default({}),
});
export type Scene = z.infer<typeof Scene>;

/** Verhaalstappen in het formaat van verhaal-schema.ts (data/avond-1). */
export const Verhaal = z.object({
  scenes: z.array(V.Scene), gesprekken: z.array(V.Gesprek), gevechten: z.array(V.Gevechtopzet),
  uitleg: z.array(V.Uitlegstap), eindes: z.array(V.Einde), personages: z.array(V.Personage),
  vlaggen: z.array(V.Vlag),
});
export type Verhaal = z.infer<typeof Verhaal>;

export const Content = z.object({
  helden: z.array(Held),
  monsters: z.array(Monster),
  vaardigheden: z.array(Vaardigheid),
  scenes: z.array(Scene),
  verhaal: Verhaal,
});
export type Content = z.infer<typeof Content>;
