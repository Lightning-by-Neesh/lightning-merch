begin;
alter table public.orders
  add column if not exists whatsapp_sent_at timestamptz,
  add column if not exists whatsapp_sent_by text not null default '';

create or replace function public.edit_admin_order(
  p_code text, p_version integer, p_editor text, p_update jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  original public.orders;
  saved public.orders;
  difference jsonb;
  sent_at timestamptz;
  sent_by text;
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
  sent_at := original.whatsapp_sent_at;
  sent_by := original.whatsapp_sent_by;
  if p_update ? 'whatsapp_sent' then
    if jsonb_typeof(p_update->'whatsapp_sent') is distinct from 'boolean' then
      return jsonb_build_object('status', 400, 'error', 'Invalid WhatsApp outreach status.');
    end if;
    if not (p_update->>'whatsapp_sent')::boolean then
      sent_at := null;
      sent_by := '';
    elsif sent_at is null then
      sent_at := now();
      sent_by := p_editor;
    end if;
    if sent_at is distinct from original.whatsapp_sent_at or sent_by is distinct from original.whatsapp_sent_by then
      difference := coalesce(difference, '{}'::jsonb) ||
        jsonb_build_object('whatsapp_sent_at', jsonb_build_object('from', original.whatsapp_sent_at, 'to', sent_at));
    elsif difference is null and p_update = jsonb_build_object('whatsapp_sent', p_update->'whatsapp_sent') then
      return jsonb_build_object('status', 200, 'order', to_jsonb(original) - 'request_id');
    end if;
  end if;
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
    whatsapp_sent_at = sent_at, whatsapp_sent_by = sent_by,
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
