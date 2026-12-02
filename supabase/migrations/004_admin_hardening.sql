begin;
alter table public.orders
  add column if not exists version integer not null default 1,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists updated_by text not null default '';

create table if not exists public.order_audit_log (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  order_code text not null,
  changed_by text not null,
  changed_at timestamptz not null default now(),
  changes jsonb not null
);
alter table public.order_audit_log enable row level security;
revoke all on public.order_audit_log from public, anon, authenticated, service_role;
grant select, insert on public.order_audit_log to service_role;
grant usage on sequence public.order_audit_log_id_seq to service_role;

create or replace function public.edit_admin_order(
  p_code text, p_version integer, p_editor text, p_update jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  original public.orders;
  saved public.orders;
  difference jsonb;
begin
  select * into original from public.orders where order_code = p_code for update;
  if not found then return jsonb_build_object('status', 404); end if;
  if original.version <> p_version then return jsonb_build_object('status', 409); end if;
  if original.payment_status = 'pending_payment' and p_update->>'payment_status' = 'refunded' then
    return jsonb_build_object('status', 400, 'error', 'An unpaid order cannot be refunded.');
  end if;
  select jsonb_object_agg(key, jsonb_build_object('from', to_jsonb(original)->key, 'to', value))
    into difference from jsonb_each(p_update)
    where key in ('payment_status', 'fulfillment_status', 'payment_reference', 'phone', 'email', 'residential_address')
      and (to_jsonb(original)->key) is distinct from value;
  if difference is null then
    return jsonb_build_object('status', 400, 'error', 'No changes supplied.');
  end if;

  update public.orders set
    payment_status = coalesce(p_update->>'payment_status', original.payment_status),
    fulfillment_status = coalesce(p_update->>'fulfillment_status', original.fulfillment_status),
    payment_reference = coalesce(p_update->>'payment_reference', original.payment_reference),
    phone = coalesce(p_update->>'phone', original.phone),
    email = coalesce(p_update->>'email', original.email),
    residential_address = coalesce(p_update->>'residential_address', original.residential_address),
    version = p_version + 1, updated_at = now(), updated_by = p_editor
    where order_code = p_code and version = p_version returning * into saved;
  if not found then return jsonb_build_object('status', 409); end if;
  insert into public.order_audit_log (order_id, order_code, changed_by, changes)
    values (saved.id, saved.order_code, p_editor, difference);
  return jsonb_build_object('status', 200, 'order', to_jsonb(saved) - 'request_id');
end;
$$;
revoke all on function public.edit_admin_order(text, integer, text, jsonb) from public, anon, authenticated;
grant execute on function public.edit_admin_order(text, integer, text, jsonb) to service_role;
commit;
