import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "./db";

async function getOrCreateSecret(name: string, bytes: number): Promise<Buffer> {
  const existing = await sql<{ value: string }>(
    "select value from app_secrets where name = $1",
    [name],
  );
  if (existing[0]?.value) return Buffer.from(existing[0].value, "base64");

  const value = randomBytes(bytes).toString("base64");
  await sql(
    "insert into app_secrets (name, value) values ($1, $2) on conflict (name) do nothing",
    [name, value],
  );
  const stored = await sql<{ value: string }>(
    "select value from app_secrets where name = $1",
    [name],
  );
  if (!stored[0]?.value) {
    throw new Error("Impossible de préparer les secrets applicatifs");
  }
  return Buffer.from(stored[0].value, "base64");
}

export async function getSessionHmacKey(): Promise<Buffer> {
  return getOrCreateSecret("session_hmac", 32);
}

export async function getCredentialsKey(): Promise<Buffer> {
  return getOrCreateSecret("credentials_key", 32);
}

export async function signSessionId(sessionId: string): Promise<string> {
  const key = await getSessionHmacKey();
  const mac = createHmac("sha256", key).update(sessionId).digest("base64url");
  return `${sessionId}.${mac}`;
}

export async function verifySessionCookie(cookie: string | undefined): Promise<string | null> {
  if (!cookie) return null;
  const dot = cookie.lastIndexOf(".");
  if (dot <= 0) return null;
  const sessionId = cookie.slice(0, dot);
  const mac = cookie.slice(dot + 1);
  if (!/^[0-9a-f-]{36}$/i.test(sessionId) || !mac) return null;
  const key = await getSessionHmacKey();
  const expected = createHmac("sha256", key).update(sessionId).digest("base64url");
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return sessionId;
}

export async function encryptJson(payload: unknown): Promise<string> {
  const key = await getCredentialsKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64");
}

export async function decryptJson<T>(payload: string): Promise<T> {
  const key = await getCredentialsKey();
  const buf = Buffer.from(payload, "base64");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const encrypted = buf.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decoded = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
    "utf8",
  );
  return JSON.parse(decoded) as T;
}

export async function hashIp(ip: string): Promise<string> {
  const key = await getSessionHmacKey();
  return createHmac("sha256", key).update(ip).digest("hex");
}
