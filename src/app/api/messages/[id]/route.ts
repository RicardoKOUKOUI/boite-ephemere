import { getOwnedMessage, markMessageSeen } from "@/lib/inbox";
import { frenchError, isUuid, json, rateLimit, storageFailure } from "@/lib/http";
import { ensureSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await ensureSession(request);
    if (!(await rateLimit(`read:${session.id}`, 60, 60_000))) {
      return frenchError("Trop de requêtes. Patientez un instant.", 429);
    }
    const { id } = await context.params;
    if (!isUuid(id)) return frenchError("Message introuvable.", 404);
    const message = await getOwnedMessage(session.id, id);
    if (!message) return frenchError("Message introuvable.", 404);
    await markMessageSeen(session.id, id);
    return json({ message: { ...message, seen: true } });
  } catch (error) {
    return storageFailure(error);
  }
}
