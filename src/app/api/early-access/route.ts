import { getAppState, reserveEarlyAccess } from "@/lib/inbox";
import { frenchError, json, rateLimit, storageFailure } from "@/lib/http";
import { requireUserSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PLANS = new Set(["pro-mensuel", "pro-annuel"]);

export async function POST(request: Request) {
  try {
    const session = await requireUserSession();
    if (!(await rateLimit(`early:${session.id}`, 6, 60_000))) {
      return frenchError("Trop de tentatives. Patientez un instant.", 429);
    }

    let body: { email?: string; plan?: string };
    try {
      body = (await request.json()) as { email?: string; plan?: string };
    } catch {
      return frenchError("Requête invalide.", 400);
    }

    const email = body.email?.trim().toLowerCase() ?? "";
    const plan = body.plan ?? "";
    if (!EMAIL_RE.test(email) || email.length > 180) {
      return frenchError("Indiquez une adresse e-mail valide pour être prévenu.", 400);
    }
    if (!PLANS.has(plan)) {
      return frenchError("Choisissez une formule Pro.", 400);
    }

    await reserveEarlyAccess(session.id, email, plan);
    return json({
      ok: true,
      message:
        "C'est noté. Nous vous préviendrons dès l'ouverture des paiements Pro. Aucune carte n'a été demandée.",
      state: await getAppState(session.id),
    });
  } catch (error) {
    return storageFailure(error);
  }
}
