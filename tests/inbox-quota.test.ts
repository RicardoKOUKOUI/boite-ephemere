import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

test("applique les quotas 3 adresses et 10 messages partagés", async () => {
  process.env.PGLITE_MEMORY = "1";
  process.env.EMAIL_PROVIDER = "fake";
  process.env.ALLOW_FAKE_PROVIDER = "1";
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;

  const { sql } = await import("../src/lib/db");
  const { createMailboxForSession, getAppState, syncSessionInbox } = await import(
    "../src/lib/inbox"
  );
  const { deliverFakeMessage } = await import("../src/lib/email/fake");

  const sessionId = randomUUID();
  await sql("insert into sessions (id) values ($1)", [sessionId]);

  const first = await createMailboxForSession(sessionId, null);
  const second = await createMailboxForSession(sessionId, null);
  const third = await createMailboxForSession(sessionId, null);
  assert.ok("mailbox" in first && "mailbox" in second && "mailbox" in third);

  const fourth = await createMailboxForSession(sessionId, null);
  assert.equal("error" in fourth, true);
  if ("error" in fourth) {
    assert.equal(fourth.status, 403);
    assert.equal(fourth.upgrade, true);
  }

  const boxes = [first, second, third].map((result) => {
    if (!("mailbox" in result)) throw new Error("mailbox missing");
    return result.mailbox;
  });

  for (let i = 0; i < 10; i += 1) {
    const box = boxes[i % 3];
    await deliverFakeMessage({
      address: box.address,
      subject: `Code ${i}`,
      text: `Votre code de vérification est ${100000 + i}`,
    });
  }

  await syncSessionInbox(sessionId, true);
  let state = await getAppState(sessionId, boxes[0].id);
  assert.equal(state.quotas.mailboxesUsed, 3);
  assert.equal(state.quotas.messagesUsed, 10);
  assert.equal(state.messageLimitReached, true);

  await deliverFakeMessage({
    address: boxes[1].address,
    subject: "Message bloqué",
    text: "Votre code de vérification est 999111",
  });
  await syncSessionInbox(sessionId, true);
  state = await getAppState(sessionId, boxes[1].id);
  assert.equal(state.quotas.messagesUsed, 10);
  assert.ok(state.lockedCount >= 1);
  assert.equal(
    state.messages.some((message) => message.subject === "Message bloqué"),
    false,
  );
});
