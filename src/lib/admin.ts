import { accessFor, normalizeRole, type UserRole } from "./access";
import { isProActive, type UserRow } from "./auth";
import { sql } from "./db";

export type AdminUser = {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  plan: "free" | "pro";
  disabled: boolean;
  createdAt: string;
  mailboxes: number;
  messages: number;
};

export type AdminOverview = {
  users: number;
  admins: number;
  betas: number;
  pro: number;
  disabled: number;
  mailboxes: number;
  messages: number;
  paymentsPaid: number;
};

function iso(value: string | Date): string {
  return new Date(value).toISOString();
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const [users] = await sql<{
    users: string;
    admins: string;
    betas: string;
    disabled: string;
  }>(
    `select
       count(*)::text as users,
       count(*) filter (where role = 'admin')::text as admins,
       count(*) filter (where role = 'beta')::text as betas,
       count(*) filter (where disabled)::text as disabled
     from users`,
  );
  const people = await sql<UserRow>("select * from users");
  const pro = people.filter((user) => accessFor(user) === "pro" || accessFor(user) === "admin").length;
  const [mailboxes] = await sql<{ count: string }>("select count(*)::text as count from mailboxes");
  const [messages] = await sql<{ count: string }>("select count(*)::text as count from messages");
  const [payments] = await sql<{ count: string }>(
    "select count(*)::text as count from payments where status = 'paid'",
  );

  return {
    users: Number(users?.users ?? 0),
    admins: Number(users?.admins ?? 0),
    betas: Number(users?.betas ?? 0),
    pro,
    disabled: Number(users?.disabled ?? 0),
    mailboxes: Number(mailboxes?.count ?? 0),
    messages: Number(messages?.count ?? 0),
    paymentsPaid: Number(payments?.count ?? 0),
  };
}

export async function listAdminUsers(): Promise<AdminUser[]> {
  const rows = await sql<
    UserRow & { created_at: string | Date; mailboxes: string; messages: string }
  >(
    `select
       u.*,
       coalesce(count(distinct m.id), 0)::text as mailboxes,
       coalesce(count(distinct msg.id), 0)::text as messages
     from users u
     left join sessions s on s.user_id = u.id
     left join mailboxes m on m.session_id = s.id
     left join messages msg on msg.session_id = s.id
     group by u.id
     order by u.created_at desc`,
  );

  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    name: row.name,
    role: normalizeRole(row.role),
    plan: isProActive(row) || normalizeRole(row.role) === "admin" ? "pro" : "free",
    disabled: Boolean(row.disabled),
    createdAt: iso(row.created_at),
    mailboxes: Number(row.mailboxes ?? 0),
    messages: Number(row.messages ?? 0),
  }));
}

export async function updateAdminUser(
  actorId: string,
  userId: string,
  patch: { role?: UserRole; plan?: "free" | "pro"; disabled?: boolean },
): Promise<AdminUser | null> {
  const current = await sql<UserRow>("select * from users where id = $1", [userId]);
  const user = current[0];
  if (!user) return null;

  if (userId === actorId && (patch.disabled === true || (patch.role && patch.role !== "admin"))) {
    throw new Error("SELF_LOCK");
  }

  const role = patch.role ?? normalizeRole(user.role);
  const disabled = patch.disabled ?? Boolean(user.disabled);
  let plan = user.plan;
  let expires = user.plan_expires_at;
  if (patch.plan === "pro") {
    plan = "pro";
    expires = null;
  } else if (patch.plan === "free") {
    plan = "free";
    expires = null;
  }

  await sql(
    `update users
     set role = $1, disabled = $2, plan = $3, plan_expires_at = $4
     where id = $5`,
    [role, disabled, plan, expires, userId],
  );
  await sql("update sessions set plan = $1 where user_id = $2", [
    role === "admin" || plan === "pro" ? "pro" : "free",
    userId,
  ]);

  const users = await listAdminUsers();
  return users.find((item) => item.id === userId) ?? null;
}

export async function resetAdminUserInbox(userId: string): Promise<boolean> {
  const sessions = await sql<{ id: string }>("select id from sessions where user_id = $1", [userId]);
  if (sessions.length === 0) {
    const exists = await sql<{ id: string }>("select id from users where id = $1", [userId]);
    return exists.length > 0;
  }
  for (const session of sessions) {
    await sql("delete from messages where session_id = $1", [session.id]);
    await sql("delete from mailboxes where session_id = $1", [session.id]);
    await sql("delete from session_locks where session_id = $1", [session.id]);
    await sql("update sessions set last_sync_at = null where id = $1", [session.id]);
  }
  return true;
}
