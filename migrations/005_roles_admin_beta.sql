alter table users add column if not exists role text not null default 'user';
alter table users add column if not exists disabled boolean not null default false;

create index if not exists users_role_idx on users (role);
