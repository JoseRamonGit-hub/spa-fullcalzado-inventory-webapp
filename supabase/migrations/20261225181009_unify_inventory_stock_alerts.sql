create function inventory.is_low_stock(p_active boolean, p_stock integer)
returns boolean language sql immutable parallel safe
as $$
  select p_active and p_stock <= 3
$$;

revoke all on function inventory.is_low_stock(boolean, integer) from public;
grant execute on function inventory.is_low_stock(boolean, integer) to authenticated, service_role;

create function inventory.get_product_stock_status(
  p_business_id uuid, p_product_id uuid, p_anchor_date date
) returns table (
  id uuid, business_id uuid, code text, description text, stock integer, price_usd numeric,
  active boolean, created_at timestamptz, updated_at timestamptz, stagnant_since date,
  stagnant_days integer, has_commercial_exit boolean, is_low_stock boolean, is_stagnant boolean
) language plpgsql stable security invoker set search_path = ''
as $$
declare
  today date := coalesce(p_anchor_date, (now() at time zone 'America/Caracas')::date);
begin
  if not private.has_business_access(p_business_id) then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;

  return query
  select p.id, p.business_id, p.code::text, p.description::text, p.stock, p.price_usd,
    p.active, p.created_at, p.updated_at, origin.since, elapsed.days,
    last_exit.date is not null, inventory.is_low_stock(p.active, p.stock),
    p.stock > 0 and coalesce(elapsed.days >= 30, false)
  from public.products p
  left join lateral (
    select m.date from public.inventory_movements m
    where m.business_id = p.business_id and m.product_id = p.id and m.type = 'exit'
    order by m.date desc limit 1
  ) last_exit on true
  left join lateral (
    select m.date from public.inventory_movements m
    where last_exit.date is null and m.business_id = p.business_id and m.product_id = p.id
      and m.type in ('entry', 'return', 'edit') and coalesce(m.stock_before, 0) + m.quantity > 0
    order by m.date limit 1
  ) first_stock on true
  cross join lateral (select coalesce(last_exit.date, first_stock.date) as since) origin
  -- Ni la jornada de origen ni la jornada en curso cuentan como días completos.
  left join lateral (select greatest(today - origin.since - 1, 0) as days where origin.since is not null) elapsed on true
  where p.business_id = p_business_id and (p_product_id is null or p.id = p_product_id);
end;
$$;

revoke all on function inventory.get_product_stock_status(uuid, uuid, date) from public;
grant execute on function inventory.get_product_stock_status(uuid, uuid, date) to authenticated, service_role;

create function api.get_product_stock_status(p_business_id uuid, p_product_id uuid)
returns table (
  id uuid, business_id uuid, code text, description text, stock integer, price_usd numeric,
  active boolean, created_at timestamptz, updated_at timestamptz, stagnant_since date,
  stagnant_days integer, has_commercial_exit boolean, is_low_stock boolean, is_stagnant boolean
) language sql stable security invoker set search_path = ''
as $$
  select * from inventory.get_product_stock_status(p_business_id, p_product_id, null)
  where id = p_product_id
$$;

revoke all on function api.get_product_stock_status(uuid, uuid) from public;
grant execute on function api.get_product_stock_status(uuid, uuid) to authenticated;

create or replace function private.get_product_stagnation(
  p_business_id uuid, p_product_id uuid default null, p_anchor_date date default null
) returns table (product_id uuid, stagnant_since date, stagnant_days integer)
language sql stable security invoker set search_path = ''
as $$
  select s.id, s.stagnant_since, s.stagnant_days
  from inventory.get_product_stock_status(p_business_id, p_product_id, p_anchor_date) s
  where s.stagnant_since is not null
$$;

create or replace function private.get_product_stock_alerts(
  p_business_id uuid, p_alert_type text default null, p_limit integer default 5, p_anchor_date date default null
) returns table (
  alert_type text, alert_rank integer, product_id uuid, business_id uuid, code text,
  description text, stock integer, price_usd numeric, active boolean, created_at timestamptz,
  updated_at timestamptz, stagnant_since date, stagnant_days integer
) language plpgsql stable security invoker set search_path = ''
as $$
begin
  if p_alert_type not in ('low_stock', 'stagnant') then
    raise exception 'Estado de inventario inválido';
  end if;
  if p_limit < 1 then
    raise exception 'El límite debe ser mayor que cero';
  end if;
  if not private.has_business_access(p_business_id) then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;

  if p_alert_type is null or p_alert_type = 'low_stock' then
    return query
    select 'low_stock'::text, (row_number() over w)::integer, p.id, p.business_id, p.code::text,
      p.description::text, p.stock, p.price_usd, p.active, p.created_at, p.updated_at, null::date, null::integer
    from public.products p
    where p.business_id = p_business_id and inventory.is_low_stock(p.active, p.stock)
    window w as (order by p.stock, p.code, p.id)
    order by p.stock, p.code, p.id limit p_limit;
  end if;

  if p_alert_type is null or p_alert_type = 'stagnant' then
    return query
    select 'stagnant'::text, (row_number() over w)::integer, s.id, s.business_id, s.code,
      s.description, s.stock, s.price_usd, s.active, s.created_at, s.updated_at, s.stagnant_since, s.stagnant_days
    from inventory.get_product_stock_status(p_business_id, null, p_anchor_date) s
    where s.is_stagnant
    window w as (order by s.stagnant_since, s.code, s.id)
    order by s.stagnant_since, s.code, s.id limit p_limit;
  end if;
end;
$$;

create function api.get_product_stock_alerts(
  p_business_id uuid, p_alert_type text, p_limit integer default null
) returns table (
  alert_type text, alert_rank integer, product_id uuid, business_id uuid, code text,
  description text, stock integer, price_usd numeric, active boolean, created_at timestamptz,
  updated_at timestamptz, stagnant_since date, stagnant_days integer
) language sql stable security invoker set search_path = ''
as $$
  select * from private.get_product_stock_alerts(p_business_id, p_alert_type, p_limit)
$$;

revoke all on function api.get_product_stock_alerts(uuid, text, integer) from public;
grant execute on function api.get_product_stock_alerts(uuid, text, integer) to authenticated;

CREATE OR REPLACE FUNCTION "private"."get_dashboard_daily_metrics"("p_business_id" "uuid") RETURNS TABLE("dashboard_date" "date", "total_billed_usd" numeric, "total_produced_usd" numeric, "returns_credit_usd" numeric, "billed_operations" integer, "units_sold" integer, "stock_units" integer, "products_in_stock" integer, "low_stock_products" integer, "exchange_rate" numeric, "exchange_rate_source" "public"."exchange_modes", "exchange_rate_updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
    from public.exchange_rates rate
    where rate.business_id = p_business_id
    order by rate.updated_at desc
    limit 1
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
