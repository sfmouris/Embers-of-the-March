# Bouwpakket avond 1: De Nacht van de Doofpot

Basis: PR 1 (commit cfc4172), `packages/content/src/schema.ts` op main, de bestaande
`taverne.yaml` (scène en monsters). Niets hiervan is gedraaid of getest. Draai na elk deel
`pnpm content`, de drie testsuites en typecheck.

Inhoud:
1. Beslissingen
2. Namen en termen
3. Uitbreiding van src/schema.ts
4. Nieuwe monsters (YAML, klaar)
5. Acht gevechtsscènes (YAML, klaar op de rasters na)
6. Script dat de verhaaltekst omzet, plus handmatige correcties
7. Drie fouten in het draaiboek, met reparatie
8. Motorwerk per staptype
9. Bouwvolgorde en testlijst
10. Open punten

## 1. Beslissingen

1. Id's blijven zoals ze zijn: `bram`, `mus`, `gerda`, `aelwen`, `devos`, alle vlaggen,
   scènes, gesprekken en sprekers. Alleen wat spelers lezen verandert. Zo blijft
   `controleer-verhaal.ts` werken en breekt opgeslagen stand niet.
2. `src/schema.ts` kent alleen gevechten. Daarom:
   - gevechten en monsters gaan naar `Scene` en `Monster` (deel 4 en 5);
   - verhaalstappen (vertel, telefoon, keuze, proef, raadsel, benoem, gesprek, als)
     houden het formaat van `verhaal-schema.ts` en hangen als `verhaal` aan `Content` (deel 3).
3. Elk gevecht heeft twee bestanden met hetzelfde id. `data/scenes/<id>.yaml` is het bord.
   `data/avond-1/gevechten/<id>.yaml` levert vlaggen, tijd en telefoonteksten na afloop.
   De tekst na winst of verlies komt uit `Scene.afloop`. Uit het verhaalbestand voert de
   motor na afloop alleen de stappen uit die geen `vertel` zijn.
4. Spraak krijgt typografische aanhalingstekens in de data zelf, zoals in de bestaande
   taverne: `tekst: "“...”"`. Een citaat binnen spraak houdt enkele aanhalingstekens.
5. Verlies stopt de avond niet. De groep gaat verder met tijdverlies en wat herstel, zoals
   het draaiboek voorschrijft. De proloog kan niet verloren worden. De bestaande taverne
   houdt zijn herstart tot jullie anders beslissen.
6. Een `vfx`-naam zonder functie in `vfx.ts` wordt overgeslagen met duur 0 en een logregel.
   Zo is het verhaal speelbaar voordat de 84 effecten bestaan. Nieuwe monsters gebruiken
   alleen de bestaande effecten `slag` en `pijl`.
7. De bestaande taverne-scène blijft ongewijzigd. Koppeling naar het verhaal:
   `brand_geblust` zet vlag `taverne_brand_geblust`, niet `devos_leeft` zet `vos_dood`,
   na afloop altijd `weet_kaarsengilde`. Start de scène vanuit het verhaal, dan vervalt
   `Scene.intro` (het verhaal heeft dit al verteld). Dat geldt voor alle scènes.

## 2. Namen en termen

Vast (van jullie):

    Bram Haverkamp, Haverkamp        wordt  Bram Haverford, Haverford
    Mus                              wordt  Sparrow
    Mus (Merel Kortstraat)           wordt  Sparrow Shortlane
    Kortstraat                       wordt  Shortlane
    Gerda Aambeeld                   wordt  Gerda Anvil
    Aelwen Doornvel                  wordt  Aelwen Thornvale
    De Vos, Vos                      wordt  The Fox, Fox
    De Gebarsten Kroes               wordt  The Cracked Tankard
    Kaarsengilde, het Gilde          wordt  Chandlers' Guild, het Guild
    Ysolde Kaarsmaker                wordt  Ysolde Chandler

Volgt main (staat al zo in de speelbare taverne):

    Vuurnacht                        wordt  Fire Night
    Vuurhart                         wordt  Fireheart
    Eeuwige Haard                    wordt  Eternal Hearth
    de Haard (korte vorm)            wordt  de Hearth

Voorstel van mij (zie open punten):

    Merel (echte voornaam)           blijft Merel: "Merel Shortlane", briefje "Merel S."
    hondennaam "Kroes"               wordt  "Tankard"
    Huurling van het Gilde           wordt  Guild Sellsword
    Asflard                          wordt  Ash Husk
    Bezield harnas                   wordt  Animated Armor
    Skelet van de Mark               wordt  March Skeleton
    Grafeter                         wordt  Grave Ghoul
    Asgrauwe schaduw                 wordt  Ashen Shadow
    Magmamefiet, mefieten            wordt  Magma Mephit, Mephits

Blijft Nederlands: Kolvenmark, de Mark, Smidswijk, Knekelhof, Sterrentoren, Sintelgrot,
Grauwbrug, Grenswacht, Asgrauwen, Zegel van Rust, smidsgilde, Joost Kroes, Reinout Valk,
Grete Hamerslag, Hendrik Roet, Wouter Schop, Vader Anselm, Meester Corvijn, Aldert Vrijbloed.

D&D-termen in tekst die spelers lezen:

    leven              HP                  pantser            AC
    voordeel           Advantage           nadeel             Disadvantage
    proef              Check               reddingsworp       Saving Throw
    actie, bonus       Action, Bonus Action   reactie         Reaction
    korte rust         Short Rest          levensdobbelstenen Hit Dice
    mana, spreukplaats Spell Slot          niveau             level
    Kracht, Behendigheid, Gestel, Wijsheid   Strength, Dexterity, Constitution, Wisdom
    Atletiek           Athletics           Vingervlugheid     Sleight of Hand
    Sluipen            Stealth             Religie            Religion
    Overtuigen         Persuasion          Intimideren        Intimidation
    Misleiden          Deception           Arcana             Arcana
    Tweede Adem        Second Wind         Golf van Actie     Action Surge
    Heldhaftige Herkansing  Heroic Inspiration   Sluipaanval  Sneak Attack
    Vlugge Handen      Fast Hands          Ondoden Verdrijven Turn Undead
    Arcaan Herstel     Arcane Recovery

De kaartnamen en kaartteksten van de helden volgen `data/vaardigheden` op main. Het blok
`kaarten` uit `data/avond-1/helden` neem je niet over. De woorden hierboven komen ook in
gewone zinnen voor ("Jullie leven nog", "een gedeukt schild"). Vervang ze daarom niet
automatisch: de lijst met plekken staat in deel 6.

## 3. Uitbreiding van src/schema.ts

Alle nieuwe velden zijn optioneel of hebben een standaardwaarde. Bestaande data blijft geldig.
Let op: `Monster` gebruikt nu `Tekst`, dus `Tekst` moet boven `Monster` staan.
`verhaal-schema.ts` gebruikt `z.partialRecord` en vraagt dus Zod 4: controleer de versie.
Voeg toe aan het manifest van packages/content als ze ontbreken: `zod`, `yaml`, `tsx`.

```ts
import * as V from './verhaal-schema';

export const Tekst = z.object({ spreker: z.string().optional(), tekst: z.string() });
/** Vlagnamen. "!naam" betekent: niet gezet. Alles moet kloppen. Leeg = altijd. */
const Als = z.array(z.string()).default([]);
const Gedrag = z.enum(['dichtstbij', 'zwakste', 'devos', 'afstand', 'altaar']);

// Monster: voeg toe (en vervang de regel met gedrag)
  gedrag: Gedrag.default('dichtstbij'),
  ondood: z.boolean().default(false),
  kwetsbaar: z.array(z.string()).default([]),   // dubbele schade van dit type
  weerstand: z.array(z.string()).default([]),   // halve schade
  immuun: z.array(z.string()).default([]),
  /** Valt deze held aan zolang die binnen 9 m staat */
  aartsvijand: Id.optional(),
  /** Op dit leven of minder stopt hij met vechten en blijft hij staan */
  geeftOp: z.object({ bijLeven: z.number().int().positive(), vlag: Id.optional(), tekst: z.array(Tekst).default([]) }).optional(),
  /** Tweede fase op dit leven of minder */
  fase2: z.object({ bijLeven: z.number().int().positive(), meervoudig: z.number().int().positive(), tekst: z.array(Tekst).default([]) }).optional(),

// Terreinsoort: voeg toe
  /** Schade bij betreden en aan het begin van elke beurt erin */
  schade: Dice.optional(),
  schadeType: z.string().optional(),
  /** Ondoden hebben hier Disadvantage */
  gewijd: z.boolean().default(false),
  /** Altaarvak: hier kan een held zijn Action aan het ritueel geven */
  ritueel: z.boolean().default(false),

// Held: voeg toe
  intro: z.array(z.string()).default([]),
  uiterlijk: z.string().optional(),
  doel: z.string().optional(),
  beloning: z.string().optional(),
  citaten: z.array(z.string()).default([]),
  /** Bonus per proef-id: atletiek, vingervlugheid, sluipen, religie, arcana, overtuigen, intimideren, misleiden */
  proeven: z.record(Id, z.number().int()).default({}),

// Gebeurtenis: voeg toe, en geef versterking twee extra velden
  als: Als,
  versterking: z.array(z.object({
    monster: Id, cel: Cel, id: Id.optional(),
    vanafHelden: z.number().int().default(1),
    gedrag: Gedrag.optional(),
  })).default([]),

// Scene.vijanden: voeg per vijand toe
  als: Als,
  gedrag: Gedrag.optional(),

// Scene: voeg toe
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
  })).default([]),
  /** Is een van deze vlaggen gezet, dan hebben alle helden Advantage in ronde 1 */
  voordeelRonde1: z.array(Id).default([]),
  /** Na zoveel rondes eindigt het gevecht als gewonnen */
  maxRondes: z.number().int().positive().optional(),
  ritueel: z.object({
    helden: z.number().int().positive().default(2),
    rondes: z.number().int().positive(),
    rondesSnel: z.number().int().positive().optional(),
    snelAls: z.array(Id).default([]),      // een van deze vlaggen is genoeg
    vereist: Als,
    vlag: Id,
    tekst: z.array(z.object({ ronde: z.number().int().positive(), tekst: Tekst })).default([]),
  }).optional(),
  /** Korte kreten per monster-id tijdens het gevecht */
  kreten: z.record(Id, z.array(z.string())).default({}),
// Scene.afloop.gewonnen[].als mag naast de bestaande voorwaarden ook verhaalvlaggen bevatten.

export const Verhaal = z.object({
  scenes: z.array(V.Scene), gesprekken: z.array(V.Gesprek), gevechten: z.array(V.Gevechtopzet),
  uitleg: z.array(V.Uitlegstap), eindes: z.array(V.Einde), personages: z.array(V.Personage),
  vlaggen: z.array(V.Vlag),
});
// Content: voeg toe
  verhaal: Verhaal,
```

`pnpm content` leest voortaan ook `data/avond-1/**` in als `verhaal` en draait de boomcheck
uit `controleer-verhaal.ts` mee (verwijzingen, doodlopende gesprekken, vlaggen, bereikbaarheid).

Voeg de schema-uitbreiding toe voordat je deel 5 plaatst. Het huidige schema gooit onbekende
velden stil weg. Voorwaardelijke versterkingen komen dan altijd.

## 4. Nieuwe monsters

Nieuw bestand naast het bestaande monsterbestand, bijvoorbeeld `data/monsters/avond-1.yaml`.
`redding` is de bonus per eigenschap, zoals bij de bestaande monsters.

Omzettingen naar één dobbelregel, omdat `Dice` maar één dobbelgroep toelaat:
- Grave Ghoul Bite: 1d6+2 plus 1d6 wordt 2d6+2 (exact dezelfde verdeling).
- Magma Mephit Claw: 1d4+1 plus 1d6 vuur wordt 2d4+2 (zelfde gemiddelde, 7).
- Ysolde Candle Knife: 1d8+2 plus 2d6 vuur wordt 3d6+3 (zelfde gemiddelde, 13,5).

Niet opgenomen in avond 1, omdat het schema het niet kent: verlamming van de Ghoul,
Strength-verlies van de Shadow, Fire Breath en Death Burst van de Mephit, Pareren van Roet,
"Trek aan de splinter" en de vlammenzweep van Ysolde.

`kaarsdrager` is nieuw omdat de bestaande `kaarsknecht` gedrag `devos` heeft en buiten de
taverne geen doelwit vindt. De Rioolwacht is de bestaande `kleerkast`.

```yaml
# Vijanden avond 1. SRD 5.2.1 (CC-BY-4.0). Namen en aanpassingen zijn van ons.
- id: asflard
  naam: Ash Husk
  srd: Zombie
  leven: 4
  pantser: 8
  snelheid: 6
  redding: { kra: 1, beh: -2, gez: 0, int: -4, wij: -2, cha: -3 }
  aanvallen:
    - { naam: Ash Grasp, bonus: 3, schade: 1d4+1, type: necrotisch, vfx: slag }
  gedrag: dichtstbij
  kleur: "#8f8f8f"
  letter: A
  ondood: true
  immuun: [gif]
- id: kaarsdrager
  naam: Wax Cultist
  srd: Cultist
  leven: 9
  pantser: 12
  snelheid: 9
  redding: { kra: 0, beh: 1, gez: 0, int: 0, wij: 1, cha: 0 }
  aanvallen:
    - { naam: Ritual Sickle, bonus: 3, schade: 1d4+2, type: snij, vfx: slag }
  gedrag: dichtstbij
  kleur: "#a86f1f"
  letter: C
- id: roet
  naam: Hendrik Roet
  srd: Warrior Veteran
  leven: 52
  pantser: 17
  snelheid: 9
  redding: { kra: 3, beh: 1, gez: 2, int: 0, wij: 0, cha: 0 }
  aanvallen:
    - { naam: Greatsword, bonus: 5, schade: 2d6+1, type: snij, vfx: slag }
    - { naam: Heavy Crossbow, bonus: 3, schade: 1d10+1, type: steek, bereik: 30, vfx: pijl }
  meervoudig: 2
  gedrag: dichtstbij
  kleur: "#4d5a66"
  letter: R
  aartsvijand: bram
  geeftOp:
    bijLeven: 26
    vlag: roet_gaf_op
    tekst:
      - { spreker: Hendrik Roet, tekst: "“Genoeg. Genoeg! Ik ben te oud om te sterven voor een kaarsenmaakster.”" }
- id: bezield_harnas
  naam: Animated Armor
  srd: Animated Armor
  leven: 33
  pantser: 18
  snelheid: 7.5
  redding: { kra: 2, beh: 0, gez: 1, int: -5, wij: -4, cha: -5 }
  aanvallen:
    - { naam: Slam, bonus: 4, schade: 1d6+2, type: slag, vfx: slag }
  meervoudig: 2
  gedrag: dichtstbij
  kleur: "#6f7b85"
  letter: H
  immuun: [gif, psychisch]
- id: skelet
  naam: March Skeleton
  srd: Skeleton
  leven: 13
  pantser: 14
  snelheid: 9
  redding: { kra: 0, beh: 3, gez: 2, int: -2, wij: -1, cha: -3 }
  aanvallen:
    - { naam: Shortsword, bonus: 5, schade: 1d6+3, type: steek, vfx: slag }
  gedrag: dichtstbij
  kleur: "#d8d2c0"
  letter: S
  ondood: true
  kwetsbaar: [slag]
  immuun: [gif]
- id: skelet_schutter
  naam: March Skeleton Archer
  srd: Skeleton
  leven: 13
  pantser: 14
  snelheid: 9
  redding: { kra: 0, beh: 3, gez: 2, int: -2, wij: -1, cha: -3 }
  aanvallen:
    - { naam: Shortsword, bonus: 5, schade: 1d6+3, type: steek, vfx: slag }
    - { naam: Shortbow, bonus: 5, schade: 1d6+3, type: steek, bereik: 24, vfx: pijl }
  gedrag: afstand
  kleur: "#d8d2c0"
  letter: SA
  ondood: true
  kwetsbaar: [slag]
  immuun: [gif]
- id: ghoul
  naam: Grave Ghoul
  srd: Ghoul
  leven: 22
  pantser: 12
  snelheid: 9
  redding: { kra: 1, beh: 2, gez: 0, int: -2, wij: 0, cha: -2 }
  aanvallen:
    - { naam: Bite, bonus: 4, schade: 2d6+2, type: steek, vfx: slag }
    - { naam: Claw, bonus: 4, schade: 1d4+2, type: snij, vfx: slag }
  meervoudig: 2
  gedrag: zwakste
  kleur: "#5d6b4a"
  letter: G
  ondood: true
  immuun: [gif]
- id: schaduw
  naam: Ashen Shadow
  srd: Shadow
  leven: 27
  pantser: 12
  snelheid: 12
  redding: { kra: -2, beh: 2, gez: 1, int: -2, wij: 0, cha: -1 }
  aanvallen:
    - { naam: Draining Swipe, bonus: 4, schade: 1d6+2, type: necrotisch, vfx: slag }
  gedrag: zwakste
  kleur: "#3a3a44"
  letter: Sh
  ondood: true
  kwetsbaar: [stralend]
  weerstand: [zuur, kou, vuur, bliksem, donder]
  immuun: [necrotisch, gif]
- id: magma_mefiet
  naam: Magma Mephit
  srd: Magma Mephit
  leven: 18
  pantser: 11
  snelheid: 9
  redding: { kra: -1, beh: 1, gez: 1, int: -2, wij: 0, cha: 0 }
  aanvallen:
    - { naam: Claw, bonus: 3, schade: 2d4+2, type: vuur, vfx: slag }
  gedrag: dichtstbij
  kleur: "#d9541e"
  letter: M
  kwetsbaar: [kou]
  immuun: [vuur, gif]
- id: ysolde
  naam: Ysolde Chandler
  srd: Cultist Fanatic
  leven: 88
  pantser: 14
  snelheid: 9
  redding: { kra: 0, beh: 2, gez: 1, int: 0, wij: 2, cha: 1 }
  aanvallen:
    - { naam: Candle Knife, bonus: 5, schade: 3d6+3, type: vuur, vfx: slag }
    - { naam: Candle Flame, bonus: 5, schade: 2d8, type: vuur, bereik: 18, vfx: pijl }
  meervoudig: 1
  gedrag: afstand
  kleur: "#3f7d4a"
  letter: Y
  weerstand: [vuur]
  fase2:
    bijLeven: 44
    meervoudig: 2
    tekst:
      - { spreker: Ysolde Chandler, tekst: "“Nee. Nee! Niet nu! Ik ben zo dichtbij!”" }
      - { tekst: "De grot schreeuwt. Scheuren lopen door het plafond. De lava begint te stijgen." }
```

## 5. Gevechtsscènes

Voor alle acht geldt:
- De rasters zijn 30 x 17 en getekend uit de tekst van het draaiboek, niet uit het beeld.
  Leg elk raster naast het kaartbeeld en schuif terrein en startvakken. De bestandsnamen
  onder `/kaarten/` zijn een aanname.
- `vanafHelden` schaalt het aantal vijanden mee met het aantal spelers. Met vier spelers
  kloppen de aantallen met het draaiboek.
- Lava en smeltput zijn in het raster niet begaanbaar. Schade bij erin duwen komt met het
  veld `schade` (deel 3).

### proloog_markt

```yaml
id: proloog_markt
naam: Marktplein bij de Hearth
kaart:
  beeld: /kaarten/markt.jpg
  kolommen: 30
  rijen: 17
  terrein: |
    ##############################
    ##############################
    #............................#
    #............................#
    #...KK................KK.....#
    #...KK................KK.....#
    #............................#
    #............HHHH............#
    #............HHHH............#
    #............HHHH............#
    #............................#
    #...KK................KK.....#
    #...KK................KK.....#
    #............................#
    #............................#
    #............................#
    ##############################
  legenda:
    "#": { naam: stadsmuur, begaanbaar: false, zicht: true }
    ".": { naam: plein, begaanbaar: true }
    "K": { naam: kermiskraam, begaanbaar: false, dekking: true, brandbaar: true }
    "H": { naam: gedoofde Hearth, begaanbaar: false, dekking: true, zicht: true }
  lichten:
    - { cel: [4, 4], straal: 3, kleur: "#ffd27a" }
    - { cel: [22, 4], straal: 3, kleur: "#ffd27a" }
    - { cel: [4, 11], straal: 3, kleur: "#ffd27a" }
    - { cel: [22, 11], straal: 3, kleur: "#ffd27a" }
intro:
  - tekst: Ash Husks. Eén voor elk van jullie. Zo lijkt het tenminste.
helden:
  bram: [13, 13]
  mus: [11, 13]
  gerda: [16, 13]
  aelwen: [18, 13]
vijanden:
  - { monster: asflard, cel: [13, 10], id: asflard_1 }
  - { monster: asflard, cel: [11, 10], id: asflard_2, vanafHelden: 2 }
  - { monster: asflard, cel: [16, 10], id: asflard_3, vanafHelden: 3 }
  - { monster: asflard, cel: [18, 10], id: asflard_4, vanafHelden: 4 }
gebeurtenissen:
  - ronde: 3
    tekst: { tekst: "Op de muur steken de wachters eindelijk fakkels aan. Pijlen zoeven over het plein. De laatste Ash Husks vallen." }
maxRondes: 3
doelen:
  - { id: versla, tekst: Versla de Ash Husks die over de muur komen }
afloop:
  gewonnen:
    - als: []
      tekst:
        - tekst: De laatste Ash Husk valt uiteen in een wolk stof. Op de muren hebben de wachters het overgenomen. Voor nu.
  verloren:
    - tekst: De wacht grijpt in. Pijlen vegen het plein schoon.
```

Motor: dit gevecht kan niet verloren worden. Gaat een held onder de helft van zijn HP,
dan vallen alle Ash Husks meteen. De eerste treffer van elke held geeft op diens telefoon:
"Zo! Raak is raak. Je gooide hoger dan zijn AC."

### smidswijk

```yaml
id: smidswijk
naam: Gildehuis in de Smidswijk
kaart:
  beeld: /kaarten/smidswijk.jpg
  kolommen: 30
  rijen: 17
  terrein: |
    ##############################
    #............................#
    #..AA........ZZ..........AA..#
    #..AA....................AA..#
    #............................#
    #............................#
    #............PPPP............#
    #...........bPPPP............#
    #............PPPP............#
    #............................#
    #..AA....................AA..#
    #..AA....................AA..#
    #............................#
    #............................#
    #............................#
    #............................#
    ##############DD##############
  legenda:
    "#": { naam: muur, begaanbaar: false, zicht: true }
    ".": { naam: vloer, begaanbaar: true }
    "A": { naam: aambeeld en werkbank, begaanbaar: false, dekking: true }
    "P": { naam: smeltput, begaanbaar: false, schade: 3d6, schadeType: vuur }
    "b": { naam: blaasbalg, begaanbaar: false, dekking: true }
    "Z": { naam: pilaar, begaanbaar: false, dekking: true, zicht: true }
    "D": { naam: poort, begaanbaar: false }
  lichten:
    - { cel: [14, 7], straal: 7, kleur: "#ff8a3c", flakker: 0.25 }
    - { cel: [3, 2], straal: 2.5, kleur: "#ffd27a" }
    - { cel: [25, 2], straal: 2.5, kleur: "#ffd27a" }
intro:
  - tekst: Langs de muur bewegen de lege harnassen. Helmen draaien. In de vizieren brandt een bleek vuur.
helden:
  bram: [14, 14]
  mus: [13, 14]
  gerda: [15, 14]
  aelwen: [16, 14]
vijanden:
  - { monster: roet, cel: [15, 9], id: roet }
  - { monster: bezield_harnas, cel: [6, 13], id: harnas_1 }
  - { monster: bezield_harnas, cel: [23, 13], id: harnas_2, vanafHelden: 3 }
bondgenoten:
  - id: grete
    naam: Grete Hamerslag
    cel: [14, 3]
    kleur: "#c9772e"
    letter: G
    als: [grete_bevrijd]
    doelwit: bezield_harnas
    aanval: { naam: "Smith's Hammer", bonus: 5, schade: 1d8+2, type: slag, vfx: slag }
voordeelRonde1: [voordeel_smidswijk]
gebeurtenissen:
  - ronde: 1
    als: [grete_bevrijd]
    tekst: { spreker: Grete Hamerslag, tekst: "“Die harnassen zijn van mij! Ik heb ze zelf gesmeed! Sla ze op de naden!”" }
  - ronde: 2
    tekst: { spreker: Hendrik Roet, tekst: "“Weet je nog, Haverford? Linkerflank. Altijd de linkerflank.”" }
doelen:
  - { id: versla, tekst: Versla Roet en de Animated Armors }
  - { id: roet_leeft, tekst: "Laat Roet leven. Op 26 HP geeft hij zich over." }
kreten:
  roet: ["“Je bent langzaam geworden.”", "“Nog steeds die schildhand te laag.”", "“Ik had je moeten ontslaan toen het kon.”"]
afloop:
  gewonnen:
    - als: []
      tekst:
        - tekst: Het laatste harnas klettert op de stenen. Het is stil in de hal, op het pruttelen van de smeltput na.
  verloren:
    - tekst: Jullie worden wakker op de stoep van het gildehuis. Iemand heeft jullie eruit gesleept. Grete Hamerslag zit op een ton en stopt een pijp.
    - spreker: Grete Hamerslag
      tekst: "“Ze zijn weg. Naar beneden, denk ik. Hier. De sleutel. Hij hing nog aan de muur. Dom van ze.”"
```

Motor: Grete kan niet neergaan. Bij ronde 2 krijgt Bram op de telefoon: "Hij doet het oude
manoeuvre. Je weet wat er komt. Je hebt Advantage op je volgende aanval op Roet." Valt een
harnas, dan krijgt Gerda: "Een ziel. Dat was een ziel. Op weg terug naar haar kooi."

### knekelhof

```yaml
id: knekelhof
naam: Het Knekelhof
kaart:
  beeld: /kaarten/knekelhof.jpg
  kolommen: 30
  rijen: 17
  terrein: |
    ##############################
    #............................#
    #..g...g..............g...g..#
    #............................#
    #....o.................o.....#
    #...........WWWWWW...........#
    #..g........WccccW........g..#
    #...........WccccW...........#
    #..g........WWccWW........g..#
    #............................#
    #....o.................o.....#
    #............................#
    #..g...g..............g...g..#
    #............................#
    #............................#
    #............................#
    ##############DD##############
  legenda:
    "#": { naam: muur, begaanbaar: false, zicht: true }
    ".": { naam: gras en mist, begaanbaar: true }
    "g": { naam: grafsteen, begaanbaar: false, dekking: true }
    "o": { naam: open graf, begaanbaar: true, moeilijk: true }
    "W": { naam: kapelmuur, begaanbaar: false, zicht: true }
    "c": { naam: gewijde kapelvloer, begaanbaar: true, gewijd: true }
    "D": { naam: poort, begaanbaar: false }
  lichten:
    - { cel: [14, 6], straal: 4, kleur: "#fff1c9", flakker: 0.05 }
    - { cel: [10, 15], straal: 2.5, kleur: "#ffd27a" }
intro:
  - tekst: Uit de open graven klimmen ze. Botten, grijs van ouderdom, met roestige zwaarden in hun hand.
helden:
  bram: [14, 14]
  mus: [13, 14]
  gerda: [15, 14]
  aelwen: [16, 14]
vijanden:
  - { monster: skelet, cel: [5, 10], id: skelet_1 }
  - { monster: skelet_schutter, cel: [23, 4], id: schutter_1 }
  - { monster: skelet, cel: [23, 10], id: skelet_2, vanafHelden: 3 }
  - { monster: skelet_schutter, cel: [5, 4], id: schutter_2, vanafHelden: 4 }
gebeurtenissen:
  - ronde: 2
    tekst: { tekst: "Achter de kapel scheurt de aarde open. Iets met lange armen en een open mond trekt zich omhoog." }
    versterking:
      - { monster: ghoul, cel: [14, 3], id: ghoul_1 }
  - ronde: 3
    als: [knekelhof_laat]
    tekst: { tekst: "Jullie zijn laat. De mist heeft iets meegebracht." }
    versterking:
      - { monster: schaduw, cel: [14, 1], id: schaduw_1 }
doelen:
  - { id: versla, tekst: Versla de ondoden }
  - { id: kapel_vrij, tekst: Houd de kapel vrij van ondoden }
kreten:
  skelet: ["(klepperend gerammel)", "(een roestig hoornsignaal, van heel ver weg)"]
  ghoul: ["“Warm... jullie zijn zo warm...”", "“Honger. Honger.”"]
afloop:
  gewonnen:
    - als: []
      tekst:
        - tekst: De botten liggen weer stil. Wouter komt uit zijn schuurtje en begint te tellen.
  verloren:
    - tekst: Jullie worden wakker in de kapel. Wouter heeft jullie naar binnen gesleept, één voor één. De ondoden staan buiten. Ze komen niet binnen.
    - spreker: Wouter Schop
      tekst: "“Achttien, negentien. Het licht. Ze haten het licht. Wacht hier maar tot het rustiger wordt.”"
```

Motor: helden op een `gewijd` vak krijgen 1 tijdelijke HP per ronde. Speelt Gerda Turn
Undead, dan krijgt zij: "Je voelt het. Ze willen niet weg. Ze willen naar huis. Dat is iets
anders." De vlag `knekelhof_laat` is nieuw, zie deel 7.

### sterrentoren

```yaml
id: sterrentoren
naam: Bovenkamer van de Sterrentoren
kaart:
  beeld: /kaarten/sterrentoren.jpg
  kolommen: 30
  rijen: 17
  terrein: |
    ##############################
    ##########..........##########
    #######................#######
    #####....kk........kk....#####
    ###........................###
    ##..........................##
    #...........rrrrrr...........#
    #..........rrrrrrrr..........#
    #..........rrrrrrrr..........#
    #..........rrrrrrrr..........#
    #...........rrrrrr...........#
    ##..........................##
    ###........................###
    #####....kk........kk....#####
    #######.......SS.......#######
    ##########....SS....##########
    ##############################
  legenda:
    "#": { naam: torenmuur, begaanbaar: false, zicht: true }
    ".": { naam: vloer van koper en glas, begaanbaar: true }
    "r": { naam: sterrenringen, begaanbaar: true }
    "k": { naam: boekenkast, begaanbaar: false, dekking: true, brandbaar: true }
    "S": { naam: wenteltrap, begaanbaar: true, moeilijk: true }
  lichten:
    - { cel: [2, 7], straal: 3, kleur: "#6fb6ff" }
    - { cel: [27, 7], straal: 3, kleur: "#6fb6ff" }
    - { cel: [14, 2], straal: 3, kleur: "#6fb6ff" }
intro:
  - tekst: De blauwe lampen knallen een voor een uit hun glas. Uit elke lamp springt iets. Klein, gloeiend, met armen van druipende steen.
helden:
  bram: [14, 12]
  mus: [13, 12]
  gerda: [15, 12]
  aelwen: [16, 12]
vijanden:
  - { monster: magma_mefiet, cel: [2, 7], id: mefiet_1 }
  - { monster: magma_mefiet, cel: [27, 7], id: mefiet_2, vanafHelden: 2 }
  - { monster: magma_mefiet, cel: [14, 2], id: mefiet_3, vanafHelden: 4 }
doelen:
  - { id: versla, tekst: Versla de Magma Mephits }
  - { id: raadsel, tekst: "Of los het raadsel op: dan vallen ze uit de lucht" }
kreten:
  magma_mefiet: ["“Hihihi! Warm!”", "“Meester is dood! Meester is DOOD!”", "“Niet de boeken! Wel de boeken!”"]
afloop:
  gewonnen:
    - als: []
      tekst:
        - tekst: Het ruikt naar verbrand papier. Corvijn zou woedend zijn.
  verloren:
    - tekst: Jullie strompelen de trap af, rokend. Boven giechelen de Mephits. Na een kwartier zijn ze in slaap gevallen. Jullie proberen het opnieuw.
```

Motor: een held die aan de beurt is mag als Action zijn ring draaien. Staan alle ringen
goed, dan eindigt het gevecht meteen als gewonnen met de tekst: "De sterren in de vloer gaan
aan. De Mephits krijsen, worden grijs en vallen als stenen op de grond."

### riool

```yaml
id: riool
naam: Het riool onder de markt
kaart:
  beeld: /kaarten/riool.jpg
  kolommen: 30
  rijen: 17
  terrein: |
    ##############################
    ##############################
    ##############################
    ##############################
    ##############################
    #........v...........v......L#
    #...........................L#
    #wwwwwwwwwwwwwwwwwwwwwwwwwwww#
    #wwwwwwwwwwwwwwwwwwwwwwwwwwww#
    #wwwwwwwwwwwwwwwwwwwwwwwwwwww#
    #............................#
    #......v..............v......#
    ##############################
    ##############################
    ##############################
    ##############################
    ##############################
  legenda:
    "#": { naam: rioolmuur, begaanbaar: false, zicht: true }
    ".": { naam: richel, begaanbaar: true }
    "w": { naam: rioolwater, begaanbaar: true, moeilijk: true }
    "v": { naam: kisten, begaanbaar: false, dekking: true }
    "L": { naam: ijzeren luik, begaanbaar: false }
  lichten:
    - { cel: [14, 5], straal: 4, kleur: "#7bd66b", flakker: 0.2 }
intro:
  - tekst: Verderop brandt een kaars op een richel. Groen. Achter de kaars staan de wachters van het Guild met sikkels.
helden:
  bram: [3, 6]
  mus: [3, 5]
  gerda: [2, 6]
  aelwen: [1, 5]
vijanden:
  - { monster: kaarsdrager, cel: [14, 6], id: kaarsdrager_1 }
  - { monster: kleerkast, cel: [26, 6], id: rioolwacht }
  - { monster: kaarsdrager, cel: [15, 5], id: kaarsdrager_2, vanafHelden: 2 }
  - { monster: kaarsdrager, cel: [14, 10], id: kaarsdrager_3, vanafHelden: 4 }
voordeelRonde1: [voordeel_riool]
doelen:
  - { id: versla, tekst: Versla de wachters van het Guild }
kreten:
  kaarsdrager: ["“Het vuur gaat naar huis!”", "“Jullie zijn te laat.”"]
  kleerkast: ["“Hier kom je niet langs, kaaskop.”"]
afloop:
  gewonnen:
    - als: []
      tekst:
        - tekst: Het luik gaat open met een zucht van warme lucht.
  verloren:
    - tekst: Jullie spoelen een gang verder aan. Het luik staat open. De wachters zijn naar beneden gerend om Ysolde te waarschuwen.
```

Vervalt in avond 1: het brandende water als de helft van de vijanden valt. Het bestaande
`vuur`-blok start bij ronde 1 en past daar niet op.

### grot_voorhal, grot_ysolde, grot_ritueel

De drie scènes delen één kaart. Het `kaart`-blok staat hieronder één keer: kopieer het
letterlijk naar de twee andere bestanden.

```yaml
id: grot_voorhal
naam: De Sintelgrot
kaart:
  beeld: /kaarten/sintelgrot.jpg
  kolommen: 30
  rijen: 17
  terrein: |
    ##############################
    #llllllllllllllllllllllllllll#
    #.........lllllllllllllllllll#
    #..I......lllll...........lll#
    #.........lllll............ll#
    #......I..lllll............ll#
    #.........lllll............ll#
    #.........lllll.....aFF....ll#
    #.........bbbbb.....aFF....ll#
    #.........lllll............ll#
    #......I..lllll............ll#
    #.........lllll............ll#
    #..I......lllll...........lll#
    #.........lllllllllllllllllll#
    #llllllllllllllllllllllllllll#
    #llllllllllllllllllllllllllll#
    ##############################
  legenda:
    "#": { naam: rots, begaanbaar: false, zicht: true }
    ".": { naam: grotvloer, begaanbaar: true }
    "l": { naam: lava, begaanbaar: false, schade: 4d6, schadeType: vuur }
    "I": { naam: pilaar, begaanbaar: false, dekking: true, zicht: true }
    "b": { naam: brug van zwart glas, begaanbaar: true }
    "a": { naam: altaar, begaanbaar: true, ritueel: true }
    "F": { naam: Fireheart, begaanbaar: false, dekking: true }
  lichten:
    - { cel: [21, 7], straal: 7, kleur: "#ff5a2a", flakker: 0.3 }
    - { cel: [12, 4], straal: 4, kleur: "#ff7a2a", flakker: 0.2 }
    - { cel: [12, 11], straal: 4, kleur: "#ff7a2a", flakker: 0.2 }
intro:
  - tekst: Bij de brug staan mannen in groene kleden met sikkels. Achter hen bewegen schaduwen die geen schaduw zijn.
helden:
  bram: [2, 8]
  mus: [1, 7]
  gerda: [2, 7]
  aelwen: [1, 8]
vijanden:
  - { monster: schaduw, cel: [4, 3], id: schaduw_1 }
  - { monster: kaarsdrager, cel: [9, 7], id: kaarsdrager_1 }
  - { monster: kaarsdrager, cel: [9, 9], id: kaarsdrager_2, vanafHelden: 2 }
  - { monster: schaduw, cel: [7, 11], id: schaduw_2, vanafHelden: 3 }
  - { monster: kaarsdrager, cel: [8, 8], id: kaarsdrager_3, als: [ysolde_gewaarschuwd] }
bondgenoten:
  - id: roet
    naam: Hendrik Roet
    cel: [3, 8]
    kleur: "#4d5a66"
    letter: R
    als: [roet_overgehaald]
    rondes: 3
    volgt: bram
    aanval: { naam: Greatsword, bonus: 5, schade: 2d6+1, type: snij, vfx: slag }
gebeurtenissen:
  - ronde: 1
    als: [roet_overgehaald]
    tekst: { spreker: Hendrik Roet, tekst: "“Linkerflank, Haverford. Ik neem rechts.”" }
  - ronde: 1
    als: [ysolde_gewaarschuwd]
    tekst: { tekst: "Ze wisten dat jullie kwamen. Bij de brug staat een extra wachter klaar." }
  - ronde: 2
    als: [grot_laat]
    tekst: { tekst: "Uit de wand stapt nog een schaduw. De mist is jullie gevolgd." }
    versterking:
      - { monster: schaduw, cel: [8, 2], id: schaduw_3 }
  - ronde: 3
    als: [roet_overgehaald]
    tekst: { spreker: Hendrik Roet, tekst: "“Mijn knieën. Ik zei het toch. Ga. Ik houd de ingang.”" }
doelen:
  - { id: versla, tekst: Kom langs de wachters en de schaduwen naar de brug }
kreten:
  kaarsdrager: ["“Ze is bijna klaar!”", "“Laat haar met rust!”"]
  schaduw: ["(een zucht van heel ver weg)", "“Koud... zo koud...”"]
afloop:
  gewonnen:
    - als: []
      tekst:
        - tekst: De brug van zwart glas ligt open. Aan de overkant wacht ze.
  verloren:
    - tekst: Jullie worden wakker naast de brug. De schaduwen zijn weg. Ysolde heeft ze teruggeroepen. Ze wil jullie zien.
```

Roet als bondgenoot: Bram kiest op zijn telefoon per ronde "aanvallen" of "een held dekken"
(aanvallen op die held hebben Disadvantage).

```yaml
id: grot_ysolde
naam: Het eiland van zwart glas
# kaart: kopieer het kaart-blok van grot_voorhal
intro:
  - tekst: Ysolde blaast haar kaars uit. Elke vlam in de grot buigt naar haar toe.
helden:
  bram: [16, 8]
  mus: [15, 7]
  gerda: [16, 7]
  aelwen: [15, 8]
vijanden:
  - { monster: ysolde, cel: [20, 6], id: ysolde }
voordeelRonde1: [voordeel_ysolde]
gebeurtenissen:
  - ronde: 1
    als: [mus_bekende]
    tekst: { tekst: "Sparrow wijst. “Ze laat altijd haar linkerkant open. Ik heb haar zien oefenen.”" }
  - ronde: 2
    versterking:
      - { monster: asflard, cel: [16, 3], id: asflard_1, gedrag: altaar }
      - { monster: asflard, cel: [16, 12], id: asflard_2, gedrag: altaar, vanafHelden: 3 }
  - ronde: 4
    versterking:
      - { monster: asflard, cel: [25, 4], id: asflard_3, gedrag: altaar }
      - { monster: asflard, cel: [25, 11], id: asflard_4, gedrag: altaar, vanafHelden: 3 }
  - ronde: 6
    versterking:
      - { monster: asflard, cel: [16, 3], id: asflard_5, gedrag: altaar }
      - { monster: asflard, cel: [16, 12], id: asflard_6, gedrag: altaar, vanafHelden: 3 }
ritueel:
  helden: 2
  rondes: 3
  rondesSnel: 2
  snelAls: [aelwen_gerda_band, aelwen_splinter]
  vereist: [zegel_gevonden, formule_gevonden, "!zegel_bij_ysolde"]
  vlag: ritueel_voltooid
  tekst:
    - { ronde: 1, tekst: { tekst: "Het hart klopt langzamer. Uit de wanden stijgen bleke lichtjes op." } }
    - { ronde: 2, tekst: { spreker: Vader Anselm, tekst: "“Gerda. Ik ben er. Ik ben hier.”" } }
    - { ronde: 3, tekst: { tekst: "Het hart houdt op met kloppen. Het licht niet meer rood op. Het licht wit. En het is stil." } }
doelen:
  - { id: versla, tekst: Versla Ysolde }
  - { id: ritueel, tekst: Of houd het ritueel op het altaar drie rondes vol }
kreten:
  ysolde: ["“Hoor je ze niet?”", "“Ze hebben het KOUD!”", "“Ik wil alleen dat ze naar huis gaan.”", "“Jullie zijn geen helden. Jullie zijn stokers.”"]
  asflard: ["(een stem van een kind) “Mama?”", "(een soldaat) “Houd de linie!”"]
afloop:
  gewonnen:
    - als: [ritueel_voltooid]
      tekst:
        - tekst: Ysolde zit op haar knieën naast het altaar. Haar kaars is uit. Het Fireheart klopt, langzaam, alsof het wacht wat jullie gaan doen.
    - als: []
      tekst:
        - spreker: Ysolde Chandler
          tekst: "“Goed. Goed dan. Ik heb het geprobeerd, grootmoeder.”"
        - tekst: Ysolde zit op haar knieën naast het altaar. Haar kaars is uit. Het Fireheart klopt, langzaam, alsof het wacht wat jullie gaan doen.
  verloren:
    - tekst: Jullie vallen. Een voor een. Het laatste wat jullie zien, is Ysolde die haar hand op het hart legt.
    - spreker: Ysolde Chandler
      tekst: "“Het spijt me. Echt.”"
```

Motor:
- Ysolde op 0 HP zet vlag `ysolde_verslagen`. Ze sterft niet.
- Het ritueel zet `ritueel_voltooid` en beëindigt het gevecht als gewonnen. De tekst van
  de laatste ritueelronde is altijd die van ronde 3, ook bij twee rondes.
- Bij de eerste ritueelbeurt met een `snelAls`-vlag: "Gerda en Aelwen kijken elkaar aan. Ze
  hoeven niets te zeggen. Het ritueel gaat sneller."
- Na ritueelronde 1 krijgt Gerda: "Ze horen je. Houd vol."
- Heeft Ysolde het Zegel (`zegel_bij_ysolde`), dan heeft zij Advantage op Saving Throws.
  Sparrow kan het terugpakken met Fast Hands naast Ysolde: wis dan `zegel_bij_ysolde`.
- In fase 2 roept Ysolde geen Ash Husks meer: sla de versterkingen dan over.

```yaml
id: grot_ritueel
naam: Het ritueel
# kaart: kopieer het kaart-blok van grot_voorhal
intro:
  - tekst: Houd de doden van het altaar weg. Drie rondes.
helden:
  bram: [18, 7]
  mus: [18, 8]
  gerda: [20, 7]
  aelwen: [20, 8]
npc:
  - { id: ysolde, naam: Ysolde Chandler, leven: 88, pantser: 14, cel: [23, 7], kleur: "#3f7d4a", letter: Y }
vijanden:
  - { monster: asflard, cel: [16, 3], id: asflard_1, gedrag: altaar }
  - { monster: asflard, cel: [25, 4], id: asflard_2, gedrag: altaar, vanafHelden: 2 }
  - { monster: asflard, cel: [16, 12], id: asflard_3, gedrag: altaar, vanafHelden: 3 }
  - { monster: asflard, cel: [25, 11], id: asflard_4, gedrag: altaar, vanafHelden: 4 }
gebeurtenissen:
  - ronde: 2
    tekst: { spreker: Ysolde Chandler, tekst: "“Grootmoeder? Grootmoeder, ik ben het!”" }
    versterking:
      - { monster: asflard, cel: [18, 3], id: asflard_5, gedrag: altaar }
      - { monster: asflard, cel: [24, 5], id: asflard_6, gedrag: altaar, vanafHelden: 2 }
      - { monster: asflard, cel: [18, 12], id: asflard_7, gedrag: altaar, vanafHelden: 3 }
      - { monster: asflard, cel: [24, 10], id: asflard_8, gedrag: altaar, vanafHelden: 4 }
      - { monster: schaduw, cel: [18, 5], id: schaduw_1 }
      - { monster: schaduw, cel: [18, 10], id: schaduw_2, vanafHelden: 3 }
  - ronde: 3
    versterking:
      - { monster: asflard, cel: [15, 5], id: asflard_9, gedrag: altaar }
      - { monster: asflard, cel: [26, 6], id: asflard_10, gedrag: altaar, vanafHelden: 2 }
      - { monster: asflard, cel: [15, 10], id: asflard_11, gedrag: altaar, vanafHelden: 3 }
      - { monster: asflard, cel: [26, 9], id: asflard_12, gedrag: altaar, vanafHelden: 4 }
maxRondes: 3
ritueel:
  helden: 2
  rondes: 3
  vereist: []
  vlag: ritueel_voltooid
doelen:
  - { id: ritueel, tekst: Houd het ritueel drie rondes vol. Ysolde houdt het hart stil. }
kreten:
  asflard: ["(een vrouw) “Waar is mijn huis?”", "(een soldaat) “Houd de linie!”", "(een kind) “Mag ik nu slapen?”"]
afloop:
  gewonnen:
    - als: []
      tekst:
        - spreker: Vader Anselm
          tekst: "“Gerda. Dank je. Het is niet meer warm.”"
        - tekst: Alle Ash Husks blijven staan. Ze kijken omhoog. En dan, één voor één, lossen ze op in licht.
  verloren:
    - tekst: Het ritueel breekt. Het hart klopt weer rood. Ysolde schreeuwt.
```

Motor: gedrag `altaar` loopt naar het dichtstbijzijnde `ritueel`-vak en valt aan wie erop
staat. Staat daar niemand, dan de dichtstbijzijnde held. In ronde 2 slaat één Ash Husk zijn
beurt over (hij kijkt naar Ysolde).

## 6. Verhaaltekst omzetten

De verhaalbestanden in `data/avond-1` blijven in hun formaat. Het script hieronder zet de
namen om en zet aanhalingstekens om elke gesproken regel, elk gesproken antwoord en elke
kreet. Zo raakt geen regel van de 14.000 woorden zoek. Het werkt op de ruwe tekst, dus
opmaak en commentaar blijven staan. Id's zijn kleine letters en worden niet geraakt.

Sla op als `packages/content/scripts/hernoem-avond-1.ts` en draai één keer in
`packages/content`: `npx tsx scripts/hernoem-avond-1.ts`. Draai daarna
`controleer-verhaal.ts` en `maak-leesversie.ts`. In `maak-leesversie.ts` wordt `mus: "Mus"`
in `heldNaam` `mus: "Sparrow"`.

```ts
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const map = join(__dirname, "..", "data", "avond-1");

// Volgorde telt: lange vormen eerst.
const NAMEN: [RegExp, string][] = [
  [/Mus \(Merel Kortstraat\)/g, "Sparrow Shortlane"],
  [/Merel K\./g, "Merel S."],
  [/Kortstraat/g, "Shortlane"],
  [/\bMus'(?=\s)/g, "Sparrow's"],
  [/\bMus\b/g, "Sparrow"],
  [/Haverkamp/g, "Haverford"],
  [/Aambeeld/g, "Anvil"],
  [/Doornvel/g, "Thornvale"],
  [/Reinout Valk, "De Vos"/g, "The Fox"],
  [/\b[Dd]e Vos\b/g, "The Fox"],
  [/\bVos\b/g, "Fox"],
  [/\b[Dd]e Gebarsten Kroes\b/g, "The Cracked Tankard"],
  [/"Kroes"/g, '"Tankard"'],
  [/Ysolde Kaarsmaker/g, "Ysolde Chandler"],
  [/Huurling van het Gilde/g, "Guild Sellsword"],
  [/Kaarsengilde/g, "Chandlers' Guild"],
  [/\bhet Gilde\b/g, "het Guild"],
  [/Vuurnachtbrood/g, "Fire Night-brood"],
  [/Vuurnacht/g, "Fire Night"],
  [/Vuurhart/g, "Fireheart"],
  [/Eeuwige Haard/g, "Eternal Hearth"],
  [/\bHaard\b/g, "Hearth"],
  [/Magmamefiet/g, "Magma Mephit"],
  [/\b[Mm]efieten\b/g, "Mephits"],
  [/(?<!(?:monster|id): )(?<![._])\b[Aa]sflarden\b(?![_:])/g, "Ash Husks"],
  [/(?<!(?:monster|id): )(?<![._])\b[Aa]sflard\b(?![_:])/g, "Ash Husk"],
];

const OPEN = "\u201c", DICHT = "\u201d";
// Antwoorden die geen spraak zijn.
const GEEN_SPRAAK = ["Luisteren naar wat ze nog meer zegt.", "Ze kijken naar je. Zeg iets.", "Pak het Zegel."];

function citeer(t: string): string {
  if (t.includes(OPEN)) return t;                    // al gedaan
  if (/^\([^)]*\)$/.test(t)) return t;               // alleen regie, zoals (klepperend gerammel)
  const m = t.match(/^(\([^)]*\) )?([\s\S]*)$/)!;
  const voor = m[1] ?? "", rest = m[2];
  if (!rest || GEEN_SPRAAK.includes(rest)) return t;
  return `${voor}${OPEN}${rest}${DICHT}`;
}

function bestanden(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? bestanden(p) : /\.(yaml|md)$/.test(p) ? [p] : [];
  });
}

const OUD = /Haverkamp|Aambeeld|Doornvel|Kortstraat|\bMus\b|\bDe Vos\b|Gebarsten Kroes|Kaarsmaker|Kaarsengilde|Vuurhart|Vuurnacht|\bHaard\b|\u2014/;
let fouten = 0;

for (const pad of bestanden(map)) {
  const rel = relative(map, pad);
  let tekst = readFileSync(pad, "utf8");
  for (const [van, naar] of NAMEN) tekst = tekst.replace(van, naar);

  if (pad.endsWith(".yaml")) {
    // Regels: alles wat niet de verteller zegt.
    tekst = tekst.replace(/(\{ spreker: ([a-z_]+), tekst: ")((?:[^"\\]|\\.)*)"/g,
      (heel, kop, spreker, inhoud) => (spreker === "verteller" ? heel : `${kop}${citeer(inhoud)}"`));
    // Antwoorden in gesprekken: wat een held zegt.
    if (rel.startsWith("gesprekken" + sep)) {
      tekst = tekst.replace(/^(\s*- (?:\{ )?tekst: ")((?:[^"\\]|\\.)*)"/gm,
        (heel, kop, inhoud) => `${kop}${citeer(inhoud)}"`);
    }
    // Kreten in gevechten.
    if (rel.startsWith("gevechten" + sep)) {
      tekst = tekst.replace(/^(blaf:\n)((?:  .*\n)+)/m, (heel, kop, blok: string) =>
        kop + blok.replace(/"((?:[^"\\]|\\.)*)"/g, (q, inhoud) => `"${citeer(inhoud)}"`));
    }
  }
  writeFileSync(pad, tekst);

  tekst.split("\n").forEach((regel, i) => {
    if (OUD.test(regel)) { fouten += 1; console.error(`${rel}:${i + 1}: oude naam of em-dash: ${regel.trim()}`); }
  });
}
console.log(fouten ? `${fouten} regels nakijken.` : "Klaar. Geen oude namen meer.");
process.exit(fouten ? 1 : 0);
```

### Handmatig na het script: spraak binnen verteller- en telefoontekst

Vervang op deze plekken de enkele aanhalingstekens om de gesproken woorden door “ en ”:

    scenes/01-proloog   kermis_bram, mislukt     'Weglopen kan hij wel,' roept iemand.
    scenes/01-proloog   kermis_gerda, gelukt     Eén woord. 'Gerda.'
    scenes/01-proloog   wijding, telefoon gerda  'Vuur dat waakt, vuur dat blijft. ... vindt hier licht.'
    scenes/02-taverne   benoem hond              'Hij luistert toch niet.'
    scenes/02-taverne   mus_eerst_alleen         'Merel. Ze weten het. ... Ik dacht dat het een kluis was.'
    scenes/05-knekelhof telefoon gerda, dagboek  'Gerda, als je dit leest, ... Wees jij niet bang.'
    scenes/05-knekelhof gerda_dagboek, zwijgen   'Gebeden,' zeg je. 'Oude gebeden.'
    scenes/07-kapel     telefoon aelwen          Hij zegt een naam. 'Gerda.'
    gesprekken/g_vos    praat, telefoon mus      'Iemand die sloten doet.'
    gesprekken/g_vos    waarom, telefoon aelwen  'Een vuur dat tweehonderd jaar brandt, ... niet opraakt.'
    gevechten/grot_ysolde  start                 Sparrow wijst. 'Ze laat altijd ... zien oefenen.'
    helden/aelwen       geheim.tekst             "Het oude hart heeft een splinter. ... weet."

Blijven staan met enkele aanhalingstekens, want het is geen spraak of het staat al binnen
spraak: knopnamen ('Gelezen', 'Vast'), het briefje van The Fox, de zin in het boek van
Aelwen, de inscripties op de ringen, 'iemand met was onder de nagels', 'haar familie naar
huis bracht', 'niet op hout brandt'.

### Handmatig na het script: D&D-termen

    scenes/02-taverne    de eerste ronde voordeel          de eerste ronde Advantage
    scenes/04-smidswijk  Groepsproef Sluipen               Group Check Stealth
    scenes/04-smidswijk  begint het gevecht met voordeel   begint het gevecht met Advantage
    scenes/04-smidswijk  Iedereen gooit voor Sluipen       Iedereen gooit voor Stealth
    scenes/04-smidswijk  Vingervlugheid tegen 13           Sleight of Hand tegen DC 13
    scenes/04-smidswijk  Gooi voor Vingervlugheid          Gooi voor Sleight of Hand
    scenes/05-knekelhof  Ondoden Verdrijven                Turn Undead
    scenes/05-knekelhof  daar hebben ondoden nadeel        daar hebben ondoden Disadvantage
    scenes/05-knekelhof  Gooi voor Religie                 Gooi voor Religion
    scenes/07-kapel      Korte rust.                       Short Rest.
    scenes/07-kapel      Gooi je levensdobbelstenen        Gooi je Hit Dice
    scenes/07-kapel      Tweede Adem en Golf van Actie     Second Wind en Action Surge
    scenes/07-kapel      krijgt mana terug met Arcaan Herstel   krijgt Spell Slots terug met Arcane Recovery
    scenes/07-kapel      krijgt voordeel in de eerste ronde (2x)   krijgt Advantage in de eerste ronde
    scenes/08-grot       Gebruik Dekken                    de naam van die kaart op main
    scenes/09-afsluiting één extra mana van niveau 1       één extra Spell Slot van level 1
    gesprekken/g_roet    Heldhaftige Herkansing            Heroic Inspiration
    gesprekken/g_ysolde  (Misleiden 14)                    (Deception DC 14)
    gesprekken/g_ysolde  speel Vlugge Handen               speel Fast Hands
    gevechten/proloog_markt  hoger dan zijn pantser        hoger dan zijn AC
    helden/bram          Heldhaftige Herkansing            Heroic Inspiration
    helden/mus           gratis Sluipaanval; voordeel      gratis Sneak Attack; Advantage
    helden/gerda         extra spreukplaats van niveau 1   extra Spell Slot van level 1

### Helden

Neem uit `data/avond-1/helden` over naar de bestaande helden in `data/helden`: `intro`,
`uiterlijk`, `geheim.doel` (als `doel`), `geheim.beloning` (als `beloning`), `citaten`,
`band.tekst` en `geheim.tekst`. Zet `naam` op de nieuwe naam. Het blok `kaarten` vervalt.

Voorstel voor `proeven` (toets aan de waarden in `data/helden`):

    proef            bram  mus  gerda  aelwen
    atletiek           5    1     2      0
    vingervlugheid     1    7     0      2
    sluipen            1    7     0      2
    religie            0    0     4      3
    arcana             0    0     1      5
    overtuigen         1    3     4      0
    intimideren        3    1     1      0
    misleiden          0    5     0      2

## 7. Drie fouten in het draaiboek

1. Smidswijk na verlies. De verliestekst zegt dat Roet weg is en Grete de sleutel geeft.
   Daarna speelt de scène toch `g_roet_na` ("Roet zit op één knie"), de sleutelkeuze van
   Sparrow en nog een keer Grete met de sleutel.
   Reparatie: in `gevechten/smidswijk.yaml` bij `verlies.gevolgen` toevoegen:
   `{ vlag: smidswijk_verloren }, { voorwerp: grotsleutel }, { vlag: grotsleutel }`.
   In `scenes/04-smidswijk.yaml` de stappen `gesprek: g_roet_na`, het blok "Mus en de
   sleutel" en het blok "Beloning" samen in `als: { niet_vlag: smidswijk_verloren }` zetten.
2. Knekelhof na verlies. De groep wordt wakker in de kapel. Daarna zegt de verteller "Het
   laatste skelet zakt in elkaar."
   Reparatie: `{ vlag: knekelhof_verloren }` bij `verlies.gevolgen`. In
   `scenes/05-knekelhof.yaml` wordt de eerste regel na het gevecht:

   ```yaml
   - als: { vlag: knekelhof_verloren }
     dan:
       - vertel:
           - { spreker: verteller, tekst: "Als de mist optrekt, liggen de botten stil. De doden zijn terug in hun graven. Voor nu." }
     anders:
       - vertel:
           - { spreker: verteller, tekst: "Het laatste skelet zakt in elkaar. De mist trekt zich een paar meter terug, alsof hij nadenkt." }
   ```
   De regel bij `dan` is nieuw en van mij. Pas hem aan als hij niet past.
3. Sterrentoren na het gevecht. Na `te_laat` en het gevecht gaat de scène door alsof de
   plaat open is, ook als het raadsel niet is opgelost.
   Reparatie in de motor: na het gevecht (gewonnen of verloren) loopt het raadsel door
   zonder klok en zonder straf tot het is opgelost. Pas dan volgt `gelukt`.

Nieuwe vlaggen in `vlaggen.yaml`:

```yaml
- { id: smidswijk_verloren, betekenis: "Gevecht in de Smidswijk verloren. Roet is weg, Grete gaf de sleutel." }
- { id: knekelhof_verloren, betekenis: "Gevecht op het Knekelhof verloren. Wouter sleepte de groep de kapel in." }
- { id: knekelhof_laat, betekenis: "Groep kwam na 03:00 op het Knekelhof. Extra schaduw. Voor de regelmotor." }
- { id: voordeel_smidswijk, betekenis: "Advantage in ronde 1 in de Smidswijk. Voor de regelmotor." }
- { id: voordeel_riool, betekenis: "Advantage in ronde 1 in het riool. Voor de regelmotor." }
- { id: voordeel_ysolde, betekenis: "Advantage in ronde 1 tegen Ysolde. Voor de regelmotor." }
```

In `scenes/05-knekelhof.yaml` vlak voor `gevecht: knekelhof`:

```yaml
- als: { klok_na: "03:00" }
  dan:
    - gevolgen: [{ vlag: knekelhof_laat }]
```

Vervang in scènes en gesprekken elk gevolg `voordeel: { wie: allen, wanneer: "eerste ronde X" }`
door `vlag: voordeel_X` (smidswijk, riool, ysolde). De vrije tekst in `wanneer` is niet
uit te voeren. Het gevolg `voordeel` met `wie: bram` in `gevechten/smidswijk.yaml` vervalt:
dat regelt de scène zelf.

## 8. Motorwerk per staptype

Stand (in dezelfde opgeslagen kamerstand, met versienummer, zodat verder spelen werkt):

    verhaal: {
      scene, pad (stapel van stapnummers), vlaggen[], voorwerpen[{ id, aan }],
      klok (minuten sinds 23:40), mist, namen{ groepsnaam, hond },
      wacht (open keuze, proef, raadsel of benoeming met wat al binnen is)
    }

Per staptype:

- `vertel`: beamer toont de regels één voor één met de naam van de spreker uit
  `personages.yaml`. `{naam:id}` invullen uit `namen`. `toon` stuurt de stem.
- `telefoon`: tekst op de genoemde telefoons. `allen` is iedereen. Houdt het verhaal niet op.
- `wacht`, `vfx`: pauze, effect. Onbekend effect overslaan (beslissing 6).
- `uitleg`: de bestaande uitleg blijft. Koppel `u_*` aan de bestaande stappen. Bestaat een
  stap niet, toon dan alleen de telefoontekst.
- `benoem`: de aanvoerder typt of kiest een voorstel. Anderen sturen voorstellen. Maximaal
  24 tekens, leeg wordt het eerste voorstel. Opslaan in `namen`.
- `keuze`, vorm `stemming`: iedereen stemt binnen `seconden`. Gelijkspel: aanvoerder.
  Opties met een onvervulde `voorwaarde` zijn onzichtbaar. Blijft er één optie over, dan
  gaat die vanzelf.
- `keuze`, vorm `aanvoerder`: alleen de aanvoerder kiest.
- `keuze`, vorm `eigen`: alleen `wie` ziet de vraag. De anderen zien "... kiest". De keuze
  blijft geheim. Daarna `gevolgen` en `dan` van de optie.
- `proef`: d20-veeg plus `proeven[vaardigheid]` tegen `dc`. Vorm held: die held gooit.
  Vorm `groep`: iedereen gooit, de helft of meer moet slagen. `helpen: true`: één ander
  mag helpen en geeft Advantage.
- `raadsel`: elke held draait zijn ring op de eigen telefoon en ziet alleen zijn hint.
  Tikt iedereen op "Vast", dan controleert de motor. Fout: `fout`-stappen. Na `max_fouten`
  of `seconden`: één keer `te_laat`. Zie fout 3 in deel 7.
- `gesprek`: boom van knopen. De aanvoerder kiest het antwoord. Anderen sturen een voorstel
  dat oplicht op zijn telefoon. `telefoon` en `gevolgen` van de knoop bij binnenkomst.
  `proef` op een antwoord: `wie` gooit, standaard de aanvoerder. Knoop `einde` sluit af.
- `gevecht`: start de `Scene` met hetzelfde id en geef de vlaggen mee. Na afloop: tekst uit
  `Scene.afloop`, daarna uit het verhaalbestand `winst` of `verlies` zonder de `vertel`.
- `gevolgen`: `vlag`, `wis_vlag`, `voorwerp` (met `aan`), `neem_voorwerp`, `leven`
  (dobbelregel met plus of min), `tijd` (minuten), `mist`, `telefoon`, `vfx`, `rust`
  (Short Rest: Hit Dice gooien, Second Wind, Action Surge en Arcane Recovery terug),
  `naar` (spring naar een scène en stop de lopende scène direct), `einde` (speel de stappen
  van dat einde, dan per held het laatste scherm, dan scène `afsluiting`).
- `als`: alle velden moeten kloppen. `of` is een lijst waarvan één genoeg is. `klok_na` en
  `klok_voor` vergelijken met de nachtklok.

Held niet aan tafel (twee of drie spelers):
- telefoontekst voor die held vervalt;
- een `eigen` keuze of een proef voor die held vervalt zonder gevolgen;
- zijn ring in het raadsel gaat naar de aanvoerder;
- is hij aanvoerder van een scène of gesprek, dan rouleert de aanvoerder.

Beamer en stadskaart (`/tafel`, PixiJS):
- kaart `stad` met drie plekken en de kapel. Stemmen vliegen als vonkjes naar een plek.
  Bezochte wijken doven.
- nachtklok als maan langs de rand. Mist kruipt per `mist`-stap verder over de kaart.
- na drie wijken gaat de groep vanzelf naar de kapel. Na 04:30 ook.

Telefoon (`/speel`): nieuwe schermen voor stemmen, geheime keuze, antwoord kiezen met
voorstellen, naam geven, ring draaien, proef gooien, laatste scherm per held. Elke nieuwe
knop krijgt zijn plaat via `::before` en geen eigen `background`.

Muziek: hang elke verhaalscène aan een nummer. Id's die nu een nummer nodig hebben:
`proloog`, `taverne_aankomst`, `taverne_na`, `stad`, `smidswijk`, `knekelhof`, `sterrentoren`,
`kapel`, `riool`, `grot_voorhal`, `grot_ysolde`, `grot_ritueel`, `eindstemming`, `afsluiting`,
plus de drie eindes. In de proloog valt de muziek stil op `vfx.groot.haard_dooft`.

Opslaan, verder spelen en de gastheer-QR niet aanraken. Test ze na elke stap.

## 9. Bouwvolgorde en testlijst

Stap 1, proloog en stadskaart:
- schema (deel 3), script (deel 6), reparaties (deel 7), monster `asflard`, scène
  `proloog_markt`;
- motor: vertel, telefoon, wacht, vfx, proef, gesprek, benoem, keuze, als, gevolgen, klok;
- keten: lobby, proloog, taverne_aankomst, bestaande taverne, taverne_na, stad;
- speelbaar: van QR tot de stemming op de stadskaart.

Stap 2, de drie wijken:
- monsters `roet`, `bezield_harnas`, `skelet`, `skelet_schutter`, `ghoul`, `schaduw`,
  `magma_mefiet`; scènes `smidswijk`, `knekelhof`, `sterrentoren`;
- motor: raadsel, bondgenoten, `geeftOp`, `als` op vijanden en gebeurtenissen, gewijd terrein;
- speelbaar: drie wijken in elke volgorde, terug naar de stad.

Stap 3, kapel, grot en eindes:
- monsters `kaarsdrager`, `ysolde`; scènes `riool`, `grot_voorhal`, `grot_ysolde`,
  `grot_ritueel`;
- motor: rust, ritueel, `fase2`, `maxRondes`, eindes met laatste scherm per held, afsluiting;
- speelbaar: de hele avond.

Balans: haal elk nieuw gevecht door de simulatie van de engine (300 gevechten) met twee,
drie en vier helden. Richtwaarde: 70 tot 85 procent winst. Roet (52 HP, AC 17) en Ysolde
(88 HP) zijn een eerste schatting uit het draaiboek. Stel `leven` en `vanafHelden` bij.

Testpaden na stap 3:
1. Einde "De Haard brandt": Sterrentoren doen, Ysolde verslaan, kiezen voor herstel.
2. Einde "Het hart breekt": geen enkele wijk behalve één, geen sleutel (dus riool), breken.
   Test ook: verliezen van Ysolde leidt naar dit einde.
3. Einde "De zielen rusten" via overtuigen: Knekelhof (met Wouter over het Guild praten),
   Sterrentoren, Ysolde overtuigen, ritueel drie rondes.
4. Einde "De zielen rusten" via het gevecht: Zegel en formule, ritueel op het altaar
   tijdens het gevecht met Ysolde.
5. Sparrow verraadt en pakt het Zegel terug met Fast Hands.
6. Elk gevecht één keer verliezen: het verhaal loopt door.
7. Opslaan en verder spelen midden in: een stemming, een gesprek, het raadsel, een gevecht.
8. Spelen met twee en met drie helden.
9. Zoek in alle speltekst op oude namen en op het em-dash: nul treffers.

## 10. Open punten

Beslissingen die bij Scott liggen, met de standaard die nu in het pakket zit:
1. De echte voornaam van Sparrow blijft Merel ("Merel Shortlane").
2. De korte vorm van de Eternal Hearth is "de Hearth".
3. De Engelse monsternamen uit deel 2 en de hondennaam "Tankard".
4. Verlies laat het verhaal doorlopen. De taverne houdt zijn herstart.

Wat ik niet kon zien en dus is aangenomen:
- de kaartbeelden en hun bestandsnamen (rasters in deel 5 zijn een opzet);
- `data/helden` en `data/vaardigheden` op main (kaartnamen, `proeven`);
- de code van `packages/engine` en `apps/web` (deel 8 is een beschrijving, geen code);
- hoe muziek aan scènes hangt en welke uitlegstappen al bestaan;
- of de loader elk bestand in `data/monsters` en `data/scenes` inleest.
