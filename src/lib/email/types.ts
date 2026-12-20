export type ProviderCredentials = {
  address: string;
  password: string;
  token: string;
};

export type ProviderMailbox = {
  address: string;
  providerAccountId: string;
  credentials: ProviderCredentials;
};

export type ProviderMessageSummary = {
  providerMessageId: string;
  fromAddress: string;
  fromName?: string;
  subject: string;
  intro?: string;
  receivedAt: string;
};

export type ProviderMessage = ProviderMessageSummary & {
  text?: string;
  html?: string;
};

export type ProviderResult<T> = {
  data: T;
  credentials: ProviderCredentials;
};

export interface EmailProvider {
  readonly id: string;
  createMailbox(): Promise<ProviderMailbox>;
  refreshCredentials(credentials: ProviderCredentials): Promise<ProviderCredentials>;
  listMessages(
    credentials: ProviderCredentials,
  ): Promise<ProviderResult<ProviderMessageSummary[]>>;
  getMessage(
    credentials: ProviderCredentials,
    providerMessageId: string,
  ): Promise<ProviderResult<ProviderMessage>>;
}
