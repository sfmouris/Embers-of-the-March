import { ongelezen, publicState, type GameState } from '@embers/engine';
import { MAX_PUBLIC_EVENTS, type BewaardeAvond, type CursorMsg, type PublicState, type StateMsg } from '../shared/net';
import { memoryStore } from './memoryStore';
import { supabaseStore } from './supabaseStore';

export interface RoomStore {
  mode: 'lokaal' | 'supabase';
  load(code: string): Promise<GameState | null>;
  create(state: GameState): Promise<boolean>;
  /** Slaat op als de versie in de database nog `expected` is. */
  save(state: GameState, expected: number): Promise<boolean>;
  publish(code: string, msg: StateMsg): Promise<void>;
  publishCursor(code: string, msg: CursorMsg): Promise<void>;
  /** Tafelcode die bij een wachtend groot scherm hoort, of null. */
  findByKoppel(koppel: string): Promise<string | null>;
  /** Opgeslagen avonden, nieuwste eerst. Met `owner` alleen die van dat account. */
  listBewaard(owner?: string): Promise<BewaardeAvond[]>;
}

/** Samenvatting voor de lijst "Verder spelen". */
export function samenvatting(s: Pick<GameState, 'code' | 'sceneId' | 'phase' | 'round' | 'players' | 'gestopt'>, op: string): BewaardeAvond {
  return {
    code: s.code,
    sceneId: s.sceneId,
    phase: s.phase,
    round: s.round ?? 0,
    helden: (s.players ?? []).map(p => ({ heroId: p.heroId, name: p.name })),
    op,
    gestopt: !!s.gestopt,
  };
}

export const MAX_BEWAARD = 12;

export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  return url && anon && service ? { url, anon, service } : null;
}

let store: RoomStore | null = null;
export function getStore(): RoomStore {
  if (!store) {
    const env = supabaseEnv();
    store = env ? supabaseStore(env) : memoryStore();
  }
  return store;
}

export function toPublic(state: GameState): PublicState {
  const p = publicState(state);
  // De laatste gebeurtenissen, plus alle verteltekst die nog op "Verder" wacht.
  const laatste = p.events.slice(-MAX_PUBLIC_EVENTS);
  const eerder = ongelezen(state).filter(e => e.seq < (laatste[0]?.seq ?? Infinity));
  return { ...p, events: [...eerder, ...laatste] };
}
