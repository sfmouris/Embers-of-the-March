# Embers of the March

Een tafelavontuur voor één avond: een beamer toont de kaart op tafel, vier telefoons zijn de helden. Geen spelleider; het spel vertelt, gooit voor de vijanden en bewaakt de regels (D&D 5e SRD 5.2.1, uitgekleed).

## Spelen op de laptop (geen accounts nodig)

```bash
pnpm install
pnpm --filter @embers/web build
pnpm --filter @embers/web start     # luistert op poort 3000, ook in het wifi-netwerk
```

1. Open `http://localhost:3000` op de laptop die aan de beamer hangt en kies **Nieuwe tafel**.
2. Druk op **F** voor volledig scherm.
3. Spelers scannen de QR-code. De code wijst naar het wifi-adres van de laptop, dus telefoons moeten op hetzelfde wifi zitten.
4. Wie als eerste een held kiest, is gastheer: die start het avontuur en heeft de regieknop (tandwiel).

Zo draait alles op één laptop, zonder internet behalve voor de lettertypen.

## Online (Vercel + Supabase)

Op Vercel draaien meerdere servers tegelijk; dan moet de stand in Supabase staan.

1. Maak een Supabase-project en draai `supabase/migrations/0001_rooms.sql` in de SQL-editor.
2. Zet in Vercel (project met root `apps/web`) deze omgevingsvariabelen:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (of `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)
   - `SUPABASE_SERVICE_ROLE_KEY` (of `SUPABASE_SECRET_KEY`), alleen voor de server
3. Zonder deze variabelen valt de app terug op de lokale modus en waarschuwt de lobby op Vercel.

## Hoe het in elkaar zit

| Map | Wat |
| --- | --- |
| `packages/rules-5e` | Dobbelstenen, aanvallen, reddingsworpen, afstand. Alleen regels. |
| `packages/content` | Helden, vaardigheden, monsters en scènes als YAML. `pnpm content` controleert alles (Zod plus boomcheck, ook: geen em-dash) en schrijft `src/generated/content.json`. |
| `packages/engine` | De regelmotor: één functie `applyCommand(stand, commando)` geeft een nieuwe stand en gebeurtenissen. Herhaalbare worpen via een seed. `pnpm --filter @embers/engine sim` speelt 300 gevechten na voor de balans. |
| `packages/speeltest` | Speelbots die hele avonden uitspelen, op de motor en in de browser. Zie Testen. |
| `apps/web` | Next.js: `/tafel/CODE` (beamer, PixiJS), `/speel/CODE` (telefoon), `/api` (commando's). |

De server beslist alles. Een telefoon stuurt een commando, de server rekent, slaat op met een versienummer en stuurt de nieuwe stand plus gebeurtenissen naar alle schermen (lokaal via Server-Sent Events, online via Supabase Realtime). De beamer speelt de gebeurtenissen af als animaties; telefoons wachten tot die klaar zijn.

### Nieuwe content

- Een effect heet `vfx` in de YAML en staat in `apps/web/components/tafel/pixi/vfx.ts`. Nieuwe naam: voeg een functie toe en een duur in `packages/engine/src/timing.ts`.
- Een kaart is een beeld plus een ASCII-raster van 30 x 17 vakken (1 vak = 1,5 m) met een legenda.

## Testen

```bash
pnpm --filter @embers/rules-5e test
pnpm --filter @embers/engine test
pnpm --filter @embers/content test   # controleert of de JSON bij de YAML past
```

### Speeltest: hele avonden laten spelen

`packages/speeltest` speelt de avond van begin tot eind, zonder mensen. Bedoeld om te zien hoe het spel aanvoelt: hoe lang wacht je op je beurt, wie komt aan het woord, waar loopt het vast.

```bash
pnpm --filter @embers/speeltest test            # rooktest: 20 avonden, moet altijd groen zijn
pnpm --filter @embers/speeltest potjes          # 100 avonden met speelbots, rapport in packages/speeltest/rapport
pnpm --filter @embers/speeltest potjes 500      # een ander aantal
```

De bots spelen op de publieke stand, zoals een telefoon die ziet. Er zijn vier soorten spelers (slim, beginner, haastig, voorzichtig) en elke groepsgrootte komt aan bod. Schermtijd komt uit `timing.ts` en is dus vast; lees- en denktijd zijn aannames. Zelfde nummer, zelfde potje: de worpen komen uit een seed.

Voor het echte scherm is er een tweede test die de app in een browser bedient: een groot scherm plus een telefoon per held, met echte tikken en vegen. Die maakt foto's, meet wachttijden en controleert onder meer of knoppen groot genoeg zijn en of tekst op het grote scherm leesbaar is.

```bash
pnpm --filter @embers/web build && (cd apps/web && npx next start -p 3100) &
pnpm --filter @embers/speeltest ui -- --helden=4 --scherm=tv --max=20
pnpm --filter @embers/speeltest ui -- --helden=3 --start=scene:sterrentoren --max=8   # meteen naar het raadsel
pnpm --filter @embers/speeltest ui -- --solo --snel --max=10                          # vier helden op één telefoon
```

De browsertest gebruikt Playwright met Chromium. Staat die browser nog niet op je machine: `pnpm --filter @embers/speeltest exec playwright install chromium`. Een hele avond met vier helden duurt in de browser ongeveer een half uur.

Wat de eerste ronde opleverde en wat er daarna is aangepast, staat in `docs/speeltest/verslag.md`.

## Bronnen

Regels: System Reference Document 5.2.1 van Wizards of the Coast, onder CC-BY-4.0. Verhaal, namen en beelden zijn eigen werk.
