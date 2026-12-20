create table if not exists session_locks (
  session_id text primary key references sessions(id),
  locked_count integer not null default 0,
  updated_at timestamptz not null default now()
);
