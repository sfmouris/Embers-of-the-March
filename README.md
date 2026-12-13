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

## Bronnen

Regels: System Reference Document 5.2.1 van Wizards of the Coast, onder CC-BY-4.0. Verhaal, namen en beelden zijn eigen werk.
