alter table public.app_settings
  add column cashea_iva_pct numeric(5,2) not null default 16 check (cashea_iva_pct between 0 and 100),
  add column cashea_islr_pct numeric(5,2) not null default 2 check (cashea_islr_pct between 0 and 100);

-- NULL identifica órdenes históricas liquidadas antes de registrar estos impuestos.
alter table public.cashea_orders
  add column iva_pct numeric(5,2) check (iva_pct between 0 and 100),
  add column islr_pct numeric(5,2) check (islr_pct between 0 and 100);

alter table public.cashea_orders
  alter column iva_pct set default 16,
  alter column islr_pct set default 2;

create function private.cashea_expected_net(
  total_usd numeric, financed_usd numeric, service_fee_pct numeric, advance_fee_pct numeric,
  iva_pct numeric, islr_pct numeric
)
returns numeric
language sql immutable strict
set search_path = ''
as $$
  select financed_usd - advance_fee - service_fee
         - round(service_fee * iva_pct / 100, 2)
         + round(service_fee * islr_pct / 100, 2)
  from (select round(total_usd * service_fee_pct / 100, 2) as service_fee,
               round(financed_usd * advance_fee_pct / 100, 2) as advance_fee) fees
$$;

revoke all on function private.cashea_expected_net(numeric, numeric, numeric, numeric, numeric, numeric) from public, anon, authenticated;

update public.cashea_orders
set iva_pct = 16, islr_pct = 2,
    expected_net_usd = private.cashea_expected_net(total_usd, financed_usd, service_fee_pct, advance_fee_pct, 16, 2)
where status = 'pending';

alter table public.cashea_orders add constraint cashea_orders_tax_rates_check check (
  (iva_pct is not null and islr_pct is not null)
  or (status <> 'pending' and iva_pct is null and islr_pct is null)
);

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
  v_iva_pct numeric(5,2);
  v_islr_pct numeric(5,2);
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

  -- Serializa la captura de tasas con un cambio que reaplique comisiones a pendientes.
  perform 1 from public.businesses where id = p_business_id for share;

  select a.cashea_service_fee_pct, a.cashea_advance_fee_pct, a.cashea_iva_pct, a.cashea_islr_pct
  into v_service_fee_pct, v_advance_fee_pct, v_iva_pct, v_islr_pct
  from public.app_settings a
  where a.business_id = p_business_id;

  if not found then
    -- Mismos valores que el default de las columnas de app_settings.
    v_service_fee_pct := 4.00;
    v_advance_fee_pct := 4.00;
    v_iva_pct := 16;
    v_islr_pct := 2;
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
      coalesce((p_cashea->>'coupon_usd')::numeric, 0),
      v_total_usd,
      (p_cashea->>'paid_today_usd')::numeric,
      v_financed_usd,
      v_service_fee_pct,
      v_advance_fee_pct,
      v_iva_pct,
      v_islr_pct,
      private.cashea_expected_net(v_total_usd, v_financed_usd, v_service_fee_pct, v_advance_fee_pct, v_iva_pct, v_islr_pct),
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

create or replace function private.adjust_cashea_order(
  p_business_id uuid,
  p_order_id uuid,
  p_order_number text,
  p_invoice_number text,
  p_total_usd numeric,
  p_paid_today_usd numeric,
  p_financed_usd numeric,
  p_note text,
  p_coupon_usd numeric default null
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
  v_sale_total_usd numeric;
  v_constraint text;
begin
  perform private.require_business_write_access(p_business_id);

  if not private.is_admin() then
    raise exception 'Solo un administrador puede ajustar una Orden Cashea';
  end if;

  if nullif(btrim(p_note), '') is null then
    raise exception 'La nota del ajuste es requerida';
  end if;

  perform private.validate_cashea_order_input(
    jsonb_build_object(
      'order_number', p_order_number,
      'invoice_number', p_invoice_number,
      'total_usd', p_total_usd,
      'paid_today_usd', p_paid_today_usd,
      'financed_usd', p_financed_usd
    )
  );

  select *
  into v_order
  from public.cashea_orders o
  where o.business_id = p_business_id
    and o.id = p_order_id
  for update;

  if not found then
    raise exception 'Orden Cashea inexistente o perteneciente a otro negocio';
  end if;

  if v_order.status = 'collected' then
    raise exception 'Una Orden Cashea Cobrada no se ajusta: primero revierte su depósito';
  end if;

  if v_order.status = 'voided' then
    raise exception 'Una Orden Cashea Anulada no se ajusta';
  end if;

  if (v_order.order_number, v_order.invoice_number, v_order.total_usd, v_order.paid_today_usd, v_order.financed_usd)
    = (v_order_number, v_invoice_number, p_total_usd, p_paid_today_usd, p_financed_usd)
    and v_order.coupon_usd = coalesce(p_coupon_usd, v_order.coupon_usd)
  then
    raise exception 'El ajuste no cambia ningún dato de la Orden Cashea';
  end if;

  select coalesce(sum(t.total_usd), 0)
  into v_sale_total_usd
  from public.transactions t
  where t.business_id = p_business_id
    and t.sale_id = v_order.sale_id;

  if p_financed_usd > v_sale_total_usd then
    raise exception 'El Monto financiado no puede superar el total de la Venta';
  end if;

  begin
    update public.cashea_orders
    set order_number = v_order_number,
        invoice_number = v_invoice_number,
        coupon_usd = coalesce(p_coupon_usd, v_order.coupon_usd),
        total_usd = p_total_usd,
        paid_today_usd = p_paid_today_usd,
        financed_usd = p_financed_usd,
        expected_net_usd = private.cashea_expected_net(
          p_total_usd, p_financed_usd, v_order.service_fee_pct, v_order.advance_fee_pct, v_order.iva_pct, v_order.islr_pct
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
    coalesce(p_coupon_usd, v_order.coupon_usd),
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
begin
  perform private.require_business_write_access(p_business_id);

  if not private.is_admin() then
    raise exception 'Solo un administrador puede revertir un Depósito Cashea';
  end if;

  if nullif(btrim(p_note), '') is null then
    raise exception 'La nota de la reversión es requerida';
  end if;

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

  -- Solo las órdenes históricas sin tasas necesitan adoptar la configuración al reabrirse.
  update public.cashea_orders o
  set iva_pct = rates.iva, islr_pct = rates.islr,
      expected_net_usd = private.cashea_expected_net(
        o.total_usd, o.financed_usd, o.service_fee_pct, o.advance_fee_pct, rates.iva, rates.islr
      )
  from (
    select coalesce(a.cashea_iva_pct, 16) as iva, coalesce(a.cashea_islr_pct, 2) as islr
    from public.businesses b left join public.app_settings a on a.business_id = b.id
    where b.id = p_business_id
  ) rates
  where o.business_id = p_business_id and o.deposit_id = p_deposit_id and o.iva_pct is null;

  update public.cashea_orders
  set status = 'pending',
      deposit_id = null,
      collected_at = null
  where business_id = p_business_id
    and deposit_id = p_deposit_id;

  update public.cashea_deposits
  set reverted_at = now(),
      reverted_by = (select auth.uid()),
      revert_note = btrim(p_note)
  where business_id = p_business_id
    and id = p_deposit_id;
end;
$$;

drop function public.update_cashea_settings(uuid, numeric, numeric, boolean);
drop function private.update_cashea_settings(uuid, numeric, numeric, boolean);

create function private.update_cashea_settings(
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
  v_iva_pct numeric;
  v_islr_pct numeric;
  v_recalculated integer := 0;
begin
  perform private.require_business_write_access(p_business_id);

  if not private.is_admin() then
    raise exception 'Solo un administrador puede cambiar las tasas de Cashea';
  end if;

  if p_service_fee_pct is null
    or p_advance_fee_pct is null
    or p_iva_pct not between 0 and 100
    or p_islr_pct not between 0 and 100
    or p_service_fee_pct not between 0 and 100
    or p_advance_fee_pct not between 0 and 100
  then
    raise exception 'Las tasas de Cashea deben estar entre 0 y 100';
  end if;

  if p_iva_pct <> round(p_iva_pct, 2) or p_islr_pct <> round(p_islr_pct, 2)
    or p_service_fee_pct <> round(p_service_fee_pct, 2) or p_advance_fee_pct <> round(p_advance_fee_pct, 2) then
    raise exception 'Las tasas de Cashea admiten como máximo dos decimales';
  end if;

  perform 1 from public.businesses where id = p_business_id for no key update;

  insert into public.app_settings (business_id, cashea_service_fee_pct, cashea_advance_fee_pct, cashea_iva_pct, cashea_islr_pct, updated_by, updated_at)
  values (p_business_id, p_service_fee_pct, p_advance_fee_pct, coalesce(p_iva_pct, 16), coalesce(p_islr_pct, 2), (select auth.uid()), now())
  on conflict (business_id) do update
  set cashea_service_fee_pct = excluded.cashea_service_fee_pct,
      cashea_advance_fee_pct = excluded.cashea_advance_fee_pct,
      cashea_iva_pct = coalesce(p_iva_pct, app_settings.cashea_iva_pct),
      cashea_islr_pct = coalesce(p_islr_pct, app_settings.cashea_islr_pct),
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  returning cashea_iva_pct, cashea_islr_pct into v_iva_pct, v_islr_pct;

  if coalesce(p_apply_to_pending, false) then
    update public.cashea_orders
    set service_fee_pct = p_service_fee_pct,
        advance_fee_pct = p_advance_fee_pct,
        iva_pct = v_iva_pct,
        islr_pct = v_islr_pct,
        expected_net_usd = private.cashea_expected_net(
          total_usd, financed_usd, p_service_fee_pct, p_advance_fee_pct, v_iva_pct, v_islr_pct
        )
    where business_id = p_business_id
      and status = 'pending';

    get diagnostics v_recalculated = row_count;
  end if;

  return v_recalculated;
end;
$$;

create function public.update_cashea_settings(
  p_business_id uuid,
  p_service_fee_pct numeric,
  p_advance_fee_pct numeric,
  p_apply_to_pending boolean default false,
  p_iva_pct numeric default null,
  p_islr_pct numeric default null
)
returns integer
language sql
security invoker
set search_path = ''
as $$
  select private.update_cashea_settings($1, $2, $3, $4, $5, $6)
$$;

revoke all on function private.update_cashea_settings(uuid, numeric, numeric, boolean, numeric, numeric)
  from public, anon, authenticated, service_role;
revoke all on function public.update_cashea_settings(uuid, numeric, numeric, boolean, numeric, numeric)
  from public, anon;

grant execute on function private.update_cashea_settings(uuid, numeric, numeric, boolean, numeric, numeric)
  to authenticated, service_role;
grant execute on function public.update_cashea_settings(uuid, numeric, numeric, boolean, numeric, numeric)
  to authenticated, service_role;
