import { fakeProvider, fakeProviderEnabled } from "./fake";
import { guerrillaProvider } from "./guerrilla";
import { mailTmProvider } from "./mailtm";
import type { EmailProvider, ProviderMailbox } from "./types";

export function getEmailProvider(): EmailProvider {
  if (fakeProviderEnabled()) return fakeProvider;
  return mailTmProvider;
}

export function getEmailProviderById(id: string): EmailProvider {
  if (fakeProviderEnabled() || id === "fake") return fakeProvider;
  if (id === "guerrilla") return guerrillaProvider;
  return mailTmProvider;
}

export async function createMailboxWithFallback(): Promise<{
  provider: EmailProvider;
  mailbox: ProviderMailbox;
}> {
  if (fakeProviderEnabled()) {
    return { provider: fakeProvider, mailbox: await fakeProvider.createMailbox() };
  }
  try {
    return { provider: mailTmProvider, mailbox: await mailTmProvider.createMailbox() };
  } catch {
    return { provider: guerrillaProvider, mailbox: await guerrillaProvider.createMailbox() };
  }
}

export type { EmailProvider, ProviderCredentials } from "./types";
