begin;

alter table public.payhere_attempts add constraint payhere_attempt_status_valid
  check (status in ('pending', 'failed', 'paid', 'charged_back'));

create function public.payhere_checkout_ready()
returns boolean language sql stable security invoker set search_path = ''
as $$ select true $$;

create function public.get_payhere_payment(p_request_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('status', o.payment_status, 'canPay',
    o.fulfillment_status <> 'cancelled' and o.payment_status in ('pending_payment', 'failed')
    and not exists (select 1 from public.payhere_attempts a where a.order_id = o.id and a.status = 'pending'))
  from public.orders o where o.request_id = p_request_id and o.payment_method = 'payhere'
$$;

create function public.check_payhere_fulfillment()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.payment_method = 'payhere' and new.fulfillment_status in ('packed', 'dispatched')
     and old.fulfillment_status is distinct from new.fulfillment_status and new.payment_status <> 'paid' then
    raise exception 'Wait for PayHere to confirm payment before fulfillment.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger require_payhere_payment_before_fulfillment
before update of fulfillment_status on public.orders
for each row execute function public.check_payhere_fulfillment();

create or replace function public.start_payhere_payment(p_request_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  saved public.orders;
  attempt_id uuid;
begin
  select * into saved from public.orders where request_id = p_request_id and payment_method = 'payhere' for update;
  if not found then return '{"http":404}'::jsonb; end if;
  if saved.fulfillment_status = 'cancelled' or saved.payment_status not in ('pending_payment', 'failed')
    or exists (select 1 from public.payhere_attempts where order_id = saved.id and status = 'pending') then
    return '{"http":409}'::jsonb;
  end if;
  insert into public.payhere_attempts (order_id) values (saved.id) returning id into attempt_id;
  if saved.payment_status = 'failed' then
    update public.orders set payment_status = 'pending_payment', version = version + 1,
      updated_at = now(), updated_by = 'PayHere' where id = saved.id;
  end if;
  return jsonb_build_object('http', 200, 'attempt_id', attempt_id, 'order_code', saved.order_code,
    'total_lkr', saved.total_lkr, 'name', saved.customer_name, 'phone', saved.phone,
    'email', saved.email, 'address', saved.residential_address, 'city', saved.payment_city);
end;
$$;

create or replace function public.record_payhere_notification(
  p_attempt uuid, p_payment_id text, p_amount numeric, p_status text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  attempt public.payhere_attempts;
  saved public.orders;
  next_status text;
begin
  if p_amount is null or p_amount <= 0 or p_status is null or p_status not in ('2', '0', '-1', '-2', '-3') or
    (p_status in ('2', '-3') and coalesce(p_payment_id, '') = '') then
    return '{"http":400}'::jsonb;
  end if;
  select * into attempt from public.payhere_attempts where id = p_attempt;
  if not found then return '{"http":404}'::jsonb; end if;
  select * into saved from public.orders where id = attempt.order_id and payment_method = 'payhere' for update;
  if not found or saved.total_lkr <> p_amount then return '{"http":400}'::jsonb; end if;
  select * into attempt from public.payhere_attempts where id = p_attempt for update;

  if p_status in ('2', '-3') and attempt.payment_id is not null and attempt.payment_id <> p_payment_id then
    return '{"http":409}'::jsonb;
  end if;
  if p_status = '0' then return '{"http":200}'::jsonb; end if;
  if p_status in ('-1', '-2') then
    if attempt.status <> 'pending' then return '{"http":200}'::jsonb; end if;
    update public.payhere_attempts set status = 'failed' where id = p_attempt;
    if saved.payment_status <> 'pending_payment' then return '{"http":200}'::jsonb; end if;
    next_status := 'failed';
  elsif p_status = '2' then
    if attempt.status in ('paid', 'charged_back') then return '{"http":200}'::jsonb; end if;
    update public.payhere_attempts set status = 'paid', payment_id = p_payment_id where id = p_attempt;
    if saved.payment_status in ('paid', 'refunded', 'charged_back') then
      insert into public.order_audit_log (order_id, order_code, changed_by, changes)
        values (saved.id, saved.order_code, 'PayHere', jsonb_build_object('additional_payment_id', p_payment_id));
      return '{"http":200}'::jsonb;
    end if;
    next_status := 'paid';
  elsif p_status = '-3' then
    if attempt.status = 'charged_back' then return '{"http":200}'::jsonb; end if;
    update public.payhere_attempts set status = 'charged_back', payment_id = p_payment_id where id = p_attempt;
    if saved.payment_status = 'refunded' or (saved.payment_reference <> '' and saved.payment_reference <> p_payment_id) then
      return '{"http":200}'::jsonb;
    end if;
    next_status := 'charged_back';
  else
    return '{"http":400}'::jsonb;
  end if;

  update public.orders set payment_status = next_status,
    payment_reference = case when next_status in ('paid', 'charged_back') then p_payment_id else payment_reference end,
    version = version + 1, updated_at = now(), updated_by = 'PayHere' where id = saved.id;
  insert into public.order_audit_log (order_id, order_code, changed_by, changes)
    values (saved.id, saved.order_code, 'PayHere', jsonb_build_object('payment_status',
      jsonb_build_object('from', saved.payment_status, 'to', next_status)));
  return jsonb_build_object('http', 200, 'order_code', saved.order_code);
exception when unique_violation then
  -- A provider payment ID can belong to only one checkout attempt.
  return '{"http":409}'::jsonb;
end;
$$;

revoke all on function public.payhere_checkout_ready(), public.get_payhere_payment(uuid),
  public.check_payhere_fulfillment() from public, anon, authenticated;
grant execute on function public.payhere_checkout_ready(), public.get_payhere_payment(uuid),
  public.check_payhere_fulfillment() to service_role;
commit;
