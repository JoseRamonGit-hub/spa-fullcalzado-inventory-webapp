-- Contratos de tasas de cambio y precisión monetaria exacta (ADR 0008, 0012, 0014).

begin;

select no_plan();

-- Privilegios iniciales: api expone solo lectura en vista y RPCs sin SECURITY DEFINER.
select ok(
  not has_table_privilege('anon', 'api.exchange_rates', 'select')
  and not has_table_privilege('authenticated', 'api.exchange_rates', 'insert, update, delete')
  and has_table_privilege('authenticated', 'api.exchange_rates', 'select'),
  'La vista api.exchange_rates es solo lectura para authenticated y bloqueada para anon'
);

select ok(
  not has_function_privilege('anon', 'api.get_current_exchange_rate(uuid)', 'execute')
  and not has_function_privilege('anon', 'api.record_exchange_rate(uuid, numeric, public.exchange_modes)', 'execute')
  and has_function_privilege('authenticated', 'api.get_current_exchange_rate(uuid)', 'execute')
  and has_function_privilege('authenticated', 'api.record_exchange_rate(uuid, numeric, public.exchange_modes)', 'execute'),
  'Las RPC de tasas en api requieren sesión autenticada'
);

select ok(
  not has_function_privilege('authenticated', 'private.current_exchange_rate(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.usd_to_ves(numeric, numeric)', 'execute')
  and not has_function_privilege('authenticated', 'private.ves_to_usd(numeric, numeric)', 'execute')
  and not has_function_privilege('authenticated', 'private.allocate_ves_amounts(numeric[], numeric)', 'execute'),
  'Los helpers internos de tasas y aritmética monetaria no son invocables directamente por clientes'
);

-- Aritmética decimal exacta y redondeo de empates alejándose de cero (ADR 0008).
select is(private.round_money(10.075), 10.08::numeric, 'Empate positivo 10.075 redondea alejándose de cero a 10.08');
select is(private.round_money(-10.075), -10.08::numeric, 'Empate negativo -10.075 redondea alejándose de cero a -10.08');
select is(private.round_money(0.005), 0.01::numeric, 'Empate positivo mínimo 0.005 redondea a 0.01');
select is(private.round_money(-0.005), -0.01::numeric, 'Empate negativo mínimo -0.005 redondea a -0.01');

select is(
  private.usd_to_ves(49.20, 91.2345),
  4488.74::numeric,
  'Tres pares de $16.40 juntos ($49.20) a 91.2345 Bs/USD equivalen a Bs 4488.74'
);

select is(
  private.allocate_ves_amounts(array[49.20], 91.2345),
  array[4488.74]::numeric[],
  'Un renglón de $49.20 a 91.2345 Bs/USD conserva Bs 4488.74'
);

select is(
  private.allocate_ves_amounts(array[16.40, 16.40, 16.40], 91.2345),
  array[1496.25, 1496.25, 1496.24]::numeric[],
  'Tres renglones separados de $16.40 distribuyen céntimos de forma determinista'
);

select is(
  (select sum(amount) from unnest(private.allocate_ves_amounts(array[16.40, 16.40, 16.40], 91.2345)) as amount),
  4488.74::numeric,
  'Tres renglones separados de $16.40 a 91.2345 Bs/USD suman exactamente Bs 4488.74'
);

select is(
  private.ves_to_usd(1007.50, 100),
  10.08::numeric,
  'Bs 1007.50 a 100 Bs/USD equivalen a $10.08 (empate positivo)'
);

select is(
  private.ves_to_usd(-1007.50, 100),
  -10.08::numeric,
  'Bs -1007.50 a 100 Bs/USD equivalen a -$10.08 (empate negativo)'
);

select is(
  private.ves_to_usd(100.50, 100),
  1.01::numeric,
  'Bs 100.50 a 100 Bs/USD equivalen a $1.01 (sin deriva binaria de 1.005)'
);

select is(
  private.usd_to_ves(0.01, 0.5),
  0.01::numeric,
  '$0.01 a 0.5 Bs/USD redondea el empate positivo a Bs 0.01'
);

select is(
  private.usd_to_ves(-0.01, 0.5),
  -0.01::numeric,
  '-$0.01 a 0.5 Bs/USD redondea el empate negativo a Bs -0.01'
);

select is(
  private.allocate_ves_amounts(array[-16.40, -16.40, -16.40], 91.2345),
  array[-1496.25, -1496.25, -1496.24]::numeric[],
  'La distribución de céntimos es simétrica para importes negativos'
);

select throws_ok(
  $$ select private.usd_to_ves(16.405, 91.2345) $$,
  'P0001',
  'El importe en USD admite como máximo dos decimales',
  'Rechaza importes en USD con más de dos decimales'
);

select throws_ok(
  $$ select private.ves_to_usd(1007.501, 100) $$,
  'P0001',
  'El importe en bolívares admite como máximo dos decimales',
  'Rechaza importes en Bs con más de dos decimales'
);

select throws_ok(
  $$ select private.usd_to_ves(49.20, 91.23456) $$,
  'P0001',
  'La tasa de cambio admite como máximo cuatro decimales',
  'Rechaza tasas con más de cuatro decimales'
);

-- Preparar negocios y operaciones históricas para comprobar aislamiento, fuente única y no recálculo.
select set_config('app.suppress_log_entry', 'true', true);

insert into public.businesses (id, name, slug, is_active)
values
  ('45000000-0000-0000-0000-000000000001', 'Tienda Sin Tasa', 'tienda-sin-tasa-145', true),
  ('45000000-0000-0000-0000-000000000002', 'Tienda Inactiva 145', 'tienda-inactiva-145', false);

insert into public.products (id, business_id, code, description, stock, price_usd, active)
values (
  '45000000-0000-0000-0000-000000000011',
  '10000000-0000-0000-0000-000000000001',
  'PREC-1640',
  'Calzado precisión $16.40',
  20,
  16.40,
  true
);

select set_config('app.suppress_log_entry', 'false', true);

create temp table past_operations_before on commit drop as
select
  (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from public.transactions t) as transactions,
  (select coalesce(jsonb_agg(to_jsonb(r) order by r.id), '[]'::jsonb) from public.returns r) as returns,
  (select coalesce(jsonb_agg(to_jsonb(c) order by c.id), '[]'::jsonb) from public.cashea_orders c) as cashea_orders,
  (select coalesce(jsonb_agg(to_jsonb(cc) order by cc.id), '[]'::jsonb) from public.cash_closes cc) as cash_closes,
  (select rate from private.current_exchange_rate('10000000-0000-0000-0000-000000000002')) as estilos_rate_before,
  (select count(*)::integer from public.exchange_rates where business_id = '10000000-0000-0000-0000-000000000002') as estilos_count_before;

grant select on past_operations_before to authenticated;

set local role authenticated;

-- Sin identidad autenticada se rechaza lectura y escritura.
select throws_ok(
  $$ select * from api.get_current_exchange_rate('10000000-0000-0000-0000-000000000001') $$,
  'P0001',
  'Usuario no autenticado',
  'Sin identidad autenticada no se puede consultar la tasa vigente'
);

select throws_ok(
  $$ select * from api.record_exchange_rate('10000000-0000-0000-0000-000000000001', 91.2345) $$,
  'P0001',
  'Usuario no autenticado',
  'Sin identidad autenticada no se puede registrar una tasa'
);

-- Empleado asignado únicamente a Full Calzado (...0001).
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

select throws_ok(
  $$ select * from api.get_current_exchange_rate('10000000-0000-0000-0000-000000000002') $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'El empleado no puede consultar la tasa vigente de otra tienda'
);

select throws_ok(
  $$ select * from api.record_exchange_rate('10000000-0000-0000-0000-000000000002', 91.2345) $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'El empleado no puede registrar una tasa en otra tienda'
);

select is_empty(
  $$ select id from api.exchange_rates where business_id = '10000000-0000-0000-0000-000000000002' $$,
  'La vista api.exchange_rates no expone historial de tiendas fuera del alcance'
);

select throws_ok(
  $$ select * from api.record_exchange_rate('10000000-0000-0000-0000-000000000001', 0) $$,
  'P0001',
  'La tasa de cambio debe ser mayor a 0',
  'No se permite registrar una tasa menor o igual a cero'
);

select throws_ok(
  $$ select * from api.record_exchange_rate('10000000-0000-0000-0000-000000000001', 91.23456) $$,
  'P0001',
  'La tasa de cambio admite como máximo cuatro decimales',
  'No se permite registrar una tasa con más de cuatro decimales'
);

-- Registrar 91.2345 en Full Calzado conserva los cuatro decimales y el autor real.
select results_eq(
  $$ select business_id, rate, source, updated_by
     from api.record_exchange_rate('10000000-0000-0000-0000-000000000001', 91.2345, 'manual') $$,
  $$ values (
    '10000000-0000-0000-0000-000000000001'::uuid,
    91.2345::numeric,
    'manual'::public.exchange_modes,
    'a0000000-0000-0000-0000-000000000002'::uuid
  ) $$,
  'api.record_exchange_rate registra tasa con cuatro decimales y autor derivado de auth.uid()'
);

select results_eq(
  $$ select rate from api.get_current_exchange_rate('10000000-0000-0000-0000-000000000001') $$,
  $$ values (91.2345::numeric) $$,
  'api.get_current_exchange_rate devuelve la nueva tasa vigente de la tienda'
);

select results_eq(
  $$ select rate from api.exchange_rates
     where business_id = '10000000-0000-0000-0000-000000000001'
     order by updated_at desc, id desc limit 1 $$,
  $$ values (91.2345::numeric) $$,
  'El historial en api.exchange_rates coloca primero la tasa recién registrada'
);

select results_eq(
  $$ select exchange_rate from public.get_dashboard_daily_metrics('10000000-0000-0000-0000-000000000001') $$,
  $$ values (91.2345::numeric) $$,
  'El Dashboard comparte la misma fuente única de tasa vigente por Negocio'
);

-- Registrar una tasa no altera operaciones pasadas ni otra tienda.
reset role;

select results_eq(
  $$ select
       (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from public.transactions t),
       (select coalesce(jsonb_agg(to_jsonb(r) order by r.id), '[]'::jsonb) from public.returns r),
       (select coalesce(jsonb_agg(to_jsonb(c) order by c.id), '[]'::jsonb) from public.cashea_orders c),
       (select coalesce(jsonb_agg(to_jsonb(cc) order by cc.id), '[]'::jsonb) from public.cash_closes cc),
       (select rate from private.current_exchange_rate('10000000-0000-0000-0000-000000000002')),
       (select count(*)::integer from public.exchange_rates where business_id = '10000000-0000-0000-0000-000000000002')
  $$,
  $$ select transactions, returns, cashea_orders, cash_closes, estilos_rate_before, estilos_count_before
     from past_operations_before $$,
  'Registrar una tasa no altera operaciones pasadas ni las tasas de otra tienda'
);

-- Revocar el último negocio revoca operations.use y bloquea consulta y registro.
delete from public.user_business_access where user_id = 'a0000000-0000-0000-0000-000000000002';

set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

select throws_ok(
  $$ select * from api.get_current_exchange_rate('10000000-0000-0000-0000-000000000001') $$,
  'P0001',
  'Rol sin permisos operativos',
  'Sin permiso operativo se rechaza consultar la tasa vigente'
);

select throws_ok(
  $$ select * from api.record_exchange_rate('10000000-0000-0000-0000-000000000001', 92) $$,
  'P0001',
  'Rol sin permisos operativos',
  'Sin permiso operativo se rechaza registrar una tasa'
);

select is_empty(
  $$ select id from api.exchange_rates $$,
  'Sin permiso operativo el historial de tasas devuelve cero filas'
);

-- Administrador: negocio sin tasa devuelve vacío (no error) y negocio inactivo se rechaza.
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

select is_empty(
  $$ select * from api.get_current_exchange_rate('45000000-0000-0000-0000-000000000001') $$,
  'Un negocio autorizado sin tasas registradas devuelve cero filas'
);

select throws_ok(
  $$ select * from api.get_current_exchange_rate('45000000-0000-0000-0000-000000000002') $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'Un negocio inactivo se rechaza al consultar la tasa vigente'
);

select throws_ok(
  $$ select * from api.record_exchange_rate('45000000-0000-0000-0000-000000000002', 91.2345) $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'Un negocio inactivo se rechaza al registrar una tasa'
);

-- Paridad de operación real: devolución de tres pares de $16.40 a 91.2345 Bs/USD juntos y en renglones separados.
select set_config(
  'test.return_grouped',
  public.process_return(
    '10000000-0000-0000-0000-000000000001',
    'refund',
    '[{"product_id":"45000000-0000-0000-0000-000000000011","quantity":3,"price_usd":16.40,"price_ves":1496.25}]'::jsonb,
    null,
    91.2345,
    'Tres pares juntos'
  )::text,
  true
);

select set_config(
  'test.return_split',
  public.process_return(
    '10000000-0000-0000-0000-000000000001',
    'refund',
    '[
      {"product_id":"45000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40,"price_ves":1496.25},
      {"product_id":"45000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40,"price_ves":1496.25},
      {"product_id":"45000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40,"price_ves":1496.25}
    ]'::jsonb,
    null,
    91.2345,
    'Tres pares separados'
  )::text,
  true
);

select results_eq(
  $$ select
       (current_setting('test.return_grouped')::jsonb->>'credit_usd')::numeric,
       (current_setting('test.return_grouped')::jsonb->>'credit_ves')::numeric,
       (current_setting('test.return_split')::jsonb->>'credit_usd')::numeric,
       (current_setting('test.return_split')::jsonb->>'credit_ves')::numeric $$,
  $$ values (49.20::numeric, 4488.74::numeric, 49.20::numeric, 4488.74::numeric) $$,
  'Tres pares de $16.40 a 91.2345 Bs/USD registran $49.20 y Bs 4488.74 tanto juntos como en renglones separados'
);

-- Paridad de conversión Bs -> USD en depósito Cashea: Bs 1007.50 a 100 Bs/USD = $10.08.
select set_config(
  'test.cashea_sale_145',
  public.create_cashea_sale(
    '10000000-0000-0000-0000-000000000001',
    '[{"product_id":"45000000-0000-0000-0000-000000000011","quantity":1,"price_usd":16.40,"price_ves":1496.25}]'::jsonb,
    91.2345,
    '{"order_number":"PREC-145-1","invoice_number":"F-PREC-145","total_usd":16.40,"paid_today_usd":6.40,"financed_usd":10.00}'::jsonb
  )::text,
  true
);

select set_config(
  'test.deposit_145',
  public.register_cashea_deposit(
    '10000000-0000-0000-0000-000000000001',
    array[(select id from public.cashea_orders where sale_id = current_setting('test.cashea_sale_145')::uuid)],
    1007.50,
    (now() at time zone 'America/Caracas')::date,
    100,
    'REF-145-TIE'
  )::text,
  true
);

select results_eq(
  $$ select expected_net_usd - difference_usd
     from public.cashea_deposits
     where id = current_setting('test.deposit_145')::uuid $$,
  $$ values (10.08::numeric) $$,
  'Un depósito de Bs 1007.50 a 100 Bs/USD reconoce $10.08 equivalentes en PostgreSQL'
);

select * from finish();

rollback;
