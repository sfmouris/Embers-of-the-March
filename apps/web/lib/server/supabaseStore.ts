import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { GameState } from '@embers/engine';
import { MAX_BEWAARD, samenvatting, type RoomStore } from './store';
import { fetchMetLimiet } from './fetchTijd';

/**
 * Stand in Supabase Postgres (tabel rooms, jsonb + versienummer) en uitzenden via Supabase Realtime.
 * De service-sleutel blijft op de server; schermen luisteren met de publieke sleutel.
 */
export function supabaseStore(env: { url: string; service: string }): RoomStore {
  const db: SupabaseClient = createClient(env.url, env.service, {
    auth: { persistSession: false },
    global: { fetch: fetchMetLimiet() },
  });
  return {
    mode: 'supabase',
    async load(code) {
      const { data, error } = await db.from('rooms').select('state').eq('code', code).maybeSingle();
      if (error) throw new Error(`Supabase: ${error.message}`);
      return (data?.state as GameState) ?? null;
    },
    async create(state) {
      const { error } = await db.from('rooms').insert({ code: state.code, version: state.version, state });
      if (error?.code === '23505') return false;
      if (error) throw new Error(`Supabase: ${error.message}`);
      return true;
    },
    async save(state, expected) {
      const { data, error } = await db
        .from('rooms')
        .update({ state, version: state.version, updated_at: new Date().toISOString() })
        .eq('code', state.code)
        .eq('version', expected)
        .select('code');
      if (error) throw new Error(`Supabase: ${error.message}`);
      return (data?.length ?? 0) > 0;
    },
    async publish(code, msg) {
      await db.channel(`room:${code}`).httpSend('state', msg);
    },
    async publishCursor(code, msg) {
      await db.channel(`room:${code}`).httpSend('cursor', msg);
    },
    async findByKoppel(koppel) {
      const { data, error } = await db
        .from('rooms')
        .select('code')
        .eq('state->secret->>koppel', koppel)
        // updated_at: een opgeslagen avond kan dagen oud zijn en toch net hervat.
        .gt('updated_at', new Date(Date.now() - 6 * 3600_000).toISOString())
        .order('updated_at', { ascending: false })
        .limit(1);
      if (error) throw new Error(`Supabase: ${error.message}`);
      return data?.[0]?.code ?? null;
    },
    async listBewaard(owner) {
      // Alleen de velden voor de lijst, niet de hele stand.
      let q = db
        .from('rooms')
        .select('code, updated_at, sceneId:state->>sceneId, phase:state->>phase, round:state->round, players:state->players, gestopt:state->gestopt')
        .eq('state->>bewaard', 'true')
        .eq('state->>gestopt', 'true');
      if (owner) q = q.eq('state->>owner', owner);
      const { data, error } = await q.order('updated_at', { ascending: false }).limit(MAX_BEWAARD);
      if (error) throw new Error(`Supabase: ${error.message}`);
      return (data ?? []).map(r => samenvatting(r as never, r.updated_at as string));
    },
  };
}
