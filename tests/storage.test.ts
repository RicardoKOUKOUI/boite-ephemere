import assert from "node:assert/strict";
import { test } from "node:test";
import {
  resolveDatabaseUrl,
  resolveMigrateUrl,
  withSslMode,
} from "../src/lib/storage-url";

test("préfère DATABASE_URL puis les variables Postgres Vercel", () => {
  const previous = {
    DATABASE_URL: process.env.DATABASE_URL,
    POSTGRES_URL: process.env.POSTGRES_URL,
  };
  delete process.env.DATABASE_URL;
  process.env.POSTGRES_URL = "postgres://example/db";
  assert.equal(resolveDatabaseUrl(), "postgres://example/db");
  process.env.DATABASE_URL = "postgres://primary/db";
  assert.equal(resolveDatabaseUrl(), "postgres://primary/db");
  if (previous.DATABASE_URL === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = previous.DATABASE_URL;
  if (previous.POSTGRES_URL === undefined) delete process.env.POSTGRES_URL;
  else process.env.POSTGRES_URL = previous.POSTGRES_URL;
});

test("utilise une URL non poolée pour les migrations", () => {
  const previous = process.env.DATABASE_URL_UNPOOLED;
  process.env.DATABASE_URL_UNPOOLED = "postgres://direct/db";
  assert.equal(resolveMigrateUrl(), "postgres://direct/db");
  if (previous === undefined) delete process.env.DATABASE_URL_UNPOOLED;
  else process.env.DATABASE_URL_UNPOOLED = previous;
});

test("ajoute sslmode=require hors localhost", () => {
  assert.equal(
    withSslMode("postgres://user:pass@db.example.com:5432/app"),
    "postgres://user:pass@db.example.com:5432/app?sslmode=require",
  );
  assert.equal(
    withSslMode("postgres://user:pass@localhost:5432/app"),
    "postgres://user:pass@localhost:5432/app",
  );
});
