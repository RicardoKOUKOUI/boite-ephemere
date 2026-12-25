import { realisticLocalPart } from "./identity";
import type {
  EmailProvider,
  ProviderCredentials,
  ProviderMailbox,
  ProviderMessage,
  ProviderMessageSummary,
  ProviderResult,
} from "./types";

const GUERRILLA_BASE = "https://api.guerrillamail.com/ajax.php";

type GuerrillaMail = {
  mail_id: number | string;
  mail_from?: string;
  mail_subject?: string;
  mail_excerpt?: string;
  mail_body?: string;
  mail_timestamp?: number;
  content_type?: string;
};

type GuerrillaList = {
  list?: GuerrillaMail[];
  email?: string;
  sid_token?: string;
};

async function guerrillaFetch<T>(params: Record<string, string>): Promise<T> {
  const url = new URL(GUERRILLA_BASE);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    throw new Error("Le fournisseur de secours est indisponible");
  }
  return (await response.json()) as T;
}

function receivedAt(message: GuerrillaMail): string {
  const ts = Number(message.mail_timestamp ?? 0);
  if (Number.isFinite(ts) && ts > 0) return new Date(ts * 1000).toISOString();
  return new Date().toISOString();
}

function summary(message: GuerrillaMail): ProviderMessageSummary {
  return {
    providerMessageId: String(message.mail_id),
    fromAddress: message.mail_from || "inconnu",
    subject: message.mail_subject?.trim() || "(sans objet)",
    intro: message.mail_excerpt,
    receivedAt: receivedAt(message),
  };
}

export const guerrillaProvider: EmailProvider = {
  id: "guerrilla",

  async createMailbox(): Promise<ProviderMailbox> {
    const data = await guerrillaFetch<{
      email_addr?: string;
      sid_token?: string;
    }>({
      f: "get_email_address",
      lang: "fr",
    });
    if (!data.email_addr || !data.sid_token) {
      throw new Error("Création Guerrilla Mail impossible");
    }

    let address = data.email_addr;
    let token = data.sid_token;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const renamed = await guerrillaFetch<{
          email_addr?: string;
          sid_token?: string;
          alias_error?: string;
        }>({
          f: "set_email_user",
          email_user: realisticLocalPart(),
          lang: "fr",
          sid_token: token,
        });
        if (renamed.email_addr && !renamed.alias_error) {
          address = renamed.email_addr;
          token = renamed.sid_token || token;
          break;
        }
      } catch {
        // Keep the generated address if the realistic rename is refused.
      }
    }

    return {
      address,
      providerAccountId: token,
      credentials: {
        address,
        password: token,
        token,
      },
    };
  },

  async refreshCredentials(credentials: ProviderCredentials): Promise<ProviderCredentials> {
    return credentials;
  },

  async listMessages(
    credentials: ProviderCredentials,
  ): Promise<ProviderResult<ProviderMessageSummary[]>> {
    const data = await guerrillaFetch<GuerrillaList>({
      f: "get_email_list",
      offset: "0",
      sid_token: credentials.token,
    });
    return {
      credentials: data.sid_token
        ? { ...credentials, token: data.sid_token, password: data.sid_token }
        : credentials,
      data: (data.list ?? []).map(summary),
    };
  },

  async getMessage(
    credentials: ProviderCredentials,
    providerMessageId: string,
  ): Promise<ProviderResult<ProviderMessage>> {
    if (!/^[0-9]+$/.test(providerMessageId)) {
      throw new Error("Identifiant de message invalide");
    }
    const data = await guerrillaFetch<GuerrillaMail & { sid_token?: string }>({
      f: "fetch_email",
      email_id: providerMessageId,
      sid_token: credentials.token,
    });
    const body = data.mail_body ?? "";
    const html = data.content_type === "text/html" || /<\/?[a-z][\s\S]*>/i.test(body);
    return {
      credentials: data.sid_token
        ? { ...credentials, token: data.sid_token, password: data.sid_token }
        : credentials,
      data: {
        ...summary(data),
        text: html ? undefined : body,
        html: html ? body : undefined,
      },
    };
  },
};

export async function pingGuerrilla(): Promise<boolean> {
  try {
    const response = await fetch(`${GUERRILLA_BASE}?f=get_older_list&offset=0`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
