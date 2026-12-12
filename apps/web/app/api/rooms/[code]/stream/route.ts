import { mem } from '@/lib/server/memoryStore';
import { normCode } from '@/lib/server/rooms';
import type { CursorMsg, StateMsg } from '@/lib/shared/net';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Lokale modus: Server-Sent Events met elke nieuwe stand en cursor. */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normCode((await params).code);
  const { bus } = mem();
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(ctrl) {
      const send = (event: string, data: unknown) => {
        try {
          ctrl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          cleanup();
        }
      };
      const onState = (m: StateMsg) => send('state', m);
      const onCursor = (m: CursorMsg) => send('cursor', m);
      bus.on(`state:${code}`, onState);
      bus.on(`cursor:${code}`, onCursor);
      const ping = setInterval(() => send('ping', Date.now()), 15000);
      send('ping', Date.now());
      cleanup = () => {
        clearInterval(ping);
        bus.off(`state:${code}`, onState);
        bus.off(`cursor:${code}`, onCursor);
      };
      req.signal.addEventListener('abort', () => {
        cleanup();
        try { ctrl.close(); } catch {}
      });
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' },
  });
}
