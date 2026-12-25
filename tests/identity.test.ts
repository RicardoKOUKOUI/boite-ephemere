import assert from "node:assert/strict";
import { test } from "node:test";
import { isProviderWelcomeMessage, realisticLocalPart } from "../src/lib/email/identity";

test("génère une partie locale d'adresse réaliste", () => {
  for (let index = 0; index < 20; index += 1) {
    const local = realisticLocalPart();
    assert.match(local, /^[a-z]+(?:\.[a-z]+)?[0-9]{0,2}$/);
    assert.equal(local.includes("ephemere"), false);
  }
});

test("ignore le message de bienvenue Guerrilla Mail", () => {
  assert.equal(
    isProviderWelcomeMessage("no-reply@guerrillamail.com", "Welcome to Guerrilla Mail"),
    true,
  );
  assert.equal(isProviderWelcomeMessage("contact@exemple.fr", "Votre code"), false);
});
