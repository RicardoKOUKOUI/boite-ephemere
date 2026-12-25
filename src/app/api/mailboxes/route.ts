import { createMailboxForSession, getAppState } from "@/lib/inbox";
import { frenchError, json, rateLimit, storageFailure } from "@/lib/http";
import { clientIp, requireUserSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await requireUserSession();
    if (!(await rateLimit(`create:${session.id}`, 8, 60_000))) {
      return frenchError("Trop de tentatives. Patientez un instant.", 429);
    }

    const result = await createMailboxForSession(session.id, clientIp(request));
    if ("error" in result) {
      return frenchError(result.error, result.status, {
        upgrade: result.upgrade ?? false,
      });
    }
    const state = await getAppState(session.id, result.mailbox.id);
    return json({ mailbox: result.mailbox, state }, 201);
  } catch (error) {
    if (error instanceof Error && error.message.includes("DATABASE_URL")) {
      return storageFailure(error);
    }
    console.error("mailbox_create_failed", error instanceof Error ? error.message : "unknown");
    return frenchError(
      "La création de l'adresse temporaire a échoué. Réessayez dans un instant.",
      502,
    );
  }
}
