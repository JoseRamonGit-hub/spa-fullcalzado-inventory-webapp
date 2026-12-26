-- Entrega 12 (#147): Registrar una Venta ordinaria atómica via api.confirm_sale
-- Adds commercial surcharge & rate to public.sales, exact allocated total_ves and line_number
-- to public.transactions, idempotency via sales.sale_requests, internal inventory.apply_commercial_exit,
-- and updates sales/api views so total billed includes surcharge while products remain separate.

-- 1. Extend public.sales with rate and commercial surcharge
alter table public.sales
  add column if not exists exchange_rate numeric(12,4),
  add column if not exists surcharge_usd numeric(12,2) not null default 0,
  add column if not exists surcharge_ves numeric(12,2) not null default 0;

alter table public.sales
  add constraint sales_exchange_rate_check
    check (exchange_rate is null or exchange_rate > 0),
  add constraint sales_surcharge_usd_check
    check (surcharge_usd >= 0 and surcharge_usd = round(surcharge_usd, 2)),
  add constraint sales_surcharge_ves_check
    check (surcharge_ves >= 0 and surcharge_ves = round(surcharge_ves, 2)),
  add constraint sales_surcharge_consistency_check
    check ((surcharge_usd = 0 and surcharge_ves = 0) or surcharge_usd > 0);

-- 2. Allow exact allocated total_ves and deterministic line_number on public.transactions
alter table public.transactions
  alter column total_ves drop expression;

alter table public.transactions
  alter column total_ves set not null,
  add column if not exists line_number integer,
  add constraint transactions_total_ves_check
    check (total_ves >= 0 and total_ves = round(total_ves, 2)),
  add constraint transactions_line_number_check
    check (line_number is null or line_number > 0);

create or replace function sales.default_transaction_total_ves()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.total_ves is null then
    new.total_ves := round(new.price_ves * new.quantity, 2);
  end if;
  return new;
end;
$$;

revoke all on function sales.default_transaction_total_ves() from public, anon, authenticated;

create or replace trigger default_transaction_total_ves
  before insert on public.transactions
  for each row
  execute function sales.default_transaction_total_ves();

-- 3. Internal idempotency table for confirmed sales
create table sales.sale_requests (
  business_id uuid not null,
  user_id uuid not null,
  request_id uuid not null,
  sale_id uuid,
  request_payload jsonb not null,
  created_at timestamptz not null default now(),
  constraint sale_requests_pkey primary key (business_id, user_id, request_id),
  constraint sale_requests_business_sale_fkey
    foreign key (business_id, sale_id)
    references public.sales (business_id, id)
    on delete cascade,
  constraint sale_requests_user_id_fkey
    foreign key (user_id)
    references public.users (id)
    on delete cascade
);

alter table sales.sale_requests enable row level security;

revoke all on table sales.sale_requests from public, anon, authenticated;

-- 4. Inventory-owned commercial exit capability (internal, non-public)
create or replace function inventory.apply_commercial_exit(
  p_business_id uuid,
  p_product_id uuid,
  p_quantity integer,
  p_price_usd numeric,
  p_user_id uuid,
  p_sale_id uuid,
  p_return_id uuid,
  p_date date,
  p_time time without time zone,
  p_created_at timestamptz
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products%rowtype;
  v_recorded_at timestamptz;
  v_local_time timestamp;
  v_movement_id uuid;
begin
  select * into v_product
  from public.products
  where business_id = p_business_id and id = p_product_id
  for update;

  if not found then
    raise exception 'Producto inexistente o perteneciente a otro negocio';
  end if;

  if v_product.stock < p_quantity then
    raise exception 'Existencia insuficiente para el producto %', v_product.code;
  end if;

  v_recorded_at := inventory.stock_movement_time(
    p_business_id,
    p_product_id,
    coalesce(p_created_at, now())
  );
  v_local_time := case
    when v_recorded_at = p_created_at then p_date + p_time
    else v_recorded_at at time zone 'America/Caracas'
  end;

  update public.products
  set stock = stock - p_quantity,
      updated_at = greatest(now(), v_recorded_at)
  where business_id = p_business_id and id = p_product_id;

  insert into public.inventory_movements (
    business_id, type, product_id, quantity, user_id, date, time, created_at,
    sale_id, return_id, stock_before, price_usd
  ) values (
    p_business_id, 'exit', p_product_id, p_quantity, p_user_id,
    v_local_time::date, v_local_time::time, v_recorded_at,
    p_sale_id, p_return_id, v_product.stock, p_price_usd
  )
  returning id into v_movement_id;

  return v_movement_id;
end;
$$;

revoke all on function inventory.apply_commercial_exit(
  uuid, uuid, integer, numeric, uuid, uuid, uuid, date, time without time zone, timestamptz
) from public, anon, authenticated;

create or replace function private.process_sale_transaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform inventory.apply_commercial_exit(
    new.business_id,
    new.product_id,
    new.quantity,
    new.price_usd,
    new.user_id,
    new.sale_id,
    new.return_id,
    new.date,
    new.time,
    new.created_at
  );
  return new;
end;
$$;

-- 5. Update sales/api views with line_number ordering, surcharge, and product subtotals
create or replace view sales.sale_lines with (security_invoker = 'true') as
select
  t.id,
  t.business_id,
  case
    when t.sale_id is not null then 'sale:'::text || t.sale_id::text
    else 'legacy:'::text || t.id::text
  end as sale_record_id,
  t.sale_id,
  case
    when t.sale_id is not null then 'sale'::text
    else 'legacy'::text
  end as source_kind,
  t.product_id,
  coalesce(t.product_code, p.code::text) as product_code,
  coalesce(t.product_description, p.description::text) as product_description,
  (t.product_code is null or t.product_description is null) as is_current_product_reference,
  t.quantity,
  t.price_usd,
  t.price_ves,
  t.total_usd,
  t.total_ves,
  t.exchange_rate,
  t.user_id,
  t.date,
  t.time,
  t.created_at,
  t.line_number
from public.transactions t
join public.products p
  on p.business_id = t.business_id
 and p.id = t.product_id
where t.return_id is null;

create or replace view api.sale_lines with (security_invoker = 'true') as
select
  id,
  business_id,
  sale_record_id,
  sale_id,
  source_kind,
  product_id,
  product_code,
  product_description,
  is_current_product_reference,
  quantity,
  price_usd,
  price_ves,
  total_usd,
  total_ves,
  exchange_rate,
  user_id,
  date,
  time,
  created_at,
  line_number
from sales.sale_lines;

create or replace view sales.sales with (security_invoker = 'true') as
select
  'sale:'::text || s.id::text as id,
  s.business_id,
  s.id as sale_id,
  'sale'::text as source_kind,
  s.user_id,
  u.fullname::text as seller_fullname,
  s.date,
  s.time,
  s.created_at,
  coalesce(s.exchange_rate, agg.exchange_rate) as exchange_rate,
  agg.line_count,
  agg.quantity,
  agg.products_total_usd + s.surcharge_usd as total_usd,
  agg.products_total_ves + s.surcharge_ves as total_ves,
  agg.lines,
  co.id as cashea_order_id,
  co.order_number as cashea_order_number,
  co.status as cashea_order_status,
  co.void_reason as cashea_order_void_reason,
  rr.id as replacement_return_id,
  rr.date as replacement_return_date,
  orr.id as origin_return_id,
  orr.date as origin_return_date,
  agg.products_total_usd,
  agg.products_total_ves,
  s.surcharge_usd,
  s.surcharge_ves
from public.sales s
join lateral (
  select
    min(l.exchange_rate)::numeric(12,4) as exchange_rate,
    count(*)::integer as line_count,
    sum(l.quantity)::integer as quantity,
    sum(l.total_usd) as products_total_usd,
    sum(l.total_ves) as products_total_ves,
    jsonb_agg(
      jsonb_build_object(
        'id', l.id,
        'product_id', l.product_id,
        'product_code', l.product_code,
        'product_description', l.product_description,
        'is_current_product_reference', l.is_current_product_reference,
        'quantity', l.quantity,
        'price_usd', l.price_usd,
        'price_ves', l.price_ves,
        'total_usd', l.total_usd,
        'total_ves', l.total_ves
      )
      order by coalesce(l.line_number, 2147483647), l.created_at, l.id
    ) as lines
  from sales.sale_lines l
  where l.business_id = s.business_id
    and l.sale_id = s.id
  having count(*) > 0
) agg on true
left join public.users u on u.id = s.user_id
left join lateral (
  select o.id, o.order_number, o.status, o.void_reason
  from public.cashea_orders o
  where o.business_id = s.business_id
    and o.sale_id = s.id
    and (o.status <> 'voided'::public.cashea_order_status or o.void_reason = 'customer_return'::public.cashea_void_reason)
  order by
    case when o.status <> 'voided'::public.cashea_order_status then 0 else 1 end,
    o.created_at desc,
    o.id desc
  limit 1
) co on true
left join lateral (
  select r.id, r.date
  from public.returns r
  where r.business_id = s.business_id
    and r.replacement_sale_id = s.id
  order by r.created_at desc, r.id desc
  limit 1
) rr on true
left join lateral (
  select r.id, r.date
  from public.returns r
  where r.business_id = s.business_id
    and r.origin_sale_id = s.id
  order by r.created_at desc, r.id desc
  limit 1
) orr on true
union all
select
  l.sale_record_id as id,
  l.business_id,
  null::uuid as sale_id,
  l.source_kind,
  l.user_id,
  u.fullname::text as seller_fullname,
  l.date,
  l.time,
  l.created_at,
  l.exchange_rate,
  1 as line_count,
  l.quantity,
  l.total_usd::numeric as total_usd,
  l.total_ves::numeric as total_ves,
  jsonb_build_array(
    jsonb_build_object(
      'id', l.id,
      'product_id', l.product_id,
      'product_code', l.product_code,
      'product_description', l.product_description,
      'is_current_product_reference', l.is_current_product_reference,
      'quantity', l.quantity,
      'price_usd', l.price_usd,
      'price_ves', l.price_ves,
      'total_usd', l.total_usd,
      'total_ves', l.total_ves
    )
  ) as lines,
  null::uuid as cashea_order_id,
  null::text as cashea_order_number,
  null::public.cashea_order_status as cashea_order_status,
  null::public.cashea_void_reason as cashea_order_void_reason,
  null::uuid as replacement_return_id,
  null::date as replacement_return_date,
  null::uuid as origin_return_id,
  null::date as origin_return_date,
  l.total_usd::numeric as products_total_usd,
  l.total_ves::numeric as products_total_ves,
  0::numeric(12,2) as surcharge_usd,
  0::numeric(12,2) as surcharge_ves
from sales.sale_lines l
left join public.users u on u.id = l.user_id
where l.sale_id is null;

create or replace view api.sales with (security_invoker = 'true') as
select
  id,
  business_id,
  sale_id,
  source_kind,
  user_id,
  seller_fullname,
  date,
  time,
  created_at,
  exchange_rate,
  line_count,
  quantity,
  total_usd,
  total_ves,
  lines,
  cashea_order_id,
  cashea_order_number,
  cashea_order_status,
  cashea_order_void_reason,
  replacement_return_id,
  replacement_return_date,
  origin_return_id,
  origin_return_date,
  products_total_usd,
  products_total_ves,
  surcharge_usd,
  surcharge_ves
from sales.sales;

create or replace view sales.billed_operations with (security_invoker = 'true') as
select
  'sale:'::text || s.id::text as id,
  s.business_id,
  'sale'::text as operation_kind,
  true as counts_as_sale,
  exists (
    select 1
    from public.returns rr
    where rr.business_id = s.business_id
      and rr.replacement_sale_id = s.id
  ) as is_replacement_sale,
  s.id as sale_id,
  null::uuid as return_id,
  s.user_id,
  s.date,
  s.time,
  s.created_at,
  coalesce(s.exchange_rate, agg.exchange_rate) as exchange_rate,
  agg.line_count,
  agg.units,
  agg.products_total_usd + s.surcharge_usd as total_usd,
  agg.products_total_ves + s.surcharge_ves as total_ves,
  agg.products_total_usd,
  agg.products_total_ves,
  s.surcharge_usd,
  s.surcharge_ves
from public.sales s
join lateral (
  select
    min(t.exchange_rate)::numeric(12,4) as exchange_rate,
    count(*)::integer as line_count,
    sum(t.quantity)::integer as units,
    sum(t.total_usd) as products_total_usd,
    sum(t.total_ves) as products_total_ves
  from public.transactions t
  where t.business_id = s.business_id
    and t.sale_id = s.id
    and t.return_id is null
  having count(*) > 0
) agg on true
union all
select
  'legacy:'::text || t.id::text as id,
  t.business_id,
  'legacy_sale'::text as operation_kind,
  true as counts_as_sale,
  false as is_replacement_sale,
  null::uuid as sale_id,
  null::uuid as return_id,
  t.user_id,
  t.date,
  t.time,
  t.created_at,
  t.exchange_rate,
  1 as line_count,
  t.quantity as units,
  t.total_usd::numeric as total_usd,
  t.total_ves::numeric as total_ves,
  t.total_usd::numeric as products_total_usd,
  t.total_ves::numeric as products_total_ves,
  0::numeric(12,2) as surcharge_usd,
  0::numeric(12,2) as surcharge_ves
from public.transactions t
where t.sale_id is null
  and t.return_id is null
union all
select
  'exchange:'::text || r.id::text as id,
  r.business_id,
  'exchange'::text as operation_kind,
  false as counts_as_sale,
  false as is_replacement_sale,
  null::uuid as sale_id,
  r.id as return_id,
  r.user_id,
  r.date,
  r.time,
  r.created_at,
  r.exchange_rate,
  agg.line_count,
  agg.units,
  agg.products_total_usd as total_usd,
  agg.products_total_ves as total_ves,
  agg.products_total_usd,
  agg.products_total_ves,
  0::numeric(12,2) as surcharge_usd,
  0::numeric(12,2) as surcharge_ves
from public.returns r
join lateral (
  select
    count(*)::integer as line_count,
    sum(t.quantity)::integer as units,
    sum(t.total_usd) as products_total_usd,
    sum(t.total_ves) as products_total_ves
  from public.transactions t
  where t.business_id = r.business_id
    and t.return_id = r.id
    and t.sale_id is null
  having count(*) > 0
) agg on true;

create or replace view api.billed_operations with (security_invoker = 'true') as
select
  id,
  business_id,
  operation_kind,
  counts_as_sale,
  is_replacement_sale,
  sale_id,
  return_id,
  user_id,
  date,
  time,
  created_at,
  exchange_rate,
  line_count,
  units,
  total_usd,
  total_ves,
  products_total_usd,
  products_total_ves,
  surcharge_usd,
  surcharge_ves
from sales.billed_operations;

-- 6. Receipt builder & atomic confirmation RPC
create or replace function sales.sale_receipt(
  p_business_id uuid,
  p_sale_id uuid
) returns table (
  sale_id uuid,
  business_id uuid,
  user_id uuid,
  date date,
  "time" time without time zone,
  created_at timestamptz,
  exchange_rate numeric(12,4),
  products_total_usd numeric(12,2),
  products_total_ves numeric(12,2),
  surcharge_usd numeric(12,2),
  surcharge_ves numeric(12,2),
  total_usd numeric(12,2),
  total_ves numeric(12,2),
  lines jsonb
)
language sql
set search_path = ''
as $$
  select
    s.id as sale_id,
    s.business_id,
    s.user_id,
    s.date,
    s.time,
    s.created_at,
    coalesce(s.exchange_rate, agg.exchange_rate) as exchange_rate,
    agg.products_total_usd::numeric(12,2),
    agg.products_total_ves::numeric(12,2),
    s.surcharge_usd,
    s.surcharge_ves,
    (agg.products_total_usd + s.surcharge_usd)::numeric(12,2) as total_usd,
    (agg.products_total_ves + s.surcharge_ves)::numeric(12,2) as total_ves,
    agg.lines
  from public.sales s
  join lateral (
    select
      min(t.exchange_rate)::numeric(12,4) as exchange_rate,
      sum(t.total_usd) as products_total_usd,
      sum(t.total_ves) as products_total_ves,
      jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'line_number', t.line_number,
          'product_id', t.product_id,
          'product_code', t.product_code,
          'product_description', t.product_description,
          'quantity', t.quantity,
          'price_usd', t.price_usd,
          'price_ves', t.price_ves,
          'total_usd', t.total_usd,
          'total_ves', t.total_ves
        )
        order by coalesce(t.line_number, 2147483647), t.created_at, t.id
      ) as lines
    from public.transactions t
    where t.business_id = s.business_id
      and t.sale_id = s.id
      and t.return_id is null
  ) agg on true
  where s.business_id = p_business_id
    and s.id = p_sale_id;
$$;

revoke all on function sales.sale_receipt(uuid, uuid) from public, anon, authenticated;

create or replace function sales.confirm_sale(
  p_business_id uuid,
  p_request_id uuid,
  p_lines jsonb,
  p_exchange_rate numeric,
  p_surcharge_usd numeric default 0
) returns table (
  sale_id uuid,
  business_id uuid,
  user_id uuid,
  date date,
  "time" time without time zone,
  created_at timestamptz,
  exchange_rate numeric(12,4),
  products_total_usd numeric(12,2),
  products_total_ves numeric(12,2),
  surcharge_usd numeric(12,2),
  surcharge_ves numeric(12,2),
  total_usd numeric(12,2),
  total_ves numeric(12,2),
  lines jsonb
)
language plpgsql
security definer
set search_path = ''
as $_$
declare
  v_actor uuid := (select auth.uid());
  v_exchange_rate numeric(12,4);
  v_surcharge_usd numeric(12,2);
  v_surcharge_ves numeric(12,2);
  v_line jsonb;
  v_number integer;
  v_product_id uuid;
  v_quantity integer;
  v_price_usd numeric(12,2);
  v_line_total_usd numeric(12,2);
  v_product_ids uuid[] := '{}';
  v_quantities integer[] := '{}';
  v_prices_usd numeric(12,2)[] := '{}';
  v_line_totals_usd numeric[] := '{}';
  v_normalized_lines jsonb := '[]'::jsonb;
  v_request_payload jsonb;
  v_request sales.sale_requests%rowtype;
  v_distinct_product_ids uuid[];
  v_locked_count integer;
  v_alloc_inputs numeric[];
  v_alloc_ves numeric[];
  v_line_count integer;
  v_now timestamptz;
  v_date date;
  v_time time without time zone;
  v_sale_id uuid;
  v_idx integer;
  v_price_ves numeric(12,2);
begin
  perform private.require_business_permission(p_business_id, 'operations.use');

  if p_request_id is null then
    raise exception 'Falta la clave de confirmación de la Venta.';
  end if;

  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'La Venta debe contener una lista de Renglones';
  end if;

  if jsonb_array_length(p_lines) = 0 then
    raise exception 'La Venta debe contener al menos un Renglón';
  end if;

  v_exchange_rate := private.validate_exchange_rate(p_exchange_rate);
  v_surcharge_usd := private.validate_money_amount(coalesce(p_surcharge_usd, 0), 'El recargo en USD');
  if v_surcharge_usd < 0 then
    raise exception 'El recargo en USD no puede ser negativo';
  end if;

  for v_line, v_number in
    select value, ordinality::integer
    from jsonb_array_elements(p_lines) with ordinality
  loop
    begin
      if jsonb_typeof(v_line) is distinct from 'object'
         or v_line - array['product_id', 'quantity', 'price_usd'] <> '{}' then
        raise exception 'El Renglón contiene campos no admitidos.';
      end if;

      if jsonb_typeof(v_line->'product_id') is distinct from 'string'
         or btrim(v_line->>'product_id') = '' then
        raise exception 'Falta el Producto del Renglón.';
      end if;
      v_product_id := (v_line->>'product_id')::uuid;

      if jsonb_typeof(v_line->'quantity') is distinct from 'number'
         or v_line->>'quantity' !~ '^[1-9][0-9]*$' then
        raise exception 'La cantidad debe ser un entero positivo.';
      end if;
      v_quantity := (v_line->>'quantity')::integer;

      if jsonb_typeof(v_line->'price_usd') is distinct from 'number' then
        raise exception 'El precio en USD es requerido.';
      end if;
      v_price_usd := private.validate_money_amount((v_line->>'price_usd')::numeric, 'El precio en USD');
      if v_price_usd <= 0 then
        raise exception 'El precio en USD debe ser mayor a 0.';
      end if;

      v_line_total_usd := private.validate_money_amount(
        private.round_money(v_price_usd * v_quantity),
        'El subtotal del Renglón en USD'
      );
    exception
      when raise_exception or invalid_parameter_value then
        raise exception 'Renglón %: %', v_number, sqlerrm;
      when data_exception then
        raise exception 'Renglón %: Revisa el formato y los límites de los datos.', v_number;
    end;

    v_product_ids := array_append(v_product_ids, v_product_id);
    v_quantities := array_append(v_quantities, v_quantity);
    v_prices_usd := array_append(v_prices_usd, v_price_usd);
    v_line_totals_usd := array_append(v_line_totals_usd, v_line_total_usd);
    v_normalized_lines := v_normalized_lines || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product_id,
        'quantity', v_quantity,
        'price_usd', v_price_usd
      )
    );
  end loop;

  v_request_payload := jsonb_build_object(
    'exchange_rate', v_exchange_rate,
    'surcharge_usd', v_surcharge_usd,
    'lines', v_normalized_lines
  );

  insert into sales.sale_requests (business_id, user_id, request_id, request_payload)
  values (p_business_id, v_actor, p_request_id, v_request_payload)
  on conflict on constraint sale_requests_pkey do nothing
  returning * into v_request;

  if not found then
    select r.* into strict v_request
    from sales.sale_requests r
    where r.business_id = p_business_id
      and r.user_id = v_actor
      and r.request_id = p_request_id;

    if v_request.request_payload is distinct from v_request_payload then
      raise exception 'La clave de confirmación ya se usó con otra Venta.';
    end if;

    return query select * from sales.sale_receipt(p_business_id, v_request.sale_id);
    return;
  end if;

  select array_agg(distinct id order by id)
  into v_distinct_product_ids
  from unnest(v_product_ids) as u(id);

  select count(*)
  into v_locked_count
  from (
    select p.id
    from public.products p
    where p.business_id = p_business_id
      and p.id = any(v_distinct_product_ids)
    order by p.id
    for update
  ) locked_products;

  if v_locked_count <> cardinality(v_distinct_product_ids) then
    raise exception 'Producto inexistente o perteneciente a otro negocio';
  end if;

  v_line_count := cardinality(v_product_ids);
  v_alloc_inputs := case
    when v_surcharge_usd > 0 then v_line_totals_usd || array[v_surcharge_usd]
    else v_line_totals_usd
  end;
  v_alloc_ves := private.allocate_ves_amounts(v_alloc_inputs, v_exchange_rate);
  v_surcharge_ves := case
    when v_surcharge_usd > 0 then v_alloc_ves[v_line_count + 1]
    else 0::numeric(12,2)
  end;

  v_now := now();
  v_date := (v_now at time zone 'America/Caracas')::date;
  v_time := (v_now at time zone 'America/Caracas')::time;

  insert into public.sales (
    business_id,
    user_id,
    date,
    time,
    created_at,
    exchange_rate,
    surcharge_usd,
    surcharge_ves
  ) values (
    p_business_id,
    v_actor,
    v_date,
    v_time,
    v_now,
    v_exchange_rate,
    v_surcharge_usd,
    v_surcharge_ves
  )
  returning id into v_sale_id;

  update sales.sale_requests r
  set sale_id = v_sale_id
  where r.business_id = p_business_id
    and r.user_id = v_actor
    and r.request_id = p_request_id;

  for v_idx in 1..v_line_count loop
    v_price_ves := private.usd_to_ves(v_prices_usd[v_idx], v_exchange_rate);

    insert into public.transactions (
      business_id,
      sale_id,
      line_number,
      product_id,
      quantity,
      price_usd,
      price_ves,
      total_ves,
      exchange_rate,
      user_id,
      date,
      time,
      created_at
    ) values (
      p_business_id,
      v_sale_id,
      v_idx,
      v_product_ids[v_idx],
      v_quantities[v_idx],
      v_prices_usd[v_idx],
      v_price_ves,
      v_alloc_ves[v_idx],
      v_exchange_rate,
      v_actor,
      v_date,
      v_time,
      v_now
    );
  end loop;

  return query select * from sales.sale_receipt(p_business_id, v_sale_id);
end;
$_$;

revoke all on function sales.confirm_sale(uuid, uuid, jsonb, numeric, numeric) from public, anon;
grant execute on function sales.confirm_sale(uuid, uuid, jsonb, numeric, numeric) to authenticated;

create or replace function api.confirm_sale(
  p_business_id uuid,
  p_request_id uuid,
  p_lines jsonb,
  p_exchange_rate numeric,
  p_surcharge_usd numeric default 0
) returns table (
  sale_id uuid,
  business_id uuid,
  user_id uuid,
  date date,
  "time" time without time zone,
  created_at timestamptz,
  exchange_rate numeric(12,4),
  products_total_usd numeric(12,2),
  products_total_ves numeric(12,2),
  surcharge_usd numeric(12,2),
  surcharge_ves numeric(12,2),
  total_usd numeric(12,2),
  total_ves numeric(12,2),
  lines jsonb
)
language sql
set search_path = ''
as $$
  select * from sales.confirm_sale(
    p_business_id,
    p_request_id,
    p_lines,
    p_exchange_rate,
    p_surcharge_usd
  );
$$;

revoke all on function api.confirm_sale(uuid, uuid, jsonb, numeric, numeric) from public, anon;
grant execute on function api.confirm_sale(uuid, uuid, jsonb, numeric, numeric) to authenticated;
