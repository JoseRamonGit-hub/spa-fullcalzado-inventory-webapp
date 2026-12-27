-- Delivery 16 (#151): Migrate Cashea Orders, Receivables, Commercial Context, and Settings to `cashea` + `api` contracts.
-- Preserves legacy `public.*` and `private.*` contracts during incremental migration.

CREATE SCHEMA IF NOT EXISTS cashea;

REVOKE ALL ON SCHEMA cashea FROM PUBLIC;
GRANT USAGE ON SCHEMA cashea TO authenticated, service_role;

CREATE OR REPLACE FUNCTION cashea.deduction_breakdown(
  p_total_usd numeric,
  p_financed_usd numeric,
  p_service_fee_pct numeric,
  p_advance_fee_pct numeric,
  p_iva_pct numeric,
  p_islr_pct numeric,
  p_initial_coupon_usd numeric DEFAULT 0
) RETURNS TABLE(
  service_fee_usd numeric,
  iva_usd numeric,
  islr_usd numeric,
  advance_discount_usd numeric,
  expected_net_usd numeric
)
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
  SELECT
    base.service_fee_usd,
    taxes.iva_usd,
    taxes.islr_usd,
    base.advance_discount_usd,
    p_financed_usd
      - base.advance_discount_usd
      - base.service_fee_usd
      - taxes.iva_usd
      + taxes.islr_usd
      + p_initial_coupon_usd AS expected_net_usd
  FROM (
    SELECT
      round(p_total_usd * p_service_fee_pct / 100, 2) AS service_fee_usd,
      private.cashea_advance_discount(p_financed_usd, p_advance_fee_pct) AS advance_discount_usd
  ) base
  CROSS JOIN LATERAL (
    SELECT
      round(base.service_fee_usd * p_iva_pct / 100, 2) AS iva_usd,
      round(base.service_fee_usd * p_islr_pct / 100, 2) AS islr_usd
  ) taxes
$$;

REVOKE ALL ON FUNCTION cashea.deduction_breakdown(numeric, numeric, numeric, numeric, numeric, numeric, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cashea.deduction_breakdown(numeric, numeric, numeric, numeric, numeric, numeric, numeric) TO service_role;

CREATE OR REPLACE FUNCTION cashea.expected_net(
  p_total_usd numeric,
  p_financed_usd numeric,
  p_service_fee_pct numeric,
  p_advance_fee_pct numeric,
  p_iva_pct numeric,
  p_islr_pct numeric,
  p_initial_coupon_usd numeric DEFAULT 0
) RETURNS numeric
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
  SELECT b.expected_net_usd
  FROM cashea.deduction_breakdown(
    p_total_usd,
    p_financed_usd,
    p_service_fee_pct,
    p_advance_fee_pct,
    p_iva_pct,
    p_islr_pct,
    p_initial_coupon_usd
  ) b
$$;

REVOKE ALL ON FUNCTION cashea.expected_net(numeric, numeric, numeric, numeric, numeric, numeric, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cashea.expected_net(numeric, numeric, numeric, numeric, numeric, numeric, numeric) TO service_role;

CREATE OR REPLACE FUNCTION private.cashea_deduction_breakdown(
  p_total_usd numeric,
  p_financed_usd numeric,
  p_service_fee_pct numeric,
  p_advance_fee_pct numeric,
  p_iva_pct numeric,
  p_islr_pct numeric,
  p_initial_coupon_usd numeric DEFAULT 0
) RETURNS TABLE(
  service_fee_usd numeric,
  iva_usd numeric,
  islr_usd numeric,
  advance_discount_usd numeric,
  expected_net_usd numeric
)
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
  SELECT *
  FROM cashea.deduction_breakdown(
    p_total_usd,
    p_financed_usd,
    p_service_fee_pct,
    p_advance_fee_pct,
    p_iva_pct,
    p_islr_pct,
    p_initial_coupon_usd
  )
$$;

CREATE OR REPLACE FUNCTION private.cashea_expected_net(
  p_total_usd numeric,
  p_financed_usd numeric,
  p_service_fee_pct numeric,
  p_advance_fee_pct numeric,
  p_iva_pct numeric,
  p_islr_pct numeric,
  p_initial_coupon_usd numeric DEFAULT 0
) RETURNS numeric
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
  SELECT cashea.expected_net(
    p_total_usd,
    p_financed_usd,
    p_service_fee_pct,
    p_advance_fee_pct,
    p_iva_pct,
    p_islr_pct,
    p_initial_coupon_usd
  )
$$;

CREATE OR REPLACE VIEW cashea.orders WITH (security_invoker = true) AS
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
  rb.name::text AS report_business_name
FROM public.cashea_orders o
LEFT JOIN public.cashea_deposits d
  ON d.business_id = o.business_id
  AND d.id = o.deposit_id
LEFT JOIN public.businesses rb
  ON rb.id = d.report_business_id;

REVOKE ALL ON TABLE cashea.orders FROM PUBLIC;
GRANT SELECT ON TABLE cashea.orders TO authenticated, service_role;

CREATE OR REPLACE VIEW cashea.commercial_orders WITH (security_invoker = true) AS
SELECT
  o.id,
  o.business_id,
  o.sale_id,
  o.sale_date,
  o.order_number,
  o.invoice_number,
  o.status,
  o.void_reason,
  o.total_usd,
  o.paid_today_usd,
  o.financed_usd,
  o.coupon_usd,
  o.initial_coupon_usd,
  (o.financed_usd + o.initial_coupon_usd)::numeric(12,2) AS receivable_usd,
  o.exchange_rate,
  o.void_exchange_rate,
  o.attached_at,
  o.collected_at,
  o.voided_at,
  o.created_at
FROM public.cashea_orders o
WHERE o.status <> 'voided'::public.cashea_order_status
   OR o.void_reason = 'customer_return'::public.cashea_void_reason;

REVOKE ALL ON TABLE cashea.commercial_orders FROM PUBLIC;
GRANT SELECT ON TABLE cashea.commercial_orders TO authenticated, service_role;

-- Rewire cross-module domain queries to consume cashea.commercial_orders instead of public.cashea_orders directly.
CREATE OR REPLACE VIEW sales.sales WITH (security_invoker = true) AS
SELECT
  'sale:'::text || s.id::text AS id,
  s.business_id,
  s.id AS sale_id,
  'sale'::text AS source_kind,
  s.user_id,
  u.fullname::text AS seller_fullname,
  s.date,
  s.time,
  s.created_at,
  COALESCE(s.exchange_rate, agg.exchange_rate) AS exchange_rate,
  agg.line_count,
  agg.quantity,
  agg.products_total_usd + s.surcharge_usd AS total_usd,
  agg.products_total_ves + s.surcharge_ves AS total_ves,
  agg.lines,
  co.id AS cashea_order_id,
  co.order_number AS cashea_order_number,
  co.status AS cashea_order_status,
  co.void_reason AS cashea_order_void_reason,
  rr.id AS replacement_return_id,
  rr.date AS replacement_return_date,
  orr.id AS origin_return_id,
  orr.date AS origin_return_date,
  agg.products_total_usd,
  agg.products_total_ves,
  s.surcharge_usd,
  s.surcharge_ves
FROM public.sales s
JOIN LATERAL (
  SELECT
    min(l.exchange_rate)::numeric(12,4) AS exchange_rate,
    count(*)::integer AS line_count,
    sum(l.quantity)::integer AS quantity,
    sum(l.total_usd) AS products_total_usd,
    sum(l.total_ves) AS products_total_ves,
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
      ORDER BY COALESCE(l.line_number, 2147483647), l.created_at, l.id
    ) AS lines
  FROM sales.sale_lines l
  WHERE l.business_id = s.business_id
    AND l.sale_id = s.id
  HAVING count(*) > 0
) agg ON true
LEFT JOIN public.users u
  ON u.id = s.user_id
LEFT JOIN LATERAL (
  SELECT
    o.id,
    o.order_number,
    o.status,
    o.void_reason
  FROM cashea.commercial_orders o
  WHERE o.business_id = s.business_id
    AND o.sale_id = s.id
  ORDER BY
    CASE WHEN o.status <> 'voided'::public.cashea_order_status THEN 0 ELSE 1 END,
    o.created_at DESC,
    o.id DESC
  LIMIT 1
) co ON true
LEFT JOIN LATERAL (
  SELECT r.id, r.date
  FROM public.returns r
  WHERE r.business_id = s.business_id
    AND r.replacement_sale_id = s.id
  ORDER BY r.created_at DESC, r.id DESC
  LIMIT 1
) rr ON true
LEFT JOIN LATERAL (
  SELECT r.id, r.date
  FROM public.returns r
  WHERE r.business_id = s.business_id
    AND (
      r.origin_sale_id = s.id
      OR EXISTS (
        SELECT 1
        FROM public.return_items ri
        JOIN public.transactions t
          ON t.business_id = ri.business_id
          AND t.id = ri.origin_transaction_id
        WHERE ri.business_id = r.business_id
          AND ri.return_id = r.id
          AND t.sale_id = s.id
      )
    )
  ORDER BY r.created_at DESC, r.id DESC
  LIMIT 1
) orr ON true

UNION ALL

SELECT
  l.sale_record_id AS id,
  l.business_id,
  NULL::uuid AS sale_id,
  l.source_kind,
  l.user_id,
  u.fullname::text AS seller_fullname,
  l.date,
  l.time,
  l.created_at,
  l.exchange_rate,
  1 AS line_count,
  l.quantity,
  l.total_usd::numeric AS total_usd,
  l.total_ves::numeric AS total_ves,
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
  ) AS lines,
  NULL::uuid AS cashea_order_id,
  NULL::text AS cashea_order_number,
  NULL::public.cashea_order_status AS cashea_order_status,
  NULL::public.cashea_void_reason AS cashea_order_void_reason,
  NULL::uuid AS replacement_return_id,
  NULL::date AS replacement_return_date,
  orr.id AS origin_return_id,
  orr.date AS origin_return_date,
  l.total_usd::numeric AS products_total_usd,
  l.total_ves::numeric AS products_total_ves,
  0::numeric(12,2) AS surcharge_usd,
  0::numeric(12,2) AS surcharge_ves
FROM sales.sale_lines l
LEFT JOIN public.users u
  ON u.id = l.user_id
LEFT JOIN LATERAL (
  SELECT r.id, r.date
  FROM public.return_items ri
  JOIN public.returns r
    ON r.business_id = ri.business_id
    AND r.id = ri.return_id
  WHERE ri.business_id = l.business_id
    AND ri.origin_transaction_id = l.id
  ORDER BY r.created_at DESC, r.id DESC
  LIMIT 1
) orr ON true
WHERE l.sale_id IS NULL;

CREATE OR REPLACE FUNCTION inventory.get_product_history(
  p_business_id uuid,
  p_product_id uuid,
  p_start_date date DEFAULT NULL,
  p_end_date date DEFAULT NULL,
  p_show_all boolean DEFAULT false
) RETURNS TABLE(
  id uuid,
  business_id uuid,
  product_id uuid,
  user_id uuid,
  type public.movement_types,
  quantity integer,
  date date,
  "time" time without time zone,
  created_at timestamp with time zone,
  sale_id uuid,
  return_id uuid,
  stock_before integer,
  price_usd numeric,
  price_usd_before numeric,
  description_before text,
  adjustment_reason text,
  user_fullname text,
  is_replacement_exit boolean,
  cashea_order_id uuid,
  cashea_order_number text,
  cashea_order_status public.cashea_order_status,
  cashea_order_void_reason public.cashea_void_reason,
  code_before text,
  code_after text,
  description_after text
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  with date_bounds as (
    select
      case
        when p_show_all then null
        else coalesce(p_start_date, (now() at time zone 'America/Caracas')::date - 29)
      end as start_date,
      case
        when p_show_all then null
        else coalesce(p_end_date, (now() at time zone 'America/Caracas')::date)
      end as end_date
  )
  select
    movement.id,
    movement.business_id,
    movement.product_id,
    movement.user_id,
    movement.type,
    movement.quantity,
    movement.date,
    movement.time,
    movement.created_at,
    movement.sale_id,
    movement.return_id,
    movement.stock_before,
    movement.price_usd,
    movement.price_usd_before,
    movement.description_before,
    movement.adjustment_reason,
    movement_user.fullname,
    (
      movement.type = 'exit'
      and movement.sale_id is not null
      and exists (
        select 1
        from public.returns replacement_return
        where replacement_return.business_id = movement.business_id
          and replacement_return.replacement_sale_id = movement.sale_id
      )
    ) as is_replacement_exit,
    cashea_order.id as cashea_order_id,
    cashea_order.order_number as cashea_order_number,
    cashea_order.status as cashea_order_status,
    cashea_order.void_reason as cashea_order_void_reason,
    movement.code_before,
    movement.code_after,
    movement.description_after
  from public.inventory_movements movement
  join public.users movement_user on movement_user.id = movement.user_id
  left join public.returns linked_return
    on linked_return.business_id = movement.business_id
    and linked_return.id = movement.return_id
  left join lateral (
    select
      co.id,
      co.order_number,
      co.status,
      co.void_reason
    from cashea.commercial_orders co
    where co.business_id = movement.business_id
      and (
        (movement.sale_id is not null and co.sale_id = movement.sale_id)
        or (
          movement.return_id is not null
          and (
            (linked_return.origin_cashea_order_id is not null and co.id = linked_return.origin_cashea_order_id)
            or (
              linked_return.origin_cashea_order_id is null
              and linked_return.origin_sale_id is not null
              and co.sale_id = linked_return.origin_sale_id
            )
          )
        )
      )
    order by (co.status <> 'voided') desc, co.created_at desc, co.id desc
    limit 1
  ) cashea_order on true
  cross join date_bounds
  where movement.business_id = p_business_id
    and movement.product_id = p_product_id
    and (date_bounds.start_date is null or movement.date >= date_bounds.start_date)
    and (date_bounds.end_date is null or movement.date <= date_bounds.end_date)
  order by
    movement.created_at desc nulls last,
    case
      when movement.type = 'exit' then 0
      when movement.type = 'return' then 1
      else 2
    end asc,
    movement.id desc;
$$;

CREATE OR REPLACE FUNCTION private.get_sales_period_summary(
  p_business_id uuid,
  p_from date,
  p_to date
) RETURNS TABLE(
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
SET search_path = ''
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
      case when cashea_order.sale_id is not null
        then round(cashea_order.paid_today_usd * cashea_order.exchange_rate, 2)
        else 0 end as paid_today_ves,
      cashea_order.receivable_usd,
      round(cashea_order.receivable_usd * cashea_order.exchange_rate, 2) as receivable_ves,
      round(
        cashea_order.receivable_usd
          * coalesce(cashea_order.void_exchange_rate, cashea_order.exchange_rate),
        2
      ) as voided_return_ves,
      (v_from is null or cashea_order.sale_date >= v_from)
        and (v_to is null or cashea_order.sale_date <= v_to) as is_receivable,
      cashea_order.status = 'voided'
        and cashea_order.void_reason = 'customer_return'
        and (v_from is null or (cashea_order.voided_at at time zone 'America/Caracas')::date >= v_from)
        and (v_to is null or (cashea_order.voided_at at time zone 'America/Caracas')::date <= v_to)
        as is_voided_return
    from cashea.commercial_orders cashea_order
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
) RETURNS TABLE(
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
SET search_path = ''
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
      case when cashea_order.sale_id is not null
        then round(cashea_order.paid_today_usd * cashea_order.exchange_rate, 2)
        else 0 end as paid_today_ves,
      cashea_order.receivable_usd,
      round(cashea_order.receivable_usd * cashea_order.exchange_rate, 2) as receivable_ves
    from cashea.commercial_orders cashea_order
    join unclosed_days day on day.date = cashea_order.sale_date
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
      coalesce(
        sum(
          round(
            cashea_order.receivable_usd
              * coalesce(cashea_order.void_exchange_rate, cashea_order.exchange_rate),
            2
          )
        ),
        0
      )::numeric as voided_return_ves
    from cashea.commercial_orders cashea_order
    join unclosed_days day on day.date = (cashea_order.voided_at at time zone 'America/Caracas')::date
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

CREATE OR REPLACE FUNCTION returns.assert_origin_sale_compatible(
  p_business_id uuid,
  p_sale_id uuid,
  p_allow_collected_cashea boolean
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
declare
  v_order cashea.commercial_orders%rowtype;
begin
  if p_sale_id is null then
    return;
  end if;

  select *
  into v_order
  from cashea.commercial_orders co
  where co.business_id = p_business_id
    and co.sale_id = p_sale_id
  order by
    case when co.status <> 'voided'::public.cashea_order_status then 0 else 1 end,
    co.created_at desc,
    co.id desc
  limit 1;

  if not found then
    return;
  end if;

  if v_order.status = 'pending'::public.cashea_order_status then
    raise exception 'Las devoluciones de Ventas con Orden Cashea pendiente deben registrarse desde Cashea.';
  end if;

  if v_order.status = 'voided'::public.cashea_order_status
     and v_order.void_reason = 'customer_return'::public.cashea_void_reason then
    raise exception 'La Venta de origen ya fue devuelta mediante anulación de su Orden Cashea.';
  end if;

  if v_order.status = 'collected'::public.cashea_order_status and not p_allow_collected_cashea then
    raise exception 'Para una Venta con Orden Cashea cobrada solo se admite Cambio sin alterar la orden.';
  end if;
end;
$$;

CREATE OR REPLACE VIEW returns.returnable_deliveries WITH (security_invoker = true) AS
SELECT
  t.id,
  t.business_id,
  returns.delivery_kind(t.sale_id, t.return_id) AS delivery_kind,
  t.sale_id,
  t.return_id,
  t.line_number,
  t.product_id,
  coalesce(t.product_code, p.code::text) AS product_code,
  coalesce(t.product_description, p.description::text) AS product_description,
  (t.product_code IS NULL OR t.product_description IS NULL) AS is_current_product_reference,
  t.quantity AS delivered_quantity,
  CASE
    WHEN cashea_voided.is_voided_return THEN t.quantity
    ELSE coalesce(ret.returned_quantity, 0)
  END AS returned_quantity,
  CASE
    WHEN cashea_voided.is_voided_return THEN 0
    ELSE greatest(t.quantity - coalesce(ret.returned_quantity, 0), 0)
  END AS available_quantity,
  t.price_usd,
  t.price_ves,
  t.total_usd,
  t.total_ves,
  t.exchange_rate,
  t.user_id,
  t.date,
  t.time,
  t.created_at
FROM public.transactions t
JOIN public.products p
  ON p.business_id = t.business_id
  AND p.id = t.product_id
LEFT JOIN LATERAL (
  SELECT sum(ri.quantity)::integer AS returned_quantity
  FROM public.return_items ri
  WHERE ri.business_id = t.business_id
    AND ri.origin_transaction_id = t.id
) ret ON true
LEFT JOIN LATERAL (
  SELECT exists (
    SELECT 1
    FROM cashea.commercial_orders co
    WHERE t.sale_id IS NOT NULL
      AND co.business_id = t.business_id
      AND co.sale_id = t.sale_id
      AND co.status = 'voided'::public.cashea_order_status
      AND co.void_reason = 'customer_return'::public.cashea_void_reason
  ) AS is_voided_return
) cashea_voided ON true;

CREATE OR REPLACE FUNCTION cashea.pending_rate_groups(
  p_business_id uuid,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_order_ids uuid[] DEFAULT NULL
) RETURNS TABLE(
  orders_count integer,
  oldest_sale_date date,
  total_usd numeric,
  paid_today_usd numeric,
  financed_usd numeric,
  initial_coupon_usd numeric,
  receivable_usd numeric,
  service_fee_usd numeric,
  iva_usd numeric,
  islr_usd numeric,
  advance_discount_usd numeric,
  expected_net_usd numeric
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH grouped AS (
    SELECT
      count(*)::integer AS orders_count,
      min(o.sale_date) AS oldest_sale_date,
      sum(o.total_usd) AS total_usd,
      sum(o.paid_today_usd) AS paid_today_usd,
      sum(o.financed_usd) AS financed_usd,
      sum(o.initial_coupon_usd) AS initial_coupon_usd,
      sum(o.financed_usd + o.initial_coupon_usd) AS receivable_usd,
      o.service_fee_pct,
      o.advance_fee_pct,
      o.iva_pct,
      o.islr_pct
    FROM public.cashea_orders o
    WHERE o.business_id = p_business_id
      AND o.status = 'pending'::public.cashea_order_status
      AND (p_from IS NULL OR o.sale_date >= p_from)
      AND (p_to IS NULL OR o.sale_date <= p_to)
      AND (p_order_ids IS NULL OR o.id = ANY(p_order_ids))
    GROUP BY o.service_fee_pct, o.advance_fee_pct, o.iva_pct, o.islr_pct
  )
  SELECT
    g.orders_count,
    g.oldest_sale_date,
    g.total_usd,
    g.paid_today_usd,
    g.financed_usd,
    g.initial_coupon_usd,
    g.receivable_usd,
    b.service_fee_usd,
    b.iva_usd,
    b.islr_usd,
    b.advance_discount_usd,
    b.expected_net_usd
  FROM grouped g
  CROSS JOIN LATERAL cashea.deduction_breakdown(
    g.total_usd,
    g.financed_usd,
    g.service_fee_pct,
    g.advance_fee_pct,
    g.iva_pct,
    g.islr_pct,
    g.initial_coupon_usd
  ) b
$$;

REVOKE ALL ON FUNCTION cashea.pending_rate_groups(uuid, date, date, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cashea.pending_rate_groups(uuid, date, date, uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION private.cashea_pending_rate_groups(
  p_business_id uuid,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_order_ids uuid[] DEFAULT NULL
) RETURNS TABLE(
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
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    g.orders_count,
    g.oldest_sale_date,
    g.total_usd,
    g.paid_today_usd,
    g.financed_usd,
    g.initial_coupon_usd,
    g.service_fee_usd,
    g.iva_usd,
    g.islr_usd,
    g.advance_discount_usd,
    g.expected_net_usd
  FROM cashea.pending_rate_groups(p_business_id, p_from, p_to, p_order_ids) g
$$;

CREATE OR REPLACE FUNCTION cashea.get_receivable_summary(
  p_business_id uuid,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL
) RETURNS TABLE(
  financed_usd numeric,
  initial_coupon_usd numeric,
  receivable_usd numeric,
  expected_net_usd numeric,
  orders_count integer,
  oldest_sale_date date,
  total_usd numeric,
  paid_today_usd numeric,
  service_fee_usd numeric,
  iva_usd numeric,
  islr_usd numeric,
  advance_discount_usd numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_from date := CASE WHEN p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN p_to ELSE p_from END;
  v_to date := CASE WHEN p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN p_from ELSE p_to END;
BEGIN
  PERFORM private.require_business_permission(p_business_id, 'operations.use');

  RETURN QUERY
  SELECT
    coalesce(sum(g.financed_usd), 0),
    coalesce(sum(g.initial_coupon_usd), 0),
    coalesce(sum(g.receivable_usd), 0),
    coalesce(sum(g.expected_net_usd), 0),
    coalesce(sum(g.orders_count), 0)::integer,
    min(g.oldest_sale_date),
    coalesce(sum(g.total_usd), 0),
    coalesce(sum(g.paid_today_usd), 0),
    coalesce(sum(g.service_fee_usd), 0),
    coalesce(sum(g.iva_usd), 0),
    coalesce(sum(g.islr_usd), 0),
    coalesce(sum(g.advance_discount_usd), 0)
  FROM cashea.pending_rate_groups(p_business_id, v_from, v_to) g;
END;
$$;

REVOKE ALL ON FUNCTION cashea.get_receivable_summary(uuid, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cashea.get_receivable_summary(uuid, date, date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.get_cashea_receivable_summary(
  p_business_id uuid,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL
) RETURNS TABLE(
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
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    s.financed_usd,
    s.expected_net_usd,
    s.orders_count,
    s.oldest_sale_date,
    s.initial_coupon_usd,
    s.total_usd,
    s.paid_today_usd,
    s.service_fee_usd,
    s.iva_usd,
    s.islr_usd,
    s.advance_discount_usd
  FROM cashea.get_receivable_summary(p_business_id, p_from, p_to) s
$$;

CREATE OR REPLACE FUNCTION cashea.get_collection_status(
  p_business_id uuid,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL
) RETURNS TABLE(
  sale_date date,
  orders_count integer,
  collected_count integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_from date := CASE WHEN p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN p_to ELSE p_from END;
  v_to date := CASE WHEN p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN p_from ELSE p_to END;
BEGIN
  PERFORM private.require_business_permission(p_business_id, 'operations.use');

  RETURN QUERY
  SELECT
    o.sale_date,
    count(*)::integer,
    (count(*) FILTER (WHERE o.status = 'collected'::public.cashea_order_status))::integer
  FROM public.cashea_orders o
  WHERE o.business_id = p_business_id
    AND o.status <> 'voided'::public.cashea_order_status
    AND (v_from IS NULL OR o.sale_date >= v_from)
    AND (v_to IS NULL OR o.sale_date <= v_to)
  GROUP BY o.sale_date
  ORDER BY o.sale_date ASC;
END;
$$;

REVOKE ALL ON FUNCTION cashea.get_collection_status(uuid, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cashea.get_collection_status(uuid, date, date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.get_cashea_collection_status(
  p_business_id uuid,
  p_from date,
  p_to date
) RETURNS TABLE(
  sale_date date,
  orders_count integer,
  collected_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT * FROM cashea.get_collection_status(p_business_id, p_from, p_to)
$$;

CREATE OR REPLACE FUNCTION cashea.get_order_detail(
  p_business_id uuid,
  p_order_id uuid
) RETURNS TABLE(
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
  service_fee_pct numeric,
  advance_fee_pct numeric,
  iva_pct numeric,
  islr_pct numeric,
  advance_discount_usd numeric,
  expected_net_usd numeric,
  status public.cashea_order_status,
  deposit_id uuid,
  collected_at timestamp with time zone,
  voided_at timestamp with time zone,
  voided_by uuid,
  void_reason public.cashea_void_reason,
  void_note text,
  created_by uuid,
  created_at timestamp with time zone,
  attached_at timestamp with time zone,
  void_exchange_rate numeric,
  deposit jsonb,
  adjustments jsonb,
  deposit_reversals jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_accessible_business_ids uuid[];
BEGIN
  PERFORM private.require_business_permission(p_business_id, 'operations.use');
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
    CASE
      WHEN d.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'report_business_id', d.report_business_id,
        'report_business', CASE
          WHEN rb.id IS NOT NULL AND rb.id = ANY(v_accessible_business_ids)
            THEN jsonb_build_object('name', rb.name::text)
          ELSE NULL
        END,
        'original_net_usd', d.original_net_usd,
        'expected_net_usd', d.expected_net_usd,
        'report_adjustments', d.report_adjustments,
        'adjustment_note', d.adjustment_note,
        'operator', CASE
          WHEN du.id IS NOT NULL THEN jsonb_build_object('fullname', du.fullname::text)
          ELSE NULL
        END
      )
    END AS deposit,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', a.id,
            'created_at', a.created_at,
            'note', a.note
          )
          ORDER BY a.created_at DESC, a.id DESC
        )
        FROM public.cashea_order_adjustments a
        WHERE a.business_id = o.business_id
          AND a.order_id = o.id
      ),
      '[]'::jsonb
    ) AS adjustments,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'deposit_id', r.deposit_id,
            'collected_at', r.collected_at,
            'deposit', CASE
              WHEN rd.id IS NOT NULL THEN jsonb_build_object(
                'reverted_at', rd.reverted_at,
                'revert_note', rd.revert_note,
                'original_net_usd', rd.original_net_usd,
                'expected_net_usd', rd.expected_net_usd,
                'report_adjustments', rd.report_adjustments,
                'adjustment_note', rd.adjustment_note,
                'operator', CASE
                  WHEN ru.id IS NOT NULL THEN jsonb_build_object('fullname', ru.fullname::text)
                  ELSE NULL
                END
              )
              ELSE NULL
            END
          )
          ORDER BY r.collected_at DESC, r.deposit_id DESC
        )
        FROM public.cashea_order_deposit_reversals r
        LEFT JOIN public.cashea_deposits rd
          ON rd.business_id = r.business_id
          AND rd.id = r.deposit_id
        LEFT JOIN public.users ru
          ON ru.id = rd.created_by
        WHERE r.business_id = o.business_id
          AND r.order_id = o.id
      ),
      '[]'::jsonb
    ) AS deposit_reversals
  FROM public.cashea_orders o
  LEFT JOIN public.cashea_deposits d
    ON d.business_id = o.business_id
    AND d.id = o.deposit_id
  LEFT JOIN public.businesses rb
    ON rb.id = d.report_business_id
  LEFT JOIN public.users du
    ON du.id = d.created_by
  WHERE o.business_id = p_business_id
    AND o.id = p_order_id;
END;
$$;

REVOKE ALL ON FUNCTION cashea.get_order_detail(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cashea.get_order_detail(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION cashea.get_orders_for_cash_close(
  p_business_id uuid,
  p_date date,
  p_closed_at timestamp with time zone DEFAULT NULL
) RETURNS TABLE(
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
  service_fee_pct numeric,
  advance_fee_pct numeric,
  iva_pct numeric,
  islr_pct numeric,
  advance_discount_usd numeric,
  expected_net_usd numeric,
  status public.cashea_order_status,
  deposit_id uuid,
  collected_at timestamp with time zone,
  voided_at timestamp with time zone,
  voided_by uuid,
  void_reason public.cashea_void_reason,
  void_note text,
  created_by uuid,
  created_at timestamp with time zone,
  attached_at timestamp with time zone,
  void_exchange_rate numeric,
  report_business_id uuid,
  report_business_name text,
  sale_lines jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_day_start timestamp with time zone;
  v_day_end timestamp with time zone;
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

REVOKE ALL ON FUNCTION cashea.get_orders_for_cash_close(uuid, date, timestamp with time zone) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cashea.get_orders_for_cash_close(uuid, date, timestamp with time zone) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION cashea.get_settings(
  p_business_id uuid
) RETURNS TABLE(
  business_id uuid,
  service_fee_pct numeric,
  advance_fee_pct numeric,
  iva_pct numeric,
  islr_pct numeric,
  updated_by uuid,
  updated_at timestamp with time zone
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_business_permission(
    p_business_id,
    'cashea.configure',
    'Solo un administrador puede consultar las tasas de Cashea'
  );

  RETURN QUERY
  SELECT
    target.business_id,
    coalesce(a.cashea_service_fee_pct, 4.00)::numeric(5,2) AS service_fee_pct,
    coalesce(a.cashea_advance_fee_pct, 4.00)::numeric(5,2) AS advance_fee_pct,
    coalesce(a.cashea_iva_pct, 16.00)::numeric(5,2) AS iva_pct,
    coalesce(a.cashea_islr_pct, 2.00)::numeric(5,2) AS islr_pct,
    a.updated_by,
    a.updated_at
  FROM (SELECT p_business_id AS business_id) target
  LEFT JOIN public.app_settings a
    ON a.business_id = target.business_id;
END;
$$;

REVOKE ALL ON FUNCTION cashea.get_settings(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cashea.get_settings(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION cashea.update_settings(
  p_business_id uuid,
  p_service_fee_pct numeric,
  p_advance_fee_pct numeric,
  p_apply_to_pending boolean DEFAULT false,
  p_iva_pct numeric DEFAULT NULL,
  p_islr_pct numeric DEFAULT NULL
) RETURNS TABLE(
  business_id uuid,
  service_fee_pct numeric,
  advance_fee_pct numeric,
  iva_pct numeric,
  islr_pct numeric,
  updated_by uuid,
  updated_at timestamp with time zone,
  recalculated_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rates record;
  v_saved public.app_settings%ROWTYPE;
  v_recalculated integer := 0;
BEGIN
  PERFORM private.require_business_permission(
    p_business_id,
    'cashea.configure',
    'Solo un administrador puede cambiar las tasas de Cashea'
  );

  IF p_service_fee_pct IS NULL
    OR p_advance_fee_pct IS NULL
    OR p_service_fee_pct NOT BETWEEN 0 AND 100
    OR p_advance_fee_pct NOT BETWEEN 0 AND 100
    OR (p_iva_pct IS NOT NULL AND p_iva_pct NOT BETWEEN 0 AND 100)
    OR (p_islr_pct IS NOT NULL AND p_islr_pct NOT BETWEEN 0 AND 100)
  THEN
    RAISE EXCEPTION 'Las tasas de Cashea deben estar entre 0 y 100';
  END IF;

  IF p_service_fee_pct <> round(p_service_fee_pct, 2)
    OR p_advance_fee_pct <> round(p_advance_fee_pct, 2)
    OR (p_iva_pct IS NOT NULL AND p_iva_pct <> round(p_iva_pct, 2))
    OR (p_islr_pct IS NOT NULL AND p_islr_pct <> round(p_islr_pct, 2))
  THEN
    RAISE EXCEPTION 'Las tasas de Cashea admiten como máximo dos decimales';
  END IF;

  PERFORM 1 FROM public.businesses b WHERE b.id = p_business_id FOR NO KEY UPDATE;

  SELECT * INTO v_rates FROM private.get_cashea_rates(p_business_id);

  INSERT INTO public.app_settings (
    business_id,
    cashea_service_fee_pct,
    cashea_advance_fee_pct,
    cashea_iva_pct,
    cashea_islr_pct,
    updated_by,
    updated_at
  )
  VALUES (
    p_business_id,
    p_service_fee_pct,
    p_advance_fee_pct,
    coalesce(p_iva_pct, v_rates.iva_pct),
    coalesce(p_islr_pct, v_rates.islr_pct),
    (SELECT auth.uid()),
    now()
  )
  ON CONFLICT ON CONSTRAINT app_settings_pkey DO UPDATE
  SET cashea_service_fee_pct = excluded.cashea_service_fee_pct,
      cashea_advance_fee_pct = excluded.cashea_advance_fee_pct,
      cashea_iva_pct = coalesce(p_iva_pct, app_settings.cashea_iva_pct),
      cashea_islr_pct = coalesce(p_islr_pct, app_settings.cashea_islr_pct),
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  RETURNING * INTO v_saved;

  IF coalesce(p_apply_to_pending, false) THEN
    WITH locked_pending AS (
      SELECT o.id
      FROM public.cashea_orders o
      WHERE o.business_id = p_business_id
        AND o.status = 'pending'::public.cashea_order_status
      ORDER BY o.id
      FOR UPDATE
    )
    UPDATE public.cashea_orders o
    SET service_fee_pct = v_saved.cashea_service_fee_pct,
        advance_fee_pct = v_saved.cashea_advance_fee_pct,
        iva_pct = v_saved.cashea_iva_pct,
        islr_pct = v_saved.cashea_islr_pct,
        expected_net_usd = cashea.expected_net(
          o.total_usd,
          o.financed_usd,
          v_saved.cashea_service_fee_pct,
          v_saved.cashea_advance_fee_pct,
          v_saved.cashea_iva_pct,
          v_saved.cashea_islr_pct,
          o.initial_coupon_usd
        )
    FROM locked_pending lp
    WHERE o.id = lp.id;

    GET DIAGNOSTICS v_recalculated = ROW_COUNT;
  END IF;

  RETURN QUERY
  SELECT
    v_saved.business_id,
    v_saved.cashea_service_fee_pct::numeric,
    v_saved.cashea_advance_fee_pct::numeric,
    v_saved.cashea_iva_pct::numeric,
    v_saved.cashea_islr_pct::numeric,
    v_saved.updated_by,
    v_saved.updated_at,
    v_recalculated;
END;
$$;

REVOKE ALL ON FUNCTION cashea.update_settings(uuid, numeric, numeric, boolean, numeric, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cashea.update_settings(uuid, numeric, numeric, boolean, numeric, numeric) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.update_cashea_settings(
  p_business_id uuid,
  p_service_fee_pct numeric,
  p_advance_fee_pct numeric,
  p_apply_to_pending boolean DEFAULT false,
  p_iva_pct numeric DEFAULT NULL,
  p_islr_pct numeric DEFAULT NULL
) RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT u.recalculated_count
  FROM cashea.update_settings(
    p_business_id,
    p_service_fee_pct,
    p_advance_fee_pct,
    p_apply_to_pending,
    p_iva_pct,
    p_islr_pct
  ) u
$$;

-- Exposed `api` views and RPC contracts (ADR 0014)
CREATE OR REPLACE VIEW api.cashea_orders WITH (security_invoker = true) AS
SELECT
  id,
  business_id,
  sale_id,
  sale_date,
  exchange_rate,
  order_number,
  invoice_number,
  total_usd,
  paid_today_usd,
  financed_usd,
  coupon_usd,
  initial_coupon_usd,
  receivable_usd,
  service_fee_pct,
  advance_fee_pct,
  iva_pct,
  islr_pct,
  advance_discount_usd,
  expected_net_usd,
  status,
  deposit_id,
  collected_at,
  voided_at,
  voided_by,
  void_reason,
  void_note,
  created_by,
  created_at,
  attached_at,
  void_exchange_rate,
  report_business_id,
  report_business_name
FROM cashea.orders;

REVOKE ALL ON TABLE api.cashea_orders FROM PUBLIC;
GRANT SELECT ON TABLE api.cashea_orders TO authenticated, service_role;

CREATE OR REPLACE VIEW api.cashea_commercial_orders WITH (security_invoker = true) AS
SELECT
  id,
  business_id,
  sale_id,
  sale_date,
  order_number,
  invoice_number,
  status,
  void_reason,
  total_usd,
  paid_today_usd,
  financed_usd,
  coupon_usd,
  initial_coupon_usd,
  receivable_usd,
  exchange_rate,
  void_exchange_rate,
  attached_at,
  collected_at,
  voided_at,
  created_at
FROM cashea.commercial_orders;

REVOKE ALL ON TABLE api.cashea_commercial_orders FROM PUBLIC;
GRANT SELECT ON TABLE api.cashea_commercial_orders TO authenticated, service_role;

CREATE OR REPLACE FUNCTION api.get_cashea_order_detail(
  p_business_id uuid,
  p_order_id uuid
) RETURNS TABLE(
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
  service_fee_pct numeric,
  advance_fee_pct numeric,
  iva_pct numeric,
  islr_pct numeric,
  advance_discount_usd numeric,
  expected_net_usd numeric,
  status public.cashea_order_status,
  deposit_id uuid,
  collected_at timestamp with time zone,
  voided_at timestamp with time zone,
  voided_by uuid,
  void_reason public.cashea_void_reason,
  void_note text,
  created_by uuid,
  created_at timestamp with time zone,
  attached_at timestamp with time zone,
  void_exchange_rate numeric,
  deposit jsonb,
  adjustments jsonb,
  deposit_reversals jsonb
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT * FROM cashea.get_order_detail(p_business_id, p_order_id)
$$;

REVOKE ALL ON FUNCTION api.get_cashea_order_detail(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.get_cashea_order_detail(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION api.get_cashea_orders_for_cash_close(
  p_business_id uuid,
  p_date date,
  p_closed_at timestamp with time zone DEFAULT NULL
) RETURNS TABLE(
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
  service_fee_pct numeric,
  advance_fee_pct numeric,
  iva_pct numeric,
  islr_pct numeric,
  advance_discount_usd numeric,
  expected_net_usd numeric,
  status public.cashea_order_status,
  deposit_id uuid,
  collected_at timestamp with time zone,
  voided_at timestamp with time zone,
  voided_by uuid,
  void_reason public.cashea_void_reason,
  void_note text,
  created_by uuid,
  created_at timestamp with time zone,
  attached_at timestamp with time zone,
  void_exchange_rate numeric,
  report_business_id uuid,
  report_business_name text,
  sale_lines jsonb
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT * FROM cashea.get_orders_for_cash_close(p_business_id, p_date, p_closed_at)
$$;

REVOKE ALL ON FUNCTION api.get_cashea_orders_for_cash_close(uuid, date, timestamp with time zone) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.get_cashea_orders_for_cash_close(uuid, date, timestamp with time zone) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION api.get_cashea_receivable_summary(
  p_business_id uuid,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL
) RETURNS TABLE(
  financed_usd numeric,
  initial_coupon_usd numeric,
  receivable_usd numeric,
  expected_net_usd numeric,
  orders_count integer,
  oldest_sale_date date,
  total_usd numeric,
  paid_today_usd numeric,
  service_fee_usd numeric,
  iva_usd numeric,
  islr_usd numeric,
  advance_discount_usd numeric
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT * FROM cashea.get_receivable_summary(p_business_id, p_from, p_to)
$$;

REVOKE ALL ON FUNCTION api.get_cashea_receivable_summary(uuid, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.get_cashea_receivable_summary(uuid, date, date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION api.get_cashea_collection_status(
  p_business_id uuid,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL
) RETURNS TABLE(
  sale_date date,
  orders_count integer,
  collected_count integer
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT * FROM cashea.get_collection_status(p_business_id, p_from, p_to)
$$;

REVOKE ALL ON FUNCTION api.get_cashea_collection_status(uuid, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.get_cashea_collection_status(uuid, date, date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION api.get_cashea_settings(
  p_business_id uuid
) RETURNS TABLE(
  business_id uuid,
  service_fee_pct numeric,
  advance_fee_pct numeric,
  iva_pct numeric,
  islr_pct numeric,
  updated_by uuid,
  updated_at timestamp with time zone
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT * FROM cashea.get_settings(p_business_id)
$$;

REVOKE ALL ON FUNCTION api.get_cashea_settings(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.get_cashea_settings(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION api.update_cashea_settings(
  p_business_id uuid,
  p_service_fee_pct numeric,
  p_advance_fee_pct numeric,
  p_apply_to_pending boolean DEFAULT false,
  p_iva_pct numeric DEFAULT NULL,
  p_islr_pct numeric DEFAULT NULL
) RETURNS TABLE(
  business_id uuid,
  service_fee_pct numeric,
  advance_fee_pct numeric,
  iva_pct numeric,
  islr_pct numeric,
  updated_by uuid,
  updated_at timestamp with time zone,
  recalculated_count integer
)
LANGUAGE sql
SET search_path = ''
AS $$
  SELECT * FROM cashea.update_settings(
    p_business_id,
    p_service_fee_pct,
    p_advance_fee_pct,
    p_apply_to_pending,
    p_iva_pct,
    p_islr_pct
  )
$$;

REVOKE ALL ON FUNCTION api.update_cashea_settings(uuid, numeric, numeric, boolean, numeric, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.update_cashea_settings(uuid, numeric, numeric, boolean, numeric, numeric) TO authenticated, service_role;
