export const FREE_MAILBOX_LIMIT = 3;
export const FREE_MESSAGE_LIMIT = 10;
export const IP_MAILBOX_DAILY_LIMIT = 24;
export const SYNC_MIN_INTERVAL_MS = 3500;
export const MAX_BODY_CHARS = 180_000;

export const PRO_MAILBOX_LIMIT = 100;
export const PRO_MESSAGE_LIMIT = 1000;

export function canCreateMailbox(mailboxCount: number, pro = false): boolean {
  return mailboxCount < (pro ? PRO_MAILBOX_LIMIT : FREE_MAILBOX_LIMIT);
}

export function remainingMessageSlots(messageCount: number, pro = false): number {
  const limit = pro ? PRO_MESSAGE_LIMIT : FREE_MESSAGE_LIMIT;
  return Math.max(0, limit - messageCount);
}

export function isMessageQuotaReached(messageCount: number, pro = false): boolean {
  return remainingMessageSlots(messageCount, pro) <= 0;
}
