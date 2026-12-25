-- Unificar contratos de tasas de cambio y aritmética monetaria exacta (ADR 0008, 0012, 0014).

update public.exchange_rates
set updated_at = now()
where updated_at is null;

alter table public.exchange_rates
  alter column updated_at set not null;

drop index if exists public.exchange_rates_business_updated_idx;

create index exchange_rates_business_updated_idx
  on public.exchange_rates using btree (business_id, updated_at desc, id desc);

drop policy if exists "exchange_rates_insert" on public.exchange_rates;

create policy "exchange_rates_insert"
  on public.exchange_rates
  for insert
  to authenticated
  with check (
    private.has_permission('operations.use')
    and private.can_write_business(business_id)
    and (select auth.uid()) is not null
    and updated_by = (select auth.uid())
  );

create or replace function private.round_money(p_amount numeric)
returns numeric
language sql
immutable
strict
set search_path = ''
as $$
  select round(p_amount, 2)
$$;

create or replace function private.validate_money_amount(
  p_amount numeric,
  p_label text default 'El importe'
)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_amount is null then
    raise exception '% es requerido', p_label;
  end if;

  if p_amount <> round(p_amount, 2) then
    raise exception '% admite como máximo dos decimales', p_label;
  end if;

  if abs(p_amount) >= 1000000000000 then
    raise exception '% excede el máximo permitido', p_label;
  end if;

  return round(p_amount, 2);
end;
$$;

create or replace function private.validate_exchange_rate(p_rate numeric)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_rate is null or p_rate <= 0 then
    raise exception 'La tasa de cambio debe ser mayor a 0';
  end if;

  if p_rate <> round(p_rate, 4) then
    raise exception 'La tasa de cambio admite como máximo cuatro decimales';
  end if;

  if p_rate >= 100000000 then
    raise exception 'La tasa de cambio excede el máximo permitido';
  end if;

  return round(p_rate, 4);
end;
$$;

create or replace function private.usd_to_ves(
  p_amount_usd numeric,
  p_exchange_rate numeric
)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_amount_usd numeric;
  v_rate numeric;
begin
  v_amount_usd := private.validate_money_amount(p_amount_usd, 'El importe en USD');
  v_rate := private.validate_exchange_rate(p_exchange_rate);
  return private.round_money(v_amount_usd * v_rate);
end;
$$;

create or replace function private.ves_to_usd(
  p_amount_ves numeric,
  p_exchange_rate numeric
)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_amount_ves numeric;
  v_rate numeric;
begin
  v_amount_ves := private.validate_money_amount(p_amount_ves, 'El importe en bolívares');
  v_rate := private.validate_exchange_rate(p_exchange_rate);
  return private.round_money(v_amount_ves / v_rate);
end;
$$;

create or replace function private.allocate_ves_amounts(
  p_amounts_usd numeric[],
  p_exchange_rate numeric
)
returns numeric[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_rate numeric;
  v_item numeric;
  v_total_usd numeric := 0;
  v_total_ves_cents bigint;
  v_result numeric[];
begin
  v_rate := private.validate_exchange_rate(p_exchange_rate);

  if p_amounts_usd is null or cardinality(p_amounts_usd) = 0 then
    return '{}'::numeric[];
  end if;

  foreach v_item in array p_amounts_usd loop
    v_total_usd := v_total_usd + private.validate_money_amount(v_item, 'El importe en USD');
  end loop;

  v_total_ves_cents := (private.usd_to_ves(v_total_usd, v_rate) * 100)::bigint;

  with items as (
    select
      u.ord,
      u.amount_usd * v_rate * 100 as exact_cents,
      trunc(u.amount_usd * v_rate * 100)::bigint as base_cents,
      (u.amount_usd * v_rate * 100) - trunc(u.amount_usd * v_rate * 100) as rem
    from unnest(p_amounts_usd) with ordinality as u(amount_usd, ord)
  ),
  residual as (
    select v_total_ves_cents - coalesce(sum(base_cents), 0) as diff
    from items
  ),
  ranked as (
    select
      i.ord,
      i.base_cents,
      r.diff,
      row_number() over (
        order by
          case when r.diff >= 0 then -i.rem else i.rem end asc,
          i.ord asc
      ) as rank_pos
    from items i
    cross join residual r
  )
  select array_agg(
    round(
      (
        base_cents + case
          when diff > 0 and rank_pos <= diff then 1
          when diff < 0 and rank_pos <= -diff then -1
          else 0
        end
      )::numeric / 100,
      2
    )
    order by ord
  )
  into v_result
  from ranked;

  return v_result;
end;
$$;

create or replace function private.current_exchange_rate(p_business_id uuid)
returns setof public.exchange_rates
language sql
stable
set search_path = ''
as $$
  select er.*
  from public.exchange_rates er
  where er.business_id = p_business_id
  order by er.updated_at desc, er.id desc
  limit 1
$$;

create or replace function private.get_current_exchange_rate(p_business_id uuid)
returns table(
  id uuid,
  business_id uuid,
  rate numeric,
  source public.exchange_modes,
  updated_by uuid,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_business_permission(p_business_id, 'operations.use');

  return query
  select
    er.id,
    er.business_id,
    er.rate,
    er.source,
    er.updated_by,
    er.updated_at
  from private.current_exchange_rate(p_business_id) er;
end;
$$;

create or replace function private.record_exchange_rate(
  p_business_id uuid,
  p_rate numeric,
  p_source public.exchange_modes default 'manual'
)
returns table(
  id uuid,
  business_id uuid,
  rate numeric,
  source public.exchange_modes,
  updated_by uuid,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rate numeric;
begin
  perform private.require_business_permission(p_business_id, 'operations.use');
  v_rate := private.validate_exchange_rate(p_rate);

  if p_source is null then
    raise exception 'El origen de la tasa de cambio es requerido';
  end if;

  return query
  insert into public.exchange_rates (
    business_id,
    rate,
    source,
    updated_by,
    updated_at
  )
  values (
    p_business_id,
    v_rate,
    p_source,
    (select auth.uid()),
    clock_timestamp()
  )
  returning
    public.exchange_rates.id,
    public.exchange_rates.business_id,
    public.exchange_rates.rate,
    public.exchange_rates.source,
    public.exchange_rates.updated_by,
    public.exchange_rates.updated_at;
end;
$$;

create or replace view api.exchange_rates
with (security_invoker = 'true') as
select
  id,
  business_id,
  rate,
  source,
  updated_by,
  updated_at
from public.exchange_rates;

create or replace function api.get_current_exchange_rate(p_business_id uuid)
returns table(
  id uuid,
  business_id uuid,
  rate numeric,
  source public.exchange_modes,
  updated_by uuid,
  updated_at timestamptz
)
language sql
stable
set search_path = ''
as $$
  select * from private.get_current_exchange_rate(p_business_id)
$$;

create or replace function api.record_exchange_rate(
  p_business_id uuid,
  p_rate numeric,
  p_source public.exchange_modes default 'manual'
)
returns table(
  id uuid,
  business_id uuid,
  rate numeric,
  source public.exchange_modes,
  updated_by uuid,
  updated_at timestamptz
)
language sql
set search_path = ''
as $$
  select * from private.record_exchange_rate(p_business_id, p_rate, p_source)
$$;

-- Alinear consumidores internos a la fuente única de tasa vigente y conversión exacta.

create or replace function private.generate_daily_cash_close(p_business_id uuid)
returns public.cash_closes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_target_date date := (now() at time zone 'America/Caracas')::date;
  v_summary record;
  v_exchange_rate numeric(12,4);
  v_result public.cash_closes;
begin
  perform private.require_business_write_access(p_business_id);

  select *
  into v_summary
  from private.get_cash_close_summary(p_business_id, v_target_date);

  select er.rate
  into v_exchange_rate
  from private.current_exchange_rate(p_business_id) er;

  if v_exchange_rate is null or v_exchange_rate <= 0 then
    raise exception 'El negocio no tiene una tasa de cambio vigente';
  end if;

  insert into public.cash_closes (
    business_id,
    date,
    total_transactions,
    total_billed_operations,
    total_units_sold,
    total_usd,
    total_ves,
    exchange_rate,
    closed_by,
    closed_at,
    total_returns,
    total_returns_usd,
    total_returns_ves,
    cashea_receivable_usd,
    cashea_receivable_ves,
    cashea_voided_return_usd,
    cashea_voided_return_ves
  )
  values (
    p_business_id,
    v_target_date,
    v_summary.total_transactions,
    v_summary.billed_operations,
    v_summary.total_units_sold,
    v_summary.net_usd,
    v_summary.net_ves,
    v_exchange_rate,
    v_actor,
    now(),
    v_summary.total_returns,
    v_summary.total_returns_usd,
    v_summary.total_returns_ves,
    v_summary.cashea_receivable_usd,
    v_summary.cashea_receivable_ves,
    v_summary.cashea_voided_return_usd,
    v_summary.cashea_voided_return_ves
  )
  on conflict (business_id, date) do update
  set
    total_transactions = excluded.total_transactions,
    total_billed_operations = excluded.total_billed_operations,
    total_units_sold = excluded.total_units_sold,
    total_usd = excluded.total_usd,
    total_ves = excluded.total_ves,
    exchange_rate = excluded.exchange_rate,
    closed_by = excluded.closed_by,
    closed_at = excluded.closed_at,
    total_returns = excluded.total_returns,
    total_returns_usd = excluded.total_returns_usd,
    total_returns_ves = excluded.total_returns_ves,
    cashea_receivable_usd = excluded.cashea_receivable_usd,
    cashea_receivable_ves = excluded.cashea_receivable_ves,
    cashea_voided_return_usd = excluded.cashea_voided_return_usd,
    cashea_voided_return_ves = excluded.cashea_voided_return_ves
  returning *
  into v_result;

  return v_result;
end;
$$;

create or replace function private.get_dashboard_daily_metrics(p_business_id uuid)
returns table(
  dashboard_date date,
  total_billed_usd numeric,
  total_produced_usd numeric,
  returns_credit_usd numeric,
  billed_operations integer,
  units_sold integer,
  stock_units integer,
  products_in_stock integer,
  low_stock_products integer,
  exchange_rate numeric,
  exchange_rate_source public.exchange_modes,
  exchange_rate_updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_dashboard_date date := (now() at time zone 'America/Caracas')::date;
begin
  if not private.has_business_access(p_business_id)
    or not exists (
      select 1
      from public.businesses business
      where business.id = p_business_id
        and business.is_active
    )
  then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;

  return query
  with cash_close_summary as (
    select *
    from private.get_cash_close_summary(p_business_id, v_dashboard_date)
  ),
  stock_summary as (
    select
      coalesce(sum(product.stock), 0)::integer as stock_units,
      count(*) filter (where product.stock > 0)::integer as products_in_stock,
      count(*) filter (where inventory.is_low_stock(product.active, product.stock))::integer as low_stock_products
    from public.products product
    where product.business_id = p_business_id
  ),
  current_rate as (
    select
      rate.rate as exchange_rate,
      rate.source as exchange_rate_source,
      rate.updated_at as exchange_rate_updated_at
    from private.current_exchange_rate(p_business_id) rate
  )
  select
    v_dashboard_date,
    cash_close_summary.total_usd,
    cash_close_summary.net_usd,
    cash_close_summary.total_returns_usd,
    cash_close_summary.billed_operations,
    cash_close_summary.total_units_sold,
    stock_summary.stock_units,
    stock_summary.products_in_stock,
    stock_summary.low_stock_products,
    current_rate.exchange_rate,
    current_rate.exchange_rate_source,
    current_rate.exchange_rate_updated_at
  from cash_close_summary
  cross join stock_summary
  left join current_rate on true;
end;
$$;

create or replace function private.void_cashea_order(
  p_business_id uuid,
  p_order_id uuid,
  p_reason public.cashea_void_reason,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.cashea_order_status;
  v_order_exchange_rate numeric(12,4);
  v_void_exchange_rate numeric(12,4);
begin
  perform private.require_business_permission(
    p_business_id, 'cashea.manage',
    'Solo un administrador puede anular una Orden Cashea'
  );

  if p_reason is null then
    raise exception 'El motivo de la anulación es requerido';
  end if;

  if nullif(btrim(p_note), '') is null then
    raise exception 'La nota de la anulación es requerida';
  end if;

  select o.status, o.exchange_rate
  into v_status, v_order_exchange_rate
  from public.cashea_orders o
  where o.business_id = p_business_id
    and o.id = p_order_id
  for update;

  if not found then
    raise exception 'Orden Cashea inexistente o perteneciente a otro negocio';
  end if;

  if v_status = 'collected' then
    raise exception 'Una Orden Cashea Cobrada no se anula: primero revierte su depósito';
  end if;

  if v_status = 'voided' then
    raise exception 'La Orden Cashea ya está anulada';
  end if;

  if p_reason = 'customer_return' then
    select er.rate
    into v_void_exchange_rate
    from private.current_exchange_rate(p_business_id) er;

    v_void_exchange_rate := coalesce(v_void_exchange_rate, v_order_exchange_rate);
  else
    v_void_exchange_rate := null;
  end if;

  update public.cashea_orders
  set status = 'voided',
      voided_at = now(),
      voided_by = (select auth.uid()),
      void_reason = p_reason,
      void_note = btrim(p_note),
      void_exchange_rate = v_void_exchange_rate
  where business_id = p_business_id
    and id = p_order_id;
end;
$$;

create or replace function private.process_return(
  p_business_id uuid,
  p_type text,
  p_returned_items jsonb,
  p_new_items jsonb,
  p_exchange_rate numeric,
  p_notes text,
  p_origin_sale_id uuid,
  p_pending_cashea_order_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_return_id uuid;
  v_exchange_rate numeric(12,4);
  v_credit_usd numeric(12,2) := 0;
  v_credit_ves numeric(12,2) := 0;
  v_new_total_usd numeric(12,2) := 0;
  v_new_total_ves numeric(12,2) := 0;
  v_diff_usd numeric(12,2) := 0;
  v_diff_ves numeric(12,2) := 0;
  v_return_type public.return_types;
  v_item jsonb;
  v_product_id uuid;
  v_quantity integer;
  v_date date := (now() at time zone 'America/Caracas')::date;
  v_time time := (now() at time zone 'America/Caracas')::time;
begin
  perform private.require_business_write_access(p_business_id);

  if p_origin_sale_id is not null and not exists (
    select 1
    from public.sales s
    where s.business_id = p_business_id
      and s.id = p_origin_sale_id
  ) then
    raise exception 'Venta original inexistente o perteneciente a otro negocio';
  end if;

  if p_exchange_rate is null or p_exchange_rate <= 0 then
    raise exception 'La tasa de cambio es requerida y debe ser mayor a 0';
  end if;

  v_exchange_rate := private.validate_exchange_rate(p_exchange_rate);

  if p_returned_items is null
     or jsonb_typeof(p_returned_items) <> 'array'
     or jsonb_array_length(p_returned_items) = 0 then
    raise exception 'Debe indicar al menos un producto devuelto';
  end if;

  if p_new_items is not null and jsonb_typeof(p_new_items) <> 'array' then
    raise exception 'Los productos nuevos deben enviarse como una lista';
  end if;

  v_return_type := p_type::public.return_types;

  for v_item in select value from jsonb_array_elements(p_returned_items) loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;

    if v_quantity <= 0 then
      raise exception 'Las cantidades deben ser mayores a cero';
    end if;

    if not exists (
      select 1
      from public.products p
      where p.business_id = p_business_id
        and p.id = v_product_id
    ) then
      raise exception 'Producto devuelto no pertenece al negocio';
    end if;
  end loop;

  if p_new_items is not null then
    for v_item in select value from jsonb_array_elements(p_new_items) loop
      v_product_id := (v_item->>'product_id')::uuid;
      v_quantity := (v_item->>'quantity')::integer;

      if v_quantity <= 0 then
        raise exception 'Las cantidades deben ser mayores a cero';
      end if;

      if not exists (
        select 1
        from public.products p
        where p.business_id = p_business_id
          and p.id = v_product_id
      ) then
        raise exception 'Producto de cambio inexistente o de otro negocio';
      end if;
    end loop;
  end if;

  select coalesce(sum((item->>'price_usd')::numeric * (item->>'quantity')::integer), 0)
  into v_credit_usd
  from jsonb_array_elements(p_returned_items) item;

  v_credit_ves := private.usd_to_ves(v_credit_usd, v_exchange_rate);

  if p_new_items is not null and jsonb_array_length(p_new_items) > 0 then
    select coalesce(sum((item->>'price_usd')::numeric * (item->>'quantity')::integer), 0)
    into v_new_total_usd
    from jsonb_array_elements(p_new_items) item;

    v_new_total_ves := private.usd_to_ves(v_new_total_usd, v_exchange_rate);
  end if;

  v_diff_usd := v_new_total_usd - v_credit_usd;
  v_diff_ves := v_new_total_ves - v_credit_ves;

  if not private.has_permission('returns.refund') then
    if v_return_type = 'refund' then
      raise exception 'Solo un administrador puede procesar devoluciones';
    end if;

    if v_diff_usd < 0 then
      raise exception 'Solo un administrador puede procesar cambios con saldo a favor';
    end if;
  end if;

  if p_pending_cashea_order_id is not null then
    perform private.require_business_permission(p_business_id, 'cashea.manage');

    perform 1
    from public.cashea_orders o
    where o.business_id = p_business_id
      and o.sale_id = p_origin_sale_id
      and o.id = p_pending_cashea_order_id
      and o.status = 'pending'
    for update;

    if not found then
      raise exception 'La Orden Cashea ya no está pendiente para esta Venta';
    end if;
  end if;

  insert into public.returns (
    business_id,
    type,
    credit_usd,
    credit_ves,
    difference_usd,
    difference_ves,
    exchange_rate,
    user_id,
    date,
    time,
    notes,
    origin_sale_id
  )
  values (
    p_business_id,
    v_return_type,
    v_credit_usd,
    v_credit_ves,
    v_diff_usd,
    v_diff_ves,
    v_exchange_rate,
    v_actor,
    v_date,
    v_time,
    p_notes,
    p_origin_sale_id
  )
  returning id into v_return_id;

  for v_item in select value from jsonb_array_elements(p_returned_items) loop
    insert into public.return_items (
      business_id,
      return_id,
      product_id,
      quantity,
      price_usd,
      price_ves
    )
    values (
      p_business_id,
      v_return_id,
      (v_item->>'product_id')::uuid,
      (v_item->>'quantity')::integer,
      (v_item->>'price_usd')::numeric,
      (v_item->>'price_ves')::numeric
    );
  end loop;

  if p_new_items is not null and jsonb_array_length(p_new_items) > 0 then
    for v_item in select value from jsonb_array_elements(p_new_items) loop
      insert into public.transactions (
        business_id,
        product_id,
        quantity,
        price_usd,
        price_ves,
        exchange_rate,
        user_id,
        date,
        time,
        return_id
      )
      values (
        p_business_id,
        (v_item->>'product_id')::uuid,
        (v_item->>'quantity')::integer,
        (v_item->>'price_usd')::numeric,
        (v_item->>'price_ves')::numeric,
        v_exchange_rate,
        v_actor,
        v_date,
        v_time,
        v_return_id
      );
    end loop;
  end if;

  return jsonb_build_object(
    'id', v_return_id,
    'business_id', p_business_id,
    'type', v_return_type,
    'credit_usd', v_credit_usd,
    'credit_ves', v_credit_ves,
    'difference_usd', v_diff_usd,
    'difference_ves', v_diff_ves,
    'exchange_rate', v_exchange_rate,
    'date', v_date,
    'time', v_time
  );
end;
$$;

create or replace function private.register_cashea_deposit(
  p_business_id uuid,
  p_order_ids uuid[],
  p_received_ves numeric,
  p_deposit_date date,
  p_applied_rate numeric default null,
  p_reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_count integer := coalesce(cardinality(p_order_ids), 0);
  v_found_count integer;
  v_collected_count integer;
  v_voided_count integer;
  v_expected_net_usd numeric(12,2);
  v_raw_implied_rate numeric;
  v_implied_rate numeric(12,4);
  v_deposit_id uuid;
begin
  perform private.require_business_permission(
    p_business_id, 'cashea.manage',
    'Solo un administrador puede registrar un Depósito Cashea'
  );

  if v_order_count = 0 then
    raise exception 'Selecciona al menos una Orden Cashea';
  end if;

  if (select count(distinct id) from unnest(p_order_ids) id) < v_order_count then
    raise exception 'Una Orden Cashea está repetida en el depósito';
  end if;

  if p_received_ves is null or p_received_ves <= 0 then
    raise exception 'Los bolívares recibidos deben ser mayores a cero';
  end if;

  if p_received_ves <> round(p_received_ves, 2) then
    raise exception 'Los bolívares recibidos admiten como máximo dos decimales';
  end if;

  if p_received_ves >= 1000000000000 then
    raise exception 'Los bolívares recibidos exceden el máximo permitido';
  end if;

  if p_applied_rate is not null then
    if p_applied_rate <= 0 then
      raise exception 'La tasa aplicada debe ser mayor a cero';
    end if;

    if p_applied_rate <> round(p_applied_rate, 4) then
      raise exception 'La tasa aplicada admite como máximo cuatro decimales';
    end if;

    if p_applied_rate >= 100000000 then
      raise exception 'La tasa aplicada excede el máximo permitido';
    end if;
  end if;

  if p_deposit_date is null then
    raise exception 'La fecha del depósito es requerida';
  end if;

  if p_deposit_date > private.business_today() then
    raise exception 'La fecha del depósito no puede ser futura';
  end if;

  perform 1 from public.businesses where id = p_business_id for share;

  with locked_orders as materialized (
    select co.status
    from public.cashea_orders co
    where co.business_id = p_business_id
      and co.id = any(p_order_ids)
    order by co.id
    for update
  )
  select
    count(*),
    count(*) filter (where status = 'collected'),
    count(*) filter (where status = 'voided')
  into v_found_count, v_collected_count, v_voided_count
  from locked_orders;

  if v_found_count < v_order_count then
    raise exception 'Orden Cashea inexistente o perteneciente a otro negocio';
  end if;

  if v_collected_count > 0 then
    raise exception 'Una de las Órdenes Cashea ya está cobrada';
  end if;

  if v_voided_count > 0 then
    raise exception 'Una de las Órdenes Cashea está anulada';
  end if;

  select coalesce(sum(g.expected_net_usd), 0)
  into v_expected_net_usd
  from private.cashea_pending_rate_groups(p_business_id, p_order_ids => p_order_ids) g;

  if v_expected_net_usd > 0 then
    v_raw_implied_rate := nullif(round(p_received_ves / v_expected_net_usd, 4), 0);
    if v_raw_implied_rate is not null and v_raw_implied_rate < 100000000 then
      v_implied_rate := v_raw_implied_rate;
    end if;
  end if;

  insert into public.cashea_deposits (
    business_id,
    deposit_date,
    received_ves,
    applied_rate,
    expected_net_usd,
    implied_rate,
    difference_usd,
    reference,
    created_by
  )
  values (
    p_business_id,
    p_deposit_date,
    p_received_ves,
    p_applied_rate,
    v_expected_net_usd,
    v_implied_rate,
    case when p_applied_rate is not null then v_expected_net_usd - private.ves_to_usd(p_received_ves, p_applied_rate) end,
    nullif(btrim(p_reference), ''),
    (select auth.uid())
  )
  returning id into v_deposit_id;

  update public.cashea_orders
  set status = 'collected',
      deposit_id = v_deposit_id,
      collected_at = now()
  where business_id = p_business_id
    and id = any(p_order_ids);

  return v_deposit_id;
end;
$$;

create or replace function private.register_adjusted_cashea_deposits(
  p_entries jsonb,
  p_total_received_ves numeric,
  p_deposit_date date,
  p_report_business_id uuid,
  p_adjustments jsonb,
  p_note text default null,
  p_applied_rate numeric default null,
  p_reference text default null
)
returns table(business_id uuid, deposit_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_part record;
  v_entry jsonb;
  v_allocated jsonb := '{}'::jsonb;
  v_delta numeric;
  v_original numeric;
  v_net numeric;
  v_rate numeric;
  v_iva numeric;
begin
  perform private.require_business_permission(p_report_business_id, 'cashea.manage');
  if jsonb_typeof(p_adjustments) is distinct from 'object' or p_adjustments = '{}'::jsonb
      or length(btrim(p_note)) > 500 then
    raise exception 'Ajuste de reporte Cashea inválido';
  end if;
  for v_part in select * from jsonb_each(p_adjustments) loop
    if v_part.key not in ('iva_withheld', 'prior_cancellations', 'service_refund', 'bank_errors', 'coupon_reversal')
        or jsonb_typeof(v_part.value) <> 'number' then
      raise exception 'Ajuste de reporte Cashea inválido';
    end if;
    v_delta := v_part.value::numeric;
    if v_delta = 0 or v_delta <> round(v_delta, 2) or abs(v_delta) >= 10000000000
        or (v_part.key in ('iva_withheld', 'service_refund') and v_delta < 0)
        or (v_part.key = 'coupon_reversal' and v_delta > 0) then
      raise exception 'Ajuste de reporte Cashea inválido';
    end if;
  end loop;

  for business_id, deposit_id in
    select r.business_id, r.deposit_id from private.register_cashea_deposits_across_businesses(
      p_entries, p_total_received_ves, p_deposit_date, p_applied_rate, p_reference, p_report_business_id
    ) r
  loop
    select e into strict v_entry from jsonb_array_elements(p_entries) e
      where (e->>'business_id')::uuid = business_id;
    select d.expected_net_usd into strict v_original from public.cashea_deposits d
      where d.id = deposit_id;
    if jsonb_typeof(v_entry->'original_net_usd') is distinct from 'number'
        or (v_entry->>'original_net_usd')::numeric is distinct from v_original then
      raise exception 'El neto original cambió. Actualiza la conciliación';
    end if;
    if jsonb_typeof(v_entry->'adjustments') is distinct from 'object' then
      raise exception 'Ajuste de reporte Cashea inválido';
    end if;
    if jsonb_array_length(p_entries) > 1 and v_original <= 0 then
      raise exception 'El prorrateo requiere netos originales positivos';
    end if;
    if (v_entry->'adjustments') ? 'iva_withheld' then
      select coalesce(sum(b.iva_usd), 0) into v_iva
      from (
        select sum(o.total_usd) as total_usd, sum(o.financed_usd) as financed_usd,
          o.service_fee_pct, o.advance_fee_pct, o.iva_pct, o.islr_pct
        from public.cashea_orders o
        where o.deposit_id = register_adjusted_cashea_deposits.deposit_id
        group by o.service_fee_pct, o.advance_fee_pct, o.iva_pct, o.islr_pct
      ) g
      cross join lateral private.cashea_deduction_breakdown(
        g.total_usd, g.financed_usd, g.service_fee_pct, g.advance_fee_pct, g.iva_pct, g.islr_pct
      ) b;
      if (v_entry->'adjustments'->>'iva_withheld')::numeric > v_iva then
        raise exception 'La retención supera el IVA de las órdenes';
      end if;
    end if;
    v_net := v_original;
    for v_part in select * from jsonb_each(v_entry->'adjustments') loop
      if not (p_adjustments ? v_part.key) or jsonb_typeof(v_part.value) <> 'number' then
        raise exception 'Ajuste de reporte Cashea inválido';
      end if;
      v_delta := v_part.value::numeric;
      if v_delta <> round(v_delta, 2) or sign(v_delta) <> sign((p_adjustments->>v_part.key)::numeric) then
        raise exception 'Ajuste de reporte Cashea inválido';
      end if;
      v_allocated := jsonb_set(v_allocated, array[v_part.key],
        to_jsonb(coalesce((v_allocated->>v_part.key)::numeric, 0) + v_delta));
      v_net := v_net + v_delta;
    end loop;

    if v_entry->'adjustments' <> '{}'::jsonb then
      if v_net <= 0 then raise exception 'El neto ajustado debe ser positivo'; end if;
      v_rate := nullif(round((v_entry->>'received_ves')::numeric / v_net, 4), 0);
      update public.cashea_deposits d set
        original_net_usd = v_original,
        report_adjustments = v_entry->'adjustments',
        adjustment_note = nullif(btrim(p_note), ''),
        expected_net_usd = v_net,
        implied_rate = case when v_rate < 100000000 then v_rate end,
        difference_usd = case
          when d.applied_rate is not null then v_net - private.ves_to_usd(d.received_ves, d.applied_rate)
        end
      where d.id = deposit_id;
    end if;
    return next;
  end loop;
  if v_allocated <> p_adjustments then
    raise exception 'Los ajustes por negocio no coinciden con el reporte';
  end if;
end;
$$;

-- Privilegios mínimos para helpers internos y contratos expuestos en api (ADR 0014).
revoke all on function private.round_money(numeric) from public;
revoke all on function private.validate_money_amount(numeric, text) from public;
revoke all on function private.validate_exchange_rate(numeric) from public;
revoke all on function private.usd_to_ves(numeric, numeric) from public;
revoke all on function private.ves_to_usd(numeric, numeric) from public;
revoke all on function private.allocate_ves_amounts(numeric[], numeric) from public;
revoke all on function private.current_exchange_rate(uuid) from public;

revoke all on function private.get_current_exchange_rate(uuid) from public;
grant execute on function private.get_current_exchange_rate(uuid) to authenticated, service_role;

revoke all on function private.record_exchange_rate(uuid, numeric, public.exchange_modes) from public;
grant execute on function private.record_exchange_rate(uuid, numeric, public.exchange_modes) to authenticated, service_role;

revoke all on api.exchange_rates from public, anon;
grant select on api.exchange_rates to authenticated;

revoke all on function api.get_current_exchange_rate(uuid) from public;
grant execute on function api.get_current_exchange_rate(uuid) to authenticated, service_role;

revoke all on function api.record_exchange_rate(uuid, numeric, public.exchange_modes) from public;
grant execute on function api.record_exchange_rate(uuid, numeric, public.exchange_modes) to authenticated, service_role;
