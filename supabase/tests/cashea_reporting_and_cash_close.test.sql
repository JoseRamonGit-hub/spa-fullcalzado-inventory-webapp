-- ============================================================================
-- TEST SUITE: cashea_reporting_and_cash_close
-- Reportes Cashea (get_cashea_collection_status, get_cashea_receivable_summary)
-- e integración con el cierre de caja (get_cash_close_summary, generate_daily_cash_close).
-- Totalmente aislada con negocios sintéticos propios y helpers pg_temp.
-- ============================================================================

BEGIN;

SELECT plan(35);

SELECT set_config('test.today', ((now() AT TIME ZONE 'America/Caracas')::date)::text, true);
SELECT set_config('app.suppress_log_entry', 'true', true);

CREATE FUNCTION pg_temp.insert_order(
  p_id uuid,
  p_business_id uuid,
  p_sale_id uuid,
  p_sale_date date,
  p_exchange_rate numeric,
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
  p_voided_at timestamptz DEFAULT NULL,
  p_void_reason public.cashea_void_reason DEFAULT NULL,
  p_void_note text DEFAULT NULL
) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.cashea_orders (
    id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
    total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd,
    service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd,
    status, deposit_id, collected_at, voided_at, voided_by, void_reason, void_note, created_by
  ) VALUES (
    p_id, p_business_id, p_sale_id, p_sale_date, p_exchange_rate, p_order_number, p_invoice_number,
    p_total_usd, p_paid_today_usd, p_financed_usd, p_coupon_usd, p_initial_coupon_usd,
    p_service_fee_pct, p_advance_fee_pct, p_iva_pct, p_islr_pct,
    private.cashea_expected_net(p_total_usd, p_financed_usd, p_service_fee_pct, p_advance_fee_pct, p_iva_pct, p_islr_pct, p_initial_coupon_usd),
    p_status,
    p_deposit_id,
    CASE WHEN p_status = 'collected' THEN now() END,
    CASE WHEN p_status = 'voided' THEN COALESCE(p_voided_at, now()) END,
    CASE WHEN p_status = 'voided' THEN 'a0000000-0000-0000-0000-000000000001'::uuid END,
    p_void_reason,
    p_void_note,
    'a0000000-0000-0000-0000-000000000002'
  );
$$;

INSERT INTO public.businesses (id, name, slug, is_active)
VALUES
  ('3f000000-0000-0000-0000-000000000001', 'Cashea Reportes A', 'cashea-reportes-a', true),
  ('3f000000-0000-0000-0000-000000000002', 'Cashea Reportes B', 'cashea-reportes-b', true),
  ('3f000000-0000-0000-0000-000000000003', 'Cashea Inactivo', 'cashea-inactivo', false),
  ('3a000000-0000-0000-0000-000000000001', 'Cashea Cierre A', 'cashea-cierre-a', true);

INSERT INTO public.user_business_access (user_id, business_id)
VALUES
  ('a0000000-0000-0000-0000-000000000002', '3f000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', '3f000000-0000-0000-0000-000000000003'),
  ('a0000000-0000-0000-0000-000000000004', '3a000000-0000-0000-0000-000000000001');

-- ─── Fixtures de reportes (negocios 3f...1 y 3f...2) ────────────────────────

INSERT INTO public.sales (id, business_id, user_id, date)
SELECT
  ('3f000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid,
  CASE WHEN n = 9 THEN '3f000000-0000-0000-0000-000000000002' ELSE '3f000000-0000-0000-0000-000000000001' END::uuid,
  'a0000000-0000-0000-0000-000000000002',
  '2026-03-02'::date
FROM generate_series(1, 9) n;

INSERT INTO public.cashea_deposits (id, business_id, deposit_date, received_ves, expected_net_usd, created_by)
VALUES ('3f000000-0000-0000-0000-000000000401', '3f000000-0000-0000-0000-000000000001', '2026-03-10', 1000, 13.44, 'a0000000-0000-0000-0000-000000000001');

SELECT pg_temp.insert_order('3f000000-0000-0000-0000-000000000201', '3f000000-0000-0000-0000-000000000001', '3f000000-0000-0000-0000-000000000101', '2026-03-02', 80, 'IND-MON-COL', 'F-601', 40, 20, 20, 0, 0, 10, 10, 16, 2, 'collected', '3f000000-0000-0000-0000-000000000401');
SELECT pg_temp.insert_order('3f000000-0000-0000-0000-000000000202', '3f000000-0000-0000-0000-000000000001', '3f000000-0000-0000-0000-000000000102', '2026-03-02', 80, 'IND-MON-PEND', 'F-602', 40.25, 20, 20.25, 0, 0, 10, 10, 16, 2);
SELECT pg_temp.insert_order('3f000000-0000-0000-0000-000000000203', '3f000000-0000-0000-0000-000000000001', '3f000000-0000-0000-0000-000000000103', '2026-03-02', 80, 'IND-MON-VOID', 'F-603', 40, 20, 20, 0, 0, 10, 10, 16, 2, 'voided', NULL, now(), 'registration_error', 'Duplicada');
SELECT pg_temp.insert_order('3f000000-0000-0000-0000-000000000204', '3f000000-0000-0000-0000-000000000001', '3f000000-0000-0000-0000-000000000104', '2026-03-03', 80, 'IND-TUE-VOID', 'F-604', 40, 20, 20, 0, 0, 10, 10, 16, 2, 'voided', NULL, now(), 'registration_error', 'Duplicada');
SELECT pg_temp.insert_order('3f000000-0000-0000-0000-000000000205', '3f000000-0000-0000-0000-000000000001', '3f000000-0000-0000-0000-000000000105', '2026-03-04', 80, 'IND-WED-COL', 'F-605', 40, 20, 20, 0, 0, 10, 10, 16, 2, 'collected', '3f000000-0000-0000-0000-000000000401');
SELECT pg_temp.insert_order('3f000000-0000-0000-0000-000000000206', '3f000000-0000-0000-0000-000000000001', '3f000000-0000-0000-0000-000000000106', '2026-03-04', 80, 'IND-WED-PEND', 'F-606', 50.50, 25, 25.50, 0, 0, 10, 10, 16, 2);
SELECT pg_temp.insert_order('3f000000-0000-0000-0000-000000000209', '3f000000-0000-0000-0000-000000000002', '3f000000-0000-0000-0000-000000000109', '2026-01-15', 80, 'IND-OTHER', 'F-609', 100, 0, 100, 0, 0, 10, 10, 16, 2);

-- ─── Fixtures de cierre de caja (negocio 3a...1) ────────────────────────────

INSERT INTO public.exchange_rates (business_id, rate, source, updated_by)
VALUES ('3a000000-0000-0000-0000-000000000001', 88.25, 'manual', 'a0000000-0000-0000-0000-000000000001');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES ('3a000000-0000-0000-0000-000000000011', '3a000000-0000-0000-0000-000000000001', 'CLOSE-CASHEA-01', 'Producto cierre Cashea', 20, 185.60, true);

INSERT INTO public.cash_closes (business_id, date, total_usd, total_ves, exchange_rate, closed_by)
VALUES ('3a000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 20, 100, 8000, 80, 'a0000000-0000-0000-0000-000000000001');

INSERT INTO public.sales (id, business_id, user_id, date)
VALUES
  ('3a000000-0000-0000-0000-000000000101', '3a000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000004', current_setting('test.today')::date - 10),
  ('3a000000-0000-0000-0000-000000000102', '3a000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000004', current_setting('test.today')::date - 10),
  ('3a000000-0000-0000-0000-000000000103', '3a000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000004', current_setting('test.today')::date - 10),
  ('3a000000-0000-0000-0000-000000000104', '3a000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000004', current_setting('test.today')::date - 12),
  ('3a000000-0000-0000-0000-000000000105', '3a000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000004', current_setting('test.today')::date - 12);

SELECT pg_temp.insert_order('3a000000-0000-0000-0000-000000000201', '3a000000-0000-0000-0000-000000000001', '3a000000-0000-0000-0000-000000000101', current_setting('test.today')::date - 10, 50, 'CLOSE-D10-PENDING', 'F-101', 30, 20, 10);
SELECT pg_temp.insert_order('3a000000-0000-0000-0000-000000000202', '3a000000-0000-0000-0000-000000000001', '3a000000-0000-0000-0000-000000000102', current_setting('test.today')::date - 10, 50, 'CLOSE-D10-RETURN', 'F-102', 40, 20, 20, 0, 0, 4, 4, 16, 2, 'voided', NULL, ((current_setting('test.today')::date - 10)::timestamp + time '16:00') AT TIME ZONE 'America/Caracas', 'customer_return', 'Devuelto el mismo día');
SELECT pg_temp.insert_order('3a000000-0000-0000-0000-000000000203', '3a000000-0000-0000-0000-000000000001', '3a000000-0000-0000-0000-000000000103', current_setting('test.today')::date - 10, 50, 'CLOSE-D10-ERROR', 'F-103', 60, 20, 40, 0, 0, 4, 4, 16, 2, 'voided', NULL, ((current_setting('test.today')::date - 10)::timestamp + time '17:00') AT TIME ZONE 'America/Caracas', 'registration_error', 'Registrada por error');
SELECT pg_temp.insert_order('3a000000-0000-0000-0000-000000000204', '3a000000-0000-0000-0000-000000000001', '3a000000-0000-0000-0000-000000000104', current_setting('test.today')::date - 12, 80, 'CLOSE-D12-RETURN', 'F-104', 100, 40, 60, 0, 0, 4, 4, 16, 2, 'voided', NULL, ((current_setting('test.today')::date - 11)::timestamp + time '10:00') AT TIME ZONE 'America/Caracas', 'customer_return', 'El cliente devolvió al día siguiente');
SELECT pg_temp.insert_order('3a000000-0000-0000-0000-000000000205', '3a000000-0000-0000-0000-000000000001', '3a000000-0000-0000-0000-000000000105', current_setting('test.today')::date - 12, 80, 'CLOSE-D12-ERROR', 'F-105', 50, 25, 25, 0, 0, 4, 4, 16, 2, 'voided', NULL, ((current_setting('test.today')::date - 11)::timestamp + time '11:00') AT TIME ZONE 'America/Caracas', 'registration_error', 'Número de orden equivocado');

CREATE TEMP TABLE historical_closes ON COMMIT DROP AS
SELECT * FROM public.cash_closes WHERE business_id = '3a000000-0000-0000-0000-000000000001';
GRANT SELECT ON historical_closes TO authenticated;

SELECT set_config('app.suppress_log_entry', 'false', true);

-- ─── Permisos anon (1) ──────────────────────────────────────────────────────

SELECT ok(
  NOT has_function_privilege('anon', 'public.get_cashea_collection_status(uuid,date,date)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'private.get_cashea_collection_status(uuid,date,date)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.get_cashea_receivable_summary(uuid,date,date)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'private.get_cashea_receivable_summary(uuid,date,date)', 'EXECUTE'),
  'anon no puede ejecutar los reportes de Cashea'
);

-- ─── get_cashea_collection_status (10) ──────────────────────────────────────

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_collection_status('3f000000-0000-0000-0000-000000000001') $$,
  $$ VALUES ('2026-03-02'::date, 2, 1), ('2026-03-04'::date, 2, 1) $$,
  'get_cashea_collection_status agrupa solo órdenes no anuladas del negocio'
);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_collection_status('3f000000-0000-0000-0000-000000000001', '2026-03-02', '2026-03-02') $$,
  $$ VALUES ('2026-03-02'::date, 2, 1) $$,
  'Con p_from = p_to devuelve solo esa fecha'
);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_collection_status('3f000000-0000-0000-0000-000000000001', '2026-03-03') $$,
  $$ VALUES ('2026-03-04'::date, 2, 1) $$,
  'Con solo p_from devuelve las fechas desde ese día'
);

SELECT is_empty(
  $$ SELECT * FROM public.get_cashea_collection_status('3f000000-0000-0000-0000-000000000001', '2026-03-03', '2026-03-03') $$,
  'Un día solo con órdenes anuladas no aparece'
);

SELECT throws_ok(
  $$ SELECT * FROM public.get_cashea_collection_status('3f000000-0000-0000-0000-000000000002') $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'El empleado no consulta el estado de cobro de un negocio sin acceso'
);

SELECT throws_ok(
  $$ SELECT * FROM public.get_cashea_collection_status('3f000000-0000-0000-0000-000000000003') $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'Un negocio inactivo se rechaza en get_cashea_collection_status'
);

-- ─── get_cashea_receivable_summary (10) ─────────────────────────────────────

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3f000000-0000-0000-0000-000000000001') $$,
  $$ VALUES (45.75::numeric, 30.82::numeric, 2, '2026-03-02'::date, 0::numeric, 90.75::numeric, 45::numeric, 9.08::numeric, 1.45::numeric, 0.18::numeric, 4.58::numeric) $$,
  'get_cashea_receivable_summary suma pendientes y calcula el desglose por lote'
);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3f000000-0000-0000-0000-000000000001', '2026-03-03', null) $$,
  $$ VALUES (25.50::numeric, 17.19::numeric, 1, '2026-03-04'::date, 0::numeric, 50.50::numeric, 25::numeric, 5.05::numeric, 0.81::numeric, 0.10::numeric, 2.55::numeric) $$,
  'Filtrar con p_from solo incluye pendientes desde esa fecha y actualiza la más antigua'
);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3f000000-0000-0000-0000-000000000001', null, '2026-03-03') $$,
  $$ VALUES (20.25::numeric, 13.63::numeric, 1, '2026-03-02'::date, 0::numeric, 40.25::numeric, 20::numeric, 4.03::numeric, 0.64::numeric, 0.08::numeric, 2.03::numeric) $$,
  'Filtrar con p_to solo incluye pendientes hasta esa fecha'
);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3f000000-0000-0000-0000-000000000001', '2026-03-06', '2026-03-10') $$,
  $$ VALUES (0::numeric, 0::numeric, 0, null::date, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric) $$,
  'Un rango sin pendientes devuelve ceros y fecha null'
);

SELECT throws_ok(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3f000000-0000-0000-0000-000000000002') $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'El empleado no consulta el resumen de un negocio sin acceso'
);

SELECT throws_ok(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3f000000-0000-0000-0000-000000000003') $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'Un negocio inactivo se rechaza en get_cashea_receivable_summary'
);

-- Transiciones en collection_status y prueba con múltiples grupos de tasas + cupón inicial.
RESET ROLE;

UPDATE public.cashea_orders
SET status = 'collected', deposit_id = '3f000000-0000-0000-0000-000000000401', collected_at = now()
WHERE id = '3f000000-0000-0000-0000-000000000202';

UPDATE public.cashea_orders
SET status = 'voided', voided_at = now(), voided_by = 'a0000000-0000-0000-0000-000000000001',
    void_reason = 'registration_error', void_note = 'Duplicada'
WHERE id = '3f000000-0000-0000-0000-000000000206';

SELECT set_config('app.suppress_log_entry', 'true', true);
-- Dos órdenes del grupo 4/4/16/2 (una con cupón inicial $4) más una orden del grupo 5/3/16/2:
-- Grupo A (4/4/16/2): total=$117, paid=$48.40, financed=$64.60, init_coupon=$4 => svc=$4.68, iva=$0.75, islr=$0.09, adv=$2.58, net=$60.68
-- Grupo B (5/3/16/2): total=$100, paid=$40.00, financed=$60.00, init_coupon=$0 => svc=$5.00, iva=$0.80, islr=$0.10, adv=$1.80, net=$52.50
-- Total esperado: financed=$124.60, net=$113.18, count=3, oldest=2026-11-25, init_coupon=$4, total=$217, paid=$88.40, svc=$9.68, iva=$1.55, islr=$0.19, adv=$4.38
INSERT INTO public.sales (id, business_id, user_id, date)
VALUES
  ('3f000000-0000-0000-0000-000000000110', '3f000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', '2026-11-25'),
  ('3f000000-0000-0000-0000-000000000111', '3f000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', '2026-11-28'),
  ('3f000000-0000-0000-0000-000000000112', '3f000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', '2026-11-29');

SELECT pg_temp.insert_order('3f000000-0000-0000-0000-000000000210', '3f000000-0000-0000-0000-000000000001', '3f000000-0000-0000-0000-000000000110', '2026-11-25', 80, 'FC-COUPON', 'F-801', 89, 31.60, 53.40, 10, 4, 4, 4, 16, 2);
SELECT pg_temp.insert_order('3f000000-0000-0000-0000-000000000211', '3f000000-0000-0000-0000-000000000001', '3f000000-0000-0000-0000-000000000111', '2026-11-28', 80, 'FC-ROUND', 'F-802', 28, 16.80, 11.20, 0, 0, 4, 4, 16, 2);
SELECT pg_temp.insert_order('3f000000-0000-0000-0000-000000000212', '3f000000-0000-0000-0000-000000000001', '3f000000-0000-0000-0000-000000000112', '2026-11-29', 80, 'FC-RATEB', 'F-803', 100, 40, 60, 0, 0, 5, 3, 16, 2);
SELECT set_config('app.suppress_log_entry', 'false', true);

SET LOCAL ROLE authenticated;

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_collection_status('3f000000-0000-0000-0000-000000000001', '2026-03-02', '2026-03-04') $$,
  $$ VALUES ('2026-03-02'::date, 2, 2), ('2026-03-04'::date, 1, 1) $$,
  'Cobrar o anular la última pendiente deja cada día completo'
);

SELECT is_empty(
  $$ SELECT * FROM public.get_cashea_collection_status('3f000000-0000-0000-0000-000000000001', '2026-03-05', '2026-03-10') $$,
  'Las fechas sin órdenes Cashea no aparecen'
);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3f000000-0000-0000-0000-000000000001', '2026-11-23', '2026-11-28') $$,
  $$ VALUES (64.60::numeric, 60.68::numeric, 2, '2026-11-25'::date, 4.00::numeric, 117::numeric, 48.40::numeric, 4.68::numeric, 0.75::numeric, 0.09::numeric, 2.58::numeric) $$,
  'El resumen separa el cupón inicial y calcula el neto esperado por lote sin deriva de redondeo'
);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3f000000-0000-0000-0000-000000000001', '2026-11-23', '2026-11-29') $$,
  $$ VALUES (124.60::numeric, 113.18::numeric, 3, '2026-11-25'::date, 4.00::numeric, 217::numeric, 88.40::numeric, 9.68::numeric, 1.55::numeric, 0.19::numeric, 4.38::numeric) $$,
  'El resumen agrega correctamente múltiples grupos de tasas distintos'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_collection_status('3f000000-0000-0000-0000-000000000002') $$,
  $$ VALUES ('2026-01-15'::date, 1, 0) $$,
  'El otro negocio solo ve su propia orden en collection_status'
);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3f000000-0000-0000-0000-000000000002') $$,
  $$ VALUES (100::numeric, 78.60::numeric, 1, '2026-01-15'::date, 0::numeric, 100::numeric, 0::numeric, 10.00::numeric, 1.60::numeric, 0.20::numeric, 10.00::numeric) $$,
  'El otro negocio solo suma su propia orden en receivable_summary'
);

-- ─── Cierre de caja con Cashea (16) ─────────────────────────────────────────

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000004', true);

SELECT lives_ok(
  $$
    SELECT public.create_cashea_sale(
      '3a000000-0000-0000-0000-000000000001',
      '[{"product_id":"3a000000-0000-0000-0000-000000000011","quantity":1,"price_usd":185.60,"price_ves":7424.00}]'::jsonb,
      40,
      '{"order_number":"CLOSE-TODAY-1","invoice_number":"F-201","total_usd":185.60,"paid_today_usd":92.80,"financed_usd":92.80}'::jsonb
    )
  $$,
  'Se registra la Venta Cashea de $185.60 con $92.80 financiados'
);

SELECT results_eq(
  $$ SELECT total_usd, cashea_receivable_usd, cashea_voided_return_usd, net_usd FROM public.get_cash_close_summary('3a000000-0000-0000-0000-000000000001') $$,
  $$ VALUES (185.60::numeric, 92.80::numeric, 0::numeric, 92.80::numeric) $$,
  'El resumen muestra Total facturado $185.60, Por cobrar Cashea $92.80 y Total producido $92.80'
);

SELECT results_eq(
  $$ SELECT total_ves, cashea_receivable_ves, cashea_voided_return_ves, net_ves FROM public.get_cash_close_summary('3a000000-0000-0000-0000-000000000001') $$,
  $$ VALUES (7424.00::numeric, 3712.00::numeric, 0::numeric, 3712.00::numeric) $$,
  'El Por cobrar Cashea en Bs. usa la tasa de la venta (40), no la vigente (88.25)'
);

SELECT is(
  (SELECT total_produced_usd FROM public.get_dashboard_daily_metrics('3a000000-0000-0000-0000-000000000001')),
  92.80::numeric,
  'El Total producido del dashboard diario coincide con el resumen del cierre'
);

SELECT lives_ok($$ SELECT public.generate_daily_cash_close('3a000000-0000-0000-0000-000000000001') $$, 'Se genera el cierre del día con Cashea');

SELECT results_eq(
  $$
    SELECT total_usd, total_ves, cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd, cashea_voided_return_ves
    FROM public.cash_closes
    WHERE business_id = '3a000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date
  $$,
  $$ VALUES (92.80::numeric(12,2), 3712.00::numeric(12,2), 92.80::numeric(12,2), 3712.00::numeric(12,2), 0::numeric(12,2), 0::numeric(12,2)) $$,
  'El cierre guarda el Total producido descontado y el desglose Cashea'
);

SELECT lives_ok(
  $$
    SELECT public.create_cashea_sale(
      '3a000000-0000-0000-0000-000000000001',
      '[{"product_id":"3a000000-0000-0000-0000-000000000011","quantity":1,"price_usd":100,"price_ves":4000}]'::jsonb,
      40,
      '{"order_number":"CLOSE-TODAY-2","invoice_number":"F-202","total_usd":100,"paid_today_usd":40,"financed_usd":60}'::jsonb
    )
  $$,
  'Se registra una segunda Venta Cashea después del primer cierre'
);

SELECT lives_ok($$ SELECT public.generate_daily_cash_close('3a000000-0000-0000-0000-000000000001') $$, 'Se cierra por segunda vez el mismo día');

SELECT results_eq(
  $$
    SELECT total_usd, total_ves, cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd, cashea_voided_return_ves
    FROM public.cash_closes
    WHERE business_id = '3a000000-0000-0000-0000-000000000001' AND date = current_setting('test.today')::date
  $$,
  $$ VALUES (132.80::numeric(12,2), 5312.00::numeric(12,2), 152.80::numeric(12,2), 6112.00::numeric(12,2), 0::numeric(12,2), 0::numeric(12,2)) $$,
  'El segundo cierre del mismo día actualiza el Total producido y el desglose Cashea'
);

SELECT is_empty(
  $$
    SELECT * FROM public.cash_closes
    WHERE business_id = '3a000000-0000-0000-0000-000000000001' AND date < current_setting('test.today')::date
    EXCEPT SELECT * FROM historical_closes
  $$,
  'Los cierres previos no cambian'
);

SELECT results_eq(
  $$ SELECT cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd FROM public.get_cash_close_summary('3a000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 10) $$,
  $$ VALUES (10::numeric, 500::numeric, 0::numeric) $$,
  'Una orden anulada el mismo día de su venta deja de contar, con cualquier motivo'
);

SELECT results_eq(
  $$ SELECT cashea_receivable_usd, cashea_receivable_ves, cashea_voided_return_usd FROM public.get_cash_close_summary('3a000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 12) $$,
  $$ VALUES (60::numeric, 4800::numeric, 0::numeric) $$,
  'La anulación por devolución en un día posterior conserva el Por cobrar Cashea del día de la venta; Error de registro no cuenta'
);

SELECT results_eq(
  $$
    SELECT cashea_receivable_usd, cashea_voided_return_usd, cashea_voided_return_ves,
           net_usd - (total_usd - total_returns_usd), net_ves - (total_ves - total_returns_ves)
    FROM public.get_cash_close_summary('3a000000-0000-0000-0000-000000000001', current_setting('test.today')::date - 11)
  $$,
  $$ VALUES (0::numeric, 60::numeric, 4800::numeric, 60::numeric, 4800::numeric) $$,
  'El día de la anulación por devolución suma al Total producido el Cashea anulado por devolución con la tasa de la venta'
);

-- Cupón en cuota inicial en cierre de caja.
SELECT public.create_cashea_sale(
  '3a000000-0000-0000-0000-000000000001',
  '[{"product_id":"3a000000-0000-0000-0000-000000000011","quantity":1,"price_usd":89,"price_ves":3560}]'::jsonb,
  40,
  '{"order_number":"CLOSE-COUPON","invoice_number":"F-COUPON","coupon_usd":10,"initial_coupon_usd":4,"total_usd":89,"paid_today_usd":31.60,"financed_usd":53.40}'::jsonb
);

SELECT results_eq(
  $$ SELECT total_usd, net_usd, cashea_receivable_usd, cashea_receivable_ves FROM public.get_cash_close_summary('3a000000-0000-0000-0000-000000000001', current_setting('test.today')::date) $$,
  $$ VALUES (374.60::numeric, 164.40::numeric, 210.20::numeric, 8408.00::numeric) $$,
  'El cierre de caja incluye el cupón en cuota inicial dentro del Por cobrar Cashea'
);

-- Recargo/ajuste en orden Cashea respecto al precio en inventario.
SELECT public.create_cashea_sale(
  '3a000000-0000-0000-0000-000000000001',
  '[{"product_id":"3a000000-0000-0000-0000-000000000011","quantity":1,"price_usd":89,"price_ves":3560}]'::jsonb,
  40,
  '{"order_number":"CLOSE-SURCHARGE","invoice_number":"F-SURCHARGE","total_usd":90,"paid_today_usd":36,"financed_usd":54}'::jsonb
);

SELECT results_eq(
  $$ SELECT total_usd, total_ves, net_usd, net_ves, cashea_receivable_usd, cashea_receivable_ves FROM public.get_cash_close_summary('3a000000-0000-0000-0000-000000000001', current_setting('test.today')::date) $$,
  $$ VALUES (464.60::numeric, 18584.00::numeric, 200.40::numeric, 8016.00::numeric, 264.20::numeric, 10568.00::numeric) $$,
  'El cierre de caja usa la inicial cobrada (paid_today_usd) cuando el total de la orden difiere del precio en inventario'
);

SELECT is(
  (SELECT total_produced_usd FROM public.get_dashboard_daily_metrics('3a000000-0000-0000-0000-000000000001')),
  200.40::numeric,
  'El dashboard diario refleja la inicial real cobrada cuando hay diferencia entre venta y orden Cashea'
);

SELECT * FROM finish();
ROLLBACK;
