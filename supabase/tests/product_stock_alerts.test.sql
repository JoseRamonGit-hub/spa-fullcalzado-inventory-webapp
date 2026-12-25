-- Alertas compactas de Stock bajo y Productos estancados.

begin;

select no_plan();
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select set_config('app.suppress_log_entry', 'true', true);

insert into public.products (id, business_id, code, description, stock, price_usd, active)
values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'LOW-0', 'Sin stock', 0, 10, true),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'LOW-1', 'Una unidad', 1, 10, true),
  ('40000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'LOW-2', 'Dos unidades', 2, 10, true),
  ('40000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'LOW-3A', 'Tres unidades A', 3, 10, true),
  ('40000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 'LOW-3B', 'Tres unidades B', 3, 10, true),
  ('40000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001', 'LOW-3C', 'Tres unidades C', 3, 10, true),
  ('40000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000001', 'LOW-OFF', 'Inactivo', 0, 10, false),
  ('40000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000001', 'LOW-4', 'Fuera de umbral', 4, 10, true),
  ('40000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000001', 'ST-A', 'Estancado activo', 5, 10, true),
  ('40000000-0000-0000-0000-000000000012', '10000000-0000-0000-0000-000000000001', 'ST-B', 'Estancado inactivo', 2, 10, false),
  ('40000000-0000-0000-0000-000000000013', '10000000-0000-0000-0000-000000000001', 'ST-C', 'Salida en el límite', 5, 10, true),
  ('40000000-0000-0000-0000-000000000014', '10000000-0000-0000-0000-000000000001', 'ST-D', 'Salida antigua', 5, 10, true),
  ('40000000-0000-0000-0000-000000000015', '10000000-0000-0000-0000-000000000001', 'ST-ZERO', 'Nunca tuvo stock', 0, 10, true),
  ('40000000-0000-0000-0000-000000000016', '10000000-0000-0000-0000-000000000002', 'OTHER', 'Otro Negocio', 0, 10, true),
  ('40000000-0000-0000-0000-000000000017', '10000000-0000-0000-0000-000000000001', 'ST-NEW', 'Adquirió existencias después', 0, 10, true);

update public.products
set created_at = '2024-01-02 12:00:00+00'
where id = '40000000-0000-0000-0000-000000000001';

insert into public.returns (
  id, business_id, type, credit_usd, credit_ves, difference_usd, difference_ves,
  exchange_rate, user_id, date, time
)
values (
  '40000000-0000-0000-0000-000000000090',
  '10000000-0000-0000-0000-000000000001',
  'exchange', 10, 900, 0, 0, 90,
  'a0000000-0000-0000-0000-000000000001',
  '2024-02-01', '10:00'
);

insert into public.inventory_movements (
  id, business_id, type, product_id, quantity, user_id, date, time, stock_before, price_usd
)
values
  ('40000000-0000-0000-0000-000000000101', '10000000-0000-0000-0000-000000000001', 'edit', '40000000-0000-0000-0000-000000000011', 5, 'a0000000-0000-0000-0000-000000000001', '2024-01-31', '10:00', 0, 10),
  ('40000000-0000-0000-0000-000000000102', '10000000-0000-0000-0000-000000000001', 'edit', '40000000-0000-0000-0000-000000000012', 2, 'a0000000-0000-0000-0000-000000000001', '2024-01-01', '10:00', 0, 10),
  ('40000000-0000-0000-0000-000000000103', '10000000-0000-0000-0000-000000000001', 'return', '40000000-0000-0000-0000-000000000012', 1, 'a0000000-0000-0000-0000-000000000001', '2024-02-25', '10:00', 1, 10),
  ('40000000-0000-0000-0000-000000000104', '10000000-0000-0000-0000-000000000001', 'edit', '40000000-0000-0000-0000-000000000012', 0, 'a0000000-0000-0000-0000-000000000001', '2024-02-26', '10:00', 2, 10),
  ('40000000-0000-0000-0000-000000000105', '10000000-0000-0000-0000-000000000001', 'edit', '40000000-0000-0000-0000-000000000013', 5, 'a0000000-0000-0000-0000-000000000001', '2024-01-01', '10:00', 0, 10),
  ('40000000-0000-0000-0000-000000000106', '10000000-0000-0000-0000-000000000001', 'exit', '40000000-0000-0000-0000-000000000013', 1, 'a0000000-0000-0000-0000-000000000001', '2024-02-01', '10:00', 6, 10),
  ('40000000-0000-0000-0000-000000000107', '10000000-0000-0000-0000-000000000001', 'edit', '40000000-0000-0000-0000-000000000014', 5, 'a0000000-0000-0000-0000-000000000001', '2024-01-01', '10:00', 0, 10),
  ('40000000-0000-0000-0000-000000000108', '10000000-0000-0000-0000-000000000001', 'exit', '40000000-0000-0000-0000-000000000014', 1, 'a0000000-0000-0000-0000-000000000001', '2024-01-31', '10:00', 6, 10);

update public.inventory_movements
set return_id = '40000000-0000-0000-0000-000000000090'
where id = '40000000-0000-0000-0000-000000000106';

insert into public.inventory_movements (
  id, business_id, type, product_id, quantity, user_id, date, time, stock_before, price_usd
)
values
  ('40000000-0000-0000-0000-000000000109', '10000000-0000-0000-0000-000000000001', 'entry', '40000000-0000-0000-0000-000000000014', 1, 'a0000000-0000-0000-0000-000000000001', '2024-02-25', '10:00', 5, 10),
  ('40000000-0000-0000-0000-000000000110', '10000000-0000-0000-0000-000000000001', 'entry', '40000000-0000-0000-0000-000000000017', 1, 'a0000000-0000-0000-0000-000000000001', '2024-01-31', '10:00', 0, 10);

select results_eq(
  $$
    select anchor.day, stagnation.stagnant_days
    from (values (date '2024-03-01'), (date '2024-03-02')) as anchor(day)
    cross join lateral private.get_product_stagnation(
      '10000000-0000-0000-0000-000000000001',
      '40000000-0000-0000-0000-000000000014',
      anchor.day
    ) as stagnation
    order by anchor.day
  $$,
  $$ values (date '2024-03-01', 29), (date '2024-03-02', 30) $$,
  'Una salida el 31 de enero cumple treinta días completos al comenzar el 2 de marzo de 2024'
);

select results_eq(
  $$
    select code, stock
    from private.get_product_stock_alerts(
      '10000000-0000-0000-0000-000000000001', 'low_stock', null, '2024-03-02'
    )
    where code like 'LOW-%'
  $$,
  $$
    values
      ('LOW-0'::text, 0),
      ('LOW-1', 1),
      ('LOW-2', 2),
      ('LOW-3A', 3),
      ('LOW-3B', 3),
      ('LOW-3C', 3)
  $$,
  'Stock bajo respeta umbral, actividad y orden estable'
);

select is(
  (
    select count(*)::integer
    from private.get_product_stock_alerts(
      '10000000-0000-0000-0000-000000000001', 'low_stock', 5, '2024-03-02'
    )
  ),
  5,
  'La lista compacta limita Stock bajo a cinco filas'
);

select results_eq(
  $$
    select code, active, stagnant_days
    from private.get_product_stock_alerts(
      '10000000-0000-0000-0000-000000000001', 'stagnant', null, '2024-03-02'
    )
  $$,
  $$
    values
      ('ST-B'::text, false, 60),
      ('ST-A', true, 30),
      ('ST-D', true, 30),
      ('ST-NEW', true, 30)
  $$,
  'Estancamiento cubre Venta, Cambio, entradas, devoluciones, ajustes, primera existencia y 30 días'
);

select is(
  (
    select count(*)::integer
    from private.get_product_stock_alerts(
      '10000000-0000-0000-0000-000000000001', 'low_stock', null, '2024-03-02'
    )
    where business_id <> '10000000-0000-0000-0000-000000000001'
  ),
  0,
  'Las alertas nunca mezclan Productos de otro Negocio'
);

select results_eq(
  $$
    select code
    from public.get_product_stock_alerts(
      '10000000-0000-0000-0000-000000000001', 'low_stock', 2147483647, '2024-01-02'
    )
  $$,
  $$ values ('LOW-0'::text) $$,
  'El contrato público combina estado de inventario y fecha de creación'
);

select results_eq(
  $$
    select stagnant_since, stagnant_days
    from public.get_product_stagnation(
      '10000000-0000-0000-0000-000000000001',
      '40000000-0000-0000-0000-000000000014'
    )
  $$,
  $$
    select stagnant_since, stagnant_days
    from private.get_product_stagnation(
      '10000000-0000-0000-0000-000000000001',
      '40000000-0000-0000-0000-000000000014',
      null
    )
  $$,
  'El detalle y las alertas comparten el cálculo de días sin salida'
);

-- Trasladar el límite del bisiesto a la jornada actual en Caracas.
update public.inventory_movements
set date = (now() at time zone 'America/Caracas')::date - (date '2024-03-02' - date)
where id between '40000000-0000-0000-0000-000000000101' and '40000000-0000-0000-0000-000000000110';

set local role authenticated;

select results_eq(
  $$select code, stagnant_days from api.get_product_stock_alerts(
    '10000000-0000-0000-0000-000000000001', 'stagnant')
    where code like 'ST-%' order by alert_rank$$,
  $$values ('ST-B'::text, 60), ('ST-A', 30), ('ST-D', 30), ('ST-NEW', 30)$$,
  'La API incluye 30 días completos desde la Venta o primera existencia y excluye el Cambio de hace 29 días completos');

select results_eq(
  $$select s.code, s.has_commercial_exit, s.stagnant_days, s.is_stagnant
    from public.products p cross join lateral api.get_product_stock_status(p.business_id, p.id) s
    where p.business_id = '10000000-0000-0000-0000-000000000001' and p.code like 'ST-%' order by s.code$$,
  $$values ('ST-A'::text, false, 30, true), ('ST-B', false, 60, true), ('ST-C', true, 29, false),
    ('ST-D', true, 30, true), ('ST-NEW', false, 30, true), ('ST-ZERO', false, null::integer, false)$$,
  'La ficha distingue Venta y Cambio de la primera existencia y omite estancamiento sin stock');

select results_eq(
  $$select code, stock from api.get_product_stock_alerts('10000000-0000-0000-0000-000000000001', 'low_stock')
    where code like 'LOW-%' order by alert_rank$$,
  $$values ('LOW-0'::text, 0), ('LOW-1', 1), ('LOW-2', 2), ('LOW-3A', 3), ('LOW-3B', 3), ('LOW-3C', 3)$$,
  'El filtro completo supera las cinco prioridades del Dashboard');

select api.set_product_active('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000012', true);
select results_eq(
  $$select is_low_stock, is_stagnant, stagnant_days from api.get_product_stock_status(
    '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000012')$$,
  $$values (true, true, 60)$$, 'Reactivar añade Stock bajo sin reiniciar el estancamiento');

select api.set_product_active('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000012', false);
select results_eq(
  $$select alert_type from api.get_product_stock_alerts('10000000-0000-0000-0000-000000000001', null)
    where code = 'ST-B'$$,
  $$values ('stagnant'::text)$$, 'Desactivar quita únicamente Stock bajo');

select results_eq(
  $$select low_stock_products from public.get_dashboard_daily_metrics('10000000-0000-0000-0000-000000000001')$$,
  $$select count(*)::int from api.get_product_stock_alerts('10000000-0000-0000-0000-000000000001', 'low_stock')$$,
  'El total del Dashboard corresponde al filtro completo del Negocio');

select api.adjust_product_stock('10000000-0000-0000-0000-000000000001', gen_random_uuid(),
  '40000000-0000-0000-0000-000000000014', 6, 0, 'Conteo sin existencias');
select results_eq(
  $$select alert_type from api.get_product_stock_alerts('10000000-0000-0000-0000-000000000001', null)
    where code = 'ST-D'$$,
  $$values ('low_stock'::text)$$, 'Agotar un estancado activo lo deja solo en Stock bajo');

select api.adjust_product_stock('10000000-0000-0000-0000-000000000001', gen_random_uuid(),
  '40000000-0000-0000-0000-000000000014', 0, 3, 'Segundo conteo');
select results_eq(
  $$select is_low_stock, is_stagnant, stagnant_days from api.get_product_stock_status(
    '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000014')$$,
  $$values (true, true, 30)$$, 'Recuperar tres unidades restaura el plazo de la última Venta');

select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000004', true);

select throws_ok(
  $$select * from api.get_product_stock_status('10000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000012')$$, 'P0001', 'Negocio inexistente, inactivo o no autorizado',
  'La ficha no expone alertas de otro Negocio');

select throws_ok(
  $$select * from api.get_product_stock_alerts('10000000-0000-0000-0000-000000000001', 'low_stock')$$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado', 'Inventario restringe sus alertas al Negocio autorizado');

select throws_ok(
  $$
    select *
    from public.get_product_stock_alerts(
      '10000000-0000-0000-0000-000000000001', 'stagnant', 5
    )
  $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'El contrato público no expone alertas de otro Negocio'
);

select throws_ok(
  $$
    select *
    from public.get_product_stagnation(
      '10000000-0000-0000-0000-000000000001',
      '40000000-0000-0000-0000-000000000014'
    )
  $$,
  'P0001',
  'Negocio inexistente, inactivo o no autorizado',
  'El detalle no expone estancamiento de otro Negocio'
);

select * from finish();

rollback;
