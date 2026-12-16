import { normKoppel, resumeRoom } from '@/lib/server/rooms';
import { accountsAan, betaCodeKlopt, NIET_INGELOGD, spelerUit } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';
// Een haperende database mag een functie niet 300 seconden vasthouden.
export const maxDuration = 60;

/** Opgeslagen avond weer openen. Geeft de tafelcode en een gastheersleutel terug. */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!betaCodeKlopt(req)) return Response.json({ error: 'Die toegangscode klopt niet.' }, { status: 403 });
  let owner: string | undefined;
  if (accountsAan()) {
    const speler = await spelerUit(req);
    if (!speler) return NIET_INGELOGD();
    owner = speler.id;
  }
  const q = new URL(req.url).searchParams;
  const s = q.get('scherm');
  const res = await resumeRoom((await params).code, {
    scherm: s === 'tv' || s === 'tafel' ? s : undefined,
    koppel: normKoppel(q.get('koppel')) ?? undefined,
    owner,
  });
  if (!res.ok) return Response.json({ error: res.error }, { status: res.status });
  return Response.json({ code: res.code, gastheer: res.gastheer });
}
