-- ============================================================================
-- TEST SUITE: sales_api_separation (#146)
-- Verifies separation of Sales, sale lines, legacy deliveries, and billed
-- operations across `sales.*`, `api.*`, and legacy `public.*` contracts.
-- ============================================================================

BEGIN;

SELECT plan(39);

SELECT set_config('app.suppress_log_entry', 'true', true);
SELECT set_config('test.today', ((now() AT TIME ZONE 'America/Caracas')::date)::text, true);
SELECT set_config('test.tie_ts', (((((now() AT TIME ZONE 'America/Caracas')::date - 2)::timestamp + time '14:30:00') AT TIME ZONE 'America/Caracas'))::text, true);

-- 1. Privilege boundaries on `sales` and `api` contracts
SELECT ok(
  NOT has_schema_privilege('anon', 'sales', 'USAGE')
    AND NOT has_table_privilege('anon', 'api.sales', 'SELECT')
    AND NOT has_table_privilege('anon', 'api.sale_lines', 'SELECT')
    AND NOT has_table_privilege('anon', 'api.billed_operations', 'SELECT')
    AND NOT has_function_privilege('anon', 'api.get_sales_summary(uuid,date,date)', 'EXECUTE'),
  'anon has no access to sales schema or exposed api sales contracts'
);

SELECT ok(
  has_table_privilege('authenticated', 'api.sales', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'api.sales', 'INSERT, UPDATE, DELETE')
    AND has_table_privilege('authenticated', 'api.sale_lines', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'api.sale_lines', 'INSERT, UPDATE, DELETE')
    AND has_table_privilege('authenticated', 'api.billed_operations', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'api.billed_operations', 'INSERT, UPDATE, DELETE'),
  'api sales views are read-only for authenticated operators'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'api'
      AND p.prosecdef
  ),
  0,
  'api schema exposes no SECURITY DEFINER functions'
);

-- 2. Fixtures: two isolated businesses and products
INSERT INTO public.businesses (id, name, slug, is_active)
VALUES
  ('61000000-0000-0000-0000-000000000001', 'Ventas API A', 'ventas-api-a', true),
  ('61000000-0000-0000-0000-000000000002', 'Ventas API B', 'ventas-api-b', true);

INSERT INTO public.user_business_access (user_id, business_id)
VALUES ('a0000000-0000-0000-0000-000000000002', '61000000-0000-0000-0000-000000000001');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('61000000-0000-0000-0000-000000000011', '61000000-0000-0000-0000-000000000001', 'ORIG-A1', 'Modelo original A1', 50, 20, true),
  ('61000000-0000-0000-0000-000000000012', '61000000-0000-0000-0000-000000000001', 'ORIG-A2', 'Modelo original A2', 50, 35, true),
  ('61000000-0000-0000-0000-000000000013', '61000000-0000-0000-0000-000000000001', 'LEG-A3', 'Modelo legado A3', 50, 18, true),
  ('61000000-0000-0000-0000-000000000021', '61000000-0000-0000-0000-000000000002', 'STORE-B1', 'Producto tienda B', 50, 40, true);

SELECT set_config('app.suppress_log_entry', 'false', true);

-- 3. Populate mixed operations on Store A today:
--    a) Multi-line sale (same product at 2 distinct prices: 2x$20 + 1x$25 = $65) -> 1 Venta, 1 Billed Op
--    b) Ordinary Cashea sale -> voided as registration_error -> must have NO Cashea link on api.sales -> 1 Venta, 1 Billed Op
--    c) Cashea sale -> voided as customer_return + cash replacement sale -> original (1 Venta, 1 Op) + replacement (1 Venta, 1 Op)
--    d) Cashea sale -> voided as customer_return + Cashea replacement sale (replace_cashea) -> original (1 Venta, 1 Op) + replacement (1 Venta, 1 Op)
--    e) Cashea sale with live pending order + exchange keeping order alive -> origin (1 Venta, 1 Op) + live exchange (0 Ventas, 1 Op)
--    f) Ordinary multi-line exchange -> 0 Ventas, 1 Billed Op
--    g) Refund without replacement -> 0 Ventas, 0 Billed Ops
--    h) Two legacy deliveries with identical date, time, created_at, user_id, product_id -> 2 Ventas, 2 Billed Ops (NEVER grouped)
--    Total Store A today: 9 Ventas, 11 Operaciones facturadas
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT set_config(
  'test.multi_sale_id',
  public.create_sale(
    '61000000-0000-0000-0000-000000000001',
    '[
      {"product_id":"61000000-0000-0000-0000-000000000011","quantity":2,"price_usd":20,"price_ves":1800},
      {"product_id":"61000000-0000-0000-0000-000000000011","quantity":1,"price_usd":25,"price_ves":2250}
    ]'::jsonb,
    90
  )::text,
  true
);

SELECT set_config(
  'test.reg_err_sale_id',
  public.create_cashea_sale(
    '61000000-0000-0000-0000-000000000001',
    '[{"product_id":"61000000-0000-0000-0000-000000000012","quantity":1,"price_usd":35,"price_ves":3150}]'::jsonb,
    90,
    '{"order_number":"ERR-146","invoice_number":"FAC-E146","total_usd":35,"paid_today_usd":15,"financed_usd":20}'::jsonb
  )::text,
  true
);

SELECT public.void_cashea_order(
  '61000000-0000-0000-0000-000000000001',
  (SELECT id FROM public.cashea_orders WHERE sale_id = current_setting('test.reg_err_sale_id')::uuid),
  'registration_error',
  'Error de transcripción'
);

SELECT set_config(
  'test.cashea_origin_sale_id',
  public.create_cashea_sale(
    '61000000-0000-0000-0000-000000000001',
    '[{"product_id":"61000000-0000-0000-0000-000000000012","quantity":1,"price_usd":35,"price_ves":3150}]'::jsonb,
    90,
    '{"order_number":"ORIG-146","invoice_number":"FAC-O146","total_usd":35,"paid_today_usd":15,"financed_usd":20}'::jsonb
  )::text,
  true
);

SELECT set_config(
  'test.cashea_return_result',
  (
    public.process_cashea_return(
      '61000000-0000-0000-0000-000000000001',
      (SELECT id FROM public.cashea_orders WHERE sale_id = current_setting('test.cashea_origin_sale_id')::uuid),
      'replace_cash',
      '[{"product_id":"61000000-0000-0000-0000-000000000012","quantity":1,"price_usd":35,"price_ves":3150}]'::jsonb,
      90,
      'Cambio tras anulación Cashea',
      '[{"product_id":"61000000-0000-0000-0000-000000000011","quantity":1,"price_usd":20,"price_ves":1800}]'::jsonb,
      NULL,
      false
    )
  )::text,
  true
);

SELECT set_config(
  'test.replacement_sale_id',
  (current_setting('test.cashea_return_result')::jsonb->>'replacement_sale_id'),
  true
);

SELECT set_config(
  'test.cashea_return_id',
  (current_setting('test.cashea_return_result')::jsonb->>'return_id'),
  true
);

SELECT set_config(
  'test.cashea_repl_origin_sale_id',
  public.create_cashea_sale(
    '61000000-0000-0000-0000-000000000001',
    '[{"product_id":"61000000-0000-0000-0000-000000000012","quantity":1,"price_usd":35,"price_ves":3150}]'::jsonb,
    90,
    '{"order_number":"ORIG-CR-146","invoice_number":"FAC-CR146","total_usd":35,"paid_today_usd":15,"financed_usd":20}'::jsonb
  )::text,
  true
);

SELECT set_config(
  'test.cashea_repl_return_result',
  (
    public.process_cashea_return(
      '61000000-0000-0000-0000-000000000001',
      (SELECT id FROM public.cashea_orders WHERE sale_id = current_setting('test.cashea_repl_origin_sale_id')::uuid),
      'replace_cashea',
      '[{"product_id":"61000000-0000-0000-0000-000000000012","quantity":1,"price_usd":35,"price_ves":3150}]'::jsonb,
      90,
      'Cambio con nueva orden Cashea',
      '[{"product_id":"61000000-0000-0000-0000-000000000012","quantity":1,"price_usd":35,"price_ves":3150}]'::jsonb,
      '{"order_number":"REPL-CR-146","invoice_number":"FAC-RCR146","total_usd":35,"paid_today_usd":15,"financed_usd":20}'::jsonb,
      false
    )
  )::text,
  true
);

SELECT set_config(
  'test.cashea_repl_sale_id',
  (current_setting('test.cashea_repl_return_result')::jsonb->>'replacement_sale_id'),
  true
);

SELECT set_config(
  'test.cashea_repl_return_id',
  (current_setting('test.cashea_repl_return_result')::jsonb->>'return_id'),
  true
);

SELECT set_config(
  'test.live_cashea_sale_id',
  public.create_cashea_sale(
    '61000000-0000-0000-0000-000000000001',
    '[{"product_id":"61000000-0000-0000-0000-000000000012","quantity":1,"price_usd":35,"price_ves":3150}]'::jsonb,
    90,
    '{"order_number":"LIVE-146","invoice_number":"FAC-L146","total_usd":35,"paid_today_usd":15,"financed_usd":20}'::jsonb
  )::text,
  true
);

SELECT set_config(
  'test.live_exchange_return_id',
  (
    public.process_return(
      '61000000-0000-0000-0000-000000000001',
      'exchange',
      '[{"product_id":"61000000-0000-0000-0000-000000000012","quantity":1,"price_usd":35,"price_ves":3150}]'::jsonb,
      '[{"product_id":"61000000-0000-0000-0000-000000000011","quantity":2,"price_usd":20,"price_ves":1800}]'::jsonb,
      90,
      'Cambio con Orden Cashea vigente',
      current_setting('test.live_cashea_sale_id')::uuid,
      (SELECT id FROM public.cashea_orders WHERE sale_id = current_setting('test.live_cashea_sale_id')::uuid)
    )->>'id'
  ),
  true
);

SELECT set_config(
  'test.exchange_return_id',
  (
    public.process_return(
      '61000000-0000-0000-0000-000000000001',
      'exchange',
      '[{"product_id":"61000000-0000-0000-0000-000000000011","quantity":1,"price_usd":20,"price_ves":1800}]'::jsonb,
      '[
        {"product_id":"61000000-0000-0000-0000-000000000011","quantity":1,"price_usd":20,"price_ves":1800},
        {"product_id":"61000000-0000-0000-0000-000000000012","quantity":1,"price_usd":35,"price_ves":3150}
      ]'::jsonb,
      90,
      'Cambio ordinario multi-renglón'
    )->>'id'
  ),
  true
);

SELECT public.process_return(
  '61000000-0000-0000-0000-000000000001',
  'refund',
  '[{"product_id":"61000000-0000-0000-0000-000000000011","quantity":1,"price_usd":20,"price_ves":1800}]'::jsonb,
  NULL,
  90,
  'Devolución sin reemplazo'
);

-- Sale on Store B to verify strict business isolation
SELECT public.create_sale(
  '61000000-0000-0000-0000-000000000002',
  '[{"product_id":"61000000-0000-0000-0000-000000000021","quantity":1,"price_usd":40,"price_ves":3600}]'::jsonb,
  90
);

-- Insert two legacy deliveries with identical date, time, created_at, user_id, product_id
-- and clear product snapshot on the second one to test historical vs current reference distinction
RESET ROLE;

INSERT INTO public.transactions (
  id, business_id, product_id, quantity, price_usd, price_ves, exchange_rate,
  user_id, date, time, created_at, sale_id, return_id
)
VALUES
  (
    '61000000-0000-0000-0000-000000000501',
    '61000000-0000-0000-0000-000000000001',
    '61000000-0000-0000-0000-000000000013',
    1, 18, 1620, 90,
    'a0000000-0000-0000-0000-000000000002',
    current_setting('test.today')::date, '11:00:00',
    (current_setting('test.today')::date::timestamp + time '11:00:00') AT TIME ZONE 'America/Caracas',
    NULL, NULL
  ),
  (
    '61000000-0000-0000-0000-000000000502',
    '61000000-0000-0000-0000-000000000001',
    '61000000-0000-0000-0000-000000000013',
    1, 18, 1620, 90,
    'a0000000-0000-0000-0000-000000000002',
    current_setting('test.today')::date, '11:00:00',
    (current_setting('test.today')::date::timestamp + time '11:00:00') AT TIME ZONE 'America/Caracas',
    NULL, NULL
  );

UPDATE public.transactions
SET product_code = NULL, product_description = NULL
WHERE id = '61000000-0000-0000-0000-000000000502';

-- Edit catalog after sales to verify historical snapshot preservation vs current reference
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT api.edit_product(
  '61000000-0000-0000-0000-000000000001',
  '61000000-0000-0000-0000-000000000011',
  'NEW-A1',
  'Modelo editado A1',
  49
);

SELECT api.edit_product(
  '61000000-0000-0000-0000-000000000001',
  '61000000-0000-0000-0000-000000000013',
  'NEW-LEG-A3',
  'Modelo legado editado A3',
  29
);

-- 4. Insert tied records on a past unclosed day (today - 2) for deterministic multi-page pagination
RESET ROLE;

INSERT INTO public.sales (id, business_id, user_id, date, time, created_at)
SELECT
  ('61000000-0000-0000-0000-0000000010' || lpad(n::text, 2, '0'))::uuid,
  '61000000-0000-0000-0000-000000000001',
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 2,
  '14:30:00',
  current_setting('test.tie_ts')::timestamptz
FROM generate_series(1, 6) n;

INSERT INTO public.transactions (
  id, business_id, sale_id, product_id, quantity, price_usd, price_ves, exchange_rate,
  user_id, date, time, created_at
)
SELECT
  ('61000000-0000-0000-0000-0000000011' || lpad(n::text, 2, '0'))::uuid,
  '61000000-0000-0000-0000-000000000001',
  ('61000000-0000-0000-0000-0000000010' || lpad(n::text, 2, '0'))::uuid,
  '61000000-0000-0000-0000-000000000011',
  1, 20, 1800, 90,
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 2,
  '14:30:00',
  current_setting('test.tie_ts')::timestamptz
FROM generate_series(1, 6) n;

INSERT INTO public.transactions (
  id, business_id, sale_id, product_id, quantity, price_usd, price_ves, exchange_rate,
  user_id, date, time, created_at
)
SELECT
  ('61000000-0000-0000-0000-0000000012' || lpad(n::text, 2, '0'))::uuid,
  '61000000-0000-0000-0000-000000000001',
  NULL,
  '61000000-0000-0000-0000-000000000013',
  1, 18, 1620, 90,
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 2,
  '14:30:00',
  current_setting('test.tie_ts')::timestamptz
FROM generate_series(1, 5) n;

-- Switch to employee scoped ONLY to Store A
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

-- 5. Verify Sales counts, legacy non-grouping, exchange exclusion, refund exclusion, Cashea replacement inclusion
SELECT is(
  (
    SELECT count(*)::integer
    FROM api.sales
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND date = current_setting('test.today')::date
  ),
  9,
  'api.sales counts multi-line sale once, 2 legacy deliveries separately, both Cashea replacements as 1 each, and excludes exchanges & refunds'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM api.sales
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND date = current_setting('test.today')::date
      AND source_kind = 'legacy'
  ),
  2,
  'legacy deliveries sharing date, time, created_at, user and product are never grouped'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM api.sale_lines
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND date = current_setting('test.today')::date
  ),
  10,
  'api.sale_lines includes grouped sale lines and legacy deliveries while excluding ordinary and live-Cashea exchange exits'
);

SELECT results_eq(
  $$
    SELECT line_count, quantity, total_usd, total_ves
    FROM api.sales
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND sale_id = current_setting('test.multi_sale_id')::uuid
  $$,
  $$ VALUES (2, 3, 65::numeric, 5850::numeric) $$,
  'multi-line sale aggregates line_count, units, and totals in one row'
);

SELECT results_eq(
  $$
    SELECT product_code, product_description, is_current_product_reference, quantity, price_usd
    FROM api.sale_lines
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND sale_id = current_setting('test.multi_sale_id')::uuid
    ORDER BY price_usd ASC
  $$,
  $$
    VALUES
      ('ORIG-A1'::text, 'Modelo original A1'::text, false, 2, 20::numeric),
      ('ORIG-A1'::text, 'Modelo original A1'::text, false, 1, 25::numeric)
  $$,
  'sale lines preserve distinct historical prices and original product code/description after catalog edits'
);

SELECT results_eq(
  $$
    SELECT id, product_code, product_description, is_current_product_reference, price_usd
    FROM api.sale_lines
    WHERE id IN (
      '61000000-0000-0000-0000-000000000501',
      '61000000-0000-0000-0000-000000000502'
    )
    ORDER BY id ASC
  $$,
  $$
    VALUES
      ('61000000-0000-0000-0000-000000000501'::uuid, 'LEG-A3'::text, 'Modelo legado A3'::text, false, 18::numeric),
      ('61000000-0000-0000-0000-000000000502'::uuid, 'NEW-LEG-A3'::text, 'Modelo legado editado A3'::text, true, 18::numeric)
  $$,
  'legacy line with missing snapshot distinguishes current catalog reference from historical snapshot while keeping historical price'
);

SELECT results_eq(
  $$
    SELECT
      (lines->0->>'product_code')::text,
      (lines->0->>'product_description')::text,
      (lines->0->>'is_current_product_reference')::boolean,
      (lines->0->>'price_usd')::numeric
    FROM api.sales
    WHERE id = 'legacy:61000000-0000-0000-0000-000000000502'
  $$,
  $$ VALUES ('NEW-LEG-A3'::text, 'Modelo legado editado A3'::text, true, 18::numeric) $$,
  'api.sales embedded lines expose current reference flag and historical price'
);

-- 6. Verify Cashea link semantics on api.sales
SELECT is(
  (
    SELECT cashea_order_id
    FROM api.sales
    WHERE sale_id = current_setting('test.reg_err_sale_id')::uuid
  ),
  NULL,
  'registration_error voided Cashea order is excluded from api.sales'
);

SELECT results_eq(
  $$
    SELECT cashea_order_number, cashea_order_status, cashea_order_void_reason, origin_return_id
    FROM api.sales
    WHERE sale_id = current_setting('test.cashea_origin_sale_id')::uuid
  $$,
  $$
    VALUES (
      'ORIG-146'::text,
      'voided'::public.cashea_order_status,
      'customer_return'::public.cashea_void_reason,
      current_setting('test.cashea_return_id')::uuid
    )
  $$,
  'customer_return voided Cashea order and origin return link remain visible on original sale'
);

SELECT results_eq(
  $$
    SELECT source_kind, replacement_return_id, origin_return_id, total_usd
    FROM api.sales
    WHERE sale_id = current_setting('test.replacement_sale_id')::uuid
  $$,
  $$
    VALUES (
      'sale'::text,
      current_setting('test.cashea_return_id')::uuid,
      NULL::uuid,
      20::numeric
    )
  $$,
  'Cashea cash replacement sale appears in api.sales linked to its return'
);

SELECT results_eq(
  $$
    SELECT source_kind, replacement_return_id, cashea_order_number, cashea_order_status, total_usd
    FROM api.sales
    WHERE sale_id = current_setting('test.cashea_repl_sale_id')::uuid
  $$,
  $$
    VALUES (
      'sale'::text,
      current_setting('test.cashea_repl_return_id')::uuid,
      'REPL-CR-146'::text,
      'pending'::public.cashea_order_status,
      35::numeric
    )
  $$,
  'Cashea replace_cashea sale appears in api.sales with both replacement return and new pending Cashea order'
);

SELECT results_eq(
  $$
    SELECT cashea_order_number, cashea_order_status, origin_return_id
    FROM api.sales
    WHERE sale_id = current_setting('test.live_cashea_sale_id')::uuid
  $$,
  $$
    VALUES (
      'LIVE-146'::text,
      'pending'::public.cashea_order_status,
      current_setting('test.live_exchange_return_id')::uuid
    )
  $$,
  'sale with live-order Cashea exchange keeps pending Cashea order and origin return link'
);

-- 7. Verify Billed Operations projection rules (ADR 0010)
SELECT is(
  (
    SELECT count(*)::integer
    FROM api.billed_operations
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND date = current_setting('test.today')::date
  ),
  11,
  'api.billed_operations counts 9 sales plus 2 exchanges (ordinary and live-Cashea) and 0 refunds'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM api.billed_operations
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND date = current_setting('test.today')::date
      AND counts_as_sale
  ),
  9,
  'api.billed_operations counts_as_sale matches api.sales count'
);

SELECT results_eq(
  $$
    SELECT operation_kind, counts_as_sale, is_replacement_sale, line_count, units, total_usd
    FROM api.billed_operations
    WHERE return_id = current_setting('test.exchange_return_id')::uuid
  $$,
  $$ VALUES ('exchange'::text, false, false, 2, 2, 55::numeric) $$,
  'ordinary multi-line exchange produces 0 Ventas and 1 Operación facturada for Nueva compra'
);

SELECT results_eq(
  $$
    SELECT operation_kind, counts_as_sale, is_replacement_sale, line_count, units, total_usd
    FROM api.billed_operations
    WHERE return_id = current_setting('test.live_exchange_return_id')::uuid
  $$,
  $$ VALUES ('exchange'::text, false, false, 1, 2, 40::numeric) $$,
  'live-Cashea exchange produces 0 Ventas and 1 Operación facturada for Nueva compra'
);

SELECT results_eq(
  $$
    SELECT operation_kind, counts_as_sale, is_replacement_sale, units, total_usd
    FROM api.billed_operations
    WHERE sale_id IN (
      current_setting('test.replacement_sale_id')::uuid,
      current_setting('test.cashea_repl_sale_id')::uuid
    )
    ORDER BY total_usd ASC
  $$,
  $$
    VALUES
      ('sale'::text, true, true, 1, 20::numeric),
      ('sale'::text, true, true, 1, 35::numeric)
  $$,
  'both replace_cash and replace_cashea sales produce 1 Venta and 1 Operación facturada flagged as replacement'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM api.billed_operations
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND operation_kind = 'exchange'
      AND return_id NOT IN (
        current_setting('test.exchange_return_id')::uuid,
        current_setting('test.live_exchange_return_id')::uuid
      )
  ),
  0,
  'refund without replacement produces zero billed operations'
);

-- 8. Non-circular cross-check against legacy public.transactions & public.sales reads plus RPC parity
SELECT results_eq(
  $$
    SELECT
      (SELECT count(*)::integer FROM api.sales WHERE business_id = '61000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date),
      (SELECT count(*)::integer FROM api.sale_lines WHERE business_id = '61000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date),
      (SELECT sum(quantity)::integer FROM api.sale_lines WHERE business_id = '61000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date),
      (SELECT sum(total_usd)::numeric FROM api.sales WHERE business_id = '61000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date),
      (SELECT count(*)::integer FROM api.billed_operations WHERE business_id = '61000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date),
      (SELECT sum(units)::integer FROM api.billed_operations WHERE business_id = '61000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date),
      (SELECT sum(total_usd)::numeric FROM api.billed_operations WHERE business_id = '61000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date)
  $$,
  $$
    SELECT
      (
        count(DISTINCT t.sale_id) FILTER (WHERE t.sale_id IS NOT NULL)
        + count(*) FILTER (WHERE t.sale_id IS NULL AND t.return_id IS NULL)
      )::integer,
      count(*) FILTER (WHERE t.return_id IS NULL)::integer,
      sum(t.quantity) FILTER (WHERE t.return_id IS NULL)::integer,
      sum(t.total_usd) FILTER (WHERE t.return_id IS NULL)::numeric,
      (
        count(DISTINCT t.sale_id) FILTER (WHERE t.sale_id IS NOT NULL)
        + count(*) FILTER (WHERE t.sale_id IS NULL AND t.return_id IS NULL)
        + count(DISTINCT t.return_id) FILTER (WHERE t.return_id IS NOT NULL)
      )::integer,
      sum(t.quantity)::integer,
      sum(t.total_usd)::numeric
    FROM public.transactions t
    WHERE t.business_id = '61000000-0000-0000-0000-000000000001'
      AND t.date = current_setting('test.today')::date
  $$,
  'api.sales, api.sale_lines and api.billed_operations match legacy public.transactions reads directly'
);

SELECT results_eq(
  $$
    SELECT id, quantity, price_usd, total_usd
    FROM api.sale_lines
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND date = current_setting('test.today')::date
    ORDER BY id
  $$,
  $$
    SELECT id, quantity, price_usd, total_usd
    FROM public.transactions
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND date = current_setting('test.today')::date
      AND return_id IS NULL
    ORDER BY id
  $$,
  'api.sale_lines preserves exact line ids, quantities, historical unit prices and totals from public.transactions'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM public.sales
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND date = current_setting('test.today')::date
  ),
  7,
  'legacy public.sales reads remain compatible for authenticated operators during migration'
);
SELECT results_eq(
  $$
    SELECT *
    FROM api.get_sales_summary(
      '61000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date,
      current_setting('test.today')::date
    )
  $$,
  $$
    SELECT *
    FROM public.get_sales_summary(
      '61000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date,
      current_setting('test.today')::date
    )
  $$,
  'api.get_sales_summary matches public.get_sales_summary identically'
);

SELECT results_eq(
  $$
    SELECT
      (SELECT count(*)::integer FROM api.sales WHERE business_id = '61000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date),
      (SELECT count(*)::integer FROM api.billed_operations WHERE business_id = '61000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date),
      (SELECT sum(line_count)::integer FROM api.billed_operations WHERE business_id = '61000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date),
      (SELECT sum(units)::integer FROM api.billed_operations WHERE business_id = '61000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date)
  $$,
  $$
    SELECT
      s.sales_count,
      c.billed_operations,
      c.total_transactions,
      c.total_units_sold
    FROM api.get_sales_summary('61000000-0000-0000-0000-000000000001', current_setting('test.today')::date, current_setting('test.today')::date) s
    CROSS JOIN public.get_cash_close_summary('61000000-0000-0000-0000-000000000001', current_setting('test.today')::date) c
  $$,
  'api.sales and api.billed_operations match sales summary and cash close summary counts'
);

SELECT results_eq(
  $$
    SELECT billed_operations, units_sold
    FROM public.get_dashboard_daily_metrics('61000000-0000-0000-0000-000000000001')
  $$,
  $$
    SELECT count(*)::integer, sum(units)::integer
    FROM api.billed_operations
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND date = current_setting('test.today')::date
  $$,
  'dashboard daily metrics match api.billed_operations'
);

SELECT results_eq(
  $$
    SELECT current_operations, current_total_usd
    FROM public.get_dashboard_sales_period('61000000-0000-0000-0000-000000000001', 'today')
    LIMIT 1
  $$,
  $$
    SELECT count(*)::integer, sum(total_usd)::numeric
    FROM api.billed_operations
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND date = current_setting('test.today')::date
  $$,
  'dashboard sales period matches api.billed_operations for today'
);

SELECT results_eq(
  $$
    SELECT billed_operations, total_transactions, total_units_sold
    FROM public.get_unclosed_cash_close_days('61000000-0000-0000-0000-000000000001')
    WHERE date = current_setting('test.today')::date - 2
  $$,
  $$
    SELECT count(*)::integer, sum(line_count)::integer, sum(units)::integer
    FROM api.billed_operations
    WHERE business_id = '61000000-0000-0000-0000-000000000001'
      AND date = current_setting('test.today')::date - 2
  $$,
  'unclosed cash close days match api.billed_operations on past day with date ties'
);

-- 9. Multi-page pagination with exact date & timestamp ties (zero duplicates, zero drops)
SELECT is(
  (
    WITH p1 AS (
      SELECT id FROM api.sales
      WHERE business_id = '61000000-0000-0000-0000-000000000001'
        AND date = current_setting('test.today')::date - 2
      ORDER BY date DESC, created_at DESC, id DESC
      LIMIT 4 OFFSET 0
    ),
    p2 AS (
      SELECT id FROM api.sales
      WHERE business_id = '61000000-0000-0000-0000-000000000001'
        AND date = current_setting('test.today')::date - 2
      ORDER BY date DESC, created_at DESC, id DESC
      LIMIT 4 OFFSET 4
    ),
    p3 AS (
      SELECT id FROM api.sales
      WHERE business_id = '61000000-0000-0000-0000-000000000001'
        AND date = current_setting('test.today')::date - 2
      ORDER BY date DESC, created_at DESC, id DESC
      LIMIT 4 OFFSET 8
    ),
    combined AS (
      SELECT id FROM p1 UNION ALL SELECT id FROM p2 UNION ALL SELECT id FROM p3
    )
    SELECT count(DISTINCT id)::integer
    FROM combined
  ),
  11,
  'paginating api.sales across 3 pages with identical date and created_at yields all 11 unique rows without drops or duplicates'
);

SELECT is(
  (
    WITH p1 AS (
      SELECT id FROM api.billed_operations
      WHERE business_id = '61000000-0000-0000-0000-000000000001'
        AND date = current_setting('test.today')::date - 2
      ORDER BY date DESC, created_at DESC, id DESC
      LIMIT 4 OFFSET 0
    ),
    p2 AS (
      SELECT id FROM api.billed_operations
      WHERE business_id = '61000000-0000-0000-0000-000000000001'
        AND date = current_setting('test.today')::date - 2
      ORDER BY date DESC, created_at DESC, id DESC
      LIMIT 4 OFFSET 4
    ),
    p3 AS (
      SELECT id FROM api.billed_operations
      WHERE business_id = '61000000-0000-0000-0000-000000000001'
        AND date = current_setting('test.today')::date - 2
      ORDER BY date DESC, created_at DESC, id DESC
      LIMIT 4 OFFSET 8
    ),
    combined AS (
      SELECT id FROM p1 UNION ALL SELECT id FROM p2 UNION ALL SELECT id FROM p3
    )
    SELECT count(DISTINCT id)::integer
    FROM combined
  ),
  11,
  'paginating api.billed_operations across 3 pages with identical date and created_at yields all 11 unique rows'
);

-- 10. Multi-business RLS isolation and access revocation
SELECT is(
  (SELECT count(*)::integer FROM api.sales WHERE business_id = '61000000-0000-0000-0000-000000000002'),
  0,
  'RLS hides Store B rows from Store A employee in api.sales'
);

SELECT is(
  (SELECT count(*)::integer FROM api.sale_lines WHERE business_id = '61000000-0000-0000-0000-000000000002'),
  0,
  'RLS hides Store B rows from Store A employee in api.sale_lines'
);

SELECT is(
  (SELECT count(*)::integer FROM api.billed_operations WHERE business_id = '61000000-0000-0000-0000-000000000002'),
  0,
  'RLS hides Store B rows from Store A employee in api.billed_operations'
);

SELECT throws_ok(
  $$ SELECT * FROM api.get_sales_summary('61000000-0000-0000-0000-000000000002') $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'api.get_sales_summary rejects unauthorized business'
);

RESET ROLE;
DELETE FROM public.user_business_access
WHERE user_id = 'a0000000-0000-0000-0000-000000000002';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT is_empty(
  $$ SELECT id FROM api.sales WHERE business_id = '61000000-0000-0000-0000-000000000001' $$,
  'revoking business access immediately hides api.sales rows'
);

SELECT is_empty(
  $$ SELECT id FROM api.sale_lines WHERE business_id = '61000000-0000-0000-0000-000000000001' $$,
  'revoking business access immediately hides api.sale_lines rows'
);

SELECT is_empty(
  $$ SELECT id FROM api.billed_operations WHERE business_id = '61000000-0000-0000-0000-000000000001' $$,
  'revoking business access immediately hides api.billed_operations rows'
);

SELECT throws_ok(
  $$ SELECT * FROM api.get_sales_summary('61000000-0000-0000-0000-000000000001') $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'revoking last business access immediately blocks api.get_sales_summary'
);

SELECT * FROM finish();

ROLLBACK;
