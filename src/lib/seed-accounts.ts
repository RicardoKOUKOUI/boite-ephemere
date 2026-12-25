import {
  createPasswordUser,
  findUserByEmail,
  isValidEmail,
  isValidPassword,
  normalizeEmail,
  type UserRole,
} from "./auth";
import { sql } from "./db";

const cache = globalThis as unknown as { seedAccountsReady?: Promise<void> };

async function upsertSeedAccount(input: {
  email: string;
  password: string;
  name: string;
  role: UserRole;
}): Promise<void> {
  const email = normalizeEmail(input.email);
  if (!isValidEmail(email) || !isValidPassword(input.password)) return;

  const existing = await findUserByEmail(email);
  if (!existing) {
    await createPasswordUser({
      email,
      password: input.password,
      name: input.name,
      role: input.role,
    });
    return;
  }

  await sql(
    `update users
     set role = $1, disabled = false, name = coalesce(name, $2)
     where id = $3`,
    [input.role, input.name, existing.id],
  );
}

export async function ensureSeedAccounts(): Promise<void> {
  cache.seedAccountsReady ??= (async () => {
    const adminEmail = process.env.ADMIN_EMAIL?.trim() ?? "";
    const adminPassword = process.env.ADMIN_PASSWORD ?? "";
    const betaEmail = process.env.BETA_EMAIL?.trim() ?? "";
    const betaPassword = process.env.BETA_PASSWORD ?? "";

    if (adminEmail && adminPassword) {
      await upsertSeedAccount({
        email: adminEmail,
        password: adminPassword,
        name: "Administrateur",
        role: "admin",
      });
    }
    if (betaEmail && betaPassword) {
      await upsertSeedAccount({
        email: betaEmail,
        password: betaPassword,
        name: "Compte bêta",
        role: "beta",
      });
    }
  })().catch((error: unknown) => {
    cache.seedAccountsReady = undefined;
    throw error;
  });
  await cache.seedAccountsReady;
}
