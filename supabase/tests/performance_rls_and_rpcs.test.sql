BEGIN;

SELECT plan(8);

SELECT set_config('app.suppress_log_entry', 'true', true);
SELECT set_config('test.today', (now() AT TIME ZONE 'America/Caracas')::date::text, true);

SELECT ok(
  NOT has_function_privilege('anon', 'private.accessible_business_ids()', 'EXECUTE'),
  'anon cannot execute private.accessible_business_ids'
);

UPDATE public.users
SET is_active = false
WHERE id = 'a0000000-0000-0000-0000-000000000004';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000004', true);

SELECT is(
  private.accessible_business_ids(),
  ARRAY[]::uuid[],
  'inactive user gets empty accessible_business_ids'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT is(
  private.accessible_business_ids(),
  ARRAY['10000000-0000-0000-0000-000000000001'::uuid],
  'single-business employee gets only assigned business id'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000003', true);

SELECT is(
  cardinality(private.accessible_business_ids()),
  2,
  'multi-business user gets all assigned business ids'
);

RESET ROLE;

UPDATE public.users
SET is_active = true
WHERE id = 'a0000000-0000-0000-0000-000000000004';

INSERT INTO public.businesses (id, name, slug, is_active)
VALUES ('5f000000-0000-0000-0000-000000000001', 'Negocio inactivo cierre', 'negocio-inactivo-cierre', false);

INSERT INTO public.products (id, business_id, code, description, stock, price_usd, active)
VALUES
  ('5f000000-0000-0000-0000-000000000011', '5f000000-0000-0000-0000-000000000001', 'INACT-01', 'Producto negocio inactivo', 10, 25, true),
  ('5f000000-0000-0000-0000-000000000021', '10000000-0000-0000-0000-000000000001', 'STAG-FIRST', 'Sin salidas', 4, 15, true),
  ('5f000000-0000-0000-0000-000000000022', '10000000-0000-0000-0000-000000000001', 'STAG-EMPTY', 'Sin movimientos positivos', 0, 15, true),
  ('5f000000-0000-0000-0000-000000000023', '10000000-0000-0000-0000-000000000001', 'BOTH-LOW', 'Alerta combinada bajo', 0, 15, true);

INSERT INTO public.transactions (business_id, product_id, quantity, price_usd, price_ves, exchange_rate, user_id, date)
VALUES (
  '5f000000-0000-0000-0000-000000000001',
  '5f000000-0000-0000-0000-000000000011',
  1,
  25,
  2250,
  90,
  'a0000000-0000-0000-0000-000000000001',
  current_setting('test.today')::date - 2
);

INSERT INTO public.inventory_movements (
  id, business_id, type, product_id, quantity, user_id, date, time, stock_before, price_usd
)
VALUES (
  '5f000000-0000-0000-0000-000000000101',
  '10000000-0000-0000-0000-000000000001',
  'entry',
  '5f000000-0000-0000-0000-000000000021',
  4,
  'a0000000-0000-0000-0000-000000000001',
  '2024-01-10',
  '10:00',
  0,
  15
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT throws_ok(
  $$ SELECT * FROM public.get_unclosed_cash_close_days('5f000000-0000-0000-0000-000000000001') $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'admin cannot query unclosed cash close days for an inactive business'
);

SELECT results_eq(
  $$
    SELECT stagnant_since, stagnant_days
    FROM private.get_product_stagnation(
      '10000000-0000-0000-0000-000000000001',
      '5f000000-0000-0000-0000-000000000021',
      '2024-02-15'
    )
  $$,
  $$ VALUES (date '2024-01-10', 35) $$,
  'single-product stagnation falls back to first positive stock movement when no exit exists'
);

SELECT is_empty(
  $$
    SELECT *
    FROM private.get_product_stagnation(
      '10000000-0000-0000-0000-000000000001',
      '5f000000-0000-0000-0000-000000000022',
      '2024-02-15'
    )
  $$,
  'single-product stagnation returns empty when product has no exit or positive stock movement'
);

SELECT results_eq(
  $$
    SELECT alert_type, count(*)::integer
    FROM private.get_product_stock_alerts(
      '10000000-0000-0000-0000-000000000001',
      null,
      1,
      '2024-02-15'
    )
    GROUP BY alert_type
    ORDER BY alert_type
  $$,
  $$ VALUES ('low_stock'::text, 1), ('stagnant'::text, 1) $$,
  'combined stock alerts branch returns both alert types bounded by p_limit'
);

SELECT * FROM finish();
ROLLBACK;
