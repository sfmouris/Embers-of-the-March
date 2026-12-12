import type { Command } from '@embers/engine';
import { runCommand } from '@/lib/server/rooms';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let cmd: Command;
  try {
    cmd = (await req.json()) as Command;
  } catch {
    return Response.json({ error: 'Ongeldig verzoek.' }, { status: 400 });
  }
  const res = await runCommand(code, cmd);
  if (!res.ok) return Response.json({ error: res.error }, { status: res.status });
  return Response.json(res.msg);
}
