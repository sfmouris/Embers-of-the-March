# Speeltest: 100 avonden en wat we ervan leerden

Doel: de avond 100 keer spelen, letten op hoe het voor spelers voelt, en verbeteren wat tegenvalt.

## Hoe er getest is

Twee lagen, allebei in `packages/speeltest`.

**1. Speelbots op de motor (100 avonden).** Bots spelen de hele avond via `applyCommand`, dezelfde weg als de server. Ze zien alleen wat een telefoon ziet. Vier soorten spelers: slim, beginner, haastig en voorzichtig. Van elke tien avonden is er één solo, twee met twee helden, drie met drie en vier met de volle groep. De bots meten duur, wachttijd per beurt, wie aan het woord komt, hoe vaak je mist en of de stand heel blijft.

**2. Echte schermen in een browser (16 sessies, waarvan 8 hele avonden).** Playwright opent het grote scherm en een telefoon per held, loopt de echte start door (QR-scherm, tafel maken, held kiezen, intro) en speelt met tikken en vegen. De test maakt foto's, meet hoe lang knoppen op zich laten wachten en controleert knopmaat, afgekapte tekst en lettergrootte op het grote scherm.

Wat dit niet is: een test met mensen. Schermtijd is echt (die komt uit `timing.ts`), lees- en denktijd zijn aannames. Bots vervelen zich niet en lachen niet. De cijfers zeggen waar het kan schuren; of het schuurt, hoor je pas aan tafel.

## Uitkomst in het kort

- 100 van 100 avonden uitgespeeld, bijna 37.000 commando's, geen enkele afwijking in de stand en geen zet die de telefoon aanbood en de server weigerde. De regels kloppen.
- Een avond duurt met vier helden rond 66 minuten (snelste 48, langste 105), solo rond 41.
- Na overgeslagen tekst liep het grote scherm tot twintig seconden achter op het spel. Ook opgelost.
- In de browser liep het twee keer vast: één keer op een vertelregel die het grote scherm niet toonde, één keer op een telefoon die bleef wachten terwijl zijn held aan zet was. Dat waren de ernstigste vondsten. Beide zijn opgelost.
- De rest zijn kleine dingen die samen de avond stroever maken: teksten die niet kloppen met de knoppen, te veel herhaling op de telefoon, een speler die nauwelijks aan het woord komt.

## Plan en wat er gedaan is

Gesorteerd op hoeveel last spelers ervan hebben.

### 1. De avond mag niet vastlopen (opgelost)

**Gezien:** in het gevecht in de Smidswijk zei de telefoon "Greta Hammerstrike spreekt. Lees mee op het grote scherm." Het grote scherm toonde die regel niet. De knop van de gastheer bleef op "Even lezen..." staan, een minuut lang, tot de test ingreep.

**Oorzaak:** elk scherm haalt de stand ook zelf op, als vangnet. Dat antwoord bevat geen gebeurtenissen. Kwam het eerder binnen dan het pushbericht, dan sloeg het scherm de gebeurtenissen van dat bericht over. Het pad dat een regel alsnog toont, stopte als het veld net animeerde en probeerde het daarna niet meer. Op een drukke wifi kan dit elke avond gebeuren.

**Gedaan:**
- `useRoom` haalt ontbrekende gebeurtenissen uit de stand zelf en speelt ze alsnog af, in volgorde.
- Het grote scherm blijft kijken tot een ongelezen regel in beeld staat.
- Noodrem op de telefoon: toont het scherm een regel na ruim 12 seconden niet en speelt het niets af, dan komt "Verder" toch vrij.

**Nagespeeld:** hetzelfde gevecht op de nieuwe versie, met dezelfde opstelling. Het liep door.

**Tweede vastloper, in de controleronde.** In het gevecht op de Knekelhof was Bram aan zet. Het grote scherm stond stil en wachtte op hem; zijn telefoon bleef zeggen "Kijk naar het grote scherm" en toonde geen kaarten. Dat duurde tot de test na tweeënhalve minuut ingreep.

**Oorzaak:** de telefoon wacht tot het scherm klaar is met animeren en kijkt daarvoor op een klok die elke 200 ms tikt. Was het scherm klaar vlak na een tik, dan stopte de klok en rekende de telefoon voortaan met een tijdstip uit het verleden. Dit zat er al in en heeft niets met de andere wijzigingen te maken. Het treedt eerder op als het scherm trager is dan de telefoon verwacht: een oude tv, een Chromecast, of zoals hier een machine met drie sessies tegelijk.

**Gedaan:** de telefoon rekent met de echte tijd; de klok dient alleen nog om het scherm te verversen.

### 2. Wachten op je beurt (verbeterd)

**Gemeten:** met vier helden wacht je in een gevecht 60 tot 67 seconden op je volgende beurt (mediaan); één op de tien keer ruim anderhalve minuut. In die tijd stond op elke kaart dezelfde regel: "Gerda is aan zet".

**Gedaan:** kaarten tonen tijdens de beurt van een ander gewoon bereik en kosten. Je kunt ze openen en lezen. Zo wordt wachten voorbereiden. Wie er aan zet is, staat al boven de kaarten.

![De kaarten tijdens de beurt van een ander, voor en na](wachten-op-je-beurt.jpg)

Na de laatste klap van een gevecht stond de knop van de gastheer 10 tot 12 seconden op "Even lezen...", terwijl er nog niets te lezen viel: het scherm speelde de aanval nog af. De knop zegt nu "Het scherm speelt nog..." en pas "Even lezen..." als de regel er staat.

**Niet gedaan:** vijanden sneller laten spelen. Dat kost spanning op het grote scherm en is een smaakkeuze.

### 3. Teksten die niet kloppen met het scherm (opgelost)

| Was | Is |
| --- | --- |
| Uitleg zegt "Tik op Eindig beurt", de knop heet "Einde beurt" | Overal "Einde beurt" |
| Bericht zegt "Tik op Gelezen", de knop heet "Volgende" | De knop heet altijd "Gelezen"; "nog 2" staat erboven |
| Raadsel: "Als iedereen op 'Vast' tikt". Er is geen knop Vast | "Kies pas als jullie het eens zijn. Wisselen mag, tot de laatste ring staat." |
| Ritueel: "twee helden geven elke beurt hun actie". De motor telt wie op het altaar staat | "Houd twee helden op het altaar tot het klaar is." |
| Proef in een gesprek: "intimideren: gooi tegen DC 12" (kleine letter, DC twee keer) | "Lukt het?" met eronder "Intimidation check, DC 12" |
| "1 vijanden", "1 vakken vuur" | Enkelvoud |

### 4. "Alleen voor jou" was vaak voor iedereen (opgelost)

**Gemeten:** een held krijgt per avond 36 tot 41 berichten op de telefoon. Daarvan gaan er 21 naar de hele groep (samenvattingen, uitleg). Ze stonden allemaal onder de kop "Alleen voor jou". Wie er vijf achter elkaar wegtikt, gelooft die kop niet meer, juist bij het bericht dat wel geheim is.

**Gedaan:** groepsberichten heten "Voor iedereen" en zien er rustiger uit. Alleen wat echt van jou is, krijgt de gouden rand.

**Advies:** de samenvatting "Waar staan we?" past beter op het grote scherm dan vier keer op een telefoon. Dat scheelt elke speler een stuk of tien tikken.

### 5. Wie komt aan het woord (verbeterd)

**Gemeten** (groep van vier, antwoorden in gesprekken per avond): Bram 5,1, Sparrow 6,2, Gerda 6,2, Aelwen 1,4. Aelwen leidde geen enkel gesprek op naam.

**Gedaan:** Aelwen voert het gesprek met de waard. Sparrow leidt in die akte al de hond, The Fox en een eigen keuze. Nu: Bram 5,1, Sparrow 2,9, Gerda 6,2, Aelwen 4,7. Sparrow houdt de meeste eigen keuzes (3,4 per avond).

Dit is een verhaalkeuze. Terugdraaien is één regel in `gesprekken/g_joost.yaml`.

### 6. Rust op de telefoon (verbeterd)

- De kaart Douse staat pas in je hand als er iets brandt. In het oefengevecht las elke nieuwe speler "Douse: er brandt niets".
- Na een gewonnen gevecht ziet de gastheer één knop: "Verder met het verhaal". Opnieuw spelen, lobby, springen en stoppen zitten onder "Andere opties". Eerst stonden er vijf even zware knoppen, met "Terug naar de lobby" pal onder "Verder".
- Spelers lezen na een gevecht wie er verdergaat. Eerst hield het scherm daar op.

  ![De telefoon van de gastheer na een gewonnen gevecht, voor en na](na-het-gevecht.jpg)

- De melding bovenin ("Sparrow schuift aan") dekt naam, leven en de knoppen rechtsboven niet meer af.
- Keuzes met uitleg van drie regels liepen tegen de lijst van de houten knop. Ze hebben meer ruimte.
- Kleine tikvlakken zijn groter: de ?-knop was 34 px, "Overslaan" 16 px hoog, "Terug" 19 px, "Sla alle over" en "Sluiten" 20 px, de schakelaar Kaartje/Slepen 32 px. Alles is nu minstens 40 px hoog. De labels in hoofdletters (Quest, Doel, Move, Action, Bonus) gingen van 10 en 11 naar 12 px.
- De skeletschutter had geen portret op de telefoon (een leeg plaatje). Hij leent nu dat van het skelet.

### 7. Leesbaar vanaf de bank (verbeterd)

Op 1080p stonden "Aanvoerder", de namen bij figuren, de rolbeschrijving bij een nieuw personage en de hint na een gevecht in 17 tot 19 px. Alles is nu minstens 20 px.

### 8. De worp die verdween (opgelost)

**Gezien:** twee keer per avond volgt er direct een gevecht op een proef (op de markt en bij Ysolde). Het grote scherm bouwde dan meteen de kaart van het gevecht op en brak de worp af. De speler veegde zijn steen de tafel op en niemand zag hem landen.

**Gedaan:** het scherm wacht met wisselen tot de steen ligt en de uitslag er staat. Daarna komt de kaart, met de uitslag als eerste regel.

### 9. Het scherm liep achter na overgeslagen tekst (opgelost)

**Gezien:** op de markt veegt Bram zijn steen de tafel op en er gebeurt ruim twintig seconden niets. Daarna rolt de steen alsnog. De gastheer had vlak daarvoor acht regels tekst overgeslagen.

**Oorzaak:** het grote scherm speelde elke vertelregel af voor de tijd die het uittypen kost, tot 3,5 seconde per regel, ook als de gastheer hem al had weggetikt. Na "Sla alle 8 over" liep het scherm die acht regels onzichtbaar af. Wie gewoon snel doortikt, bouwt dezelfde achterstand op, een seconde per regel. Alles wat daarna komt, een worp, een keuze, het begin van een gevecht, verschijnt te laat, en de telefoons wachten mee.

**Gedaan:** is een regel weggetikt, dan gaat het scherm meteen door. Overgeslagen regels toont het niet meer.

## Wat is blijven liggen (advies)

Dit zijn keuzes voor de maker, geen fouten.

- **Smidswijk frustreert.** Met vier helden raakt 51% van de aanvallen (elders 65 tot 90%), en in 56% van de gevechten mist iemand drie keer of vaker achter elkaar. De harnassen hebben AC 18, Soot AC 17, de helden +5. Een optie: laat Greta's tip ("sla ze op de naden") echt iets doen, bijvoorbeeld Advantage op het harnas dat zij net raakte.
- **Het eindgevecht is solo een muntworp.** Een held alleen wint 44% tegen Ysolde en gaat gemiddeld 1,3 keer neer. Met twee is het 74%, met vier 94%. Verliezen geeft een einde, dus de avond loopt niet stuk, maar de kans is laag voor een finale.
- **De intro kan onder de rand vallen.** Bij de held met de langste tekst stond "Volgende" één keer net onder de rand van een kleine telefoon (390 x 844). Scrollen werkt, maar een nieuwe speler ziet de knop dan niet.
- **Het loopkaartje heeft kleine vakken:** 24 tot 26 px bij een bereik van 9 m. Je bevestigt met een knop, dus een misser kost niets, en slepen is er als tweede manier.
- **Veel tikken voor de gastheer:** rond 150 keer "Verder" per avond. Het langste stuk zonder dat iemand iets doet is 14 regels in de Sintelgrot.
- **Riool:** 12 tot 20% van de beurten daar doet een held niets nuttigs, en in een kwart tot een derde moet je eerst lopen voor je iets kunt.

## Cijfers

Volledige tabellen: `pnpm --filter @embers/speeltest potjes` schrijft `packages/speeltest/rapport/potjes.md`.

| Helden | Avonden | Duur (mediaan) | Snelste | Langste | Tikken op Verder |
| --- | --- | --- | --- | --- | --- |
| 1 | 10 | 40,7 min | 24,6 | 50,5 | 144 |
| 2 | 20 | 47,1 min | 36,8 | 83,9 | 145 |
| 3 | 30 | 57,6 min | 41,6 | 77,8 | 150 |
| 4 | 40 | 66,5 min | 47,9 | 104,9 | 150 |

Gevechten met vier helden:

| Gevecht | Gewonnen | Rondes | Duur | Wachten op je beurt (mediaan / 1 op 10) | Raak | 3+ missers op rij |
| --- | --- | --- | --- | --- | --- | --- |
| Markt (oefenen) | 100% | 1 | 2,7 min | 33 s / 72 s | 86% | 0% |
| Taverne | 100% | 6 | 9,7 min | 67 s / 99 s | 74% | 23% |
| Knekelhof | 96% | 4 | 7,0 min | 66 s / 100 s | 65% | 15% |
| Smidswijk | 97% | 5 | 7,6 min | 66 s / 99 s | 51% | 56% |
| Sterrentoren | 100% | 3 | 5,1 min | 66 s / 99 s | 73% | 13% |
| Voorhal van de grot | 100% | 3 | 5,1 min | 60 s / 86 s | 67% | 18% |
| Ysolde | 94% | 5 | 9,0 min | 61 s / 91 s | 72% | 19% |

Hoe de groep speelt: slimme groepen winnen 97% van de gevechten en gaan 0,4 keer neer per gevecht; beginners winnen 90% en gaan 1,0 keer neer. Een avond met beginners duurt een kwartier langer.

## De browsersessies

Zestien sessies in een echte browser. Het grote scherm is 1920 x 1080, een telefoon 390 x 844. De bot tikt zodra een knop vrij is en leest dus niet; de tijden hieronder zijn schermtijd, geen speeltijd.

| Sessie | Helden | Scherm | Bijzonder | Duur | Tikken | Mislukt | Versie |
| --- | --- | --- | --- | --- | --- | --- | --- |
| proef | 2 | tv | eerste proef, afgekapt | 5 min | 145 | 0 | oud |
| A | 4 | tv | hele avond | 29 min | 708 | 0 | oud |
| B | 4 | tafel | hele avond, tekst overslaan | 30 min | 638 | 1 (vastloper op vertelregel) | oud |
| C | 4 | tafel | vanaf het gevecht in de Smidswijk | 17 min | 425 | 0 | tussenversie |
| D | 4 | tv | hele avond | 32 min | 638 | 1 (telefoon bleef wachten) | tussenversie |
| F | 4 | tv | hele avond, tekst overslaan | 35 min | 717 | 0 | met klokfix |
| G | 4 op één telefoon | tafel | hele avond, solo | 33 min | 722 | 0 | met klokfix |
| H | 3 | tv | vanaf de Sterrentoren | 11 min | 240 | 0 | met klokfix |
| I | 1 | tv | hele avond | 19 min | 383 | 0 | met klokfix |
| N | 4 | tv | hele avond, tekst overslaan | 24 min | 580 | 0 | eindversie |
| O | 4 | tafel | hele avond | 25 min | 648 | 0 | eindversie |

Daarnaast vijf korte sessies (E, J, K, L, M, elk 2 tot 4 minuten) om één overgang te filmen of te meten.

F, G en H draaiden tegelijk op een machine met vier kernen. Dat is zwaarder dan een huiskamer en juist daarom een goede proef voor de klokfix: geen van de drie liep vast.

Wat de automatische controles vonden, voor en na:

| Controle | Sessie A en B (oud) | Sessie N en O (eind) |
| --- | --- | --- |
| Knop of tikvlak te klein | 152 en 209 meldingen | 4 en 4, alleen de vakken van het loopkaartje |
| Letter op de telefoon kleiner dan 12 px | 145 en 202 | 0 |
| Letter op het grote scherm kleiner dan 20 px | 60 en 66 | 0 |
| Knop onder de rand van het scherm | 1 en 1 | 0 |
| Ontbrekend beeld (404) | 0 en 18 | 0 |
| Fout in de browser | 1 en 1 | 0 |
| Handeling mislukt | 0 en 1 | 0 |

Wachten op "Verder" (gastheer, tijd tot de knop vrijkomt): mediaan 2,4 seconde in A en 2,1 in O. Een hele avond met vier helden kostte de bot 29 tot 32 minuten op de oude versie en 24 tot 25 op de eindversie. Het verschil is de tijd die het scherm eerder achterliep.

Wat de controle nog wel meldt: na de laatste klap van een gevecht duurt het 10 tot 13 seconden voor de gastheer verder kan. Het scherm speelt dan de worp, de schade, de val en de overwinning af. Dat is tempo, geen fout; de knop zegt nu wat er gebeurt.

Zelf een sessie draaien: zie de README. Met `--film=1` maakt de test elke seconde een beeld van het grote scherm, met `--profiel` meet hij wat het scherm doet tijdens de eerste proefworp. Zo zijn de worp die verdween en het achterlopende scherm gevonden.
