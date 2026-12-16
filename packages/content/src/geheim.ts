import data from './generated/geheimen.json';

export type Geheim = { geheim: string; band: string; doel?: string; beloning?: string; onthoud?: string[] };

/** Alleen op de server gebruiken: geheim, band, doel en beloning van een held. */
export function getGeheim(heroId: string): Geheim | null {
  return (data as Record<string, Geheim>)[heroId] ?? null;
}
