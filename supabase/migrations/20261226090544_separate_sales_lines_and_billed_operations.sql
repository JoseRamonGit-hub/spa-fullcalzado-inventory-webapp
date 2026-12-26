-- Delivery 11 (#146): Separate Sales, sale lines, legacy deliveries, and billed operations.
-- Establishes internal `sales` views and exposed `api` read contracts while preserving legacy `public` access.

CREATE SCHEMA IF NOT EXISTS sales;

REVOKE ALL ON SCHEMA sales FROM PUBLIC;
GRANT USAGE ON SCHEMA sales TO authenticated, service_role;

CREATE INDEX IF NOT EXISTS transactions_business_return_idx
  ON public.transactions (business_id, return_id)
  WHERE return_id IS NOT NULL;

CREATE OR REPLACE VIEW sales.sale_lines WITH (security_invoker = true) AS
SELECT
  t.id,
  t.business_id,
  CASE
    WHEN t.sale_id IS NOT NULL THEN 'sale:' || t.sale_id::text
    ELSE 'legacy:' || t.id::text
  END AS sale_record_id,
  t.sale_id,
  CASE
    WHEN t.sale_id IS NOT NULL THEN 'sale'::text
    ELSE 'legacy'::text
  END AS source_kind,
  t.product_id,
  COALESCE(t.product_code, p.code::text) AS product_code,
  COALESCE(t.product_description, p.description::text) AS product_description,
  (t.product_code IS NULL OR t.product_description IS NULL) AS is_current_product_reference,
  t.quantity,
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
WHERE t.return_id IS NULL;

CREATE OR REPLACE VIEW sales.sales WITH (security_invoker = true) AS
SELECT
  'sale:' || s.id::text AS id,
  s.business_id,
  s.id AS sale_id,
  'sale'::text AS source_kind,
  s.user_id,
  u.fullname::text AS seller_fullname,
  s.date,
  s.time,
  s.created_at,
  agg.exchange_rate,
  agg.line_count,
  agg.quantity,
  agg.total_usd,
  agg.total_ves,
  agg.lines,
  co.id AS cashea_order_id,
  co.order_number AS cashea_order_number,
  co.status AS cashea_order_status,
  co.void_reason AS cashea_order_void_reason,
  rr.id AS replacement_return_id,
  rr.date AS replacement_return_date,
  orr.id AS origin_return_id,
  orr.date AS origin_return_date
FROM public.sales s
JOIN LATERAL (
  SELECT
    min(t.exchange_rate)::numeric(12,4) AS exchange_rate,
    count(*)::integer AS line_count,
    sum(t.quantity)::integer AS quantity,
    sum(t.total_usd)::numeric AS total_usd,
    sum(t.total_ves)::numeric AS total_ves,
    jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'product_id', t.product_id,
        'product_code', COALESCE(t.product_code, p.code::text),
        'product_description', COALESCE(t.product_description, p.description::text),
        'is_current_product_reference', (t.product_code IS NULL OR t.product_description IS NULL),
        'quantity', t.quantity,
        'price_usd', t.price_usd,
        'price_ves', t.price_ves,
        'total_usd', t.total_usd,
        'total_ves', t.total_ves
      )
      ORDER BY t.created_at ASC, t.id ASC
    ) AS lines
  FROM public.transactions t
  JOIN public.products p
    ON p.business_id = t.business_id
    AND p.id = t.product_id
  WHERE t.business_id = s.business_id
    AND t.sale_id = s.id
    AND t.return_id IS NULL
  HAVING count(*) > 0
) agg ON true
LEFT JOIN public.users u
  ON u.id = s.user_id
LEFT JOIN LATERAL (
  SELECT o.id, o.order_number, o.status, o.void_reason
  FROM public.cashea_orders o
  WHERE o.business_id = s.business_id
    AND o.sale_id = s.id
    AND (o.status <> 'voided' OR o.void_reason = 'customer_return')
  ORDER BY
    CASE WHEN o.status <> 'voided' THEN 0 ELSE 1 END,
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
    AND r.origin_sale_id = s.id
  ORDER BY r.created_at DESC, r.id DESC
  LIMIT 1
) orr ON true

UNION ALL

SELECT
  'legacy:' || t.id::text AS id,
  t.business_id,
  NULL::uuid AS sale_id,
  'legacy'::text AS source_kind,
  t.user_id,
  u.fullname::text AS seller_fullname,
  t.date,
  t.time,
  t.created_at,
  t.exchange_rate,
  1::integer AS line_count,
  t.quantity,
  t.total_usd::numeric AS total_usd,
  t.total_ves::numeric AS total_ves,
  jsonb_build_array(
    jsonb_build_object(
      'id', t.id,
      'product_id', t.product_id,
      'product_code', COALESCE(t.product_code, p.code::text),
      'product_description', COALESCE(t.product_description, p.description::text),
      'is_current_product_reference', (t.product_code IS NULL OR t.product_description IS NULL),
      'quantity', t.quantity,
      'price_usd', t.price_usd,
      'price_ves', t.price_ves,
      'total_usd', t.total_usd,
      'total_ves', t.total_ves
    )
  ) AS lines,
  NULL::uuid AS cashea_order_id,
  NULL::text AS cashea_order_number,
  NULL::public.cashea_order_status AS cashea_order_status,
  NULL::public.cashea_void_reason AS cashea_order_void_reason,
  NULL::uuid AS replacement_return_id,
  NULL::date AS replacement_return_date,
  NULL::uuid AS origin_return_id,
  NULL::date AS origin_return_date
FROM public.transactions t
JOIN public.products p
  ON p.business_id = t.business_id
  AND p.id = t.product_id
LEFT JOIN public.users u
  ON u.id = t.user_id
WHERE t.sale_id IS NULL
  AND t.return_id IS NULL;

CREATE OR REPLACE VIEW sales.billed_operations WITH (security_invoker = true) AS
SELECT
  'sale:' || s.id::text AS id,
  s.business_id,
  'sale'::text AS operation_kind,
  true AS counts_as_sale,
  EXISTS (
    SELECT 1
    FROM public.returns rr
    WHERE rr.business_id = s.business_id
      AND rr.replacement_sale_id = s.id
  ) AS is_replacement_sale,
  s.id AS sale_id,
  NULL::uuid AS return_id,
  s.user_id,
  s.date,
  s.time,
  s.created_at,
  agg.exchange_rate,
  agg.line_count,
  agg.units,
  agg.total_usd,
  agg.total_ves
FROM public.sales s
JOIN LATERAL (
  SELECT
    min(t.exchange_rate)::numeric(12,4) AS exchange_rate,
    count(*)::integer AS line_count,
    sum(t.quantity)::integer AS units,
    sum(t.total_usd)::numeric AS total_usd,
    sum(t.total_ves)::numeric AS total_ves
  FROM public.transactions t
  WHERE t.business_id = s.business_id
    AND t.sale_id = s.id
    AND t.return_id IS NULL
  HAVING count(*) > 0
) agg ON true

UNION ALL

SELECT
  'legacy:' || t.id::text AS id,
  t.business_id,
  'legacy_sale'::text AS operation_kind,
  true AS counts_as_sale,
  false AS is_replacement_sale,
  NULL::uuid AS sale_id,
  NULL::uuid AS return_id,
  t.user_id,
  t.date,
  t.time,
  t.created_at,
  t.exchange_rate,
  1::integer AS line_count,
  t.quantity AS units,
  t.total_usd::numeric AS total_usd,
  t.total_ves::numeric AS total_ves
FROM public.transactions t
WHERE t.sale_id IS NULL
  AND t.return_id IS NULL

UNION ALL

SELECT
  'exchange:' || r.id::text AS id,
  r.business_id,
  'exchange'::text AS operation_kind,
  false AS counts_as_sale,
  false AS is_replacement_sale,
  NULL::uuid AS sale_id,
  r.id AS return_id,
  r.user_id,
  r.date,
  r.time,
  r.created_at,
  r.exchange_rate,
  agg.line_count,
  agg.units,
  agg.total_usd,
  agg.total_ves
FROM public.returns r
JOIN LATERAL (
  SELECT
    count(*)::integer AS line_count,
    sum(t.quantity)::integer AS units,
    sum(t.total_usd)::numeric AS total_usd,
    sum(t.total_ves)::numeric AS total_ves
  FROM public.transactions t
  WHERE t.business_id = r.business_id
    AND t.return_id = r.id
    AND t.sale_id IS NULL
  HAVING count(*) > 0
) agg ON true;

CREATE OR REPLACE VIEW api.sale_lines WITH (security_invoker = true) AS
SELECT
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
  created_at
FROM sales.sale_lines;

CREATE OR REPLACE VIEW api.sales WITH (security_invoker = true) AS
SELECT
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
  origin_return_date
FROM sales.sales;

CREATE OR REPLACE VIEW api.billed_operations WITH (security_invoker = true) AS
SELECT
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
  total_ves
FROM sales.billed_operations;

REVOKE ALL ON TABLE sales.sale_lines FROM PUBLIC, anon;
GRANT SELECT ON TABLE sales.sale_lines TO authenticated, service_role;

REVOKE ALL ON TABLE sales.sales FROM PUBLIC, anon;
GRANT SELECT ON TABLE sales.sales TO authenticated, service_role;

REVOKE ALL ON TABLE sales.billed_operations FROM PUBLIC, anon;
GRANT SELECT ON TABLE sales.billed_operations TO authenticated, service_role;

REVOKE ALL ON TABLE api.sale_lines FROM PUBLIC, anon;
GRANT SELECT ON TABLE api.sale_lines TO authenticated;

REVOKE ALL ON TABLE api.sales FROM PUBLIC, anon;
GRANT SELECT ON TABLE api.sales TO authenticated;

REVOKE ALL ON TABLE api.billed_operations FROM PUBLIC, anon;
GRANT SELECT ON TABLE api.billed_operations TO authenticated;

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
STABLE SECURITY DEFINER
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
      cashea_order.financed_usd + cashea_order.initial_coupon_usd as receivable_usd,
      round(
        (cashea_order.financed_usd + cashea_order.initial_coupon_usd) * cashea_order.exchange_rate,
        2
      ) as receivable_ves,
      round(
        (cashea_order.financed_usd + cashea_order.initial_coupon_usd)
          * coalesce(cashea_order.void_exchange_rate, cashea_order.exchange_rate),
        2
      ) as voided_return_ves,
      (v_from is null or cashea_order.sale_date >= v_from)
        and (v_to is null or cashea_order.sale_date <= v_to)
        and (
          cashea_order.status <> 'voided'
          or cashea_order.void_reason = 'customer_return'
        ) as is_receivable,
      cashea_order.status = 'voided'
        and cashea_order.void_reason = 'customer_return'
        and (v_from is null or (cashea_order.voided_at at time zone 'America/Caracas')::date >= v_from)
        and (v_to is null or (cashea_order.voided_at at time zone 'America/Caracas')::date <= v_to)
        as is_voided_return
    from public.cashea_orders cashea_order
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
STABLE SECURITY DEFINER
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
    from public.cashea_orders cashea_order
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
      cashea_order.financed_usd + cashea_order.initial_coupon_usd as receivable_usd,
      round(
        (cashea_order.financed_usd + cashea_order.initial_coupon_usd) * cashea_order.exchange_rate,
        2
      ) as receivable_ves
    from public.cashea_orders cashea_order
    join unclosed_days day on day.date = cashea_order.sale_date
    where cashea_order.business_id = p_business_id
      and (
        cashea_order.status <> 'voided'
        or cashea_order.void_reason = 'customer_return'
      )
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
      coalesce(sum(cashea_order.financed_usd + cashea_order.initial_coupon_usd), 0)::numeric as voided_return_usd,
      coalesce(
        sum(
          round(
            (cashea_order.financed_usd + cashea_order.initial_coupon_usd)
              * coalesce(cashea_order.void_exchange_rate, cashea_order.exchange_rate),
            2
          )
        ),
        0
      )::numeric as voided_return_ves
    from public.cashea_orders cashea_order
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

CREATE OR REPLACE FUNCTION private.get_dashboard_sales_period(
  p_business_id uuid,
  p_period text,
  p_anchor_date date DEFAULT NULL,
  p_start_date date DEFAULT NULL,
  p_end_date date DEFAULT NULL
) RETURNS TABLE(
  period text,
  current_start date,
  current_end date,
  comparison_start date,
  comparison_end date,
  current_total_usd numeric,
  previous_total_usd numeric,
  current_operations integer,
  previous_operations integer,
  average_ticket_usd numeric,
  previous_average_ticket_usd numeric,
  bucket_index integer,
  bucket_label text,
  bucket_start date,
  bucket_end date,
  is_available boolean,
  bucket_total_usd numeric,
  comparison_bucket_start date,
  comparison_bucket_end date,
  comparison_bucket_total_usd numeric
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
declare
  v_anchor_date date := coalesce(p_anchor_date, (now() at time zone 'America/Caracas')::date);
  v_current_start date;
  v_current_end date := v_anchor_date;
  v_comparison_start date;
  v_comparison_end date;
  v_duration_days integer;
begin
  if p_period not in ('today', 'week', 'month', 'custom') then
    raise exception 'Período de facturación inválido';
  end if;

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

  if p_period = 'today' then
    v_current_start := v_anchor_date;
    v_comparison_start := v_anchor_date - 1;
    v_comparison_end := v_comparison_start;
  elsif p_period = 'week' then
    v_current_start := v_anchor_date - (extract(isodow from v_anchor_date)::integer - 1);
    v_comparison_start := v_current_start - 7;
    v_comparison_end := v_comparison_start + (v_current_end - v_current_start);
  elsif p_period = 'month' then
    v_current_start := date_trunc('month', v_anchor_date)::date;
    v_comparison_start := (v_current_start - interval '1 month')::date;
    v_comparison_end := least(v_comparison_start + (v_current_end - v_current_start), v_current_start - 1);
  else
    if p_start_date is null or p_end_date is null then
      raise exception 'Selecciona una fecha de inicio y una fecha de fin';
    end if;
    if p_end_date < p_start_date then
      raise exception 'La fecha de fin no puede ser anterior al inicio';
    end if;
    if p_start_date > v_anchor_date or p_end_date > v_anchor_date then
      raise exception 'El rango no puede incluir fechas futuras';
    end if;

    v_current_start := p_start_date;
    v_current_end := p_end_date;
    v_duration_days := v_current_end - v_current_start + 1;
    v_comparison_end := v_current_start - 1;
    v_comparison_start := v_comparison_end - (v_duration_days - 1);
  end if;

  return query
  with bucket_definitions as (
    select
      definition.bucket_index,
      definition.bucket_label,
      definition.bucket_start,
      definition.bucket_end,
      definition.bucket_start <= v_anchor_date as is_available
    from (
      select 0, 'Hoy'::text, v_anchor_date, v_anchor_date
      where p_period = 'today'

      union all

      select
        day_offset,
        (array['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'])[day_offset + 1],
        v_current_start + day_offset,
        v_current_start + day_offset
      from generate_series(0, 6) day_offset
      where p_period = 'week'

      union all

      select
        group_index,
        case when group_start = group_end then group_start::text else group_start::text || '–' || group_end::text end,
        v_current_start + (group_start - 1),
        v_current_start + (group_end - 1)
      from (
        select
          group_index,
          1 + group_index * 7 as group_start,
          least(7 + group_index * 7, extract(day from (v_current_start + interval '1 month - 1 day'))::integer)
            as group_end
        from generate_series(0, 4) group_index
      ) month_group
      where p_period = 'month'
        and group_start <= extract(day from (v_current_start + interval '1 month - 1 day'))::integer

      union all

      select
        day_offset,
        to_char(v_current_start + day_offset, 'DD/MM/YY'),
        v_current_start + day_offset,
        v_current_start + day_offset
      from generate_series(0, coalesce(v_duration_days, 0) - 1) day_offset
      where p_period = 'custom' and v_duration_days <= 7

      union all

      select
        group_index,
        case
          when group_start = group_end then to_char(group_start, 'DD/MM/YY')
          else to_char(group_start, 'DD/MM/YY') || '–' || to_char(group_end, 'DD/MM/YY')
        end,
        group_start,
        group_end
      from (
        select
          group_index,
          v_current_start + group_index * 7 as group_start,
          least(v_current_start + group_index * 7 + 6, v_current_end) as group_end
        from generate_series(0, (coalesce(v_duration_days, 0) - 1) / 7) group_index
      ) custom_group
      where p_period = 'custom' and v_duration_days between 8 and 60

      union all

      select
        (row_number() over (order by month_start) - 1)::integer,
        to_char(month_start, 'MM/YYYY'),
        greatest(month_start::date, v_current_start),
        least((month_start + interval '1 month - 1 day')::date, v_current_end)
      from generate_series(
        date_trunc('month', v_current_start::timestamp),
        date_trunc('month', v_current_end::timestamp),
        interval '1 month'
      ) month_start
      where p_period = 'custom' and v_duration_days > 60
    ) definition(bucket_index, bucket_label, bucket_start, bucket_end)
  ),
  comparable_buckets as (
    select
      bucket.*,
      v_comparison_start + (bucket.bucket_start - v_current_start) as comparison_bucket_start,
      least(
        v_comparison_start + (bucket.bucket_end - v_current_start),
        v_comparison_end
      ) as comparison_bucket_end
    from bucket_definitions bucket
  ),
  scoped_operations as (
    select
      op.date,
      coalesce(op.total_usd, 0)::numeric as total_usd
    from sales.billed_operations op
    where op.business_id = p_business_id
      and op.date between least(v_comparison_start, v_current_start) and v_current_end
  ),
  daily_totals as (
    select
      date,
      sum(total_usd)::numeric as total_usd
    from scoped_operations
    group by date
  ),
  period_summary as (
    select
      coalesce(sum(total_usd) filter (where date between v_current_start and v_current_end), 0)::numeric
        as current_total_usd,
      coalesce(sum(total_usd) filter (where date between v_comparison_start and v_comparison_end), 0)::numeric
        as previous_total_usd,
      count(*) filter (where date between v_current_start and v_current_end)::integer
        as current_operations,
      count(*) filter (where date between v_comparison_start and v_comparison_end)::integer
        as previous_operations
    from scoped_operations
  )
  select
    p_period,
    v_current_start,
    v_current_end,
    v_comparison_start,
    v_comparison_end,
    summary.current_total_usd,
    summary.previous_total_usd,
    summary.current_operations,
    summary.previous_operations,
    case when summary.current_operations = 0 then 0::numeric
      else summary.current_total_usd / summary.current_operations end,
    case when summary.previous_operations = 0 then 0::numeric
      else summary.previous_total_usd / summary.previous_operations end,
    bucket.bucket_index,
    bucket.bucket_label,
    bucket.bucket_start,
    bucket.bucket_end,
    bucket.is_available,
    coalesce(current_bucket.total_usd, 0)::numeric,
    bucket.comparison_bucket_start,
    bucket.comparison_bucket_end,
    coalesce(previous_bucket.total_usd, 0)::numeric
  from period_summary summary
  cross join comparable_buckets bucket
  left join lateral (
    select sum(day_total.total_usd)::numeric as total_usd
    from daily_totals day_total
    where bucket.is_available
      and day_total.date between bucket.bucket_start and least(bucket.bucket_end, v_anchor_date)
  ) current_bucket on true
  left join lateral (
    select sum(day_total.total_usd)::numeric as total_usd
    from daily_totals day_total
    where bucket.is_available
      and bucket.comparison_bucket_start <= bucket.comparison_bucket_end
      and day_total.date between bucket.comparison_bucket_start and bucket.comparison_bucket_end
  ) previous_bucket on true
  order by bucket.bucket_index;
end;
$$;

CREATE OR REPLACE FUNCTION api.get_sales_summary(
  p_business_id uuid,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL
) RETURNS TABLE(
  sales_count integer,
  total_usd numeric,
  total_ves numeric,
  total_returns_usd numeric,
  total_returns_ves numeric,
  cashea_receivable_usd numeric,
  cashea_receivable_ves numeric,
  cashea_voided_return_usd numeric,
  cashea_voided_return_ves numeric,
  net_usd numeric,
  net_ves numeric
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT * FROM private.get_sales_summary(p_business_id, p_from, p_to)
$$;

REVOKE ALL ON FUNCTION api.get_sales_summary(uuid, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.get_sales_summary(uuid, date, date) TO authenticated, service_role;
