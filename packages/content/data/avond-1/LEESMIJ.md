# Draaiboek avond 1: De Nacht van de Doofpot

Alle verhaalinhoud voor avond 1. Schema: `packages/content/src/verhaal-schema.ts`.
Leesbare versie: `docs/draaiboek-avond-1.md` (maak opnieuw met `scripts/maak-leesversie.ts`).

| Map | Inhoud |
|---|---|
| `uitleg/` | Start met QR, held kiezen, oefenen met lopen, d20-veeg, kaarten, beurten en stemmen |
| `scenes/` | Lobby, proloog, taverne, stad, drie wijken, kapel, riool, grot, eindstemming, afsluiting |
| `gesprekken/` | Gespreksbomen met keuzes en proeven |
| `gevechten/` | Gevecht-opzet: vijanden, gedrag, terrein, gebeurtenissen, kreten, winst en verlies |
| `monsters/` | Vijanden die niet in `data/monsters` staan (SRD 5.2.1) |
| `helden/` | Telefoonteksten per held: intro, band, geheim, kaarten met uitleg |
| `eindes/` | Drie eindes met slotbeeld en laatste scherm per held |
| `personages.yaml` | Namen, rollen en stemregie |
| `vlaggen.yaml` | Elke vlag met betekenis |

## Afspraken voor de motor

- Een scène loopt zijn `stappen` van boven naar beneden. Na `einde:` volgt de scène `afsluiting`.
- `telefoon:` toont tekst alleen op die telefoon(s); `vertel:` gaat naar beamer en stem.
- Gesprekken: knoop `einde` sluit het gesprek. Antwoorden kiest de aanvoerder; anderen sturen voorstellen.
- Gevechten: het `id` is gelijk aan de scene-id in het formaat van de regelmotor (`data/scenes`). `taverne` bestaat al; de rest zet de motor om vanuit deze opzet.
- `{naam:hond}` en `{naam:groepsnaam}` vult de motor in met wat de spelers kozen bij `benoem`.
- Nachtklok: start 23:40, middernacht bij de opdracht, zonsopgang 06:00. `tijd:` telt minuten op.

## Controle

```
npx tsx packages/content/scripts/controleer-verhaal.ts
```

Controleert schema, verwijzingen, doodlopende gesprekken, vlaggen die gelezen maar nooit gezet worden, en of elke scène bereikbaar is.
