-- Reuse sales.sale_lines inside sales.sales so product snapshot fallback logic lives in one view.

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
    min(l.exchange_rate)::numeric(12,4) AS exchange_rate,
    count(*)::integer AS line_count,
    sum(l.quantity)::integer AS quantity,
    sum(l.total_usd)::numeric AS total_usd,
    sum(l.total_ves)::numeric AS total_ves,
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
      ORDER BY l.created_at ASC, l.id ASC
    ) AS lines
  FROM sales.sale_lines l
  WHERE l.business_id = s.business_id
    AND l.sale_id = s.id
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
  1::integer AS line_count,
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
  NULL::uuid AS origin_return_id,
  NULL::date AS origin_return_date
FROM sales.sale_lines l
LEFT JOIN public.users u
  ON u.id = l.user_id
WHERE l.sale_id IS NULL;
