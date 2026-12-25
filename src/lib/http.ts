import { NextResponse } from "next/server";
import { sql } from "./db";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export function frenchError(message: string, status: number, extra?: Record<string, unknown>) {
  return json({ error: message, ...extra }, status);
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<boolean> {
  const resetAt = new Date(Date.now() + windowMs).toISOString();
  const rows = await sql<{ count: number }>(
    `insert into rate_limits (key, count, reset_at)
     values ($1, 1, $2::timestamptz)
     on conflict (key) do update set
       count = case
         when rate_limits.reset_at < now() then 1
         else rate_limits.count + 1
       end,
       reset_at = case
         when rate_limits.reset_at < now() then excluded.reset_at
         else rate_limits.reset_at
       end
     returning count`,
    [key, resetAt],
  );
  return (rows[0]?.count ?? 1) <= limit;
}

export function storageFailure(error: unknown) {
  if (error instanceof Error && error.name === "AuthRequiredError") {
    return frenchError("Connectez-vous pour continuer.", 401);
  }
  if (error instanceof Error && error.name === "AccountDisabledError") {
    return frenchError("Ce compte est désactivé.", 403);
  }
  if (error instanceof Error && error.name === "AdminRequiredError") {
    return frenchError("Accès administrateur requis.", 403);
  }
  if (error instanceof Error && error.name === "SessionRateLimitError") {
    return frenchError(
      "Trop de sessions ont été ouvertes depuis ce réseau. Patientez un instant.",
      429,
    );
  }
  const message = error instanceof Error ? error.message : "";
  if (message.includes("DATABASE_URL")) {
    return frenchError(
      "Le stockage persistant n'est pas configuré. Ajoutez DATABASE_URL (Postgres) pour activer les quotas.",
      503,
    );
  }
  return frenchError("Le service est temporairement indisponible.", 503);
}
