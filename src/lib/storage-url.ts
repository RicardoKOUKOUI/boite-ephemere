const URL_KEYS = [
  "DATABASE_URL",
  "POSTGRES_URL",
  "POSTGRES_PRISMA_URL",
  "DATABASE_URL_UNPOOLED",
  "POSTGRES_URL_NON_POOLING",
] as const;

const MIGRATE_KEYS = [
  "DATABASE_URL_UNPOOLED",
  "POSTGRES_URL_NON_POOLING",
  "DATABASE_URL",
  "POSTGRES_URL",
  "POSTGRES_PRISMA_URL",
] as const;

function firstEnv(keys: readonly string[]): string {
  for (const key of keys) {
    const value = process.env[key]?.trim() ?? "";
    if (value) return value;
  }
  return "";
}

export function resolveDatabaseUrl(): string {
  return firstEnv(URL_KEYS);
}

export function resolveMigrateUrl(): string {
  return firstEnv(MIGRATE_KEYS);
}

export function isServerlessProduction(): boolean {
  return (
    (process.env.CURSOR_APP_ID?.trim() ?? "") !== "" ||
    process.env.VERCEL === "1" ||
    process.env.VERCEL_ENV === "production" ||
    process.env.VERCEL_ENV === "preview"
  );
}

export function withSslMode(url: string): string {
  if (!url) return url;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname;
    const local =
      host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "";
    if (local) return url;
    if (!parsed.searchParams.has("sslmode")) {
      parsed.searchParams.set("sslmode", "require");
    }
    return parsed.toString();
  } catch {
    return url;
  }
}
