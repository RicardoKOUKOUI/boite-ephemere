export const FREE_MAILBOX_LIMIT = 3;
export const FREE_MESSAGE_LIMIT = 10;
export const BETA_MAILBOX_LIMIT = 8;
export const BETA_MESSAGE_LIMIT = 40;
export const IP_MAILBOX_DAILY_LIMIT = 24;
export const SYNC_MIN_INTERVAL_MS = 3500;
export const MAX_BODY_CHARS = 180_000;

export const PRO_MAILBOX_LIMIT = 100;
export const PRO_MESSAGE_LIMIT = 1000;

export type QuotaTier = boolean | "free" | "beta" | "pro";

function resolveTier(tier: QuotaTier = false): "free" | "beta" | "pro" {
  if (tier === true || tier === "pro") return "pro";
  if (tier === "beta") return "beta";
  return "free";
}

export function mailboxLimitFor(tier: QuotaTier = false): number {
  const resolved = resolveTier(tier);
  if (resolved === "pro") return PRO_MAILBOX_LIMIT;
  if (resolved === "beta") return BETA_MAILBOX_LIMIT;
  return FREE_MAILBOX_LIMIT;
}

export function messageLimitFor(tier: QuotaTier = false): number {
  const resolved = resolveTier(tier);
  if (resolved === "pro") return PRO_MESSAGE_LIMIT;
  if (resolved === "beta") return BETA_MESSAGE_LIMIT;
  return FREE_MESSAGE_LIMIT;
}

export function canCreateMailbox(mailboxCount: number, tier: QuotaTier = false): boolean {
  return mailboxCount < mailboxLimitFor(tier);
}

export function remainingMessageSlots(messageCount: number, tier: QuotaTier = false): number {
  return Math.max(0, messageLimitFor(tier) - messageCount);
}

export function isMessageQuotaReached(messageCount: number, tier: QuotaTier = false): boolean {
  return remainingMessageSlots(messageCount, tier) <= 0;
}
