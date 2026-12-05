BEGIN;

SELECT plan(13);

SELECT set_config('app.suppress_log_entry', 'true', true);

INSERT INTO public.businesses (id, name, slug)
VALUES
  ('3e000000-0000-0000-0000-000000000001', 'Prueba saldo Cashea', 'prueba-saldo-cashea'),
  ('3e000000-0000-0000-0000-000000000002', 'Otro negocio saldo Cashea', 'otro-negocio-saldo-cashea');

INSERT INTO public.user_business_access (user_id, business_id)
VALUES ('a0000000-0000-0000-0000-000000000002', '3e000000-0000-0000-0000-000000000001');

INSERT INTO public.sales (id, business_id, user_id, date)
SELECT
  ('3e000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid,
  CASE WHEN n = 9 THEN '3e000000-0000-0000-0000-000000000002' ELSE '3e000000-0000-0000-0000-000000000001' END::uuid,
  'a0000000-0000-0000-0000-000000000002',
  '2026-03-01'::date
FROM generate_series(1, 9) n;

INSERT INTO public.cashea_deposits (id, business_id, deposit_date, received_ves, expected_net_usd, created_by)
VALUES (
  '3e000000-0000-0000-0000-000000000401', '3e000000-0000-0000-0000-000000000001',
  '2026-03-10', 1000, 14.00, 'a0000000-0000-0000-0000-000000000001'
);

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, expected_net_usd,
  status, deposit_id, collected_at, voided_at, voided_by, void_reason, void_note, created_by
)
VALUES
  (
    '3e000000-0000-0000-0000-000000000201', '3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000101',
    '2026-03-01', 80, 'SAL-COL', 'F-701', 40, 20, 20, 10, 10, 14.00,
    'collected', '3e000000-0000-0000-0000-000000000401', now(), null, null, null, null, 'a0000000-0000-0000-0000-000000000002'
  ),
  (
    '3e000000-0000-0000-0000-000000000202', '3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000102',
    '2026-02-20', 80, 'SAL-VOID', 'F-702', 40, 20, 20, 10, 10, 14.00,
    'voided', null, null, now(), 'a0000000-0000-0000-0000-000000000001', 'registration_error', 'Se registró dos veces',
    'a0000000-0000-0000-0000-000000000002'
  ),
  (
    '3e000000-0000-0000-0000-000000000209', '3e000000-0000-0000-0000-000000000002', '3e000000-0000-0000-0000-000000000109',
    '2026-01-15', 80, 'SAL-OTHER', 'F-709', 100, 0, 100, 10, 10, 81.00,
    'pending', null, null, null, null, null, null, 'a0000000-0000-0000-0000-000000000001'
  );

SELECT set_config('app.suppress_log_entry', 'false', true);

SELECT ok(
  NOT has_function_privilege('anon', 'public.get_cashea_receivable_summary(uuid, date, date)', 'EXECUTE'),
  'anon no puede ejecutar get_cashea_receivable_summary'
);

SELECT ok(
  NOT has_function_privilege('anon', 'private.get_cashea_receivable_summary(uuid, date, date)', 'EXECUTE'),
  'anon no puede ejecutar private.get_cashea_receivable_summary'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3e000000-0000-0000-0000-000000000001') $$,
  $$ VALUES (0::numeric, 0::numeric, 0, null::date, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric) $$,
  'Sin Pendientes devuelve ceros y fecha null, sin contar cobradas, anuladas ni el otro negocio'
);

RESET ROLE;

SELECT set_config('app.suppress_log_entry', 'true', true);

INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, expected_net_usd,
  status, created_by
)
VALUES
  (
    '3e000000-0000-0000-0000-000000000203', '3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000103',
    '2026-03-05', 80, 'SAL-PEND-1', 'F-703', 50.50, 25, 25.50, 10, 10, 17.19,
    'pending', 'a0000000-0000-0000-0000-000000000002'
  ),
  (
    '3e000000-0000-0000-0000-000000000204', '3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000104',
    '2026-02-27', 80, 'SAL-PEND-2', 'F-704', 40.25, 20, 20.25, 10, 10, 13.63,
    'pending', 'a0000000-0000-0000-0000-000000000002'
  );

SELECT set_config('app.suppress_log_entry', 'false', true);

SET LOCAL ROLE authenticated;

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3e000000-0000-0000-0000-000000000001') $$,
  $$ VALUES (45.75::numeric, 30.82::numeric, 2, '2026-02-27'::date, 0::numeric, 90.75::numeric, 45::numeric, 9.08::numeric, 1.45::numeric, 0.18::numeric, 4.58::numeric) $$,
  'El empleado lee el saldo, el neto esperado, la cantidad y la venta Pendiente más antigua de su negocio'
);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3e000000-0000-0000-0000-000000000001', '2026-03-01', null) $$,
  $$ VALUES (25.50::numeric, 17.19::numeric, 1, '2026-03-05'::date, 0::numeric, 50.50::numeric, 25::numeric, 5.05::numeric, 0.81::numeric, 0.10::numeric, 2.55::numeric) $$,
  'Filtrar con p_from solo incluye pendientes desde esa fecha y actualiza la más antigua'
);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3e000000-0000-0000-0000-000000000001', null, '2026-02-28') $$,
  $$ VALUES (20.25::numeric, 13.63::numeric, 1, '2026-02-27'::date, 0::numeric, 40.25::numeric, 20::numeric, 4.03::numeric, 0.64::numeric, 0.08::numeric, 2.03::numeric) $$,
  'Filtrar con p_to solo incluye pendientes hasta esa fecha'
);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3e000000-0000-0000-0000-000000000001', '2026-03-05', '2026-03-05') $$,
  $$ VALUES (25.50::numeric, 17.19::numeric, 1, '2026-03-05'::date, 0::numeric, 50.50::numeric, 25::numeric, 5.05::numeric, 0.81::numeric, 0.10::numeric, 2.55::numeric) $$,
  'Filtrar una sola fecha incluye solo las pendientes de ese día'
);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3e000000-0000-0000-0000-000000000001', '2026-02-27', '2026-03-05') $$,
  $$ VALUES (45.75::numeric, 30.82::numeric, 2, '2026-02-27'::date, 0::numeric, 90.75::numeric, 45::numeric, 9.08::numeric, 1.45::numeric, 0.18::numeric, 4.58::numeric) $$,
  'Los límites p_from y p_to son inclusivos'
);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3e000000-0000-0000-0000-000000000001', '2026-03-06', '2026-03-10') $$,
  $$ VALUES (0::numeric, 0::numeric, 0, null::date, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric) $$,
  'Un rango sin pendientes devuelve ceros y fecha null aunque existan pendientes fuera del rango'
);

SELECT throws_ok(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3e000000-0000-0000-0000-000000000002') $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'El empleado no consulta un negocio sin acceso'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3e000000-0000-0000-0000-000000000002') $$,
  $$ VALUES (100::numeric, 78.60::numeric, 1, '2026-01-15'::date, 0::numeric, 100::numeric, 0::numeric, 10.00::numeric, 1.60::numeric, 0.20::numeric, 10.00::numeric) $$,
  'El otro negocio solo suma su propia orden'
);

RESET ROLE;

UPDATE public.cashea_orders
SET status = 'collected', deposit_id = '3e000000-0000-0000-0000-000000000401', collected_at = now()
WHERE id = '3e000000-0000-0000-0000-000000000204';

SET LOCAL ROLE authenticated;

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3e000000-0000-0000-0000-000000000001') $$,
  $$ VALUES (25.50::numeric, 17.19::numeric, 1, '2026-03-05'::date, 0::numeric, 50.50::numeric, 25::numeric, 5.05::numeric, 0.81::numeric, 0.10::numeric, 2.55::numeric) $$,
  'Cobrar la Pendiente más antigua la saca del saldo y mueve la antigüedad'
);

RESET ROLE;

SELECT set_config('app.suppress_log_entry', 'true', true);
-- Caso real: 8 órdenes de Full Calzado del 23–29/11 con una orden con cupón ($89, inicial $31.60, cupón inicial $4, financiado $53.40).
-- Suma de IVA por orden = $2.42, pero el IVA sobre el total del lote ($376 * 4% = $15.04) es $2.41; neto de lote = $198.05.
INSERT INTO public.cashea_orders (
  id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
  total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd,
  service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd, status, created_by
)
VALUES
  ('3e000000-0000-0000-0000-000000000205', '3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000105',
   '2026-11-25', 80, 'FC-COUPON', 'F-801', 89, 31.60, 53.40, 10, 4, 4, 4, 16, 2, 51.20, 'pending', 'a0000000-0000-0000-0000-000000000002'),
  ('3e000000-0000-0000-0000-000000000206', '3e000000-0000-0000-0000-000000000001', '3e000000-0000-0000-0000-000000000106',
   '2026-11-28', 80, 'FC-ROUND', 'F-802', 28, 16.80, 11.20, 0, 0, 4, 4, 16, 2, 9.47, 'pending', 'a0000000-0000-0000-0000-000000000002');
SELECT set_config('app.suppress_log_entry', 'false', true);

SET LOCAL ROLE authenticated;

SELECT results_eq(
  $$ SELECT * FROM public.get_cashea_receivable_summary('3e000000-0000-0000-0000-000000000001', '2026-11-23', '2026-11-29') $$,
  $$ VALUES (64.60::numeric, 60.68::numeric, 2, '2026-11-25'::date, 4.00::numeric, 117::numeric, 48.40::numeric, 4.68::numeric, 0.75::numeric, 0.09::numeric, 2.58::numeric) $$,
  'El resumen separa el cupón inicial del monto financiado y calcula el neto esperado por lote sin deriva de redondeo'
);

SELECT * FROM finish();
ROLLBACK;
