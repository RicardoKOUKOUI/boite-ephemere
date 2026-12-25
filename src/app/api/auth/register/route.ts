import {
  createPasswordUser,
  findUserByEmail,
  isValidEmail,
  isValidPassword,
  normalizeEmail,
  publicUser,
} from "@/lib/auth";
import { hashIp } from "@/lib/crypto";
import { frenchError, json, rateLimit, storageFailure } from "@/lib/http";
import { clientIp, createUserSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const ipHash = await hashIp(clientIp(request) ?? "unknown");
    if (!(await rateLimit(`register:${ipHash}`, 8, 60 * 60 * 1000))) {
      return frenchError("Trop de comptes créés depuis ce réseau. Patientez un instant.", 429);
    }

    let body: { email?: string; password?: string; name?: string };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return frenchError("Requête invalide.", 400);
    }

    const email = normalizeEmail(body.email ?? "");
    const password = body.password ?? "";
    const name = body.name?.trim() ?? "";
    if (!isValidEmail(email)) return frenchError("Indiquez une adresse e-mail valide.", 400);
    if (!isValidPassword(password)) {
      return frenchError("Le mot de passe doit contenir au moins 8 caractères.", 400);
    }
    if (await findUserByEmail(email)) {
      return frenchError("Un compte existe déjà avec cet e-mail. Connectez-vous.", 409);
    }

    const user = await createPasswordUser({ email, password, name });
    await createUserSession(user.id, request);
    return json({ user: publicUser(user) }, 201);
  } catch (error) {
    return storageFailure(error);
  }
}
