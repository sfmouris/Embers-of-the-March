import { getStore } from '@/lib/server/store';
import { normKoppel } from '@/lib/server/rooms';

export const dynamic = 'force-dynamic';

/** Het grote scherm vraagt of de gastheer al een tafel heeft gemaakt. */
export async function GET(_req: Request, { params }: { params: Promise<{ koppel: string }> }) {
  const koppel = normKoppel((await params).koppel);
  if (!koppel) return Response.json({ error: 'Ongeldige koppeling.' }, { status: 400 });
  const code = await getStore().findByKoppel(koppel);
  return Response.json({ code }, { headers: { 'cache-control': 'no-store' } });
}
