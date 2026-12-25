import { sql } from "@/lib/db";
import { deliverFakeMessage, fakeProviderEnabled } from "@/lib/email/fake";
import { frenchError, json, storageFailure } from "@/lib/http";
import { requireUserSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!fakeProviderEnabled() || process.env.ALLOW_FAKE_DELIVERY !== "1") {
    return frenchError("Introuvable.", 404);
  }

  try {
    const session = await requireUserSession();
    let body: {
      mailboxId?: string;
      subject?: string;
      text?: string;
      html?: string;
      fromAddress?: string;
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return frenchError("Requête invalide.", 400);
    }

    const mailboxId = body.mailboxId ?? "";
    const rows = await sql<{ address: string }>(
      "select address from mailboxes where id = $1 and session_id = $2",
      [mailboxId, session.id],
    );
    if (!rows[0]) return frenchError("Adresse introuvable.", 404);

    const id = await deliverFakeMessage({
      address: rows[0].address,
      subject: body.subject?.slice(0, 180) || "Message de test",
      text: body.text?.slice(0, 4000) || "Ceci est un message de test.",
      html: body.html?.slice(0, 8000),
      fromAddress: body.fromAddress,
    });
    return json({ ok: true, id });
  } catch (error) {
    return storageFailure(error);
  }
}
