import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { hashIp, signSessionId, verifySessionCookie } from "./crypto";
import { sql } from "./db";
import { rateLimit } from "./http";

export const SESSION_COOKIE = "be_sid";
export const SESSION_CREATE_IP_LIMIT = 6;
export const SESSION_CREATE_IP_WINDOW_MS = 60 * 60 * 1000;
export const SESSION_CREATE_GLOBAL_LIMIT = 180;
export const SESSION_CREATE_GLOBAL_WINDOW_MS = 60 * 1000;

export type SessionRow = {
  id: string;
  plan: string;
  last_sync_at: string | Date | null;
};

export class SessionRateLimitError extends Error {
  constructor() {
    super("SESSION_RATE_LIMIT");
    this.name = "SessionRateLimitError";
  }
}

export async function ensureSession(request: Request): Promise<SessionRow> {
  const jar = await cookies();
  const existing = await verifySessionCookie(jar.get(SESSION_COOKIE)?.value);
  if (existing) {
    const rows = await sql<SessionRow>(
      "update sessions set last_seen_at = now() where id = $1 returning id, plan, last_sync_at",
      [existing],
    );
    if (rows[0]) return rows[0];
  }

  const ip = clientIp(request) ?? "unknown";
  const ipHash = await hashIp(ip);
  const ipAllowed = await rateLimit(
    `session-create:${ipHash}`,
    SESSION_CREATE_IP_LIMIT,
    SESSION_CREATE_IP_WINDOW_MS,
  );
  const globalAllowed = await rateLimit(
    "session-create:global",
    SESSION_CREATE_GLOBAL_LIMIT,
    SESSION_CREATE_GLOBAL_WINDOW_MS,
  );
  if (!ipAllowed || !globalAllowed) {
    throw new SessionRateLimitError();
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
    const hops = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    // The rightmost hop is the address observed by the trusted reverse proxy.
    // The leftmost value can be supplied by the visitor.
    const observed = hops.at(-1);
    if (observed) return observed.slice(0, 64);
  }
  const real = request.headers.get("x-real-ip")?.trim();
  return real ? real.slice(0, 64) : null;
}
