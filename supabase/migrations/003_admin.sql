begin;
create table if not exists public.admin_login_limits (
  ip_hash text primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 1 check (attempts > 0)
);
alter table public.admin_login_limits enable row level security;
revoke all on public.admin_login_limits from public, anon, authenticated;
grant select, insert, update, delete on public.admin_login_limits to service_role;

create or replace function public.check_admin_login_limit(p_ip_hash text)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare used integer;
begin
  if p_ip_hash is null or length(p_ip_hash) <> 64 then
    raise exception 'Invalid network identifier';
  end if;
  insert into public.admin_login_limits as limits (ip_hash)
  values (p_ip_hash)
  on conflict (ip_hash) do update set
    attempts = case when limits.window_started_at <= now() - interval '15 minutes'
      then 1 else least(limits.attempts + 1, 11) end,
    window_started_at = case when limits.window_started_at <= now() - interval '15 minutes'
      then now() else limits.window_started_at end
  returning attempts into used;
  delete from public.admin_login_limits where window_started_at < now() - interval '1 day';
  return used <= 10;
end;
$$;
revoke all on function public.check_admin_login_limit(text) from public, anon, authenticated;
grant execute on function public.check_admin_login_limit(text) to service_role;
grant update on public.orders to service_role;
create table if not exists public.sheet_sync_lock (
  id integer primary key check (id = 1),
  owner uuid not null,
  expires_at timestamptz not null
);
alter table public.sheet_sync_lock enable row level security;
revoke all on public.sheet_sync_lock from public, anon, authenticated;
grant select, insert, update, delete on public.sheet_sync_lock to service_role;
create or replace function public.acquire_sheet_sync_lock(p_owner uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare acquired integer;
begin
  insert into public.sheet_sync_lock as locks (id,owner,expires_at)
  values (1,p_owner,now()+interval '30 seconds')
  on conflict (id) do update set owner=excluded.owner, expires_at=excluded.expires_at
  where locks.expires_at < now()
  returning id into acquired;
  return acquired is not null;
end;
$$;
revoke all on function public.acquire_sheet_sync_lock(uuid) from public, anon, authenticated;
grant execute on function public.acquire_sheet_sync_lock(uuid) to service_role;
commit;
