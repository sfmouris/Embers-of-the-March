import { createClient } from '@supabase/supabase-js';
import { supabaseEnv } from './store';
import { fetchMetLimiet } from './fetchTijd';

export interface Speler {
  id: string;
  naam: string;
}

/**
 * Gesloten beta: met BETA_CODE gezet kan alleen wie die code kent een tafel maken,
 * en doen spelers mee zonder account. Dan staan de mail-accounts uit.
 */
export const betaCode = () => process.env.BETA_CODE?.trim() || null;

/** Accounts staan aan zodra Supabase is ingesteld en er geen betacode is. Lokaal speelt iedereen zonder account. */
export const accountsAan = () => !!supabaseEnv() && !betaCode();

/** Klopt de betacode in het verzoek? Hoofdletters en spaties maken niet uit. */
export function betaCodeKlopt(req: Request): boolean {
  const echt = betaCode();
  if (!echt) return true;
  const norm = (x: string) => x.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const a = norm(req.headers.get('x-beta-code') ?? ''), b = norm(echt);
  if (!b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Leest de ingelogde speler uit de Authorization-header. Null als er niemand is ingelogd. */
export async function spelerUit(req: Request): Promise<Speler | null> {
  const env = supabaseEnv();
  if (!env) return null;
  const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!jwt) return null;
  const sb = createClient(env.url, env.anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    // Zelfde tijdslimiet als de database: een haperende inlogcontrole mag geen zet laten hangen.
    global: { fetch: fetchMetLimiet() },
  });
  const { data, error } = await sb.auth.getUser(jwt);
  if (error || !data.user) return null;
  const meta = data.user.user_metadata ?? {};
  const naam = typeof meta.naam === 'string' && meta.naam.trim() ? meta.naam.trim() : (data.user.email ?? '').split('@')[0];
  return { id: data.user.id, naam: naam.slice(0, 20) };
}

/** Met accounts moet elk token "<account-id>:<held>" zijn, zodat niemand een andere speler kan nadoen. */
export function tokenHoortBij(token: unknown, speler: Speler): boolean {
  return typeof token === 'string' && token.startsWith(`${speler.id}:`);
}

export const NIET_INGELOGD = () => Response.json({ error: 'Log eerst in.' }, { status: 401 });
