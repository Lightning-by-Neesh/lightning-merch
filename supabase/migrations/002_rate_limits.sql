begin;
create table if not exists public.order_rate_limits (
  ip_hash text primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 1 check (attempts > 0)
);
alter table public.order_rate_limits enable row level security;
revoke all on public.order_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.order_rate_limits to service_role;

create or replace function public.check_order_rate_limit(p_ip_hash text)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare used integer;
begin
  if p_ip_hash is null or length(p_ip_hash) <> 64 then
    raise exception 'Invalid network identifier';
  end if;
  insert into public.order_rate_limits as limits (ip_hash)
  values (p_ip_hash)
  on conflict (ip_hash) do update set
    attempts = case when limits.window_started_at <= now() - interval '15 minutes'
      then 1 else least(limits.attempts + 1, 11) end,
    window_started_at = case when limits.window_started_at <= now() - interval '15 minutes'
      then now() else limits.window_started_at end
  returning attempts into used;
  delete from public.order_rate_limits where window_started_at < now() - interval '1 day';
  return used <= 10;
end;
$$;
revoke all on function public.check_order_rate_limit(text) from public, anon, authenticated;
grant execute on function public.check_order_rate_limit(text) to service_role;
commit;
