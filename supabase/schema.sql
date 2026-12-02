begin;

create table public.orders (
  id bigint generated always as identity primary key,
  order_code text generated always as ('LTG-' || (1000 + id)::text) stored unique,
  request_id uuid not null unique,
  customer_name text not null,
  phone text not null,
  email text not null,
  residential_address text not null,
  consent_given boolean not null check (consent_given = true),
  consent_at timestamptz not null default now(),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  total_lkr integer not null check (total_lkr > 0),
  payment_method text not null default 'whatsapp_bank_transfer',
  payment_status text not null default 'pending_payment'
    check (payment_status in ('pending_payment', 'paid', 'failed', 'refunded')),
  payment_reference text not null default '',
  fulfillment_status text not null default 'new'
    check (fulfillment_status in ('new', 'packed', 'dispatched', 'cancelled')),
  created_at timestamptz not null default now()
);

create table public.order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  product_slug text not null,
  product_name text not null,
  size text not null,
  quantity integer not null check (quantity > 0),
  unit_price_lkr integer not null check (unit_price_lkr > 0),
  line_total_lkr integer not null check (line_total_lkr > 0),
  unique (order_id, product_slug, size)
);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;

revoke all on table public.orders, public.order_items from public, anon, authenticated;
grant select, insert on table public.orders, public.order_items to service_role;
grant usage on sequence public.orders_id_seq, public.order_items_id_seq to service_role;

-- One RPC call is a single transaction. A failed line insert rolls back the order.
create function public.create_checkout_order(
  p_request_id uuid,
  p_customer_name text,
  p_phone text,
  p_email text,
  p_residential_address text,
  p_consent_given boolean,
  p_items jsonb,
  p_total_lkr integer
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved public.orders%rowtype;
begin
  insert into public.orders (
    request_id, customer_name, phone, email, residential_address, consent_given, items, total_lkr
  )
  values (
    p_request_id, p_customer_name, p_phone, p_email, p_residential_address, p_consent_given, p_items, p_total_lkr
  )
  returning * into saved;

  insert into public.order_items (
    order_id, product_slug, product_name, size, quantity, unit_price_lkr, line_total_lkr
  )
  select saved.id, line.slug, line.name, line.size, line.quantity, line."unitPriceLkr", line."lineTotalLkr"
  from jsonb_to_recordset(p_items) as line(
    slug text, name text, size text, quantity integer, "unitPriceLkr" integer, "lineTotalLkr" integer
  );

  return jsonb_build_object(
    'order_code', saved.order_code,
    'items', saved.items,
    'total_lkr', saved.total_lkr,
    'payment_method', saved.payment_method,
    'payment_status', saved.payment_status,
    'created_at', saved.created_at
  );
end;
$$;

revoke all on function public.create_checkout_order(uuid, text, text, text, text, boolean, jsonb, integer)
  from public, anon, authenticated;
grant execute on function public.create_checkout_order(uuid, text, text, text, text, boolean, jsonb, integer)
  to service_role;

commit;
