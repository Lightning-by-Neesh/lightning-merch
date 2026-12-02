begin;
-- Keep the previous RPC available during the rolling deployment.
create or replace function public.check_order_rate_limit_v2(p_ip_hash text)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  checked_at timestamptz := clock_timestamp();
  used integer;
  started timestamptz;
begin
  if p_ip_hash is null or length(p_ip_hash) <> 64 then
    raise exception 'Invalid network identifier';
  end if;
  insert into public.order_rate_limits as limits (ip_hash, window_started_at)
  values (p_ip_hash, checked_at)
  on conflict (ip_hash) do update set
    attempts = case when limits.window_started_at <= checked_at - interval '15 minutes'
      then 1 else least(limits.attempts + 1, 61) end,
    window_started_at = case when limits.window_started_at <= checked_at - interval '15 minutes'
      then checked_at else limits.window_started_at end
  returning attempts, window_started_at into used, started;
  delete from public.order_rate_limits where window_started_at < checked_at - interval '1 day';
  if used <= 60 then return 0; end if;
  return greatest(1, ceil(extract(epoch from started + interval '15 minutes' - clock_timestamp()))::integer);
end;
$$;
revoke all on function public.check_order_rate_limit_v2(text) from public, anon, authenticated;
grant execute on function public.check_order_rate_limit_v2(text) to service_role;
commit;
