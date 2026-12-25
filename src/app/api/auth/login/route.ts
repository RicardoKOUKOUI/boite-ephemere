import {
  findUserByEmail,
  isValidEmail,
  normalizeEmail,
  publicUser,
  verifyPassword,
} from "@/lib/auth";
import { hashIp } from "@/lib/crypto";
import { frenchError, json, rateLimit, storageFailure } from "@/lib/http";
import { clientIp, createUserSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const ipHash = await hashIp(clientIp(request) ?? "unknown");
    if (!(await rateLimit(`login:${ipHash}`, 20, 15 * 60 * 1000))) {
      return frenchError("Trop de tentatives. Patientez un instant.", 429);
    }

    let body: { email?: string; password?: string };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return frenchError("Requête invalide.", 400);
    }

    const email = normalizeEmail(body.email ?? "");
    const password = body.password ?? "";
    if (!isValidEmail(email) || !password) {
      return frenchError("E-mail ou mot de passe incorrect.", 401);
    }

    const user = await findUserByEmail(email);
    if (!user?.password_hash || !(await verifyPassword(password, user.password_hash))) {
      return frenchError("E-mail ou mot de passe incorrect.", 401);
    }

    await createUserSession(user.id, request);
    return json({ user: publicUser(user) });
  } catch (error) {
    return storageFailure(error);
  }
}
