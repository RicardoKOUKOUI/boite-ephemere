import { randomBytes } from "node:crypto";
import type {
  EmailProvider,
  ProviderCredentials,
  ProviderMailbox,
  ProviderMessage,
  ProviderMessageSummary,
  ProviderResult,
} from "./types";

const MAILTM_BASE = "https://api.mail.tm";

type Hydra<T> = {
  "hydra:member"?: T[];
};

function asList<T>(payload: Hydra<T> | T[] | null | undefined): T[] {
  if (Array.isArray(payload)) return payload;
  return payload?.["hydra:member"] ?? [];
}

type MailTmDomain = { domain: string; isActive: boolean };
type MailTmAccount = { id: string; address: string };
type MailTmToken = { token: string };
type MailTmMessageListItem = {
  id: string;
  from?: { address?: string; name?: string };
  subject?: string;
  intro?: string;
  createdAt?: string;
};
type MailTmMessage = MailTmMessageListItem & {
  text?: string;
  html?: string[] | string;
};

export class MailTmError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function mailtmFetch<T>(
  path: string,
  init: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${MAILTM_BASE}${path}`, {
    ...init,
    headers,
    cache: "no-store",
    signal: init.signal ?? AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    throw new MailTmError("Le fournisseur d'e-mail temporaire est indisponible", response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function randomLocalPart(): string {
  return `ephemere${randomBytes(5).toString("hex")}`;
}

function randomPassword(): string {
  return randomBytes(18).toString("base64url");
}

async function pickDomain(): Promise<string> {
  const data = await mailtmFetch<Hydra<MailTmDomain> | MailTmDomain[]>("/domains");
  const domain = asList(data).find((item) => item.isActive)?.domain;
  if (!domain) {
    throw new MailTmError("Aucun domaine temporaire n'est disponible", 503);
  }
  return domain;
}

async function authenticate(address: string, password: string): Promise<string> {
  const data = await mailtmFetch<MailTmToken>("/token", {
    method: "POST",
    body: JSON.stringify({ address, password }),
  });
  if (!data.token) {
    throw new MailTmError("Authentification auprès du fournisseur impossible", 502);
  }
  return data.token;
}

async function withFreshToken<T>(
  credentials: ProviderCredentials,
  run: (token: string) => Promise<T>,
): Promise<{ result: T; credentials: ProviderCredentials }> {
  try {
    return { result: await run(credentials.token), credentials };
  } catch (error) {
    if (!(error instanceof MailTmError) || error.status !== 401) throw error;
    const token = await authenticate(credentials.address, credentials.password);
    const next = { ...credentials, token };
    return { result: await run(token), credentials: next };
  }
}

function htmlFrom(message: MailTmMessage): string | undefined {
  if (Array.isArray(message.html)) return message.html.join("\n");
  return message.html;
}

export const mailTmProvider: EmailProvider = {
  id: "mailtm",

  async createMailbox(): Promise<ProviderMailbox> {
    const domain = await pickDomain();
    let lastError: unknown;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const address = `${randomLocalPart()}@${domain}`;
      const password = randomPassword();
      try {
        const account = await mailtmFetch<MailTmAccount>("/accounts", {
          method: "POST",
          body: JSON.stringify({ address, password }),
        });
        const token = await authenticate(address, password);
        return {
          address: account.address || address,
          providerAccountId: account.id,
          credentials: { address, password, token },
        };
      } catch (error) {
        lastError = error;
        if (!(error instanceof MailTmError) || (error.status !== 422 && error.status !== 400)) {
          throw error;
        }
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new MailTmError("Création de l'adresse temporaire impossible", 502);
  },

  async refreshCredentials(credentials: ProviderCredentials): Promise<ProviderCredentials> {
    const token = await authenticate(credentials.address, credentials.password);
    return { ...credentials, token };
  },

  async listMessages(
    credentials: ProviderCredentials,
  ): Promise<ProviderResult<ProviderMessageSummary[]>> {
    const { result, credentials: next } = await withFreshToken(credentials, (token) =>
      mailtmFetch<Hydra<MailTmMessageListItem> | MailTmMessageListItem[]>(
        "/messages",
        {},
        token,
      ),
    );
    return {
      credentials: next,
      data: asList(result).map((item) => ({
        providerMessageId: item.id,
        fromAddress: item.from?.address || "inconnu",
        fromName: item.from?.name,
        subject: item.subject?.trim() || "(sans objet)",
        intro: item.intro,
        receivedAt: item.createdAt || new Date().toISOString(),
      })),
    };
  },

  async getMessage(
    credentials: ProviderCredentials,
    providerMessageId: string,
  ): Promise<ProviderResult<ProviderMessage>> {
    if (!/^[A-Za-z0-9-]+$/.test(providerMessageId)) {
      throw new MailTmError("Identifiant de message invalide", 400);
    }
    const { result, credentials: next } = await withFreshToken(credentials, (token) =>
      mailtmFetch<MailTmMessage>(`/messages/${providerMessageId}`, {}, token),
    );
    return {
      credentials: next,
      data: {
        providerMessageId: result.id,
        fromAddress: result.from?.address || "inconnu",
        fromName: result.from?.name,
        subject: result.subject?.trim() || "(sans objet)",
        intro: result.intro,
        receivedAt: result.createdAt || new Date().toISOString(),
        text: result.text,
        html: htmlFrom(result),
      },
    };
  },
};

export async function pingMailTm(): Promise<{ ok: boolean; domain?: string }> {
  try {
    const domain = await pickDomain();
    return { ok: true, domain };
  } catch {
    return { ok: false };
  }
}
