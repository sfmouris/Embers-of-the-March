import { createRoom, normKoppel } from '@/lib/server/rooms';
import { accountsAan, betaCodeKlopt, NIET_INGELOGD, spelerUit } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

/** Nieuwe tafel. Met accounts maakt de ingelogde partyleider hem aan en wordt die gastheer. */
export async function POST(req: Request) {
  if (!betaCodeKlopt(req)) return Response.json({ error: 'Die toegangscode klopt niet.' }, { status: 403 });
  let owner: string | undefined;
  if (accountsAan()) {
    const speler = await spelerUit(req);
    if (!speler) return NIET_INGELOGD();
    owner = speler.id;
  }
  // Weergave: beamer op tafel (standaard) of tv. Komt mee als ?scherm=tv.
  const q = new URL(req.url).searchParams;
  const scherm = q.get('scherm') === 'tv' ? 'tv' : 'tafel';
  // Gemaakt vanaf de telefoon voor een wachtend groot scherm (/scherm).
  const koppel = normKoppel(q.get('koppel'));
  const code = await createRoom(owner, scherm, koppel ?? undefined);
  return Response.json({ code });
}
