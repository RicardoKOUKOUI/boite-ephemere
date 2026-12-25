import { randomUUID } from "node:crypto";
import { accessFor, quotaTier, type AccessLevel } from "./access";
import { findUserById } from "./auth";
import { decryptJson, encryptJson, hashIp } from "./crypto";
import { sql, withTransaction } from "./db";
import { createMailboxWithFallback, getEmailProvider, getEmailProviderById } from "./email";
import type { ProviderCredentials } from "./email/types";
import { isProviderWelcomeMessage } from "./email/identity";
import { extractOtp } from "./otp";
import {
  IP_MAILBOX_DAILY_LIMIT,
  SYNC_MIN_INTERVAL_MS,
  canCreateMailbox,
  isMessageQuotaReached,
  mailboxLimitFor,
  messageLimitFor,
  remainingMessageSlots,
  type QuotaTier,
} from "./quotas";
import { clipBody, htmlToText, sanitizeEmailHtml } from "./sanitize";

export type MailboxPublic = {
  id: string;
  address: string;
  createdAt: string;
};

export type MessageListItem = {
  id: string;
  mailboxId: string;
  fromAddress: string;
  fromName: string | null;
  subject: string;
  intro: string | null;
  otpCode: string | null;
  receivedAt: string;
  seen: boolean;
};

export type MessageDetail = MessageListItem & {
  textBody: string;
  htmlBody: string;
};

export type AppState = {
  plan: "free" | "pro";
  access: AccessLevel;
  quotas: {
    mailboxesUsed: number;
    mailboxesLimit: number;
    messagesUsed: number;
    messagesLimit: number;
  };
  mailboxes: MailboxPublic[];
  messages: MessageListItem[];
  lockedCount: number;
  mailboxLimitReached: boolean;
  messageLimitReached: boolean;
  earlyAccessReserved: boolean;
  provider: string;
};

type MailboxRow = {
  id: string;
  session_id: string;
  address: string;
  provider: string;
  provider_account_id: string;
  credentials_encrypted: string;
  created_at: string | Date;
};

type MessageRow = {
  id: string;
  mailbox_id: string;
  from_address: string;
  from_name: string | null;
  subject: string;
  intro: string | null;
  text_body: string | null;
  html_body: string | null;
  otp_code: string | null;
  received_at: string | Date;
  seen: boolean;
};

function iso(value: string | Date): string {
  return new Date(value).toISOString();
}

function publicMailbox(row: MailboxRow): MailboxPublic {
  return { id: row.id, address: row.address, createdAt: iso(row.created_at) };
}

function listItem(row: MessageRow): MessageListItem {
  return {
    id: row.id,
    mailboxId: row.mailbox_id,
    fromAddress: row.from_address,
    fromName: row.from_name,
    subject: row.subject,
    intro: row.intro,
    otpCode: row.otp_code,
    receivedAt: iso(row.received_at),
    seen: row.seen,
  };
}

async function loadCredentials(row: MailboxRow): Promise<ProviderCredentials> {
  return decryptJson<ProviderCredentials>(row.credentials_encrypted);
}

async function saveCredentials(mailboxId: string, credentials: ProviderCredentials) {
  await sql("update mailboxes set credentials_encrypted = $1 where id = $2", [
    await encryptJson(credentials),
    mailboxId,
  ]);
}

async function sessionQuotaTier(sessionId: string): Promise<QuotaTier> {
  const rows = await sql<{ plan: string; user_id: string | null }>(
    "select plan, user_id from sessions where id = $1",
    [sessionId],
  );
  const session = rows[0];
  if (session?.user_id) {
    const user = await findUserById(session.user_id);
    if (user) return quotaTier(accessFor(user));
  }
  return session?.plan === "pro" ? "pro" : "free";
}

function mailboxLimitMessage(tier: QuotaTier): string {
  if (tier === "pro" || tier === true) return "Vous avez atteint la limite d'adresses Pro.";
  if (tier === "beta") return "Vous avez atteint la limite de 8 adresses du mode bêta.";
  return "Vous avez atteint la limite de 3 adresses temporaires gratuites.";
}

export async function getAppState(
  sessionId: string,
  mailboxId?: string | null,
): Promise<AppState> {
  const mailboxes = await sql<MailboxRow>(
    "select * from mailboxes where session_id = $1 order by created_at asc",
    [sessionId],
  );
  const selected =
    mailboxId && mailboxes.some((box) => box.id === mailboxId)
      ? mailboxId
      : mailboxes[0]?.id;
  const messages = selected
    ? await sql<MessageRow>(
        `select id, mailbox_id, from_address, from_name, subject, intro, otp_code, received_at, seen
         from messages where session_id = $1 and mailbox_id = $2
         order by received_at desc`,
        [sessionId, selected],
      )
    : [];
  const [{ count: messageCount }] = await sql<{ count: string }>(
    "select count(*)::text as count from messages where session_id = $1",
    [sessionId],
  );
  const messagesUsed = Number(messageCount ?? 0);
  const reserved = await sql<{ id: string }>(
    "select id from early_access where session_id = $1 limit 1",
    [sessionId],
  );
  const locked = await sql<{ locked_count: number }>(
    "select coalesce((select locked_count from session_locks where session_id = $1), 0) as locked_count",
    [sessionId],
  );
  const tier = await sessionQuotaTier(sessionId);
  const accessRows = await sql<{ user_id: string | null }>(
    "select user_id from sessions where id = $1",
    [sessionId],
  );
  const user = accessRows[0]?.user_id ? await findUserById(accessRows[0].user_id) : null;
  const access = user ? accessFor(user) : tier === "pro" ? "pro" : "free";
  const mailboxesLimit = mailboxLimitFor(tier);
  const messagesLimit = messageLimitFor(tier);
  const paid = tier === "pro" || tier === true;

  return {
    plan: paid ? "pro" : "free",
    access,
    quotas: {
      mailboxesUsed: mailboxes.length,
      mailboxesLimit,
      messagesUsed,
      messagesLimit,
    },
    mailboxes: mailboxes.map(publicMailbox),
    messages: messages.map(listItem),
    lockedCount: Number(locked[0]?.locked_count ?? 0),
    mailboxLimitReached: !canCreateMailbox(mailboxes.length, tier),
    messageLimitReached: isMessageQuotaReached(messagesUsed, tier),
    earlyAccessReserved: reserved.length > 0,
    provider: getEmailProvider().id,
  };
}

export async function createMailboxForSession(
  sessionId: string,
  ip: string | null,
): Promise<{ mailbox: MailboxPublic } | { error: string; status: number; upgrade?: boolean }> {
  const existing = await sql<{ count: string }>(
    "select count(*)::text as count from mailboxes where session_id = $1",
    [sessionId],
  );
  const used = Number(existing[0]?.count ?? 0);
  const tier = await sessionQuotaTier(sessionId);
  if (!canCreateMailbox(used, tier)) {
    return {
      error: mailboxLimitMessage(tier),
      status: 403,
      upgrade: tier !== "pro" && tier !== true,
    };
  }

  const ipHash = await hashIp(ip ?? "unknown");
  const usage = await sql<{ mailboxes_created: number }>(
    `insert into ip_usage (ip_hash, day, mailboxes_created)
     values ($1, current_date, 0)
     on conflict (ip_hash, day) do update set mailboxes_created = ip_usage.mailboxes_created
     returning mailboxes_created`,
    [ipHash],
  );
  if ((usage[0]?.mailboxes_created ?? 0) >= IP_MAILBOX_DAILY_LIMIT) {
    return {
      error: "Trop d'adresses ont été créées aujourd'hui depuis ce réseau. Réessayez demain.",
      status: 429,
    };
  }

  const { provider, mailbox: created } = await createMailboxWithFallback();
  const id = randomUUID();
  const encrypted = await encryptJson(created.credentials);

  const inserted = await withTransaction(async (query) => {
    await query("select id from sessions where id = $1 for update", [sessionId]);
    const countRows = await query<{ count: string }>(
      "select count(*)::text as count from mailboxes where session_id = $1",
      [sessionId],
    );
    if (!canCreateMailbox(Number(countRows[0]?.count ?? 0), tier)) {
      return null;
    }
    const rows = await query<MailboxRow>(
      `insert into mailboxes
        (id, session_id, address, provider, provider_account_id, credentials_encrypted)
       values ($1, $2, $3, $4, $5, $6)
       returning *`,
      [id, sessionId, created.address, provider.id, created.providerAccountId, encrypted],
    );
    await query(
      `insert into ip_usage (ip_hash, day, mailboxes_created)
       values ($1, current_date, 1)
       on conflict (ip_hash, day)
       do update set mailboxes_created = ip_usage.mailboxes_created + 1`,
      [ipHash],
    );
    return rows[0] ?? null;
  });

  if (!inserted) {
    return {
      error: mailboxLimitMessage(tier),
      status: 403,
      upgrade: tier !== "pro" && tier !== true,
    };
  }

  return { mailbox: publicMailbox(inserted) };
}

export async function syncSessionInbox(sessionId: string, force = false): Promise<void> {
  const sessions = await sql<{ last_sync_at: string | Date | null }>(
    "select last_sync_at from sessions where id = $1",
    [sessionId],
  );
  const last = sessions[0]?.last_sync_at ? new Date(sessions[0].last_sync_at).getTime() : 0;
  if (!force && last && Date.now() - last < SYNC_MIN_INTERVAL_MS) return;

  const mailboxes = await sql<MailboxRow>(
    "select * from mailboxes where session_id = $1 order by created_at asc",
    [sessionId],
  );
  const tier = await sessionQuotaTier(sessionId);
  let lockedCount = 0;

  for (const mailbox of mailboxes) {
    const provider = getEmailProviderById(mailbox.provider);
    let credentials = await loadCredentials(mailbox);
    let listed;
    try {
      listed = await provider.listMessages(credentials);
    } catch {
      credentials = await provider.refreshCredentials(credentials);
      await saveCredentials(mailbox.id, credentials);
      listed = await provider.listMessages(credentials);
    }
    credentials = listed.credentials;
    await saveCredentials(mailbox.id, credentials);
    const summaries = listed.data;

    const known = await sql<{ provider_message_id: string }>(
      "select provider_message_id from messages where mailbox_id = $1",
      [mailbox.id],
    );
    const knownIds = new Set(known.map((row) => row.provider_message_id));
    const fresh = summaries.filter(
      (item) =>
        !knownIds.has(item.providerMessageId) &&
        !isProviderWelcomeMessage(item.fromAddress, item.subject),
    );

    for (const summary of fresh) {
      const [{ count }] = await sql<{ count: string }>(
        "select count(*)::text as count from messages where session_id = $1",
        [sessionId],
      );
      if (remainingMessageSlots(Number(count ?? 0), tier) <= 0) {
        lockedCount += 1;
        continue;
      }

      const fetched = await provider.getMessage(credentials, summary.providerMessageId);
      credentials = fetched.credentials;
      await saveCredentials(mailbox.id, credentials);
      const full = fetched.data;
      const htmlBody = sanitizeEmailHtml(full.html);
      const textBody = clipBody(full.text) || htmlToText(full.html) || summary.intro || "";
      const otp = extractOtp(full.subject, textBody, htmlBody, summary.intro);

      await withTransaction(async (query) => {
        await query("select id from sessions where id = $1 for update", [sessionId]);
        const countRows = await query<{ count: string }>(
          "select count(*)::text as count from messages where session_id = $1",
          [sessionId],
        );
        if (remainingMessageSlots(Number(countRows[0]?.count ?? 0), tier) <= 0) {
          lockedCount += 1;
          return;
        }
        await query(
          `insert into messages (
             id, session_id, mailbox_id, provider_message_id, from_address, from_name,
             subject, intro, text_body, html_body, otp_code, received_at
           ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
           on conflict (mailbox_id, provider_message_id) do nothing`,
          [
            randomUUID(),
            sessionId,
            mailbox.id,
            summary.providerMessageId,
            full.fromAddress,
            full.fromName ?? null,
            full.subject,
            full.intro ?? summary.intro ?? textBody.slice(0, 180),
            textBody,
            htmlBody,
            otp,
            full.receivedAt,
          ],
        );
      });
    }
  }

  await sql(
    `insert into session_locks (session_id, locked_count, updated_at)
     values ($1, $2, now())
     on conflict (session_id)
     do update set locked_count = excluded.locked_count, updated_at = now()`,
    [sessionId, lockedCount],
  );

  await sql("update sessions set last_sync_at = now() where id = $1", [sessionId]);
}

export async function getOwnedMessage(
  sessionId: string,
  messageId: string,
): Promise<MessageDetail | null> {
  const rows = await sql<MessageRow>(
    "select * from messages where id = $1 and session_id = $2",
    [messageId, sessionId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    ...listItem(row),
    textBody: row.text_body ?? "",
    htmlBody: row.html_body ?? "",
  };
}

export async function markMessageSeen(sessionId: string, messageId: string): Promise<void> {
  await sql("update messages set seen = true where id = $1 and session_id = $2", [
    messageId,
    sessionId,
  ]);
}

export async function reserveEarlyAccess(
  sessionId: string,
  email: string,
  plan: string,
): Promise<void> {
  await sql(
    `insert into early_access (id, session_id, email, plan)
     values ($1, $2, $3, $4)`,
    [randomUUID(), sessionId, email, plan],
  );
}
