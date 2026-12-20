create table if not exists app_secrets (
  name text primary key,
  value text not null,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  id text primary key,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_sync_at timestamptz,
  plan text not null default 'free'
);

create table if not exists mailboxes (
  id text primary key,
  session_id text not null references sessions(id),
  address text not null unique,
  provider text not null,
  provider_account_id text not null,
  credentials_encrypted text not null,
  created_at timestamptz not null default now()
);

create index if not exists mailboxes_session_id_idx on mailboxes (session_id);

create table if not exists messages (
  id text primary key,
  session_id text not null references sessions(id),
  mailbox_id text not null references mailboxes(id),
  provider_message_id text not null,
  from_address text not null,
  from_name text,
  subject text not null,
  intro text,
  text_body text,
  html_body text,
  otp_code text,
  received_at timestamptz not null,
  seen boolean not null default false,
  unique (mailbox_id, provider_message_id)
);

create index if not exists messages_session_id_idx on messages (session_id);
create index if not exists messages_mailbox_id_idx on messages (mailbox_id);

create table if not exists early_access (
  id text primary key,
  session_id text not null references sessions(id),
  email text not null,
  plan text not null,
  created_at timestamptz not null default now()
);

create index if not exists early_access_session_id_idx on early_access (session_id);

create table if not exists ip_usage (
  ip_hash text not null,
  day date not null,
  mailboxes_created integer not null default 0,
  primary key (ip_hash, day)
);

create table if not exists sim_messages (
  id text primary key,
  mailbox_address text not null,
  from_address text not null,
  from_name text,
  subject text not null,
  text_body text not null,
  html_body text,
  received_at timestamptz not null default now()
);

create index if not exists sim_messages_mailbox_address_idx on sim_messages (mailbox_address);
