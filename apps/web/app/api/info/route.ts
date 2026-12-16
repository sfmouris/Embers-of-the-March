import { networkInterfaces } from 'node:os';
import { getStore, supabaseEnv } from '@/lib/server/store';
import { accountsAan, betaCode } from '@/lib/server/auth';
import type { InfoMsg } from '@/lib/shared/net';

export const dynamic = 'force-dynamic';
// Een haperende database mag een functie niet 300 seconden vasthouden.
export const maxDuration = 60;

function lanIp(): string | null {
  for (const list of Object.values(networkInterfaces())) {
    for (const n of list ?? []) {
      if (n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254')) return n.address;
    }
  }
  return null;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? url.host;
  const proto = req.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '');
  let joinOrigin = `${proto}://${host}`;
  const [hostname, port] = host.split(':');
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    const ip = lanIp();
    if (ip) joinOrigin = `${proto}://${ip}${port ? `:${port}` : ''}`;
  }
  const store = getStore();
  const env = supabaseEnv();
  const info: InfoMsg = {
    mode: store.mode,
    joinOrigin,
    supabaseUrl: env?.url,
    supabaseKey: env?.anon,
    accounts: accountsAan(),
    beta: !!betaCode(),
    warning: process.env.VERCEL && !env ? 'Supabase is nog niet ingesteld. Op Vercel werkt het spel pas met Supabase.' : undefined,
  };
  return Response.json(info, { headers: { 'cache-control': 'no-store' } });
}
