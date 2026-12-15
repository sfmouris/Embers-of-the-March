import { getStore } from '@/lib/server/store';
import { accountsAan, betaCodeKlopt, NIET_INGELOGD, spelerUit } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

/**
 * Opgeslagen avonden voor "Verder spelen". In de beta: wie de toegangscode kent, ziet ze.
 * Met accounts: alleen de avonden die je zelf maakte.
 */
export async function GET(req: Request) {
  if (!betaCodeKlopt(req)) return Response.json({ error: 'Die toegangscode klopt niet.' }, { status: 403 });
  let owner: string | undefined;
  if (accountsAan()) {
    const speler = await spelerUit(req);
    if (!speler) return NIET_INGELOGD();
    owner = speler.id;
  }
  const avonden = await getStore().listBewaard(owner);
  return Response.json({ avonden }, { headers: { 'cache-control': 'no-store' } });
}
