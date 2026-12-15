'use client';
import { useEffect, useState } from 'react';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { getInfo } from './useRoom';
import type { InfoMsg } from '../shared/net';

let client: SupabaseClient | null = null;
let current: Session | null = null;

/** Supabase-client voor inloggen. Null als accounts uit staan (lokaal spelen). */
export async function authClient(): Promise<SupabaseClient | null> {
  const info = await getInfo();
  if (!info.accounts || !info.supabaseUrl || !info.supabaseKey) return null;
  if (!client) {
    client = createClient(info.supabaseUrl, info.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    const { data } = await client.auth.getSession();
    current = data.session;
    client.auth.onAuthStateChange((_e, s) => (current = s));
  }
  return client;
}

/** Header voor API-verzoeken. Leeg als niemand is ingelogd of accounts uit staan. */
export async function authHeader(): Promise<Record<string, string>> {
  const sb = await authClient();
  if (!sb) return {};
  const { data } = await sb.auth.getSession();
  current = data.session;
  return current ? { authorization: `Bearer ${current.access_token}` } : {};
}

export interface Account {
  /** Gesloten beta: tafel maken vraagt een toegangscode */
  beta: boolean;
  /** Nog aan het laden */
  laden: boolean;
  /** Accounts staan aan op deze server */
  aan: boolean;
  session: Session | null;
  naam: string;
  info: InfoMsg | null;
}

export function useAccount(): Account & { uitloggen: () => Promise<void> } {
  const [st, setSt] = useState<Account>({ laden: true, beta: false, aan: false, session: null, naam: '', info: null });
  useEffect(() => {
    let off = () => {};
    (async () => {
      const info = await getInfo();
      const sb = await authClient();
      if (!sb) return setSt({ laden: false, beta: info.beta, aan: false, session: null, naam: '', info });
      const set = (s: Session | null) => setSt({ laden: false, beta: info.beta, aan: true, session: s, naam: (s?.user.user_metadata?.naam as string) ?? '', info });
      const { data } = await sb.auth.getSession();
      set(data.session);
      const sub = sb.auth.onAuthStateChange((_e, s) => set(s));
      off = () => sub.data.subscription.unsubscribe();
    })();
    return () => off();
  }, []);
  const uitloggen = async () => {
    const sb = await authClient();
    await sb?.auth.signOut();
  };
  return { ...st, uitloggen };
}
