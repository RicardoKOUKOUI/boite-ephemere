import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { sql } from "./db";

const scrypt = promisify(scryptCallback);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type UserRole = "user" | "admin" | "beta";

export type UserRow = {
  id: string;
  email: string;
  name: string | null;
  password_hash: string | null;
  google_sub: string | null;
  plan: string;
  plan_expires_at: string | Date | null;
  role: string;
  disabled: boolean;
};

export type PublicUser = {
  id: string;
  email: string;
  name: string | null;
  plan: "free" | "pro";
  role: UserRole;
};

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value) && value.length <= 180;
}

export function isValidPassword(value: string): boolean {
  return value.length >= 8 && value.length <= 120;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = (await scrypt(password, salt, 32)) as Buffer;
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltText, hashText] = stored.split("$");
  if (scheme !== "scrypt" || !saltText || !hashText) return false;
  const salt = Buffer.from(saltText, "base64url");
  const expected = Buffer.from(hashText, "base64url");
  const actual = (await scrypt(password, salt, expected.length)) as Buffer;
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function isProActive(user: Pick<UserRow, "plan" | "plan_expires_at">): boolean {
  if (user.plan !== "pro") return false;
  if (!user.plan_expires_at) return true;
  return new Date(user.plan_expires_at).getTime() > Date.now();
}

export function normalizeRole(value: string | null | undefined): UserRole {
  return value === "admin" || value === "beta" ? value : "user";
}

export function publicUser(user: UserRow): PublicUser {
  const role = normalizeRole(user.role);
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    plan: role === "admin" || isProActive(user) ? "pro" : "free",
    role,
  };
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const rows = await sql<UserRow>("select * from users where email = $1", [email]);
  return rows[0] ?? null;
}

export async function findUserById(id: string): Promise<UserRow | null> {
  const rows = await sql<UserRow>("select * from users where id = $1", [id]);
  return rows[0] ?? null;
}

export async function findUserByGoogleSub(googleSub: string): Promise<UserRow | null> {
  const rows = await sql<UserRow>("select * from users where google_sub = $1", [googleSub]);
  return rows[0] ?? null;
}

export async function createPasswordUser(input: {
  email: string;
  password: string;
  name?: string;
  role?: UserRole;
}): Promise<UserRow> {
  const id = randomUUID();
  const passwordHash = await hashPassword(input.password);
  const rows = await sql<UserRow>(
    `insert into users (id, email, name, password_hash, role)
     values ($1, $2, $3, $4, $5)
     returning *`,
    [id, input.email, input.name?.trim() || null, passwordHash, input.role ?? "user"],
  );
  if (!rows[0]) throw new Error("Création du compte impossible");
  return rows[0];
}

export async function upsertGoogleUser(input: {
  googleSub: string;
  email: string;
  name?: string | null;
}): Promise<UserRow> {
  const existingGoogle = await findUserByGoogleSub(input.googleSub);
  if (existingGoogle) return existingGoogle;

  const existingEmail = await findUserByEmail(input.email);
  if (existingEmail) {
    const rows = await sql<UserRow>(
      `update users
       set google_sub = $1, name = coalesce(name, $2)
       where id = $3
       returning *`,
      [input.googleSub, input.name ?? null, existingEmail.id],
    );
    return rows[0] ?? existingEmail;
  }

  const rows = await sql<UserRow>(
    `insert into users (id, email, name, google_sub)
     values ($1, $2, $3, $4)
     returning *`,
    [randomUUID(), input.email, input.name ?? null, input.googleSub],
  );
  if (!rows[0]) throw new Error("Création du compte Google impossible");
  return rows[0];
}

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

export function appOrigin(request: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  return new URL(request.url).origin;
}
