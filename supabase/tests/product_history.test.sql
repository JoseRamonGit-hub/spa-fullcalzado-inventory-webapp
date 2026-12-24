begin;

set local search_path = public, extensions;

select plan(18);
select set_config('app.suppress_log_entry', 'true', true);

insert into public.products (id, business_id, code, description, stock, price_usd)
values
  ('34000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'HISTORY-01', 'Historial principal', 20, 30),
  ('34000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'HISTORY-02', 'Historial aislado', 10, 20),
  ('34000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'HISTORY-03', 'Sin historial', 0, 10);

insert into public.returns (
  id, business_id, type, credit_usd, credit_ves, exchange_rate, user_id
)
values (
  '35000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  'exchange',
  30,
  2700,
  90,
  'a0000000-0000-0000-0000-000000000001'
);

insert into public.inventory_movements (
  id, business_id, product_id, user_id, type, quantity, date, time, created_at, return_id, stock_before
)
values
  ('36000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'entry', 5, (now() at time zone 'America/Caracas')::date - 29, '08:00', (((now() at time zone 'America/Caracas')::date - 29)::timestamp + time '08:00') at time zone 'America/Caracas', null, 0),
  ('36000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'exit', 1, (now() at time zone 'America/Caracas')::date, '09:00', ((now() at time zone 'America/Caracas')::date::timestamp + time '09:00') at time zone 'America/Caracas', null, 20),
  ('36000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'return', 1, (now() at time zone 'America/Caracas')::date, '10:00', ((now() at time zone 'America/Caracas')::date::timestamp + time '10:00') at time zone 'America/Caracas', '35000000-0000-0000-0000-000000000001', 19),
  ('36000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'exit', 1, (now() at time zone 'America/Caracas')::date, '11:00', ((now() at time zone 'America/Caracas')::date::timestamp + time '11:00') at time zone 'America/Caracas', '35000000-0000-0000-0000-000000000001', 20),
  ('36000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'edit', -2, (now() at time zone 'America/Caracas')::date, '12:00', ((now() at time zone 'America/Caracas')::date::timestamp + time '12:00') at time zone 'America/Caracas', null, 19),
  ('36000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'activation', 0, (now() at time zone 'America/Caracas')::date, '13:00', ((now() at time zone 'America/Caracas')::date::timestamp + time '13:00') at time zone 'America/Caracas', null, 17),
  ('36000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'deactivation', 0, (now() at time zone 'America/Caracas')::date, '13:00', ((now() at time zone 'America/Caracas')::date::timestamp + time '13:00') at time zone 'America/Caracas', null, 17),
  ('36000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'entry', 1, (now() at time zone 'America/Caracas')::date - 30, '08:00', (((now() at time zone 'America/Caracas')::date - 30)::timestamp + time '08:00') at time zone 'America/Caracas', null, 0),
  ('36000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000002', '34000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000004', 'entry', 2, (now() at time zone 'America/Caracas')::date, '14:00', ((now() at time zone 'America/Caracas')::date::timestamp + time '14:00') at time zone 'America/Caracas', null, 0);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

select is(
  (select count(*)::integer from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001')),
  7,
  'The default range includes exactly the latest 30 Caracas calendar days'
);

select is(
  (select count(*)::integer from public.get_product_history(
    '10000000-0000-0000-0000-000000000001',
    '34000000-0000-0000-0000-000000000001',
    (now() at time zone 'America/Caracas')::date - 30,
    (now() at time zone 'America/Caracas')::date - 30
  )),
  1,
  'A custom date range includes both calendar limits'
);

select is(
  (select count(*)::integer from public.get_product_history(
    '10000000-0000-0000-0000-000000000001',
    '34000000-0000-0000-0000-000000000001',
    null,
    null,
    true
  )),
  8,
  'The all-history option includes events older than the default range'
);

select results_eq(
  $$select type::text, return_id is not null
    from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001')
    order by type::text, return_id is not null$$,
  $$values
    ('activation', false),
    ('deactivation', false),
    ('edit', false),
    ('entry', false),
    ('exit', false),
    ('exit', true),
    ('return', true)$$,
  'History exposes every audited event and distinguishes sales, changes, and incoming returns'
);

select is(
  (select array_agg(id)::text
   from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001')),
  '{36000000-0000-0000-0000-000000000007,36000000-0000-0000-0000-000000000006,36000000-0000-0000-0000-000000000005,36000000-0000-0000-0000-000000000004,36000000-0000-0000-0000-000000000003,36000000-0000-0000-0000-000000000002,36000000-0000-0000-0000-000000000001}',
  'History is newest first with a deterministic id tie-breaker'
);

select is(
  (select count(*)::integer from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000002')),
  0,
  'A product from another business is not mixed into the active business history'
);

select is(
  (select count(*)::integer from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000003')),
  0,
  'A product without ledger events has an empty history'
);

select is(
  (select min(user_fullname) from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001')),
  'Maria Admin',
  'History includes the responsible user'
);

select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000004', true);

select is(
  (select count(*)::integer from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001')),
  0,
  'An authenticated user cannot read a business they cannot access'
);

-- Cashea indirect product history cases (sale_id, voided-by-return, replacement exit, live return, registration_error, same-timestamp tie-breaker, historical price)
reset role;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

insert into public.products (id, business_id, code, description, stock, price_usd)
values
  ('34000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'HIST-CASHEA-01', 'Producto Cashea Historial', 10, 50);

set local role authenticated;

do $$
declare
  v_sale_return_id uuid;
  v_order_return_id uuid;
  v_sale_error_id uuid;
  v_order_error_id uuid;
  v_sale_live_id uuid;
begin
  -- 1. Active Cashea sale -> edit product price -> process_cashea_return (replace_cashea with SAME product)
  v_sale_return_id := public.create_cashea_sale(
    '10000000-0000-0000-0000-000000000001',
    '[{"product_id":"34000000-0000-0000-0000-000000000004","quantity":1,"price_usd":50,"price_ves":4500}]'::jsonb,
    90,
    '{"order_number":"HIST-C-001","invoice_number":"F-101","total_usd":50,"paid_today_usd":20,"financed_usd":30}'::jsonb
  );
  select id into v_order_return_id
  from public.cashea_orders
  where business_id = '10000000-0000-0000-0000-000000000001' and sale_id = v_sale_return_id;

  -- Catalog price increases to 65 before return; return movement should record historical 50.00
  perform public.edit_product(
    '10000000-0000-0000-0000-000000000001',
    '34000000-0000-0000-0000-000000000004',
    null, null, 65, null
  );

  perform public.process_cashea_return(
    '10000000-0000-0000-0000-000000000001',
    v_order_return_id,
    'replace_cashea',
    '[{"product_id":"34000000-0000-0000-0000-000000000004","quantity":1}]'::jsonb,
    90,
    'Cambio de talla',
    '[{"product_id":"34000000-0000-0000-0000-000000000004","quantity":1,"price_usd":65,"price_ves":5850}]'::jsonb,
    '{"order_number":"HIST-C-002","invoice_number":"F-102","total_usd":65,"paid_today_usd":25,"financed_usd":40}'::jsonb,
    false
  );

  -- 2. Cashea sale voided as registration_error -> must NOT surface Cashea on history
  v_sale_error_id := public.create_cashea_sale(
    '10000000-0000-0000-0000-000000000001',
    '[{"product_id":"34000000-0000-0000-0000-000000000004","quantity":1,"price_usd":65,"price_ves":5850}]'::jsonb,
    90,
    '{"order_number":"HIST-C-ERR","invoice_number":"F-103","total_usd":65,"paid_today_usd":25,"financed_usd":40}'::jsonb
  );
  select id into v_order_error_id
  from public.cashea_orders
  where business_id = '10000000-0000-0000-0000-000000000001' and sale_id = v_sale_error_id;

  perform public.void_cashea_order(
    '10000000-0000-0000-0000-000000000001',
    v_order_error_id,
    'registration_error',
    'No era Cashea'
  );

  -- 3. Live Cashea sale + live-order exchange (origin_sale_id set, origin_cashea_order_id null)
  v_sale_live_id := public.create_cashea_sale(
    '10000000-0000-0000-0000-000000000001',
    '[{"product_id":"34000000-0000-0000-0000-000000000004","quantity":1,"price_usd":65,"price_ves":5850}]'::jsonb,
    90,
    '{"order_number":"HIST-C-LIVE","invoice_number":"F-104","total_usd":65,"paid_today_usd":25,"financed_usd":40}'::jsonb
  );

  perform public.process_return(
    '10000000-0000-0000-0000-000000000001',
    'exchange',
    '[{"product_id":"34000000-0000-0000-0000-000000000004","quantity":1,"price_usd":65,"price_ves":5850}]'::jsonb,
    '[{"product_id":"34000000-0000-0000-0000-000000000004","quantity":1,"price_usd":65,"price_ves":5850}]'::jsonb,
    90,
    'Cambio en orden vigente',
    v_sale_live_id,
    null
  );

  perform set_config('test.sale_return_id', v_sale_return_id::text, true);
  perform set_config('test.sale_error_id', v_sale_error_id::text, true);
  perform set_config('test.sale_live_id', v_sale_live_id::text, true);
end;
$$;

select is(
  (select count(*)::integer
   from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000004')
   where sale_id = current_setting('test.sale_return_id')::uuid
     and cashea_order_number = 'HIST-C-001'
     and cashea_order_status = 'voided'
     and cashea_order_void_reason = 'customer_return'
     and not is_replacement_exit),
  1,
  'Original Cashea sale exit retains sale_id and voided customer_return Cashea order metadata'
);

select is(
  (select count(*)::integer
   from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000004')
   where type = 'return'
     and cashea_order_number = 'HIST-C-001'
     and cashea_order_status = 'voided'
     and cashea_order_void_reason = 'customer_return'),
  1,
  'Cashea return movement exposes the voided origin Cashea order'
);

select is(
  (select price_usd
   from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000004')
   where type = 'return'
     and cashea_order_number = 'HIST-C-001'),
  50.00::numeric,
  'Cashea return movement records historical unit price instead of updated catalog price'
);

select is(
  (select count(*)::integer
   from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000004')
   where type = 'exit'
     and is_replacement_exit
     and cashea_order_number = 'HIST-C-002'
     and cashea_order_status = 'pending'),
  1,
  'Cashea replacement exit is flagged as replacement exit and linked to its new Cashea order'
);

select is(
  (select cashea_order_id is null
   from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000004')
   where sale_id = current_setting('test.sale_error_id')::uuid),
  true,
  'Sale whose Cashea order was voided as registration_error hides Cashea metadata'
);

select is(
  (select count(*)::integer
   from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000004')
   where return_id is not null
     and cashea_order_number = 'HIST-C-LIVE'
     and cashea_order_status = 'pending'),
  2,
  'Live Cashea exchange return and exit both surface the active origin Cashea order'
);

select is(
  (select array_agg(type::text)
   from (
     select type
     from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000004')
     where cashea_order_number = 'HIST-C-LIVE'
       and return_id is not null
   ) ordered),
  array['exit', 'return'],
  'Same-timestamp return and exit pair orders exit before return in newest-first history'
);

select is(
  (select count(*)::integer
   from public.inventory_movements
   where business_id = '10000000-0000-0000-0000-000000000001'
     and product_id = '34000000-0000-0000-0000-000000000004'
     and sale_id is not null),
  4,
  'Every sale exit movement persists its sale_id'
);

select results_eq(
  $$select to_jsonb(h) - array['code_before', 'code_after', 'description_after']
    from api.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000004') h$$,
  $$select to_jsonb(h)
    from public.get_product_history('10000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000004') h$$,
  'Ambos contratos conservan el mismo orden, los datos de la Venta y los vínculos Cashea'
);

select * from finish();
rollback;
