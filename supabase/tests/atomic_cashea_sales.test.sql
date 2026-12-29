-- ============================================================================
-- TEST SUITE: atomic_cashea_sales (#152)
-- Covers api.confirm_cashea_sale atomicity, rollback on duplicate order number /
-- insufficient stock / revoked access, idempotent retries & conflict rejection,
-- ADR 0008 VES breakdown (3 x $16.40 at 91.2345 -> $49.20 / 4488.74 Bs.,
-- Initial $19.68 -> 1795.49 Bs., Receivable $29.52 -> 2693.25 Bs.),
-- parity with api.confirm_sale, single surcharge recognition ($89 + $1 = $90),
-- coupon separation, and preserving USD discrepancies without absorbing as rounding.
-- ============================================================================

BEGIN;

SELECT plan(36);

SELECT set_config('app.suppress_log_entry', 'true', true);

INSERT INTO public.businesses (id, name, slug, is_active)
VALUES
  ('72000000-0000-0000-0000-000000000001', 'Tienda Cashea Atómica A', 'tienda-cashea-atomica-a', true),
  ('72000000-0000-0000-0000-000000000002', 'Tienda Cashea Atómica B', 'tienda-cashea-atomica-b', true),
  ('72000000-0000-0000-0000-000000000003', 'Tienda Cashea Paridad', 'tienda-cashea-paridad', true),
  ('72000000-0000-0000-0000-000000000004', 'Tienda Cashea Recargo', 'tienda-cashea-recargo', true),
  ('72000000-0000-0000-0000-000000000005', 'Tienda Cashea Cupón', 'tienda-cashea-cupon', true),
  ('72000000-0000-0000-0000-000000000006', 'Tienda Cashea Discrepancia', 'tienda-cashea-discrepancia', true);

INSERT INTO public.user_business_access (user_id, business_id)
VALUES
  ('a0000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000002'),
  ('a0000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000003'),
  ('a0000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000004'),
  ('a0000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000005'),
  ('a0000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000006'),
  ('a0000000-0000-0000-0000-000000000002', '72000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', '72000000-0000-0000-0000-000000000003'),
  ('a0000000-0000-0000-0000-000000000002', '72000000-0000-0000-0000-000000000004'),
  ('a0000000-0000-0000-0000-000000000002', '72000000-0000-0000-0000-000000000005'),
  ('a0000000-0000-0000-0000-000000000002', '72000000-0000-0000-0000-000000000006');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('72000000-0000-0000-0000-000000000011', '72000000-0000-0000-0000-000000000001', 'CA-1640', 'Calzado precisión', 15, 16.40, true),
  ('72000000-0000-0000-0000-000000000012', '72000000-0000-0000-0000-000000000001', 'CA-LOW', 'Zapato stock limitado', 1, 30.00, true),
  ('72000000-0000-0000-0000-000000000013', '72000000-0000-0000-0000-000000000001', 'CA-INACT', 'Producto inactivo liquidación', 2, 25.00, false),
  ('72000000-0000-0000-0000-000000000021', '72000000-0000-0000-0000-000000000002', 'CB-4000', 'Zapato otra tienda', 5, 40.00, true),
  ('72000000-0000-0000-0000-000000000031', '72000000-0000-0000-0000-000000000003', 'CP-1640', 'Paridad precisión', 15, 16.40, true),
  ('72000000-0000-0000-0000-000000000041', '72000000-0000-0000-0000-000000000004', 'CR-5000', 'Bota cuero', 5, 50.00, true),
  ('72000000-0000-0000-0000-000000000042', '72000000-0000-0000-0000-000000000004', 'CR-3900', 'Sandalia clásica', 5, 39.00, true),
  ('72000000-0000-0000-0000-000000000051', '72000000-0000-0000-0000-000000000005', 'CC-8900', 'Botín cupón', 5, 89.00, true),
  ('72000000-0000-0000-0000-000000000061', '72000000-0000-0000-0000-000000000006', 'CD-8900', 'Tenis discrepancia', 5, 89.00, true),
  ('72000000-0000-0000-0000-000000000062', '72000000-0000-0000-0000-000000000006', 'CD-1640', 'Calzado discrepancia centavo', 10, 16.40, true);

SELECT set_config('app.suppress_log_entry', 'false', true);

-- Privilege boundaries
SELECT ok(
  NOT has_function_privilege('anon', 'api.confirm_cashea_sale(uuid,uuid,jsonb,numeric,jsonb,numeric)', 'EXECUTE'),
  'anon cannot execute api.confirm_cashea_sale'
);

SELECT ok(
  NOT has_function_privilege('authenticated', 'cashea.create_order_for_sale(uuid,uuid,jsonb)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'cashea.order_ves_breakdown(numeric,numeric,numeric,numeric,numeric)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'sales.cashea_sale_receipt(uuid,uuid)', 'EXECUTE'),
  'authenticated cannot directly call internal cashea/sales helper functions'
);

SET LOCAL ROLE authenticated;

-- 1. Unauthenticated caller rejected
SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000001',
      '72000000-0000-0000-0000-000000000101',
      '[{"product_id":"72000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40}]'::jsonb,
      91.2345,
      '{"order_number":"UNAUTH-1","invoice_number":"F-1","total_usd":16.40,"paid_today_usd":6.56,"financed_usd":9.84}'::jsonb,
      0
    )
  $$,
  'P0001',
  'Usuario no autenticado',
  'authenticated without JWT subject cannot confirm a Cashea sale'
);

-- Authenticate as employee Carlos (assigned to Stores 1, 3, 4, 5, 6; NOT Store 2)
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

-- 2. Unauthorized business & cross-store product rejected with zero side effects
SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000002',
      '72000000-0000-0000-0000-000000000102',
      '[{"product_id":"72000000-0000-0000-0000-000000000021","quantity":1,"price_usd":40}]'::jsonb,
      91.2345,
      '{"order_number":"UNAUTH-B","invoice_number":"F-B","total_usd":40,"paid_today_usd":16,"financed_usd":24}'::jsonb,
      0
    )
  $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'cannot confirm a Cashea sale in an unauthorized business'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000001',
      '72000000-0000-0000-0000-000000000103',
      '[
        {"product_id":"72000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40},
        {"product_id":"72000000-0000-0000-0000-000000000021","quantity":1,"price_usd":40}
      ]'::jsonb,
      91.2345,
      '{"order_number":"CROSS-1","invoice_number":"F-X","total_usd":56.40,"paid_today_usd":20,"financed_usd":36.40}'::jsonb,
      0
    )
  $$,
  'P0001',
  'Producto inexistente o perteneciente a otro negocio',
  'mixing a product from another business rejects the entire Cashea sale'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000001',
      '72000000-0000-0000-0000-000000000104',
      '[{"product_id":"72000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40}]'::jsonb,
      91.2345,
      '{"order_number":"BAD-KEY","invoice_number":"F-K","total_usd":16.40,"paid_today_usd":6.56,"financed_usd":9.84,"extra_field":1}'::jsonb,
      0
    )
  $$,
  'P0001',
  'La Orden Cashea contiene campos no admitidos.',
  'rejects unknown fields in p_cashea payload'
);

-- 3. AC2 & ADR 0008: 3 pairs of $16.40 at 91.2345 Bs/USD in 1 line = $49.20 / 4488.74 Bs., Initial $19.68 -> 1795.49 Bs., Receivable $29.52 -> 2693.25 Bs.
SELECT set_config(
  'test.cashea_grouped_sale_id',
  (
    SELECT sale_id::text
    FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000001',
      '72000000-0000-0000-0000-000000000201',
      '[{"product_id":"72000000-0000-0000-0000-000000000011","quantity":3,"price_usd":16.40}]'::jsonb,
      91.2345,
      '{"order_number":" 152-GRP ","invoice_number":" F-152-1 ","total_usd":49.20,"paid_today_usd":19.68,"financed_usd":29.52}'::jsonb,
      0
    )
  ),
  true
);

SELECT results_eq(
  $$
    SELECT
      r.total_usd,
      r.total_ves,
      r.products_total_usd,
      r.products_total_ves,
      (r.cashea_order->>'order_number')::text,
      (r.cashea_order->>'invoice_number')::text,
      (r.cashea_order->>'paid_today_usd')::numeric,
      (r.cashea_order->>'paid_today_ves')::numeric,
      (r.cashea_order->>'receivable_usd')::numeric,
      (r.cashea_order->>'receivable_ves')::numeric,
      (r.cashea_order->>'is_squared')::boolean
    FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000001',
      '72000000-0000-0000-0000-000000000201',
      '[{"product_id":"72000000-0000-0000-0000-000000000011","quantity":3,"price_usd":16.40}]'::jsonb,
      91.2345,
      '{"order_number":"152-GRP","invoice_number":"F-152-1","total_usd":49.20,"paid_today_usd":19.68,"financed_usd":29.52}'::jsonb,
      0
    ) r
  $$,
  $$
    VALUES (
      49.20::numeric,
      4488.74::numeric,
      49.20::numeric,
      4488.74::numeric,
      '152-GRP'::text,
      'F-152-1'::text,
      19.68::numeric,
      1795.49::numeric,
      29.52::numeric,
      2693.25::numeric,
      true
    )
  $$,
  'idempotent retry returns identical receipt with $49.20 / 4488.74 Bs., Initial 1795.49 Bs., Receivable 2693.25 Bs.'
);

SELECT results_eq(
  $$
    SELECT
      (SELECT stock FROM public.products WHERE id = '72000000-0000-0000-0000-000000000011'),
      (SELECT count(*)::integer FROM public.sales WHERE business_id = '72000000-0000-0000-0000-000000000001'),
      (SELECT count(*)::integer FROM public.cashea_orders WHERE business_id = '72000000-0000-0000-0000-000000000001'),
      (SELECT count(*)::integer FROM public.inventory_movements WHERE business_id = '72000000-0000-0000-0000-000000000001' AND type = 'exit')
  $$,
  $$ VALUES (12, 1, 1, 1) $$,
  'idempotent retry does not duplicate stock exits, sales, movements, or Cashea orders'
);

-- Verify summaries and cash close orders for the single grouped Cashea sale
SELECT results_eq(
  $$
    SELECT sales_count, total_usd, total_ves, cashea_receivable_usd, cashea_receivable_ves, net_usd, net_ves
    FROM api.get_sales_summary('72000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (1, 49.20::numeric, 4488.74::numeric, 29.52::numeric, 2693.25::numeric, 19.68::numeric, 1795.49::numeric) $$,
  'api.get_sales_summary reports 4488.74 Bs. billed, 2693.25 Bs. receivable, and 1795.49 Bs. produced'
);

SELECT results_eq(
  $$
    SELECT billed_operations, total_units_sold, total_usd, total_ves, cashea_receivable_usd, cashea_receivable_ves, net_usd, net_ves
    FROM public.get_cash_close_summary('72000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (1, 3, 49.20::numeric, 4488.74::numeric, 29.52::numeric, 2693.25::numeric, 19.68::numeric, 1795.49::numeric) $$,
  'get_cash_close_summary matches exact ADR 0008 figures for 3 x $16.40 at 91.2345'
);

SELECT results_eq(
  $$
    SELECT order_number, paid_today_usd, paid_today_ves, receivable_usd, receivable_ves
    FROM api.get_cashea_orders_for_cash_close(
      '72000000-0000-0000-0000-000000000001',
      (now() AT TIME ZONE 'America/Caracas')::date
    )
  $$,
  $$ VALUES ('152-GRP'::text, 19.68::numeric(12,2), 1795.49::numeric(12,2), 29.52::numeric(12,2), 2693.25::numeric(12,2)) $$,
  'api.get_cashea_orders_for_cash_close exposes exact paid_today_ves and receivable_ves'
);

SELECT results_eq(
  $$
    SELECT total_billed_usd, total_produced_usd, billed_operations, units_sold
    FROM public.get_dashboard_daily_metrics('72000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (49.20::numeric, 19.68::numeric, 1, 3) $$,
  'dashboard daily metrics reflect billed $49.20 and produced $19.68'
);

-- 4. Conflicting payload with same request_id (and cross-kind reuse against api.confirm_sale) rejected
SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000001',
      '72000000-0000-0000-0000-000000000201',
      '[{"product_id":"72000000-0000-0000-0000-000000000011","quantity":3,"price_usd":16.40}]'::jsonb,
      91.2345,
      '{"order_number":"152-OTHER","invoice_number":"F-152-1","total_usd":49.20,"paid_today_usd":19.68,"financed_usd":29.52}'::jsonb,
      0
    )
  $$,
  'P0001',
  'La clave de confirmación ya se usó con otra Venta.',
  'reusing request_id with a different Cashea order is rejected'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '72000000-0000-0000-0000-000000000001',
      '72000000-0000-0000-0000-000000000201',
      '[{"product_id":"72000000-0000-0000-0000-000000000011","quantity":3,"price_usd":16.40}]'::jsonb,
      91.2345,
      0
    )
  $$,
  'P0001',
  'La clave de confirmación ya se usó con otra Venta.',
  'reusing Cashea sale request_id in api.confirm_sale is rejected'
);

-- 5. Atomicity rollback: duplicate active order number rolls back sale, lines, stock, movements, and request_id
SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000001',
      '72000000-0000-0000-0000-000000000202',
      '[{"product_id":"72000000-0000-0000-0000-000000000011","quantity":2,"price_usd":16.40}]'::jsonb,
      91.2345,
      '{"order_number":"152-GRP","invoice_number":"F-DUP","total_usd":32.80,"paid_today_usd":12.80,"financed_usd":20.00}'::jsonb,
      0
    )
  $$,
  'P0001',
  'Ya existe una Orden Cashea con ese número en este negocio',
  'duplicate active order number is rejected'
);

SELECT results_eq(
  $$
    SELECT
      (SELECT stock FROM public.products WHERE id = '72000000-0000-0000-0000-000000000011'),
      (SELECT count(*)::integer FROM public.sales WHERE business_id = '72000000-0000-0000-0000-000000000001'),
      (SELECT count(*)::integer FROM public.transactions WHERE business_id = '72000000-0000-0000-0000-000000000001'),
      (SELECT count(*)::integer FROM public.inventory_movements WHERE business_id = '72000000-0000-0000-0000-000000000001' AND type = 'exit'),
      (SELECT count(*)::integer FROM public.cashea_orders WHERE business_id = '72000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (12, 1, 1, 1, 1) $$,
  'duplicate order number rolls back sale, lines, stock, movements, and Cashea order together'
);

-- 6. Atomicity rollback: insufficient stock on second line rolls back first line, sale, and Cashea order
SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000001',
      '72000000-0000-0000-0000-000000000203',
      '[
        {"product_id":"72000000-0000-0000-0000-000000000011","quantity":2,"price_usd":16.40},
        {"product_id":"72000000-0000-0000-0000-000000000012","quantity":5,"price_usd":30.00}
      ]'::jsonb,
      91.2345,
      '{"order_number":"152-NOSTOCK","invoice_number":"F-NS","total_usd":182.80,"paid_today_usd":82.80,"financed_usd":100.00}'::jsonb,
      0
    )
  $$,
  'P0001',
  NULL,
  'insufficient stock on later line rejects the whole Cashea sale'
);

SELECT results_eq(
  $$
    SELECT
      (SELECT stock FROM public.products WHERE id = '72000000-0000-0000-0000-000000000011'),
      (SELECT stock FROM public.products WHERE id = '72000000-0000-0000-0000-000000000012'),
      (SELECT count(*)::integer FROM public.cashea_orders WHERE order_number = '152-NOSTOCK')
  $$,
  $$ VALUES (12, 1, 0) $$,
  'insufficient stock rolls back stock of first line and leaves no Cashea order'
);

-- 7. AC2 & AC4: Direct API comparison between Ordinary Sale (3 lines) and Cashea Sale (3 lines) at 91.2345 Bs/USD
SELECT set_config(
  'test.parity_ordinary_sale_id',
  (
    SELECT sale_id::text
    FROM api.confirm_sale(
      '72000000-0000-0000-0000-000000000003',
      '72000000-0000-0000-0000-000000000301',
      '[
        {"product_id":"72000000-0000-0000-0000-000000000031","quantity":1,"price_usd":16.40},
        {"product_id":"72000000-0000-0000-0000-000000000031","quantity":1,"price_usd":16.40},
        {"product_id":"72000000-0000-0000-0000-000000000031","quantity":1,"price_usd":16.40}
      ]'::jsonb,
      91.2345,
      0
    )
  ),
  true
);

SELECT set_config(
  'test.parity_cashea_sale_id',
  (
    SELECT sale_id::text
    FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000003',
      '72000000-0000-0000-0000-000000000302',
      '[
        {"product_id":"72000000-0000-0000-0000-000000000031","quantity":1,"price_usd":16.40},
        {"product_id":"72000000-0000-0000-0000-000000000031","quantity":1,"price_usd":16.40},
        {"product_id":"72000000-0000-0000-0000-000000000031","quantity":1,"price_usd":16.40}
      ]'::jsonb,
      91.2345,
      '{"order_number":"152-SPLIT","invoice_number":"F-SPLIT","total_usd":49.20,"paid_today_usd":19.68,"financed_usd":29.52}'::jsonb,
      0
    )
  ),
  true
);

SELECT results_eq(
  $$
    SELECT
      o.total_usd = c.total_usd,
      o.total_ves = c.total_ves,
      o.products_total_usd = c.products_total_usd,
      o.products_total_ves = c.products_total_ves,
      o.total_usd,
      o.total_ves
    FROM api.sales o
    JOIN api.sales c
      ON c.business_id = o.business_id
    WHERE o.sale_id = current_setting('test.parity_ordinary_sale_id')::uuid
      AND c.sale_id = current_setting('test.parity_cashea_sale_id')::uuid
  $$,
  $$ VALUES (true, true, true, true, 49.20::numeric, 4488.74::numeric) $$,
  'ordinary sale and 3-line Cashea sale at 91.2345 have identical commercial billing ($49.20 / 4488.74 Bs.)'
);

SELECT results_eq(
  $$
    SELECT line_number, total_ves
    FROM api.sale_lines
    WHERE sale_id = current_setting('test.parity_cashea_sale_id')::uuid
    ORDER BY line_number
  $$,
  $$ VALUES (1, 1496.25::numeric(12,2)), (2, 1496.25::numeric(12,2)), (3, 1496.24::numeric(12,2)) $$,
  '3-line Cashea sale distributes line VES identically (1496.25, 1496.25, 1496.24)'
);

SELECT results_eq(
  $$
    SELECT sales_count, total_usd, total_ves, cashea_receivable_usd, cashea_receivable_ves, net_usd, net_ves
    FROM api.get_sales_summary('72000000-0000-0000-0000-000000000003')
  $$,
  $$ VALUES (2, 98.40::numeric, 8977.48::numeric, 29.52::numeric, 2693.25::numeric, 68.88::numeric, 6284.23::numeric) $$,
  'combined ordinary + 3-line Cashea summary yields exact 8977.48 Bs. billed, 2693.25 Bs. receivable, 6284.23 Bs. produced'
);

-- 8. AC3 & ADR 0011: Commercial surcharge recognized ONCE ($89 products + $1 surcharge = $90 at 91.2345 -> 8211.11 Bs.)
SELECT set_config(
  'test.surcharge_cashea_sale_id',
  (
    SELECT sale_id::text
    FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000004',
      '72000000-0000-0000-0000-000000000401',
      '[
        {"product_id":"72000000-0000-0000-0000-000000000041","quantity":1,"price_usd":50.00},
        {"product_id":"72000000-0000-0000-0000-000000000042","quantity":1,"price_usd":39.00}
      ]'::jsonb,
      91.2345,
      '{"order_number":"152-SURCH","invoice_number":"F-SURCH","total_usd":90.00,"paid_today_usd":36.00,"financed_usd":54.00}'::jsonb,
      1.00
    )
  ),
  true
);

SELECT results_eq(
  $$
    SELECT products_total_usd, products_total_ves, surcharge_usd, surcharge_ves, total_usd, total_ves
    FROM api.sales
    WHERE sale_id = current_setting('test.surcharge_cashea_sale_id')::uuid
  $$,
  $$ VALUES (89.00::numeric, 8119.88::numeric, 1.00::numeric(12,2), 91.23::numeric(12,2), 90.00::numeric, 8211.11::numeric) $$,
  'Cashea sale with $1 surcharge records $89 products, $1 surcharge, $90 / 8211.11 Bs. total'
);

SELECT results_eq(
  $$
    SELECT sales_count, total_usd, total_ves, cashea_receivable_usd, cashea_receivable_ves, net_usd, net_ves
    FROM api.get_sales_summary('72000000-0000-0000-0000-000000000004')
  $$,
  $$ VALUES (1, 90.00::numeric, 8211.11::numeric, 54.00::numeric, 4926.67::numeric, 36.00::numeric, 3284.44::numeric) $$,
  'surcharge is recognized once in summary ($90 / 8211.11 Bs.) and residual goes to receivable (4926.67 Bs.)'
);

SELECT results_eq(
  $$
    SELECT current_total_usd, current_operations, average_ticket_usd
    FROM public.get_dashboard_sales_period('72000000-0000-0000-0000-000000000004', 'today')
  $$,
  $$ VALUES (90.00::numeric, 1, 90.00::numeric) $$,
  'dashboard sales period and average ticket recognize surcharge once ($90)'
);

SELECT results_eq(
  $$
    SELECT product_id, units, gross_usd
    FROM public.get_dashboard_top_products('72000000-0000-0000-0000-000000000004', 'today', 'gross_usd')
    ORDER BY gross_usd DESC
  $$,
  $$
    VALUES
      ('72000000-0000-0000-0000-000000000041'::uuid, 1::bigint, 50.00::numeric),
      ('72000000-0000-0000-0000-000000000042'::uuid, 1::bigint, 39.00::numeric)
  $$,
  'dashboard top products attributes $89 to products and excludes $1 surcharge'
);

-- Receivable cap uses products + surcharge ($90 allows financed = $90 when paid_today = $0)
SELECT lives_ok(
  $$
    SELECT * FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000004',
      '72000000-0000-0000-0000-000000000402',
      '[{"product_id":"72000000-0000-0000-0000-000000000041","quantity":1,"price_usd":50.00}]'::jsonb,
      91.2345,
      '{"order_number":"152-CAP-OK","invoice_number":"F-CAP","total_usd":51.00,"paid_today_usd":0.00,"financed_usd":51.00}'::jsonb,
      1.00
    )
  $$,
  'receivable cap allows financed_usd up to products_total_usd + surcharge_usd'
);

-- 9. AC3: Financing and Coupon both reduce Total producido and remain differentiated
SELECT results_eq(
  $$
    SELECT
      (r.cashea_order->>'paid_today_usd')::numeric,
      (r.cashea_order->>'paid_today_ves')::numeric,
      (r.cashea_order->>'financed_usd')::numeric,
      (r.cashea_order->>'coupon_usd')::numeric,
      (r.cashea_order->>'initial_coupon_usd')::numeric,
      (r.cashea_order->>'receivable_usd')::numeric,
      (r.cashea_order->>'receivable_ves')::numeric,
      (r.cashea_order->>'is_squared')::boolean
    FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000005',
      '72000000-0000-0000-0000-000000000501',
      '[{"product_id":"72000000-0000-0000-0000-000000000051","quantity":1,"price_usd":89.00}]'::jsonb,
      91.2345,
      '{"order_number":"152-COUP","invoice_number":"F-COUP","total_usd":89.00,"paid_today_usd":31.60,"financed_usd":53.40,"coupon_usd":10.00,"initial_coupon_usd":4.00}'::jsonb,
      0
    ) r
  $$,
  $$ VALUES (31.60::numeric, 2883.01::numeric, 53.40::numeric, 10.00::numeric, 4.00::numeric, 57.40::numeric, 5236.86::numeric, true) $$,
  'coupon sale preserves differentiated financed_usd ($53.40), initial_coupon_usd ($4.00), and receivable ($57.40 / 5236.86 Bs.)'
);

SELECT results_eq(
  $$
    SELECT total_usd, total_ves, cashea_receivable_usd, cashea_receivable_ves, net_usd, net_ves
    FROM api.get_sales_summary('72000000-0000-0000-0000-000000000005')
  $$,
  $$ VALUES (89.00::numeric, 8119.87::numeric, 57.40::numeric, 5236.86::numeric, 31.60::numeric, 2883.01::numeric) $$,
  'both financed_usd and initial_coupon_usd reduce Total producido ($31.60 / 2883.01 Bs.)'
);

SELECT results_eq(
  $$
    SELECT financed_usd, initial_coupon_usd, receivable_usd, expected_net_usd
    FROM api.get_cashea_receivable_summary('72000000-0000-0000-0000-000000000005')
  $$,
  $$ VALUES (53.40::numeric, 4.00::numeric, 57.40::numeric, 51.20::numeric) $$,
  'api.get_cashea_receivable_summary displays financed_usd and initial_coupon_usd differentiated'
);

-- 10. AC3 & ADR 0008: Commercial USD discrepancy NEVER absorbed as VES rounding residual
-- Case 10a: Sale $89 (surcharge $0) vs Order $90 ($36 paid, $54 financed) at 91.2345
SELECT results_eq(
  $$
    SELECT
      r.total_usd,
      r.total_ves,
      (r.cashea_order->>'total_usd')::numeric,
      (r.cashea_order->>'paid_today_ves')::numeric,
      (r.cashea_order->>'receivable_ves')::numeric,
      (r.cashea_order->>'is_squared')::boolean
    FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000006',
      '72000000-0000-0000-0000-000000000601',
      '[{"product_id":"72000000-0000-0000-0000-000000000061","quantity":1,"price_usd":89.00}]'::jsonb,
      91.2345,
      '{"order_number":"152-DISC-1","invoice_number":"F-D1","total_usd":90.00,"paid_today_usd":36.00,"financed_usd":54.00}'::jsonb,
      0
    ) r
  $$,
  $$ VALUES (89.00::numeric, 8119.87::numeric, 90.00::numeric, 3284.44::numeric, 4926.66::numeric, false) $$,
  'sale $89 vs order $90 does not absorb $1 USD discrepancy into receivable_ves (4926.66, not 4835.43)'
);

-- Case 10b: Sale $49.20 vs Order $49.20 with $0.01 internal USD discrepancy (19.68 + 29.51 = 49.19 != 49.20)
SELECT results_eq(
  $$
    SELECT
      (r.cashea_order->>'paid_today_ves')::numeric,
      (r.cashea_order->>'receivable_ves')::numeric,
      (r.cashea_order->>'is_squared')::boolean
    FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000006',
      '72000000-0000-0000-0000-000000000602',
      '[{"product_id":"72000000-0000-0000-0000-000000000062","quantity":3,"price_usd":16.40}]'::jsonb,
      91.2345,
      '{"order_number":"152-DISC-2","invoice_number":"F-D2","total_usd":49.20,"paid_today_usd":19.68,"financed_usd":29.51}'::jsonb,
      0
    ) r
  $$,
  $$ VALUES (1795.49::numeric, 2692.33::numeric, false) $$,
  'internal $0.01 USD discrepancy (49.19 vs 49.20) is never absorbed into receivable_ves (2692.33, not 2693.25)'
);

-- 11. Inactive product liquidation works through Cashea & historical snapshot preserved after catalog edit
SELECT results_eq(
  $$
    SELECT total_usd, total_ves
    FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000001',
      '72000000-0000-0000-0000-000000000204',
      '[{"product_id":"72000000-0000-0000-0000-000000000013","quantity":2,"price_usd":25.00}]'::jsonb,
      91.2345,
      '{"order_number":"152-INACT","invoice_number":"F-INACT","total_usd":50.00,"paid_today_usd":20.00,"financed_usd":30.00}'::jsonb,
      0
    )
  $$,
  $$ VALUES (50.00::numeric, 4561.73::numeric) $$,
  'inactive product with available stock can be sold via api.confirm_cashea_sale'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
SELECT api.edit_product(
  '72000000-0000-0000-0000-000000000001',
  '72000000-0000-0000-0000-000000000011',
  'CA-1640-NEW',
  'Calzado renombrado',
  22.00
);

SELECT results_eq(
  $$
    SELECT
      (lines->0->>'product_code')::text,
      (lines->0->>'product_description')::text,
      (lines->0->>'price_usd')::numeric,
      (lines->0->>'is_current_product_reference')::boolean
    FROM api.sales
    WHERE sale_id = current_setting('test.cashea_grouped_sale_id')::uuid
  $$,
  $$ VALUES ('CA-1640'::text, 'Calzado precisión'::text, 16.40::numeric, false) $$,
  'Cashea sale preserves historical product code, description, and price after catalog edit'
);

-- 12. Unclosed past day matches get_cash_close_summary with exact ADR 0008 VES breakdown
RESET ROLE;
UPDATE public.sales
SET date = (now() AT TIME ZONE 'America/Caracas')::date - 1
WHERE id = current_setting('test.cashea_grouped_sale_id')::uuid;
UPDATE public.transactions
SET date = (now() AT TIME ZONE 'America/Caracas')::date - 1
WHERE sale_id = current_setting('test.cashea_grouped_sale_id')::uuid;
UPDATE public.cashea_orders
SET sale_date = (now() AT TIME ZONE 'America/Caracas')::date - 1
WHERE sale_id = current_setting('test.cashea_grouped_sale_id')::uuid;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT results_eq(
  $$
    SELECT total_usd, total_ves, cashea_receivable_usd, cashea_receivable_ves, net_usd, net_ves
    FROM public.get_unclosed_cash_close_days('72000000-0000-0000-0000-000000000001')
    WHERE date = (now() AT TIME ZONE 'America/Caracas')::date - 1
  $$,
  $$ VALUES (49.20::numeric, 4488.74::numeric, 29.52::numeric, 2693.25::numeric, 19.68::numeric, 1795.49::numeric) $$,
  'get_unclosed_cash_close_days matches exact ADR 0008 VES breakdown for past Cashea day'
);

-- 13. Revoking access immediately blocks both new Cashea sales and idempotent replays
RESET ROLE;
DELETE FROM public.user_business_access
WHERE user_id = 'a0000000-0000-0000-0000-000000000002'
  AND business_id = '72000000-0000-0000-0000-000000000001';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000001',
      '72000000-0000-0000-0000-000000000201',
      '[{"product_id":"72000000-0000-0000-0000-000000000011","quantity":3,"price_usd":16.40}]'::jsonb,
      91.2345,
      '{"order_number":"152-GRP","invoice_number":"F-152-1","total_usd":49.20,"paid_today_usd":19.68,"financed_usd":29.52}'::jsonb,
      0
    )
  $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'revoking business access immediately blocks replay of previous Cashea sale request_id'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_cashea_sale(
      '72000000-0000-0000-0000-000000000001',
      '72000000-0000-0000-0000-000000000299',
      '[{"product_id":"72000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40}]'::jsonb,
      91.2345,
      '{"order_number":"152-REVOKED","invoice_number":"F-REV","total_usd":16.40,"paid_today_usd":6.56,"financed_usd":9.84}'::jsonb,
      0
    )
  $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'revoking business access immediately blocks new Cashea sales'
);

SELECT * FROM finish();
ROLLBACK;
