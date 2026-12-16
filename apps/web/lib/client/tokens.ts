/** Beeld per held, monster of npc (defId). Klein = op de kaart, groot = portret in een lijst. */
export const TOKEN_TEX: Record<string, string> = {
  bram: '/tokens/bram.webp',
  mus: '/tokens/mus.webp',
  gerda: '/tokens/gerda.webp',
  aelwen: '/tokens/aelwen.webp',
  huurling: '/tokens/huurling.webp',
  huurling_devos: '/tokens/huurling.webp',
  kleerkast: '/tokens/kleerkast.webp',
  kaarsknecht: '/tokens/kaarsknecht.webp',
  devos: '/tokens/devos.webp',
  // Avond 1 na de taverne
  roet: '/tokens/roet.webp',
  bezield_harnas: '/tokens/bezield_harnas.webp',
  skelet: '/tokens/skelet.webp',
  skelet_schutter: '/tokens/skelet.webp',
  ghoul: '/tokens/ghoul.webp',
  schaduw: '/tokens/schaduw.webp',
  magma_mefiet: '/tokens/magma_mefiet.webp',
  kaarsdrager: '/tokens/kaarsdrager.webp',
  asflard: '/tokens/asflard.webp',
  ysolde: '/tokens/ysolde.webp',
  joost: '/tokens/joost.webp',
};

/** Groot portret als dat er is, anders null (dan tekent de lijst een letter). */
export function portretVoor(defId: string): string | null {
  if (defId === 'devos') return '/portret/vos.webp';
  if (defId === 'roet' || defId === 'ysolde') return `/portret/${defId}.webp`;
  if (defId === 'huurling' || defId === 'huurling_devos') return '/portret/huurling.webp';
  const klein = TOKEN_TEX[defId];
  return klein ? klein.replace(/\.webp$/, '-groot.webp') : null;
}

/** Portret per sprekend personage (id uit personages.yaml). Helden gebruiken hun eigen groot token. */
const PORTRET: Record<string, string> = {
  aldert: '/portret/aldert.webp',
  grete: '/portret/grete.webp',
  wouter: '/portret/wouter.webp',
  anselm: '/portret/anselm.webp',
  corvijn: '/portret/corvijn.webp',
  menigte: '/portret/menigte.webp',
  joost: '/portret/joost.webp',
  roet: '/portret/roet.webp',
  ysolde: '/portret/ysolde.webp',
  vos: '/portret/vos.webp',
  huurling: '/portret/huurling.webp',
};
const HELDEN = ['bram', 'mus', 'gerda', 'aelwen'];

/** Namen die in gevechtsteksten staan (zonder id) */
const NAAM_ID: Record<string, string> = { 'The Fox': 'vos', 'Henrik Soot': 'roet', 'Ysolde Chandler': 'ysolde', 'Guild Sellsword': 'huurling' };

export function portretSpreker(wie?: string, naam?: string): string | null {
  const id = wie ?? (naam ? NAAM_ID[naam] : undefined);
  if (!id) return null;
  if (HELDEN.includes(id)) return `/tokens/${id}-groot.webp`;
  return PORTRET[id] ?? null;
}
