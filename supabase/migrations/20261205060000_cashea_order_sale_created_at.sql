-- Las Órdenes Cashea heredan el created_at exacto de su Venta; cuando se asocian
-- posteriormente desde Ventas, attached_at registra el instante real de asociación.

alter table public.cashea_orders
  add column attached_at timestamptz;

create index cashea_orders_business_created_at_idx
  on public.cashea_orders (business_id, created_at desc, id desc);

-- Backfill de órdenes ya asociadas desde Ventas: conservan en attached_at el
-- instante en que fueron asociadas e igualan created_at al de su Venta.
update public.cashea_orders o
set attached_at = coalesce(o.attached_at, o.created_at),
    created_at = s.created_at
from public.sales s
where s.business_id = o.business_id
  and s.id = o.sale_id
  and o.created_at <> s.created_at;

create or replace function private.insert_cashea_order(
  p_business_id uuid,
  p_sale_id uuid,
  p_cashea jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale_date date;
  v_sale_created_at timestamptz;
  v_sale_total_usd numeric;
  v_exchange_rate numeric;
  v_service_fee_pct numeric(5,2);
  v_advance_fee_pct numeric(5,2);
  v_total_usd numeric(12,2);
  v_financed_usd numeric(12,2);
  v_order_id uuid;
  v_constraint text;
begin
  perform private.validate_cashea_order_input(p_cashea);

  select s.date, s.created_at
  into v_sale_date, v_sale_created_at
  from public.sales s
  where s.business_id = p_business_id
    and s.id = p_sale_id;

  if not found then
    raise exception 'Venta inexistente o perteneciente a otro negocio';
  end if;

  -- sales no guarda tasa: todos los Renglones de una Venta la comparten.
  select coalesce(sum(t.total_usd), 0), max(t.exchange_rate)
  into v_sale_total_usd, v_exchange_rate
  from public.transactions t
  where t.business_id = p_business_id
    and t.sale_id = p_sale_id;

  if v_exchange_rate is null then
    raise exception 'La Venta no tiene Renglones';
  end if;

  v_total_usd := (p_cashea->>'total_usd')::numeric;
  v_financed_usd := (p_cashea->>'financed_usd')::numeric;

  if v_financed_usd > v_sale_total_usd then
    raise exception 'El Monto financiado no puede superar el total de la Venta';
  end if;

  select a.cashea_service_fee_pct, a.cashea_advance_fee_pct
  into v_service_fee_pct, v_advance_fee_pct
  from public.app_settings a
  where a.business_id = p_business_id;

  if not found then
    -- Mismos valores que el default de las columnas de app_settings.
    v_service_fee_pct := 4.00;
    v_advance_fee_pct := 4.00;
  end if;

  begin
    insert into public.cashea_orders (
      business_id,
      sale_id,
      sale_date,
      exchange_rate,
      order_number,
      invoice_number,
      coupon_usd,
      total_usd,
      paid_today_usd,
      financed_usd,
      service_fee_pct,
      advance_fee_pct,
      expected_net_usd,
      created_by,
      created_at
    )
    values (
      p_business_id,
      p_sale_id,
      v_sale_date,
      v_exchange_rate,
      btrim(p_cashea->>'order_number'),
      btrim(p_cashea->>'invoice_number'),
      coalesce((p_cashea->>'coupon_usd')::numeric, 0),
      v_total_usd,
      (p_cashea->>'paid_today_usd')::numeric,
      v_financed_usd,
      v_service_fee_pct,
      v_advance_fee_pct,
      v_financed_usd
        - round(v_total_usd * v_service_fee_pct / 100, 2)
        - round(v_financed_usd * v_advance_fee_pct / 100, 2),
      (select auth.uid()),
      v_sale_created_at
    )
    returning id into v_order_id;
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;

      if v_constraint = 'cashea_orders_business_order_number_active_key' then
        raise exception 'Ya existe una Orden Cashea con ese número en este negocio';
      elsif v_constraint = 'cashea_orders_business_sale_active_key' then
        raise exception 'Esta venta ya tiene una Orden Cashea';
      end if;

      raise;
  end;

  return v_order_id;
end;
$$;

create or replace function private.attach_cashea_order(
  p_business_id uuid,
  p_sale_id uuid,
  p_cashea jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale_date date;
  v_order_id uuid;
begin
  perform private.require_business_write_access(p_business_id);

  select s.date
  into v_sale_date
  from public.sales s
  where s.business_id = p_business_id
    and s.id = p_sale_id
  for update;

  if not found then
    raise exception 'Venta inexistente o perteneciente a otro negocio';
  end if;

  if v_sale_date <> (now() at time zone 'America/Caracas')::date and not private.is_admin() then
    raise exception 'Solo el Administrador puede asociar una Orden Cashea a una venta de otro día';
  end if;

  if exists (
    select 1
    from public.cashea_orders o
    where o.business_id = p_business_id
      and o.sale_id = p_sale_id
      and o.status <> 'voided'
  ) then
    raise exception 'Esta venta ya tiene una Orden Cashea';
  end if;

  v_order_id := private.insert_cashea_order(p_business_id, p_sale_id, p_cashea);

  update public.cashea_orders
  set attached_at = now()
  where business_id = p_business_id
    and id = v_order_id;

  return v_order_id;
end;
$$;
