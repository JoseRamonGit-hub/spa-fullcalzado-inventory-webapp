BEGIN;

SELECT plan(10);
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

INSERT INTO public.businesses (id, name, slug)
VALUES
  ('10300000-0000-4000-8000-000000000001', 'Cashea Vigente', 'cashea-vigente'),
  ('10300000-0000-4000-8000-000000000002', 'Otro Negocio Cashea', 'otro-negocio-cashea');

INSERT INTO public.products (id, business_id, code, description, stock, price_usd)
VALUES
  ('10300000-0000-4000-8000-000000000011', '10300000-0000-4000-8000-000000000001', 'CV-01', 'Producto original', 10, 25),
  ('10300000-0000-4000-8000-000000000012', '10300000-0000-4000-8000-000000000001', 'CV-02', 'Producto de cambio', 5, 35);

INSERT INTO public.sales (id, business_id, user_id)
VALUES ('10300000-0000-4000-8000-000000000021', '10300000-0000-4000-8000-000000000002', 'a0000000-0000-0000-0000-000000000001');

SET LOCAL ROLE authenticated;

SELECT set_config(
  'test.live_sale',
  public.create_cashea_sale(
    '10300000-0000-4000-8000-000000000001',
    '[{"product_id":"10300000-0000-4000-8000-000000000011","quantity":3,"price_usd":25,"price_ves":2000}]',
    80,
    '{"order_number":"CV-ORD-1","invoice_number":"CV-F-1","total_usd":75,"paid_today_usd":30,"financed_usd":45}'
  )::text,
  true
);

SELECT set_config('test.live_order', to_jsonb(o)::text, true)
FROM public.cashea_orders o WHERE o.sale_id = current_setting('test.live_sale')::uuid;

SELECT set_config(
  'test.live_exchange',
  public.process_return(
    p_business_id => '10300000-0000-4000-8000-000000000001',
    p_type => 'exchange',
    p_returned_items => '[{"product_id":"10300000-0000-4000-8000-000000000011","quantity":1,"price_usd":25,"price_ves":2500}]',
    p_new_items => '[{"product_id":"10300000-0000-4000-8000-000000000012","quantity":1,"price_usd":35,"price_ves":3500}]',
    p_exchange_rate => 100,
    p_origin_sale_id => current_setting('test.live_sale')::uuid,
    p_pending_cashea_order_id => (current_setting('test.live_order')::jsonb->>'id')::uuid
  )::text,
  true
);

SELECT set_config(
  'test.live_refund',
  public.process_return(
    p_business_id => '10300000-0000-4000-8000-000000000001',
    p_type => 'refund',
    p_returned_items => '[{"product_id":"10300000-0000-4000-8000-000000000011","quantity":1,"price_usd":25,"price_ves":2500}]',
    p_exchange_rate => 100,
    p_origin_sale_id => current_setting('test.live_sale')::uuid,
    p_pending_cashea_order_id => (current_setting('test.live_order')::jsonb->>'id')::uuid
  )::text,
  true
);

SELECT results_eq(
  $$
    SELECT origin_sale_id, origin_cashea_order_id, type::text, credit_usd, difference_usd, difference_ves
    FROM public.returns
    WHERE id IN (
      (current_setting('test.live_exchange')::jsonb->>'id')::uuid,
      (current_setting('test.live_refund')::jsonb->>'id')::uuid
    )
    ORDER BY type::text
  $$,
  $$
    VALUES
      (current_setting('test.live_sale')::uuid, NULL::uuid, 'exchange', 25::numeric, 10::numeric, 1000::numeric),
      (current_setting('test.live_sale')::uuid, NULL::uuid, 'refund', 25::numeric, -25::numeric, -2500::numeric)
  $$,
  'Vincula el Cambio y la Devolución parcial a la Venta con sus diferencias exactas'
);

SELECT results_eq(
  $$ SELECT stock FROM public.products
     WHERE business_id = '10300000-0000-4000-8000-000000000001' ORDER BY code $$,
  $$ VALUES (9), (4) $$,
  'El inventario registra las dos entradas y la salida por Cambio'
);

SELECT results_eq(
  $$
    SELECT type::text, return_id
    FROM public.get_product_history('10300000-0000-4000-8000-000000000001', '10300000-0000-4000-8000-000000000011')
    WHERE return_id IS NOT NULL
    UNION ALL
    SELECT type::text, return_id
    FROM public.get_product_history('10300000-0000-4000-8000-000000000001', '10300000-0000-4000-8000-000000000012')
    WHERE return_id IS NOT NULL
    ORDER BY 1, 2
  $$,
  $$
    SELECT * FROM (VALUES
      ('exit', (current_setting('test.live_exchange')::jsonb->>'id')::uuid),
      ('return', (current_setting('test.live_exchange')::jsonb->>'id')::uuid),
      ('return', (current_setting('test.live_refund')::jsonb->>'id')::uuid)
    ) AS expected(type, return_id)
    ORDER BY 1, 2
  $$,
  'El Historial de producto vincula las entradas y la salida a sus Devoluciones'
);

SELECT is(
  (SELECT status::text FROM public.cashea_orders WHERE sale_id = current_setting('test.live_sale')::uuid),
  'pending',
  'La Orden Cashea sigue Pendiente'
);

SELECT is(
  (SELECT to_jsonb(o) FROM public.cashea_orders o WHERE o.sale_id = current_setting('test.live_sale')::uuid),
  current_setting('test.live_order')::jsonb,
  'La Orden Cashea conserva íntegros sus datos'
);

SELECT throws_ok(
  $$
    SELECT public.process_return(
      '10300000-0000-4000-8000-000000000001', 'refund',
      '[{"product_id":"10300000-0000-4000-8000-000000000011","quantity":1,"price_usd":25,"price_ves":2500}]',
      p_exchange_rate => 100,
      p_origin_sale_id => '10300000-0000-4000-8000-000000000099'
    )
  $$,
  'P0001', 'Venta original inexistente o perteneciente a otro negocio',
  'Rechaza una Venta original inexistente'
);

SELECT throws_ok(
  $$
    SELECT public.process_return(
      '10300000-0000-4000-8000-000000000001', 'refund',
      '[{"product_id":"10300000-0000-4000-8000-000000000011","quantity":1,"price_usd":25,"price_ves":2500}]',
      p_exchange_rate => 100,
      p_origin_sale_id => '10300000-0000-4000-8000-000000000021'
    )
  $$,
  'P0001', 'Venta original inexistente o perteneciente a otro negocio',
  'Rechaza una Venta original de otro Negocio'
);

SELECT is(
  (SELECT count(*)::integer FROM public.returns WHERE business_id = '10300000-0000-4000-8000-000000000001'),
  2,
  'Las Ventas inválidas no crean devoluciones'
);

SELECT lives_ok(
  $$
    SELECT public.process_return(
      '10300000-0000-4000-8000-000000000001', 'refund',
      '[{"product_id":"10300000-0000-4000-8000-000000000011","quantity":1,"price_usd":25,"price_ves":2500}]',
      p_exchange_rate => 100, p_origin_sale_id => NULL
    )
  $$,
  'Acepta una Devolución sin Venta original con NULL explícito'
);

SELECT public.register_cashea_deposit(
  '10300000-0000-4000-8000-000000000001',
  ARRAY[(current_setting('test.live_order')::jsonb->>'id')::uuid],
  3500, (now() AT TIME ZONE 'America/Caracas')::date, 100
);

SELECT throws_ok(
  $$
    SELECT public.process_return(
      '10300000-0000-4000-8000-000000000001', 'refund',
      '[{"product_id":"10300000-0000-4000-8000-000000000011","quantity":1,"price_usd":25,"price_ves":2500}]',
      p_exchange_rate => 100,
      p_origin_sale_id => current_setting('test.live_sale')::uuid,
      p_pending_cashea_order_id => (current_setting('test.live_order')::jsonb->>'id')::uuid
    )
  $$,
  'P0001', 'La Orden Cashea ya no está pendiente para esta Venta',
  'El asistente no puede confirmar después de registrar el Depósito Cashea'
);

SELECT * FROM finish();
ROLLBACK;
