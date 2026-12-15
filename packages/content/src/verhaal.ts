import data from './generated/verhaal.json';
import type { Verhaal } from './schema';

/**
 * Alleen op de server gebruiken: het draaiboek van avond 1 (data/avond-1).
 * Bevat geheime telefoonteksten per held, dus nooit in de telefoonbundel.
 */
export const verhaal = data as unknown as Verhaal;
