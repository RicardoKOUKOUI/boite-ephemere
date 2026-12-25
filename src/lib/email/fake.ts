import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "../db";
import { realisticLocalPart } from "./identity";
import type {
  EmailProvider,
  ProviderCredentials,
  ProviderMailbox,
  ProviderMessage,
  ProviderMessageSummary,
  ProviderResult,
} from "./types";

type SimRow = {
  id: string;
  mailbox_address: string;
  from_address: string;
  from_name: string | null;
  subject: string;
  text_body: string;
  html_body: string | null;
  received_at: string | Date;
};

export function fakeProviderEnabled(): boolean {
  return (
    process.env.EMAIL_PROVIDER === "fake" && process.env.ALLOW_FAKE_PROVIDER === "1"
  );
}

export const fakeProvider: EmailProvider = {
  id: "fake",

  async createMailbox(): Promise<ProviderMailbox> {
    const address = `${realisticLocalPart()}@boite-ephemere.test`;
    return {
      address,
      providerAccountId: randomUUID(),
      credentials: {
        address,
        password: randomBytes(12).toString("hex"),
        token: randomBytes(12).toString("hex"),
      },
    };
  },

  async refreshCredentials(credentials: ProviderCredentials): Promise<ProviderCredentials> {
    return credentials;
  },

  async listMessages(
    credentials: ProviderCredentials,
  ): Promise<ProviderResult<ProviderMessageSummary[]>> {
    const rows = await sql<SimRow>(
      "select * from sim_messages where mailbox_address = $1 order by received_at desc",
      [credentials.address],
    );
    return {
      credentials,
      data: rows.map((row) => ({
        providerMessageId: row.id,
        fromAddress: row.from_address,
        fromName: row.from_name ?? undefined,
        subject: row.subject,
        intro: row.text_body.slice(0, 140),
        receivedAt: new Date(row.received_at).toISOString(),
      })),
    };
  },

  async getMessage(
    credentials: ProviderCredentials,
    providerMessageId: string,
  ): Promise<ProviderResult<ProviderMessage>> {
    const rows = await sql<SimRow>(
      "select * from sim_messages where mailbox_address = $1 and id = $2",
      [credentials.address, providerMessageId],
    );
    const row = rows[0];
    if (!row) throw new Error("Message introuvable");
    return {
      credentials,
      data: {
        providerMessageId: row.id,
        fromAddress: row.from_address,
        fromName: row.from_name ?? undefined,
        subject: row.subject,
        intro: row.text_body.slice(0, 140),
        receivedAt: new Date(row.received_at).toISOString(),
        text: row.text_body,
        html: row.html_body ?? undefined,
      },
    };
  },
};

export async function deliverFakeMessage(input: {
  address: string;
  fromAddress?: string;
  fromName?: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<string> {
  const id = randomUUID();
  await sql(
    `insert into sim_messages
      (id, mailbox_address, from_address, from_name, subject, text_body, html_body)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      input.address,
      input.fromAddress ?? "noreply@exemple.test",
      input.fromName ?? "Service Exemple",
      input.subject,
      input.text,
      input.html ?? null,
    ],
  );
  return id;
}
