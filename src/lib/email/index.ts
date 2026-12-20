import { fakeProvider, fakeProviderEnabled } from "./fake";
import { mailTmProvider } from "./mailtm";
import type { EmailProvider } from "./types";

export function getEmailProvider(): EmailProvider {
  if (fakeProviderEnabled()) return fakeProvider;
  return mailTmProvider;
}

export type { EmailProvider, ProviderCredentials } from "./types";
