BEGIN;

SELECT plan(41);

SELECT set_config('app.suppress_log_entry', 'true', true);

INSERT INTO public.businesses (id, name, slug, is_active)
VALUES
  ('51000000-0000-0000-0000-000000000001', 'Cashea API Tienda A', 'cashea-api-a', true),
  ('51000000-0000-0000-0000-000000000002', 'Cashea API Tienda B', 'cashea-api-b', true),
  ('51000000-0000-0000-0000-000000000003', 'Cashea API Inactiva', 'cashea-api-inactiva', false);

INSERT INTO public.user_business_access (user_id, business_id)
VALUES
  ('a0000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000003');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('51000000-0000-0000-0000-000000000011', '51000000-0000-0000-0000-000000000001', 'CAS-API-01', 'Calzado Cashea API', 50, 89, true),
  ('51000000-0000-0000-0000-000000000012', '51000000-0000-0000-0000-000000000002', 'CAS-API-02', 'Calzado Tienda B', 20, 50, true);

INSERT INTO public.sales (id, business_id, user_id, date, exchange_rate)
VALUES
  ('51000000-0000-0000-0000-000000000101', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', '2026-11-25', 80),
  ('51000000-0000-0000-0000-000000000102', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', '2026-11-25', 80),
  ('51000000-0000-0000-0000-000000000103', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', '2026-11-25', 80),
  ('51000000-0000-0000-0000-000000000104', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', '2026-11-25', 80),
  ('51000000-0000-0000-0000-000000000105', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', '2026-11-24', 80),
  ('51000000-0000-0000-0000-000000000106', '51000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', '2026-11-25', 80);

INSERT INTO public.transactions (id, business_id, sale_id, product_id, quantity, price_usd, price_ves, exchange_rate, user_id, date, line_number)
VALUES
  ('51000000-0000-0000-0000-000000000501', '51000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000101', '51000000-0000-0000-0000-000000000011', 1, 89, 7120, 80, 'a0000000-0000-0000-0000-000000000002', '2026-11-25', 1),
  ('51000000-0000-0000-0000-000000000502', '51000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000102', '51000000-0000-0000-0000-000000000011', 1, 50, 4000, 80, 'a0000000-0000-0000-0000-000000000002', '2026-11-25', 1),
  ('51000000-0000-0000-0000-000000000503', '51000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000103', '51000000-0000-0000-0000-000000000011', 1, 60, 4800, 80, 'a0000000-0000-0000-0000-000000000002', '2026-11-25', 1),
  ('51000000-0000-0000-0000-000000000504', '51000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000104', '51000000-0000-0000-0000-000000000011', 1, 40, 3200, 80, 'a0000000-0000-0000-0000-000000000002', '2026-11-25', 1),
  ('51000000-0000-0000-0000-000000000505', '51000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000105', '51000000-0000-0000-0000-000000000011', 1, 70, 5600, 80, 'a0000000-0000-0000-0000-000000000002', '2026-11-24', 1),
  ('51000000-0000-0000-0000-000000000506', '51000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000106', '51000000-0000-0000-0000-000000000012', 1, 50, 4000, 80, 'a0000000-0000-0000-0000-000000000001', '2026-11-25', 1);

INSERT INTO public.cashea_deposits (
  id, business_id, deposit_date, received_ves, expected_net_usd, original_net_usd,
  report_adjustments, adjustment_note, report_business_id, created_by
)
VALUES
  (
    '51000000-0000-0000-0000-000000000401',
    '51000000-0000-0000-0000-000000000001',
    '2026-11-26',
    2100,
    27.52,
    26.52,
    '{"iva_withheld": 1}'::jsonb,
    'Ajuste aprobado',
    '51000000-0000-0000-0000-000000000002',
    'a0000000-0000-0000-0000-000000000001'
  ),
  (
    '51000000-0000-0000-0000-000000000402',
    '51000000-0000-0000-0000-000000000001',
    '2026-11-25',
    2000,
    26.52,
    NULL,
    NULL,
    NULL,
    NULL,
    'a0000000-0000-0000-0000-000000000001'
  );

UPDATE public.cashea_deposits
SET reverted_at = '2026-11-26T14:00:00Z',
    reverted_by = 'a0000000-0000-0000-0000-000000000001',
    revert_note = 'Monto revisado'
WHERE id = '51000000-0000-0000-0000-000000000402';

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd,
  service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd,
  status, deposit_id, collected_at, voided_at, voided_by, void_reason, void_note,
  created_by, created_at, void_exchange_rate
)
VALUES
  -- Pending with initial coupon: $53.40 financed + $4.00 initial coupon = $57.40 receivable, $2.14 advance discount, $51.20 net
  (
    '51000000-0000-0000-0000-000000000201',
    '51000000-0000-0000-0000-000000000001',
    '51000000-0000-0000-0000-000000000101',
    '2026-11-25', 80, 'ORD-PEND-COUPON', 'FAC-101',
    89, 31.60, 53.40, 10, 4,
    4, 4, 16, 2, 51.20,
    'pending', NULL, NULL, NULL, NULL, NULL, NULL,
    'a0000000-0000-0000-0000-000000000002', '2026-11-25T15:00:00Z', NULL
  ),
  -- Collected order with deposit from another business report
  (
    '51000000-0000-0000-0000-000000000202',
    '51000000-0000-0000-0000-000000000001',
    '51000000-0000-0000-0000-000000000102',
    '2026-11-25', 80, 'ORD-COLLECTED', 'FAC-102',
    50, 20, 30, 0, 0,
    4, 4, 16, 2, 26.52,
    'collected', '51000000-0000-0000-0000-000000000401', '2026-11-26T15:00:00Z', NULL, NULL, NULL, NULL,
    'a0000000-0000-0000-0000-000000000002', '2026-11-25T15:00:00Z', NULL
  ),
  -- Voided by customer_return on same day
  (
    '51000000-0000-0000-0000-000000000203',
    '51000000-0000-0000-0000-000000000001',
    '51000000-0000-0000-0000-000000000103',
    '2026-11-25', 80, 'ORD-VOID-RET', 'FAC-103',
    60, 24, 36, 0, 0,
    4, 4, 16, 2, 31.83,
    'voided', NULL, NULL, '2026-11-25T18:00:00Z', 'a0000000-0000-0000-0000-000000000001', 'customer_return', 'Devuelto mismo día',
    'a0000000-0000-0000-0000-000000000002', '2026-11-25T14:00:00Z', 80
  ),
  -- Voided by registration_error (must be ignored outside Cashea!)
  (
    '51000000-0000-0000-0000-000000000204',
    '51000000-0000-0000-0000-000000000001',
    '51000000-0000-0000-0000-000000000104',
    '2026-11-25', 80, 'ORD-VOID-ERR', 'FAC-104',
    40, 16, 24, 0, 0,
    4, 4, 16, 2, 21.21,
    'voided', NULL, NULL, '2026-11-25T19:00:00Z', 'a0000000-0000-0000-0000-000000000001', 'registration_error', 'No era Cashea',
    'a0000000-0000-0000-0000-000000000002', '2026-11-25T13:00:00Z', NULL
  ),
  -- Prior-day sale voided by customer_return on 2026-11-25
  (
    '51000000-0000-0000-0000-000000000205',
    '51000000-0000-0000-0000-000000000001',
    '51000000-0000-0000-0000-000000000105',
    '2026-11-24', 80, 'ORD-PREV-VOID-RET', 'FAC-105',
    70, 28, 42, 0, 0,
    4, 4, 16, 2, 37.13,
    'voided', NULL, NULL, '2026-11-25T16:00:00Z', 'a0000000-0000-0000-0000-000000000001', 'customer_return', 'Devuelto al día siguiente',
    'a0000000-0000-0000-0000-000000000002', '2026-11-24T15:00:00Z', 80
  ),
  -- Store B pending order (cross-business isolation)
  (
    '51000000-0000-0000-0000-000000000206',
    '51000000-0000-0000-0000-000000000002',
    '51000000-0000-0000-0000-000000000106',
    '2026-11-25', 80, 'ORD-STORE-B', 'FAC-206',
    50, 20, 30, 0, 0,
    4, 4, 16, 2, 26.52,
    'pending', NULL, NULL, NULL, NULL, NULL, NULL,
    'a0000000-0000-0000-0000-000000000001', '2026-11-25T15:00:00Z', NULL
  );

INSERT INTO public.cashea_order_adjustments (
  id, business_id, order_id,
  previous_order_number, new_order_number,
  previous_invoice_number, new_invoice_number,
  previous_total_usd, new_total_usd,
  previous_paid_today_usd, new_paid_today_usd,
  previous_financed_usd, new_financed_usd,
  note, created_by, created_at
)
VALUES
  (
    '51000000-0000-0000-0000-000000000601',
    '51000000-0000-0000-0000-000000000001',
    '51000000-0000-0000-0000-000000000202',
    'ORD-OLD', 'ORD-COLLECTED', 'FAC-000', 'FAC-102',
    50, 50, 20, 20, 30, 30,
    'Corrección de número', 'a0000000-0000-0000-0000-000000000001', '2026-11-25T16:00:00Z'
  );

INSERT INTO public.cashea_order_deposit_reversals (business_id, order_id, deposit_id, collected_at)
VALUES (
  '51000000-0000-0000-0000-000000000001',
  '51000000-0000-0000-0000-000000000202',
  '51000000-0000-0000-0000-000000000402',
  '2026-11-25T20:00:00Z'
);

SELECT set_config('app.suppress_log_entry', 'false', true);

-- 1. Privilege checks
SELECT ok(
  NOT has_table_privilege('anon', 'api.cashea_orders', 'SELECT')
    AND NOT has_table_privilege('anon', 'api.cashea_commercial_orders', 'SELECT')
    AND NOT has_table_privilege('anon', 'cashea.orders', 'SELECT')
    AND NOT has_table_privilege('anon', 'cashea.commercial_orders', 'SELECT'),
  'anon no puede leer vistas api ni internas de Cashea'
);

SELECT ok(
  NOT has_function_privilege('anon', 'api.get_cashea_order_detail(uuid,uuid)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'api.get_cashea_orders_for_cash_close(uuid,date,timestamptz)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'api.get_cashea_receivable_summary(uuid,date,date)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'api.get_cashea_collection_status(uuid,date,date)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'api.get_cashea_settings(uuid)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'api.update_cashea_settings(uuid,numeric,numeric,boolean,numeric,numeric)', 'EXECUTE'),
  'anon no puede ejecutar RPCs api de Cashea'
);

SELECT ok(
  NOT has_function_privilege('authenticated', 'cashea.pending_rate_groups(uuid,date,date,uuid[])', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'cashea.pending_rate_groups(uuid,date,date,uuid[])', 'EXECUTE'),
  'cashea.pending_rate_groups queda restringida a funciones internas sin acceso directo desde authenticated/anon'
);

-- 2. Employee operational reads on Store A
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT results_eq(
  $$
    SELECT order_number, status::text, financed_usd, initial_coupon_usd, receivable_usd, advance_discount_usd, expected_net_usd, report_business_name
    FROM api.cashea_orders
    WHERE business_id = '51000000-0000-0000-0000-000000000001'
    ORDER BY sale_date DESC, created_at DESC, id DESC
  $$,
  $$
    VALUES
      ('ORD-COLLECTED'::text, 'collected'::text, 30::numeric(12,2), 0::numeric(12,2), 30::numeric(12,2), 1.20::numeric(12,2), 26.52::numeric(12,2), NULL::text),
      ('ORD-PEND-COUPON'::text, 'pending'::text, 53.40::numeric(12,2), 4::numeric(12,2), 57.40::numeric(12,2), 2.14::numeric(12,2), 51.20::numeric(12,2), NULL::text),
      ('ORD-VOID-RET'::text, 'voided'::text, 36::numeric(12,2), 0::numeric(12,2), 36::numeric(12,2), 1.44::numeric(12,2), 31.83::numeric(12,2), NULL::text),
      ('ORD-VOID-ERR'::text, 'voided'::text, 24::numeric(12,2), 0::numeric(12,2), 24::numeric(12,2), 0.96::numeric(12,2), 21.21::numeric(12,2), NULL::text),
      ('ORD-PREV-VOID-RET'::text, 'voided'::text, 42::numeric(12,2), 0::numeric(12,2), 42::numeric(12,2), 1.68::numeric(12,2), 37.13::numeric(12,2), NULL::text)
  $$,
  'api.cashea_orders devuelve órdenes con orden estable, Cuenta por cobrar = $57.40, sin comisión de adelanto sobre cupón y sin filtrar nombre de negocio ajeno'
);

SELECT is_empty(
  $$ SELECT id FROM api.cashea_orders WHERE business_id = '51000000-0000-0000-0000-000000000002' $$,
  'api.cashea_orders no expone órdenes de otro negocio'
);

-- 3. Commercial context visibility (keeps pending, collected, customer_return; excludes registration_error)
SELECT results_eq(
  $$
    SELECT order_number, status::text, void_reason::text, financed_usd, initial_coupon_usd, receivable_usd
    FROM api.cashea_commercial_orders
    WHERE business_id = '51000000-0000-0000-0000-000000000001'
    ORDER BY sale_date DESC, created_at DESC, id DESC
  $$,
  $$
    VALUES
      ('ORD-COLLECTED'::text, 'collected'::text, NULL::text, 30::numeric(12,2), 0::numeric(12,2), 30::numeric(12,2)),
      ('ORD-PEND-COUPON'::text, 'pending'::text, NULL::text, 53.40::numeric(12,2), 4::numeric(12,2), 57.40::numeric(12,2)),
      ('ORD-VOID-RET'::text, 'voided'::text, 'customer_return'::text, 36::numeric(12,2), 0::numeric(12,2), 36::numeric(12,2)),
      ('ORD-PREV-VOID-RET'::text, 'voided'::text, 'customer_return'::text, 42::numeric(12,2), 0::numeric(12,2), 42::numeric(12,2))
  $$,
  'api.cashea_commercial_orders conserva Pendientes, Cobradas y Devolución del cliente e ignora Error de registro'
);

SELECT is_empty(
  $$ SELECT id FROM api.cashea_commercial_orders WHERE business_id = '51000000-0000-0000-0000-000000000002' $$,
  'api.cashea_commercial_orders aísla por negocio'
);

SELECT results_eq(
  $$
    SELECT sale_id::text, cashea_order_number, cashea_order_status::text, cashea_order_void_reason::text
    FROM api.sales
    WHERE business_id = '51000000-0000-0000-0000-000000000001'
      AND date = '2026-11-25'
    ORDER BY sale_id
  $$,
  $$
    VALUES
      ('51000000-0000-0000-0000-000000000101', 'ORD-PEND-COUPON'::text, 'pending'::text, NULL::text),
      ('51000000-0000-0000-0000-000000000102', 'ORD-COLLECTED'::text, 'collected'::text, NULL::text),
      ('51000000-0000-0000-0000-000000000103', 'ORD-VOID-RET'::text, 'voided'::text, 'customer_return'::text),
      ('51000000-0000-0000-0000-000000000104', NULL::text, NULL::text, NULL::text)
  $$,
  'api.sales consume el contexto comercial Cashea e ignora la orden anulada por Error de registro'
);

SELECT results_eq(
  $$
    SELECT cashea_receivable_usd, cashea_voided_return_usd
    FROM api.get_sales_summary('51000000-0000-0000-0000-000000000001', '2026-11-25', '2026-11-25')
  $$,
  $$ VALUES (123.40::numeric, 78::numeric) $$,
  'api.get_sales_summary incluye $57.40 + $30 + $36 en Por cobrar Cashea y $36 + $42 en anulaciones por devolución, excluyendo Error de registro'
);

-- 4. Order detail RPC
SELECT results_eq(
  $$
    SELECT
      order_number,
      receivable_usd,
      deposit->>'report_business_id',
      deposit->'report_business',
      deposit->'operator'->>'fullname',
      jsonb_array_length(adjustments),
      adjustments->0->>'note',
      jsonb_array_length(deposit_reversals),
      deposit_reversals->0->'deposit'->>'revert_note'
    FROM api.get_cashea_order_detail(
      '51000000-0000-0000-0000-000000000001',
      '51000000-0000-0000-0000-000000000202'
    )
  $$,
  $$
    VALUES (
      'ORD-COLLECTED'::text,
      30::numeric(12,2),
      '51000000-0000-0000-0000-000000000002'::text,
      'null'::jsonb,
      'Maria Admin'::text,
      1,
      'Corrección de número'::text,
      1,
      'Monto revisado'::text
    )
  $$,
  'api.get_cashea_order_detail devuelve auditoría de depósito, ajustes y reversiones ocultando nombre de tienda no autorizada'
);

SELECT is_empty(
  $$
    SELECT id FROM api.get_cashea_order_detail(
      '51000000-0000-0000-0000-000000000001',
      '51000000-0000-0000-0000-000000000206'
    )
  $$,
  'api.get_cashea_order_detail no devuelve una orden de otro negocio bajo el negocio activo'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.get_cashea_order_detail(
      '51000000-0000-0000-0000-000000000002',
      '51000000-0000-0000-0000-000000000206'
    )
  $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'api.get_cashea_order_detail rechaza acceso cruzado a otro negocio'
);

-- 5. Cash close orders RPC
SELECT results_eq(
  $$
    SELECT order_number, receivable_usd, jsonb_array_length(sale_lines)
    FROM api.get_cashea_orders_for_cash_close('51000000-0000-0000-0000-000000000001', '2026-11-25')
  $$,
  $$
    VALUES
      ('ORD-COLLECTED'::text, 30::numeric(12,2), 1),
      ('ORD-PEND-COUPON'::text, 57.40::numeric(12,2), 1),
      ('ORD-VOID-RET'::text, 36::numeric(12,2), 1),
      ('ORD-PREV-VOID-RET'::text, 42::numeric(12,2), 1)
  $$,
  'api.get_cashea_orders_for_cash_close devuelve las órdenes del día más anulaciones por devolución de días previos e ignora Error de registro'
);

SELECT results_eq(
  $$
    SELECT order_number
    FROM api.get_cashea_orders_for_cash_close(
      '51000000-0000-0000-0000-000000000001',
      '2026-11-25',
      '2026-11-25T17:00:00Z'::timestamptz
    )
  $$,
  $$
    VALUES
      ('ORD-COLLECTED'::text),
      ('ORD-PEND-COUPON'::text),
      ('ORD-VOID-RET'::text),
      ('ORD-VOID-ERR'::text),
      ('ORD-PREV-VOID-RET'::text)
  $$,
  'api.get_cashea_orders_for_cash_close respeta el corte closedAt para órdenes anuladas después del cierre'
);

SELECT throws_ok(
  $$ SELECT * FROM api.get_cashea_orders_for_cash_close('51000000-0000-0000-0000-000000000002', '2026-11-25') $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'api.get_cashea_orders_for_cash_close rechaza acceso a negocio sin autorización'
);

-- 6. Receivable summary & collection status RPCs
SELECT results_eq(
  $$
    SELECT
      financed_usd,
      initial_coupon_usd,
      receivable_usd,
      advance_discount_usd,
      service_fee_usd,
      iva_usd,
      islr_usd,
      expected_net_usd,
      orders_count,
      oldest_sale_date
    FROM api.get_cashea_receivable_summary('51000000-0000-0000-0000-000000000001')
  $$,
  $$
    VALUES (
      53.40::numeric,
      4::numeric,
      57.40::numeric,
      2.14::numeric,
      3.56::numeric,
      0.57::numeric,
      0.07::numeric,
      51.20::numeric,
      1,
      '2026-11-25'::date
    )
  $$,
  'api.get_cashea_receivable_summary separa $53.40 financiados y $4 de cupón, suma $57.40 por cobrar, excluye cupón del adelanto y excluye cobradas/anuladas'
);

SELECT results_eq(
  $$
    SELECT orders_count, financed_usd, initial_coupon_usd, receivable_usd
    FROM api.get_cashea_receivable_summary('51000000-0000-0000-0000-000000000001', '2026-11-26', '2026-11-24')
  $$,
  $$ VALUES (1, 53.40::numeric, 4::numeric, 57.40::numeric) $$,
  'api.get_cashea_receivable_summary normaliza un rango de fechas invertido'
);

SELECT results_eq(
  $$
    SELECT orders_count, financed_usd, receivable_usd, oldest_sale_date
    FROM api.get_cashea_receivable_summary('51000000-0000-0000-0000-000000000001', '2026-11-20', '2026-11-24')
  $$,
  $$ VALUES (0, 0::numeric, 0::numeric, NULL::date) $$,
  'api.get_cashea_receivable_summary devuelve ceros fuera del rango con pendientes'
);

SELECT throws_ok(
  $$ SELECT * FROM api.get_cashea_receivable_summary('51000000-0000-0000-0000-000000000002') $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'api.get_cashea_receivable_summary rechaza acceso a negocio ajeno'
);

SELECT throws_ok(
  $$ SELECT * FROM api.get_cashea_receivable_summary('51000000-0000-0000-0000-000000000003') $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'api.get_cashea_receivable_summary rechaza negocio inactivo'
);

SELECT results_eq(
  $$ SELECT * FROM api.get_cashea_collection_status('51000000-0000-0000-0000-000000000001') $$,
  $$ VALUES ('2026-11-25'::date, 2, 1) $$,
  'api.get_cashea_collection_status cuenta solo órdenes pendientes y cobradas del negocio'
);

SELECT throws_ok(
  $$ SELECT * FROM api.get_cashea_collection_status('51000000-0000-0000-0000-000000000002') $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'api.get_cashea_collection_status rechaza acceso a negocio ajeno'
);

-- 7. Cashea settings permission boundaries (requires cashea.configure)
SELECT throws_ok(
  $$ SELECT * FROM api.get_cashea_settings('51000000-0000-0000-0000-000000000001') $$,
  'P0001', 'Solo un administrador puede consultar las tasas de Cashea',
  'El empleado sin permiso cashea.configure no consulta tasas por api.get_cashea_settings'
);

SELECT throws_ok(
  $$ SELECT * FROM api.get_cashea_settings('51000000-0000-0000-0000-000000000002') $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'api.get_cashea_settings rechaza acceso cruzado a otro negocio'
);

SELECT throws_ok(
  $$ SELECT * FROM api.get_cashea_settings('51000000-0000-0000-0000-000000000003') $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'api.get_cashea_settings rechaza negocio inactivo'
);

SELECT throws_ok(
  $$ SELECT * FROM api.update_cashea_settings('51000000-0000-0000-0000-000000000001', 5, 3, false, 16, 2) $$,
  'P0001', 'Solo un administrador puede cambiar las tasas de Cashea',
  'El empleado sin permiso cashea.configure no puede actualizar tasas por api.update_cashea_settings'
);

-- 8. Admin sees report_business_name and reads/updates Cashea settings without recalculating historical orders
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT results_eq(
  $$
    SELECT service_fee_pct, advance_fee_pct, iva_pct, islr_pct, updated_by
    FROM api.get_cashea_settings('51000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (4::numeric(5,2), 4::numeric(5,2), 16::numeric(5,2), 2::numeric(5,2), NULL::uuid) $$,
  'El administrador obtiene las tasas canónicas por defecto si el negocio aún no tiene fila en app_settings'
);

SELECT results_eq(
  $$
    SELECT report_business_name
    FROM api.cashea_orders
    WHERE id = '51000000-0000-0000-0000-000000000202'
  $$,
  $$ VALUES ('Cashea API Tienda B'::text) $$,
  'El administrador con acceso a ambas tiendas ve el nombre de la tienda origen del reporte en api.cashea_orders'
);

SELECT results_eq(
  $$
    SELECT deposit->'report_business'->>'name'
    FROM api.get_cashea_order_detail('51000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000202')
  $$,
  $$ VALUES ('Cashea API Tienda B'::text) $$,
  'El administrador ve el nombre de la tienda origen del reporte en api.get_cashea_order_detail'
);

SELECT results_eq(
  $$
    SELECT service_fee_pct, advance_fee_pct, iva_pct, islr_pct, recalculated_count
    FROM api.update_cashea_settings('51000000-0000-0000-0000-000000000001', 5, 3, false, 12, 1)
  $$,
  $$ VALUES (5::numeric, 3::numeric, 12::numeric, 1::numeric, 0) $$,
  'api.update_cashea_settings guarda las nuevas tasas y no recalcula ninguna orden cuando apply_to_pending es false'
);

SELECT results_eq(
  $$
    SELECT order_number, service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd
    FROM api.cashea_orders
    WHERE business_id = '51000000-0000-0000-0000-000000000001'
    ORDER BY order_number
  $$,
  $$
    VALUES
      ('ORD-COLLECTED'::text, 4::numeric(5,2), 4::numeric(5,2), 16::numeric(5,2), 2::numeric(5,2), 26.52::numeric(12,2)),
      ('ORD-PEND-COUPON'::text, 4::numeric(5,2), 4::numeric(5,2), 16::numeric(5,2), 2::numeric(5,2), 51.20::numeric(12,2)),
      ('ORD-PREV-VOID-RET'::text, 4::numeric(5,2), 4::numeric(5,2), 16::numeric(5,2), 2::numeric(5,2), 37.13::numeric(12,2)),
      ('ORD-VOID-ERR'::text, 4::numeric(5,2), 4::numeric(5,2), 16::numeric(5,2), 2::numeric(5,2), 21.21::numeric(12,2)),
      ('ORD-VOID-RET'::text, 4::numeric(5,2), 4::numeric(5,2), 16::numeric(5,2), 2::numeric(5,2), 31.83::numeric(12,2))
  $$,
  'Sin aplicar a pendientes ninguna orden histórica ni pendiente se recalcula'
);

SELECT results_eq(
  $$
    SELECT service_fee_pct, advance_fee_pct, iva_pct, islr_pct, recalculated_count
    FROM api.update_cashea_settings('51000000-0000-0000-0000-000000000001', 5, 3, true, 12, 1)
  $$,
  $$ VALUES (5::numeric, 3::numeric, 12::numeric, 1::numeric, 1) $$,
  'Al aplicar a pendientes se recalcula solo la orden pendiente del negocio activo'
);

SELECT results_eq(
  $$
    SELECT order_number, service_fee_pct, advance_fee_pct, iva_pct, islr_pct, advance_discount_usd, expected_net_usd
    FROM api.cashea_orders
    WHERE id IN (
      '51000000-0000-0000-0000-000000000201',
      '51000000-0000-0000-0000-000000000202',
      '51000000-0000-0000-0000-000000000203',
      '51000000-0000-0000-0000-000000000206'
    )
    ORDER BY order_number
  $$,
  $$
    VALUES
      ('ORD-COLLECTED'::text, 4::numeric(5,2), 4::numeric(5,2), 16::numeric(5,2), 2::numeric(5,2), 1.20::numeric(12,2), 26.52::numeric(12,2)),
      ('ORD-PEND-COUPON'::text, 5::numeric(5,2), 3::numeric(5,2), 12::numeric(5,2), 1::numeric(5,2), 1.60::numeric(12,2), 50.86::numeric(12,2)),
      ('ORD-STORE-B'::text, 4::numeric(5,2), 4::numeric(5,2), 16::numeric(5,2), 2::numeric(5,2), 1.20::numeric(12,2), 26.52::numeric(12,2)),
      ('ORD-VOID-RET'::text, 4::numeric(5,2), 4::numeric(5,2), 16::numeric(5,2), 2::numeric(5,2), 1.44::numeric(12,2), 31.83::numeric(12,2))
  $$,
  'Las órdenes históricas (Cobradas y Anuladas) y las de otro negocio permanecen intactas; la pendiente recalculada no cobra adelanto sobre el cupón'
);

SELECT results_eq(
  $$
    SELECT service_fee_pct, advance_fee_pct, iva_pct, islr_pct
    FROM api.get_cashea_settings('51000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (5::numeric(5,2), 3::numeric(5,2), 12::numeric(5,2), 1::numeric(5,2)) $$,
  'api.get_cashea_settings refleja las tasas guardadas del negocio'
);

SELECT results_eq(
  $$
    SELECT service_fee_pct, advance_fee_pct, iva_pct, islr_pct
    FROM api.get_cashea_settings('51000000-0000-0000-0000-000000000002')
  $$,
  $$ VALUES (4::numeric(5,2), 4::numeric(5,2), 16::numeric(5,2), 2::numeric(5,2)) $$,
  'Cambiar las tasas en Tienda A no altera las tasas de Tienda B'
);

SELECT throws_ok(
  $$ SELECT * FROM api.update_cashea_settings('51000000-0000-0000-0000-000000000001', 101, 4) $$,
  'P0001', 'Las tasas de Cashea deben estar entre 0 y 100',
  'api.update_cashea_settings rechaza porcentajes fuera de rango'
);

SELECT throws_ok(
  $$ SELECT * FROM api.update_cashea_settings('51000000-0000-0000-0000-000000000001', 4.125, 4) $$,
  'P0001', 'Las tasas de Cashea admiten como máximo dos decimales',
  'api.update_cashea_settings rechaza más de dos decimales'
);

-- 9. Revoked access / deactivated account rejection
RESET ROLE;
UPDATE public.users SET is_active = false WHERE id = 'a0000000-0000-0000-0000-000000000002';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT is_empty(
  $$ SELECT id FROM api.cashea_orders WHERE business_id = '51000000-0000-0000-0000-000000000001' $$,
  'Una cuenta desactivada no ve filas en api.cashea_orders'
);

SELECT is_empty(
  $$ SELECT id FROM api.cashea_commercial_orders WHERE business_id = '51000000-0000-0000-0000-000000000001' $$,
  'Una cuenta desactivada no ve filas en api.cashea_commercial_orders'
);

SELECT throws_ok(
  $$ SELECT * FROM api.get_cashea_receivable_summary('51000000-0000-0000-0000-000000000001') $$,
  'P0001', 'Rol sin permisos operativos',
  'Una cuenta desactivada es rechazada en api.get_cashea_receivable_summary'
);

SELECT throws_ok(
  $$ SELECT * FROM api.get_cashea_settings('51000000-0000-0000-0000-000000000001') $$,
  'P0001', 'Rol sin permisos operativos',
  'Una cuenta desactivada es rechazada en api.get_cashea_settings'
);

SELECT * FROM finish();
ROLLBACK;
