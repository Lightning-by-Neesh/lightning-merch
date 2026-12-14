begin;

alter table public.orders add column payment_city text;
alter table public.orders drop constraint orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check
  check (payment_status in ('pending_payment', 'paid', 'failed', 'refunded', 'charged_back'));

create table public.payhere_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id bigint not null references public.orders(id),
  status text not null default 'pending',
  payment_id text,
  created_at timestamptz not null default now()
);
create index payhere_attempts_order_idx on public.payhere_attempts (order_id);
create unique index payhere_one_pending on public.payhere_attempts (order_id) where status = 'pending';
create unique index payhere_payment_id on public.payhere_attempts (payment_id) where payment_id is not null;
alter table public.payhere_attempts enable row level security;
revoke all on public.payhere_attempts from public, anon, authenticated;
grant select, insert, update on public.payhere_attempts to service_role;

create function public.create_payhere_order(
  p_request_id uuid, p_customer_name text, p_phone text, p_email text,
  p_residential_address text, p_consent_given boolean, p_items jsonb,
  p_total_lkr integer, p_city text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  receipt jsonb;
begin
  receipt := public.create_checkout_order(p_request_id, p_customer_name, p_phone,
    p_email, p_residential_address, p_consent_given, p_items, p_total_lkr);
  update public.orders set payment_method = 'payhere', payment_city = p_city
    where request_id = p_request_id;
  return receipt || '{"payment_method":"payhere"}'::jsonb;
end;
$$;

create function public.start_payhere_payment(p_request_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  saved public.orders;
  attempt_id uuid;
begin
  select * into saved from public.orders where request_id = p_request_id and payment_method = 'payhere' for update;
  if not found then return '{"http":404}'::jsonb; end if;
  if saved.payment_status not in ('pending_payment', 'failed')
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

create function public.record_payhere_notification(
  p_attempt uuid, p_payment_id text, p_amount numeric, p_status text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  attempt public.payhere_attempts;
  saved public.orders;
  next_status text;
begin
  select * into attempt from public.payhere_attempts where id = p_attempt;
  if not found then return '{"http":404}'::jsonb; end if;
  select * into saved from public.orders where id = attempt.order_id and payment_method = 'payhere' for update;
  if not found or saved.total_lkr <> p_amount then return '{"http":400}'::jsonb; end if;
  select * into attempt from public.payhere_attempts where id = p_attempt for update;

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
end;
$$;

revoke all on function public.create_payhere_order(uuid, text, text, text, text, boolean, jsonb, integer, text),
  public.start_payhere_payment(uuid), public.record_payhere_notification(uuid, text, numeric, text) from public, anon, authenticated;
grant execute on function public.create_payhere_order(uuid, text, text, text, text, boolean, jsonb, integer, text),
  public.start_payhere_payment(uuid), public.record_payhere_notification(uuid, text, numeric, text) to service_role;
commit;
