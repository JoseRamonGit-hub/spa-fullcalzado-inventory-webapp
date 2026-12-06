-- Refactorización integral del módulo Cashea:
--   1. Helpers DRY en esquema private (desglose de deducciones, agregación por grupo de tasas,
--      tasas del negocio, validación tipada sin round-trip JSONB, tope contra venta y guards).
--   2. Endurecimiento de concurrencia (orden determinista de locks), precisión numérica,
--      constraints nombrados, comentarios de columnas y limpieza de privilegios.
--   3. Optimización de índices y reemplazo de NOT IN por NOT EXISTS en get_cash_close_summary.

-- ─── 1. Helpers de fecha operativa y guards de acceso ────────────────────────

create or replace function private.business_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Caracas')::date
$$;

create or replace function private.require_business_read_access(p_business_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_business_access(p_business_id)
    or not exists (
      select 1
      from public.businesses b
      where b.id = p_business_id
        and b.is_active
    )
  then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;
end;
$$;

create or replace function private.require_business_admin_access(
  p_business_id uuid,
  p_error_message text default 'Solo un administrador puede realizar esta acción'
)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_business_write_access(p_business_id);

  if not private.is_admin() then
    raise exception '%', p_error_message;
  end if;
end;
$$;

-- ─── 2. Tasas canónicas y desglose de deducciones Cashea ─────────────────────

create or replace function private.get_cashea_rates(p_business_id uuid)
returns table (
  service_fee_pct numeric(5,2),
  advance_fee_pct numeric(5,2),
  iva_pct numeric(5,2),
  islr_pct numeric(5,2)
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(a.cashea_service_fee_pct, 4.00)::numeric(5,2),
    coalesce(a.cashea_advance_fee_pct, 4.00)::numeric(5,2),
    coalesce(a.cashea_iva_pct, 16.00)::numeric(5,2),
    coalesce(a.cashea_islr_pct, 2.00)::numeric(5,2)
  from (select p_business_id as business_id) target
  left join public.app_settings a
    on a.business_id = target.business_id
$$;

create or replace function private.cashea_deduction_breakdown(
  p_total_usd numeric,
  p_financed_usd numeric,
  p_service_fee_pct numeric,
  p_advance_fee_pct numeric,
  p_iva_pct numeric,
  p_islr_pct numeric,
  p_initial_coupon_usd numeric default 0
)
returns table (
  service_fee_usd numeric,
  iva_usd numeric,
  islr_usd numeric,
  advance_discount_usd numeric,
  expected_net_usd numeric
)
language sql
immutable
strict
set search_path = ''
as $$
  select
    base.service_fee_usd,
    taxes.iva_usd,
    taxes.islr_usd,
    base.advance_discount_usd,
    p_financed_usd
      - base.advance_discount_usd
      - base.service_fee_usd
      - taxes.iva_usd
      + taxes.islr_usd
      + p_initial_coupon_usd as expected_net_usd
  from (
    select
      round(p_total_usd * p_service_fee_pct / 100, 2) as service_fee_usd,
      private.cashea_advance_discount(p_financed_usd, p_advance_fee_pct) as advance_discount_usd
  ) base
  cross join lateral (
    select
      round(base.service_fee_usd * p_iva_pct / 100, 2) as iva_usd,
      round(base.service_fee_usd * p_islr_pct / 100, 2) as islr_usd
  ) taxes
$$;

-- Se recrea con prefijos p_ unificados delegando en private.cashea_deduction_breakdown.
drop function private.cashea_expected_net(numeric, numeric, numeric, numeric, numeric, numeric, numeric);

create function private.cashea_expected_net(
  p_total_usd numeric,
  p_financed_usd numeric,
  p_service_fee_pct numeric,
  p_advance_fee_pct numeric,
  p_iva_pct numeric,
  p_islr_pct numeric,
  p_initial_coupon_usd numeric default 0
)
returns numeric
language sql
immutable
strict
set search_path = ''
as $$
  select b.expected_net_usd
  from private.cashea_deduction_breakdown(
    p_total_usd,
    p_financed_usd,
    p_service_fee_pct,
    p_advance_fee_pct,
    p_iva_pct,
    p_islr_pct,
    p_initial_coupon_usd
  ) b
$$;

-- Agregación compartida por combinación de tasas para órdenes pendientes.
-- cashea_orders_tax_rates_check garantiza que toda orden pending tiene iva_pct e islr_pct NOT NULL.
create or replace function private.cashea_pending_rate_groups(
  p_business_id uuid,
  p_from date default null,
  p_to date default null,
  p_order_ids uuid[] default null
)
returns table (
  orders_count integer,
  oldest_sale_date date,
  total_usd numeric,
  paid_today_usd numeric,
  financed_usd numeric,
  initial_coupon_usd numeric,
  service_fee_usd numeric,
  iva_usd numeric,
  islr_usd numeric,
  advance_discount_usd numeric,
  expected_net_usd numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with grouped as (
    select
      count(*)::integer as orders_count,
      min(o.sale_date) as oldest_sale_date,
      sum(o.total_usd) as total_usd,
      sum(o.paid_today_usd) as paid_today_usd,
      sum(o.financed_usd) as financed_usd,
      sum(o.initial_coupon_usd) as initial_coupon_usd,
      o.service_fee_pct,
      o.advance_fee_pct,
      o.iva_pct,
      o.islr_pct
    from public.cashea_orders o
    where o.business_id = p_business_id
      and o.status = 'pending'
      and (p_from is null or o.sale_date >= p_from)
      and (p_to is null or o.sale_date <= p_to)
      and (p_order_ids is null or o.id = any(p_order_ids))
    group by o.service_fee_pct, o.advance_fee_pct, o.iva_pct, o.islr_pct
  )
  select
    g.orders_count,
    g.oldest_sale_date,
    g.total_usd,
    g.paid_today_usd,
    g.financed_usd,
    g.initial_coupon_usd,
    b.service_fee_usd,
    b.iva_usd,
    b.islr_usd,
    b.advance_discount_usd,
    b.expected_net_usd
  from grouped g
  cross join lateral private.cashea_deduction_breakdown(
    g.total_usd,
    g.financed_usd,
    g.service_fee_pct,
    g.advance_fee_pct,
    g.iva_pct,
    g.islr_pct,
    g.initial_coupon_usd
  ) b
$$;

-- ─── 3. Validaciones tipadas de Órdenes Cashea ───────────────────────────────

create or replace function private.validate_cashea_order_values(
  p_order_number text,
  p_invoice_number text,
  p_total_usd numeric,
  p_paid_today_usd numeric,
  p_financed_usd numeric,
  p_coupon_usd numeric default 0,
  p_initial_coupon_usd numeric default 0
)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_order_number text := btrim(p_order_number);
  v_invoice_number text := btrim(p_invoice_number);
  v_coupon_usd numeric := coalesce(p_coupon_usd, 0);
  v_initial_coupon_usd numeric := coalesce(p_initial_coupon_usd, 0);
begin
  if p_order_number is null
    or p_invoice_number is null
    or p_total_usd is null
    or p_paid_today_usd is null
    or p_financed_usd is null
  then
    raise exception 'La Orden Cashea debe incluir número de orden, número de factura y montos válidos';
  end if;

  if char_length(v_order_number) not between 1 and 40 then
    raise exception 'El número de orden Cashea es requerido y admite como máximo 40 caracteres';
  end if;

  if char_length(v_invoice_number) not between 1 and 40 then
    raise exception 'El número de factura es requerido y admite como máximo 40 caracteres';
  end if;

  if p_total_usd <> round(p_total_usd, 2)
    or p_paid_today_usd <> round(p_paid_today_usd, 2)
    or p_financed_usd <> round(p_financed_usd, 2)
    or v_coupon_usd <> round(v_coupon_usd, 2)
    or v_initial_coupon_usd <> round(v_initial_coupon_usd, 2)
  then
    raise exception 'Los montos de la Orden Cashea admiten como máximo dos decimales';
  end if;

  if p_total_usd >= 10000000000
    or p_paid_today_usd >= 10000000000
    or p_financed_usd >= 10000000000
    or v_coupon_usd >= 10000000000
    or v_initial_coupon_usd >= 10000000000
  then
    raise exception 'Los montos de la Orden Cashea exceden el máximo permitido';
  end if;

  if p_total_usd <= 0 then
    raise exception 'El total de la Orden Cashea debe ser mayor a 0';
  end if;

  if p_financed_usd <= 0 then
    raise exception 'El Monto financiado debe ser mayor a 0';
  end if;

  if p_paid_today_usd < 0 then
    raise exception 'La Inicial no puede ser negativa';
  end if;

  if v_coupon_usd < 0 or v_coupon_usd > p_total_usd then
    raise exception 'El cupón de la Orden Cashea debe estar entre 0 y el total de la orden';
  end if;

  if v_initial_coupon_usd < 0 then
    raise exception 'El cupón en cuota inicial no puede ser negativo';
  end if;

  if v_initial_coupon_usd > v_coupon_usd then
    raise exception 'El cupón en cuota inicial no puede superar el cupón de la orden';
  end if;

  if abs(p_paid_today_usd + v_initial_coupon_usd + p_financed_usd - p_total_usd) > 0.01 then
    if v_initial_coupon_usd > 0 then
      raise exception 'Inicial más Cupón inicial más Monto financiado debe coincidir con el total de la Orden Cashea';
    end if;
    raise exception 'Inicial más Monto financiado debe coincidir con el total de la Orden Cashea';
  end if;
end;
$$;

create or replace function private.validate_cashea_order_input(p_cashea jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_cashea is null or jsonb_typeof(p_cashea) <> 'object' then
    raise exception 'Los datos de la Orden Cashea son requeridos';
  end if;

  if jsonb_typeof(p_cashea->'order_number') is distinct from 'string'
    or jsonb_typeof(p_cashea->'invoice_number') is distinct from 'string'
    or jsonb_typeof(p_cashea->'total_usd') is distinct from 'number'
    or jsonb_typeof(p_cashea->'paid_today_usd') is distinct from 'number'
    or jsonb_typeof(p_cashea->'financed_usd') is distinct from 'number'
    or (
      p_cashea ? 'coupon_usd'
      and jsonb_typeof(p_cashea->'coupon_usd') not in ('number', 'null')
    )
    or (
      p_cashea ? 'initial_coupon_usd'
      and jsonb_typeof(p_cashea->'initial_coupon_usd') not in ('number', 'null')
    )
  then
    raise exception 'La Orden Cashea debe incluir número de orden, número de factura y montos válidos';
  end if;

  perform private.validate_cashea_order_values(
    p_cashea->>'order_number',
    p_cashea->>'invoice_number',
    (p_cashea->>'total_usd')::numeric,
    (p_cashea->>'paid_today_usd')::numeric,
    (p_cashea->>'financed_usd')::numeric,
    coalesce((p_cashea->>'coupon_usd')::numeric, 0),
    coalesce((p_cashea->>'initial_coupon_usd')::numeric, 0)
  );
end;
$$;

create or replace function private.validate_cashea_receivable_cap(
  p_financed_usd numeric,
  p_initial_coupon_usd numeric,
  p_sale_total_usd numeric
)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_initial_coupon_usd numeric := coalesce(p_initial_coupon_usd, 0);
begin
  if p_financed_usd + v_initial_coupon_usd > p_sale_total_usd then
    if v_initial_coupon_usd > 0 then
      raise exception 'El Monto financiado más el cupón inicial no puede superar el total de la Venta';
    end if;
    raise exception 'El Monto financiado no puede superar el total de la Venta';
  end if;
end;
$$;

-- ─── 4. Esquema: tipos, constraints nombrados, comentarios e índices ─────────

do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select c.conname
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid
      and a.attnum = any(c.conkey)
    where c.conrelid = 'public.cashea_orders'::regclass
      and c.contype = 'c'
      and a.attname = 'coupon_usd'
      and c.conname not in ('cashea_orders_initial_coupon_usd_check', 'cashea_orders_coupon_usd_check')
  loop
    execute format('alter table public.cashea_orders drop constraint %I', v_constraint.conname);
  end loop;
end;
$$;

alter table public.cashea_orders
  alter column coupon_usd type numeric(12,2) using round(coupon_usd, 2);

alter table public.cashea_orders
  drop constraint if exists cashea_orders_coupon_usd_check;

alter table public.cashea_orders
  add constraint cashea_orders_coupon_usd_check
    check (coupon_usd between 0 and total_usd and coupon_usd = round(coupon_usd, 2));

alter table public.cashea_order_adjustments
  alter column previous_coupon_usd type numeric(12,2) using round(previous_coupon_usd, 2),
  alter column new_coupon_usd type numeric(12,2) using round(new_coupon_usd, 2);

alter table public.cashea_order_adjustments
  drop constraint if exists cashea_order_adjustments_coupon_usd_check;

alter table public.cashea_order_adjustments
  add constraint cashea_order_adjustments_coupon_usd_check
    check (
      (previous_coupon_usd is null or previous_coupon_usd >= 0)
      and (new_coupon_usd is null or new_coupon_usd >= 0)
    );

update public.cashea_deposits
set reference = nullif(btrim(reference), '')
where reference is not null
  and (btrim(reference) = '' or reference <> btrim(reference));

alter table public.cashea_deposits
  drop constraint if exists cashea_deposits_reference_check;

alter table public.cashea_deposits
  add constraint cashea_deposits_reference_check
    check (reference is null or (btrim(reference) <> '' and reference = btrim(reference)));

comment on column public.cashea_orders.paid_today_usd is
  'Inicial (GLOSSARY.md): importe pagado directamente por el cliente a la tienda al realizar la Venta Cashea. El nombre histórico de columna paid_today_usd se mantiene por compatibilidad.';

comment on column public.cashea_orders.coupon_usd is
  'Importe total del cupón o beneficio aplicado a la Orden Cashea (informativo; incluye la porción en cuota inicial y en cuotas futuras).';

comment on column public.cashea_orders.initial_coupon_usd is
  'Porción del cupón que Cashea cubre en la cuota inicial y reembolsa a la tienda sin comisión de adelanto; forma parte del Por cobrar Cashea junto con financed_usd.';

comment on column public.cashea_orders.advance_fee_pct is
  'Porcentaje de descuento sobre el Monto financiado (nombre histórico advance_fee_pct conservado por compatibilidad).';

-- Índices:
-- 1) Depósitos listados cronológicamente por negocio.
create index if not exists cashea_deposits_business_date_created_idx
  on public.cashea_deposits (business_id, deposit_date desc, created_at desc);

-- 2) (business_id, status, sale_date) cubre tanto filtros solo por estado como filtros
--    combinados por estado + rango de sale_date (get_cashea_receivable_summary, getOrders, getOrderCounts),
--    haciendo redundante cashea_orders_business_status_idx.
create index if not exists cashea_orders_business_status_sale_date_idx
  on public.cashea_orders (business_id, status, sale_date);

drop index if exists public.cashea_orders_business_status_idx;

-- 3) Índice parcial para devoluciones anuladas por fecha Caracas en get_cash_close_summary.
create index if not exists cashea_orders_business_voided_return_date_idx
  on public.cashea_orders (business_id, ((voided_at at time zone 'America/Caracas')::date))
  where status = 'voided' and void_reason = 'customer_return';

-- ─── 5. Trigger de historial de reversiones con SECURITY DEFINER ─────────────

create or replace function private.remember_cashea_order_deposit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.cashea_order_deposit_reversals (business_id, order_id, deposit_id, collected_at)
  values (old.business_id, old.id, old.deposit_id, old.collected_at);
  return null;
end;
$$;

-- ─── 6. RPCs de escritura y lectura refactorizadas ───────────────────────────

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
  v_rates record;
  v_total_usd numeric(12,2);
  v_paid_today_usd numeric(12,2);
  v_financed_usd numeric(12,2);
  v_coupon_usd numeric(12,2);
  v_initial_coupon_usd numeric(12,2);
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

  select coalesce(sum(t.total_usd), 0), max(t.exchange_rate)
  into v_sale_total_usd, v_exchange_rate
  from public.transactions t
  where t.business_id = p_business_id
    and t.sale_id = p_sale_id;

  if v_exchange_rate is null then
    raise exception 'La Venta no tiene Renglones';
  end if;

  v_total_usd := (p_cashea->>'total_usd')::numeric;
  v_paid_today_usd := (p_cashea->>'paid_today_usd')::numeric;
  v_financed_usd := (p_cashea->>'financed_usd')::numeric;
  v_coupon_usd := coalesce((p_cashea->>'coupon_usd')::numeric, 0);
  v_initial_coupon_usd := coalesce((p_cashea->>'initial_coupon_usd')::numeric, 0);

  perform private.validate_cashea_receivable_cap(v_financed_usd, v_initial_coupon_usd, v_sale_total_usd);

  -- Serializa la captura de tasas con un cambio que reaplique comisiones a pendientes.
  perform 1 from public.businesses where id = p_business_id for share;

  select * into v_rates from private.get_cashea_rates(p_business_id);

  begin
    insert into public.cashea_orders (
      business_id,
      sale_id,
      sale_date,
      exchange_rate,
      order_number,
      invoice_number,
      coupon_usd,
      initial_coupon_usd,
      total_usd,
      paid_today_usd,
      financed_usd,
      service_fee_pct,
      advance_fee_pct,
      iva_pct,
      islr_pct,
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
      v_coupon_usd,
      v_initial_coupon_usd,
      v_total_usd,
      v_paid_today_usd,
      v_financed_usd,
      v_rates.service_fee_pct,
      v_rates.advance_fee_pct,
      v_rates.iva_pct,
      v_rates.islr_pct,
      private.cashea_expected_net(
        v_total_usd,
        v_financed_usd,
        v_rates.service_fee_pct,
        v_rates.advance_fee_pct,
        v_rates.iva_pct,
        v_rates.islr_pct,
        v_initial_coupon_usd
      ),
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

-- Evita doble verificación de permisos y doble validación de p_cashea:
-- create_sale valida acceso de escritura y stock; insert_cashea_order valida p_cashea y atomicidad.
create or replace function private.create_cashea_sale(
  p_business_id uuid,
  p_items jsonb,
  p_exchange_rate numeric,
  p_cashea jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale_id uuid;
begin
  v_sale_id := private.create_sale(p_business_id, p_items, p_exchange_rate);
  perform private.insert_cashea_order(p_business_id, v_sale_id, p_cashea);

  return v_sale_id;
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

  if v_sale_date <> private.business_today() and not private.is_admin() then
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

create or replace function private.adjust_cashea_order(
  p_business_id uuid,
  p_order_id uuid,
  p_order_number text,
  p_invoice_number text,
  p_total_usd numeric,
  p_paid_today_usd numeric,
  p_financed_usd numeric,
  p_note text,
  p_coupon_usd numeric default null,
  p_initial_coupon_usd numeric default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.cashea_orders%rowtype;
  v_order_number text := btrim(p_order_number);
  v_invoice_number text := btrim(p_invoice_number);
  v_coupon_usd numeric;
  v_initial_coupon_usd numeric;
  v_sale_total_usd numeric;
  v_constraint text;
begin
  perform private.require_business_admin_access(
    p_business_id,
    'Solo un administrador puede ajustar una Orden Cashea'
  );

  if nullif(btrim(p_note), '') is null then
    raise exception 'La nota del ajuste es requerida';
  end if;

  select *
  into v_order
  from public.cashea_orders o
  where o.business_id = p_business_id
    and o.id = p_order_id
  for update;

  if not found then
    raise exception 'Orden Cashea inexistente o perteneciente a otro negocio';
  end if;

  v_coupon_usd := coalesce(p_coupon_usd, v_order.coupon_usd);
  v_initial_coupon_usd := coalesce(p_initial_coupon_usd, v_order.initial_coupon_usd);

  perform private.validate_cashea_order_values(
    p_order_number,
    p_invoice_number,
    p_total_usd,
    p_paid_today_usd,
    p_financed_usd,
    v_coupon_usd,
    v_initial_coupon_usd
  );

  if v_order.status = 'collected' then
    raise exception 'Una Orden Cashea Cobrada no se ajusta: primero revierte su depósito';
  end if;

  if v_order.status = 'voided' then
    raise exception 'Una Orden Cashea Anulada no se ajusta';
  end if;

  if (v_order.order_number, v_order.invoice_number, v_order.total_usd, v_order.paid_today_usd, v_order.financed_usd)
    = (v_order_number, v_invoice_number, p_total_usd, p_paid_today_usd, p_financed_usd)
    and v_order.coupon_usd = v_coupon_usd
    and v_order.initial_coupon_usd = v_initial_coupon_usd
  then
    raise exception 'El ajuste no cambia ningún dato de la Orden Cashea';
  end if;

  select coalesce(sum(t.total_usd), 0)
  into v_sale_total_usd
  from public.transactions t
  where t.business_id = p_business_id
    and t.sale_id = v_order.sale_id;

  perform private.validate_cashea_receivable_cap(p_financed_usd, v_initial_coupon_usd, v_sale_total_usd);

  begin
    update public.cashea_orders
    set order_number = v_order_number,
        invoice_number = v_invoice_number,
        coupon_usd = v_coupon_usd,
        initial_coupon_usd = v_initial_coupon_usd,
        total_usd = p_total_usd,
        paid_today_usd = p_paid_today_usd,
        financed_usd = p_financed_usd,
        expected_net_usd = private.cashea_expected_net(
          p_total_usd,
          p_financed_usd,
          v_order.service_fee_pct,
          v_order.advance_fee_pct,
          v_order.iva_pct,
          v_order.islr_pct,
          v_initial_coupon_usd
        )
    where business_id = p_business_id
      and id = p_order_id;
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;

      if v_constraint = 'cashea_orders_business_order_number_active_key' then
        raise exception 'Ya existe una Orden Cashea con ese número en este negocio';
      end if;

      raise;
  end;

  insert into public.cashea_order_adjustments (
    business_id,
    order_id,
    previous_order_number,
    new_order_number,
    previous_invoice_number,
    new_invoice_number,
    previous_coupon_usd,
    new_coupon_usd,
    previous_initial_coupon_usd,
    new_initial_coupon_usd,
    previous_total_usd,
    new_total_usd,
    previous_paid_today_usd,
    new_paid_today_usd,
    previous_financed_usd,
    new_financed_usd,
    note,
    created_by
  )
  values (
    p_business_id,
    p_order_id,
    v_order.order_number,
    v_order_number,
    v_order.invoice_number,
    v_invoice_number,
    v_order.coupon_usd,
    v_coupon_usd,
    v_order.initial_coupon_usd,
    v_initial_coupon_usd,
    v_order.total_usd,
    p_total_usd,
    v_order.paid_today_usd,
    p_paid_today_usd,
    v_order.financed_usd,
    p_financed_usd,
    btrim(p_note),
    (select auth.uid())
  );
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
begin
  perform private.require_business_admin_access(
    p_business_id,
    'Solo un administrador puede anular una Orden Cashea'
  );

  if p_reason is null then
    raise exception 'El motivo de la anulación es requerido';
  end if;

  if nullif(btrim(p_note), '') is null then
    raise exception 'La nota de la anulación es requerida';
  end if;

  select o.status
  into v_status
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

  update public.cashea_orders
  set status = 'voided',
      voided_at = now(),
      voided_by = (select auth.uid()),
      void_reason = p_reason,
      void_note = btrim(p_note)
  where business_id = p_business_id
    and id = p_order_id;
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
  perform private.require_business_admin_access(
    p_business_id,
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

  -- Coordina con update_cashea_settings (FOR NO KEY UPDATE sobre businesses) usando el mismo orden de locks.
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

  -- Todas las órdenes están bloqueadas FOR UPDATE y garantizadas como pending (iva_pct/islr_pct NOT NULL).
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
    case when p_applied_rate is not null then v_expected_net_usd - round(p_received_ves / p_applied_rate, 2) end,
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

create or replace function private.revert_cashea_deposit(
  p_business_id uuid,
  p_deposit_id uuid,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reverted_at timestamptz;
  v_rates record;
begin
  perform private.require_business_admin_access(
    p_business_id,
    'Solo un administrador puede revertir un Depósito Cashea'
  );

  if nullif(btrim(p_note), '') is null then
    raise exception 'La nota de la reversión es requerida';
  end if;

  -- Serializa la lectura de app_settings (para órdenes históricas sin impuestos) con update_cashea_settings.
  perform 1 from public.businesses where id = p_business_id for share;

  select d.reverted_at
  into v_reverted_at
  from public.cashea_deposits d
  where d.business_id = p_business_id
    and d.id = p_deposit_id
  for update;

  if not found then
    raise exception 'Depósito Cashea inexistente o perteneciente a otro negocio';
  end if;

  if v_reverted_at is not null then
    raise exception 'El Depósito Cashea ya está revertido';
  end if;

  select * into v_rates from private.get_cashea_rates(p_business_id);

  -- Un único UPDATE: reabre las órdenes y, solo en órdenes históricas sin tasas fiscales,
  -- separa el cupón inicial inferido y adopta las tasas vigentes del negocio.
  with target_orders as (
    select
      o.id,
      o.iva_pct is null as is_legacy,
      case
        when o.iva_pct is null
          and o.initial_coupon_usd = 0
          and o.coupon_usd > 0
          and o.total_usd > o.coupon_usd
          and o.paid_today_usd > 0
        then least(o.coupon_usd, round(o.coupon_usd * o.paid_today_usd / (o.total_usd - o.coupon_usd), 2))
        else 0::numeric
      end as inferred_initial_coupon_usd
    from public.cashea_orders o
    where o.business_id = p_business_id
      and o.deposit_id = p_deposit_id
    order by o.id
    for update
  ),
  reopened as (
    select
      t.id,
      t.is_legacy,
      case
        when t.inferred_initial_coupon_usd < o.financed_usd then t.inferred_initial_coupon_usd
        else 0::numeric
      end as added_initial_coupon_usd
    from target_orders t
    join public.cashea_orders o on o.id = t.id
  )
  update public.cashea_orders o
  set status = 'pending',
      deposit_id = null,
      collected_at = null,
      iva_pct = case when r.is_legacy then v_rates.iva_pct else o.iva_pct end,
      islr_pct = case when r.is_legacy then v_rates.islr_pct else o.islr_pct end,
      initial_coupon_usd = case
        when r.is_legacy then o.initial_coupon_usd + r.added_initial_coupon_usd
        else o.initial_coupon_usd
      end,
      financed_usd = case
        when r.is_legacy then o.financed_usd - r.added_initial_coupon_usd
        else o.financed_usd
      end,
      expected_net_usd = case
        when r.is_legacy then private.cashea_expected_net(
          o.total_usd,
          o.financed_usd - r.added_initial_coupon_usd,
          o.service_fee_pct,
          o.advance_fee_pct,
          v_rates.iva_pct,
          v_rates.islr_pct,
          o.initial_coupon_usd + r.added_initial_coupon_usd
        )
        else o.expected_net_usd
      end
  from reopened r
  where o.id = r.id;

  update public.cashea_deposits
  set reverted_at = now(),
      reverted_by = (select auth.uid()),
      revert_note = btrim(p_note)
  where business_id = p_business_id
    and id = p_deposit_id;
end;
$$;

create or replace function private.update_cashea_settings(
  p_business_id uuid,
  p_service_fee_pct numeric,
  p_advance_fee_pct numeric,
  p_apply_to_pending boolean,
  p_iva_pct numeric,
  p_islr_pct numeric
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rates record;
  v_iva_pct numeric(5,2);
  v_islr_pct numeric(5,2);
  v_recalculated integer := 0;
begin
  perform private.require_business_admin_access(
    p_business_id,
    'Solo un administrador puede cambiar las tasas de Cashea'
  );

  if p_service_fee_pct is null
    or p_advance_fee_pct is null
    or p_service_fee_pct not between 0 and 100
    or p_advance_fee_pct not between 0 and 100
    or (p_iva_pct is not null and p_iva_pct not between 0 and 100)
    or (p_islr_pct is not null and p_islr_pct not between 0 and 100)
  then
    raise exception 'Las tasas de Cashea deben estar entre 0 y 100';
  end if;

  if p_service_fee_pct <> round(p_service_fee_pct, 2)
    or p_advance_fee_pct <> round(p_advance_fee_pct, 2)
    or (p_iva_pct is not null and p_iva_pct <> round(p_iva_pct, 2))
    or (p_islr_pct is not null and p_islr_pct <> round(p_islr_pct, 2))
  then
    raise exception 'Las tasas de Cashea admiten como máximo dos decimales';
  end if;

  perform 1 from public.businesses where id = p_business_id for no key update;

  select * into v_rates from private.get_cashea_rates(p_business_id);

  insert into public.app_settings (
    business_id,
    cashea_service_fee_pct,
    cashea_advance_fee_pct,
    cashea_iva_pct,
    cashea_islr_pct,
    updated_by,
    updated_at
  )
  values (
    p_business_id,
    p_service_fee_pct,
    p_advance_fee_pct,
    coalesce(p_iva_pct, v_rates.iva_pct),
    coalesce(p_islr_pct, v_rates.islr_pct),
    (select auth.uid()),
    now()
  )
  on conflict (business_id) do update
  set cashea_service_fee_pct = excluded.cashea_service_fee_pct,
      cashea_advance_fee_pct = excluded.cashea_advance_fee_pct,
      cashea_iva_pct = coalesce(p_iva_pct, app_settings.cashea_iva_pct),
      cashea_islr_pct = coalesce(p_islr_pct, app_settings.cashea_islr_pct),
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  returning cashea_iva_pct, cashea_islr_pct into v_iva_pct, v_islr_pct;

  if coalesce(p_apply_to_pending, false) then
    with locked_pending as (
      select o.id
      from public.cashea_orders o
      where o.business_id = p_business_id
        and o.status = 'pending'
      order by o.id
      for update
    )
    update public.cashea_orders o
    set service_fee_pct = p_service_fee_pct,
        advance_fee_pct = p_advance_fee_pct,
        iva_pct = v_iva_pct,
        islr_pct = v_islr_pct,
        expected_net_usd = private.cashea_expected_net(
          o.total_usd,
          o.financed_usd,
          p_service_fee_pct,
          p_advance_fee_pct,
          v_iva_pct,
          v_islr_pct,
          o.initial_coupon_usd
        )
    from locked_pending lp
    where o.id = lp.id;

    get diagnostics v_recalculated = row_count;
  end if;

  return v_recalculated;
end;
$$;

create or replace function private.get_cashea_receivable_summary(
  p_business_id uuid,
  p_from date default null,
  p_to date default null
)
returns table (
  financed_usd numeric,
  expected_net_usd numeric,
  orders_count integer,
  oldest_sale_date date,
  initial_coupon_usd numeric,
  total_usd numeric,
  paid_today_usd numeric,
  service_fee_usd numeric,
  iva_usd numeric,
  islr_usd numeric,
  advance_discount_usd numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_business_read_access(p_business_id);

  return query
  select
    coalesce(sum(g.financed_usd), 0),
    coalesce(sum(g.expected_net_usd), 0),
    coalesce(sum(g.orders_count), 0)::integer,
    min(g.oldest_sale_date),
    coalesce(sum(g.initial_coupon_usd), 0),
    coalesce(sum(g.total_usd), 0),
    coalesce(sum(g.paid_today_usd), 0),
    coalesce(sum(g.service_fee_usd), 0),
    coalesce(sum(g.iva_usd), 0),
    coalesce(sum(g.islr_usd), 0),
    coalesce(sum(g.advance_discount_usd), 0)
  from private.cashea_pending_rate_groups(p_business_id, p_from, p_to) g;
end;
$$;

create or replace function private.get_cashea_collection_status(
  p_business_id uuid,
  p_from date,
  p_to date
)
returns table (
  sale_date date,
  orders_count integer,
  collected_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_business_read_access(p_business_id);

  return query
  select
    cashea_order.sale_date,
    count(*)::integer,
    (count(*) filter (where cashea_order.status = 'collected'))::integer
  from public.cashea_orders cashea_order
  where cashea_order.business_id = p_business_id
    and cashea_order.status <> 'voided'
    and (p_from is null or cashea_order.sale_date >= p_from)
    and (p_to is null or cashea_order.sale_date <= p_to)
  group by cashea_order.sale_date
  order by cashea_order.sale_date;
end;
$$;

create or replace function private.get_cash_close_summary(
  p_business_id uuid,
  p_date date
)
returns table (
  billed_operations integer,
  total_transactions integer,
  total_units_sold integer,
  total_usd numeric,
  total_ves numeric,
  total_returns integer,
  total_returns_usd numeric,
  total_returns_ves numeric,
  net_usd numeric,
  net_ves numeric,
  cashea_receivable_usd numeric,
  cashea_receivable_ves numeric,
  cashea_voided_return_usd numeric,
  cashea_voided_return_ves numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_business_read_access(p_business_id);

  return query
  with cashea_order_line as (
    select
      cashea_order.sale_id,
      cashea_order.paid_today_usd,
      round(cashea_order.paid_today_usd * cashea_order.exchange_rate, 2) as paid_today_ves,
      cashea_order.financed_usd + cashea_order.initial_coupon_usd as receivable_usd,
      round(
        (cashea_order.financed_usd + cashea_order.initial_coupon_usd) * cashea_order.exchange_rate,
        2
      ) as receivable_ves,
      cashea_order.sale_date = p_date
        and (
          cashea_order.status <> 'voided'
          or (
            cashea_order.void_reason = 'customer_return'
            and (cashea_order.voided_at at time zone 'America/Caracas')::date > cashea_order.sale_date
          )
        ) as is_receivable,
      cashea_order.status = 'voided'
        and cashea_order.void_reason = 'customer_return'
        and (cashea_order.voided_at at time zone 'America/Caracas')::date = p_date
        and cashea_order.sale_date < p_date as is_voided_return
    from public.cashea_orders cashea_order
    where cashea_order.business_id = p_business_id
      and (
        cashea_order.sale_date = p_date
        or (
          cashea_order.status = 'voided'
          and cashea_order.void_reason = 'customer_return'
          and (cashea_order.voided_at at time zone 'America/Caracas')::date = p_date
          and cashea_order.sale_date < p_date
        )
      )
  ),
  cashea_receivable_sales as (
    select distinct line.sale_id
    from cashea_order_line line
    where line.is_receivable
  ),
  transaction_summary as (
    select
      (
        count(distinct transaction_line.sale_id) filter (where transaction_line.sale_id is not null)
        + count(*) filter (
          where transaction_line.sale_id is null
            and transaction_line.return_id is null
        )
        + count(distinct transaction_line.return_id) filter (where transaction_line.return_id is not null)
      )::integer as billed_operations,
      count(*)::integer as total_transactions,
      coalesce(sum(transaction_line.quantity), 0)::integer as total_units_sold,
      coalesce(
        sum(transaction_line.total_usd) filter (
          where transaction_line.sale_id is null
            or not exists (
              select 1
              from cashea_receivable_sales crs
              where crs.sale_id = transaction_line.sale_id
            )
        ),
        0
      )::numeric as non_cashea_total_usd,
      coalesce(
        sum(transaction_line.total_ves) filter (
          where transaction_line.sale_id is null
            or not exists (
              select 1
              from cashea_receivable_sales crs
              where crs.sale_id = transaction_line.sale_id
            )
        ),
        0
      )::numeric as non_cashea_total_ves
    from public.transactions transaction_line
    where transaction_line.business_id = p_business_id
      and transaction_line.date = p_date
  ),
  return_summary as (
    select
      count(*)::integer as total_returns,
      coalesce(sum(customer_return.credit_usd), 0)::numeric as total_returns_usd,
      coalesce(sum(customer_return.credit_ves), 0)::numeric as total_returns_ves
    from public.returns customer_return
    where customer_return.business_id = p_business_id
      and customer_return.date = p_date
  ),
  cashea_summary as (
    select
      coalesce(sum(line.paid_today_usd) filter (where line.is_receivable), 0)::numeric as cashea_paid_today_usd,
      coalesce(sum(line.paid_today_ves) filter (where line.is_receivable), 0)::numeric as cashea_paid_today_ves,
      coalesce(sum(line.receivable_usd) filter (where line.is_receivable), 0)::numeric as cashea_receivable_usd,
      coalesce(sum(line.receivable_ves) filter (where line.is_receivable), 0)::numeric as cashea_receivable_ves,
      coalesce(sum(line.receivable_usd) filter (where line.is_voided_return), 0)::numeric as cashea_voided_return_usd,
      coalesce(sum(line.receivable_ves) filter (where line.is_voided_return), 0)::numeric as cashea_voided_return_ves
    from cashea_order_line line
  )
  select
    transaction_summary.billed_operations,
    transaction_summary.total_transactions,
    transaction_summary.total_units_sold,
    transaction_summary.non_cashea_total_usd
      + cashea_summary.cashea_paid_today_usd
      + cashea_summary.cashea_receivable_usd as total_usd,
    transaction_summary.non_cashea_total_ves
      + cashea_summary.cashea_paid_today_ves
      + cashea_summary.cashea_receivable_ves as total_ves,
    return_summary.total_returns,
    return_summary.total_returns_usd,
    return_summary.total_returns_ves,
    transaction_summary.non_cashea_total_usd
      + cashea_summary.cashea_paid_today_usd
      - return_summary.total_returns_usd
      + cashea_summary.cashea_voided_return_usd as net_usd,
    transaction_summary.non_cashea_total_ves
      + cashea_summary.cashea_paid_today_ves
      - return_summary.total_returns_ves
      + cashea_summary.cashea_voided_return_ves as net_ves,
    cashea_summary.cashea_receivable_usd,
    cashea_summary.cashea_receivable_ves,
    cashea_summary.cashea_voided_return_usd,
    cashea_summary.cashea_voided_return_ves
  from transaction_summary
  cross join return_summary
  cross join cashea_summary;
end;
$$;

-- ─── 7. Privilegios consistentes sobre helpers privados ──────────────────────

revoke all on function private.business_today()
  from public, anon, authenticated, service_role;
revoke all on function private.require_business_read_access(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.require_business_admin_access(uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function private.get_cashea_rates(uuid)
  from public, anon, authenticated, service_role;
revoke all on function private.cashea_advance_discount(numeric, numeric)
  from public, anon, authenticated, service_role;
revoke all on function private.cashea_deduction_breakdown(numeric, numeric, numeric, numeric, numeric, numeric, numeric)
  from public, anon, authenticated, service_role;
revoke all on function private.cashea_expected_net(numeric, numeric, numeric, numeric, numeric, numeric, numeric)
  from public, anon, authenticated, service_role;
revoke all on function private.cashea_pending_rate_groups(uuid, date, date, uuid[])
  from public, anon, authenticated, service_role;
revoke all on function private.validate_cashea_order_values(text, text, numeric, numeric, numeric, numeric, numeric)
  from public, anon, authenticated, service_role;
revoke all on function private.validate_cashea_order_input(jsonb)
  from public, anon, authenticated, service_role;
revoke all on function private.validate_cashea_receivable_cap(numeric, numeric, numeric)
  from public, anon, authenticated, service_role;
revoke all on function private.remember_cashea_order_deposit()
  from public, anon, authenticated, service_role;

-- service_role conserva EXECUTE en cashea_advance_discount (columna generada en inserts de servicio/seed).
grant execute on function private.cashea_advance_discount(numeric, numeric)
  to service_role;
