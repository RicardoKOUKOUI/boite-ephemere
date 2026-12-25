import { isProActive, type UserRow } from "./auth";
import {
  BETA_MAILBOX_LIMIT,
  BETA_MESSAGE_LIMIT,
  FREE_MAILBOX_LIMIT,
  FREE_MESSAGE_LIMIT,
  PRO_MAILBOX_LIMIT,
  PRO_MESSAGE_LIMIT,
} from "./quotas";

export type UserRole = "user" | "admin" | "beta";
export type AccessLevel = "free" | "beta" | "pro" | "admin";

export function isUserRole(value: string): value is UserRole {
  return value === "user" || value === "admin" || value === "beta";
}

export function normalizeRole(value: string | null | undefined): UserRole {
  return value && isUserRole(value) ? value : "user";
}

export function accessFor(
  user: Pick<UserRow, "role" | "plan" | "plan_expires_at" | "disabled">,
): AccessLevel {
  if (user.disabled) return "free";
  if (normalizeRole(user.role) === "admin") return "admin";
  if (isProActive(user)) return "pro";
  if (normalizeRole(user.role) === "beta") return "beta";
  return "free";
}

export function quotaTier(access: AccessLevel): "free" | "beta" | "pro" {
  if (access === "admin" || access === "pro") return "pro";
  if (access === "beta") return "beta";
  return "free";
}

export function limitsFor(access: AccessLevel): {
  mailboxes: number;
  messages: number;
} {
  const tier = quotaTier(access);
  if (tier === "pro") {
    return { mailboxes: PRO_MAILBOX_LIMIT, messages: PRO_MESSAGE_LIMIT };
  }
  if (tier === "beta") {
    return { mailboxes: BETA_MAILBOX_LIMIT, messages: BETA_MESSAGE_LIMIT };
  }
  return { mailboxes: FREE_MAILBOX_LIMIT, messages: FREE_MESSAGE_LIMIT };
}

export function sessionPlanFor(access: AccessLevel): "free" | "pro" {
  return access === "admin" || access === "pro" ? "pro" : "free";
}
