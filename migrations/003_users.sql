create table if not exists users (
  id text primary key,
  email text not null unique,
  display_name text not null default 'Skater',
  role text not null default 'user',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint users_role_check check (role in ('user', 'admin'))
);

create index if not exists users_role_idx on users (role);
create index if not exists users_email_idx on users (email);

create table if not exists local_auth (
  user_id text primary key references users(id) on delete cascade,
  password_hash text not null
);

create table if not exists sessions (
  token text primary key,
  user_id text not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists sessions_user_idx on sessions (user_id);
create index if not exists sessions_expires_idx on sessions (expires_at);

create or replace function users_protect_last_admin()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and old.role = 'admin' and new.role is distinct from 'admin' then
    if not exists (
      select 1 from users where role = 'admin' and id <> old.id
    ) then
      raise exception 'cannot remove the last admin';
    end if;
  end if;
  if tg_op = 'DELETE' and old.role = 'admin' then
    if not exists (
      select 1 from users where role = 'admin' and id <> old.id
    ) then
      raise exception 'cannot remove the last admin';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists users_protect_last_admin_upd on users;
create trigger users_protect_last_admin_upd
  before update on users
  for each row
  execute procedure users_protect_last_admin();

drop trigger if exists users_protect_last_admin_del on users;
create trigger users_protect_last_admin_del
  before delete on users
  for each row
  execute procedure users_protect_last_admin();
