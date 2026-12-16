import data from './generated/content.json';
import type { Content, Held, Monster, Scene, Vaardigheid } from './schema';

export * from './schema';

/** Alle content, gecontroleerd bij het bouwen (pnpm content). */
export const content = data as unknown as Omit<Content, 'helden' | 'verhaal'> & { helden: PubliekeHeld[] };

/** Held zonder geheim en band: die haalt de server los op (@embers/content/geheim). */
export type PubliekeHeld = Omit<Held, 'geheim' | 'band' | 'doel' | 'beloning' | 'onthoud'>;

export function getHeld(id: string): PubliekeHeld {
  const h = content.helden.find(x => x.id === id);
  if (!h) throw new Error(`Onbekende held ${id}`);
  return h;
}
export function getMonster(id: string): Monster {
  const m = content.monsters.find(x => x.id === id);
  if (!m) throw new Error(`Onbekend monster ${id}`);
  return m;
}
export function getVaardigheid(id: string): Vaardigheid {
  const v = content.vaardigheden.find(x => x.id === id);
  if (!v) throw new Error(`Onbekende vaardigheid ${id}`);
  return v;
}
export function getScene(id: string): Scene {
  const s = content.scenes.find(x => x.id === id);
  if (!s) throw new Error(`Onbekende scene ${id}`);
  return s;
}
