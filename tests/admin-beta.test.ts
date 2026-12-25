import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

test("crée les comptes admin et bêta, puis applique les quotas bêta", async () => {
  process.env.PGLITE_MEMORY = "1";
  process.env.EMAIL_PROVIDER = "fake";
  process.env.ALLOW_FAKE_PROVIDER = "1";
  process.env.ADMIN_EMAIL = "admin@boite-ephemere.app";
  process.env.ADMIN_PASSWORD = "atelier-admin";
  process.env.BETA_EMAIL = "beta@boite-ephemere.app";
  process.env.BETA_PASSWORD = "atelier-beta";
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;

  const { accessFor } = await import("../src/lib/access");
  const { findUserByEmail, verifyPassword } = await import("../src/lib/auth");
  const { sql } = await import("../src/lib/db");
  const { createMailboxForSession, getAppState } = await import("../src/lib/inbox");
  const { ensureSeedAccounts } = await import("../src/lib/seed-accounts");
  const { canCreateMailbox, remainingMessageSlots } = await import("../src/lib/quotas");

  await sql("select 1");
  await ensureSeedAccounts();

  const admin = await findUserByEmail("admin@boite-ephemere.app");
  const beta = await findUserByEmail("beta@boite-ephemere.app");
  assert.ok(admin);
  assert.ok(beta);
  assert.equal(admin.role, "admin");
  assert.equal(beta.role, "beta");
  assert.equal(await verifyPassword("atelier-admin", admin.password_hash || ""), true);
  assert.equal(accessFor(admin), "admin");
  assert.equal(accessFor(beta), "beta");
  assert.equal(canCreateMailbox(7, "beta"), true);
  assert.equal(canCreateMailbox(8, "beta"), false);
  assert.equal(remainingMessageSlots(39, "beta"), 1);

  const sessionId = randomUUID();
  await sql("insert into sessions (id, user_id, plan) values ($1, $2, 'free')", [
    sessionId,
    beta.id,
  ]);

  for (let i = 0; i < 8; i += 1) {
    const created = await createMailboxForSession(sessionId, null);
    assert.ok("mailbox" in created);
  }
  const blocked = await createMailboxForSession(sessionId, null);
  assert.equal("error" in blocked, true);

  const state = await getAppState(sessionId);
  assert.equal(state.access, "beta");
  assert.equal(state.quotas.mailboxesLimit, 8);
  assert.equal(state.quotas.messagesLimit, 40);
});
