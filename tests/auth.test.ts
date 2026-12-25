import assert from "node:assert/strict";
import { test } from "node:test";

test("crée un compte, vérifie le mot de passe et active Pro", async () => {
  process.env.PGLITE_MEMORY = "1";
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;

  const { createPasswordUser, findUserByEmail, isProActive, verifyPassword } = await import(
    "../src/lib/auth"
  );
  const { sql } = await import("../src/lib/db");

  const user = await createPasswordUser({
    email: "camille.moreau@exemple.fr",
    password: "atelier-chaud",
    name: "Camille Moreau",
  });
  assert.equal(user.email, "camille.moreau@exemple.fr");
  assert.equal(await verifyPassword("atelier-chaud", user.password_hash || ""), true);
  assert.equal(await verifyPassword("mauvais-mdp", user.password_hash || ""), false);
  assert.equal(isProActive(user), false);

  await sql("update users set plan = 'pro', plan_expires_at = now() + interval '30 days' where id = $1", [
    user.id,
  ]);
  const upgraded = await findUserByEmail("camille.moreau@exemple.fr");
  assert.ok(upgraded);
  assert.equal(isProActive(upgraded), true);
});
