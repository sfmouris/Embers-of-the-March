import { createRoom } from '@/lib/server/rooms';

export const dynamic = 'force-dynamic';

export async function POST() {
  const code = await createRoom();
  return Response.json({ code });
}
