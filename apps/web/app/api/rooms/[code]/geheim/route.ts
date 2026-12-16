import { getGeheim } from '@embers/content/geheim';
import { getStore } from '@/lib/server/store';
import { normCode } from '@/lib/server/rooms';
import { accountsAan, NIET_INGELOGD, spelerUit, tokenHoortBij } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';
// Een haperende database mag een functie niet 300 seconden vasthouden.
export const maxDuration = 60;

/** Geeft alleen het geheim van de held die bij dit token hoort. */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { token } = (await req.json().catch(() => ({}))) as { token?: string };
  if (accountsAan()) {
    const speler = await spelerUit(req);
    if (!speler) return NIET_INGELOGD();
    if (!tokenHoortBij(token, speler)) return Response.json({ error: 'Dit is niet jouw held.' }, { status: 403 });
  }
  const s = await getStore().load(normCode(code));
  if (!s) return Response.json({ error: 'Deze tafel bestaat niet (meer).' }, { status: 404 });
  const heroId = token ? s.secret.tokens[token] : undefined;
  const g = heroId ? getGeheim(heroId) : null;
  if (!g) return Response.json({ error: 'Kies eerst een held.' }, { status: 403 });
  return Response.json(g, { headers: { 'cache-control': 'no-store' } });
}
