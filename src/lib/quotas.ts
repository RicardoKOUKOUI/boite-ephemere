export const FREE_MAILBOX_LIMIT = 3;
export const FREE_MESSAGE_LIMIT = 10;
export const IP_MAILBOX_DAILY_LIMIT = 24;
export const SYNC_MIN_INTERVAL_MS = 3500;
export const MAX_BODY_CHARS = 180_000;

export function canCreateMailbox(mailboxCount: number): boolean {
  return mailboxCount < FREE_MAILBOX_LIMIT;
}

export function remainingMessageSlots(messageCount: number): number {
  return Math.max(0, FREE_MESSAGE_LIMIT - messageCount);
}

export function isMessageQuotaReached(messageCount: number): boolean {
  return messageCount >= FREE_MESSAGE_LIMIT;
}
