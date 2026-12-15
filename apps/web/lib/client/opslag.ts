'use client';
/**
 * localStorage met een eigen vak per proeftelefoon. Op /proef draaien vier telefoons als iframes
 * in hetzelfde venster; met ?proef=2 krijgt elke telefoon zijn eigen sleutels (held, token, naam).
 */
function voorvoegsel(): string {
  if (typeof location === 'undefined') return '';
  const p = new URLSearchParams(location.search).get('proef');
  return p && /^[1-4]$/.test(p) ? `proef${p}:` : '';
}

export const opslag = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(voorvoegsel() + k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(voorvoegsel() + k, v);
    } catch {
      /* geen opslag: dan maar niet bewaren */
    }
  },
};
