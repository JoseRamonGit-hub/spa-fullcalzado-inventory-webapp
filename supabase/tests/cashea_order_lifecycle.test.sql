BEGIN;

SELECT plan(42);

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
    total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, iva_pct, islr_pct,
    expected_net_usd, status, deposit_id, collected_at, voided_at, voided_by, void_reason, void_note, created_by
  ) VALUES (
    p_id, p_business_id, p_sale_id, p_sale_date, 80, p_order_number, p_invoice_number,
    p_total_usd, p_paid_today_usd, p_financed_usd, 4, 4, 16, 2,
    private.cashea_expected_net(p_total_usd, p_financed_usd, 4, 4, 16, 2, 0),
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

INSERT INTO public.businesses (id, name, slug)
VALUES
  ('3b000000-0000-0000-0000-0000000000a1', 'Ciclo Cashea A', 'ciclo-cashea-a'),
  ('3b000000-0000-0000-0000-0000000000a2', 'Ciclo Cashea B', 'ciclo-cashea-b');

INSERT INTO public.user_business_access (user_id, business_id)
VALUES
  ('a0000000-0000-0000-0000-000000000002', '3b000000-0000-0000-0000-0000000000a1'),
  ('a0000000-0000-0000-0000-000000000004', '3b000000-0000-0000-0000-0000000000a2');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('3b000000-0000-0000-0000-000000000001', '3b000000-0000-0000-0000-0000000000a1', 'LIFE-01', 'Producto Ciclo 1', 20, 50, true),
  ('3b000000-0000-0000-0000-000000000002', '3b000000-0000-0000-0000-0000000000a1', 'LIFE-02', 'Producto Ciclo 2', 20, 30, true),
  ('3b000000-0000-0000-0000-000000000003', '3b000000-0000-0000-0000-0000000000a2', 'LIFE-03', 'Producto Ciclo B', 20, 50, true);

INSERT INTO public.sales (id, business_id, user_id, date, time, created_at)
VALUES (
  '3b000000-0000-0000-0000-000000000101', '3b000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-000000000002',
  current_setting('test.today')::date - 1, time '14:30:00',
  ((current_setting('test.today')::date - 1)::timestamp + time '14:30:00') AT TIME ZONE 'America/Caracas'
);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, exchange_rate, user_id, date)
VALUES
  ('3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000101', '3b000000-0000-0000-0000-000000000001', 1, 50, 4250, 85, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 1),
  ('3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000101', '3b000000-0000-0000-0000-000000000002', 1, 30, 2550, 85, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 1);

INSERT INTO public.cash_closes (business_id, date, total_usd, total_ves, exchange_rate, closed_by)
VALUES ('3b000000-0000-0000-0000-0000000000a1', current_setting('test.today')::date - 1, 80, 6800, 85, 'a0000000-0000-0000-0000-000000000001');

INSERT INTO public.sales (id, business_id, user_id, date)
VALUES ('3b000000-0000-0000-0000-000000000201', '3b000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-000000000004', current_setting('test.today')::date);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, exchange_rate, user_id)
VALUES ('3b000000-0000-0000-0000-0000000000a2', '3b000000-0000-0000-0000-000000000201', '3b000000-0000-0000-0000-000000000003', 1, 50, 4500, 90, 'a0000000-0000-0000-0000-000000000004');

INSERT INTO public.sales (id, business_id, user_id, date)
VALUES
  ('3b000000-0000-0000-0000-000000000111', '3b000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 1),
  ('3b000000-0000-0000-0000-000000000112', '3b000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 1),
  ('3b000000-0000-0000-0000-000000000113', '3b000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 1);

INSERT INTO public.transactions (business_id, sale_id, product_id, quantity, price_usd, price_ves, exchange_rate, user_id, date)
VALUES ('3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000111', '3b000000-0000-0000-0000-000000000001', 2, 50, 4000, 80, 'a0000000-0000-0000-0000-000000000002', current_setting('test.today')::date - 1);

INSERT INTO public.cashea_deposits (id, business_id, deposit_date, received_ves, expected_net_usd, created_by)
VALUES ('3b000000-0000-0000-0000-000000000401', '3b000000-0000-0000-0000-0000000000a1', current_setting('test.today')::date, 1500, 17.38, 'a0000000-0000-0000-0000-000000000001');

SELECT pg_temp.insert_order('3b000000-0000-0000-0000-000000000301', '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000111', current_setting('test.today')::date - 1, 'ADJ-TYPO', 'F-40I', 100, 40, 60);
SELECT pg_temp.insert_order('3b000000-0000-0000-0000-000000000302', '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000112', current_setting('test.today')::date - 1, 'ADJ-COLLECTED', 'F-402', 40, 20, 20, 'collected', '3b000000-0000-0000-0000-000000000401');
SELECT pg_temp.insert_order('3b000000-0000-0000-0000-000000000303', '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000113', current_setting('test.today')::date - 1, 'ADJ-TAKEN', 'F-403', 50, 20, 30);
SELECT pg_temp.insert_order('3b000000-0000-0000-0000-000000000304', '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000111', current_setting('test.today')::date - 1, 'ADJ-VOIDED', 'F-404', 100, 40, 60, 'voided', NULL, 'registration_error', 'Se registró dos veces');

CREATE TEMP TABLE closed_day ON COMMIT DROP AS
SELECT * FROM public.cash_closes
WHERE business_id = '3b000000-0000-0000-0000-0000000000a1'
  AND date = current_setting('test.today')::date - 1;

GRANT SELECT ON closed_day TO authenticated;
SELECT set_config('app.suppress_log_entry', 'false', true);

SELECT ok(
  NOT has_function_privilege('anon', 'public.attach_cashea_order(uuid,uuid,jsonb)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.adjust_cashea_order(uuid,uuid,text,text,numeric,numeric,numeric,text,numeric,numeric)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.void_cashea_order(uuid,uuid,public.cashea_void_reason,text)', 'EXECUTE'),
  'anon no puede ejecutar attach, adjust ni void de Cashea'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT set_config(
  'test.today_sale_id',
  public.create_sale(
    '3b000000-0000-0000-0000-0000000000a1',
    '[{"product_id":"3b000000-0000-0000-0000-000000000001","quantity":2,"price_usd":50,"price_ves":4500}]'::jsonb,
    90
  )::text,
  true
);

SELECT set_config(
  'test.small_sale_id',
  public.create_sale(
    '3b000000-0000-0000-0000-0000000000a1',
    '[{"product_id":"3b000000-0000-0000-0000-000000000002","quantity":1,"price_usd":30,"price_ves":2700}]'::jsonb,
    90
  )::text,
  true
);

SELECT set_config(
  'test.today_order_id',
  public.attach_cashea_order(
    '3b000000-0000-0000-0000-0000000000a1',
    current_setting('test.today_sale_id')::uuid,
    '{"order_number":" 8001 ","invoice_number":" 552-0001 ","total_usd":100,"paid_today_usd":40,"financed_usd":60}'::jsonb
  )::text,
  true
);

SELECT results_eq(
  $$
    SELECT id::text, sale_id::text, sale_date, exchange_rate, order_number, invoice_number,
           total_usd, paid_today_usd, financed_usd, service_fee_pct, advance_fee_pct, expected_net_usd, status, created_by::text
    FROM public.cashea_orders
    WHERE business_id = '3b000000-0000-0000-0000-0000000000a1' AND order_number = '8001'
  $$,
  $$
    VALUES (
      current_setting('test.today_order_id'), current_setting('test.today_sale_id'), current_setting('test.today')::date,
      90.0000::numeric(12,4), '8001'::text, '552-0001'::text, 100.00::numeric(12,2), 40.00::numeric(12,2), 60.00::numeric(12,2),
      4.00::numeric(5,2), 4.00::numeric(5,2), 53.04::numeric(12,2), 'pending'::public.cashea_order_status, 'a0000000-0000-0000-0000-000000000002'::text
    )
  $$,
  'El empleado asocia la orden a una venta de hoy con tasa, porcentajes vigentes y Neto esperado'
);

SELECT is(
  (
    SELECT o.attached_at IS NOT NULL AND o.created_at = s.created_at
    FROM public.cashea_orders o
    JOIN public.sales s ON s.business_id = o.business_id AND s.id = o.sale_id
    WHERE o.id = current_setting('test.today_order_id')::uuid
  ),
  true,
  'Asociar una orden conserva el created_at de la venta y registra attached_at'
);

SELECT is(
  (SELECT cashea_receivable_usd FROM public.get_cash_close_summary('3b000000-0000-0000-0000-0000000000a1')),
  60::numeric,
  'El resumen del día incluye lo financiado de la orden asociada'
);

SELECT throws_ok(
  $$
    SELECT public.attach_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1',
      current_setting('test.today_sale_id')::uuid,
      '{"order_number":"8002","invoice_number":"552-0002","total_usd":100,"paid_today_usd":40,"financed_usd":60}'::jsonb
    )
  $$,
  'P0001', 'Esta venta ya tiene una Orden Cashea',
  'Una venta con orden no anulada no admite otra'
);

SELECT throws_ok(
  $$
    SELECT public.attach_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1',
      '3b000000-0000-0000-0000-000000000101',
      '{"order_number":"8003","invoice_number":"552-0003","total_usd":80,"paid_today_usd":30,"financed_usd":50}'::jsonb
    )
  $$,
  'P0001', 'Solo el Administrador puede asociar una Orden Cashea a una venta de otro día',
  'El empleado no asocia a una venta de un día anterior'
);

SELECT throws_ok(
  $$
    SELECT public.attach_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1',
      '3b000000-0000-0000-0000-000000000201',
      '{"order_number":"8004","invoice_number":"552-0004","total_usd":50,"paid_today_usd":20,"financed_usd":30}'::jsonb
    )
  $$,
  'P0001', 'Venta inexistente o perteneciente a otro negocio',
  'Una venta de otro negocio se rechaza'
);

SELECT throws_ok(
  $$
    SELECT public.attach_cashea_order(
      '3b000000-0000-0000-0000-0000000000a2',
      '3b000000-0000-0000-0000-000000000201',
      '{"order_number":"8004","invoice_number":"552-0004","total_usd":50,"paid_today_usd":20,"financed_usd":30}'::jsonb
    )
  $$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'El empleado no asocia en un negocio sin acceso'
);

SELECT throws_ok(
  $$
    SELECT public.attach_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1',
      current_setting('test.small_sale_id')::uuid,
      '{"order_number":"8005","invoice_number":"552-0005","total_usd":31,"paid_today_usd":0,"financed_usd":31}'::jsonb
    )
  $$,
  'P0001', 'El Monto financiado no puede superar el total de la Venta',
  'attach_cashea_order aplica las validaciones de Orden Cashea y tope contra la venta'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
SELECT public.void_cashea_order(
  '3b000000-0000-0000-0000-0000000000a1',
  current_setting('test.today_order_id')::uuid,
  'registration_error',
  'Prueba de reasociación'
);
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT lives_ok(
  $$
    SELECT public.attach_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1',
      current_setting('test.today_sale_id')::uuid,
      '{"order_number":"8001","invoice_number":"552-0006","total_usd":100,"paid_today_usd":50,"financed_usd":50}'::jsonb
    )
  $$,
  'Con la orden anterior anulada, la venta admite otra incluso con el mismo número'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT lives_ok(
  $$
    SELECT public.attach_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1',
      '3b000000-0000-0000-0000-000000000101',
      '{"order_number":"8007","invoice_number":"552-0007","total_usd":80,"paid_today_usd":30,"financed_usd":50}'::jsonb
    )
  $$,
  'El Administrador asocia a una venta de un día anterior'
);

SELECT results_eq(
  $$
    SELECT sale_date, exchange_rate, created_at, attached_at
    FROM public.cashea_orders
    WHERE business_id = '3b000000-0000-0000-0000-0000000000a1' AND order_number = '8007'
  $$,
  $$
    VALUES (
      current_setting('test.today')::date - 1,
      85.0000::numeric(12,4),
      ((current_setting('test.today')::date - 1)::timestamp + time '14:30:00') AT TIME ZONE 'America/Caracas',
      now()
    )
  $$,
  'Asociar a una venta pasada hereda fecha, tasa y created_at exacto de la venta y registra attached_at'
);

SELECT results_eq(
  $$
    SELECT to_jsonb(c) FROM public.cash_closes c
    WHERE business_id = '3b000000-0000-0000-0000-0000000000a1' AND date = current_setting('test.today')::date - 1
  $$,
  $$ SELECT to_jsonb(c) FROM closed_day c $$,
  'Asociar a un día ya cerrado no modifica su cierre guardado'
);

SELECT is(
  (SELECT cashea_receivable_usd FROM public.get_cash_close_summary('3b000000-0000-0000-0000-0000000000a1', current_setting('test.today')::date - 1)),
  160::numeric,
  'El resumen en vivo del día cerrado refleja la orden asociada junto con las pendientes previas'
);

SELECT throws_ok(
  $$
    SELECT public.attach_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1',
      '3b000000-0000-0000-0000-000000000999',
      '{"order_number":"8008","invoice_number":"552-0008","total_usd":80,"paid_today_usd":30,"financed_usd":50}'::jsonb
    )
  $$,
  'P0001', 'Venta inexistente o perteneciente a otro negocio',
  'Una venta inexistente se rechaza'
);

SELECT public.update_cashea_settings('3b000000-0000-0000-0000-0000000000a1', 10, 10, false);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT throws_ok(
  $$
    SELECT public.adjust_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000301',
      'ADJ-401', 'F-401', 100, 30, 70, 'Se tecleó mal la inicial'
    )
  $$,
  'P0001', 'Solo un administrador puede ajustar una Orden Cashea',
  'El empleado no ajusta una Orden Cashea'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT lives_ok(
  $$
    SELECT public.adjust_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000301',
      ' ADJ-401 ', ' F-401 ', 100, 30, 70, '  Se tecleó mal la inicial  '
    )
  $$,
  'El Administrador ajusta una orden Pendiente de un día pasado cerrado'
);

SELECT results_eq(
  $$
    SELECT to_jsonb(c) FROM public.cash_closes c
    WHERE business_id = '3b000000-0000-0000-0000-0000000000a1' AND date = current_setting('test.today')::date - 1
  $$,
  $$ SELECT to_jsonb(c) FROM closed_day c $$,
  'Ajustar una orden Pendiente de un día pasado cerrado no altera el cierre guardado'
);

SELECT results_eq(
  $$
    SELECT order_number, invoice_number, total_usd, paid_today_usd, financed_usd,
           service_fee_pct, advance_fee_pct, expected_net_usd, status
    FROM public.cashea_orders
    WHERE id = '3b000000-0000-0000-0000-000000000301'
  $$,
  $$
    VALUES (
      'ADJ-401'::text, 'F-401'::text, 100::numeric(12,2), 30::numeric(12,2), 70::numeric(12,2),
      4::numeric(5,2), 4::numeric(5,2), 62.64::numeric(12,2), 'pending'::public.cashea_order_status
    )
  $$,
  'La orden guarda los datos nuevos y recalcula el Neto esperado con sus tasas copiadas'
);

SELECT results_eq(
  $$
    SELECT previous_order_number, new_order_number, previous_invoice_number, new_invoice_number,
           previous_total_usd, new_total_usd, previous_paid_today_usd, new_paid_today_usd,
           previous_financed_usd, new_financed_usd, note, created_by::text, created_at = now()
    FROM public.cashea_order_adjustments
    WHERE order_id = '3b000000-0000-0000-0000-000000000301'
  $$,
  $$
    VALUES (
      'ADJ-TYPO'::text, 'ADJ-401'::text, 'F-40I'::text, 'F-401'::text,
      100::numeric(12,2), 100::numeric(12,2), 40::numeric(12,2), 30::numeric(12,2),
      60::numeric(12,2), 70::numeric(12,2), 'Se tecleó mal la inicial'::text,
      'a0000000-0000-0000-0000-000000000001'::text, true
    )
  $$,
  'El ajuste deja la auditoría con valores anteriores y nuevos, nota, usuario y fecha'
);

SELECT throws_ok(
  $$
    SELECT public.adjust_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000301',
      'ADJ-401', 'F-401', 100, 30, 60, 'Suma que no cuadra'
    )
  $$,
  'P0001', 'Inicial más Monto financiado debe coincidir con el total de la Orden Cashea',
  'adjust_cashea_order valida los montos tipados'
);

SELECT throws_ok(
  $$
    SELECT public.adjust_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000301',
      'ADJ-401', 'F-401', 120, 10, 110, 'Financiado mayor que la venta'
    )
  $$,
  'P0001', 'El Monto financiado no puede superar el total de la Venta',
  'El Monto financiado ajustado no supera el total de la Venta'
);

SELECT throws_ok(
  $$
    SELECT public.adjust_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000301',
      'ADJ-TAKEN', 'F-401', 100, 30, 70, 'Número repetido'
    )
  $$,
  'P0001', 'Ya existe una Orden Cashea con ese número en este negocio',
  'El número de orden no se repite entre las órdenes no anuladas'
);

SELECT throws_ok(
  $$
    SELECT public.adjust_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000301',
      'ADJ-401', 'F-401', 100, 30, 70, 'Sin cambios'
    )
  $$,
  'P0001', 'El ajuste no cambia ningún dato de la Orden Cashea',
  'Un ajuste sin cambios se rechaza'
);

SELECT throws_ok(
  $$
    SELECT public.adjust_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000301',
      'ADJ-401', 'F-402', 100, 30, 70, '   '
    )
  $$,
  'P0001', 'La nota del ajuste es requerida',
  'Una nota de ajuste en blanco se rechaza'
);

SELECT throws_ok(
  $$
    SELECT public.adjust_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000302',
      'ADJ-COLLECTED', 'F-402', 40, 10, 30, 'Cobrada'
    )
  $$,
  'P0001', 'Una Orden Cashea Cobrada no se ajusta: primero revierte su depósito',
  'Una orden Cobrada no se ajusta'
);

SELECT throws_ok(
  $$
    SELECT public.adjust_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000304',
      'ADJ-VOIDED', 'F-404', 100, 30, 70, 'Anulada'
    )
  $$,
  'P0001', 'Una Orden Cashea Anulada no se ajusta',
  'Una orden Anulada no se ajusta'
);

SELECT is(
  (SELECT count(*)::integer FROM public.cashea_order_adjustments WHERE business_id = '3b000000-0000-0000-0000-0000000000a1'),
  1,
  'Los intentos rechazados no dejan auditoría'
);

SELECT throws_ok(
  $$
    SELECT public.adjust_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000301',
      'ADJ-401', 'F-401', 89, 31.60, 53.40, 'Cupón inicial mayor al cupón', 2, 4
    )
  $$,
  'P0001', 'El cupón en cuota inicial no puede superar el cupón de la orden',
  'El cupón en cuota inicial no puede superar el cupón total de la orden'
);

SELECT lives_ok(
  $$
    SELECT public.adjust_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000301',
      'ADJ-401', 'F-401', 89, 31.60, 53.40, 'Separa cupón de cuota inicial', 10, 4
    )
  $$,
  'El Administrador ajusta una orden separando el cupón en cuota inicial del monto financiado'
);

SELECT results_eq(
  $$
    SELECT total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd, advance_discount_usd, expected_net_usd
    FROM public.cashea_orders
    WHERE id = '3b000000-0000-0000-0000-000000000301'
  $$,
  $$ VALUES (89::numeric, 31.60::numeric, 53.40::numeric, 10::numeric, 4::numeric, 2.14::numeric, 51.20::numeric) $$,
  'El cupón en cuota inicial no paga 4% de adelanto y se reembolsa íntegro en el Neto esperado'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT throws_ok(
  $$
    SELECT public.void_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000301',
      'customer_return', 'El cliente devolvió la compra'
    )
  $$,
  'P0001', 'Solo un administrador puede anular una Orden Cashea',
  'El empleado no anula una Orden Cashea'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT public.void_cashea_order(
  '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000301',
  'customer_return', '  El cliente devolvió la compra  '
);

SELECT results_eq(
  $$
    SELECT status, voided_at = now(), voided_by::text, void_reason, void_note
    FROM public.cashea_orders
    WHERE id = '3b000000-0000-0000-0000-000000000301'
  $$,
  $$
    VALUES (
      'voided'::public.cashea_order_status, true,
      'a0000000-0000-0000-0000-000000000001'::text,
      'customer_return'::public.cashea_void_reason,
      'El cliente devolvió la compra'::text
    )
  $$,
  'La orden queda Anulada con quién, cuándo, motivo y nota recortada'
);

SELECT throws_ok(
  $$
    SELECT public.attach_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1',
      '3b000000-0000-0000-0000-000000000111',
      '{"order_number":"8009","invoice_number":"552-0009","total_usd":100,"paid_today_usd":40,"financed_usd":60}'::jsonb
    )
  $$,
  'P0001', 'No se puede asociar una Orden Cashea a una venta cuya orden fue anulada por devolución del cliente',
  'El Administrador no puede reasociar una Orden Cashea tras anular por devolución del cliente'
);

SELECT public.void_cashea_order(
  '3b000000-0000-0000-0000-0000000000a1',
  (
    SELECT id FROM public.cashea_orders
    WHERE business_id = '3b000000-0000-0000-0000-0000000000a1'
      AND sale_id = current_setting('test.today_sale_id')::uuid
      AND status = 'pending'
  ),
  'customer_return',
  'Devolución del mismo día'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT throws_ok(
  $$
    SELECT public.attach_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1',
      current_setting('test.today_sale_id')::uuid,
      '{"order_number":"8010","invoice_number":"552-0010","total_usd":100,"paid_today_usd":40,"financed_usd":60}'::jsonb
    )
  $$,
  'P0001', 'No se puede asociar una Orden Cashea a una venta cuya orden fue anulada por devolución del cliente',
  'El Empleado tampoco puede reasociar una Orden Cashea en venta de hoy tras devolución del cliente'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT public.void_cashea_order(
  '3b000000-0000-0000-0000-0000000000a1',
  (
    SELECT id FROM public.cashea_orders
    WHERE business_id = '3b000000-0000-0000-0000-0000000000a1'
      AND order_number = '8007'
  ),
  'registration_error',
  'Factura equivocada en venta pasada'
);

SELECT lives_ok(
  $$
    SELECT public.attach_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1',
      '3b000000-0000-0000-0000-000000000101',
      '{"order_number":"8007","invoice_number":"552-0011","total_usd":80,"paid_today_usd":30,"financed_usd":50}'::jsonb
    )
  $$,
  'El Administrador puede reasociar una Orden Cashea en una venta pasada tras anular por error de registro'
);

SELECT throws_ok(
  $$
    SELECT public.void_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000301',
      'registration_error', 'Segundo intento'
    )
  $$,
  'P0001', 'La Orden Cashea ya está anulada',
  'Una orden Anulada no se vuelve a anular'
);

SELECT throws_ok(
  $$
    SELECT public.void_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000302',
      'registration_error', 'No era Cashea'
    )
  $$,
  'P0001', 'Una Orden Cashea Cobrada no se anula: primero revierte su depósito',
  'Una orden Cobrada no se anula'
);

SELECT throws_ok(
  $$
    SELECT public.void_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000303',
      null, 'Sin motivo'
    )
  $$,
  'P0001', 'El motivo de la anulación es requerido',
  'Sin motivo se rechaza'
);

SELECT throws_ok(
  $$
    SELECT public.void_cashea_order(
      '3b000000-0000-0000-0000-0000000000a1', '3b000000-0000-0000-0000-000000000303',
      'registration_error', '   '
    )
  $$,
  'P0001', 'La nota de la anulación es requerida',
  'Una nota de anulación en blanco se rechaza'
);

SELECT throws_ok(
  $$
    SELECT public.void_cashea_order(
      '3b000000-0000-0000-0000-0000000000a2', '3b000000-0000-0000-0000-000000000303',
      'registration_error', 'Negocio equivocado'
    )
  $$,
  'P0001', 'Orden Cashea inexistente o perteneciente a otro negocio',
  'Una orden de otro negocio se rechaza al anular'
);

SELECT results_eq(
  $$
    SELECT to_jsonb(c) FROM public.cash_closes c
    WHERE business_id = '3b000000-0000-0000-0000-0000000000a1' AND date = current_setting('test.today')::date - 1
  $$,
  $$ SELECT to_jsonb(c) FROM closed_day c $$,
  'Ajustar o anular órdenes de un día cerrado no modifica su cierre guardado'
);

SELECT * FROM finish();
ROLLBACK;
