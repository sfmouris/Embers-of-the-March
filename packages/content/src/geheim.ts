import data from './generated/geheimen.json';

/** Alleen op de server gebruiken: geheim doel en band van een held. */
export function getGeheim(heroId: string): { geheim: string; band: string } | null {
  return (data as Record<string, { geheim: string; band: string }>)[heroId] ?? null;
}
