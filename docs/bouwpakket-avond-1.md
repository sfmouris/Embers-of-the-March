OPDRACHT: bouw de rest van avond 1 van Embers of the March

Repo: https://github.com/sfmouris/Embers-of-the-March
Live: embers-of-the-march.vercel.app (Vercel + Supabase)

1. CONTEXT
Spel: D&D-achtig (SRD 5.2.1) voor 1 groot scherm (beamer/tv, alleen tonen)
plus 4 telefoons (alle bediening). Het spel is de spelleider.
Monorepo: apps/web (Next.js; /tafel = PixiJS, /speel = telefoon),
packages/engine, packages/rules-5e, packages/content (data plus Zod-schema
in src/schema.ts).
Nu speelbaar: uitleg plus taverne-gevecht (The Cracked Tankard).
Doel: de rest van avond 1 bouwen zodat het ongeveer 4 uur speelt.

2. BRON
Het draaiboek in PR 1 (branch claude/project-thread-ekeypg, commit cfc4172):
docs/draaiboek-avond-1.md en packages/content/data/avond-1, met schema
src/verhaal-schema.ts. Zet het om naar het formaat van src/schema.ts.
Omvang volgens de PR: 15 scènes, 9 gesprekken, 9 gevechten, 8 nieuwe
vijanden, 3 eindes, 61 vlaggen, 84 effectnamen, geplande speeltijd 238
minuten. De 4 uur haal je dus alleen als alles wordt omgezet.

3. VOLGORDE (lever per stap iets speelbaars, elk in een eigen PR met preview)
Stap 1. Proloog op de markt plus stadskaart met wijkkeuze (stemming).
Stap 2. De drie wijken in vrije volgorde: Smidswijk, Knekelhof,
        Sterrentoren (kaarten staan in de repo/beeld), met hun gevechten
        en verhaalkeuzes.
Stap 3. Kapel (rust), riool (als de grotsleutel ontbreekt), Sintelgrot met
        voorhal en eindbaas Ysolde Chandler, het ritueelgevecht (als Ysolde
        overtuigd is), de drie eindes en de afsluiting.
Nieuwe monsters en staptypes (benoemen, raadsel, keuze) waar het draaiboek
ze vraagt.

4. NAMEN
Het draaiboek gebruikt Nederlandse namen. Vervang ze bij het omzetten:

  Draaiboek                         Wordt
  Bram                              Bram Haverford
  Mus (held-id mus)                 Sparrow Shortlane
  Gerda                             Gerda Anvil
  Aelwen                            Aelwen Thornvale
  De Vos                            The Fox
  De Gebarsten Kroes                The Cracked Tankard
  Ysolde Kaarsmaker                 Ysolde Chandler
  het gilde van de kaarsenmakers    Chandlers' Guild

- Zoek de exacte Nederlandse term voor het gilde op in het draaiboek.
- Held-id's: volg de id's die data/helden op main al gebruikt. Het
  draaiboek gebruikt mus als sleutel in per_held, telefoon en aanvoerder;
  zet die sleutels mee om.
- Namen die niet in de tabel staan (Joost Kroes, Reinout Valk, Grete
  Hamerslag, Wouter, Aldert, Roet, Corvijn, Anselm, Kolvenmark,
  Grenswacht, Asgrauwen, Vuurhart, Sintelgrot) blijven zoals in het
  draaiboek, tenzij main al een andere vorm gebruikt. Dan wint main.
  Lever een lijst van elke naam waar main en draaiboek verschillen.
- Wijknamen blijven Nederlands: Smidswijk, Knekelhof, Sterrentoren.
- Controleer na het omzetten met een zoekactie dat geen oude naam
  overblijft in speltekst, ook niet in de telefoonteksten en de eindes.

5. REGELS
- Namen en D&D-termen in het Engels (HP, AC, Advantage en andere).
  Verhaal- en uitlegtekst blijft Nederlands.
- Wat een personage zegt staat altijd tussen aanhalingstekens.
- Geen em-dash in speltekst.
- Opslaan/verder spelen, muziek per scène en de gastheer-QR werken al.
  Breek die niet. Hang elke nieuwe scène aan de muziek.
- Knoppen krijgen hun plaat via ::before. Geef nieuwe knoppen geen eigen
  background.

6. AANDACHTSPUNTEN UIT DE CONTROLE VAN PR 1
a. Aanhalingstekens: spraak staat in het draaiboek als { spreker, tekst }
   zonder aanhalingstekens. Voeg ze toe voor elke spreker behalve
   verteller. Dek dit af met een test.
b. Drie eindes: einde_rust vraagt de vlag ritueel_voltooid. Die komt uit
   het ritueelgevecht. Zonder dat pad zijn er maar twee eindes
   bereikbaar. einde_herstel vraagt het voorwerp formule_haard of de vlag
   aelwen_splinter. Test dat elk einde bereikbaar is.
c. Taverne: de PR bevat ook scenes/02-taverne.yaml en
   gevechten/taverne.yaml. Overschrijf de bestaande speelbare taverne
   niet. Gebruik de PR-versie alleen voor ontbrekende verhaaltekst.
d. Effecten: het draaiboek noemt 84 effectnamen. Elke nieuwe vfx heeft
   een functie nodig in apps/web/components/tafel/pixi/vfx.ts en een duur
   in packages/engine/src/timing.ts. Maak eerst een lijst: welke bestaan
   al, welke koppel je aan een bestaand effect, welke bouw je nieuw. Leg
   die lijst voor voordat je bouwt.
e. Balans: de waarden van Roet en Ysolde zijn een eerste schatting en
   ongetest. Haal alle nieuwe gevechten door de balanssimulatie van de
   engine (het sim-script uit de README, 300 gevechten) en stel HP en
   schade bij. Meld de winstkans per gevecht.
f. Gevecht-id's zijn gelijk aan de scene-id's van de regelmotor.
g. Invulnamen: {naam:hond} en {naam:groepsnaam} komen uit het staptype
   benoem. Sla ze op in de stand, anders breekt verder spelen.
h. Nachtklok: start 23:40, middernacht bij de opdracht, zonsopgang 06:00.
   tijd: telt minuten op.
i. Gesprekken: de aanvoerder kiest het antwoord, de anderen sturen
   voorstellen. telefoon: toont tekst alleen op de genoemde telefoon(s),
   vertel: gaat naar beamer en stem. Knoop einde sluit het gesprek.
j. Kaarten: een kaart is een beeld plus een ASCII-raster van 30 x 17
   vakken met legenda. Controleer per wijk dat beeld en raster bestaan.
k. De scripts in de PR gebruiken zod, yaml en tsx. Zet die in het
   manifest van packages/content als ze daar nog ontbreken.

7. WERKWIJZE
- Draai na elke stap: pnpm content, de tests van rules-5e, engine en
  content, plus typecheck. Alles moet groen zijn voor de PR opengaat.
- Test na elke stap handmatig: opslaan en verder spelen midden in een
  nieuwe scène, muziekwissel bij scènewissel, gastheer-QR.
- Speel na stap 3 de hele avond een keer door per einde.

8. KLAAR ALS
- Avond 1 van proloog tot afsluiting speelbaar is, in vrije wijkvolgorde.
- Alle drie de eindes bereikbaar en getest zijn.
- Alle namen uit de tabel in punt 4 zijn doorgevoerd.
- Opslaan, muziek en gastheer-QR nog werken.
- pnpm content, tests en typecheck groen zijn.

9. LEVER BIJ ELKE PR
- Wat speelbaar is en hoe je het test.
- Lijst van afwijkingen van het draaiboek, met reden.
- Bij stap 1: de effectenlijst (punt 6d) en de naamverschillen (punt 4).
- Bij stap 3: de winstkansen per gevecht (punt 6e).
