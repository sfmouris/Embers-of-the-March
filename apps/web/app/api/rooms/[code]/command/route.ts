import type { Command } from '@embers/engine';
import { runCommand } from '@/lib/server/rooms';
import { accountsAan, NIET_INGELOGD, spelerUit, tokenHoortBij } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';
// Een haperende database mag een functie niet 300 seconden vasthouden.
export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let cmd: Command;
  try {
    cmd = (await req.json()) as Command;
  } catch {
    return Response.json({ error: 'Ongeldig verzoek.' }, { status: 400 });
  }
  if (accountsAan()) {
    const speler = await spelerUit(req);
    if (!speler) return NIET_INGELOGD();
    if (!tokenHoortBij((cmd as { token?: unknown }).token, speler)) return Response.json({ error: 'Dit is niet jouw held.' }, { status: 403 });
    if (cmd.t === 'join') cmd = { ...cmd, name: speler.naam, token: `${speler.id}:${cmd.heroId}` };
  }
  const res = await runCommand(code, cmd);
  if (!res.ok) return Response.json({ error: res.error }, { status: res.status });
  return Response.json(res.msg);
}
