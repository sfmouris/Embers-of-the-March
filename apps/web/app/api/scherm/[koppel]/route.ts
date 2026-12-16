import { getStore } from '@/lib/server/store';
import { normKoppel } from '@/lib/server/rooms';

export const dynamic = 'force-dynamic';
// Een haperende database mag een functie niet 300 seconden vasthouden.
export const maxDuration = 60;

/** Het grote scherm vraagt of de gastheer al een tafel heeft gemaakt. */
export async function GET(_req: Request, { params }: { params: Promise<{ koppel: string }> }) {
  const koppel = normKoppel((await params).koppel);
  if (!koppel) return Response.json({ error: 'Ongeldige koppeling.' }, { status: 400 });
  const code = await getStore().findByKoppel(koppel);
  return Response.json({ code }, { headers: { 'cache-control': 'no-store' } });
}
