-- Atomic Cashea sale confirmation via api.confirm_cashea_sale (#152)
-- Coordinates sales, inventory exits, and cashea order/receivable creation in one
-- transaction with request_id idempotency, ADR 0008 VES breakdown (preserving paid_today_ves
-- and assigning the conversion residual to receivable_ves only when squared in USD),
-- and single recognition of commercial surcharge.

CREATE OR REPLACE FUNCTION cashea.order_ves_breakdown(
  p_total_usd numeric,
  p_paid_today_usd numeric,
  p_receivable_usd numeric,
  p_exchange_rate numeric,
  p_sale_total_usd numeric DEFAULT NULL
)
RETURNS TABLE(
  paid_today_ves numeric(12,2),
  receivable_ves numeric(12,2),
  is_squared boolean
)
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $$
declare
  v_rate numeric(12,4);
  v_total_usd numeric(12,2);
  v_paid_today_usd numeric(12,2);
  v_receivable_usd numeric(12,2);
  v_sale_total_usd numeric(12,2);
  v_paid_today_ves numeric(12,2);
  v_is_squared boolean;
begin
  v_rate := private.validate_exchange_rate(p_exchange_rate);
  v_total_usd := private.validate_money_amount(p_total_usd, 'El total de la Orden Cashea');
  v_paid_today_usd := private.validate_money_amount(p_paid_today_usd, 'La Inicial en USD');
  v_receivable_usd := private.validate_money_amount(p_receivable_usd, 'La Cuenta por cobrar Cashea');
  v_sale_total_usd := case
    when p_sale_total_usd is null then null
    else private.validate_money_amount(p_sale_total_usd, 'El total de la Venta')
  end;

  v_paid_today_ves := private.usd_to_ves(v_paid_today_usd, v_rate);
  v_is_squared := (
    v_sale_total_usd is not null
    and v_total_usd = v_sale_total_usd
    and (v_paid_today_usd + v_receivable_usd) = v_sale_total_usd
  );

  return query
  select
    v_paid_today_ves,
    case
      when v_is_squared then (private.usd_to_ves(v_total_usd, v_rate) - v_paid_today_ves)::numeric(12,2)
      else private.usd_to_ves(v_receivable_usd, v_rate)
    end,
    v_is_squared;
end;
$$;

REVOKE ALL ON FUNCTION cashea.order_ves_breakdown(numeric, numeric, numeric, numeric, numeric)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION cashea.create_order_for_sale(
  p_business_id uuid,
  p_sale_id uuid,
  p_cashea jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
declare
  v_sale_date date;
  v_sale_created_at timestamptz;
  v_sale_exchange_rate numeric(12,4);
  v_surcharge_usd numeric(12,2);
  v_products_total_usd numeric;
  v_tx_exchange_rate numeric;
  v_sale_total_usd numeric;
  v_exchange_rate numeric(12,4);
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

  select s.date, s.created_at, s.exchange_rate, s.surcharge_usd
  into v_sale_date, v_sale_created_at, v_sale_exchange_rate, v_surcharge_usd
  from public.sales s
  where s.business_id = p_business_id
    and s.id = p_sale_id;

  if not found then
    raise exception 'Venta inexistente o perteneciente a otro negocio';
  end if;

  select coalesce(sum(t.total_usd), 0), max(t.exchange_rate)
  into v_products_total_usd, v_tx_exchange_rate
  from public.transactions t
  where t.business_id = p_business_id
    and t.sale_id = p_sale_id
    and t.return_id is null;

  if v_tx_exchange_rate is null then
    raise exception 'La Venta no tiene Renglones';
  end if;

  v_exchange_rate := coalesce(v_sale_exchange_rate, v_tx_exchange_rate);
  v_sale_total_usd := v_products_total_usd + coalesce(v_surcharge_usd, 0);

  v_total_usd := (p_cashea->>'total_usd')::numeric;
  v_paid_today_usd := (p_cashea->>'paid_today_usd')::numeric;
  v_financed_usd := (p_cashea->>'financed_usd')::numeric;
  v_coupon_usd := coalesce((p_cashea->>'coupon_usd')::numeric, 0);
  v_initial_coupon_usd := coalesce((p_cashea->>'initial_coupon_usd')::numeric, 0);

  perform private.validate_cashea_receivable_cap(v_financed_usd, v_initial_coupon_usd, v_sale_total_usd);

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
      cashea.expected_net(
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

REVOKE ALL ON FUNCTION cashea.create_order_for_sale(uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.insert_cashea_order(
  p_business_id uuid,
  p_sale_id uuid,
  p_cashea jsonb
)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $$
  select cashea.create_order_for_sale(p_business_id, p_sale_id, p_cashea);
$$;

REVOKE ALL ON FUNCTION private.insert_cashea_order(uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION sales.cashea_sale_receipt(
  p_business_id uuid,
  p_sale_id uuid
)
RETURNS TABLE(
  sale_id uuid,
  business_id uuid,
  user_id uuid,
  date date,
  "time" time without time zone,
  created_at timestamptz,
  exchange_rate numeric,
  products_total_usd numeric,
  products_total_ves numeric,
  surcharge_usd numeric,
  surcharge_ves numeric,
  total_usd numeric,
  total_ves numeric,
  lines jsonb,
  cashea_order jsonb
)
LANGUAGE sql
SET search_path TO ''
AS $$
  select
    r.sale_id,
    r.business_id,
    r.user_id,
    r.date,
    r."time",
    r.created_at,
    r.exchange_rate,
    r.products_total_usd,
    r.products_total_ves,
    r.surcharge_usd,
    r.surcharge_ves,
    r.total_usd,
    r.total_ves,
    r.lines,
    jsonb_build_object(
      'id', co.id,
      'order_number', co.order_number,
      'invoice_number', co.invoice_number,
      'status', co.status,
      'total_usd', co.total_usd,
      'paid_today_usd', co.paid_today_usd,
      'paid_today_ves', ves.paid_today_ves,
      'financed_usd', co.financed_usd,
      'coupon_usd', co.coupon_usd,
      'initial_coupon_usd', co.initial_coupon_usd,
      'receivable_usd', (co.financed_usd + co.initial_coupon_usd)::numeric(12,2),
      'receivable_ves', ves.receivable_ves,
      'expected_net_usd', co.expected_net_usd,
      'exchange_rate', co.exchange_rate,
      'is_squared', ves.is_squared
    ) as cashea_order
  from sales.sale_receipt(p_business_id, p_sale_id) r
  join lateral (
    select o.*
    from public.cashea_orders o
    where o.business_id = r.business_id
      and o.sale_id = r.sale_id
      and o.attached_at is null
    order by
      case when o.status <> 'voided'::public.cashea_order_status then 0 else 1 end,
      o.created_at asc,
      o.id asc
    limit 1
  ) co on true
  cross join lateral cashea.order_ves_breakdown(
    co.total_usd,
    co.paid_today_usd,
    (co.financed_usd + co.initial_coupon_usd)::numeric(12,2),
    co.exchange_rate,
    r.total_usd
  ) ves;
$$;

REVOKE ALL ON FUNCTION sales.cashea_sale_receipt(uuid, uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION sales.confirm_cashea_sale(
  p_business_id uuid,
  p_request_id uuid,
  p_lines jsonb,
  p_exchange_rate numeric,
  p_cashea jsonb,
  p_surcharge_usd numeric DEFAULT 0
)
RETURNS TABLE(
  sale_id uuid,
  business_id uuid,
  user_id uuid,
  date date,
  "time" time without time zone,
  created_at timestamptz,
  exchange_rate numeric,
  products_total_usd numeric,
  products_total_ves numeric,
  surcharge_usd numeric,
  surcharge_ves numeric,
  total_usd numeric,
  total_ves numeric,
  lines jsonb,
  cashea_order jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $_$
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
  v_products_total_usd numeric := 0;
  v_sale_total_usd numeric(12,2);
  v_product_ids uuid[] := '{}';
  v_quantities integer[] := '{}';
  v_prices_usd numeric(12,2)[] := '{}';
  v_line_totals_usd numeric[] := '{}';
  v_normalized_lines jsonb := '[]'::jsonb;
  v_normalized_cashea jsonb;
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

  if p_cashea is null or jsonb_typeof(p_cashea) is distinct from 'object' then
    raise exception 'Los datos de la Orden Cashea son requeridos';
  end if;

  if p_cashea - array[
    'order_number',
    'invoice_number',
    'total_usd',
    'paid_today_usd',
    'financed_usd',
    'coupon_usd',
    'initial_coupon_usd'
  ] <> '{}' then
    raise exception 'La Orden Cashea contiene campos no admitidos.';
  end if;

  v_exchange_rate := private.validate_exchange_rate(p_exchange_rate);
  v_surcharge_usd := private.validate_money_amount(coalesce(p_surcharge_usd, 0), 'El recargo en USD');
  if v_surcharge_usd < 0 then
    raise exception 'El recargo en USD no puede ser negativo';
  end if;

  perform private.validate_cashea_order_input(p_cashea);

  v_normalized_cashea := jsonb_build_object(
    'order_number', btrim(p_cashea->>'order_number'),
    'invoice_number', btrim(p_cashea->>'invoice_number'),
    'total_usd', round((p_cashea->>'total_usd')::numeric, 2),
    'paid_today_usd', round((p_cashea->>'paid_today_usd')::numeric, 2),
    'financed_usd', round((p_cashea->>'financed_usd')::numeric, 2),
    'coupon_usd', round(coalesce((p_cashea->>'coupon_usd')::numeric, 0), 2),
    'initial_coupon_usd', round(coalesce((p_cashea->>'initial_coupon_usd')::numeric, 0), 2)
  );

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

    v_products_total_usd := v_products_total_usd + v_line_total_usd;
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

  v_sale_total_usd := private.validate_money_amount(
    v_products_total_usd + v_surcharge_usd,
    'El total de la Venta'
  );

  perform private.validate_cashea_receivable_cap(
    (v_normalized_cashea->>'financed_usd')::numeric,
    (v_normalized_cashea->>'initial_coupon_usd')::numeric,
    v_sale_total_usd
  );

  v_request_payload := jsonb_build_object(
    'kind', 'cashea',
    'exchange_rate', v_exchange_rate,
    'surcharge_usd', v_surcharge_usd,
    'lines', v_normalized_lines,
    'cashea', v_normalized_cashea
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

    return query select * from sales.cashea_sale_receipt(p_business_id, v_request.sale_id);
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

  perform cashea.create_order_for_sale(p_business_id, v_sale_id, v_normalized_cashea);

  return query select * from sales.cashea_sale_receipt(p_business_id, v_sale_id);
end;
$_$;

REVOKE ALL ON FUNCTION sales.confirm_cashea_sale(uuid, uuid, jsonb, numeric, jsonb, numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sales.confirm_cashea_sale(uuid, uuid, jsonb, numeric, jsonb, numeric)
  TO authenticated;

CREATE OR REPLACE FUNCTION api.confirm_cashea_sale(
  p_business_id uuid,
  p_request_id uuid,
  p_lines jsonb,
  p_exchange_rate numeric,
  p_cashea jsonb,
  p_surcharge_usd numeric DEFAULT 0
)
RETURNS TABLE(
  sale_id uuid,
  business_id uuid,
  user_id uuid,
  date date,
  "time" time without time zone,
  created_at timestamptz,
  exchange_rate numeric,
  products_total_usd numeric,
  products_total_ves numeric,
  surcharge_usd numeric,
  surcharge_ves numeric,
  total_usd numeric,
  total_ves numeric,
  lines jsonb,
  cashea_order jsonb
)
LANGUAGE sql
SET search_path TO ''
AS $$
  select * from sales.confirm_cashea_sale(
    p_business_id,
    p_request_id,
    p_lines,
    p_exchange_rate,
    p_cashea,
    p_surcharge_usd
  );
$$;

REVOKE ALL ON FUNCTION api.confirm_cashea_sale(uuid, uuid, jsonb, numeric, jsonb, numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION api.confirm_cashea_sale(uuid, uuid, jsonb, numeric, jsonb, numeric)
  TO authenticated;

CREATE OR REPLACE FUNCTION private.get_sales_period_summary(
  p_business_id uuid,
  p_from date,
  p_to date
)
RETURNS TABLE(
  sales_count integer,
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
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
declare
  v_from date := case when p_from is not null and p_to is not null and p_from > p_to then p_to else p_from end;
  v_to date := case when p_from is not null and p_to is not null and p_from > p_to then p_from else p_to end;
begin
  perform private.require_business_read_access(p_business_id);

  return query
  with cashea_order_line as (
    select
      cashea_order.sale_id,
      -- El ticket de un grupo histórico ya aporta la inicial al total regular.
      case when cashea_order.sale_id is not null then cashea_order.paid_today_usd else 0 end as paid_today_usd,
      case when cashea_order.sale_id is not null then sale_ves.paid_today_ves else 0 end as paid_today_ves,
      cashea_order.receivable_usd,
      sale_ves.receivable_ves,
      void_ves.receivable_ves as voided_return_ves,
      (v_from is null or cashea_order.sale_date >= v_from)
        and (v_to is null or cashea_order.sale_date <= v_to) as is_receivable,
      cashea_order.status = 'voided'
        and cashea_order.void_reason = 'customer_return'
        and (v_from is null or (cashea_order.voided_at at time zone 'America/Caracas')::date >= v_from)
        and (v_to is null or (cashea_order.voided_at at time zone 'America/Caracas')::date <= v_to)
        as is_voided_return
    from cashea.commercial_orders cashea_order
    left join sales.billed_operations sale_op
      on sale_op.business_id = cashea_order.business_id
     and sale_op.sale_id = cashea_order.sale_id
    cross join lateral cashea.order_ves_breakdown(
      cashea_order.total_usd,
      cashea_order.paid_today_usd,
      cashea_order.receivable_usd,
      cashea_order.exchange_rate,
      sale_op.total_usd
    ) sale_ves
    cross join lateral cashea.order_ves_breakdown(
      cashea_order.total_usd,
      cashea_order.paid_today_usd,
      cashea_order.receivable_usd,
      coalesce(cashea_order.void_exchange_rate, cashea_order.exchange_rate),
      sale_op.total_usd
    ) void_ves
    where cashea_order.business_id = p_business_id
      and (
        (
          (v_from is null or cashea_order.sale_date >= v_from)
          and (v_to is null or cashea_order.sale_date <= v_to)
        )
        or (
          cashea_order.status = 'voided'
          and cashea_order.void_reason = 'customer_return'
          and (v_from is null or (cashea_order.voided_at at time zone 'America/Caracas')::date >= v_from)
          and (v_to is null or (cashea_order.voided_at at time zone 'America/Caracas')::date <= v_to)
        )
      )
  ),
  cashea_receivable_sales as (
    select distinct line.sale_id
    from cashea_order_line line
    where line.is_receivable
  ),
  operation_summary as (
    select
      count(*) filter (where op.counts_as_sale)::integer as sales_count,
      count(*)::integer as billed_operations,
      coalesce(sum(op.line_count), 0)::integer as total_transactions,
      coalesce(sum(op.units), 0)::integer as total_units_sold,
      coalesce(sum(op.total_usd) filter (where crs.sale_id is null), 0)::numeric as non_cashea_total_usd,
      coalesce(sum(op.total_ves) filter (where crs.sale_id is null), 0)::numeric as non_cashea_total_ves
    from sales.billed_operations op
    left join cashea_receivable_sales crs on crs.sale_id = op.sale_id
    where op.business_id = p_business_id
      and (v_from is null or op.date >= v_from)
      and (v_to is null or op.date <= v_to)
  ),
  return_summary as (
    select
      count(*)::integer as total_returns,
      coalesce(sum(customer_return.credit_usd), 0)::numeric as total_returns_usd,
      coalesce(sum(customer_return.credit_ves), 0)::numeric as total_returns_ves
    from public.returns customer_return
    where customer_return.business_id = p_business_id
      and (v_from is null or customer_return.date >= v_from)
      and (v_to is null or customer_return.date <= v_to)
  ),
  cashea_summary as (
    select
      coalesce(sum(line.paid_today_usd) filter (where line.is_receivable), 0)::numeric as cashea_paid_today_usd,
      coalesce(sum(line.paid_today_ves) filter (where line.is_receivable), 0)::numeric as cashea_paid_today_ves,
      coalesce(sum(line.receivable_usd) filter (where line.is_receivable), 0)::numeric as cashea_receivable_usd,
      coalesce(sum(line.receivable_ves) filter (where line.is_receivable), 0)::numeric as cashea_receivable_ves,
      coalesce(sum(line.receivable_usd) filter (where line.is_voided_return), 0)::numeric as cashea_voided_return_usd,
      coalesce(sum(line.voided_return_ves) filter (where line.is_voided_return), 0)::numeric as cashea_voided_return_ves
    from cashea_order_line line
  )
  select
    operation_summary.sales_count,
    operation_summary.billed_operations,
    operation_summary.total_transactions,
    operation_summary.total_units_sold,
    operation_summary.non_cashea_total_usd
      + cashea_summary.cashea_paid_today_usd
      + cashea_summary.cashea_receivable_usd as total_usd,
    operation_summary.non_cashea_total_ves
      + cashea_summary.cashea_paid_today_ves
      + cashea_summary.cashea_receivable_ves as total_ves,
    return_summary.total_returns,
    return_summary.total_returns_usd,
    return_summary.total_returns_ves,
    operation_summary.non_cashea_total_usd
      + cashea_summary.cashea_paid_today_usd
      - return_summary.total_returns_usd
      + cashea_summary.cashea_voided_return_usd as net_usd,
    operation_summary.non_cashea_total_ves
      + cashea_summary.cashea_paid_today_ves
      - return_summary.total_returns_ves
      + cashea_summary.cashea_voided_return_ves as net_ves,
    cashea_summary.cashea_receivable_usd,
    cashea_summary.cashea_receivable_ves,
    cashea_summary.cashea_voided_return_usd,
    cashea_summary.cashea_voided_return_ves
  from operation_summary
  cross join return_summary
  cross join cashea_summary;
end;
$$;

CREATE OR REPLACE FUNCTION private.get_unclosed_cash_close_days(
  p_business_id uuid
)
RETURNS TABLE(
  date date,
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
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
declare
  v_today date := (now() at time zone 'America/Caracas')::date;
begin
  perform private.require_business_read_access(p_business_id);

  return query
  with activity_days as (
    select op.date
    from sales.billed_operations op
    where op.business_id = p_business_id
      and op.date < v_today

    union

    select customer_return.date
    from public.returns customer_return
    where customer_return.business_id = p_business_id
      and customer_return.date < v_today

    union

    select (cashea_order.voided_at at time zone 'America/Caracas')::date as date
    from cashea.commercial_orders cashea_order
    where cashea_order.business_id = p_business_id
      and cashea_order.status = 'voided'
      and cashea_order.void_reason = 'customer_return'
      and (cashea_order.voided_at at time zone 'America/Caracas')::date < v_today
  ),
  unclosed_days as (
    select activity_day.date
    from activity_days activity_day
    where not exists (
      select 1
      from public.cash_closes cash_close
      where cash_close.business_id = p_business_id
        and cash_close.date = activity_day.date
    )
  ),
  cashea_receivable_lines as (
    select
      cashea_order.sale_date as date,
      cashea_order.sale_id,
      -- El ticket de un grupo histórico ya aporta la inicial al total regular.
      case when cashea_order.sale_id is not null then cashea_order.paid_today_usd else 0 end as paid_today_usd,
      case when cashea_order.sale_id is not null then sale_ves.paid_today_ves else 0 end as paid_today_ves,
      cashea_order.receivable_usd,
      sale_ves.receivable_ves
    from cashea.commercial_orders cashea_order
    join unclosed_days day on day.date = cashea_order.sale_date
    left join sales.billed_operations sale_op
      on sale_op.business_id = cashea_order.business_id
     and sale_op.sale_id = cashea_order.sale_id
    cross join lateral cashea.order_ves_breakdown(
      cashea_order.total_usd,
      cashea_order.paid_today_usd,
      cashea_order.receivable_usd,
      cashea_order.exchange_rate,
      sale_op.total_usd
    ) sale_ves
    where cashea_order.business_id = p_business_id
  ),
  cashea_receivable_sales as (
    select distinct line.date, line.sale_id
    from cashea_receivable_lines line
  ),
  cashea_receivable_by_day as (
    select
      line.date,
      coalesce(sum(line.paid_today_usd), 0)::numeric as paid_today_usd,
      coalesce(sum(line.paid_today_ves), 0)::numeric as paid_today_ves,
      coalesce(sum(line.receivable_usd), 0)::numeric as receivable_usd,
      coalesce(sum(line.receivable_ves), 0)::numeric as receivable_ves
    from cashea_receivable_lines line
    group by line.date
  ),
  cashea_voided_by_day as (
    select
      (cashea_order.voided_at at time zone 'America/Caracas')::date as date,
      coalesce(sum(cashea_order.receivable_usd), 0)::numeric as voided_return_usd,
      coalesce(sum(void_ves.receivable_ves), 0)::numeric as voided_return_ves
    from cashea.commercial_orders cashea_order
    join unclosed_days day on day.date = (cashea_order.voided_at at time zone 'America/Caracas')::date
    left join sales.billed_operations sale_op
      on sale_op.business_id = cashea_order.business_id
     and sale_op.sale_id = cashea_order.sale_id
    cross join lateral cashea.order_ves_breakdown(
      cashea_order.total_usd,
      cashea_order.paid_today_usd,
      cashea_order.receivable_usd,
      coalesce(cashea_order.void_exchange_rate, cashea_order.exchange_rate),
      sale_op.total_usd
    ) void_ves
    where cashea_order.business_id = p_business_id
      and cashea_order.status = 'voided'
      and cashea_order.void_reason = 'customer_return'
    group by (cashea_order.voided_at at time zone 'America/Caracas')::date
  ),
  operations_by_day as (
    select
      op.date,
      count(*)::integer as billed_operations,
      coalesce(sum(op.line_count), 0)::integer as total_transactions,
      coalesce(sum(op.units), 0)::integer as total_units_sold,
      coalesce(sum(op.total_usd) filter (where crs.sale_id is null), 0)::numeric as non_cashea_total_usd,
      coalesce(sum(op.total_ves) filter (where crs.sale_id is null), 0)::numeric as non_cashea_total_ves
    from sales.billed_operations op
    join unclosed_days day on day.date = op.date
    left join cashea_receivable_sales crs
      on crs.date = op.date
      and crs.sale_id = op.sale_id
    where op.business_id = p_business_id
    group by op.date
  ),
  returns_by_day as (
    select
      customer_return.date,
      count(*)::integer as total_returns,
      coalesce(sum(customer_return.credit_usd), 0)::numeric as total_returns_usd,
      coalesce(sum(customer_return.credit_ves), 0)::numeric as total_returns_ves
    from public.returns customer_return
    join unclosed_days day on day.date = customer_return.date
    where customer_return.business_id = p_business_id
    group by customer_return.date
  )
  select
    day.date,
    coalesce(ops.billed_operations, 0)::integer,
    coalesce(ops.total_transactions, 0)::integer,
    coalesce(ops.total_units_sold, 0)::integer,
    coalesce(ops.non_cashea_total_usd, 0)
      + coalesce(cr.paid_today_usd, 0)
      + coalesce(cr.receivable_usd, 0) as total_usd,
    coalesce(ops.non_cashea_total_ves, 0)
      + coalesce(cr.paid_today_ves, 0)
      + coalesce(cr.receivable_ves, 0) as total_ves,
    coalesce(ret.total_returns, 0)::integer,
    coalesce(ret.total_returns_usd, 0)::numeric,
    coalesce(ret.total_returns_ves, 0)::numeric,
    coalesce(ops.non_cashea_total_usd, 0)
      + coalesce(cr.paid_today_usd, 0)
      - coalesce(ret.total_returns_usd, 0)
      + coalesce(cv.voided_return_usd, 0) as net_usd,
    coalesce(ops.non_cashea_total_ves, 0)
      + coalesce(cr.paid_today_ves, 0)
      - coalesce(ret.total_returns_ves, 0)
      + coalesce(cv.voided_return_ves, 0) as net_ves,
    coalesce(cr.receivable_usd, 0)::numeric,
    coalesce(cr.receivable_ves, 0)::numeric,
    coalesce(cv.voided_return_usd, 0)::numeric,
    coalesce(cv.voided_return_ves, 0)::numeric
  from unclosed_days day
  left join operations_by_day ops on ops.date = day.date
  left join returns_by_day ret on ret.date = day.date
  left join cashea_receivable_by_day cr on cr.date = day.date
  left join cashea_voided_by_day cv on cv.date = day.date
  order by day.date desc;
end;
$$;

DROP FUNCTION api.get_cashea_orders_for_cash_close(uuid, date, timestamptz);
DROP FUNCTION cashea.get_orders_for_cash_close(uuid, date, timestamptz);

CREATE FUNCTION cashea.get_orders_for_cash_close(
  p_business_id uuid,
  p_date date,
  p_closed_at timestamptz DEFAULT NULL
)
RETURNS TABLE(
  id uuid,
  business_id uuid,
  sale_id uuid,
  sale_date date,
  exchange_rate numeric,
  order_number text,
  invoice_number text,
  total_usd numeric,
  paid_today_usd numeric,
  financed_usd numeric,
  coupon_usd numeric,
  initial_coupon_usd numeric,
  receivable_usd numeric,
  paid_today_ves numeric,
  receivable_ves numeric,
  service_fee_pct numeric,
  advance_fee_pct numeric,
  iva_pct numeric,
  islr_pct numeric,
  advance_discount_usd numeric,
  expected_net_usd numeric,
  status public.cashea_order_status,
  deposit_id uuid,
  collected_at timestamptz,
  voided_at timestamptz,
  voided_by uuid,
  void_reason public.cashea_void_reason,
  void_note text,
  created_by uuid,
  created_at timestamptz,
  attached_at timestamptz,
  void_exchange_rate numeric,
  report_business_id uuid,
  report_business_name text,
  sale_lines jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_accessible_business_ids uuid[];
BEGIN
  PERFORM private.require_business_permission(p_business_id, 'operations.use');

  IF p_date IS NULL THEN
    RAISE EXCEPTION 'La fecha del cierre es requerida';
  END IF;

  v_day_start := p_date::timestamp AT TIME ZONE 'America/Caracas';
  v_day_end := (p_date + 1)::timestamp AT TIME ZONE 'America/Caracas';
  v_accessible_business_ids := private.accessible_business_ids();

  RETURN QUERY
  SELECT
    o.id,
    o.business_id,
    o.sale_id,
    o.sale_date,
    o.exchange_rate,
    o.order_number,
    o.invoice_number,
    o.total_usd,
    o.paid_today_usd,
    o.financed_usd,
    o.coupon_usd,
    o.initial_coupon_usd,
    (o.financed_usd + o.initial_coupon_usd)::numeric(12,2) AS receivable_usd,
    ves.paid_today_ves,
    ves.receivable_ves,
    o.service_fee_pct,
    o.advance_fee_pct,
    o.iva_pct,
    o.islr_pct,
    o.advance_discount_usd,
    o.expected_net_usd,
    o.status,
    o.deposit_id,
    o.collected_at,
    o.voided_at,
    o.voided_by,
    o.void_reason,
    o.void_note,
    o.created_by,
    o.created_at,
    o.attached_at,
    o.void_exchange_rate,
    d.report_business_id,
    CASE
      WHEN rb.id IS NOT NULL AND rb.id = ANY(v_accessible_business_ids) THEN rb.name::text
      ELSE NULL
    END AS report_business_name,
    CASE
      WHEN o.sale_id IS NULL THEN NULL
      ELSE COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'quantity', l.quantity,
              'total_usd', l.total_usd,
              'total_ves', l.total_ves
            )
            ORDER BY COALESCE(l.line_number, 2147483647), l.created_at, l.id
          )
          FROM sales.sale_lines l
          WHERE l.business_id = o.business_id
            AND l.sale_id = o.sale_id
        ),
        '[]'::jsonb
      )
    END AS sale_lines
  FROM public.cashea_orders o
  LEFT JOIN sales.billed_operations sale_op
    ON sale_op.business_id = o.business_id
    AND sale_op.sale_id = o.sale_id
  CROSS JOIN LATERAL cashea.order_ves_breakdown(
    o.total_usd,
    o.paid_today_usd,
    (o.financed_usd + o.initial_coupon_usd)::numeric(12,2),
    o.exchange_rate,
    sale_op.total_usd
  ) ves
  LEFT JOIN public.cashea_deposits d
    ON d.business_id = o.business_id
    AND d.id = o.deposit_id
  LEFT JOIN public.businesses rb
    ON rb.id = d.report_business_id
  WHERE o.business_id = p_business_id
    AND (
      (
        o.sale_date = p_date
        AND (
          o.status <> 'voided'::public.cashea_order_status
          OR o.void_reason = 'customer_return'::public.cashea_void_reason
          OR (p_closed_at IS NOT NULL AND o.voided_at > p_closed_at)
        )
      )
      OR (
        o.sale_date < p_date
        AND o.status = 'voided'::public.cashea_order_status
        AND o.void_reason = 'customer_return'::public.cashea_void_reason
        AND o.voided_at >= v_day_start
        AND o.voided_at < v_day_end
        AND (p_closed_at IS NULL OR o.voided_at <= p_closed_at)
      )
    )
    AND (
      p_closed_at IS NULL
      OR (
        o.created_at <= p_closed_at
        AND (o.attached_at IS NULL OR o.attached_at <= p_closed_at)
      )
    )
  ORDER BY o.created_at DESC, o.id DESC;
END;
$$;

REVOKE ALL ON FUNCTION cashea.get_orders_for_cash_close(uuid, date, timestamptz)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION cashea.get_orders_for_cash_close(uuid, date, timestamptz)
  TO authenticated, service_role;

CREATE FUNCTION api.get_cashea_orders_for_cash_close(
  p_business_id uuid,
  p_date date,
  p_closed_at timestamptz DEFAULT NULL
)
RETURNS TABLE(
  id uuid,
  business_id uuid,
  sale_id uuid,
  sale_date date,
  exchange_rate numeric,
  order_number text,
  invoice_number text,
  total_usd numeric,
  paid_today_usd numeric,
  financed_usd numeric,
  coupon_usd numeric,
  initial_coupon_usd numeric,
  receivable_usd numeric,
  paid_today_ves numeric,
  receivable_ves numeric,
  service_fee_pct numeric,
  advance_fee_pct numeric,
  iva_pct numeric,
  islr_pct numeric,
  advance_discount_usd numeric,
  expected_net_usd numeric,
  status public.cashea_order_status,
  deposit_id uuid,
  collected_at timestamptz,
  voided_at timestamptz,
  voided_by uuid,
  void_reason public.cashea_void_reason,
  void_note text,
  created_by uuid,
  created_at timestamptz,
  attached_at timestamptz,
  void_exchange_rate numeric,
  report_business_id uuid,
  report_business_name text,
  sale_lines jsonb
)
LANGUAGE sql
STABLE
SET search_path TO ''
AS $$
  SELECT *
  FROM cashea.get_orders_for_cash_close(p_business_id, p_date, p_closed_at);
$$;

REVOKE ALL ON FUNCTION api.get_cashea_orders_for_cash_close(uuid, date, timestamptz)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION api.get_cashea_orders_for_cash_close(uuid, date, timestamptz)
  TO authenticated, service_role;
