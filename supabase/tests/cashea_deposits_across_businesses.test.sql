BEGIN;

SELECT plan(28);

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
  p_status public.cashea_order_status DEFAULT 'pending',
  p_deposit_id uuid DEFAULT NULL,
  p_void_reason public.cashea_void_reason DEFAULT NULL,
  p_void_note text DEFAULT NULL
) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.cashea_orders (
    id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number,
    total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd,
    service_fee_pct, advance_fee_pct, iva_pct, islr_pct, expected_net_usd,
    status, deposit_id, collected_at, voided_at, voided_by, void_reason, void_note, created_by
  ) VALUES (
    p_id, p_business_id, p_sale_id, p_sale_date, 40, p_order_number, p_invoice_number,
    p_total_usd, p_paid_today_usd, p_financed_usd, 0, 0,
    4, 4, 16, 2,
    private.cashea_expected_net(p_total_usd, p_financed_usd, 4, 4, 16, 2, 0),
    p_status,
    p_deposit_id,
    CASE WHEN p_status = 'collected' THEN now() END,
    CASE WHEN p_status = 'voided' THEN now() END,
    CASE WHEN p_status = 'voided' THEN 'a0000000-0000-0000-0000-000000000001'::uuid END,
    p_void_reason,
    p_void_note,
    'a0000000-0000-0000-0000-000000000001'
  );
$$;

INSERT INTO public.businesses (id, name, slug)
VALUES
  ('3f000000-0000-0000-0000-000000000001', 'Negocio A Conciliación', 'negocio-a-conciliacion'),
  ('3f000000-0000-0000-0000-000000000002', 'Negocio B Conciliación', 'negocio-b-conciliacion');

INSERT INTO public.user_business_access (user_id, business_id)
VALUES
  ('a0000000-0000-0000-0000-000000000002', '3f000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000002', '3f000000-0000-0000-0000-000000000002');

INSERT INTO public.sales (id, business_id, user_id, date)
VALUES
  ('3f000000-0000-0000-0000-000000000101', '3f000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date),
  ('3f000000-0000-0000-0000-000000000102', '3f000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date),
  ('3f000000-0000-0000-0000-000000000103', '3f000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', current_setting('test.today')::date);

SELECT pg_temp.insert_order('3f000000-0000-0000-0000-000000000201', '3f000000-0000-0000-0000-000000000001', '3f000000-0000-0000-0000-000000000101', current_setting('test.today')::date, 'CONC-A1', 'F-601', 100, 40, 60);
SELECT pg_temp.insert_order('3f000000-0000-0000-0000-000000000202', '3f000000-0000-0000-0000-000000000002', '3f000000-0000-0000-0000-000000000102', current_setting('test.today')::date, 'CONC-B1', 'F-602', 200, 100, 100);
SELECT pg_temp.insert_order('3f000000-0000-0000-0000-000000000203', '3f000000-0000-0000-0000-000000000002', '3f000000-0000-0000-0000-000000000103', current_setting('test.today')::date, 'CONC-B-VOID', 'F-603', 50, 20, 30, 'voided', NULL, 'registration_error', 'Anulada');

SELECT set_config('app.suppress_log_entry', 'false', true);

SELECT ok(
  NOT has_function_privilege('anon', 'public.register_cashea_deposits_across_businesses(jsonb,numeric,date,numeric,text,uuid)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'private.register_cashea_deposits_across_businesses(jsonb,numeric,date,numeric,text,uuid)', 'EXECUTE'),
  'anon no puede ejecutar register_cashea_deposits_across_businesses'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT throws_ok(
  $$
    SELECT * FROM public.register_cashea_deposits_across_businesses(
      jsonb_build_array(
        jsonb_build_object('business_id', '3f000000-0000-0000-0000-000000000001', 'order_ids', jsonb_build_array('3f000000-0000-0000-0000-000000000201'), 'received_ves', 2000)
      ),
      2000, current_setting('test.today')::date, 40, 'REF-EMP'
    )
  $$,
  'P0001', 'Solo un administrador puede registrar un Depósito Cashea',
  'El empleado no puede registrar depósitos entre negocios'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

-- The report holds 75% of the $0.64 service VAT. Only the deposit changes.
SELECT set_config('test.adjusted_entry',
  '[{"business_id":"3f000000-0000-0000-0000-000000000001","order_ids":["3f000000-0000-0000-0000-000000000201"],
     "received_ves":2140.80,"original_net_usd":53.04,"adjustments":{"iva_withheld":0.48}}]', true);

SELECT throws_ok(
  $$ SELECT * FROM public.register_adjusted_cashea_deposits(
    current_setting('test.adjusted_entry')::jsonb, 2140.80, current_setting('test.today')::date,
    '3f000000-0000-0000-0000-000000000001', '{"other":0.48}') $$,
  'P0001', 'Ajuste de reporte Cashea inválido', 'No admite conceptos libres'
);
SELECT throws_ok(
  $$ SELECT * FROM public.register_adjusted_cashea_deposits(
    current_setting('test.adjusted_entry')::jsonb, 2140.80, current_setting('test.today')::date,
    '3f000000-0000-0000-0000-000000000001', '{"iva_withheld":0.49}') $$,
  'P0001', 'Los ajustes por negocio no coinciden con el reporte', 'No acepta importes duplicados o incompletos'
);
SELECT throws_ok(
  $$ SELECT * FROM public.register_adjusted_cashea_deposits(
    replace(current_setting('test.adjusted_entry'),'53.04','53.03')::jsonb, 2140.80, current_setting('test.today')::date,
    '3f000000-0000-0000-0000-000000000001', '{"iva_withheld":0.48}') $$,
  'P0001', 'El neto original cambió. Actualiza la conciliación', 'Rechaza el neto desactualizado'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
SELECT throws_ok(
  $$ SELECT * FROM public.register_adjusted_cashea_deposits(
    current_setting('test.adjusted_entry')::jsonb, 2140.80, current_setting('test.today')::date,
    '3f000000-0000-0000-0000-000000000001', '{"iva_withheld":0.48}') $$,
  'P0001', NULL, 'Un empleado no puede aceptar ajustes'
);
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT throws_ok(
  $$ SELECT * FROM public.register_adjusted_cashea_deposits(
    replace(current_setting('test.adjusted_entry'),'0.48','0.65')::jsonb, 2140.80, current_setting('test.today')::date,
    '3f000000-0000-0000-0000-000000000001', '{"iva_withheld":0.65}') $$,
  'P0001', 'La retención supera el IVA de las órdenes', 'No permite retener más IVA del generado'
);
SAVEPOINT refunds;
SELECT * FROM public.register_adjusted_cashea_deposits(
  replace(current_setting('test.adjusted_entry'),'"iva_withheld":0.48','"prior_cancellations":-1,"service_refund":1')::jsonb,
  2140.80, current_setting('test.today')::date, '3f000000-0000-0000-0000-000000000001',
  '{"prior_cancellations":-1,"service_refund":1}'
);
SELECT is((SELECT report_adjustments FROM public.cashea_deposits
  WHERE business_id = '3f000000-0000-0000-0000-000000000001'),
  '{"prior_cancellations":-1,"service_refund":1}'::jsonb,'Conserva los conceptos aun cuando se compensan');
ROLLBACK TO refunds;
SAVEPOINT distributed;
SELECT * FROM public.register_adjusted_cashea_deposits(
  '[{"business_id":"3f000000-0000-0000-0000-000000000001","order_ids":["3f000000-0000-0000-0000-000000000201"],
     "received_ves":2106.40,"original_net_usd":53.04,"adjustments":{"bank_errors":-0.38}},
    {"business_id":"3f000000-0000-0000-0000-000000000002","order_ids":["3f000000-0000-0000-0000-000000000202"],
     "received_ves":3450.40,"original_net_usd":86.88,"adjustments":{"bank_errors":-0.62}}]',
  5556.80, current_setting('test.today')::date, '3f000000-0000-0000-0000-000000000001', '{"bank_errors":-1}'
);
SELECT results_eq(
  $$ SELECT d.expected_net_usd, d.implied_rate, d.difference_usd FROM public.cashea_deposits d
     WHERE d.business_id IN ('3f000000-0000-0000-0000-000000000001','3f000000-0000-0000-0000-000000000002') ORDER BY 1 $$,
  $$ VALUES (52.66, 40::numeric, NULL::numeric), (86.26, 40::numeric, NULL::numeric) $$,
  'Reparte la deducción una vez y mantiene la diferencia nula sin tasa aplicada'
);
ROLLBACK TO distributed;
SELECT ok(NOT has_function_privilege('anon', 'public.register_adjusted_cashea_deposits(jsonb,numeric,date,uuid,jsonb,text,numeric,text)', 'EXECUTE'),
  'El acceso anónimo no permite registrar ajustes');
SAVEPOINT adjusted;
SELECT * FROM public.register_adjusted_cashea_deposits(
  current_setting('test.adjusted_entry')::jsonb, 2140.80, current_setting('test.today')::date,
  '3f000000-0000-0000-0000-000000000001', '{"iva_withheld":0.48}', ' Retención del reporte ', 40
);
SELECT results_eq(
  $$ SELECT d.original_net_usd, d.expected_net_usd, d.implied_rate, d.difference_usd, o.expected_net_usd, d.adjustment_note
     FROM public.cashea_orders o JOIN public.cashea_deposits d ON d.id = o.deposit_id
     WHERE o.order_number = 'CONC-A1' $$,
  $$ VALUES (53.04, 53.52, 40::numeric, 0::numeric, 53.04, 'Retención del reporte'::text) $$,
  'El depósito usa el neto ajustado y conserva los importes originales'
);
SELECT public.revert_cashea_deposit(business_id, deposit_id, 'Revisión')
FROM public.cashea_orders WHERE order_number = 'CONC-A1';
SELECT is((SELECT report_adjustments FROM public.cashea_deposits
  WHERE business_id = '3f000000-0000-0000-0000-000000000001' AND reverted_at IS NOT NULL),
  '{"iva_withheld":0.48}'::jsonb, 'La reversión conserva el ajuste');
ROLLBACK TO adjusted;
SELECT is((SELECT count(*) FROM public.cashea_deposits WHERE business_id = '3f000000-0000-0000-0000-000000000001'),
  0::bigint, 'Los rechazos no registran depósitos');

SELECT throws_ok(
  $$ SELECT * FROM public.register_cashea_deposits_across_businesses('[]'::jsonb, 1000, current_setting('test.today')::date) $$,
  'P0001', 'Selecciona al menos un negocio con Órdenes Cashea',
  'Una lista vacía de negocios se rechaza'
);

SELECT throws_ok(
  $$
    SELECT * FROM public.register_cashea_deposits_across_businesses(
      jsonb_build_array(
        jsonb_build_object('business_id', '3f000000-0000-0000-0000-000000000001', 'order_ids', jsonb_build_array('3f000000-0000-0000-0000-000000000201'), 'received_ves', 1000),
        jsonb_build_object('business_id', '3f000000-0000-0000-0000-000000000001', 'order_ids', jsonb_build_array('3f000000-0000-0000-0000-000000000201'), 'received_ves', 1000)
      ),
      2000, current_setting('test.today')::date
    )
  $$,
  'P0001', 'Un negocio está repetido en el depósito',
  'Un negocio repetido en el desglose se rechaza'
);

SELECT throws_ok(
  $$
    SELECT * FROM public.register_cashea_deposits_across_businesses(
      jsonb_build_array(
        jsonb_build_object('business_id', '3f000000-0000-0000-0000-000000000001', 'order_ids', jsonb_build_array('3f000000-0000-0000-0000-000000000201'), 'received_ves', 2000),
        jsonb_build_object('business_id', '3f000000-0000-0000-0000-000000000002', 'order_ids', jsonb_build_array('3f000000-0000-0000-0000-000000000202'), 'received_ves', 3000)
      ),
      5000.01, current_setting('test.today')::date
    )
  $$,
  'P0001', 'La suma de bolívares por negocio no coincide con el total recibido',
  'Si la suma por negocio no coincide con el total se rechaza'
);

SELECT throws_ok(
  $$
    SELECT * FROM public.register_cashea_deposits_across_businesses(
      jsonb_build_array(
        jsonb_build_object('business_id', '3f000000-0000-0000-0000-000000000001', 'order_ids', jsonb_build_array('3f000000-0000-0000-0000-000000000201'), 'received_ves', 2121.60),
        jsonb_build_object('business_id', '3f000000-0000-0000-0000-000000000002', 'order_ids', jsonb_build_array('3f000000-0000-0000-0000-000000000203'), 'received_ves', 3475.20)
      ),
      5596.80, current_setting('test.today')::date, 40, 'REF-FALLO'
    )
  $$,
  'P0001', 'Una de las Órdenes Cashea está anulada',
  'Un error en el segundo negocio revierte toda la operación'
);

SELECT results_eq(
  $$
    SELECT
      (SELECT count(*) FROM public.cashea_deposits WHERE business_id IN ('3f000000-0000-0000-0000-000000000001', '3f000000-0000-0000-0000-000000000002')),
      (SELECT status FROM public.cashea_orders WHERE id = '3f000000-0000-0000-0000-000000000201')
  $$,
  $$ VALUES (0::bigint, 'pending'::public.cashea_order_status) $$,
  'Cuando el segundo negocio falla, el primero no crea depósito ni cobra sus órdenes'
);

SELECT throws_ok(
  $$
    SELECT * FROM public.register_cashea_deposits_across_businesses(
      '[{"business_id":"3f000000-0000-0000-0000-000000000001","order_ids":["3f000000-0000-0000-0000-000000000201"],"received_ves":2121.60}]',
      2121.60, current_setting('test.today')::date, p_report_business_id => '3f000000-0000-0000-0000-000000000099'
    )
  $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'El negocio del reporte debe existir y estar autorizado'
);

CREATE TEMP TABLE created_deposits ON COMMIT DROP AS
SELECT business_id, deposit_id
FROM public.register_cashea_deposits_across_businesses(
  jsonb_build_array(
    jsonb_build_object('business_id', '3f000000-0000-0000-0000-000000000002', 'order_ids', jsonb_build_array('3f000000-0000-0000-0000-000000000202'), 'received_ves', 3475.20),
    jsonb_build_object('business_id', '3f000000-0000-0000-0000-000000000001', 'order_ids', jsonb_build_array('3f000000-0000-0000-0000-000000000201'), 'received_ves', 2121.60)
  ),
  5596.80, current_setting('test.today')::date, 40, '  REF-SEMANA-48  ', '3f000000-0000-0000-0000-000000000001'
);

SELECT results_eq(
  $$ SELECT d.business_id::text, d.report_business_id::text
     FROM public.cashea_deposits d JOIN created_deposits c ON c.deposit_id = d.id ORDER BY d.business_id $$,
  $$ VALUES ('3f000000-0000-0000-0000-000000000001', NULL::text),
            ('3f000000-0000-0000-0000-000000000002', '3f000000-0000-0000-0000-000000000001') $$,
  'Solo el depósito del otro negocio indica el origen del reporte'
);

SELECT is(
  (SELECT count(*)::integer FROM created_deposits),
  2,
  'Crea exactamente un Depósito Cashea por cada negocio involucrado'
);

SELECT results_eq(
  $$
    SELECT d.business_id::text, d.received_ves, d.expected_net_usd, d.applied_rate, d.implied_rate, d.difference_usd, d.reference
    FROM public.cashea_deposits d
    JOIN created_deposits c ON c.deposit_id = d.id AND c.business_id = d.business_id
    ORDER BY d.business_id
  $$,
  $$
    VALUES
      ('3f000000-0000-0000-0000-000000000001', 2121.60::numeric, 53.04::numeric, 40::numeric, 40::numeric, 0::numeric, 'REF-SEMANA-48'::text),
      ('3f000000-0000-0000-0000-000000000002', 3475.20::numeric, 86.88::numeric, 40::numeric, 40::numeric, 0::numeric, 'REF-SEMANA-48'::text)
  $$,
  'Cada depósito guarda sus bolívares prorrateados, su Neto esperado, tasa aplicada y referencia'
);

SELECT results_eq(
  $$
    SELECT o.id::text, o.status, o.deposit_id = c.deposit_id
    FROM public.cashea_orders o
    JOIN created_deposits c ON c.business_id = o.business_id
    WHERE o.id IN ('3f000000-0000-0000-0000-000000000201', '3f000000-0000-0000-0000-000000000202')
    ORDER BY o.id
  $$,
  $$
    VALUES
      ('3f000000-0000-0000-0000-000000000201', 'collected'::public.cashea_order_status, true),
      ('3f000000-0000-0000-0000-000000000202', 'collected'::public.cashea_order_status, true)
  $$,
  'Las órdenes de ambos negocios quedan Cobradas enlazadas a su depósito respectivo'
);

SELECT public.revert_cashea_deposit(
  '3f000000-0000-0000-0000-000000000001',
  (SELECT deposit_id FROM created_deposits WHERE business_id = '3f000000-0000-0000-0000-000000000001'),
  'Reversión independiente del negocio A'
);

SELECT results_eq(
  $$
    SELECT id::text, status
    FROM public.cashea_orders
    WHERE id IN ('3f000000-0000-0000-0000-000000000201', '3f000000-0000-0000-0000-000000000202')
    ORDER BY id
  $$,
  $$
    VALUES
      ('3f000000-0000-0000-0000-000000000201', 'pending'::public.cashea_order_status),
      ('3f000000-0000-0000-0000-000000000202', 'collected'::public.cashea_order_status)
  $$,
  'Revertir el depósito de un negocio deja intacto el depósito del otro negocio'
);

SELECT throws_ok(
  $$
    SELECT * FROM public.register_cashea_deposits_across_businesses(
      jsonb_build_array(
        jsonb_build_object('business_id', '3f000000-0000-0000-0000-000000000001', 'order_ids', jsonb_build_array('3f000000-0000-0000-0000-000000000201'), 'received_ves', 1000)
      ),
      1000, current_setting('test.today')::date + 1
    )
  $$,
  'P0001', 'La fecha del depósito no puede ser futura',
  'Reutiliza las validaciones de fecha futura de register_cashea_deposit'
);

SELECT throws_ok(
  $$
    SELECT * FROM public.register_cashea_deposits_across_businesses(
      jsonb_build_array(
        jsonb_build_object('business_id', '3f000000-0000-0000-0000-000000000001', 'order_ids', jsonb_build_array('3f000000-0000-0000-0000-000000000201'), 'received_ves', 1000.123)
      ),
      1000.12, current_setting('test.today')::date
    )
  $$,
  'P0001', 'Los bolívares recibidos admiten como máximo dos decimales',
  'Rechaza más de dos decimales en una entrada por negocio'
);

SELECT throws_ok(
  $$
    SELECT * FROM public.register_cashea_deposits_across_businesses(
      jsonb_build_array(
        jsonb_build_object('business_id', 'not-a-uuid', 'order_ids', jsonb_build_array('3f000000-0000-0000-0000-000000000201'), 'received_ves', 1000)
      ),
      1000, current_setting('test.today')::date
    )
  $$,
  'P0001', 'Cada entrada del depósito debe indicar un negocio válido',
  'Rechaza un business_id con formato inválido'
);

SELECT * FROM public.register_cashea_deposits_across_businesses(
  '[{"business_id":"3f000000-0000-0000-0000-000000000001","order_ids":["3f000000-0000-0000-0000-000000000201"],"received_ves":2121.60}]',
  2121.60, current_setting('test.today')::date, p_report_business_id => '3f000000-0000-0000-0000-000000000002'
);

SELECT is(
  (SELECT d.report_business_id FROM public.cashea_orders o JOIN public.cashea_deposits d ON o.deposit_id = d.id
   WHERE o.id = '3f000000-0000-0000-0000-000000000201'),
  '3f000000-0000-0000-0000-000000000002'::uuid,
  'Un reporte con todas las órdenes registradas en otro negocio también indica el origen'
);

SELECT * FROM finish();
ROLLBACK;
