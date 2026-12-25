import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { accessFor, sessionPlanFor } from "./access";
import { findUserById, publicUser, type PublicUser } from "./auth";
import { hashIp, signSessionId, verifySessionCookie } from "./crypto";
import { sql } from "./db";
import { rateLimit } from "./http";

export const SESSION_COOKIE = "be_sid";
export const SESSION_CREATE_IP_LIMIT = 20;
export const SESSION_CREATE_IP_WINDOW_MS = 60 * 60 * 1000;
export const SESSION_CREATE_GLOBAL_LIMIT = 240;
export const SESSION_CREATE_GLOBAL_WINDOW_MS = 60 * 1000;

export type SessionRow = {
  id: string;
  plan: string;
  last_sync_at: string | Date | null;
  user_id: string | null;
};

export class SessionRateLimitError extends Error {
  constructor() {
    super("SESSION_RATE_LIMIT");
    this.name = "SessionRateLimitError";
  }
}

export class AuthRequiredError extends Error {
  constructor() {
    super("AUTH_REQUIRED");
    this.name = "AuthRequiredError";
  }
}

export class AccountDisabledError extends Error {
  constructor() {
    super("ACCOUNT_DISABLED");
    this.name = "AccountDisabledError";
  }
}

export class AdminRequiredError extends Error {
  constructor() {
    super("ADMIN_REQUIRED");
    this.name = "AdminRequiredError";
  }
}

async function writeSessionCookie(sessionId: string) {
  const jar = await cookies();
  const signed = await signSessionId(sessionId);
  jar.set(SESSION_COOKIE, signed, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getSession(): Promise<SessionRow | null> {
  const jar = await cookies();
  const existing = await verifySessionCookie(jar.get(SESSION_COOKIE)?.value);
  if (!existing) return null;
  const rows = await sql<SessionRow>(
    "update sessions set last_seen_at = now() where id = $1 returning id, plan, last_sync_at, user_id",
    [existing],
  );
  return rows[0] ?? null;
}

export async function getCurrentUser(): Promise<PublicUser | null> {
  const session = await getSession();
  if (!session?.user_id) return null;
  const user = await findUserById(session.user_id);
  if (!user || user.disabled) return null;
  return publicUser(user);
}

export async function createUserSession(userId: string, request: Request): Promise<SessionRow> {
  const user = await findUserById(userId);
  if (!user) throw new Error("Compte introuvable");
  if (user.disabled) throw new AccountDisabledError();
  const plan = sessionPlanFor(accessFor(user));

  const existing = await sql<SessionRow>(
    "select id, plan, last_sync_at, user_id from sessions where user_id = $1 order by created_at desc limit 1",
    [userId],
  );
  if (existing[0]) {
    await sql("update sessions set plan = $1, last_seen_at = now() where id = $2", [
      plan,
      existing[0].id,
    ]);
    await writeSessionCookie(existing[0].id);
    return { ...existing[0], plan };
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
  await sql("insert into sessions (id, user_id, plan) values ($1, $2, $3)", [id, userId, plan]);
  await writeSessionCookie(id);
  return { id, plan, last_sync_at: null, user_id: userId };
}

export async function requireUserSession(): Promise<SessionRow & { user_id: string }> {
  const session = await getSession();
  if (!session?.user_id) throw new AuthRequiredError();
  const user = await findUserById(session.user_id);
  if (!user) throw new AuthRequiredError();
  if (user.disabled) throw new AccountDisabledError();
  const plan = sessionPlanFor(accessFor(user));
  if (session.plan !== plan) {
    await sql("update sessions set plan = $1 where id = $2", [plan, session.id]);
  }
  return { ...session, user_id: session.user_id, plan };
}

export async function requireAdminSession(): Promise<SessionRow & { user_id: string }> {
  const session = await requireUserSession();
  const user = await findUserById(session.user_id);
  if (!user || user.role !== "admin" || user.disabled) throw new AdminRequiredError();
  return session;
}

export function clientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const observed = hops.at(-1);
    if (observed) return observed.slice(0, 64);
  }
  const real = request.headers.get("x-real-ip")?.trim();
  return real ? real.slice(0, 64) : null;
}
