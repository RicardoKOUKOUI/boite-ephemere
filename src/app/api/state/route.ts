import { getAppState, syncSessionInbox } from "@/lib/inbox";
import { frenchError, isUuid, json, rateLimit, storageFailure } from "@/lib/http";
import { requireUserSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await requireUserSession();
    if (!(await rateLimit(`state:${session.id}`, 40, 60_000))) {
      return frenchError("Trop de requêtes. Patientez un instant.", 429);
    }

    const url = new URL(request.url);
    const mailboxId = url.searchParams.get("mailboxId");
    if (mailboxId && !isUuid(mailboxId)) {
      return frenchError("Adresse introuvable.", 400);
    }

    const sync = url.searchParams.get("sync") === "1";
    if (sync) {
      try {
        await syncSessionInbox(session.id);
      } catch {
        return frenchError(
          "Impossible d'actualiser la boîte pour le moment. Réessayez dans quelques secondes.",
          502,
        );
      }
    }

    return json(await getAppState(session.id, mailboxId));
  } catch (error) {
    return storageFailure(error);
  }
}
