/**
 * Verhaal-schema voor Embers of the March.
 *
 * Dit bestand beschrijft het draaiboek: scènes, gesprekken, keuzes, proeven,
 * uitleg en eindes. Helden en monsters voor de regelmotor staan in schema.ts
 * (bouwthread); hier staan alleen de verhaalteksten die erbij horen.
 *
 * Alles in YAML onder data/avond-1/. Controle: scripts/controleer-verhaal.ts.
 */
import { z } from "zod";

/** Kleine letters, cijfers en underscores. */
export const Id = z.string().regex(/^[a-z0-9_]+$/, "id: alleen a-z, 0-9 en _");
export const VfxId = z.string().regex(/^vfx\.[a-z0-9_.]+$/, "effect: vfx.naam");
export const HeldId = z.enum(["bram", "mus", "gerda", "aelwen"]);
export type HeldId = z.infer<typeof HeldId>;
/** Wie iets op de telefoon krijgt: één held, iedereen, of de aanvoerder van de scène. */
export const Ontvanger = z.union([HeldId, z.literal("allen"), z.literal("aanvoerder")]);
/** Speltijd op de klok van de nacht, bijv. "01:30". */
export const Klok = z.string().regex(/^\d\d:\d\d$/);

/** Eén zin die de beamer toont en de verteller (of een personage) uitspreekt. */
export const Regel = z
  .object({
    spreker: Id, // "verteller" of een personage-id of een held-id
    tekst: z.string().min(1),
    toon: z.enum(["normaal", "fluister", "roep", "zang"]).optional(),
    vfx: VfxId.optional(),
  })
  .strict();
export type Regel = z.infer<typeof Regel>;

/** Wanneer iets geldt. Alle velden moeten kloppen (EN). Gebruik `of` voor OF. */
export const Voorwaarde: z.ZodType<any> = z.lazy(() =>
  z
    .object({
      vlag: z.union([Id, z.array(Id)]).optional(), // vlag(gen) staan aan
      niet_vlag: z.union([Id, z.array(Id)]).optional(), // vlag(gen) staan uit
      aanvoerder: HeldId.optional(), // deze held is aanvoerder
      voorwerp: Id.optional(), // groep heeft dit voorwerp
      klok_na: Klok.optional(), // het is later dan
      klok_voor: Klok.optional(),
      of: z.array(Voorwaarde).optional(),
    })
    .strict(),
);

/** Gevolgen: vaste, korte lijst. De motor voert ze in volgorde uit. */
export const Gevolg = z.union([
  z.object({ vlag: Id }).strict(), // zet vlag aan
  z.object({ wis_vlag: Id }).strict(),
  z.object({ voorwerp: Id, aan: z.union([HeldId, z.literal("groep")]).default("groep") }).strict(),
  z.object({ neem_voorwerp: Id }).strict(),
  z.object({ leven: z.object({ wie: z.union([HeldId, z.literal("allen")]), hoeveel: z.string() }).strict() }).strict(), // "+2d4+2" of "-1d6"
  z.object({ gevecht: Id }).strict(), // start gevecht (scene-id van de regelmotor)
  z.object({ naar: Id }).strict(), // ga naar scène
  z.object({ vfx: VfxId }).strict(),
  z.object({ tijd: z.number().int() }).strict(), // minuten laten verstrijken op de nachtklok
  z.object({ mist: z.number().int() }).strict(), // mist van de Asgrauwen +/- stappen
  z.object({ telefoon: z.object({ aan: Ontvanger, tekst: z.string() }).strict() }).strict(), // geheim of persoonlijk bericht
  z.object({ voordeel: z.object({ wie: z.union([HeldId, z.literal("allen")]), wanneer: z.string() }).strict() }).strict(),
  z.object({ rust: z.enum(["kort", "lang"]) }).strict(),
  z.object({ inspiratie: HeldId }).strict(), // Heroic Inspiration: één mislukte d20-worp overdoen
  z.object({ einde: Id }).strict(),
]);
export type Gevolg = z.infer<typeof Gevolg>;

/** Proef: een d20-worp tegen een moeilijkheid (DC). */
export const Proef = z
  .object({
    id: Id,
    vaardigheid: Id, // vaardigheden-id uit data/vaardigheden (bv. atletiek, overtuigen)
    dc: z.number().int().min(5).max(30),
    vorm: z.union([z.enum(["wie_doet_het", "groep"]), HeldId]),
    vraag: z.string(), // tekst op de telefoon: "Wie probeert het slot?"
    helpen: z.boolean().default(true),
    gelukt: z.lazy(() => z.array(Stap)),
    mislukt: z.lazy(() => z.array(Stap)),
  })
  .strict();

export const Optie = z
  .object({
    id: Id,
    tekst: z.string(),
    uitleg: z.string().optional(), // tik-uitleg op de telefoon
    voorwaarde: Voorwaarde.optional(),
    gevolgen: z.array(Gevolg).optional(),
    dan: z.lazy(() => z.array(Stap)).optional(),
  })
  .strict();

/** Keuze. Vormen: groepsstemming, aanvoerder kiest, eigen (geheime) keuze. */
export const Keuze = z
  .object({
    id: Id,
    vraag: z.string(),
    vorm: z.enum(["stemming", "aanvoerder", "eigen"]),
    wie: HeldId.optional(), // verplicht bij "eigen"
    seconden: z.number().int().default(60),
    opties: z.array(Optie).min(2),
  })
  .strict();

/** Laat spelers iets een naam geven. De naam komt later terug als {naam:id}. */
export const Benoem = z
  .object({ id: Id, vraag: z.string(), wie: z.union([HeldId, z.literal("aanvoerder")]), voorstellen: z.array(z.string()).min(2) })
  .strict();

/** Raadsel met ringen: elke speler draait één ring op de eigen telefoon. Elk ziet een andere hint. */
export const Raadsel = z
  .object({
    id: Id,
    uitleg: z.string(),
    ringen: z.array(z.object({ held: HeldId, naam: z.string(), standen: z.array(z.string()).min(2), juist: z.string(), hint: z.string() }).strict()),
    fout: z.lazy(() => z.array(Stap)), // na elke foute poging
    max_fouten: z.number().int(),
    seconden: z.number().int(),
    te_laat: z.lazy(() => z.array(Stap)), // na max_fouten of als de tijd op is (één keer)
    gelukt: z.lazy(() => z.array(Stap)),
  })
  .strict();

/** Stap in een scène. Elk object heeft precies één sleutel. */
export const Stap: z.ZodType<any> = z.lazy(() =>
  z.union([
    z.object({ vertel: z.array(Regel) }).strict(),
    z.object({ telefoon: z.partialRecord(Ontvanger, z.string()) }).strict(),
    z.object({ uitleg: Id }).strict(), // uitlegstap uit uitleg/
    z.object({ gesprek: Id }).strict(),
    z.object({ keuze: Keuze }).strict(),
    z.object({ proef: Proef }).strict(),
    z.object({ raadsel: Raadsel }).strict(),
    z.object({ gevecht: Id }).strict(),
    z.object({ gevolgen: z.array(Gevolg) }).strict(),
    z.object({ benoem: Benoem }).strict(),
    z.object({ als: Voorwaarde, dan: z.array(Stap), anders: z.array(Stap).optional() }).strict(),
    z.object({ vfx: VfxId }).strict(),
    z.object({ wacht: z.number() }).strict(), // seconden stilte
  ]),
);

export const Scene = z
  .object({
    id: Id,
    titel: z.string(),
    akte: z.string(),
    kaart: Id, // kaart-id (zie prompts-avond-1.md)
    minuten: z.number().int(), // geplande speeltijd
    klok: Klok.optional(), // nachtklok bij binnenkomst (als vast)
    aanvoerder: z.union([HeldId, z.literal("rouleer")]),
    sfeer: z.array(VfxId).default([]),
    // Opdracht in beeld (scherm + telefoons). hoofd blijft staan tot een volgende scène hem vervangt.
    quest: z.object({ hoofd: z.string().optional(), stap: z.string() }).strict().optional(),
    // Korte stand van zaken op elke telefoon bij binnenkomst: wat weten we, waar gaan we heen.
    samenvatting: z.string().optional(),
    stappen: z.array(Stap),
  })
  .strict();
export type Scene = z.infer<typeof Scene>;

/** Gesprek als boom van knopen. "einde" sluit het gesprek. */
export const Antwoord = z
  .object({
    tekst: z.string(),
    voorwaarde: Voorwaarde.optional(),
    proef: z.object({ vaardigheid: Id, dc: z.number().int(), wie: z.union([HeldId, z.literal("aanvoerder")]).default("aanvoerder"), gelukt: Id, mislukt: Id }).strict().optional(),
    gevolgen: z.array(Gevolg).optional(),
    naar: Id.optional(), // knoop-id of "einde"; leeg bij proef
  })
  .strict();

export const Knoop = z
  .object({
    regels: z.array(Regel),
    telefoon: z.partialRecord(Ontvanger, z.string()).optional(),
    gevolgen: z.array(Gevolg).optional(),
    antwoorden: z.array(Antwoord).optional(),
    naar: Id.optional(), // automatisch door als er geen antwoorden zijn
  })
  .strict();

export const Gesprek = z
  .object({ id: Id, met: Id, aanvoerder: z.union([HeldId, z.literal("rouleer")]), start: Id, knopen: z.record(Id, Knoop) })
  .strict();

/** Personage: naam, rol en hoe de stem klinkt (voor de vooraf gemaakte stemmen). */
export const Personage = z
  .object({ id: Id, naam: z.string(), rol: z.string(), stem: z.string(), portret: z.string().optional() })
  .strict();

/** Heldenverhaal: wat op de telefoon van die speler staat. Regelwaarden staan in data/helden. */
export const Heldverhaal = z
  .object({
    id: HeldId,
    naam: z.string(),
    kort: z.string(), // één zin bij het kiezen
    intro: z.array(z.string()), // eerste scherm na kiezen, per alinea
    uiterlijk: z.string(),
    speelstijl: z.string(),
    band: z.object({ met: HeldId, tekst: z.string() }).strict(),
    geheim: z.object({ tekst: z.string(), doel: z.string(), beloning: z.string() }).strict(),
    kaarten: z.array(z.object({ id: Id, naam: z.string(), soort: z.enum(["actie", "bonus", "reactie", "beweging", "eenmalig"]), uitleg: z.string() }).strict()),
    citaten: z.array(z.string()).default([]), // korte zinnen die de speler hardop mag zeggen
  })
  .strict();

/** Uitlegstap: oefenen met de telefoon samen met de beamer. */
export const Uitlegstap = z
  .object({
    id: Id,
    titel: z.string(),
    telefoon: z.string(), // wat de speler leest
    beamer: z.string(), // wat de beamer toont
    actie: z.enum(["scan", "kies_held", "kies_kleur", "kies_hoek", "beweeg", "gooi_d20", "speel_kaart", "stem", "lees", "klaar"]),
    doel: z.string().optional(), // waar de motor op wacht
    gelukt: z.string(), // korte bevestiging
    hulp: z.string().optional(), // na 20 seconden zonder actie
  })
  .strict();

/** Gevecht-opzet: verhaal en inrichting. De regelmotor zet dit om naar zijn eigen scene-formaat (schema.ts). */
export const Gevechtopzet = z
  .object({
    id: Id,
    kaart: Id,
    doel: z.string(),
    nevendoel: z.string().optional(),
    vijanden: z.array(z.object({ monster: Id, aantal: z.number().int(), naam: z.string().optional(), waar: z.string(), gedrag: z.array(z.string()) }).strict()),
    terrein: z.array(z.object({ id: Id, naam: z.string(), regel: z.string(), vfx: VfxId.optional() }).strict()),
    gebeurtenissen: z.array(z.object({ wanneer: z.string(), regels: z.array(Regel).default([]), wat: z.string(), voorwaarde: Voorwaarde.optional(), gevolgen: z.array(Gevolg).default([]) }).strict()),
    blaf: z.record(Id, z.array(z.string())).default({}), // korte kreten van vijanden tijdens het gevecht
    winst: z.array(Stap),
    verlies: z.array(Stap),
  })
  .strict();

export const Monsterverhaal = z
  .object({
    id: Id,
    naam: z.string(),
    srd: z.string(), // bron in SRD 5.2.1
    aanpassing: z.string().optional(),
    leven: z.number().int(),
    pantser: z.number().int(),
    snelheid_m: z.number(),
    vliegen_m: z.number().optional(),
    stats: z.object({ kra: z.number(), beh: z.number(), con: z.number(), int: z.number(), wij: z.number(), cha: z.number() }).strict(),
    aanvallen: z.array(z.object({ naam: z.string(), soort: z.enum(["nabij", "afstand", "redding", "spreuk"]), raak: z.number().int().optional(), dc: z.number().int().optional(), bereik_m: z.number(), schade: z.string(), uitleg: z.string().optional(), vfx: VfxId.optional() }).strict()),
    meervoudig: z.number().int().default(1),
    eigenschappen: z.array(z.string()).default([]),
    weerstand: z.array(z.string()).default([]),
    kwetsbaar: z.array(z.string()).default([]),
    immuun: z.array(z.string()).default([]),
    xp: z.number().int(),
    beschrijving: z.string(),
  })
  .strict();

export const Einde = z
  .object({
    id: Id,
    titel: z.string(),
    voorwaarde: Voorwaarde.optional(),
    slotbeeld: z.string(),
    stappen: z.array(Stap),
    per_held: z.record(HeldId, z.string()),
    vlaggen_avond_2: z.array(Id),
  })
  .strict();

export const Vlag = z.object({ id: Id, betekenis: z.string() }).strict();
