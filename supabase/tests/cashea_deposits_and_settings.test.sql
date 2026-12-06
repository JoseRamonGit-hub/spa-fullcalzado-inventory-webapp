-- ============================================================================
-- TEST SUITE: cashea_deposits_and_settings
-- Depósitos Cashea (register/revert), configuración de tasas (update_cashea_settings)
-- y cálculo por lote con múltiples grupos de tasas.
-- ============================================================================

BEGIN;

SELECT plan(55);

SELECT set_config('test.today', ((now() AT TIME ZONE 'America/Caracas')::date)::text, true);
SELECT set_config('app.suppress_log_entry', 'true', true);

CREATE FUNCTION pg_temp.insert_order(
  p_id uuid,
  p_business_id uuid,
  p_sale_id uuid,
  p_sale_date date,
  p_order_number text,
  p_invoice_number text,
  p_total_usd numeric,
  p_paid_today_usd numeric,
  p_financed_usd numeric,
  p_coupon_usd numeric DEFAULT 0,
  p_initial_coupon_usd numeric DEFAULT 0,
  p_service_fee_pct numeric DEFAULT 4,
  p_advance_fee_pct numeric DEFAULT 4,
  p_iva_pct numeric DEFAULT 16,
  p_islr_pct numeric DEFAULT 2,
  p_status public.cashea_order_status DEFAULT 'pending',
  p_deposit_id uuid DEFAULT NULL,
  p_void_reason public.cashea_void_reason DEFAULT NULL,
  p_void_note text DEFAULT NULL,
  p_legacy_expected_net numeric DEFAULT NULL
) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.cashea_orders (
    id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
    total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd,
    service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd,
    status, deposit_id, collected_at, voided_at, voided_by, void_reason, void_note, created_by
  ) VALUES (
    p_id, p_business_id, p_sale_id, p_sale_date, 40, p_order_number, p_invoice_number,
    p_total_usd, p_paid_today_usd, p_financed_usd, p_coupon_usd, p_initial_coupon_usd,
    p_service_fee_pct, p_advance_fee_pct, p_iva_pct, p_islr_pct,
    COALESCE(
      p_legacy_expected_net,
      private.cashea_expected_net(p_total_usd, p_financed_usd, p_service_fee_pct, p_advance_fee_pct, p_iva_pct, p_islr_pct, p_initial_coupon_usd)
    ),
    p_status,
    p_deposit_id,
    CASE WHEN p_status = 'collected' THEN now() END,
    CASE WHEN p_status = 'voided' THEN now() END,
    CASE WHEN p_status = 'voided' THEN 'a0000000-0000-0000-0000-000000000001'::uuid END,
    p_void_reason,
    p_void_note,
    'a0000000-0000-0000-0000-000000000002'
  );
$$;

-- Negocios aislados: 1 y 2 para depósitos; 3 y 4 para configuración de tasas.
INSERT INTO public.businesses (id, name, slug)
VALUES
  ('3d000000-0000-0000-0000-000000000001', 'Prueba depósito Cashea', 'prueba-deposito-cashea'),
  ('3d000000-0000-0000-0000-000000000002', 'Otro negocio depósito Cashea', 'otro-negocio-deposito-cashea'),
  ('3e000000-0000-0000-0000-000000000001', 'Prueba comisiones Cashea', 'prueba-comisiones-cashea'),
  ('3e000000-0000-0000-0000-000000000002', 'Otro negocio comisiones Cashea', 'otro-negocio-comisiones-cashea');

INSERT INTO public.user_business_access (user_id, business_id)
VALUES
  ('a0000000-0000-0000-0000-000000000002', '3d000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', '3e000000-0000-0000-0000-000000000001');

INSERT INTO public.app_settings (business_id, cashea_service_fee_pct, cashea_advance_fee_pct)
VALUES ('3e000000-0000-0000-0000-000000000001', 10, 10);

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES ('3d000000-0000-0000-0000-000000000011', '3d000000-0000-0000-0000-000000000001', 'DEP-01', 'Producto depósito', 50, 185.60, true);

-- Ventas para depósitos.
INSERT INTO public.sales (id, business_id, user_id, date)
VALUES
  ('3d000000-0000-0000-0000-000000000101', '3d000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 1),
  ('3d000000-0000-0000-0000-000000000102', '3d000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date),
  ('3d000000-0000-0000-0000-000000000103', '3d000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date),
  ('3d000000-0000-0000-0000-000000000104', '3d000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date),
  ('3d000000-0000-0000-0000-000000000105', '3d000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date),
  ('3d000000-0000-0000-0000-000000000106', '3d000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date),
  ('3d000000-0000-0000-0000-000000000107', '3d000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date),
  ('3d000000-0000-0000-0000-000000000108', '3d000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date),
  ('3d000000-0000-0000-0000-000000000109', '3d000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date),
  ('3d000000-0000-0000-0000-000000000111', '3d000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, exchange_rate, user_id, date)
VALUES ('3d000000-0000-0000-0000-000000000001', '3d000000-0000-0000-0000-000000000102', '3d000000-0000-0000-0000-000000000011', 1, 185.60, 7424, 40, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date);

INSERT INTO public.cashea_deposits (id, business_id, deposit_date, received_ves, expected_net_usd, created_by)
VALUES
  ('3d000000-0000-0000-0000-000000000401', '3d000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 1, 1500, 51.54, 'a0000000-0000-0000-0000-000000000001'),
  ('3d000000-0000-0000-0000-000000000402', '3d000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 1, 900, 20, 'a0000000-0000-0000-0000-000000000001');

SELECT pg_temp.insert_order('3d000000-0000-0000-0000-000000000301', '3d000000-0000-0000-0000-000000000001', '3d000000-0000-0000-0000-000000000101', current_setting('test.today')::date - 1, 'DEP-200', 'F-401', 200, 100, 100);
SELECT pg_temp.insert_order('3d000000-0000-0000-0000-000000000302', '3d000000-0000-0000-0000-000000000001', '3d000000-0000-0000-0000-000000000102', current_setting('test.today')::date, 'DEP-185', 'F-402', 185.60, 92.80, 92.80, 10, 0);
SELECT pg_temp.insert_order('3d000000-0000-0000-0000-000000000305', '3d000000-0000-0000-0000-000000000001', '3d000000-0000-0000-0000-000000000105', current_setting('test.today')::date, 'DEP-NEGATIVE', 'F-405', 100, 99, 1);
SELECT pg_temp.insert_order('3d000000-0000-0000-0000-000000000311', '3d000000-0000-0000-0000-000000000002', '3d000000-0000-0000-0000-000000000111', current_setting('test.today')::date, 'DEP-OTHER', 'F-411', 50, 20, 30);
SELECT pg_temp.insert_order('3d000000-0000-0000-0000-000000000303', '3d000000-0000-0000-0000-000000000001', '3d000000-0000-0000-0000-000000000103', current_setting('test.today')::date, 'DEP-VOIDED', 'F-403', 50, 20, 30, 0, 0, 4, 4, NULL, NULL, 'voided', NULL, 'registration_error', 'No era Cashea', 26.80);
SELECT pg_temp.insert_order('3d000000-0000-0000-0000-000000000304', '3d000000-0000-0000-0000-000000000001', '3d000000-0000-0000-0000-000000000104', current_setting('test.today')::date, 'DEP-COLLECTED', 'F-404', 89, 31.60, 57.40, 10, 0, 4, 4, NULL, NULL, 'collected', '3d000000-0000-0000-0000-000000000401', NULL, NULL, 51.54);
-- Lote con dos grupos de tasas distintos:
-- Grupo A (4/4/16/2): $89 (financiado $53.40, cupón inicial $4) + $28 (financiado $11.20) => neto de lote $60.68
-- Grupo B (5/3/16/2): $100 (financiado $60, sin cupón) => svc=$5.00, iva=$0.80, islr=$0.10, adv=$1.80 => neto $52.50
-- Total esperado multi-grupo = $113.18
SELECT pg_temp.insert_order('3d000000-0000-0000-0000-000000000306', '3d000000-0000-0000-0000-000000000001', '3d000000-0000-0000-0000-000000000106', current_setting('test.today')::date, 'DEP-COUPON', 'F-406', 89, 31.60, 53.40, 10, 4, 4, 4, 16, 2);
SELECT pg_temp.insert_order('3d000000-0000-0000-0000-000000000307', '3d000000-0000-0000-0000-000000000001', '3d000000-0000-0000-0000-000000000107', current_setting('test.today')::date, 'DEP-ROUND', 'F-407', 28, 16.80, 11.20, 0, 0, 4, 4, 16, 2);
SELECT pg_temp.insert_order('3d000000-0000-0000-0000-000000000308', '3d000000-0000-0000-0000-000000000001', '3d000000-0000-0000-0000-000000000108', current_setting('test.today')::date, 'DEP-RATEB', 'F-408', 100, 40, 60, 0, 0, 5, 3, 16, 2);
-- Orden de neto muy pequeño ($0.04) para probar protección contra overflow en implied_rate numeric(12,4).
SELECT pg_temp.insert_order('3d000000-0000-0000-0000-000000000309', '3d000000-0000-0000-0000-000000000001', '3d000000-0000-0000-0000-000000000109', current_setting('test.today')::date, 'DEP-TINY', 'F-409', 100, 95, 5, 0, 0, 4, 4, 16, 2);

-- Ventas y órdenes para update_cashea_settings (usando fecha Caracas).
INSERT INTO public.sales (id, business_id, user_id, date)
VALUES
  ('3e000000-0000-0000-0000-000000000101', '3e000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 3),
  ('3e000000-0000-0000-0000-000000000102', '3e000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 3),
  ('3e000000-0000-0000-0000-000000000103', '3e000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 3),
  ('3e000000-0000-0000-0000-000000000104', '3e000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 3),
  ('3e000000-0000-0000-0000-000000000105', '3e000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 3);

INSERT INTO public.cashea_deposits (id, business_id, deposit_date, received_ves, expected_net_usd, created_by)
VALUES ('3e000000-0000-0000-0000-000000000401', '3e000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 1, 1000, 13.44, 'a0000000-0000-0000-0000-000000000001');

SELECT pg_temp.insert_order('3e000000-0000-0000-0000-000000000201', '3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000101', current_setting('test.today')::date - 3, 'COM-PEND-1', 'F-501', 200, 100, 100, 0, 0, 10, 10, 16, 2);
SELECT pg_temp.insert_order('3e000000-0000-0000-0000-000000000202', '3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000102', current_setting('test.today')::date - 3, 'COM-PEND-2', 'F-502', 185.60, 92.80, 92.80, 0, 0, 10, 10, 16, 2);
SELECT pg_temp.insert_order('3e000000-0000-0000-0000-000000000203', '3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000103', current_setting('test.today')::date - 3, 'COM-COLLECTED', 'F-503', 40, 20, 20, 0, 0, 10, 10, 16, 2, 'collected', '3e000000-0000-0000-0000-000000000401');
SELECT pg_temp.insert_order('3e000000-0000-0000-0000-000000000204', '3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000104', current_setting('test.today')::date - 3, 'COM-VOIDED', 'F-504', 100, 40, 60, 0, 0, 10, 10, 16, 2, 'voided', NULL, 'registration_error', 'Se registró dos veces');
SELECT pg_temp.insert_order('3e000000-0000-0000-0000-000000000205', '3e000000-0000-0000-0000-000000000002', '3e000000-0000-0000-0000-000000000105', current_setting('test.today')::date - 3, 'COM-OTHER', 'F-505', 100, 40, 60, 0, 0, 10, 10, 16, 2);

SELECT set_config('app.suppress_log_entry', 'false', true);

-- ─── Permisos y fórmula de referencia (3) ───────────────────────────────────

SELECT ok(
  NOT has_function_privilege('anon', 'public.register_cashea_deposit(uuid,uuid[],numeric,date,numeric,text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'private.register_cashea_deposit(uuid,uuid[],numeric,date,numeric,text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.revert_cashea_deposit(uuid,uuid,text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'private.revert_cashea_deposit(uuid,uuid,text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.update_cashea_settings(uuid,numeric,numeric,boolean,numeric,numeric)', 'EXECUTE'),
  'anon no puede ejecutar RPCs de depósitos ni de tasas Cashea'
);

SELECT is(private.cashea_expected_net(1137.80, 497.82, 4, 4, 16, 2), 426.03,
  'Los importes del reporte semanal reproducen el desembolso de Cashea');
SELECT is(private.cashea_expected_net(937, 517.20, 4, 4, 16, 2), 453.78,
  'El ejemplo descuenta 42.73 de servicios con impuestos y 20.69 de adelanto');

-- ─── update_cashea_settings (19) ────────────────────────────────────────────

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT results_eq(
  $$ SELECT cashea_service_fee_pct, cashea_advance_fee_pct FROM public.app_settings WHERE business_id = '3e000000-0000-0000-0000-000000000001' $$,
  $$ VALUES (10::numeric(5,2), 10::numeric(5,2)) $$,
  'El empleado lee los porcentajes de las tasas de Cashea'
);

SELECT throws_ok(
  $$ SELECT public.update_cashea_settings('3e000000-0000-0000-0000-000000000001', 5, 3) $$,
  'P0001', 'Solo un administrador puede cambiar las tasas de Cashea',
  'El empleado no cambia las tasas de Cashea por RPC'
);

SELECT throws_ok(
  $$
    UPDATE public.app_settings
    SET cashea_service_fee_pct = 1, updated_by = 'a0000000-0000-0000-0000-000000000002'
    WHERE business_id = '3e000000-0000-0000-0000-000000000001'
  $$,
  '42501', NULL,
  'El empleado no cambia las tasas de Cashea con update directo'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT is(public.update_cashea_settings('3e000000-0000-0000-0000-000000000001', 5, 3), 0,
  'Sin aplicar a Pendientes no recalcula ninguna orden');

SELECT results_eq(
  $$ SELECT cashea_service_fee_pct, cashea_advance_fee_pct, updated_by::text, updated_at = now() FROM public.app_settings WHERE business_id = '3e000000-0000-0000-0000-000000000001' $$,
  $$ VALUES (5::numeric(5,2), 3::numeric(5,2), 'a0000000-0000-0000-0000-000000000001'::text, true) $$,
  'El Administrador guarda los porcentajes nuevos con su usuario y fecha'
);

SELECT results_eq(
  $$ SELECT service_fee_pct, advance_fee_pct, expected_net_usd FROM public.cashea_orders WHERE business_id = '3e000000-0000-0000-0000-000000000001' ORDER BY order_number $$,
  $$
    VALUES
      (10::numeric(5,2), 10::numeric(5,2), 13.44::numeric(12,2)),
      (10::numeric(5,2), 10::numeric(5,2), 67.20::numeric(12,2)),
      (10::numeric(5,2), 10::numeric(5,2), 62.36::numeric(12,2)),
      (10::numeric(5,2), 10::numeric(5,2), 42.60::numeric(12,2))
  $$,
  'Sin aplicar a Pendientes las órdenes conservan sus porcentajes copiados'
);

SELECT is(public.update_cashea_settings('3e000000-0000-0000-0000-000000000001', 4, 4, true), 2,
  'Aplicar a Pendientes devuelve cuántas órdenes recalculó');

SELECT results_eq(
  $$ SELECT order_number, service_fee_pct, advance_fee_pct, expected_net_usd FROM public.cashea_orders WHERE business_id = '3e000000-0000-0000-0000-000000000001' AND status = 'pending' ORDER BY order_number $$,
  $$
    VALUES
      ('COM-PEND-1'::text, 4::numeric(5,2), 4::numeric(5,2), 86.88::numeric(12,2)),
      ('COM-PEND-2'::text, 4::numeric(5,2), 4::numeric(5,2), 80.63::numeric(12,2))
  $$,
  'Las Pendientes toman los porcentajes nuevos y recalculan el Neto esperado'
);

SELECT results_eq(
  $$
    SELECT order_number, service_fee_pct, advance_fee_pct, expected_net_usd
    FROM public.cashea_orders
    WHERE id IN ('3e000000-0000-0000-0000-000000000203', '3e000000-0000-0000-0000-000000000204', '3e000000-0000-0000-0000-000000000205')
    ORDER BY order_number
  $$,
  $$
    VALUES
      ('COM-COLLECTED'::text, 10::numeric(5,2), 10::numeric(5,2), 13.44::numeric(12,2)),
      ('COM-OTHER'::text, 10::numeric(5,2), 10::numeric(5,2), 42.60::numeric(12,2)),
      ('COM-VOIDED'::text, 10::numeric(5,2), 10::numeric(5,2), 42.60::numeric(12,2))
  $$,
  'Las Cobradas, las Anuladas y las Pendientes de otro negocio no cambian'
);

SELECT throws_ok($$ SELECT public.update_cashea_settings('3e000000-0000-0000-0000-000000000001', 100.01, 4) $$, 'P0001', 'Las tasas de Cashea deben estar entre 0 y 100', 'Un porcentaje mayor que 100 se rechaza');
SELECT throws_ok($$ SELECT public.update_cashea_settings('3e000000-0000-0000-0000-000000000001', 4, -1) $$, 'P0001', 'Las tasas de Cashea deben estar entre 0 y 100', 'Un porcentaje negativo se rechaza');
SELECT throws_ok($$ SELECT public.update_cashea_settings('3e000000-0000-0000-0000-000000000001', null, 4) $$, 'P0001', 'Las tasas de Cashea deben estar entre 0 y 100', 'Un porcentaje vacío se rechaza');
SELECT throws_ok($$ SELECT public.update_cashea_settings('3e000000-0000-0000-0000-000000000001', 4.125, 4) $$, 'P0001', 'Las tasas de Cashea admiten como máximo dos decimales', 'Un porcentaje con tres decimales se rechaza');
SELECT throws_ok($$ SELECT public.update_cashea_settings('3e000000-0000-0000-0000-000000000001', 4, 4, false, 101, 2) $$, 'P0001', 'Las tasas de Cashea deben estar entre 0 y 100', 'Un IVA fuera de rango se rechaza');
SELECT throws_ok($$ SELECT public.update_cashea_settings('3e000000-0000-0000-0000-000000000001', 4, 4, false, 16, -0.5) $$, 'P0001', 'Las tasas de Cashea deben estar entre 0 y 100', 'Un ISLR negativo se rechaza');
SELECT throws_ok($$ SELECT public.update_cashea_settings('3e000000-0000-0000-0000-000000000001', 4, 4, false, 16.125, 2) $$, 'P0001', 'Las tasas de Cashea admiten como máximo dos decimales', 'Un IVA con tres decimales se rechaza');

SELECT is(public.update_cashea_settings('3e000000-0000-0000-0000-000000000002', 6, 2), 0,
  'Un negocio sin ajustes guardados recibe sus porcentajes');

SELECT results_eq(
  $$ SELECT cashea_service_fee_pct, cashea_advance_fee_pct, cashea_iva_pct, cashea_islr_pct FROM public.app_settings WHERE business_id = '3e000000-0000-0000-0000-000000000002' $$,
  $$ VALUES (6::numeric(5,2), 2::numeric(5,2), 16::numeric(5,2), 2::numeric(5,2)) $$,
  'Los porcentajes quedan guardados con impuestos canónicos por defecto en negocio nuevo'
);

SELECT is(public.update_cashea_settings('3e000000-0000-0000-0000-000000000001', 4, 4, true, 10, 5), 2,
  'El administrador modifica IVA e ISLR y los aplica a las pendientes');

SELECT results_eq(
  $$ SELECT iva_pct, islr_pct, expected_net_usd FROM public.cashea_orders WHERE order_number = 'COM-PEND-1' $$,
  $$ VALUES (10::numeric, 5::numeric, 87.60::numeric) $$,
  'Las tasas editadas se copian a la orden y el ISLR reduce la comisión'
);

-- ─── register_cashea_deposit & revert_cashea_deposit (33) ───────────────────

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT throws_ok(
  $$ SELECT public.register_cashea_deposit('3d000000-0000-0000-0000-000000000001', ARRAY['3d000000-0000-0000-0000-000000000301']::uuid[], 3500, current_setting('test.today')::date, null, null) $$,
  'P0001', 'Solo un administrador puede registrar un Depósito Cashea',
  'El empleado no registra un Depósito Cashea'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

CREATE TEMP TABLE summary_before ON COMMIT DROP AS
SELECT * FROM public.get_cash_close_summary('3d000000-0000-0000-0000-000000000001', current_setting('test.today')::date);

SELECT throws_ok($$ SELECT public.register_cashea_deposit('3d000000-0000-0000-0000-000000000001', ARRAY[]::uuid[], 3500, current_setting('test.today')::date, null, null) $$, 'P0001', 'Selecciona al menos una Orden Cashea', 'Una lista vacía se rechaza');
SELECT throws_ok($$ SELECT public.register_cashea_deposit('3d000000-0000-0000-0000-000000000001', ARRAY['3d000000-0000-0000-0000-000000000301', '3d000000-0000-0000-0000-000000000301']::uuid[], 3500, current_setting('test.today')::date, null, null) $$, 'P0001', 'Una Orden Cashea está repetida en el depósito', 'Una orden repetida se rechaza');
SELECT throws_ok($$ SELECT public.register_cashea_deposit('3d000000-0000-0000-0000-000000000001', ARRAY['3d000000-0000-0000-0000-000000000301', '3d000000-0000-0000-0000-000000000303']::uuid[], 3500, current_setting('test.today')::date, null, null) $$, 'P0001', 'Una de las Órdenes Cashea está anulada', 'Una orden Anulada hace fallar el depósito');
SELECT throws_ok($$ SELECT public.register_cashea_deposit('3d000000-0000-0000-0000-000000000001', ARRAY['3d000000-0000-0000-0000-000000000301', '3d000000-0000-0000-0000-000000000304']::uuid[], 3500, current_setting('test.today')::date, null, null) $$, 'P0001', 'Una de las Órdenes Cashea ya está cobrada', 'Una orden ya Cobrada hace fallar el depósito');
SELECT throws_ok($$ SELECT public.register_cashea_deposit('3d000000-0000-0000-0000-000000000001', ARRAY['3d000000-0000-0000-0000-000000000301', '3d000000-0000-0000-0000-000000000311']::uuid[], 3500, current_setting('test.today')::date, null, null) $$, 'P0001', 'Orden Cashea inexistente o perteneciente a otro negocio', 'Una orden de otro negocio hace fallar el depósito');
SELECT throws_ok($$ SELECT public.register_cashea_deposit('3d000000-0000-0000-0000-000000000001', ARRAY['3d000000-0000-0000-0000-000000000301']::uuid[], 3500, current_setting('test.today')::date + 1, null, null) $$, 'P0001', 'La fecha del depósito no puede ser futura', 'Una fecha futura se rechaza');
SELECT throws_ok($$ SELECT public.register_cashea_deposit('3d000000-0000-0000-0000-000000000001', ARRAY['3d000000-0000-0000-0000-000000000301']::uuid[], 0, current_setting('test.today')::date, null, null) $$, 'P0001', 'Los bolívares recibidos deben ser mayores a cero', 'Cero bolívares se rechaza');
SELECT throws_ok($$ SELECT public.register_cashea_deposit('3d000000-0000-0000-0000-000000000001', ARRAY['3d000000-0000-0000-0000-000000000301']::uuid[], 3500.123, current_setting('test.today')::date, null, null) $$, 'P0001', 'Los bolívares recibidos admiten como máximo dos decimales', 'Más de dos decimales en received_ves se rechaza');
SELECT throws_ok($$ SELECT public.register_cashea_deposit('3d000000-0000-0000-0000-000000000001', ARRAY['3d000000-0000-0000-0000-000000000301']::uuid[], 3500, current_setting('test.today')::date, 40.12345, null) $$, 'P0001', 'La tasa aplicada admite como máximo cuatro decimales', 'Más de cuatro decimales en applied_rate se rechaza');

SELECT results_eq(
  $$
    SELECT
      (SELECT count(*) FROM public.cashea_deposits WHERE business_id = '3d000000-0000-0000-0000-000000000001'),
      (SELECT count(*) FROM public.cashea_orders WHERE id IN ('3d000000-0000-0000-0000-000000000301', '3d000000-0000-0000-0000-000000000302') AND status = 'pending')
  $$,
  $$ VALUES (1::bigint, 2::bigint) $$,
  'Los intentos rechazados no crean depósitos ni cambian órdenes'
);

SELECT set_config(
  'test.deposit_id',
  public.register_cashea_deposit(
    '3d000000-0000-0000-0000-000000000001',
    ARRAY['3d000000-0000-0000-0000-000000000302', '3d000000-0000-0000-0000-000000000301']::uuid[],
    6500, current_setting('test.today')::date, 38.50, '  REF-0001  '
  )::text,
  true
);

SELECT results_eq(
  $$
    SELECT deposit_date, received_ves, applied_rate, expected_net_usd, implied_rate, difference_usd, reference, created_by::text
    FROM public.cashea_deposits WHERE id = current_setting('test.deposit_id')::uuid
  $$,
  $$
    VALUES (
      current_setting('test.today')::date, 6500::numeric, 38.50::numeric, 167.51::numeric, 38.8037::numeric, -1.32::numeric,
      'REF-0001'::text, 'a0000000-0000-0000-0000-000000000001'::text
    )
  $$,
  'El depósito guarda el Neto esperado total, la Tasa implícita, la diferencia y la referencia recortada'
);

SELECT results_eq(
  $$
    SELECT id::text, status, deposit_id = current_setting('test.deposit_id')::uuid, collected_at = now()
    FROM public.cashea_orders
    WHERE id IN ('3d000000-0000-0000-0000-000000000301', '3d000000-0000-0000-0000-000000000302')
    ORDER BY id
  $$,
  $$
    VALUES
      ('3d000000-0000-0000-0000-000000000301', 'collected'::public.cashea_order_status, true, true),
      ('3d000000-0000-0000-0000-000000000302', 'collected'::public.cashea_order_status, true, true)
  $$,
  'Las órdenes quedan Cobradas con el depósito'
);

SELECT results_eq(
  $$ SELECT to_jsonb(s) FROM public.get_cash_close_summary('3d000000-0000-0000-0000-000000000001', current_setting('test.today')::date) s $$,
  $$ SELECT to_jsonb(s) FROM summary_before s $$,
  'Cobrar no cambia los importes del cierre del día'
);

-- Neto negativo: sin implied_rate.
SELECT set_config(
  'test.negative_deposit_id',
  public.register_cashea_deposit(
    '3d000000-0000-0000-0000-000000000001', ARRAY['3d000000-0000-0000-0000-000000000305']::uuid[],
    40, current_setting('test.today')::date, null, null
  )::text,
  true
);

SELECT results_eq(
  $$ SELECT expected_net_usd, implied_rate, difference_usd FROM public.cashea_deposits WHERE id = current_setting('test.negative_deposit_id')::uuid $$,
  $$ VALUES (-3.60::numeric, null::numeric, null::numeric) $$,
  'Con Neto esperado <= 0 el depósito se registra sin Tasa implícita'
);

-- Overflow en implied_rate (received_ves / 0.24 >= 10^8) se guarda como NULL sin fallar.
SELECT set_config(
  'test.overflow_deposit_id',
  public.register_cashea_deposit(
    '3d000000-0000-0000-0000-000000000001', ARRAY['3d000000-0000-0000-0000-000000000309']::uuid[],
    50000000, current_setting('test.today')::date, null, 'REF-OVERFLOW'
  )::text,
  true
);

SELECT results_eq(
  $$ SELECT expected_net_usd, implied_rate FROM public.cashea_deposits WHERE id = current_setting('test.overflow_deposit_id')::uuid $$,
  $$ VALUES (0.24::numeric, null::numeric) $$,
  'Si la Tasa implícita excede numeric(12,4) queda en NULL sin provocar overflow'
);

-- Depósito agrupado con múltiples grupos de tasas distintos + cupón inicial.
SELECT set_config(
  'test.multirate_deposit_id',
  public.register_cashea_deposit(
    '3d000000-0000-0000-0000-000000000001',
    ARRAY['3d000000-0000-0000-0000-000000000306', '3d000000-0000-0000-0000-000000000307', '3d000000-0000-0000-0000-000000000308']::uuid[],
    4527.20, current_setting('test.today')::date, 40, 'REF-MULTIRATE'
  )::text,
  true
);

SELECT is(
  (SELECT expected_net_usd FROM public.cashea_deposits WHERE id = current_setting('test.multirate_deposit_id')::uuid),
  113.18::numeric(12,2),
  'El depósito agrega el Neto esperado por lote en cada grupo de tasas sin deriva de redondeo'
);

-- Reversión de depósitos.
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT throws_ok(
  $$ SELECT public.revert_cashea_deposit('3d000000-0000-0000-0000-000000000001', current_setting('test.deposit_id')::uuid, 'Monto equivocado') $$,
  'P0001', 'Solo un administrador puede revertir un Depósito Cashea',
  'El empleado no revierte un Depósito Cashea'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT throws_ok($$ SELECT public.revert_cashea_deposit('3d000000-0000-0000-0000-000000000001', current_setting('test.deposit_id')::uuid, '   ') $$, 'P0001', 'La nota de la reversión es requerida', 'La reversión exige nota');
SELECT throws_ok($$ SELECT public.revert_cashea_deposit('3d000000-0000-0000-0000-000000000002', current_setting('test.deposit_id')::uuid, 'Negocio equivocado') $$, 'P0001', 'Depósito Cashea inexistente o perteneciente a otro negocio', 'Un depósito de otro negocio se rechaza');

SELECT public.revert_cashea_deposit('3d000000-0000-0000-0000-000000000001', current_setting('test.deposit_id')::uuid, '  Monto equivocado  ');

SELECT results_eq(
  $$ SELECT id::text, status, deposit_id, collected_at FROM public.cashea_orders WHERE id IN ('3d000000-0000-0000-0000-000000000301', '3d000000-0000-0000-0000-000000000302') ORDER BY id $$,
  $$
    VALUES
      ('3d000000-0000-0000-0000-000000000301', 'pending'::public.cashea_order_status, null::uuid, null::timestamptz),
      ('3d000000-0000-0000-0000-000000000302', 'pending'::public.cashea_order_status, null::uuid, null::timestamptz)
  $$,
  'Revertir devuelve las órdenes a Pendiente'
);

SELECT results_eq(
  $$ SELECT initial_coupon_usd, financed_usd, expected_net_usd FROM public.cashea_orders WHERE id = '3d000000-0000-0000-0000-000000000302' $$,
  $$ VALUES (0::numeric, 92.80::numeric, 80.63::numeric) $$,
  'Revertir conserva un cupón inicial registrado explícitamente en cero'
);

SELECT results_eq(
  $$ SELECT received_ves, expected_net_usd, reverted_at = now(), reverted_by::text, revert_note FROM public.cashea_deposits WHERE id = current_setting('test.deposit_id')::uuid $$,
  $$ VALUES (6500::numeric, 167.51::numeric, true, 'a0000000-0000-0000-0000-000000000001'::text, 'Monto equivocado'::text) $$,
  'El depósito queda revertido con la nota, sin borrarse'
);

SELECT throws_ok(
  $$ SELECT public.revert_cashea_deposit('3d000000-0000-0000-0000-000000000001', current_setting('test.deposit_id')::uuid, 'Otra vez') $$,
  'P0001', 'El Depósito Cashea ya está revertido',
  'Un depósito revertido no se revierte de nuevo'
);

SELECT lives_ok(
  $$
    SELECT public.register_cashea_deposit(
      '3d000000-0000-0000-0000-000000000001',
      ARRAY['3d000000-0000-0000-0000-000000000301', '3d000000-0000-0000-0000-000000000302']::uuid[],
      6600, current_setting('test.today')::date, null, 'REF-0002'
    )
  $$,
  'Las órdenes de un depósito revertido se pueden volver a cobrar'
);

SELECT public.revert_cashea_deposit(
  '3d000000-0000-0000-0000-000000000001',
  (SELECT id FROM public.cashea_deposits WHERE reference = 'REF-0002'),
  'Se registró dos veces'
);

SELECT results_eq(
  $$ SELECT to_jsonb(s) FROM public.get_cash_close_summary('3d000000-0000-0000-0000-000000000001', current_setting('test.today')::date) s $$,
  $$ SELECT to_jsonb(s) FROM summary_before s $$,
  'Revertir no cambia los importes del cierre del día'
);

-- Reversión de orden histórica (iva_pct IS NULL) con cupón legado.
SELECT public.revert_cashea_deposit('3d000000-0000-0000-0000-000000000001', '3d000000-0000-0000-0000-000000000401', 'Reabrir cobro histórico');

SELECT results_eq(
  $$ SELECT iva_pct, islr_pct, initial_coupon_usd, financed_usd, expected_net_usd FROM public.cashea_orders WHERE id = '3d000000-0000-0000-0000-000000000304' AND status = 'pending' $$,
  $$ VALUES (16::numeric, 2::numeric, 4::numeric, 53.40::numeric, 51.20::numeric) $$,
  'Una orden anterior al registro de impuestos separa el cupón inicial y adopta las tasas vigentes al volver a Pendiente'
);

SELECT results_eq(
  $$ SELECT received_ves, expected_net_usd, reverted_at = now() FROM public.cashea_deposits WHERE id = '3d000000-0000-0000-0000-000000000401' $$,
  $$ VALUES (1500::numeric, 51.54::numeric, true) $$,
  'El depósito original conserva sus importes históricos'
);

SELECT public.register_cashea_deposit(
  '3d000000-0000-0000-0000-000000000001',
  ARRAY['3d000000-0000-0000-0000-000000000304']::uuid[],
  2048, current_setting('test.today')::date, 40, 'REF-RECOBRO-HISTORICO'
);

SELECT is(
  (SELECT expected_net_usd FROM public.cashea_deposits WHERE reference = 'REF-RECOBRO-HISTORICO'),
  51.20::numeric,
  'El nuevo depósito del cobro histórico reembolsa el cupón inicial sin comisión de adelanto'
);

-- Lectura y aislamiento de depósitos e historial de reversiones.
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT ok(
  (SELECT count(*) FROM public.cashea_deposits WHERE business_id = '3d000000-0000-0000-0000-000000000001') > 0,
  'El empleado ve los Depósitos Cashea de su negocio'
);

SELECT results_eq(
  $$
    SELECT d.reference, r.collected_at, d.reverted_at, d.revert_note
    FROM public.cashea_order_deposit_reversals r
    JOIN public.cashea_deposits d ON (d.business_id, d.id) = (r.business_id, r.deposit_id)
    WHERE r.order_id = '3d000000-0000-0000-0000-000000000301'
    ORDER BY d.reference
  $$,
  $$
    VALUES
      ('REF-0001'::text, now(), now(), 'Monto equivocado'::text),
      ('REF-0002'::text, now(), now(), 'Se registró dos veces'::text)
  $$,
  'Al volver a cobrar y revertir, el empleado conserva el historial de ambos depósitos por orden'
);

SELECT is(
  (SELECT count(*)::integer FROM public.cashea_deposits WHERE business_id = '3d000000-0000-0000-0000-000000000002'),
  0,
  'El empleado no ve los Depósitos Cashea de otro negocio'
);

SELECT * FROM finish();
ROLLBACK;
