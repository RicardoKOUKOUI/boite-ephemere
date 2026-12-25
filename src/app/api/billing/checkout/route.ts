import { findUserById } from "@/lib/auth";
import { createCheckout, fedapayConfigured } from "@/lib/billing";
import { frenchError, json, rateLimit, storageFailure } from "@/lib/http";
import { isProPlanId } from "@/lib/plans";
import { requireUserSession } from "@/lib/session";
import { appOrigin } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await requireUserSession();
    if (!(await rateLimit(`checkout:${session.user_id}`, 8, 60_000))) {
      return frenchError("Trop de tentatives. Patientez un instant.", 429);
    }
    if (!fedapayConfigured()) {
      return frenchError(
        "Le paiement n'est pas encore configuré. Ajoutez la clé FedaPay pour encaisser.",
        503,
      );
    }

    let body: { plan?: string };
    try {
      body = (await request.json()) as { plan?: string };
    } catch {
      return frenchError("Requête invalide.", 400);
    }
    const plan = body.plan ?? "";
    if (!isProPlanId(plan)) return frenchError("Choisissez une formule Pro.", 400);

    const user = await findUserById(session.user_id);
    if (!user) return frenchError("Connectez-vous pour continuer.", 401);

    const checkout = await createCheckout({
      userId: user.id,
      sessionId: session.id,
      email: user.email,
      name: user.name,
      plan,
      origin: appOrigin(request),
    });
    return json(checkout);
  } catch (error) {
    if (error instanceof Error && error.message === "PAYMENT_NOT_CONFIGURED") {
      return frenchError(
        "Le paiement n'est pas encore configuré. Ajoutez la clé FedaPay pour encaisser.",
        503,
      );
    }
    console.error("checkout_failed", error instanceof Error ? error.message : "unknown");
    return storageFailure(error);
  }
}
