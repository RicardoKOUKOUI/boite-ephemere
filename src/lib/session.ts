import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { sql } from "./db";
import { signSessionId, verifySessionCookie } from "./crypto";

export const SESSION_COOKIE = "be_sid";

export type SessionRow = {
  id: string;
  plan: string;
  last_sync_at: string | Date | null;
};

export async function ensureSession(): Promise<SessionRow> {
  const jar = await cookies();
  const existing = await verifySessionCookie(jar.get(SESSION_COOKIE)?.value);
  if (existing) {
    const rows = await sql<SessionRow>(
      "update sessions set last_seen_at = now() where id = $1 returning id, plan, last_sync_at",
      [existing],
    );
    if (rows[0]) return rows[0];
  }

  const id = randomUUID();
  await sql("insert into sessions (id) values ($1)", [id]);
  const signed = await signSessionId(id);
  jar.set(SESSION_COOKIE, signed, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return { id, plan: "free", last_sync_at: null };
}

export function clientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const real = request.headers.get("x-real-ip")?.trim();
  return real ? real.slice(0, 64) : null;
}
