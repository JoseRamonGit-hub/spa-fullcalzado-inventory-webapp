BEGIN;

SELECT plan(56);

SELECT set_config('test.today', ((now() AT TIME ZONE 'America/Caracas')::date)::text, true);
SELECT set_config('app.suppress_log_entry', 'true', true);

INSERT INTO public.businesses (id, name, slug, is_active)
VALUES
  ('55000000-0000-0000-0000-000000000001', 'Tienda 155 A', 'tienda-155-a', true),
  ('55000000-0000-0000-0000-000000000002', 'Tienda 155 B', 'tienda-155-b', true),
  ('55000000-0000-0000-0000-000000000003', 'Tienda 155 Inactiva', 'tienda-155-inactiva', false);

INSERT INTO public.user_business_access (user_id, business_id)
VALUES
  ('a0000000-0000-0000-0000-000000000002', '55000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', '55000000-0000-0000-0000-000000000003');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('55000000-0000-0000-0000-000000000011', '55000000-0000-0000-0000-000000000001', 'C155-A1', 'Zapato 155 A1', 20, 89.00, true),
  ('55000000-0000-0000-0000-000000000012', '55000000-0000-0000-0000-000000000002', 'C155-B1', 'Zapato 155 B1', 20, 200.00, true);

INSERT INTO public.sales (id, business_id, user_id, date, exchange_rate)
VALUES
  ('55000000-0000-0000-0000-000000000101', '55000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2, 40),
  ('55000000-0000-0000-0000-000000000102', '55000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2, 40),
  ('55000000-0000-0000-0000-000000000103', '55000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 1, 40),
  ('55000000-0000-0000-0000-000000000104', '55000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 1, 40),
  ('55000000-0000-0000-0000-000000000105', '55000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 1, 40),
  ('55000000-0000-0000-0000-000000000106', '55000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 1, 40),
  ('55000000-0000-0000-0000-000000000107', '55000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 5, 40);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, exchange_rate, user_id, date, line_number)
VALUES
  ('55000000-0000-0000-0000-000000000001', '55000000-0000-0000-0000-000000000101', '55000000-0000-0000-0000-000000000011', 1, 89.00, 3560.00, 40, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2, 1),
  ('55000000-0000-0000-0000-000000000001', '55000000-0000-0000-0000-000000000102', '55000000-0000-0000-0000-000000000011', 1, 28.00, 1120.00, 40, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 2, 1),
  ('55000000-0000-0000-0000-000000000001', '55000000-0000-0000-0000-000000000103', '55000000-0000-0000-0000-000000000011', 1, 100.00, 4000.00, 40, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 1, 1),
  ('55000000-0000-0000-0000-000000000002', '55000000-0000-0000-0000-000000000105', '55000000-0000-0000-0000-000000000012', 1, 200.00, 8000.00, 40, 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 1, 1);

-- Benchmark orders: $89 ($53.40 financed + $4 initial coupon) + $28 ($11.20 financed) => $60.68 grouped
INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd,
  service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd,
  status, created_by
)
VALUES
  (
    '55000000-0000-0000-0000-000000000201', '55000000-0000-0000-0000-000000000001',
    '55000000-0000-0000-0000-000000000101', current_setting('test.today')::date - 2, 40,
    '#255000001', 'F-155-1', 89.00, 31.60, 53.40, 10.00, 4.00,
    4, 4, 16, 2, cashea.expected_net(89.00, 53.40, 4, 4, 16, 2, 4.00),
    'pending', 'a0000000-0000-0000-0000-000000000001'
  ),
  (
    '55000000-0000-0000-0000-000000000202', '55000000-0000-0000-0000-000000000001',
    '55000000-0000-0000-0000-000000000102', current_setting('test.today')::date - 2, 40,
    '255000002', 'F-155-2', 28.00, 16.80, 11.20, 0, 0,
    4, 4, 16, 2, cashea.expected_net(28.00, 11.20, 4, 4, 16, 2, 0),
    'pending', 'a0000000-0000-0000-0000-000000000001'
  ),
  (
    '55000000-0000-0000-0000-000000000203', '55000000-0000-0000-0000-000000000001',
    '55000000-0000-0000-0000-000000000103', current_setting('test.today')::date - 1, 40,
    '255000003', 'F-155-3', 100.00, 40.00, 60.00, 0, 0,
    4, 4, 16, 2, cashea.expected_net(100.00, 60.00, 4, 4, 16, 2, 0),
    'pending', 'a0000000-0000-0000-0000-000000000001'
  ),
  (
    '55000000-0000-0000-0000-000000000204', '55000000-0000-0000-0000-000000000001',
    '55000000-0000-0000-0000-000000000104', current_setting('test.today')::date - 1, 40,
    '255000004', 'F-155-4', 100.00, 40.00, 60.00, 0, 0,
    5, 3, 16, 2, cashea.expected_net(100.00, 60.00, 5, 3, 16, 2, 0),
    'pending', 'a0000000-0000-0000-0000-000000000001'
  ),
  (
    '55000000-0000-0000-0000-000000000205', '55000000-0000-0000-0000-000000000002',
    '55000000-0000-0000-0000-000000000105', current_setting('test.today')::date - 1, 40,
    '255000005', 'F-155-5', 200.00, 100.00, 100.00, 0, 0,
    4, 4, 16, 2, cashea.expected_net(200.00, 100.00, 4, 4, 16, 2, 0),
    'pending', 'a0000000-0000-0000-0000-000000000001'
  ),
  (
    '55000000-0000-0000-0000-000000000206', '55000000-0000-0000-0000-000000000002',
    '55000000-0000-0000-0000-000000000106', current_setting('test.today')::date - 1, 40,
    '255000006', 'F-155-6', 50.00, 20.00, 30.00, 0, 0,
    4, 4, 16, 2, cashea.expected_net(50.00, 30.00, 4, 4, 16, 2, 0),
    'pending', 'a0000000-0000-0000-0000-000000000001'
  ),
  (
    '55000000-0000-0000-0000-000000000207', '55000000-0000-0000-0000-000000000001',
    '55000000-0000-0000-0000-000000000107', current_setting('test.today')::date - 5, 40,
    '##255000007', 'F-155-7', 40.00, 16.00, 24.00, 0, 0,
    4, 4, 16, 2, cashea.expected_net(40.00, 24.00, 4, 4, 16, 2, 0),
    'pending', 'a0000000-0000-0000-0000-000000000001'
  );

UPDATE public.cashea_orders
SET status = 'voided',
    voided_at = now(),
    voided_by = 'a0000000-0000-0000-0000-000000000001',
    void_reason = 'registration_error',
    void_note = 'Anulada para prueba de atomicidad'
WHERE id = '55000000-0000-0000-0000-000000000206';

INSERT INTO public.cash_closes (
  business_id, date, total_transactions, total_units_sold, total_billed_operations,
  total_usd, total_ves, exchange_rate, closed_by,
  total_returns, total_returns_usd, total_returns_ves,
  cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd, cashea_voided_return_ves
)
VALUES (
  '55000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 1,
  1, 1, 1, 200.00, 8000.00, 40, 'a0000000-0000-0000-0000-000000000001',
  0, 0, 0, 100.00, 4000.00, 0, 0
);

SELECT set_config('app.suppress_log_entry', 'false', true);

-- 1. Privilege boundaries
SELECT ok(
  NOT has_function_privilege('anon', 'api.get_cashea_orders_for_reconciliation(uuid,date,date,text[])', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'api.get_cashea_deposit(uuid,uuid)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'api.register_cashea_deposit(uuid,uuid,uuid[],numeric,date,numeric,numeric,text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'api.register_cashea_deposits(uuid,uuid,jsonb,numeric,date,numeric,text,jsonb,text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'api.revert_cashea_deposit(uuid,uuid,uuid,text)', 'EXECUTE'),
  'anon no puede ejecutar ninguna RPC api de depósitos ni conciliación Cashea'
);

SELECT ok(
  NOT has_table_privilege('anon', 'cashea.deposit_requests', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'cashea.deposit_requests', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'cashea.deposit_requests', 'INSERT')
    AND NOT has_function_privilege('authenticated', 'cashea.validate_deposit_order_ids(uuid[])', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'cashea.validate_deposit_scalar_inputs(numeric,date,numeric)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'cashea.deposit_receipt_to_jsonb(uuid,uuid,date,numeric,numeric,numeric,numeric,numeric,numeric,text,uuid,jsonb,text,uuid,timestamptz,uuid[])', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'cashea.decode_deposit_receipts(jsonb)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'cashea.apply_single_deposit(uuid,uuid[],numeric,date,numeric,text,numeric,uuid,jsonb,text,boolean)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'cashea.prepare_deposits_batch(jsonb,numeric,date,numeric,uuid,jsonb,text,boolean)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'cashea.execute_deposits_batch(jsonb,date,numeric,text,uuid,text,boolean)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'cashea.apply_deposit_reversal(uuid,uuid,text)', 'EXECUTE'),
  'authenticated no puede acceder a cashea.deposit_requests ni a helpers internos de escritura'
);

-- 2. Employee RBAC boundaries
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT throws_ok(
  $$
    SELECT * FROM api.get_cashea_orders_for_reconciliation(
      '55000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 3,
      current_setting('test.today')::date,
      ARRAY['255000001']
    )
  $$,
  'P0001', 'Solo un administrador puede conciliar Órdenes Cashea',
  'El empleado no puede consultar órdenes para conciliación Cashea'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposit(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000901',
      ARRAY['55000000-0000-0000-0000-000000000201']::uuid[],
      2048, current_setting('test.today')::date, 51.20, 40, NULL
    )
  $$,
  'P0001', 'Solo un administrador puede registrar un Depósito Cashea',
  'El empleado no puede registrar un Depósito Cashea por api'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposits(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000902',
      '[{"business_id":"55000000-0000-0000-0000-000000000001","order_ids":["55000000-0000-0000-0000-000000000201"],"received_ves":2048,"original_net_usd":51.20}]'::jsonb,
      2048, current_setting('test.today')::date, 40
    )
  $$,
  'P0001', 'Solo un administrador puede registrar un Depósito Cashea',
  'El empleado no puede registrar depósitos conciliados por api'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.revert_cashea_deposit(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000903',
      '55000000-0000-0000-0000-000000000999',
      'Intento empleado'
    )
  $$,
  'P0001', 'Solo un administrador puede revertir un Depósito Cashea',
  'El empleado no puede revertir un Depósito Cashea por api'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.get_cashea_deposit(
      '55000000-0000-0000-0000-000000000002',
      '55000000-0000-0000-0000-000000000999'
    )
  $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'El empleado no puede consultar un depósito de otro negocio'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.get_cashea_deposit(
      '55000000-0000-0000-0000-000000000003',
      '55000000-0000-0000-0000-000000000999'
    )
  $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'El empleado no puede consultar un depósito de un negocio inactivo'
);

-- 3. Switch to Admin and test reconciliation lookup without duplicates (with & without # prefix)
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT results_eq(
  $$
    SELECT order_number, has_adjustments
    FROM api.get_cashea_orders_for_reconciliation(
      '55000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 2,
      current_setting('test.today')::date - 2,
      ARRAY['255000001', '#255000001', '#255000002', '255000003']
    )
    ORDER BY order_number
  $$,
  $$ VALUES ('#255000001'::text, false), ('255000002'::text, false), ('255000003'::text, false) $$,
  'api.get_cashea_orders_for_reconciliation cruza números con y sin # sin duplicar órdenes'
);

SELECT results_eq(
  $$
    SELECT order_number
    FROM api.get_cashea_orders_for_reconciliation(
      '55000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 2,
      current_setting('test.today')::date - 2,
      ARRAY['255000007', '#255000007']
    )
    WHERE id = '55000000-0000-0000-0000-000000000207'
  $$,
  $$ VALUES ('##255000007'::text) $$,
  'api.get_cashea_orders_for_reconciliation encuentra órdenes almacenadas con múltiples # al frente'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.get_cashea_orders_for_reconciliation(
      '55000000-0000-0000-0000-000000000003',
      current_setting('test.today')::date - 2,
      current_setting('test.today')::date,
      ARRAY['255000001']
    )
  $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'api.get_cashea_orders_for_reconciliation rechaza negocio inactivo'
);

-- 4. Validation of original net and request_id before confirming
SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposit(
      '55000000-0000-0000-0000-000000000001',
      NULL,
      ARRAY['55000000-0000-0000-0000-000000000201', '55000000-0000-0000-0000-000000000202']::uuid[],
      2427.20, current_setting('test.today')::date, 60.68, 40, 'REF-NULL'
    )
  $$,
  'P0001', 'Falta la clave de confirmación del Depósito Cashea.',
  'api.register_cashea_deposit exige p_request_id'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposit(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000904',
      ARRAY['55000000-0000-0000-0000-000000000201', '55000000-0000-0000-0000-000000000202']::uuid[],
      2427.20, current_setting('test.today')::date, NULL, 40, 'REF-NULL-NET'
    )
  $$,
  'P0001', 'El neto original cambió. Actualiza la conciliación',
  'api.register_cashea_deposit rechaza p_expected_original_net_usd nulo'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposit(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000904',
      ARRAY['55000000-0000-0000-0000-000000000201', '55000000-0000-0000-0000-000000000202']::uuid[],
      2427.20, current_setting('test.today')::date, 60.67, 40, 'REF-STALE'
    )
  $$,
  'P0001', 'El neto original cambió. Actualiza la conciliación',
  'api.register_cashea_deposit rechaza un neto original desactualizado (60.67 vs 60.68 agrupados)'
);

-- 5. Benchmark case: $60.68 grouped ($89+$4 coupon & $28), Bs 2,427.20 at 40 Bs/USD -> implied 40.0000, diff 0.00
CREATE TEMP TABLE benchmark_receipt ON COMMIT DROP AS
SELECT * FROM api.register_cashea_deposit(
  '55000000-0000-0000-0000-000000000001',
  '55000000-0000-0000-0000-000000000910',
  ARRAY['55000000-0000-0000-0000-000000000202', '55000000-0000-0000-0000-000000000201']::uuid[],
  2427.20,
  current_setting('test.today')::date,
  60.68,
  40,
  '  REF-6068  '
);

SELECT results_eq(
  $$
    SELECT expected_net_usd, original_net_usd, received_ves, applied_rate, implied_rate, difference_usd, reference, cardinality(order_ids)
    FROM benchmark_receipt
  $$,
  $$ VALUES (60.68::numeric, NULL::numeric, 2427.20::numeric, 40::numeric, 40.0000::numeric, 0.00::numeric, 'REF-6068'::text, 2) $$,
  'Conserva el caso de $60,68 agrupados, Bs 2.427,20 a 40 Bs/USD, tasa implícita 40 y diferencia cero'
);

-- Idempotent replay with reversed order_ids and padded reference returns identical receipt
SELECT results_eq(
  $$
    SELECT deposit_id, expected_net_usd, received_ves, implied_rate, difference_usd, reference, order_ids
    FROM api.register_cashea_deposit(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000910',
      ARRAY['55000000-0000-0000-0000-000000000201', '55000000-0000-0000-0000-000000000202']::uuid[],
      2427.20,
      current_setting('test.today')::date,
      60.68,
      40,
      'REF-6068'
    )
  $$,
  $$ SELECT deposit_id, expected_net_usd, received_ves, implied_rate, difference_usd, reference, order_ids FROM benchmark_receipt $$,
  'Reintentar api.register_cashea_deposit con la misma clave devuelve el mismo recibo sin duplicar cobro'
);

SELECT is(
  (SELECT count(*)::integer FROM public.cashea_deposits WHERE business_id = '55000000-0000-0000-0000-000000000001'),
  1,
  'El reintento idempotente no crea un segundo depósito'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposit(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000910',
      ARRAY['55000000-0000-0000-0000-000000000201', '55000000-0000-0000-0000-000000000202']::uuid[],
      2500.00,
      current_setting('test.today')::date,
      60.68,
      40,
      'REF-6068'
    )
  $$,
  'P0001', 'La clave de confirmación ya se usó con otro Depósito Cashea.',
  'Reutilizar request_id con otro importe se rechaza'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposit(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000911',
      ARRAY['55000000-0000-0000-0000-000000000201']::uuid[],
      2048.00,
      current_setting('test.today')::date,
      51.20,
      40,
      NULL
    )
  $$,
  'P0001', 'Una de las Órdenes Cashea ya está cobrada',
  'Un nuevo request_id sobre una orden ya cobrada se rechaza'
);

-- Cross-module projections after collection (Cashea, Sales, Product History, Deposit detail)
SELECT results_eq(
  $$
    SELECT o.status, s.cashea_order_status, h.cashea_order_status
    FROM api.cashea_orders o
    JOIN api.sales s ON s.business_id = o.business_id AND s.sale_id = o.sale_id
    JOIN api.get_product_history(o.business_id, '55000000-0000-0000-0000-000000000011', NULL, NULL, true) h
      ON h.sale_id = o.sale_id
    WHERE o.id = '55000000-0000-0000-0000-000000000201'
  $$,
  $$ VALUES ('collected'::public.cashea_order_status, 'collected'::public.cashea_order_status, 'collected'::public.cashea_order_status) $$,
  'Cobrar refleja estado collected en Cashea, Ventas e Historial de producto'
);

SELECT results_eq(
  $$
    SELECT expected_net_usd, received_ves, reference, jsonb_array_length(orders)
    FROM api.get_cashea_deposit(
      '55000000-0000-0000-0000-000000000001',
      (SELECT deposit_id FROM benchmark_receipt)
    )
  $$,
  $$ VALUES (60.68::numeric, 2427.20::numeric, 'REF-6068'::text, 2) $$,
  'api.get_cashea_deposit devuelve los datos del depósito y sus 2 órdenes'
);

-- Verify employee can inspect their business's deposit via api.get_cashea_deposit
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
SELECT is(
  (SELECT expected_net_usd FROM api.get_cashea_deposit('55000000-0000-0000-0000-000000000001', (SELECT deposit_id FROM benchmark_receipt))),
  60.68::numeric,
  'El empleado puede consultar un depósito de su negocio por api.get_cashea_deposit'
);
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

-- 6. Multi-business + multi-rate + adjustments via api.register_cashea_deposits
-- Store A has order 203 (4/4/16/2 => net 53.04, iva 0.64) + order 204 (5/3/16/2 => net 52.50, iva 0.80) => total original_net = 105.54, iva = 1.44
-- Store B has order 205 (4/4/16/2 => net 86.88, iva 1.28)
-- Rejection when Store B has voided order 206 -> atomic rollback (Store A remains pending)
SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposits(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000920',
      jsonb_build_array(
        jsonb_build_object(
          'business_id', '55000000-0000-0000-0000-000000000001',
          'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000203', '55000000-0000-0000-0000-000000000204'),
          'received_ves', 4221.60,
          'original_net_usd', 105.54
        ),
        jsonb_build_object(
          'business_id', '55000000-0000-0000-0000-000000000002',
          'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000206'),
          'received_ves', 1000.00,
          'original_net_usd', 26.52
        )
      ),
      5221.60,
      current_setting('test.today')::date,
      40,
      'REF-FAIL-MULTI'
    )
  $$,
  'P0001', 'Una de las Órdenes Cashea está anulada',
  'Un fallo en el segundo negocio revierte el lote completo en api.register_cashea_deposits'
);

SELECT results_eq(
  $$
    SELECT count(*)::integer, (SELECT status FROM public.cashea_orders WHERE id = '55000000-0000-0000-0000-000000000203')
    FROM public.cashea_deposits
    WHERE reference = 'REF-FAIL-MULTI'
  $$,
  $$ VALUES (0, 'pending'::public.cashea_order_status) $$,
  'Sin cobros parciales cuando falla un negocio del reporte compartido'
);

-- Rejects missing or stale original_net_usd on api.register_cashea_deposits even without adjustments
SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposits(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000921',
      jsonb_build_array(
        jsonb_build_object(
          'business_id', '55000000-0000-0000-0000-000000000001',
          'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000203', '55000000-0000-0000-0000-000000000204'),
          'received_ves', 4221.60,
          'original_net_usd', 105.53
        )
      ),
      4221.60,
      current_setting('test.today')::date,
      40
    )
  $$,
  'P0001', 'El neto original cambió. Actualiza la conciliación',
  'api.register_cashea_deposits verifica original_net_usd incluso sin ajustes globales'
);

-- Rejects adjustment note without adjustments
SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposits(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000922',
      jsonb_build_array(
        jsonb_build_object(
          'business_id', '55000000-0000-0000-0000-000000000001',
          'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000203'),
          'received_ves', 2121.60,
          'original_net_usd', 53.04
        )
      ),
      2121.60,
      current_setting('test.today')::date,
      40,
      NULL,
      NULL,
      'Nota huérfana'
    )
  $$,
  'P0001', 'Ajuste de reporte Cashea inválido',
  'No admite observación de ajuste sin ajustes del reporte'
);

-- Rejects note exceeding 500 chars
SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposits(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000923',
      jsonb_build_array(
        jsonb_build_object(
          'business_id', '55000000-0000-0000-0000-000000000001',
          'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000203'),
          'received_ves', 2140.80,
          'original_net_usd', 53.04,
          'adjustments', '{"iva_withheld": 0.48}'::jsonb
        )
      ),
      2140.80,
      current_setting('test.today')::date,
      40,
      NULL,
      '{"iva_withheld": 0.48}'::jsonb,
      repeat('a', 501)
    )
  $$,
  'P0001', 'Ajuste de reporte Cashea inválido',
  'Rechaza observaciones de ajuste de más de 500 caracteres'
);

-- Rejects oversized per-entry adjustment and overflowing cross-business sum before numeric(12,2) cast
SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposits(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000924',
      jsonb_build_array(
        jsonb_build_object(
          'business_id', '55000000-0000-0000-0000-000000000001',
          'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000203'),
          'received_ves', 2140.80,
          'original_net_usd', 53.04,
          'adjustments', '{"bank_errors": 10000000000}'::jsonb
        )
      ),
      2140.80,
      current_setting('test.today')::date,
      40,
      NULL,
      '{"bank_errors": 1.00}'::jsonb
    )
  $$,
  'P0001', 'Ajuste de reporte Cashea inválido',
  'Rechaza un ajuste individual fuera de rango con error de negocio sin overflow numeric(12,2)'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposits(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000925',
      jsonb_build_array(
        jsonb_build_object(
          'business_id', '55000000-0000-0000-0000-000000000001',
          'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000203'),
          'received_ves', 2140.80,
          'original_net_usd', 53.04,
          'adjustments', '{"bank_errors": 6000000000}'::jsonb
        ),
        jsonb_build_object(
          'business_id', '55000000-0000-0000-0000-000000000002',
          'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000205'),
          'received_ves', 3495.20,
          'original_net_usd', 86.88,
          'adjustments', '{"bank_errors": 6000000000}'::jsonb
        )
      ),
      5636.00,
      current_setting('test.today')::date,
      40,
      NULL,
      '{"bank_errors": 5000000000}'::jsonb
    )
  $$,
  'P0001', 'Ajuste de reporte Cashea inválido',
  'Rechaza la suma acumulada de ajustes fuera de rango con error de negocio sin overflow numeric(12,2)'
);

-- Register adjusted multi-business deposits:
-- Store A: original 105.54 + iva_withheld 1.08 + bank_errors -0.54 = 106.08 -> received 4243.20 at 40 => diff 0.00
-- Store B: original 86.88 + iva_withheld 0.96 + bank_errors -0.46 = 87.38 -> received 3495.20 at 40 => diff 0.00
-- Total: iva_withheld = 2.04, bank_errors = -1.00, total_received_ves = 7738.40
CREATE TEMP TABLE adjusted_multi_receipts ON COMMIT DROP AS
SELECT * FROM api.register_cashea_deposits(
  '55000000-0000-0000-0000-000000000001',
  '55000000-0000-0000-0000-000000000930',
  jsonb_build_array(
    jsonb_build_object(
      'business_id', '55000000-0000-0000-0000-000000000002',
      'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000205'),
      'received_ves', 3495.20,
      'original_net_usd', 86.88,
      'adjustments', '{"iva_withheld": 0.96, "bank_errors": -0.46}'::jsonb
    ),
    jsonb_build_object(
      'business_id', '55000000-0000-0000-0000-000000000001',
      'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000204', '55000000-0000-0000-0000-000000000203'),
      'received_ves', 4243.20,
      'original_net_usd', 105.54,
      'adjustments', '{"iva_withheld": 1.08, "bank_errors": -0.54}'::jsonb
    )
  ),
  7738.40,
  current_setting('test.today')::date,
  40,
  '  REF-MULTI-ADJ  ',
  '{"iva_withheld": 2.04, "bank_errors": -1.00}'::jsonb,
  '  Ajuste semanal verificado  '
);

SELECT results_eq(
  $$
    SELECT business_id::text, original_net_usd, expected_net_usd, implied_rate, difference_usd,
           report_business_id::text, report_adjustments, adjustment_note, created_by::text
    FROM adjusted_multi_receipts
    ORDER BY business_id
  $$,
  $$
    VALUES
      (
        '55000000-0000-0000-0000-000000000001', 105.54::numeric, 106.08::numeric, 40.0000::numeric, 0.00::numeric,
        NULL::text, '{"bank_errors": -0.54, "iva_withheld": 1.08}'::jsonb, 'Ajuste semanal verificado'::text,
        'a0000000-0000-0000-0000-000000000001'
      ),
      (
        '55000000-0000-0000-0000-000000000002', 86.88::numeric, 87.38::numeric, 40.0000::numeric, 0.00::numeric,
        '55000000-0000-0000-0000-000000000001', '{"bank_errors": -0.46, "iva_withheld": 0.96}'::jsonb, 'Ajuste semanal verificado'::text,
        'a0000000-0000-0000-0000-000000000001'
      )
  $$,
  'api.register_cashea_deposits usa Neto ajustado para Tasa implícita y Diferencia y conserva auditoría y origen'
);

-- Verify orders kept their original amounts and expected_net_usd untouched
SELECT results_eq(
  $$
    SELECT id::text, expected_net_usd, service_fee_pct, advance_fee_pct
    FROM public.cashea_orders
    WHERE id IN ('55000000-0000-0000-0000-000000000203', '55000000-0000-0000-0000-000000000204', '55000000-0000-0000-0000-000000000205')
    ORDER BY id
  $$,
  $$
    VALUES
      ('55000000-0000-0000-0000-000000000203', 53.04::numeric, 4::numeric, 4::numeric),
      ('55000000-0000-0000-0000-000000000204', 52.50::numeric, 5::numeric, 3::numeric),
      ('55000000-0000-0000-0000-000000000205', 86.88::numeric, 4::numeric, 4::numeric)
  $$,
  'Los ajustes globales no alteran los importes ni las tasas individuales de las órdenes'
);

-- Idempotent replay of api.register_cashea_deposits with reordered entries returns identical receipts
SELECT results_eq(
  $$
    SELECT business_id, deposit_id, original_net_usd, expected_net_usd, implied_rate, difference_usd, order_ids
    FROM api.register_cashea_deposits(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000930',
      jsonb_build_array(
        jsonb_build_object(
          'business_id', '55000000-0000-0000-0000-000000000001',
          'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000203', '55000000-0000-0000-0000-000000000204'),
          'received_ves', 4243.20,
          'original_net_usd', 105.54,
          'adjustments', '{"bank_errors": -0.54, "iva_withheld": 1.08}'::jsonb
        ),
        jsonb_build_object(
          'business_id', '55000000-0000-0000-0000-000000000002',
          'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000205'),
          'received_ves', 3495.20,
          'original_net_usd', 86.88,
          'adjustments', '{"bank_errors": -0.46, "iva_withheld": 0.96}'::jsonb
        )
      ),
      7738.40,
      current_setting('test.today')::date,
      40,
      'REF-MULTI-ADJ',
      '{"bank_errors": -1.00, "iva_withheld": 2.04}'::jsonb,
      'Ajuste semanal verificado'
    )
    ORDER BY business_id
  $$,
  $$ SELECT business_id, deposit_id, original_net_usd, expected_net_usd, implied_rate, difference_usd, order_ids FROM adjusted_multi_receipts ORDER BY business_id $$,
  'Reintentar api.register_cashea_deposits con la misma clave devuelve los mismos depósitos'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.register_cashea_deposits(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000930',
      jsonb_build_array(
        jsonb_build_object(
          'business_id', '55000000-0000-0000-0000-000000000001',
          'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000203', '55000000-0000-0000-0000-000000000204'),
          'received_ves', 4243.20,
          'original_net_usd', 105.54,
          'adjustments', '{"bank_errors": -0.54, "iva_withheld": 1.08}'::jsonb
        )
      ),
      4243.20,
      current_setting('test.today')::date,
      40,
      'REF-MULTI-ADJ',
      '{"bank_errors": -0.54, "iva_withheld": 1.08}'::jsonb,
      'Otra nota'
    )
  $$,
  'P0001', 'La clave de confirmación ya se usó con otro Depósito Cashea.',
  'Reutilizar request_id de api.register_cashea_deposits con otro payload se rechaza'
);

-- Verify reconciliation lookup returns deposit audit metadata (orders_count, original_net_usd, report_adjustments, report_business)
SELECT results_eq(
  $$
    SELECT
      (deposit->>'orders_count')::integer,
      (deposit->>'original_net_usd')::numeric,
      (deposit->>'expected_net_usd')::numeric,
      deposit->'report_adjustments',
      deposit->>'report_business_id',
      deposit->'report_business'->>'name'
    FROM api.get_cashea_orders_for_reconciliation(
      '55000000-0000-0000-0000-000000000002',
      current_setting('test.today')::date - 2,
      current_setting('test.today')::date,
      ARRAY['255000005']
    )
    WHERE id = '55000000-0000-0000-0000-000000000205'
  $$,
  $$
    VALUES (
      1, 86.88::numeric, 87.38::numeric,
      '{"bank_errors": -0.46, "iva_withheld": 0.96}'::jsonb,
      '55000000-0000-0000-0000-000000000001'::text,
      'Tienda 155 A'::text
    )
  $$,
  'api.get_cashea_orders_for_reconciliation expone auditoría de depósito y origen del reporte para conciliaciones parciales'
);

-- 7. Change business Cashea rates and close the historical day BEFORE reverting Store B's deposit,
--    then verify revert restores receivables without altering sales, order rates, business rates, or closed cash close!
SELECT * FROM api.update_cashea_settings('55000000-0000-0000-0000-000000000002', 6, 2, false, 12, 1);

CREATE TEMP TABLE sales_before_revert ON COMMIT DROP AS
SELECT id, date, exchange_rate, surcharge_usd, surcharge_ves
FROM public.sales
WHERE id = '55000000-0000-0000-0000-000000000105';

CREATE TEMP TABLE tx_before_revert ON COMMIT DROP AS
SELECT id, product_id, quantity, price_usd, price_ves, total_usd, total_ves
FROM public.transactions
WHERE sale_id = '55000000-0000-0000-0000-000000000105';

CREATE TEMP TABLE close_before_revert ON COMMIT DROP AS
SELECT total_usd, total_ves, exchange_rate, cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd, cashea_voided_return_ves
FROM public.cash_closes
WHERE business_id = '55000000-0000-0000-0000-000000000002'
  AND date = current_setting('test.today')::date - 1;

-- Cross-operation request_id collision (using register_deposits request_id on revert)
SELECT throws_ok(
  $$
    SELECT * FROM api.revert_cashea_deposit(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000910',
      (SELECT deposit_id FROM benchmark_receipt),
      'Colisión de operación'
    )
  $$,
  'P0001', 'La clave de confirmación ya se usó con otra reversión de Depósito Cashea.',
  'Reutilizar request_id de registro en api.revert_cashea_deposit se rechaza'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.revert_cashea_deposit(
      '55000000-0000-0000-0000-000000000002',
      NULL,
      (SELECT deposit_id FROM adjusted_multi_receipts WHERE business_id = '55000000-0000-0000-0000-000000000002'),
      'Sin request id'
    )
  $$,
  'P0001', 'Falta la clave de confirmación de la reversión del Depósito Cashea.',
  'api.revert_cashea_deposit exige p_request_id'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.revert_cashea_deposit(
      '55000000-0000-0000-0000-000000000002',
      '55000000-0000-0000-0000-000000000940',
      (SELECT deposit_id FROM adjusted_multi_receipts WHERE business_id = '55000000-0000-0000-0000-000000000002'),
      '   '
    )
  $$,
  'P0001', 'La nota de la reversión es requerida',
  'api.revert_cashea_deposit exige nota no vacía'
);

CREATE TEMP TABLE revert_receipt ON COMMIT DROP AS
SELECT * FROM api.revert_cashea_deposit(
  '55000000-0000-0000-0000-000000000002',
  '55000000-0000-0000-0000-000000000941',
  (SELECT deposit_id FROM adjusted_multi_receipts WHERE business_id = '55000000-0000-0000-0000-000000000002'),
  '  Reversión auditada de Tienda B  '
);

SELECT results_eq(
  $$
    SELECT original_net_usd, expected_net_usd, report_adjustments, adjustment_note,
           report_business_id::text, reverted_at IS NOT NULL, reverted_by::text, revert_note, reopened_order_ids
    FROM revert_receipt
  $$,
  $$
    VALUES (
      86.88::numeric, 87.38::numeric, '{"bank_errors": -0.46, "iva_withheld": 0.96}'::jsonb,
      'Ajuste semanal verificado'::text, '55000000-0000-0000-0000-000000000001'::text,
      true, 'a0000000-0000-0000-0000-000000000001'::text, 'Reversión auditada de Tienda B'::text,
      ARRAY['55000000-0000-0000-0000-000000000205']::uuid[]
    )
  $$,
  'api.revert_cashea_deposit devuelve el depósito revertido conservando neto original, ajustes, origen y órdenes reabiertas'
);

-- Idempotent replay of revert returns identical receipt
SELECT results_eq(
  $$
    SELECT deposit_id, reverted_at, revert_note, reopened_order_ids
    FROM api.revert_cashea_deposit(
      '55000000-0000-0000-0000-000000000002',
      '55000000-0000-0000-0000-000000000941',
      (SELECT deposit_id FROM adjusted_multi_receipts WHERE business_id = '55000000-0000-0000-0000-000000000002'),
      'Reversión auditada de Tienda B'
    )
  $$,
  $$ SELECT deposit_id, reverted_at, revert_note, reopened_order_ids FROM revert_receipt $$,
  'Reintentar api.revert_cashea_deposit con la misma clave devuelve el mismo recibo'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.revert_cashea_deposit(
      '55000000-0000-0000-0000-000000000002',
      '55000000-0000-0000-0000-000000000941',
      (SELECT deposit_id FROM adjusted_multi_receipts WHERE business_id = '55000000-0000-0000-0000-000000000002'),
      'Otra nota'
    )
  $$,
  'P0001', 'La clave de confirmación ya se usó con otra reversión de Depósito Cashea.',
  'Reutilizar request_id de reversión con otra nota se rechaza'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.revert_cashea_deposit(
      '55000000-0000-0000-0000-000000000002',
      '55000000-0000-0000-0000-000000000942',
      (SELECT deposit_id FROM adjusted_multi_receipts WHERE business_id = '55000000-0000-0000-0000-000000000002'),
      'Segundo intento distinto'
    )
  $$,
  'P0001', 'El Depósito Cashea ya está revertido',
  'Un nuevo request_id sobre un depósito ya revertido se rechaza'
);

-- Verify Store A deposit stayed collected & Store B order returned to pending with its original rates intact!
SELECT results_eq(
  $$
    SELECT status, deposit_id, service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd
    FROM public.cashea_orders
    WHERE id = '55000000-0000-0000-0000-000000000205'
  $$,
  $$ VALUES ('pending'::public.cashea_order_status, NULL::uuid, 4::numeric, 4::numeric, 16::numeric, 2::numeric, 86.88::numeric) $$,
  'Revertir restablece la orden a pending sin alterar sus tasas ni su neto esperado original'
);

SELECT is(
  (SELECT status FROM public.cashea_orders WHERE id = '55000000-0000-0000-0000-000000000203'),
  'collected'::public.cashea_order_status,
  'Revertir el depósito de Tienda B mantiene intacto el depósito de Tienda A'
);

-- Verify receivable summary, sales, product history, order detail, and deposit detail after revert
SELECT results_eq(
  $$
    SELECT orders_count, financed_usd, expected_net_usd
    FROM api.get_cashea_receivable_summary('55000000-0000-0000-0000-000000000002')
  $$,
  $$ VALUES (1, 100.00::numeric, 86.88::numeric) $$,
  'Revertir restablece el resumen de Cuentas por cobrar de Tienda B'
);

SELECT results_eq(
  $$
    SELECT o.status, s.cashea_order_status, h.cashea_order_status
    FROM api.cashea_orders o
    JOIN api.sales s ON s.business_id = o.business_id AND s.sale_id = o.sale_id
    JOIN api.get_product_history(o.business_id, '55000000-0000-0000-0000-000000000012', NULL, NULL, true) h
      ON h.sale_id = o.sale_id
    WHERE o.id = '55000000-0000-0000-0000-000000000205'
  $$,
  $$ VALUES ('pending'::public.cashea_order_status, 'pending'::public.cashea_order_status, 'pending'::public.cashea_order_status) $$,
  'Revertir actualiza el estado a pending en Cashea, Ventas e Historial de producto'
);

SELECT results_eq(
  $$
    SELECT
      jsonb_array_length(deposit_reversals),
      deposit_reversals->0->'deposit'->>'revert_note',
      (deposit_reversals->0->'deposit'->>'original_net_usd')::numeric,
      (deposit_reversals->0->'deposit'->>'expected_net_usd')::numeric,
      deposit_reversals->0->'deposit'->'report_adjustments',
      deposit_reversals->0->'deposit'->>'adjustment_note'
    FROM api.get_cashea_order_detail('55000000-0000-0000-0000-000000000002', '55000000-0000-0000-0000-000000000205')
  $$,
  $$
    VALUES (
      1, 'Reversión auditada de Tienda B'::text, 86.88::numeric, 87.38::numeric,
      '{"bank_errors": -0.46, "iva_withheld": 0.96}'::jsonb, 'Ajuste semanal verificado'::text
    )
  $$,
  'api.get_cashea_order_detail conserva la auditoría completa del depósito revertido y sus ajustes'
);

SELECT results_eq(
  $$
    SELECT
      reverted_at IS NOT NULL,
      revert_note,
      original_net_usd,
      expected_net_usd,
      report_adjustments,
      report_business_name,
      orders->0->>'order_number'
    FROM api.get_cashea_deposit(
      '55000000-0000-0000-0000-000000000002',
      (SELECT deposit_id FROM revert_receipt)
    )
  $$,
  $$
    VALUES (
      true, 'Reversión auditada de Tienda B'::text, 86.88::numeric, 87.38::numeric,
      '{"bank_errors": -0.46, "iva_withheld": 0.96}'::jsonb, 'Tienda 155 A'::text, '255000005'::text
    )
  $$,
  'api.get_cashea_deposit conserva las órdenes y la auditoría completa tras revertir'
);

-- Verify Sales, Transactions, Settings, and Historical Cash Close remain untouched
SELECT results_eq(
  $$ SELECT id, date, exchange_rate, surcharge_usd, surcharge_ves FROM public.sales WHERE id = '55000000-0000-0000-0000-000000000105' $$,
  $$ SELECT * FROM sales_before_revert $$,
  'Revertir no altera la Venta histórica'
);

SELECT results_eq(
  $$ SELECT id, product_id, quantity, price_usd, price_ves, total_usd, total_ves FROM public.transactions WHERE sale_id = '55000000-0000-0000-0000-000000000105' $$,
  $$ SELECT * FROM tx_before_revert $$,
  'Revertir no altera los Renglones de venta'
);

SELECT results_eq(
  $$ SELECT total_usd, total_ves, exchange_rate, cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd, cashea_voided_return_ves FROM public.cash_closes WHERE business_id = '55000000-0000-0000-0000-000000000002' AND date = current_setting('test.today')::date - 1 $$,
  $$ SELECT total_usd, total_ves, exchange_rate, cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd, cashea_voided_return_ves FROM close_before_revert $$,
  'Revertir no altera un Cierre de caja histórico guardado'
);

SELECT results_eq(
  $$ SELECT service_fee_pct, advance_fee_pct, iva_pct, islr_pct FROM api.get_cashea_settings('55000000-0000-0000-0000-000000000002') $$,
  $$ VALUES (6::numeric, 2::numeric, 12::numeric, 1::numeric) $$,
  'Revertir no altera las tasas configuradas del negocio'
);

-- Re-collecting the reverted order works and old revert request_id still replays the exact reversal receipt!
SELECT lives_ok(
  $$
    SELECT * FROM api.register_cashea_deposits(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000950',
      jsonb_build_array(
        jsonb_build_object(
          'business_id', '55000000-0000-0000-0000-000000000002',
          'order_ids', jsonb_build_array('55000000-0000-0000-0000-000000000205'),
          'received_ves', 3495.20,
          'original_net_usd', 86.88,
          'adjustments', '{"iva_withheld": 0.96, "bank_errors": -0.46}'::jsonb
        )
      ),
      3495.20,
      current_setting('test.today')::date,
      40,
      'REF-RECOLLECT-B',
      '{"iva_withheld": 0.96, "bank_errors": -0.46}'::jsonb,
      'Re-cobro con remanente de ajustes'
    )
  $$,
  'Una orden de un depósito revertido puede volver a cobrarse con los ajustes remanentes'
);

SELECT results_eq(
  $$
    SELECT deposit_id, reverted_at, revert_note, reopened_order_ids
    FROM api.revert_cashea_deposit(
      '55000000-0000-0000-0000-000000000002',
      '55000000-0000-0000-0000-000000000941',
      (SELECT deposit_id FROM revert_receipt),
      'Reversión auditada de Tienda B'
    )
  $$,
  $$ SELECT deposit_id, reverted_at, revert_note, reopened_order_ids FROM revert_receipt $$,
  'El replay de la reversión anterior sigue devolviendo su recibo inmutable tras el re-cobro'
);

SELECT is(
  (SELECT status FROM public.cashea_orders WHERE id = '55000000-0000-0000-0000-000000000205'),
  'collected'::public.cashea_order_status,
  'El replay de la reversión previa no vuelve a reabrir la orden ya re-cobrada'
);

-- Verify stale replay of original register_deposit after reverting Store A's deposit does not double-collect
SELECT * FROM api.revert_cashea_deposit(
  '55000000-0000-0000-0000-000000000001',
  '55000000-0000-0000-0000-000000000960',
  (SELECT deposit_id FROM benchmark_receipt),
  'Reversión de prueba de replay antiguo'
);

SELECT is(
  (
    SELECT deposit_id FROM api.register_cashea_deposit(
      '55000000-0000-0000-0000-000000000001',
      '55000000-0000-0000-0000-000000000910',
      ARRAY['55000000-0000-0000-0000-000000000201', '55000000-0000-0000-0000-000000000202']::uuid[],
      2427.20,
      current_setting('test.today')::date,
      60.68,
      40,
      'REF-6068'
    )
  ),
  (SELECT deposit_id FROM benchmark_receipt),
  'Un reintento tardío del cobro original devuelve el recibo previo sin volver a cobrar las órdenes reabiertas'
);

SELECT is(
  (SELECT status FROM public.cashea_orders WHERE id = '55000000-0000-0000-0000-000000000201'),
  'pending'::public.cashea_order_status,
  'El reintento tardío del cobro original deja la orden revertida en pending'
);

SELECT * FROM finish();
ROLLBACK;
