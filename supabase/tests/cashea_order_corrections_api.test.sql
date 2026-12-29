-- ==========================================================================
-- TEST SUITE: cashea_order_corrections_api
-- Issue #154: api.adjust_cashea_order, api.void_cashea_order, full audit
-- history, idempotency, surcharge preservation, registration_error vs
-- customer_return re-attach eligibility, and cross-module verification.
-- ==========================================================================

BEGIN;

SELECT plan(54);

SELECT set_config('test.today', ((now() AT TIME ZONE 'America/Caracas')::date)::text, true);
SELECT set_config('app.suppress_log_entry', 'true', true);

INSERT INTO public.businesses (id, name, slug, is_active)
VALUES
  ('54000000-0000-0000-0000-000000000001', 'Cashea Corr A', 'cashea-corr-a', true),
  ('54000000-0000-0000-0000-000000000002', 'Cashea Corr B', 'cashea-corr-b', true),
  ('54000000-0000-0000-0000-000000000003', 'Cashea Corr Off', 'cashea-corr-off', false);

INSERT INTO public.user_business_access (user_id, business_id)
VALUES
  ('a0000000-0000-0000-0000-000000000002', '54000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000004', '54000000-0000-0000-0000-000000000002');

INSERT INTO public.exchange_rates (business_id, rate, source, updated_by)
VALUES
  ('54000000-0000-0000-0000-000000000001', 45, 'manual', 'a0000000-0000-0000-0000-000000000001'),
  ('54000000-0000-0000-0000-000000000002', 40, 'manual', 'a0000000-0000-0000-0000-000000000001');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('54000000-0000-0000-0000-000000000011', '54000000-0000-0000-0000-000000000001', 'CORR-89', 'Par 89 USD', 50, 89, true),
  ('54000000-0000-0000-0000-000000000012', '54000000-0000-0000-0000-000000000001', 'CORR-60', 'Par 60 USD', 50, 60, true),
  ('54000000-0000-0000-0000-000000000013', '54000000-0000-0000-0000-000000000002', 'CORR-B', 'Par Store B', 20, 50, true);

-- Past CLOSED day (today - 1): $100 sale with Pending order + saved cash close
INSERT INTO public.sales (id, business_id, user_id, date, time, created_at, exchange_rate)
VALUES (
  '54000000-0000-0000-0000-000000000101',
  '54000000-0000-0000-0000-000000000001',
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 1,
  time '15:00:00',
  ((current_setting('test.today')::date - 1)::timestamp + time '15:00:00') AT TIME ZONE 'America/Caracas',
  40
);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, total_ves, exchange_rate, user_id, date, line_number)
VALUES (
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-0000-0000-000000000101',
  '54000000-0000-0000-0000-000000000012',
  1, 60, 2400, 2400, 40,
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 1,
  1
);

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, iva_pct, islr_pct,
  expected_net_usd, status, created_by, created_at
) VALUES (
  '54000000-0000-0000-0000-000000000301',
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-0000-0000-000000000101',
  current_setting('test.today')::date - 1,
  40, 'PAST-CLOSED-TYPO', 'FAC-P1',
  60, 24, 36, 4, 4, 16, 2,
  cashea.expected_net(60, 36, 4, 4, 16, 2, 0),
  'pending',
  'a0000000-0000-0000-0000-000000000002',
  ((current_setting('test.today')::date - 1)::timestamp + time '15:00:00') AT TIME ZONE 'America/Caracas'
);

INSERT INTO public.cash_closes (
  business_id, date, total_usd, total_ves, exchange_rate,
  cashea_receivable_usd, cashea_receivable_ves, closed_by, closed_at
) VALUES (
  '54000000-0000-0000-0000-000000000001',
  current_setting('test.today')::date - 1,
  24, 960, 40,
  36, 1440,
  'a0000000-0000-0000-0000-000000000001',
  ((current_setting('test.today')::date - 1)::timestamp + time '19:00:00') AT TIME ZONE 'America/Caracas'
);

CREATE TEMP TABLE saved_past_close ON COMMIT DROP AS
SELECT * FROM public.cash_closes
WHERE business_id = '54000000-0000-0000-0000-000000000001'
  AND date = current_setting('test.today')::date - 1;
GRANT SELECT ON saved_past_close TO authenticated;

-- Past UNCLOSED day (today - 2): $60 sale with Pending order (tests unclosed days)
INSERT INTO public.sales (id, business_id, user_id, date, time, created_at, exchange_rate)
VALUES (
  '54000000-0000-0000-0000-000000000102',
  '54000000-0000-0000-0000-000000000001',
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 2,
  time '11:00:00',
  ((current_setting('test.today')::date - 2)::timestamp + time '11:00:00') AT TIME ZONE 'America/Caracas',
  40
);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, total_ves, exchange_rate, user_id, date, line_number)
VALUES (
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-0000-0000-000000000102',
  '54000000-0000-0000-0000-000000000012',
  1, 60, 2400, 2400, 40,
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 2,
  1
);

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, iva_pct, islr_pct,
  expected_net_usd, status, created_by
) VALUES (
  '54000000-0000-0000-0000-000000000302',
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-0000-0000-000000000102',
  current_setting('test.today')::date - 2,
  40, 'PAST-UNCLOSED', 'FAC-P2',
  60, 24, 36, 4, 4, 16, 2,
  cashea.expected_net(60, 36, 4, 4, 16, 2, 0),
  'pending',
  'a0000000-0000-0000-0000-000000000002'
);

-- Past UNCLOSED day (today - 3): legacy non-attached $89 sale / $90 order (tests non-monetary edit preserves legacy math)
INSERT INTO public.sales (id, business_id, user_id, date, time, created_at, exchange_rate)
VALUES (
  '54000000-0000-0000-0000-000000000103',
  '54000000-0000-0000-0000-000000000001',
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 3,
  time '12:00:00',
  ((current_setting('test.today')::date - 3)::timestamp + time '12:00:00') AT TIME ZONE 'America/Caracas',
  40
);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, total_ves, exchange_rate, user_id, date, line_number)
VALUES (
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-0000-0000-000000000103',
  '54000000-0000-0000-0000-000000000011',
  1, 89, 3560, 3560, 40,
  'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 3,
  1
);

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, iva_pct, islr_pct,
  expected_net_usd, status, created_by, created_at
) VALUES (
  '54000000-0000-0000-0000-000000000303',
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-0000-0000-000000000103',
  current_setting('test.today')::date - 3,
  40, 'LEGACY-TYPO', 'FAC-LEG-0',
  90, 36, 54, 4, 4, 16, 2,
  cashea.expected_net(90, 54, 4, 4, 16, 2, 0),
  'pending',
  'a0000000-0000-0000-0000-000000000002',
  ((current_setting('test.today')::date - 3)::timestamp + time '12:00:00') AT TIME ZONE 'America/Caracas'
);

-- Store B sale + order for isolation tests
INSERT INTO public.sales (id, business_id, user_id, date, exchange_rate)
VALUES (
  '54000000-0000-0000-0000-000000000201',
  '54000000-0000-0000-0000-000000000002',
  'a0000000-0000-0000-0000-000000000004',
  current_setting('test.today')::date,
  40
);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, total_ves, exchange_rate, user_id, date, line_number)
VALUES (
  '54000000-0000-0000-0000-000000000002',
  '54000000-0000-0000-0000-000000000201',
  '54000000-0000-0000-0000-000000000013',
  1, 50, 2000, 2000, 40,
  'a0000000-0000-0000-0000-000000000004',
  current_setting('test.today')::date,
  1
);

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, iva_pct, islr_pct,
  expected_net_usd, status, created_by
) VALUES (
  '54000000-0000-0000-0000-000000000399',
  '54000000-0000-0000-0000-000000000002',
  '54000000-0000-0000-0000-000000000201',
  current_setting('test.today')::date,
  40, 'STORE-B-ORD', 'FAC-B1',
  50, 20, 30, 4, 4, 16, 2,
  cashea.expected_net(50, 30, 4, 4, 16, 2, 0),
  'pending',
  'a0000000-0000-0000-0000-000000000004'
);

SELECT set_config('app.suppress_log_entry', 'false', true);

-- 1-2. Privileges & schema boundaries
SELECT ok(
  NOT has_function_privilege('anon', 'api.adjust_cashea_order(uuid,uuid,uuid,jsonb,text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'api.void_cashea_order(uuid,uuid,uuid,public.cashea_void_reason,text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'cashea.adjust_order(uuid,uuid,uuid,jsonb,text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'cashea.void_order(uuid,uuid,uuid,public.cashea_void_reason,text)', 'EXECUTE'),
  'anon no puede ejecutar api/cashea adjust ni void'
);

SELECT ok(
  NOT has_table_privilege('authenticated', 'cashea.order_adjust_requests', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'cashea.order_adjust_requests', 'INSERT')
    AND NOT has_table_privilege('authenticated', 'cashea.order_void_requests', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'cashea.order_void_requests', 'INSERT')
    AND NOT has_function_privilege('authenticated', 'cashea.adjust_order_receipt(uuid,uuid,uuid)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'cashea.void_order_receipt(uuid,uuid)', 'EXECUTE'),
  'authenticated no tiene acceso directo a tablas de idempotencia ni helpers de recibos'
);

-- 3. Employee creates Cashea sale today ($89 products + $1 surcharge = $90 at rate 40)
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

CREATE TEMP TABLE surcharge_sale_receipt ON COMMIT DROP AS
SELECT *
FROM api.confirm_cashea_sale(
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-4000-8000-000000000001',
  '[{"product_id":"54000000-0000-0000-0000-000000000011","quantity":1,"price_usd":89}]'::jsonb,
  40,
  '{"order_number":"154-SURCH-TYPO","invoice_number":"F-154-0","total_usd":90,"paid_today_usd":36,"financed_usd":54}'::jsonb,
  1
);

SELECT set_config('test.surcharge_sale_id', (SELECT sale_id::text FROM surcharge_sale_receipt), true);
SELECT set_config('test.surcharge_order_id', (SELECT cashea_order->>'id' FROM surcharge_sale_receipt), true);

-- Employee creates a second Cashea sale today ($60 products, $0 surcharge) for registration_error void + reattach
CREATE TEMP TABLE void_err_sale_receipt ON COMMIT DROP AS
SELECT *
FROM api.confirm_cashea_sale(
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-4000-8000-000000000002',
  '[{"product_id":"54000000-0000-0000-0000-000000000012","quantity":1,"price_usd":60}]'::jsonb,
  40,
  '{"order_number":"154-VOID-ERR","invoice_number":"F-154-E","total_usd":60,"paid_today_usd":24,"financed_usd":36}'::jsonb,
  0
);

SELECT set_config('test.void_err_sale_id', (SELECT sale_id::text FROM void_err_sale_receipt), true);
SELECT set_config('test.void_err_order_id', (SELECT cashea_order->>'id' FROM void_err_sale_receipt), true);

-- Employee creates a third Cashea sale today ($60) for customer_return void (must stay linked & block reattach)
CREATE TEMP TABLE void_ret_sale_receipt ON COMMIT DROP AS
SELECT *
FROM api.confirm_cashea_sale(
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-4000-8000-000000000003',
  '[{"product_id":"54000000-0000-0000-0000-000000000012","quantity":1,"price_usd":60}]'::jsonb,
  40,
  '{"order_number":"154-VOID-RET","invoice_number":"F-154-R","total_usd":60,"paid_today_usd":24,"financed_usd":36}'::jsonb,
  0
);

SELECT set_config('test.void_ret_sale_id', (SELECT sale_id::text FROM void_ret_sale_receipt), true);
SELECT set_config('test.void_ret_order_id', (SELECT cashea_order->>'id' FROM void_ret_sale_receipt), true);

-- 4-5. Employee is rejected on api.adjust_cashea_order and api.void_cashea_order
SELECT throws_ok(
  $$
    SELECT * FROM api.adjust_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000010',
      current_setting('test.surcharge_order_id')::uuid,
      '{"order_number":"154-SURCH-OK","invoice_number":"F-154-1","total_usd":90,"paid_today_usd":30,"financed_usd":60}'::jsonb,
      'Intento empleado'
    )
  $$,
  'P0001', 'Solo un administrador puede ajustar una Orden Cashea',
  'El empleado no puede ajustar una Orden Cashea por api.adjust_cashea_order'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.void_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000011',
      current_setting('test.void_err_order_id')::uuid,
      'registration_error',
      'Intento empleado'
    )
  $$,
  'P0001', 'Solo un administrador puede anular una Orden Cashea',
  'El empleado no puede anular una Orden Cashea por api.void_cashea_order'
);

-- Switch to Admin
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

-- 6-7. Business isolation & disallowed fields
SELECT throws_ok(
  $$
    SELECT * FROM api.adjust_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000012',
      '54000000-0000-0000-0000-000000000399',
      '{"order_number":"STORE-B-NEW","invoice_number":"FAC-B2","total_usd":50,"paid_today_usd":25,"financed_usd":25}'::jsonb,
      'Orden de otro negocio'
    )
  $$,
  'P0001', 'Orden Cashea inexistente o perteneciente a otro negocio',
  'api.adjust_cashea_order rechaza una orden perteneciente a otro negocio'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.adjust_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000013',
      current_setting('test.surcharge_order_id')::uuid,
      '{"order_number":"154-SURCH-OK","invoice_number":"F-154-1","total_usd":90,"paid_today_usd":30,"financed_usd":60,"status":"collected"}'::jsonb,
      'Campo no admitido'
    )
  $$,
  'P0001', 'La Orden Cashea contiene campos no admitidos',
  'api.adjust_cashea_order rechaza campos no admitidos en p_cashea'
);

-- 8. Surcharge-aware receivable cap: $89 products + $1 surcharge = $90 allows financed = $90, rejects $90.01
SELECT throws_ok(
  $$
    SELECT * FROM api.adjust_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000014',
      current_setting('test.surcharge_order_id')::uuid,
      '{"order_number":"154-SURCH-CAP","invoice_number":"F-154-0","total_usd":90.01,"paid_today_usd":0,"financed_usd":90.01}'::jsonb,
      'Supera total con recargo'
    )
  $$,
  'P0001', 'El Monto financiado no puede superar el total de la Venta',
  'El tope por cobrar en ajuste rechaza superar products_total_usd + surcharge_usd ($90.01 > $90)'
);

-- 9-12. Admin adjusts surcharge-sale order to $89 total ($35 paid, $54 financed) -> sale stays $90 ($89 + $1 surcharge) with -$1 discrepancy!
CREATE TEMP TABLE adjust_surcharge_receipt ON COMMIT DROP AS
SELECT *
FROM api.adjust_cashea_order(
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-4000-8000-000000000020',
  current_setting('test.surcharge_order_id')::uuid,
  '{"order_number":" 154-SURCH-OK ","invoice_number":" F-154-1 ","total_usd":89,"paid_today_usd":35,"financed_usd":54}'::jsonb,
  '  Error de transcripción en el total de la orden  '
);

SELECT results_eq(
  $$
    SELECT
      order_number,
      invoice_number,
      total_usd,
      paid_today_usd,
      financed_usd,
      sale_total_usd,
      discrepancy_usd,
      has_pending_discrepancy,
      adjustment->>'previous_order_number',
      adjustment->>'new_order_number',
      (adjustment->>'previous_total_usd')::numeric,
      (adjustment->>'new_total_usd')::numeric,
      adjustment->'operator'->>'fullname',
      adjustment->>'note'
    FROM adjust_surcharge_receipt
  $$,
  $$
    VALUES (
      '154-SURCH-OK'::text,
      'F-154-1'::text,
      89.00::numeric,
      35.00::numeric,
      54.00::numeric,
      90.00::numeric,
      -1.00::numeric,
      true,
      '154-SURCH-TYPO'::text,
      '154-SURCH-OK'::text,
      90.00::numeric,
      89.00::numeric,
      'Maria Admin'::text,
      'Error de transcripción en el total de la orden'::text
    )
  $$,
  'api.adjust_cashea_order actualiza la orden, conserva valores previos, autor y nota, y marca discrepancia sin alterar la Venta'
);

-- Sale ($89 + $1 surcharge = $90), lines, and stock are intact (no double surcharge, no automatic sale rectification!)
SELECT results_eq(
  $$
    SELECT products_total_usd, surcharge_usd, total_usd, total_ves, cashea_order_total_usd, cashea_order_discrepancy_usd, has_cashea_discrepancy
    FROM api.sales
    WHERE sale_id = current_setting('test.surcharge_sale_id')::uuid
  $$,
  $$ VALUES (89.00::numeric, 1.00::numeric(12,2), 90.00::numeric, 3600.00::numeric, 89.00::numeric(12,2), -1.00::numeric(12,2), true) $$,
  'Ajustar la orden no rectifica la Venta ni vuelve a cobrar o retirar el recargo ($89 + $1 = $90)'
);

SELECT is(
  (SELECT stock FROM public.products WHERE id = '54000000-0000-0000-0000-000000000011'),
  48,
  'Ajustar la orden deja las existencias del producto intactas'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM public.inventory_movements
    WHERE business_id = '54000000-0000-0000-0000-000000000001'
      AND sale_id = current_setting('test.surcharge_sale_id')::uuid
  ),
  1,
  'Ajustar la orden no agrega ni altera movimientos en inventory_movements'
);

SELECT results_eq(
  $$
    SELECT
      has_adjustments,
      jsonb_array_length(adjustments),
      adjustments->0->>'previous_order_number',
      adjustments->0->>'new_order_number',
      (adjustments->0->>'previous_paid_today_usd')::numeric,
      (adjustments->0->>'new_paid_today_usd')::numeric,
      adjustments->0->'operator'->>'fullname',
      adjustments->0->>'note'
    FROM api.get_cashea_order_detail(
      '54000000-0000-0000-0000-000000000001',
      current_setting('test.surcharge_order_id')::uuid
    )
  $$,
  $$
    VALUES (
      true, 1,
      '154-SURCH-TYPO'::text, '154-SURCH-OK'::text,
      36.00::numeric, 35.00::numeric,
      'Maria Admin'::text, 'Error de transcripción en el total de la orden'::text
    )
  $$,
  'api.get_cashea_order_detail expone autor, momento, valores previos/nuevos y nota en el historial de ajustes'
);

-- 13-14. Today's summaries (Sales summary, Cash close summary, Dashboard) preserve $90 billed on the adjusted order (total today = 90 + 60 + 60 = 210, NOT 209!)
SELECT results_eq(
  $$
    SELECT total_usd, total_ves, cashea_receivable_usd, net_usd
    FROM api.get_sales_summary('54000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (210.00::numeric, 8400.00::numeric, 126.00::numeric, 84.00::numeric) $$,
  'api.get_sales_summary conserva Total facturado $210 ($90 + $60 + $60) tras ajustar la orden a $89'
);

SELECT results_eq(
  $$
    SELECT total_usd, total_ves, cashea_receivable_usd, net_usd
    FROM public.get_cash_close_summary('54000000-0000-0000-0000-000000000001', current_setting('test.today')::date)
  $$,
  $$ VALUES (210.00::numeric, 8400.00::numeric, 126.00::numeric, 84.00::numeric) $$,
  'get_cash_close_summary conserva Total facturado $210 y actualiza el desglose tras ajustar la orden'
);

SELECT results_eq(
  $$
    SELECT total_usd, paid_today_usd, financed_usd, preserves_sale_billed_total
    FROM api.get_cashea_orders_for_cash_close(
      '54000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date,
      NULL
    )
    WHERE id = current_setting('test.surcharge_order_id')::uuid
  $$,
  $$ VALUES (89.00::numeric, 35.00::numeric, 54.00::numeric, true) $$,
  'api.get_cashea_orders_for_cash_close en día abierto refleja el ajuste y marca preserves_sale_billed_total = true'
);

SELECT results_eq(
  $$
    SELECT total_billed_usd, total_produced_usd
    FROM public.get_dashboard_daily_metrics('54000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (210.00::numeric, 84.00::numeric) $$,
  'El Dashboard diario conserva Total facturado $210 y descuenta los $126 financiados'
);

SELECT results_eq(
  $$
    SELECT product_id, units, gross_usd
    FROM public.get_dashboard_top_products('54000000-0000-0000-0000-000000000001', 'today', 'gross_usd')
    WHERE product_id = '54000000-0000-0000-0000-000000000011'
  $$,
  $$ VALUES ('54000000-0000-0000-0000-000000000011'::uuid, 1::bigint, 89.00::numeric) $$,
  'El ranking de productos en Dashboard conserva $89 del producto sin alterarse al ajustar la Orden Cashea'
);

-- 15-17. Idempotent retry of api.adjust_cashea_order & conflict guard
SELECT results_eq(
  $$
    SELECT id, order_number, adjustment->>'id', adjustment->>'note'
    FROM api.adjust_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000020',
      current_setting('test.surcharge_order_id')::uuid,
      '{"order_number":"154-SURCH-OK","invoice_number":"F-154-1","total_usd":89,"paid_today_usd":35,"financed_usd":54}'::jsonb,
      'Error de transcripción en el total de la orden'
    )
  $$,
  $$ SELECT id, order_number, adjustment->>'id', adjustment->>'note' FROM adjust_surcharge_receipt $$,
  'Reintentar api.adjust_cashea_order con el mismo request_id y payload devuelve el mismo comprobante sin error'
);

SELECT is(
  (SELECT count(*)::integer FROM public.cashea_order_adjustments WHERE order_id = current_setting('test.surcharge_order_id')::uuid),
  1,
  'El reintento idempotente no duplica filas de auditoría en cashea_order_adjustments'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.adjust_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000020',
      current_setting('test.surcharge_order_id')::uuid,
      '{"order_number":"154-SURCH-OTRO","invoice_number":"F-154-1","total_usd":89,"paid_today_usd":35,"financed_usd":54}'::jsonb,
      'Otro payload con misma clave'
    )
  $$,
  'P0001', 'La clave de confirmación ya se usó con otro ajuste de Orden Cashea.',
  'Reutilizar request_id con otro payload en api.adjust_cashea_order se rechaza'
);

-- 18. Adjust back to $90 with full $90 financed ($0 initial) proves surcharge-inclusive cap ($90 allowed) and clears discrepancy
SELECT results_eq(
  $$
    SELECT total_usd, paid_today_usd, financed_usd, discrepancy_usd, has_pending_discrepancy
    FROM api.adjust_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000021',
      current_setting('test.surcharge_order_id')::uuid,
      '{"order_number":"154-SURCH-OK","invoice_number":"F-154-1","total_usd":90,"paid_today_usd":0,"financed_usd":90}'::jsonb,
      'Confirmado $90 financiados sobre Venta de $89 + $1 recargo'
    )
  $$,
  $$ VALUES (90.00::numeric, 0.00::numeric, 90.00::numeric, 0.00::numeric, false) $$,
  'Ajustar hasta el total con recargo ($90 financiados) se permite y limpia la discrepancia pendiente'
);

-- 19-21. Adjust Pending order on a PAST CLOSED day (after changing business settings!) preserves saved close & historical rates
SELECT * FROM api.update_cashea_settings('54000000-0000-0000-0000-000000000001', 10, 10, false, 16, 2);

SELECT results_eq(
  $$
    SELECT order_number, financed_usd, service_fee_pct, advance_fee_pct, expected_net_usd
    FROM api.adjust_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000022',
      '54000000-0000-0000-0000-000000000301',
      '{"order_number":"PAST-CLOSED-OK","invoice_number":"FAC-P1","total_usd":60,"paid_today_usd":20,"financed_usd":40}'::jsonb,
      'Corrección de fecha anterior cerrada'
    )
  $$,
  $$ VALUES ('PAST-CLOSED-OK'::text, 40.00::numeric, 4.00::numeric, 4.00::numeric, 35.67::numeric) $$,
  'Ajustar una orden Pendiente de una fecha anterior cerrada conserva sus tasas históricas y recalcula el neto esperado'
);

SELECT results_eq(
  $$
    SELECT to_jsonb(c) FROM public.cash_closes c
    WHERE business_id = '54000000-0000-0000-0000-000000000001'
      AND date = current_setting('test.today')::date - 1
  $$,
  $$ SELECT to_jsonb(c) FROM saved_past_close c $$,
  'Ajustar una orden de una fecha anterior cerrada deja el Cierre de caja guardado intacto'
);

-- Second post-close adjustment changing total_usd ($60 -> $55) to verify p_closed_at restores the ORIGINAL close-time state
SELECT * FROM api.adjust_cashea_order(
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-4000-8000-000000000024',
  '54000000-0000-0000-0000-000000000301',
  '{"order_number":"PAST-CLOSED-OK2","invoice_number":"FAC-P1B","total_usd":55,"paid_today_usd":15,"financed_usd":40}'::jsonb,
  'Segundo ajuste posterior al cierre'
);

SELECT results_eq(
  $$
    SELECT order_number, invoice_number, total_usd, paid_today_usd, financed_usd, preserves_sale_billed_total
    FROM api.get_cashea_orders_for_cash_close(
      '54000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 1,
      (SELECT closed_at FROM saved_past_close)
    )
    WHERE id = '54000000-0000-0000-0000-000000000301'
  $$,
  $$ VALUES ('PAST-CLOSED-TYPO'::text, 'FAC-P1'::text, 60.00::numeric, 24.00::numeric, 36.00::numeric, false) $$,
  'api.get_cashea_orders_for_cash_close con p_closed_at reconstruye los valores vigentes al cierre tras múltiples ajustes posteriores'
);

SELECT results_eq(
  $$
    SELECT order_number, invoice_number, total_usd, paid_today_usd, financed_usd, preserves_sale_billed_total
    FROM api.get_cashea_orders_for_cash_close(
      '54000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 1,
      NULL
    )
    WHERE id = '54000000-0000-0000-0000-000000000301'
  $$,
  $$ VALUES ('PAST-CLOSED-OK2'::text, 'FAC-P1B'::text, 55.00::numeric, 15.00::numeric, 40.00::numeric, true) $$,
  'api.get_cashea_orders_for_cash_close sin p_closed_at devuelve los valores actuales ajustados'
);

-- Non-monetary adjustment on legacy non-attached $89 sale / $90 order does NOT shift live totals
SELECT * FROM api.adjust_cashea_order(
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-4000-8000-000000000025',
  '54000000-0000-0000-0000-000000000303',
  '{"order_number":"LEGACY-OK","invoice_number":"FAC-LEG-1","total_usd":90,"paid_today_usd":36,"financed_usd":54}'::jsonb,
  'Solo corrección de número de orden y factura'
);

SELECT results_eq(
  $$
    SELECT
      s.total_usd,
      s.cashea_receivable_usd,
      s.net_usd,
      o.preserves_sale_billed_total
    FROM public.get_cash_close_summary('54000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 3) s
    CROSS JOIN api.get_cashea_orders_for_cash_close(
      '54000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date - 3,
      NULL
    ) o
    WHERE o.id = '54000000-0000-0000-0000-000000000303'
  $$,
  $$ VALUES (90.00::numeric, 54.00::numeric, 36.00::numeric, false) $$,
  'Un ajuste no monetario sobre una orden histórica no cambia preserves_sale_billed_total ni altera totales en vivo'
);

-- Adjust Pending order on PAST UNCLOSED day (today - 2): updates unclosed day receivable & produced, keeps $60 billed
SELECT * FROM api.adjust_cashea_order(
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-4000-8000-000000000023',
  '54000000-0000-0000-0000-000000000302',
  '{"order_number":"PAST-UNCLOSED","invoice_number":"FAC-P2","total_usd":55,"paid_today_usd":15,"financed_usd":40}'::jsonb,
  'Ajuste en día pasado sin cierre'
);

SELECT results_eq(
  $$
    SELECT total_usd, cashea_receivable_usd, net_usd
    FROM public.get_unclosed_cash_close_days('54000000-0000-0000-0000-000000000001')
    WHERE date = current_setting('test.today')::date - 2
  $$,
  $$ VALUES (60.00::numeric, 40.00::numeric, 20.00::numeric) $$,
  'Ajustar una orden en día pasado sin cierre refresca días pendientes ($40 por cobrar, $20 producido) sin cambiar los $60 facturados'
);

-- 22-30. Void by registration_error: no fictitious return, no compensation, retires commercial context, allows re-attach
CREATE TEMP TABLE void_err_receipt ON COMMIT DROP AS
SELECT *
FROM api.void_cashea_order(
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-4000-8000-000000000030',
  current_setting('test.void_err_order_id')::uuid,
  'registration_error',
  '  No era venta Cashea  '
);

SELECT results_eq(
  $$
    SELECT status, void_reason, void_note, void_exchange_rate, can_reattach
    FROM void_err_receipt
  $$,
  $$
    VALUES (
      'voided'::public.cashea_order_status,
      'registration_error'::public.cashea_void_reason,
      'No era venta Cashea'::text,
      NULL::numeric,
      true
    )
  $$,
  'api.void_cashea_order por Error de registro devuelve can_reattach = true y sin tasa de compensación'
);

SELECT is(
  (SELECT void_operator->>'fullname' FROM api.get_cashea_order_detail('54000000-0000-0000-0000-000000000001', current_setting('test.void_err_order_id')::uuid)),
  'Maria Admin'::text,
  'api.get_cashea_order_detail conserva el autor de la anulación en void_operator'
);

SELECT is(
  (SELECT count(*)::integer FROM public.returns WHERE business_id = '54000000-0000-0000-0000-000000000001'),
  0,
  'Anular por Error de registro no genera ninguna Devolución ficticia'
);

SELECT results_eq(
  $$
    SELECT
      (SELECT stock FROM public.products WHERE id = '54000000-0000-0000-0000-000000000012'),
      (
        SELECT count(*)::integer
        FROM public.inventory_movements
        WHERE business_id = '54000000-0000-0000-0000-000000000001'
          AND sale_id = current_setting('test.void_err_sale_id')::uuid
      )
  $$,
  $$ VALUES (46, 1) $$,
  'Anular por Error de registro deja intactas las existencias y los movimientos de inventario'
);

SELECT results_eq(
  $$
    SELECT orders_count, receivable_usd
    FROM api.get_cashea_receivable_summary(
      '54000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date,
      current_setting('test.today')::date
    )
  $$,
  $$ VALUES (2::integer, 126.00::numeric) $$,
  'api.get_cashea_receivable_summary excluye la orden anulada por Error de registro'
);

SELECT results_eq(
  $$
    SELECT orders_count, collected_count
    FROM api.get_cashea_collection_status(
      '54000000-0000-0000-0000-000000000001',
      current_setting('test.today')::date,
      current_setting('test.today')::date
    )
    WHERE sale_date = current_setting('test.today')::date
  $$,
  $$ VALUES (2::integer, 0::integer) $$,
  'api.get_cashea_collection_status excluye la orden anulada por Error de registro'
);

SELECT results_eq(
  $$
    SELECT sale_id, available_quantity
    FROM api.returnable_deliveries
    WHERE business_id = '54000000-0000-0000-0000-000000000001'
      AND sale_id = current_setting('test.void_err_sale_id')::uuid
  $$,
  $$ VALUES (current_setting('test.void_err_sale_id')::uuid, 1::integer) $$,
  'api.returnable_deliveries conserva la entrega disponible tras anular la Orden Cashea por Error de registro'
);

SELECT results_eq(
  $$
    SELECT total_usd, cashea_order_id, cashea_order_status, has_cashea_discrepancy
    FROM api.sales
    WHERE sale_id = current_setting('test.void_err_sale_id')::uuid
  $$,
  $$ VALUES (60.00::numeric, NULL::uuid, NULL::public.cashea_order_status, false) $$,
  'api.sales retira el indicador comercial Cashea tras anular por Error de registro y conserva la Venta intacta'
);

SELECT is(
  (
    SELECT cashea_order_id
    FROM api.get_product_history(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-0000-0000-000000000012',
      NULL, NULL, true
    )
    WHERE sale_id = current_setting('test.void_err_sale_id')::uuid
    LIMIT 1
  ),
  NULL::uuid,
  'api.get_product_history retira el vínculo Cashea de la salida tras anular por Error de registro'
);

SELECT is_empty(
  $$
    SELECT id FROM api.cashea_commercial_orders
    WHERE business_id = '54000000-0000-0000-0000-000000000001'
      AND id = current_setting('test.void_err_order_id')::uuid
  $$,
  'api.cashea_commercial_orders excluye la orden anulada por Error de registro'
);

-- Today has: surcharge sale ($90 billed, $90 financed), void_err sale ($60 billed, $0 financed), void_ret sale ($60 billed, $36 financed pending)
-- Combined today: total_usd = 210, cashea_receivable_usd = 126, cashea_voided_return_usd = 0, net_usd = 84
SELECT results_eq(
  $$
    SELECT total_usd, cashea_receivable_usd, cashea_voided_return_usd, net_usd
    FROM api.get_sales_summary('54000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (210.00::numeric, 126.00::numeric, 0.00::numeric, 84.00::numeric) $$,
  'Anular por Error de registro retira los $36 por cobrar sin generar compensación en Caja/Ventas'
);

-- Idempotent replay & conflict on api.void_cashea_order
SELECT results_eq(
  $$
    SELECT id, status, void_reason, can_reattach
    FROM api.void_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000030',
      current_setting('test.void_err_order_id')::uuid,
      'registration_error',
      'No era venta Cashea'
    )
  $$,
  $$ SELECT id, status, void_reason, can_reattach FROM void_err_receipt $$,
  'Reintentar api.void_cashea_order con la misma request_id y payload devuelve el comprobante sin error'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.void_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000030',
      current_setting('test.void_err_order_id')::uuid,
      'customer_return',
      'Motivo distinto con misma clave'
    )
  $$,
  'P0001', 'La clave de confirmación ya se usó con otra anulación de Orden Cashea.',
  'Reutilizar request_id con otro payload en api.void_cashea_order se rechaza'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.void_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000031',
      current_setting('test.void_err_order_id')::uuid,
      'registration_error',
      'Nueva solicitud sobre orden ya anulada'
    )
  $$,
  'P0001', 'La Orden Cashea ya está anulada',
  'Una nueva solicitud de anulación sobre una orden ya anulada se rechaza'
);

-- 31. Re-attach succeeds after registration_error (even reusing the same order_number)
SELECT lives_ok(
  $$
    SELECT * FROM api.attach_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000032',
      current_setting('test.void_err_sale_id')::uuid,
      '{"order_number":"154-VOID-ERR","invoice_number":"F-154-RE","total_usd":60,"paid_today_usd":30,"financed_usd":30}'::jsonb
    )
  $$,
  'Tras anular por Error de registro la Venta admite reasociar otra Orden Cashea incluso con el mismo número'
);

-- 32-37. Void by customer_return keeps commercial link, compensates at current rate (45), and blocks re-attach
CREATE TEMP TABLE void_ret_receipt ON COMMIT DROP AS
SELECT *
FROM api.void_cashea_order(
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-4000-8000-000000000040',
  current_setting('test.void_ret_order_id')::uuid,
  'customer_return',
  'Devolución registrada aparte'
);

SELECT results_eq(
  $$ SELECT status, void_reason, void_exchange_rate, can_reattach FROM void_ret_receipt $$,
  $$ VALUES ('voided'::public.cashea_order_status, 'customer_return'::public.cashea_void_reason, 45.0000::numeric, false) $$,
  'Anular por Devolución del cliente guarda tasa vigente (45) y devuelve can_reattach = false'
);

SELECT results_eq(
  $$
    SELECT cashea_order_id, cashea_order_status, cashea_order_void_reason
    FROM api.sales
    WHERE sale_id = current_setting('test.void_ret_sale_id')::uuid
  $$,
  $$ VALUES (current_setting('test.void_ret_order_id')::uuid, 'voided'::public.cashea_order_status, 'customer_return'::public.cashea_void_reason) $$,
  'api.sales conserva el vínculo comercial de una orden anulada por Devolución del cliente'
);

SELECT is(
  (
    SELECT cashea_order_id
    FROM api.get_product_history(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-0000-0000-000000000012',
      NULL, NULL, true
    )
    WHERE sale_id = current_setting('test.void_ret_sale_id')::uuid
    LIMIT 1
  ),
  current_setting('test.void_ret_order_id')::uuid,
  'api.get_product_history conserva el vínculo de una orden anulada por Devolución del cliente'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.attach_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000041',
      current_setting('test.void_ret_sale_id')::uuid,
      '{"order_number":"154-REATTACH-BLOCKED","invoice_number":"F-154-BLK","total_usd":60,"paid_today_usd":24,"financed_usd":36}'::jsonb
    )
  $$,
  'P0001', 'No se puede asociar una Orden Cashea a una venta cuya orden fue anulada por devolución del cliente',
  'Una anulación por Devolución del cliente queda fuera de la acción de reasociar'
);

-- Today summary now has: surcharge ($90 / $90 rec), reattached ($60 / $30 rec), void_ret ($60 / $36 rec + $36 voided at 45 = 1620 Bs.)
SELECT results_eq(
  $$
    SELECT total_usd, cashea_receivable_usd, cashea_voided_return_usd, cashea_voided_return_ves, net_usd
    FROM api.get_sales_summary('54000000-0000-0000-0000-000000000001')
  $$,
  $$ VALUES (210.00::numeric, 156.00::numeric, 36.00::numeric, 1620.00::numeric, 90.00::numeric) $$,
  'Devolución del cliente conserva Por cobrar ($156) y suma compensación a tasa vigente (36 USD / 1620 Bs.)'
);

-- 38-39. Collected order rejects both api.adjust_cashea_order and api.void_cashea_order
SELECT public.register_cashea_deposit(
  '54000000-0000-0000-0000-000000000001',
  ARRAY[current_setting('test.surcharge_order_id')::uuid],
  3000,
  current_setting('test.today')::date,
  40,
  'DEP-154'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.adjust_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000050',
      current_setting('test.surcharge_order_id')::uuid,
      '{"order_number":"154-SURCH-AFTER-COL","invoice_number":"F-154-1","total_usd":90,"paid_today_usd":30,"financed_usd":60}'::jsonb,
      'Tras cobro'
    )
  $$,
  'P0001', 'Una Orden Cashea Cobrada no se ajusta: primero revierte su depósito',
  'api.adjust_cashea_order rechaza una orden ya Cobrada'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.void_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000051',
      current_setting('test.surcharge_order_id')::uuid,
      'registration_error',
      'Tras cobro'
    )
  $$,
  'P0001', 'Una Orden Cashea Cobrada no se anula: primero revierte su depósito',
  'api.void_cashea_order rechaza una orden ya Cobrada'
);

-- 40. Replay of an ALREADY-COMMITTED request_id still succeeds even after the order is collected!
SELECT results_eq(
  $$
    SELECT id, adjustment->>'id'
    FROM api.adjust_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000020',
      current_setting('test.surcharge_order_id')::uuid,
      '{"order_number":"154-SURCH-OK","invoice_number":"F-154-1","total_usd":89,"paid_today_usd":35,"financed_usd":54}'::jsonb,
      'Error de transcripción en el total de la orden'
    )
  $$,
  $$ SELECT id, adjustment->>'id' FROM adjust_surcharge_receipt $$,
  'El reintento de un ajuste ya confirmado devuelve su recibo aunque la orden haya sido cobrada después'
);

-- 41. Voiding past-unclosed order by registration_error restores unclosed day to full cash ($60 produced, $0 receivable)
SELECT * FROM api.void_cashea_order(
  '54000000-0000-0000-0000-000000000001',
  '54000000-0000-4000-8000-000000000055',
  '54000000-0000-0000-0000-000000000302',
  'registration_error',
  'No correspondía a Cashea'
);

SELECT results_eq(
  $$
    SELECT total_usd, cashea_receivable_usd, cashea_voided_return_usd, net_usd
    FROM public.get_unclosed_cash_close_days('54000000-0000-0000-0000-000000000001')
    WHERE date = current_setting('test.today')::date - 2
  $$,
  $$ VALUES (60.00::numeric, 0.00::numeric, 0.00::numeric, 60.00::numeric) $$,
  'Anular por Error de registro en día pasado sin cierre retira Por cobrar y compensación en días pendientes'
);

-- 42-44. Revoking admin permission immediately blocks both new requests and replays
RESET ROLE;
UPDATE public.users SET role = 'employee' WHERE id = 'a0000000-0000-0000-0000-000000000001';
INSERT INTO public.user_business_access (user_id, business_id)
VALUES ('a0000000-0000-0000-0000-000000000001', '54000000-0000-0000-0000-000000000001')
ON CONFLICT DO NOTHING;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT throws_ok(
  $$
    SELECT * FROM api.adjust_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000020',
      current_setting('test.surcharge_order_id')::uuid,
      '{"order_number":"154-SURCH-OK","invoice_number":"F-154-1","total_usd":89,"paid_today_usd":35,"financed_usd":54}'::jsonb,
      'Error de transcripción en el total de la orden'
    )
  $$,
  'P0001', 'Solo un administrador puede ajustar una Orden Cashea',
  'Perder cashea.manage bloquea inmediatamente incluso el reintento de un ajuste previo'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.void_cashea_order(
      '54000000-0000-0000-0000-000000000001',
      '54000000-0000-4000-8000-000000000030',
      current_setting('test.void_err_order_id')::uuid,
      'registration_error',
      'No era venta Cashea'
    )
  $$,
  'P0001', 'Solo un administrador puede anular una Orden Cashea',
  'Perder cashea.manage bloquea inmediatamente incluso el reintento de una anulación previa'
);

-- Store B order remains untouched throughout
RESET ROLE;
SELECT results_eq(
  $$ SELECT order_number, status FROM public.cashea_orders WHERE id = '54000000-0000-0000-0000-000000000399' $$,
  $$ VALUES ('STORE-B-ORD'::text, 'pending'::public.cashea_order_status) $$,
  'Las correcciones en el negocio de origen nunca alteran las órdenes de otro negocio'
);

SELECT * FROM finish();
ROLLBACK;
