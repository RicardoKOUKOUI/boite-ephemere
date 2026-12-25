create table if not exists users (
  id text primary key,
  email text not null unique,
  name text,
  password_hash text,
  google_sub text unique,
  plan text not null default 'free',
  plan_expires_at timestamptz,
  created_at timestamptz not null default now()
);

alter table sessions add column if not exists user_id text references users(id);
create index if not exists sessions_user_id_idx on sessions (user_id);

create table if not exists payments (
  id text primary key,
  user_id text not null references users(id),
  session_id text references sessions(id),
  provider text not null,
  provider_ref text,
  plan text not null,
  amount integer not null,
  currency text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists payments_user_id_idx on payments (user_id);
create unique index if not exists payments_provider_ref_idx on payments (provider, provider_ref);
