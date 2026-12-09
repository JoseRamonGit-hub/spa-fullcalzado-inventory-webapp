-- Iteración 2 (#102): trazabilidad opcional en devoluciones Cashea y RPC atómica process_cashea_return (full_refund).

alter table public.returns
  add column origin_sale_id uuid,
  add column origin_cashea_order_id uuid,
  add column replacement_sale_id uuid;

comment on column public.returns.origin_sale_id is
  'Venta original a la que corresponde esta Devolución o Cambio (opcional; ADR 0003).';

comment on column public.returns.origin_cashea_order_id is
  'Orden Cashea anulada por devolución del cliente enlazada a esta Devolución (opcional; ADR 0003).';

comment on column public.returns.replacement_sale_id is
  'Nueva Venta o Venta Cashea de reemplazo creada atómicamente junto a esta Devolución (opcional; ADR 0003).';

alter table public.returns
  add constraint returns_business_origin_sale_fkey
    foreign key (business_id, origin_sale_id)
    references public.sales (business_id, id)
    on delete restrict,
  add constraint returns_business_origin_cashea_order_fkey
    foreign key (business_id, origin_cashea_order_id)
    references public.cashea_orders (business_id, id)
    on delete restrict,
  add constraint returns_business_replacement_sale_fkey
    foreign key (business_id, replacement_sale_id)
    references public.sales (business_id, id)
    on delete restrict,
  add constraint returns_origin_cashea_order_requires_sale_check
    check (origin_cashea_order_id is null or origin_sale_id is not null),
  add constraint returns_replacement_sale_check
    check (
      replacement_sale_id is null
      or (origin_cashea_order_id is not null and replacement_sale_id <> origin_sale_id)
    );

create index returns_business_origin_sale_idx
  on public.returns using btree (business_id, origin_sale_id)
  where (origin_sale_id is not null);

create index returns_business_origin_cashea_order_idx
  on public.returns using btree (business_id, origin_cashea_order_id)
  where (origin_cashea_order_id is not null);

create index returns_business_replacement_sale_idx
  on public.returns using btree (business_id, replacement_sale_id)
  where (replacement_sale_id is not null);

create or replace function private.process_cashea_return(
  p_business_id uuid,
  p_order_id uuid,
  p_mode text,
  p_returned_items jsonb,
  p_exchange_rate numeric,
  p_note text,
  p_new_items jsonb default null,
  p_new_cashea jsonb default null,
  p_use_order_total_credit boolean default false
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_order public.cashea_orders%rowtype;
  v_note text := nullif(btrim(p_note), '');
  v_exchange_rate numeric(12,4);
  v_date date := (now() at time zone 'America/Caracas')::date;
  v_time time := (now() at time zone 'America/Caracas')::time;
  v_return_id uuid;
  v_resolved_items jsonb;
  v_items_credit_usd numeric(12,2);
  v_all_prices_positive boolean;
  v_matches_original_sale boolean;
  v_credit_usd numeric(12,2);
  v_credit_ves numeric(12,2);
  v_diff_usd numeric(12,2);
  v_diff_ves numeric(12,2);
  v_receivable_usd numeric(12,2);
  v_receivable_ves numeric(12,2);
  v_cash_delta_usd numeric(12,2);
  v_cash_delta_ves numeric(12,2);
begin
  perform private.require_business_admin_access(
    p_business_id,
    'Solo un administrador puede procesar una devolución desde una Orden Cashea'
  );

  if p_mode is distinct from 'full_refund' then
    raise exception 'Modalidad de devolución Cashea inválida o no soportada';
  end if;

  if p_new_items is not null or p_new_cashea is not null then
    raise exception 'Una devolución total no admite productos ni Orden Cashea de reemplazo';
  end if;

  if p_exchange_rate is null or p_exchange_rate <= 0 then
    raise exception 'La tasa de cambio es requerida y debe ser mayor a 0';
  end if;

  v_exchange_rate := round(p_exchange_rate, 4);
  if v_exchange_rate <= 0 then
    raise exception 'La tasa de cambio es requerida y debe ser mayor a 0';
  end if;

  if v_note is null then
    raise exception 'La nota de la devolución es requerida';
  end if;

  if p_returned_items is null
     or jsonb_typeof(p_returned_items) <> 'array'
     or jsonb_array_length(p_returned_items) = 0 then
    raise exception 'Debe indicar al menos un producto devuelto';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_returned_items) as items(item)
    where jsonb_typeof(item) is distinct from 'object'
      or jsonb_typeof(item->'product_id') is distinct from 'string'
      or jsonb_typeof(item->'quantity') is distinct from 'number'
  ) then
    raise exception 'Cada producto devuelto debe incluir producto y cantidad válidos';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_returned_items) as items(item)
    where (item->>'quantity')::numeric <= 0
      or (item->>'quantity')::numeric <> trunc((item->>'quantity')::numeric)
  ) then
    raise exception 'Las cantidades deben ser enteros mayores a cero';
  end if;

  select *
  into v_order
  from public.cashea_orders o
  where o.business_id = p_business_id
    and o.id = p_order_id
  for update;

  if not found then
    raise exception 'Orden Cashea inexistente o perteneciente a otro negocio';
  end if;

  if v_order.status = 'collected' then
    raise exception 'No se permiten devoluciones sobre una Orden Cashea Cobrada';
  end if;

  if v_order.status = 'voided' then
    raise exception 'La Orden Cashea ya está anulada';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_returned_items) as items(item)
    left join public.products p
      on p.business_id = p_business_id
      and p.id = (item->>'product_id')::uuid
    where p.id is null
  ) then
    raise exception 'Producto devuelto inexistente o perteneciente a otro negocio';
  end if;

  with returned_agg as (
    select
      (item->>'product_id')::uuid as product_id,
      sum((item->>'quantity')::integer)::integer as quantity
    from jsonb_array_elements(p_returned_items) as items(item)
    group by (item->>'product_id')::uuid
  ),
  sale_agg as (
    select
      t.product_id,
      sum(t.quantity)::integer as quantity,
      (array_agg(t.price_usd order by t.created_at, t.id))[1] as historical_price_usd
    from public.transactions t
    where t.business_id = p_business_id
      and t.sale_id = v_order.sale_id
    group by t.product_id
  ),
  resolved_items as (
    select
      r.product_id,
      r.quantity,
      coalesce(s.historical_price_usd, p.price_usd) as unit_price_usd,
      round(coalesce(s.historical_price_usd, p.price_usd) * v_exchange_rate, 2) as unit_price_ves
    from returned_agg r
    join public.products p
      on p.business_id = p_business_id
      and p.id = r.product_id
    left join sale_agg s
      on s.product_id = r.product_id
  )
  select
    jsonb_agg(
      jsonb_build_object(
        'product_id', ri.product_id,
        'quantity', ri.quantity,
        'price_usd', ri.unit_price_usd,
        'price_ves', ri.unit_price_ves
      )
      order by ri.product_id
    ),
    coalesce(sum(ri.unit_price_usd * ri.quantity), 0)::numeric(12,2),
    bool_and(ri.unit_price_usd > 0 and ri.unit_price_ves > 0),
    not exists (
      select 1
      from returned_agg r
      full outer join sale_agg s on s.product_id = r.product_id
      where r.product_id is null
        or s.product_id is null
        or r.quantity <> s.quantity
    )
  into v_resolved_items, v_items_credit_usd, v_all_prices_positive, v_matches_original_sale
  from resolved_items ri;

  if not coalesce(v_all_prices_positive, false) then
    raise exception 'Todos los productos devueltos deben tener un precio positivo';
  end if;

  if coalesce(p_use_order_total_credit, false) and not v_matches_original_sale then
    raise exception 'El ajuste al total de la Orden Cashea solo aplica cuando los productos devueltos coinciden con la Venta original';
  end if;

  if coalesce(p_use_order_total_credit, false) then
    v_credit_usd := v_order.total_usd;
  else
    v_credit_usd := v_items_credit_usd;
  end if;

  v_credit_ves := round(v_credit_usd * v_exchange_rate, 2);
  v_diff_usd := -v_credit_usd;
  v_diff_ves := -v_credit_ves;

  v_receivable_usd := v_order.financed_usd + v_order.initial_coupon_usd;
  v_receivable_ves := round(v_receivable_usd * v_exchange_rate, 2);

  v_cash_delta_usd := v_receivable_usd - v_credit_usd;
  v_cash_delta_ves := v_receivable_ves - v_credit_ves;

  update public.cashea_orders
  set status = 'voided',
      voided_at = now(),
      voided_by = v_actor,
      void_reason = 'customer_return',
      void_note = v_note,
      void_exchange_rate = v_exchange_rate
  where business_id = p_business_id
    and id = v_order.id;

  insert into public.returns (
    business_id,
    type,
    credit_usd,
    credit_ves,
    difference_usd,
    difference_ves,
    exchange_rate,
    user_id,
    date,
    time,
    notes,
    origin_sale_id,
    origin_cashea_order_id,
    replacement_sale_id
  )
  values (
    p_business_id,
    'refund',
    v_credit_usd,
    v_credit_ves,
    v_diff_usd,
    v_diff_ves,
    v_exchange_rate,
    v_actor,
    v_date,
    v_time,
    v_note,
    v_order.sale_id,
    v_order.id,
    null
  )
  returning id into v_return_id;

  insert into public.return_items (
    business_id,
    return_id,
    product_id,
    quantity,
    price_usd,
    price_ves
  )
  select
    p_business_id,
    v_return_id,
    item.product_id,
    item.quantity,
    item.price_usd,
    item.price_ves
  from jsonb_to_recordset(v_resolved_items) as item(
    product_id uuid,
    quantity integer,
    price_usd numeric(12,2),
    price_ves numeric(12,2)
  )
  order by item.product_id;

  return jsonb_build_object(
    'return_id', v_return_id,
    'replacement_sale_id', null,
    'credit_usd', v_credit_usd,
    'credit_ves', v_credit_ves,
    'voided_receivable_usd', v_receivable_usd,
    'voided_receivable_ves', v_receivable_ves,
    'cash_delta_usd', v_cash_delta_usd,
    'cash_delta_ves', v_cash_delta_ves
  );
end;
$$;

alter function private.process_cashea_return(uuid, uuid, text, jsonb, numeric, text, jsonb, jsonb, boolean) owner to postgres;

create or replace function public.process_cashea_return(
  p_business_id uuid,
  p_order_id uuid,
  p_mode text,
  p_returned_items jsonb,
  p_exchange_rate numeric,
  p_note text,
  p_new_items jsonb default null,
  p_new_cashea jsonb default null,
  p_use_order_total_credit boolean default false
) returns jsonb
language sql
set search_path to ''
as $$
  select private.process_cashea_return($1, $2, $3, $4, $5, $6, $7, $8, $9)
$$;

alter function public.process_cashea_return(uuid, uuid, text, jsonb, numeric, text, jsonb, jsonb, boolean) owner to postgres;

revoke all on function private.process_cashea_return(uuid, uuid, text, jsonb, numeric, text, jsonb, jsonb, boolean) from public;
grant all on function private.process_cashea_return(uuid, uuid, text, jsonb, numeric, text, jsonb, jsonb, boolean) to authenticated;
grant all on function private.process_cashea_return(uuid, uuid, text, jsonb, numeric, text, jsonb, jsonb, boolean) to service_role;

revoke all on function public.process_cashea_return(uuid, uuid, text, jsonb, numeric, text, jsonb, jsonb, boolean) from public;
grant all on function public.process_cashea_return(uuid, uuid, text, jsonb, numeric, text, jsonb, jsonb, boolean) to authenticated;
grant all on function public.process_cashea_return(uuid, uuid, text, jsonb, numeric, text, jsonb, jsonb, boolean) to service_role;
