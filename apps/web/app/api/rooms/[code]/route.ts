import { getRoom } from '@/lib/server/rooms';

export const dynamic = 'force-dynamic';
// Een haperende database mag een functie niet 300 seconden vasthouden.
export const maxDuration = 60;

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const msg = await getRoom(code);
  if (!msg) return Response.json({ error: 'Deze tafel bestaat niet (meer).' }, { status: 404 });
  return Response.json(msg, { headers: { 'cache-control': 'no-store' } });
}
