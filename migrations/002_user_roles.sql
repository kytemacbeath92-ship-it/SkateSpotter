alter table profiles add column if not exists email text not null default '';
alter table profiles add column if not exists role text not null default 'user';
alter table profiles add column if not exists created_at timestamptz not null default now();

alter table profiles drop constraint if exists profiles_role_check;
alter table profiles add constraint profiles_role_check check (role in ('user', 'admin'));

create index if not exists profiles_role_idx on profiles (role);

create or replace function profiles_protect_last_admin()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and old.role = 'admin' and new.role is distinct from 'admin' then
    if not exists (
      select 1 from profiles where role = 'admin' and user_id <> old.user_id
    ) then
      raise exception 'cannot remove the last admin';
    end if;
  end if;
  if tg_op = 'DELETE' and old.role = 'admin' then
    if not exists (
      select 1 from profiles where role = 'admin' and user_id <> old.user_id
    ) then
      raise exception 'cannot remove the last admin';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists profiles_protect_last_admin_upd on profiles;
create trigger profiles_protect_last_admin_upd
  before update on profiles
  for each row
  execute procedure profiles_protect_last_admin();

drop trigger if exists profiles_protect_last_admin_del on profiles;
create trigger profiles_protect_last_admin_del
  before delete on profiles
  for each row
  execute procedure profiles_protect_last_admin();
