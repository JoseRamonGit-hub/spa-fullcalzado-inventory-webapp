BEGIN;

SELECT plan(24);
SELECT set_config('app.suppress_log_entry', 'true', true);

CREATE TEMP TABLE replacement_cases AS
SELECT
  scenario.*,
  gen_random_uuid() AS business_id,
  gen_random_uuid() AS sale_id,
  gen_random_uuid() AS order_id,
  gen_random_uuid() AS kept_id,
  gen_random_uuid() AS returned_id,
  'a0000000-0000-0000-0000-000000000001'::uuid AS admin_id,
  (now() AT TIME ZONE 'America/Caracas')::date AS today
FROM (VALUES
  ('contado-hoy', 'replace_cash', 0, false, 85, 20, 1700, 60, 4900),
  ('contado-posterior', 'replace_cash', 2, true, 91.2345, 60, 5474.07, 20, 1824.69),
  ('cashea-hoy', 'replace_cashea', 0, false, 85, -16, -1360, 24, 1840),
  ('cashea-posterior', 'replace_cashea', 2, true, 91.2345, 24, 2189.63, -16, -1459.75)
) AS scenario(name, mode, days_ago, prior_refund, rate, cash_usd, cash_ves, net_usd, net_ves);

INSERT INTO public.businesses (id, name, slug)
SELECT business_id, name, 'reemplazo-' || name FROM replacement_cases;

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
SELECT kept_id, business_id, 'RET', 'Par que conserva el cliente', 1, 60, false FROM replacement_cases
UNION ALL
SELECT returned_id, business_id, 'DEV', 'Par que devuelve el cliente', 1, 40, true FROM replacement_cases;

INSERT INTO public.sales (id, business_id, user_id, date)
SELECT sale_id, business_id, admin_id, today - days_ago FROM replacement_cases;

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, exchange_rate, user_id, date)
SELECT business_id, sale_id, kept_id, 1, 60, 4800, 80, admin_id, today - days_ago FROM replacement_cases
UNION ALL
SELECT business_id, sale_id, returned_id, 1, 40, 3200, 80, admin_id, today - days_ago FROM replacement_cases;

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd,
  service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd, created_by
)
SELECT order_id, business_id, sale_id, today - days_ago, 80, 'ORD-ORIGINAL', 'F-1',
  100, 40, 56, 10, 4, 4, 4, 16, 2, private.cashea_expected_net(100, 56, 4, 4, 16, 2, 4), admin_id
FROM replacement_cases;

CREATE TEMP VIEW replacement_payloads AS
SELECT c.*,
  jsonb_build_array(jsonb_build_object('product_id', kept_id, 'quantity', 1))
    || CASE WHEN prior_refund THEN '[]'::jsonb
      ELSE jsonb_build_array(jsonb_build_object('product_id', returned_id, 'quantity', 1)) END AS returned_items,
  jsonb_build_array(jsonb_build_object(
    'product_id', kept_id, 'quantity', 1, 'price_usd', 60, 'price_ves', round(60 * rate, 2)
  )) AS new_items,
  CASE WHEN mode = 'replace_cashea' THEN
    '{"order_number":"ORD-NUEVA","invoice_number":"F-2","total_usd":60,"paid_today_usd":24,"financed_usd":34.40,"coupon_usd":4,"initial_coupon_usd":1.60}'::jsonb
  END AS new_cashea
FROM replacement_cases c;

GRANT SELECT ON replacement_cases, replacement_payloads TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

-- La primera devolución parcial ocurrió con la Orden Cashea todavía vigente.
DO $$
BEGIN
  PERFORM public.process_return(
    p_business_id => c.business_id, p_type => 'refund',
    p_returned_items => jsonb_build_array(jsonb_build_object(
      'product_id', c.returned_id, 'quantity', 1, 'price_usd', 40, 'price_ves', round(40 * c.rate, 2)
    )),
    p_exchange_rate => c.rate, p_origin_sale_id => c.sale_id, p_pending_cashea_order_id => c.order_id
  )
  FROM replacement_cases c WHERE c.prior_refund;
END;
$$;

SELECT throws_ok(
  $$SELECT public.process_cashea_return(
    business_id, order_id, mode, returned_items, rate, 'Validar existencias',
    jsonb_set(new_items, '{0,quantity}', '2')
  ) FROM replacement_payloads WHERE name = 'contado-hoy'$$,
  'P0001', 'Existencia insuficiente para el producto RET',
  'Un nuevo renglón con existencias insuficientes revierte la operación'
);

SELECT throws_ok(
  $$SELECT public.process_cashea_return(
    business_id, order_id, mode, returned_items, rate, 'Validar Orden Cashea',
    new_items, new_cashea || '{"paid_today_usd":-1}'
  ) FROM replacement_payloads WHERE name = 'cashea-hoy'$$,
  'P0001', 'La Inicial no puede ser negativa',
  'Un payload Cashea inválido revierte incluso la nueva Venta'
);

SELECT results_eq(
  $$SELECT o.status::text, o.void_reason::text, p.stock, original_returned.stock,
    (SELECT count(*) FROM public.sales s WHERE s.business_id = c.business_id),
    (SELECT count(*) FROM public.returns r WHERE r.business_id = c.business_id),
    (SELECT count(*) FROM public.inventory_movements m WHERE m.business_id = c.business_id AND m.type IN ('exit', 'return'))
  FROM replacement_cases c
  JOIN public.cashea_orders o ON o.id = c.order_id
  JOIN public.products p ON p.id = c.kept_id
  JOIN public.products original_returned ON original_returned.id = c.returned_id
  WHERE NOT c.prior_refund ORDER BY c.name$$,
  $$VALUES ('pending'::text, NULL::text, 0, 0, 1::bigint, 0::bigint, 2::bigint),
           ('pending'::text, NULL::text, 0, 0, 1::bigint, 0::bigint, 2::bigint)$$,
  'Después de ambos fallos se conservan la orden, existencias, ventas, devoluciones e historial originales'
);

CREATE TEMP TABLE replacement_results AS
SELECT c.*, public.process_cashea_return(
  business_id, order_id, mode, returned_items, rate, 'Cambio con cancelación',
  new_items, new_cashea
) AS result
FROM replacement_payloads c;

SELECT is((result->>'cash_delta_usd')::numeric, cash_usd::numeric, name || ' · movimiento USD')
FROM replacement_results;
SELECT is((result->>'cash_delta_ves')::numeric, cash_ves::numeric, name || ' · movimiento Bs')
FROM replacement_results;

SELECT ok(
  r.replacement_sale_id = s.id AND r.origin_sale_id = c.sale_id AND r.origin_cashea_order_id = c.order_id
    AND o.status = 'voided' AND o.void_reason = 'customer_return' AND o.void_exchange_rate = c.rate
    AND t.product_id = c.kept_id AND t.quantity = 1
    AND NOT kept.active AND kept.stock = 0 AND original_returned.stock = 1
    AND CASE WHEN c.mode = 'replace_cashea'
      THEN new_order.status = 'pending' AND new_order.paid_today_usd = 24
      ELSE new_order.id IS NULL END,
  c.name || ' · anula y enlaza la devolución y la nueva venta, reemite el Producto inactivo con existencias en cero'
)
FROM replacement_results c
LEFT JOIN public.returns r ON r.id = (c.result->>'return_id')::uuid
LEFT JOIN public.sales s ON s.id = (c.result->>'replacement_sale_id')::uuid
LEFT JOIN public.transactions t ON t.sale_id = s.id
LEFT JOIN public.cashea_orders o ON o.id = c.order_id
LEFT JOIN public.cashea_orders new_order ON new_order.sale_id = s.id
LEFT JOIN public.products kept ON kept.id = c.kept_id
LEFT JOIN public.products original_returned ON original_returned.id = c.returned_id;

SELECT is(summary.net_usd, c.net_usd::numeric, c.name || ' · total producido USD')
FROM replacement_results c CROSS JOIN LATERAL public.get_cash_close_summary(c.business_id, c.today) summary;
SELECT is(summary.net_ves, c.net_ves::numeric, c.name || ' · total producido Bs')
FROM replacement_results c CROSS JOIN LATERAL public.get_cash_close_summary(c.business_id, c.today) summary;

SELECT results_eq(
  $$SELECT summary.net_usd, summary.net_ves FROM replacement_cases c
  CROSS JOIN LATERAL public.get_cash_close_summary(c.business_id, c.today - c.days_ago) summary
  WHERE c.days_ago > 0 ORDER BY c.name$$,
  $$VALUES (40::numeric, 3200::numeric), (40::numeric, 3200::numeric)$$,
  'La venta de un día anterior conserva en el cierre de ese día la Inicial a la tasa original'
);

SELECT * FROM finish();
ROLLBACK;
