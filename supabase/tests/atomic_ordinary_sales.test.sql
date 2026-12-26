-- ============================================================================
-- TEST SUITE: atomic_ordinary_sales (#147)
-- Covers api.confirm_sale atomicity, surcharge separation ($89 + $1 = $90),
-- exact full-total VES conversion & deterministic cent allocation,
-- historical product snapshot after catalog edits, inactive product liquidation,
-- idempotent retries & payload conflict rejection, permissions & isolation.
-- ============================================================================

BEGIN;

SELECT plan(40);

-- Fixture businesses & products
SELECT set_config('app.suppress_log_entry', 'true', true);

INSERT INTO public.businesses (id, name, slug, is_active)
VALUES
  ('71000000-0000-0000-0000-000000000001', 'Tienda Venta Atómica A', 'tienda-venta-atomica-a', true),
  ('71000000-0000-0000-0000-000000000002', 'Tienda Venta Atómica B', 'tienda-venta-atomica-b', true);

INSERT INTO public.user_business_access (user_id, business_id)
VALUES
  ('a0000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000002'),
  ('a0000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('71000000-0000-0000-0000-000000000011', '71000000-0000-0000-0000-000000000001', 'OA-1640', 'Calzado precisión', 10, 16.40, true),
  ('71000000-0000-0000-0000-000000000012', '71000000-0000-0000-0000-000000000001', 'OA-5000', 'Bota cuero', 5, 50.00, true),
  ('71000000-0000-0000-0000-000000000013', '71000000-0000-0000-0000-000000000001', 'OA-3900', 'Sandalia clásica', 4, 39.00, true),
  ('71000000-0000-0000-0000-000000000014', '71000000-0000-0000-0000-000000000001', 'OA-INACT', 'Producto inactivo en liquidación', 2, 25.00, false),
  ('71000000-0000-0000-0000-000000000021', '71000000-0000-0000-0000-000000000002', 'OB-4000', 'Zapato otra tienda', 5, 40.00, true);

SELECT set_config('app.suppress_log_entry', 'false', true);

-- Privilege boundaries
SELECT ok(
  NOT has_function_privilege('anon', 'api.confirm_sale(uuid,uuid,jsonb,numeric,numeric)', 'EXECUTE'),
  'anon cannot execute api.confirm_sale'
);

SELECT ok(
  NOT has_function_privilege('authenticated', 'inventory.apply_commercial_exit(uuid,uuid,integer,numeric,uuid,uuid,uuid,date,time without time zone,timestamptz)', 'EXECUTE'),
  'authenticated cannot directly call internal inventory.apply_commercial_exit'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'sales.sale_requests', 'SELECT'),
  'authenticated cannot directly inspect sales.sale_requests'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'sales.sale_requests', 'INSERT'),
  'authenticated cannot directly write sales.sale_requests'
);

SET LOCAL ROLE authenticated;

-- 1. Unauthenticated caller rejected
SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000101',
      '[{"product_id":"71000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40}]'::jsonb,
      91.2345,
      0
    )
  $$,
  'P0001',
  'Usuario no autenticado',
  'authenticated without JWT subject cannot confirm a sale'
);

-- Authenticate as employee Carlos (assigned only to Store A)
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

-- 2. Unauthorized business & cross-store product rejected
SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000002',
      '71000000-0000-0000-0000-000000000102',
      '[{"product_id":"71000000-0000-0000-0000-000000000021","quantity":1,"price_usd":40}]'::jsonb,
      91.2345,
      0
    )
  $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'cannot confirm a sale in an unauthorized business'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000103',
      '[
        {"product_id":"71000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40},
        {"product_id":"71000000-0000-0000-0000-000000000021","quantity":1,"price_usd":40}
      ]'::jsonb,
      91.2345,
      0
    )
  $$,
  'P0001',
  'Producto inexistente o perteneciente a otro negocio',
  'mixing a product from another business rejects the whole sale'
);

SELECT is(
  (SELECT stock FROM public.products WHERE id = '71000000-0000-0000-0000-000000000011'),
  10,
  'rejected cross-business sale leaves stock untouched'
);

-- 3. AC2 & ADR 0008: 3 pairs of $16.40 at 91.2345 Bs/USD in 1 line = $49.20 / 4488.74 Bs.
SELECT set_config(
  'test.grouped_sale_id',
  (
    SELECT sale_id::text
    FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000201',
      '[{"product_id":"71000000-0000-0000-0000-000000000011","quantity":3,"price_usd":16.40}]'::jsonb,
      91.2345,
      0
    )
  ),
  true
);

SELECT results_eq(
  $$
    SELECT exchange_rate, products_total_usd, products_total_ves, surcharge_usd, surcharge_ves, total_usd, total_ves
    FROM api.sales
    WHERE sale_id = current_setting('test.grouped_sale_id')::uuid
  $$,
  $$ VALUES (91.2345::numeric(12,4), 49.20::numeric, 4488.74::numeric, 0.00::numeric(12,2), 0.00::numeric(12,2), 49.20::numeric, 4488.74::numeric) $$,
  'grouped 3 x $16.40 at 91.2345 converts full total to 4488.74 Bs.'
);

-- 4. AC2 & ADR 0008: 3 separate lines of 1 x $16.40 at 91.2345 distribute cents deterministically (1496.25, 1496.25, 1496.24 = 4488.74)
SELECT set_config(
  'test.split_sale_id',
  (
    SELECT sale_id::text
    FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000202',
      '[
        {"product_id":"71000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40},
        {"product_id":"71000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40},
        {"product_id":"71000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40}
      ]'::jsonb,
      91.2345,
      0
    )
  ),
  true
);

SELECT results_eq(
  $$
    SELECT line_number, total_usd, total_ves
    FROM api.sale_lines
    WHERE sale_id = current_setting('test.split_sale_id')::uuid
    ORDER BY line_number
  $$,
  $$
    VALUES
      (1, 16.40::numeric(12,2), 1496.25::numeric(12,2)),
      (2, 16.40::numeric(12,2), 1496.25::numeric(12,2)),
      (3, 16.40::numeric(12,2), 1496.24::numeric(12,2))
  $$,
  'split 3 x $16.40 lines allocate residual cents deterministically to preserve 4488.74 Bs.'
);

SELECT results_eq(
  $$
    SELECT total_usd, total_ves
    FROM api.sales
    WHERE sale_id = current_setting('test.split_sale_id')::uuid
  $$,
  $$ VALUES (49.20::numeric, 4488.74::numeric) $$,
  'split 3-line sale has identical total USD and VES to 1-line grouped sale'
);

-- 5. AC1 & AC3: Idempotent retry returns identical receipt without duplicating sales or movements
SELECT results_eq(
  $$
    SELECT sale_id, total_usd, total_ves
    FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000202',
      '[
        {"product_id":"71000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40},
        {"product_id":"71000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40},
        {"product_id":"71000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40}
      ]'::jsonb,
      91.2345,
      0
    )
  $$,
  $$ VALUES (current_setting('test.split_sale_id')::uuid, 49.20::numeric(12,2), 4488.74::numeric(12,2)) $$,
  'retrying with the same request_id and payload returns the original sale receipt'
);

SELECT is(
  (SELECT stock FROM public.products WHERE id = '71000000-0000-0000-0000-000000000011'),
  4,
  'retry does not deduct stock a second time (10 - 3 - 3 = 4)'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM public.inventory_movements
    WHERE business_id = '71000000-0000-0000-0000-000000000001'
      AND product_id = '71000000-0000-0000-0000-000000000011'
      AND type = 'exit'
  ),
  4,
  'inventory audits each sale line exit exactly once (1 grouped + 3 split = 4)'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000202',
      '[{"product_id":"71000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40}]'::jsonb,
      91.2345,
      0
    )
  $$,
  'P0001',
  'La clave de confirmación ya se usó con otra Venta.',
  'reusing a request_id with a different payload is rejected'
);

-- 6. AC1: Failure on a later line rolls back the entire transaction (and allows retry with same request_id once fixed)
SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000203',
      '[
        {"product_id":"71000000-0000-0000-0000-000000000012","quantity":1,"price_usd":50},
        {"product_id":"71000000-0000-0000-0000-000000000013","quantity":99,"price_usd":39}
      ]'::jsonb,
      91.2345,
      1
    )
  $$,
  'P0001',
  'Existencia insuficiente para el producto OA-3900',
  'insufficient stock on line 2 rolls back the entire sale'
);

SELECT results_eq(
  $$
    SELECT
      (SELECT stock FROM public.products WHERE id = '71000000-0000-0000-0000-000000000012'),
      (SELECT stock FROM public.products WHERE id = '71000000-0000-0000-0000-000000000013'),
      (SELECT count(*)::integer FROM api.sales WHERE business_id = '71000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (5, 4, 2) $$,
  'failed sale leaves zero partial sales, lines, or stock deductions'
);

-- 7. AC2 & ADR 0011: $89 products ($50 + $39) + $1 surcharge = $90 billed, $89 attributable to products, 8211.11 Bs.
-- At 91.2345: 50*91.2345=4561.725 (.50), 39*91.2345=3558.1455 (.55), 1*91.2345=91.2345 (.45)
-- Full total 90*91.2345 = 8211.105 -> 8211.11; base sum = 8211.09 -> +2 cents -> 4561.73, 3558.15, 91.23
SELECT set_config(
  'test.surcharge_sale_id',
  (
    SELECT sale_id::text
    FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000203',
      '[
        {"product_id":"71000000-0000-0000-0000-000000000012","quantity":1,"price_usd":50},
        {"product_id":"71000000-0000-0000-0000-000000000013","quantity":1,"price_usd":39}
      ]'::jsonb,
      91.2345,
      1
    )
  ),
  true
);

SELECT results_eq(
  $$
    SELECT products_total_usd, products_total_ves, surcharge_usd, surcharge_ves, total_usd, total_ves
    FROM api.sales
    WHERE sale_id = current_setting('test.surcharge_sale_id')::uuid
  $$,
  $$ VALUES (89.00::numeric, 8119.88::numeric, 1.00::numeric(12,2), 91.23::numeric(12,2), 90.00::numeric, 8211.11::numeric) $$,
  'api.sales separates $89 products, $1 surcharge, $90 total billed and preserves exact 8211.11 Bs. sum'
);

SELECT results_eq(
  $$
    SELECT products_total_usd, products_total_ves, surcharge_usd, surcharge_ves, total_usd, total_ves
    FROM api.billed_operations
    WHERE sale_id = current_setting('test.surcharge_sale_id')::uuid
  $$,
  $$ VALUES (89.00::numeric, 8119.88::numeric, 1.00::numeric(12,2), 91.23::numeric(12,2), 90.00::numeric, 8211.11::numeric) $$,
  'api.billed_operations reports $90 billed and $89 products for the surcharge sale'
);

SELECT results_eq(
  $$
    SELECT line_number, total_usd, total_ves
    FROM api.sale_lines
    WHERE sale_id = current_setting('test.surcharge_sale_id')::uuid
    ORDER BY line_number
  $$,
  $$
    VALUES
      (1, 50.00::numeric(12,2), 4561.73::numeric(12,2)),
      (2, 39.00::numeric(12,2), 3558.15::numeric(12,2))
  $$,
  'api.sale_lines preserves allocated line VES summing to products_total_ves (8119.88)'
);

-- Verify Store B isolated single surcharge sale ($89 + $1) for exact Dashboard average ticket ($90) vs top products ($89)
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT set_config(
  'test.store_b_surcharge_sale_id',
  (
    SELECT sale_id::text
    FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000002',
      '71000000-0000-0000-0000-000000000204',
      '[{"product_id":"71000000-0000-0000-0000-000000000021","quantity":1,"price_usd":89}]'::jsonb,
      91.2345,
      1
    )
  ),
  true
);

SELECT results_eq(
  $$
    SELECT sales_count, total_usd, total_ves, net_usd, net_ves
    FROM api.get_sales_summary('71000000-0000-0000-0000-000000000002')
  $$,
  $$ VALUES (1, 90.00::numeric, 8211.11::numeric, 90.00::numeric, 8211.11::numeric) $$,
  'api.get_sales_summary includes $1 surcharge once ($90 / 8211.11 Bs.)'
);

SELECT results_eq(
  $$
    SELECT billed_operations, total_usd, total_ves, net_usd, net_ves
    FROM public.get_cash_close_summary('71000000-0000-0000-0000-000000000002')
  $$,
  $$ VALUES (1, 90.00::numeric, 8211.11::numeric, 90.00::numeric, 8211.11::numeric) $$,
  'cash close summary reflects $90 billed and 8211.11 Bs.'
);

SELECT results_eq(
  $$
    SELECT DISTINCT current_total_usd, current_operations, average_ticket_usd
    FROM public.get_dashboard_sales_period('71000000-0000-0000-0000-000000000002', 'today')
  $$,
  $$ VALUES (90.00::numeric, 1, 90.00::numeric) $$,
  'dashboard sales period reports $90 billed and $90 average ticket'
);

SELECT results_eq(
  $$
    SELECT product_id, units, gross_usd
    FROM public.get_dashboard_top_products('71000000-0000-0000-0000-000000000002', 'today', 'gross_usd')
  $$,
  $$ VALUES ('71000000-0000-0000-0000-000000000021'::uuid, 1::bigint, 89.00::numeric) $$,
  'dashboard top products attributes $89 to products and excludes $1 surcharge'
);

SELECT results_eq(
  $$
    SELECT total_billed_usd, total_produced_usd, billed_operations, units_sold
    FROM public.get_dashboard_daily_metrics('71000000-0000-0000-0000-000000000002')
  $$,
  $$ VALUES (90.00::numeric, 90.00::numeric, 1, 1) $$,
  'dashboard daily metrics reflect $90 billed and produced for the surcharge sale'
);

-- 8. AC1 & ADR 0009: Catalog edits after sale do not mutate historical document code, description, or price
SELECT lives_ok(
  $$
    SELECT api.edit_product(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000012',
      'OA-5000-NEW',
      'Bota cuero editada',
      75.00
    )
  $$,
  'admin can edit product catalog after sale'
);

SELECT results_eq(
  $$
    SELECT product_code, product_description, is_current_product_reference, price_usd, total_usd
    FROM api.sale_lines
    WHERE sale_id = current_setting('test.surcharge_sale_id')::uuid
      AND line_number = 1
  $$,
  $$ VALUES ('OA-5000'::text, 'Bota cuero'::text, false, 50.00::numeric(12,2), 50.00::numeric(12,2)) $$,
  'api.sale_lines preserves original historical code, description, and price after catalog edit'
);

-- Retry of earlier request after catalog edit STILL returns historical snapshot
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT results_eq(
  $$
    SELECT
      (lines->0->>'product_code')::text,
      (lines->0->>'product_description')::text,
      (lines->0->>'price_usd')::numeric
    FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000203',
      '[
        {"product_id":"71000000-0000-0000-0000-000000000012","quantity":1,"price_usd":50},
        {"product_id":"71000000-0000-0000-0000-000000000013","quantity":1,"price_usd":39}
      ]'::jsonb,
      91.2345,
      1
    )
  $$,
  $$ VALUES ('OA-5000'::text, 'Bota cuero'::text, 50::numeric) $$,
  'idempotent replay preserves original historical snapshot even after catalog edits'
);

-- 9. AC3: Inactive product with stock can be sold down to 0, then blocks overselling
SELECT lives_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000205',
      '[{"product_id":"71000000-0000-0000-0000-000000000014","quantity":2,"price_usd":25}]'::jsonb,
      91.2345,
      0
    )
  $$,
  'inactive product with available stock can be sold via api.confirm_sale'
);

SELECT is(
  (SELECT stock FROM public.products WHERE id = '71000000-0000-0000-0000-000000000014'),
  0,
  'selling all remaining units of inactive product brings stock to 0'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000206',
      '[{"product_id":"71000000-0000-0000-0000-000000000014","quantity":1,"price_usd":25}]'::jsonb,
      91.2345,
      0
    )
  $$,
  'P0001',
  'Existencia insuficiente para el producto OA-INACT',
  'overselling depleted inactive product is rejected without negative stock'
);

-- 10. Different request_id with identical items creates a distinct Sale
SELECT set_config(
  'test.repeat_distinct_1',
  (
    SELECT sale_id::text
    FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000207',
      '[{"product_id":"71000000-0000-0000-0000-000000000013","quantity":1,"price_usd":39}]'::jsonb,
      91.2345,
      0
    )
  ),
  true
);

SELECT set_config(
  'test.repeat_distinct_2',
  (
    SELECT sale_id::text
    FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000208',
      '[{"product_id":"71000000-0000-0000-0000-000000000013","quantity":1,"price_usd":39}]'::jsonb,
      91.2345,
      0
    )
  ),
  true
);

SELECT isnt(
  current_setting('test.repeat_distinct_1')::uuid,
  current_setting('test.repeat_distinct_2')::uuid,
  'two distinct request_ids with identical items create two distinct sales'
);

-- 11. Validation errors
SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      NULL,
      '[{"product_id":"71000000-0000-0000-0000-000000000013","quantity":1,"price_usd":39}]'::jsonb,
      91.2345,
      0
    )
  $$,
  'P0001',
  'Falta la clave de confirmación de la Venta.',
  'null request_id is rejected'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000209',
      '[{"product_id":"71000000-0000-0000-0000-000000000013","quantity":1,"price_usd":39}]'::jsonb,
      91.2345,
      -1
    )
  $$,
  'P0001',
  'El recargo en USD no puede ser negativo',
  'negative surcharge is rejected'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000210',
      '[{"product_id":"71000000-0000-0000-0000-000000000013","quantity":1,"price_usd":39,"extra":1}]'::jsonb,
      91.2345,
      0
    )
  $$,
  'P0001',
  'Renglón 1: El Renglón contiene campos no admitidos.',
  'unknown fields on a line are rejected with line number'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000211',
      '[{"product_id":"71000000-0000-0000-0000-000000000013","quantity":1,"price_usd":39.123}]'::jsonb,
      91.2345,
      0
    )
  $$,
  'P0001',
  'Renglón 1: El precio en USD admite como máximo dos decimales',
  'more than 2 decimals in unit price is rejected'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000212',
      '[{"product_id":"71000000-0000-0000-0000-000000000013","quantity":1,"price_usd":39}]'::jsonb,
      91.23456,
      0
    )
  $$,
  'P0001',
  'La tasa de cambio admite como máximo cuatro decimales',
  'more than 4 decimals in exchange rate is rejected'
);

-- 12. Revoking business access blocks even a retry of a previously accepted request_id
RESET ROLE;
DELETE FROM public.user_business_access
WHERE user_id = 'a0000000-0000-0000-0000-000000000002'
  AND business_id = '71000000-0000-0000-0000-000000000001';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000202',
      '[
        {"product_id":"71000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40},
        {"product_id":"71000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40},
        {"product_id":"71000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40}
      ]'::jsonb,
      91.2345,
      0
    )
  $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'revoked access blocks replaying a previously confirmed request_id'
);

-- 13. Inactive user cannot confirm a sale
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000003', true);

SELECT throws_ok(
  $$
    SELECT * FROM api.confirm_sale(
      '71000000-0000-0000-0000-000000000001',
      '71000000-0000-0000-0000-000000000213',
      '[{"product_id":"71000000-0000-0000-0000-000000000013","quantity":1,"price_usd":39}]'::jsonb,
      91.2345,
      0
    )
  $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'inactive user cannot confirm a sale'
);

-- 14. Product history reflects exit movement with historical unit price (excluding surcharge)
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT results_eq(
  $$
    SELECT type::text, quantity, stock_before, price_usd
    FROM api.get_product_history(
      '71000000-0000-0000-0000-000000000002',
      '71000000-0000-0000-0000-000000000021',
      NULL,
      NULL,
      true
    )
    WHERE type = 'exit'
  $$,
  $$ VALUES ('exit'::text, 1, 5, 89.00::numeric(12,2)) $$,
  'product history records single exit movement at unit product price ($89, not $90)'
);

SELECT * FROM finish();

ROLLBACK;
