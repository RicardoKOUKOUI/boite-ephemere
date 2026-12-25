import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canCreateMailbox,
  isMessageQuotaReached,
  remainingMessageSlots,
} from "../src/lib/quotas";

test("bloque la 4e adresse gratuite", () => {
  assert.equal(canCreateMailbox(0), true);
  assert.equal(canCreateMailbox(2), true);
  assert.equal(canCreateMailbox(3), false);
  assert.equal(canCreateMailbox(3, true), true);
});

test("partage 10 messages entre les adresses", () => {
  assert.equal(remainingMessageSlots(0), 10);
  assert.equal(remainingMessageSlots(7), 3);
  assert.equal(remainingMessageSlots(10), 0);
  assert.equal(isMessageQuotaReached(10), true);
});

test("ouvre un quota bêta plus large", () => {
  assert.equal(canCreateMailbox(7, "beta"), true);
  assert.equal(canCreateMailbox(8, "beta"), false);
  assert.equal(remainingMessageSlots(10, "beta"), 30);
});
