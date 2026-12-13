/** Mulberry32: klein, snel en herhaalbaar. De stand zit in de spelstand, zodat elke worp na te spelen is. */
export function makeRand(holder: { rng: number }): () => number {
  return () => {
    let t = (holder.rng = (holder.rng + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
