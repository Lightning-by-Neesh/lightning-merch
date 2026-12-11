begin;

create table public.space_passes (
  id bigint generated always as identity primary key,
  pass_code text generated always as ('BOLT-' || (1000 + id)::text) stored unique,
  request_id uuid not null unique,
  space_id text not null,
  runner_name text not null check (char_length(runner_name) between 2 and 120),
  pace text not null check (pace in ('04:30', '05:15', '06:00')),
  consent_at timestamptz not null default now()
);

alter table public.space_passes enable row level security;
revoke all on public.space_passes from public, anon, authenticated;
grant select, insert on public.space_passes to service_role;
grant usage on sequence public.space_passes_id_seq to service_role;

create function public.reserve_space_pass(
  p_request_id uuid,
  p_space_id text,
  p_starts_at timestamptz,
  p_runner_name text,
  p_pace text
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved public.space_passes%rowtype;
begin
  if p_starts_at <= now() then
    raise no_data_found;
  end if;

  insert into public.space_passes (request_id, space_id, runner_name, pace)
  values (p_request_id, p_space_id, p_runner_name, p_pace)
  on conflict (request_id) do nothing
  returning * into saved;

  if not found then
    select * into strict saved from public.space_passes where request_id = p_request_id;
    if saved.space_id <> p_space_id or saved.runner_name <> p_runner_name or saved.pace <> p_pace then
      raise unique_violation;
    end if;
  end if;

  return saved.pass_code;
end;
$$;

revoke all on function public.reserve_space_pass(uuid, text, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.reserve_space_pass(uuid, text, timestamptz, text, text) to service_role;

commit;
