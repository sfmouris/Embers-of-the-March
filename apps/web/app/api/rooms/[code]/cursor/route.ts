import type { KanaalMsg } from '@/lib/shared/net';
import { getStore } from '@/lib/server/store';
import { normCode } from '@/lib/server/rooms';

export const dynamic = 'force-dynamic';
// Een haperende database mag een functie niet 300 seconden vasthouden.
export const maxDuration = 60;

/** Lokale modus: touchpad-cursor doorgeven aan de beamer. In Supabase-modus gaat dit rechtstreeks via Realtime. */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const msg = (await req.json()) as KanaalMsg;
  await getStore().publishCursor(normCode(code), msg);
  return new Response(null, { status: 204 });
}
