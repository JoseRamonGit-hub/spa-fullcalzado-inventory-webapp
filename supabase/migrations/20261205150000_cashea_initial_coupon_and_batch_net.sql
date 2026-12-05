alter table public.cashea_orders
  add column initial_coupon_usd numeric(12,2) not null default 0;

alter table public.cashea_orders
  add constraint cashea_orders_initial_coupon_usd_check
    check (
      initial_coupon_usd >= 0
      and initial_coupon_usd <= coupon_usd
      and initial_coupon_usd = round(initial_coupon_usd, 2)
    );

alter table public.cashea_orders
  drop constraint cashea_orders_amounts_sum_check;

alter table public.cashea_orders
  add constraint cashea_orders_amounts_sum_check
    check (abs(paid_today_usd + initial_coupon_usd + financed_usd - total_usd) <= 0.01);

alter table public.cashea_order_adjustments
  add column previous_initial_coupon_usd numeric(12,2),
  add column new_initial_coupon_usd numeric(12,2);

drop function private.cashea_expected_net(numeric, numeric, numeric, numeric, numeric, numeric);

create function private.cashea_expected_net(
  total_usd numeric,
  financed_usd numeric,
  service_fee_pct numeric,
  advance_fee_pct numeric,
  iva_pct numeric,
  islr_pct numeric,
  initial_coupon_usd numeric default 0
)
returns numeric
language sql immutable strict
set search_path = ''
as $$
  select financed_usd - advance_fee - service_fee
         - round(service_fee * iva_pct / 100, 2)
         + round(service_fee * islr_pct / 100, 2)
         + initial_coupon_usd
  from (select round(total_usd * service_fee_pct / 100, 2) as service_fee,
               private.cashea_advance_discount(financed_usd, advance_fee_pct) as advance_fee) fees
$$;

revoke all on function private.cashea_expected_net(numeric, numeric, numeric, numeric, numeric, numeric, numeric)
  from public, anon, authenticated;

-- Separa el cupón aplicado a la cuota inicial en órdenes pendientes existentes con cupón.
update public.cashea_orders o
set initial_coupon_usd = calc.initial_coupon,
    financed_usd = o.financed_usd - calc.initial_coupon,
    expected_net_usd = private.cashea_expected_net(
      o.total_usd,
      o.financed_usd - calc.initial_coupon,
      o.service_fee_pct,
      o.advance_fee_pct,
      o.iva_pct,
      o.islr_pct,
      calc.initial_coupon
    )
from (
  select
    id,
    least(coupon_usd, round(coupon_usd * paid_today_usd / (total_usd - coupon_usd), 2)) as initial_coupon
  from public.cashea_orders
  where status = 'pending'
    and coupon_usd > 0
    and initial_coupon_usd = 0
    and total_usd > coupon_usd
    and paid_today_usd > 0
) calc
where o.id = calc.id
  and calc.initial_coupon > 0
  and o.financed_usd - calc.initial_coupon > 0;

create or replace function private.validate_cashea_order_input(p_cashea jsonb)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_order_number text;
  v_invoice_number text;
  v_total_usd numeric;
  v_paid_today_usd numeric;
  v_financed_usd numeric;
  v_coupon_usd numeric;
  v_initial_coupon_usd numeric;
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

  v_order_number := btrim(p_cashea->>'order_number');
  v_invoice_number := btrim(p_cashea->>'invoice_number');
  v_total_usd := (p_cashea->>'total_usd')::numeric;
  v_paid_today_usd := (p_cashea->>'paid_today_usd')::numeric;
  v_financed_usd := (p_cashea->>'financed_usd')::numeric;
  v_coupon_usd := coalesce((p_cashea->>'coupon_usd')::numeric, 0);
  v_initial_coupon_usd := coalesce((p_cashea->>'initial_coupon_usd')::numeric, 0);

  if char_length(v_order_number) not between 1 and 40 then
    raise exception 'El número de orden Cashea es requerido y admite como máximo 40 caracteres';
  end if;

  if char_length(v_invoice_number) not between 1 and 40 then
    raise exception 'El número de factura es requerido y admite como máximo 40 caracteres';
  end if;

  if v_total_usd <> round(v_total_usd, 2)
    or v_paid_today_usd <> round(v_paid_today_usd, 2)
    or v_financed_usd <> round(v_financed_usd, 2)
    or v_coupon_usd <> round(v_coupon_usd, 2)
    or v_initial_coupon_usd <> round(v_initial_coupon_usd, 2)
  then
    raise exception 'Los montos de la Orden Cashea admiten como máximo dos decimales';
  end if;

  if v_total_usd >= 10000000000
    or v_paid_today_usd >= 10000000000
    or v_financed_usd >= 10000000000
    or v_coupon_usd >= 10000000000
    or v_initial_coupon_usd >= 10000000000
  then
    raise exception 'Los montos de la Orden Cashea exceden el máximo permitido';
  end if;

  if v_total_usd <= 0 then
    raise exception 'El total de la Orden Cashea debe ser mayor a 0';
  end if;

  if v_financed_usd <= 0 then
    raise exception 'El Monto financiado debe ser mayor a 0';
  end if;

  if v_paid_today_usd < 0 then
    raise exception 'La Inicial no puede ser negativa';
  end if;

  if v_coupon_usd < 0 or v_coupon_usd > v_total_usd then
    raise exception 'El cupón de la Orden Cashea debe estar entre 0 y el total de la orden';
  end if;

  if v_initial_coupon_usd < 0 then
    raise exception 'El cupón en cuota inicial no puede ser negativo';
  end if;

  if v_initial_coupon_usd > v_coupon_usd then
    raise exception 'El cupón en cuota inicial no puede superar el cupón de la orden';
  end if;

  if abs(v_paid_today_usd + v_initial_coupon_usd + v_financed_usd - v_total_usd) > 0.01 then
    if v_initial_coupon_usd > 0 then
      raise exception 'Inicial más Cupón inicial más Monto financiado debe coincidir con el total de la Orden Cashea';
    end if;
    raise exception 'Inicial más Monto financiado debe coincidir con el total de la Orden Cashea';
  end if;
end;
$$;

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
  v_financed_usd := (p_cashea->>'financed_usd')::numeric;
  v_coupon_usd := coalesce((p_cashea->>'coupon_usd')::numeric, 0);
  v_initial_coupon_usd := coalesce((p_cashea->>'initial_coupon_usd')::numeric, 0);

  if v_financed_usd + v_initial_coupon_usd > v_sale_total_usd then
    if v_initial_coupon_usd > 0 then
      raise exception 'El Monto financiado más el cupón inicial no puede superar el total de la Venta';
    end if;
    raise exception 'El Monto financiado no puede superar el total de la Venta';
  end if;

  perform 1 from public.businesses where id = p_business_id for share;

  select a.cashea_service_fee_pct, a.cashea_advance_fee_pct, a.cashea_iva_pct, a.cashea_islr_pct
  into v_service_fee_pct, v_advance_fee_pct, v_iva_pct, v_islr_pct
  from public.app_settings a
  where a.business_id = p_business_id;

  if not found then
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
      (p_cashea->>'paid_today_usd')::numeric,
      v_financed_usd,
      v_service_fee_pct,
      v_advance_fee_pct,
      v_iva_pct,
      v_islr_pct,
      private.cashea_expected_net(
        v_total_usd,
        v_financed_usd,
        v_service_fee_pct,
        v_advance_fee_pct,
        v_iva_pct,
        v_islr_pct,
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

drop function public.adjust_cashea_order(uuid, uuid, text, text, numeric, numeric, numeric, text, numeric);
drop function private.adjust_cashea_order(uuid, uuid, text, text, numeric, numeric, numeric, text, numeric);

create function private.adjust_cashea_order(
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
  perform private.require_business_write_access(p_business_id);

  if not private.is_admin() then
    raise exception 'Solo un administrador puede ajustar una Orden Cashea';
  end if;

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

  perform private.validate_cashea_order_input(
    jsonb_build_object(
      'order_number', p_order_number,
      'invoice_number', p_invoice_number,
      'total_usd', p_total_usd,
      'paid_today_usd', p_paid_today_usd,
      'financed_usd', p_financed_usd,
      'coupon_usd', v_coupon_usd,
      'initial_coupon_usd', v_initial_coupon_usd
    )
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

  if p_financed_usd + v_initial_coupon_usd > v_sale_total_usd then
    if v_initial_coupon_usd > 0 then
      raise exception 'El Monto financiado más el cupón inicial no puede superar el total de la Venta';
    end if;
    raise exception 'El Monto financiado no puede superar el total de la Venta';
  end if;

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

create function public.adjust_cashea_order(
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
language sql
security invoker
set search_path = ''
as $$
  select private.adjust_cashea_order($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
$$;

revoke all on function private.adjust_cashea_order(uuid, uuid, text, text, numeric, numeric, numeric, text, numeric, numeric)
  from public, anon, authenticated, service_role;
revoke all on function public.adjust_cashea_order(uuid, uuid, text, text, numeric, numeric, numeric, text, numeric, numeric)
  from public, anon;

grant execute on function private.adjust_cashea_order(uuid, uuid, text, text, numeric, numeric, numeric, text, numeric, numeric)
  to authenticated, service_role;
grant execute on function public.adjust_cashea_order(uuid, uuid, text, text, numeric, numeric, numeric, text, numeric, numeric)
  to authenticated, service_role;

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

  update public.cashea_orders o
  set iva_pct = rates.iva,
      islr_pct = rates.islr,
      expected_net_usd = private.cashea_expected_net(
        o.total_usd,
        o.financed_usd,
        o.service_fee_pct,
        o.advance_fee_pct,
        rates.iva,
        rates.islr,
        o.initial_coupon_usd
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
          total_usd,
          financed_usd,
          p_service_fee_pct,
          p_advance_fee_pct,
          v_iva_pct,
          v_islr_pct,
          initial_coupon_usd
        )
    where business_id = p_business_id
      and status = 'pending';

    get diagnostics v_recalculated = row_count;
  end if;

  return v_recalculated;
end;
$$;

-- El cierre de caja descuenta todo lo que Cashea adeuda (financiado + cupón inicial)
-- para que el Total producido coincida con el efectivo realmente cobrado en caja.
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
  if not private.has_business_access(p_business_id) then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;

  return query
  with transaction_summary as (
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
      coalesce(sum(transaction_line.total_usd), 0)::numeric as total_usd,
      coalesce(sum(transaction_line.total_ves), 0)::numeric as total_ves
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
  cashea_order_line as (
    select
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
        or (cashea_order.status = 'voided' and cashea_order.sale_date < p_date)
      )
  ),
  cashea_summary as (
    select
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
    transaction_summary.total_usd,
    transaction_summary.total_ves,
    return_summary.total_returns,
    return_summary.total_returns_usd,
    return_summary.total_returns_ves,
    transaction_summary.total_usd
      - return_summary.total_returns_usd
      - cashea_summary.cashea_receivable_usd
      + cashea_summary.cashea_voided_return_usd as net_usd,
    transaction_summary.total_ves
      - return_summary.total_returns_ves
      - cashea_summary.cashea_receivable_ves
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

-- Calcula el neto esperado por lote (agrupado por combinación de tasas) para cuadrar con el reporte de Cashea.
drop function public.get_cashea_receivable_summary(uuid, date, date);
drop function private.get_cashea_receivable_summary(uuid, date, date);

create function private.get_cashea_receivable_summary(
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
  if not private.has_business_access(p_business_id) then
    raise exception 'Negocio inexistente, inactivo o no autorizado';
  end if;

  return query
  with pending_orders as (
    select
      o.total_usd,
      o.paid_today_usd,
      o.financed_usd,
      o.initial_coupon_usd,
      o.service_fee_pct,
      o.advance_fee_pct,
      o.iva_pct,
      o.islr_pct,
      o.advance_discount_usd,
      o.expected_net_usd,
      o.sale_date
    from public.cashea_orders o
    where o.business_id = p_business_id
      and o.status = 'pending'
      and (p_from is null or o.sale_date >= p_from)
      and (p_to is null or o.sale_date <= p_to)
  ),
  rate_groups as (
    select
      sum(p.total_usd) as group_total_usd,
      sum(p.financed_usd) as group_financed_usd,
      sum(p.initial_coupon_usd) as group_initial_coupon_usd,
      p.service_fee_pct,
      p.advance_fee_pct,
      p.iva_pct,
      p.islr_pct,
      sum(p.advance_discount_usd) as legacy_advance_discount_usd,
      sum(p.expected_net_usd) as legacy_expected_net_usd
    from pending_orders p
    group by p.service_fee_pct, p.advance_fee_pct, p.iva_pct, p.islr_pct
  ),
  group_totals as (
    select
      case
        when g.iva_pct is not null and g.islr_pct is not null then
          round(g.group_total_usd * g.service_fee_pct / 100, 2)
        else
          g.group_financed_usd + g.group_initial_coupon_usd - g.legacy_expected_net_usd - g.legacy_advance_discount_usd
      end as group_service_fee_usd,
      case
        when g.iva_pct is not null and g.islr_pct is not null then
          round(round(g.group_total_usd * g.service_fee_pct / 100, 2) * g.iva_pct / 100, 2)
        else
          0::numeric
      end as group_iva_usd,
      case
        when g.iva_pct is not null and g.islr_pct is not null then
          round(round(g.group_total_usd * g.service_fee_pct / 100, 2) * g.islr_pct / 100, 2)
        else
          0::numeric
      end as group_islr_usd,
      case
        when g.iva_pct is not null and g.islr_pct is not null then
          private.cashea_advance_discount(g.group_financed_usd, g.advance_fee_pct)
        else
          g.legacy_advance_discount_usd
      end as group_advance_discount_usd,
      case
        when g.iva_pct is not null and g.islr_pct is not null then
          private.cashea_expected_net(
            g.group_total_usd,
            g.group_financed_usd,
            g.service_fee_pct,
            g.advance_fee_pct,
            g.iva_pct,
            g.islr_pct,
            g.group_initial_coupon_usd
          )
        else
          g.legacy_expected_net_usd
      end as group_expected_net_usd
    from rate_groups g
  )
  select
    coalesce((select sum(p.financed_usd) from pending_orders p), 0),
    coalesce((select sum(gt.group_expected_net_usd) from group_totals gt), 0),
    (select count(*)::integer from pending_orders),
    (select min(p.sale_date) from pending_orders p),
    coalesce((select sum(p.initial_coupon_usd) from pending_orders p), 0),
    coalesce((select sum(p.total_usd) from pending_orders p), 0),
    coalesce((select sum(p.paid_today_usd) from pending_orders p), 0),
    coalesce((select sum(gt.group_service_fee_usd) from group_totals gt), 0),
    coalesce((select sum(gt.group_iva_usd) from group_totals gt), 0),
    coalesce((select sum(gt.group_islr_usd) from group_totals gt), 0),
    coalesce((select sum(gt.group_advance_discount_usd) from group_totals gt), 0);
end;
$$;

create function public.get_cashea_receivable_summary(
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
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.get_cashea_receivable_summary(p_business_id, p_from, p_to)
$$;

revoke all on function private.get_cashea_receivable_summary(uuid, date, date)
  from public, anon, authenticated, service_role;
revoke all on function public.get_cashea_receivable_summary(uuid, date, date)
  from public, anon;

grant execute on function private.get_cashea_receivable_summary(uuid, date, date)
  to authenticated, service_role;
grant execute on function public.get_cashea_receivable_summary(uuid, date, date)
  to authenticated, service_role;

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
  v_deposit_id uuid;
begin
  perform private.require_business_write_access(p_business_id);

  if not private.is_admin() then
    raise exception 'Solo un administrador puede registrar un Depósito Cashea';
  end if;

  if v_order_count = 0 then
    raise exception 'Selecciona al menos una Orden Cashea';
  end if;

  if (select count(distinct id) from unnest(p_order_ids) id) < v_order_count then
    raise exception 'Una Orden Cashea está repetida en el depósito';
  end if;

  if p_received_ves is null or p_received_ves <= 0 then
    raise exception 'Los bolívares recibidos deben ser mayores a cero';
  end if;

  if p_applied_rate is not null and p_applied_rate <= 0 then
    raise exception 'La tasa aplicada debe ser mayor a cero';
  end if;

  if p_deposit_date is null then
    raise exception 'La fecha del depósito es requerida';
  end if;

  if p_deposit_date > (now() at time zone 'America/Caracas')::date then
    raise exception 'La fecha del depósito no puede ser futura';
  end if;

  with locked_orders as materialized (
    select
      co.status,
      co.total_usd,
      co.financed_usd,
      co.initial_coupon_usd,
      co.service_fee_pct,
      co.advance_fee_pct,
      co.iva_pct,
      co.islr_pct,
      co.expected_net_usd
    from public.cashea_orders co
    where co.business_id = p_business_id
      and co.id = any(p_order_ids)
    order by co.id
    for update
  ),
  rate_groups as (
    select
      case
        when o.iva_pct is not null and o.islr_pct is not null then
          private.cashea_expected_net(
            sum(o.total_usd),
            sum(o.financed_usd),
            o.service_fee_pct,
            o.advance_fee_pct,
            o.iva_pct,
            o.islr_pct,
            sum(o.initial_coupon_usd)
          )
        else
          sum(o.expected_net_usd)
      end as group_expected_net_usd
    from locked_orders o
    group by o.service_fee_pct, o.advance_fee_pct, o.iva_pct, o.islr_pct
  )
  select
    (select count(*) from locked_orders),
    (select count(*) filter (where status = 'collected') from locked_orders),
    (select count(*) filter (where status = 'voided') from locked_orders),
    coalesce((select sum(group_expected_net_usd) from rate_groups), 0)
  into v_found_count, v_collected_count, v_voided_count, v_expected_net_usd;

  if v_found_count < v_order_count then
    raise exception 'Orden Cashea inexistente o perteneciente a otro negocio';
  end if;

  if v_collected_count > 0 then
    raise exception 'Una de las Órdenes Cashea ya está cobrada';
  end if;

  if v_voided_count > 0 then
    raise exception 'Una de las Órdenes Cashea está anulada';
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
    case when v_expected_net_usd > 0 then nullif(round(p_received_ves / v_expected_net_usd, 4), 0) end,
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
