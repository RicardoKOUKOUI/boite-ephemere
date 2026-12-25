import assert from "node:assert/strict";
import { test } from "node:test";
import { extractOtp } from "../src/lib/otp";

test("détecte un code OTP annoncé en français", () => {
  assert.equal(
    extractOtp("Votre code de vérification est 482193"),
    "482193",
  );
});

test("n'extrait pas un mot français à la place du code", () => {
  assert.equal(
    extractOtp("Votre code", "Votre code de vérification est 482193"),
    "482193",
  );
});

test("détecte un code groupé", () => {
  assert.equal(extractOtp("Use 123 456 to sign in"), "123456");
});

test("ignore un texte sans code", () => {
  assert.equal(extractOtp("Bienvenue sur notre service"), null);
});
