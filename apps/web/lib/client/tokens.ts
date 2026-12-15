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
};

/** Groot portret als dat er is, anders null (dan tekent de lijst een letter). */
export function portretVoor(defId: string): string | null {
  const klein = TOKEN_TEX[defId];
  return klein ? klein.replace(/\.webp$/, '-groot.webp') : null;
}
