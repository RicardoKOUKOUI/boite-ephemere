import { isUserRole } from "@/lib/access";
import { resetAdminUserInbox, updateAdminUser } from "@/lib/admin";
import { frenchError, isUuid, json, storageFailure } from "@/lib/http";
import { requireAdminSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAdminSession();
    const { id } = await context.params;
    if (!isUuid(id)) return frenchError("Compte introuvable.", 404);

    let body: { role?: string; plan?: string; disabled?: boolean; reset?: boolean };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return frenchError("Requête invalide.", 400);
    }

    if (body.reset) {
      const ok = await resetAdminUserInbox(id);
      if (!ok) return frenchError("Compte introuvable.", 404);
    }

    const role = body.role;
    const plan = body.plan;
    if (role && !isUserRole(role)) return frenchError("Rôle invalide.", 400);
    if (plan && plan !== "free" && plan !== "pro") return frenchError("Offre invalide.", 400);

    try {
      const user = await updateAdminUser(session.user_id, id, {
        role: role && isUserRole(role) ? role : undefined,
        plan: plan === "free" || plan === "pro" ? plan : undefined,
        disabled: typeof body.disabled === "boolean" ? body.disabled : undefined,
      });
      if (!user) return frenchError("Compte introuvable.", 404);
      return json({ user });
    } catch (error) {
      if (error instanceof Error && error.message === "SELF_LOCK") {
        return frenchError("Vous ne pouvez pas retirer votre propre accès administrateur.", 400);
      }
      throw error;
    }
  } catch (error) {
    return storageFailure(error);
  }
}
