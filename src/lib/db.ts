import { AsyncLocalStorage } from "node:async_hooks";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import {
  isServerlessProduction,
  resolveDatabaseUrl,
  resolveMigrateUrl,
  withSslMode,
} from "./storage-url";

const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<PGlite>;
  dbReady?: Promise<void>;
  dbLocalQueue?: Promise<unknown>;
};

const localLockHeld = new AsyncLocalStorage<boolean>();

async function withLocalLock<T>(fn: () => Promise<T>): Promise<T> {
  if (localLockHeld.getStore()) return fn();
  const previous = cache.dbLocalQueue ?? Promise.resolve();
  let release: () => void = () => undefined;
  cache.dbLocalQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous.catch(() => undefined);
  try {
    return await localLockHeld.run(true, fn);
  } finally {
    release();
  }
}

export type QueryFn = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
) => Promise<T[]>;

function buildingNow(): boolean {
  return (
    process.env.npm_lifecycle_event === "build" ||
    process.env.NEXT_PHASE === "phase-production-build"
  );
}

function poolFor(url: string): pg.Pool {
  cache.dbPool ??= new pg.Pool({
    connectionString: withSslMode(url),
    max: process.env.VERCEL === "1" ? 1 : 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  return cache.dbPool;
}

async function migrationFiles(): Promise<string[]> {
  const dir = path.join(process.cwd(), "migrations");
  return (await readdir(dir).catch(() => []))
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

async function applyMigrations(
  exec: (sqlText: string) => Promise<void>,
  query: QueryFn,
): Promise<void> {
  await exec(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const done = new Set(
    (await query<{ name: string }>("select name from schema_migrations")).map((row) => row.name),
  );
  for (const file of await migrationFiles()) {
    if (done.has(file)) continue;
    const migration = await readFile(path.join(process.cwd(), "migrations", file), "utf8");
    await exec("begin");
    try {
      await exec(migration);
      await query("insert into schema_migrations (name) values ($1)", [file]);
      await exec("commit");
    } catch (error) {
      await exec("rollback").catch(() => undefined);
      throw error;
    }
  }
}

async function ensurePostgresReady(url: string): Promise<void> {
  cache.dbReady ??= (async () => {
    // Session advisory locks must use a direct connection. A transaction
    // pooler can keep the lock on a backend after the client is released.
    const migrateUrl = resolveMigrateUrl() || url;
    const client = new pg.Client({
      connectionString: withSslMode(migrateUrl),
      connectionTimeoutMillis: 10_000,
    });
    await client.connect();
    try {
      await client.query("set lock_timeout = '15s'");
      await client.query("select pg_advisory_lock(7272741)");
      await applyMigrations(
        async (sqlText) => {
          await client.query(sqlText);
        },
        async (text, params = []) => (await client.query(text, params)).rows,
      );
    } finally {
      await client.query("select pg_advisory_unlock(7272741)").catch(() => undefined);
      await client.end().catch(() => undefined);
    }
  })().catch((error: unknown) => {
    cache.dbReady = undefined;
    throw error;
  });
  await cache.dbReady;
}

function assertPersistentStorage(url: string): void {
  if (url) return;
  if (buildingNow()) return;
  if (isServerlessProduction()) {
    throw new Error(
      "DATABASE_URL manquant: configurez Postgres (Neon, Vercel Postgres, Supabase) avant le déploiement.",
    );
  }
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const databaseUrl = resolveDatabaseUrl();
  assertPersistentStorage(databaseUrl);
  if (databaseUrl !== "") {
    await ensurePostgresReady(databaseUrl);
    return (await poolFor(databaseUrl).query(text, params)).rows as T[];
  }
  return withLocalLock(async () => {
    cache.dbLocal ??= startLocal().catch((error: unknown) => {
      cache.dbLocal = undefined;
      throw error;
    });
    return (await (await cache.dbLocal).query<T>(text, params)).rows;
  });
}

export async function withTransaction<T>(
  fn: (query: QueryFn) => Promise<T>,
): Promise<T> {
  const databaseUrl = resolveDatabaseUrl();
  assertPersistentStorage(databaseUrl);
  if (databaseUrl !== "") {
    await ensurePostgresReady(databaseUrl);
    const client = await poolFor(databaseUrl).connect();
    try {
      await client.query("begin");
      const query: QueryFn = async (text, params = []) =>
        (await client.query(text, params)).rows;
      const result = await fn(query);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  return withLocalLock(async () => {
    cache.dbLocal ??= startLocal().catch((error: unknown) => {
      cache.dbLocal = undefined;
      throw error;
    });
    const db = await cache.dbLocal;
    return db.transaction(async (tx) => {
      const query: QueryFn = async (text, params = []) =>
        (await tx.query(text, params)).rows as never;
      return fn(query);
    });
  });
}

function localDataDir(): string | undefined {
  if (process.env.PGLITE_MEMORY === "1") return undefined;
  if (process.env.PGLITE_DIR?.trim()) return process.env.PGLITE_DIR.trim();
  if (process.env.NODE_ENV === "production") {
    return path.join("/tmp", "boite-ephemere-pglite");
  }
  return ".pglite";
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite(localDataDir());
  try {
    await db.exec(
      "create table if not exists schema_migrations (name text primary key)",
    );
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map(
        (row) => row.name,
      ),
    );
    for (const file of (await migrationFiles()).filter((name) => !done.has(name))) {
      const migration = await readFile(path.join(process.cwd(), "migrations", file), "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}

export function storageMode(): "postgres" | "pglite-local" | "unconfigured" {
  if (resolveDatabaseUrl()) return "postgres";
  if (isServerlessProduction()) return "unconfigured";
  return "pglite-local";
}
