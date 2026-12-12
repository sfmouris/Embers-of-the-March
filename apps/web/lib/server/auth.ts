import { createClient } from '@supabase/supabase-js';
import { supabaseEnv } from './store';

export interface Speler {
  id: string;
  naam: string;
}

/** Accounts staan aan zodra Supabase is ingesteld. Lokaal (zonder Supabase) speelt iedereen zonder account. */
export const accountsAan = () => !!supabaseEnv();

/** Leest de ingelogde speler uit de Authorization-header. Null als er niemand is ingelogd. */
export async function spelerUit(req: Request): Promise<Speler | null> {
  const env = supabaseEnv();
  if (!env) return null;
  const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!jwt) return null;
  const sb = createClient(env.url, env.anon, { auth: { persistSession: false, autoRefreshToken: false } });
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
