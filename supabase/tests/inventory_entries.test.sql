begin;
select no_plan();

select ok(
  not has_function_privilege('anon', 'api.confirm_inventory_entry(uuid,uuid,jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'inventory.confirm_entry(uuid,uuid,jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'api.get_inventory_entry(uuid,uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'inventory.get_entry(uuid,uuid)', 'EXECUTE'),
  'La confirmación y consulta de Entradas requieren autenticación'
);

select ok(
  not has_table_privilege(actor, 'inventory.entries', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
  and not has_function_privilege(actor, 'inventory.entry_receipt_lines(uuid,uuid)', 'EXECUTE')
  and not has_table_privilege(actor, 'inventory.entry_lines', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
  and not has_function_privilege(actor, 'inventory.apply_entry_line(inventory.entries,integer,jsonb)', 'EXECUTE'),
  actor || ' no puede acceder a las tablas internas ni aplicar un renglón por separado'
) from (values ('anon'::name), ('authenticated'::name)) as roles(actor);

select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
set local role authenticated;
insert into public.products (business_id, id, code, description, price_usd, stock)
values ('10000000-0000-0000-0000-000000000001', '13700000-0000-0000-0000-000000000001', 'ENTRY-1', 'Bota', 15.50, 4);

create temporary table receipt as
select * from api.confirm_inventory_entry(
  '10000000-0000-0000-0000-000000000001', '13700000-0000-0000-0000-000000000010',
  '[{"code":"ENTRY-2","description":"Sandalia","price_usd":23,"quantity":3},
    {"product_id":"13700000-0000-0000-0000-000000000001","quantity":2}]'
);

select ok((select entry_id is not null and business_id = '10000000-0000-0000-0000-000000000001'
  and user_id = auth.uid() and created_at = now() and jsonb_array_length(lines) = 2
  and lines->0 @> '{"code":"ENTRY-2","description":"Sandalia","price_usd":23,"quantity":3}'
  and lines->1 @> '{"code":"ENTRY-1","description":"Bota","price_usd":15.5,"quantity":2}'
  from receipt), 'El empleado recibe un documento con los valores aplicados y en el orden de captura');

select results_eq(
  $$select code::text, stock, description::text, price_usd from api.entry_products
    where code in ('ENTRY-1','ENTRY-2') order by code$$,
  $$values ('ENTRY-1',6,'Bota',15.50), ('ENTRY-2',3,'Sandalia',23.00)$$,
  'Se suman las unidades sin modificar el catálogo existente'
);

select results_eq(
  $$select p.code::text, m.stock_before, m.quantity, m.price_usd
    from public.inventory_movements m join api.entry_products p on p.id = m.product_id
    where p.code in ('ENTRY-1','ENTRY-2') and m.type = 'entry' and m.user_id = auth.uid()
    order by p.code, m.stock_before$$,
  $$values ('ENTRY-1',0,4,15.50), ('ENTRY-1',4,2,15.50), ('ENTRY-2',0,3,23.00)$$,
  'Una variación por renglón y el Movimiento anterior se conserva'
);

reset role;
update public.products set active = false, code = 'ENTRY-RENAMED', description = 'Otra', price_usd = 42
where id = '13700000-0000-0000-0000-000000000001';
set local role authenticated;

select results_eq(
  $$select d.entry_id, d.business_id, d.created_at, d.author_name, d.lines
    from receipt r cross join jsonb_array_elements(r.lines) item
    cross join lateral api.get_inventory_entry(r.business_id, (item->>'movement_id')::uuid) d$$,
  $$select r.entry_id, r.business_id, r.created_at, 'Carlos Perez'::text, r.lines
    from receipt r cross join generate_series(1,2)$$,
  'Ambos Movimientos abren la misma Entrada con el catálogo original y su responsable'
);

select ok((select d.entry_id is null and jsonb_array_length(d.lines) = 1
    and d.lines->0->>'movement_id' = m.id::text
    and d.lines->0 @> '{"code":"ENTRY-RENAMED","description":"Otra","price_usd":15.50,"quantity":4}'
  from public.inventory_movements m
  cross join lateral api.get_inventory_entry(m.business_id, m.id) d
  where m.product_id = '13700000-0000-0000-0000-000000000001' and m.type = 'entry' and m.stock_before = 0),
  'Una recepción sin documento conserva su precio y cantidad aunque coincidan hora, autor y Producto');

select is_empty(
  $$select d.* from public.inventory_movements m
    cross join lateral api.get_inventory_entry(m.business_id, m.id) d
    where m.product_id = '13700000-0000-0000-0000-000000000001' and m.type <> 'entry'$$,
  'Los demás tipos de Movimiento no identifican una recepción'
);

select results_eq(
  $$select * from api.confirm_inventory_entry(
    '10000000-0000-0000-0000-000000000001', '13700000-0000-0000-0000-000000000010',
    '[{"code":"ENTRY-2","description":"Sandalia","price_usd":23,"quantity":3},
      {"product_id":"13700000-0000-0000-0000-000000000001","quantity":2}]')$$,
  $$select * from receipt$$,
  'Recupera el documento original aunque se haya editado y desactivado el Producto'
);
select throws_ok(
  $$select * from api.confirm_inventory_entry(
    '10000000-0000-0000-0000-000000000001', '13700000-0000-0000-0000-000000000010',
    '[{"product_id":"13700000-0000-0000-0000-000000000001","quantity":7}]')$$,
  'P0001', 'La clave de confirmación ya se usó con otra Entrada.', 'La clave no admite otro contenido'
);

reset role;
update public.users set is_active = false where id = auth.uid();
set local role authenticated;
select throws_ok(
  $$select * from api.confirm_inventory_entry(
    '10000000-0000-0000-0000-000000000001', '13700000-0000-0000-0000-000000000010',
    '[{"code":"ENTRY-2","description":"Sandalia","price_usd":23,"quantity":3},
      {"product_id":"13700000-0000-0000-0000-000000000001","quantity":2}]')$$,
  'P0001', 'Rol sin permisos operativos', 'Comprueba el acceso antes de devolver el documento'
);

reset role;
update public.users set is_active = true where id = auth.uid();
select set_config('app.suppress_log_entry', 'true', true);
insert into public.products (business_id, id, code, description, price_usd, stock)
values ('10000000-0000-0000-0000-000000000002', '13700000-0000-0000-0000-000000000003', 'ENTRY-3', 'Otra tienda', 9, 1);
select set_config('app.suppress_log_entry', 'false', true);
set local role authenticated;

select throws_ok(
  format('select * from api.confirm_inventory_entry(%L, %L, %L)',
    '10000000-0000-0000-0000-000000000001', '13700000-0000-0000-0000-000000000011',
    jsonb_build_array(
      jsonb_build_object('product_id', lines->0->>'product_id', 'quantity', 1),
      '{"code":"ENTRY-4","description":"Nuevo","quantity":2,"price_usd":30}'::jsonb,
      invalid_line
    )),
  'P0001', 'Renglón 3: ' || reason, 'Revierte el lote e identifica el conflicto: ' || reason
)
from receipt cross join (values
  ('{"code":"ENTRY-2","description":"Duplicado","quantity":2,"price_usd":10}'::jsonb, 'El código ENTRY-2 ya existe.'),
  ('{"code":"ENTRY-6","description":"Extra","quantity":1,"price_usd":10,"active":false}', 'El Producto nuevo contiene campos no admitidos.'),
  ('{"code":"ENTRY-6","description":"Precisión","quantity":1,"price_usd":10.555}', 'El precio admite hasta dos decimales.'),
  ('{"product_id":"13700000-0000-0000-0000-000000000001","quantity":2}', 'No se puede agregar existencia a un producto inactivo'),
  ('{"product_id":"13700000-0000-0000-0000-000000000003","quantity":2}', 'Producto inexistente o perteneciente a otro negocio'),
  ('{"product_id":"13700000-0000-0000-0000-000000000001","quantity":0}', 'La cantidad debe ser un entero positivo.')
) as conflicts(invalid_line, reason);

select is((select stock from api.entry_products where code = 'ENTRY-2'), 3, 'Ninguna reposición parcial');
select is_empty($$select 1 from api.entry_products where code = 'ENTRY-4'$$, 'Ninguna alta parcial');
select is((select count(*) from public.inventory_movements m, receipt r
  where m.product_id = (r.lines->0->>'product_id')::uuid), 1::bigint, 'Ningún Movimiento parcial');

select throws_ok(
  $$select * from api.confirm_inventory_entry('10000000-0000-0000-0000-000000000001',
    '13700000-0000-0000-0000-000000000011', '[]')$$,
  'P0001', 'La Entrada debe tener al menos un renglón.', 'No se aceptan documentos vacíos'
);
select throws_ok(
  $$select * from api.confirm_inventory_entry('10000000-0000-0000-0000-000000000002',
    '13700000-0000-0000-0000-000000000010',
    '[{"product_id":"13700000-0000-0000-0000-000000000003","quantity":1}]')$$,
  'P0001', 'Negocio inexistente, inactivo o no autorizado', 'No confirma en otro Negocio sin acceso'
);

select throws_ok(
  format('select * from api.confirm_inventory_entry(%L, %L, %L)',
    '10000000-0000-0000-0000-000000000001', '13700000-0000-0000-0000-000000000011',
    jsonb_build_array(jsonb_build_object('product_id', lines->0->>'product_id', 'quantity', 1, 'price_usd', 0))),
  'P0001', 'Renglón 1: La reposición contiene campos no admitidos.',
  'La reposición ordinaria no puede imponer otro precio'
) from receipt;

select throws_ok(
  format('select * from api.confirm_inventory_entry(%L, %L, %L)', business_id,
    '14000000-0000-0000-0000-000000000001', jsonb_build_array(jsonb_build_object(
      'product_id', lines->0->>'product_id', 'quantity', 1, 'catalog_edit', '{"description":"Sin permiso"}'::jsonb
    ))),
  'P0001', 'Renglón 1: Solo un administrador puede editar productos',
  'El permiso para reponer no permite cambiar el catálogo'
) from receipt;

select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000003', true);
select ok((select user_id = auth.uid() and entry_id <> (select entry_id from receipt)
  from api.confirm_inventory_entry('10000000-0000-0000-0000-000000000001',
    '13700000-0000-0000-0000-000000000010',
    '[{"code":"ENTRY-5","description":"Bota","quantity":1,"price_usd":18}]')),
  'La misma clave de otro actor identifica otra Entrada');

select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select throws_ok(
  format('select * from api.confirm_inventory_entry(%L, %L, %L)', business_id,
    '14000000-0000-0000-0000-000000000001', jsonb_build_array(jsonb_build_object(
      'product_id', lines->0->>'product_id', 'quantity', 1, 'catalog_edit', invalid_edit
    ))),
  'P0001', 'Renglón 1: Revisa los cambios de descripción y precio del Producto.',
  'La edición exige datos comerciales válidos: ' || invalid_edit::text
) from receipt cross join (values
  ('{}'::jsonb), ('{"price_usd":"20"}'), ('{"description":null}'), ('{"price_usd":20,"code":"CAMBIO"}')
) as invalid(invalid_edit);

select throws_ok(
  $$select * from api.confirm_inventory_entry('10000000-0000-0000-0000-000000000001',
    '14000000-0000-0000-0000-000000000001',
    '[{"product_id":"13700000-0000-0000-0000-000000000001","quantity":1,"catalog_edit":{"price_usd":0}}]')$$,
  'P0001', 'Renglón 1: No se puede agregar existencia a un producto inactivo',
  'Una edición no permite reponer un Producto desactivado'
);
select is((select price_usd from api.entry_products where code = 'ENTRY-RENAMED'), 42::numeric,
  'El Producto inactivo conserva su precio');

select throws_ok(
  format('select * from api.confirm_inventory_entry(%L, %L, %L)',
    business_id, '14000000-0000-0000-0000-000000000001',
    jsonb_build_array(
      jsonb_build_object('product_id', lines->0->>'product_id', 'quantity', 2,
        'catalog_edit', '{"price_usd":0,"description":"Sandalia azul"}'::jsonb),
      '{"code":"ENTRY-2","description":"Duplicado","price_usd":10,"quantity":1}'::jsonb
    )),
  'P0001', 'Renglón 2: El código ENTRY-2 ya existe.', 'Un conflicto posterior revierte también la edición'
) from receipt;
select results_eq(
  $$select description::text, price_usd, stock from api.entry_products where code = 'ENTRY-2'$$,
  $$values ('Sandalia',23::numeric,3)$$, 'Se conservan los valores del catálogo y las existencias'
);
select is_empty(
  $$select h.id from receipt r cross join lateral api.get_product_history(
    r.business_id, (r.lines->0->>'product_id')::uuid) h where h.type = 'edit'$$,
  'El Historial no registra la edición rechazada'
);

create temporary table corrected as
select r.business_id, jsonb_build_array(jsonb_build_object(
  'product_id', r.lines->0->>'product_id', 'quantity', 2, 'catalog_edit', '{"price_usd":0}'::jsonb
)) as items from receipt r;
select ok((select e.lines->0 @> '{"code":"ENTRY-2","description":"Sandalia","price_usd":0,"quantity":2}'
  from corrected c cross join lateral api.confirm_inventory_entry(
    c.business_id, '14000000-0000-0000-0000-000000000001', c.items) e),
  'La Entrada corregida aplica un precio cero y conserva la descripción vigente');
select * from api.confirm_inventory_entry(
  '10000000-0000-0000-0000-000000000001', '14000000-0000-0000-0000-000000000001', (select items from corrected)
);
select results_eq(
  $$select h.type::text, h.quantity, h.stock_before, h.price_usd_before, h.price_usd
    from receipt r cross join lateral api.get_product_history(r.business_id, (r.lines->0->>'product_id')::uuid) h
    where h.user_id = auth.uid() order by h.type::text$$,
  $$values ('edit',0,3,23::numeric,0::numeric), ('entry',2,3,null,0::numeric)$$,
  'El reintento conserva una sola edición auditada y una sola variación de existencias'
);
select * from finish();
rollback;
