-- Standalone refund confirmation API in the returns domain schema (ADR 0005, 0008, 0009, 0010, 0012, 0014).

create schema if not exists returns;

revoke all on schema returns from public, anon;
grant usage on schema returns to authenticated, service_role;

create table returns.return_requests (
  business_id uuid not null,
  user_id uuid not null,
  request_id uuid not null,
  operation_kind text not null check (operation_kind in ('standalone_refund')),
  request_payload jsonb not null,
  return_id uuid,
  receipt_lines jsonb,
  created_at timestamptz not null default now(),
  constraint return_requests_pkey primary key (business_id, user_id, request_id),
  constraint return_requests_business_return_fkey foreign key (business_id, return_id)
    references public.returns (business_id, id) on delete cascade
);

alter table returns.return_requests enable row level security;

revoke all on table returns.return_requests from public, anon, authenticated;

create or replace function returns.confirm_standalone_refund(
  p_business_id uuid,
  p_request_id uuid,
  p_returned_items jsonb,
  p_exchange_rate numeric,
  p_notes text default null
)
returns table (
  return_id uuid,
  business_id uuid,
  user_id uuid,
  type public.return_types,
  credit_usd numeric(12,2),
  credit_ves numeric(12,2),
  difference_usd numeric(12,2),
  difference_ves numeric(12,2),
  exchange_rate numeric(12,4),
  date date,
  "time" time without time zone,
  created_at timestamptz,
  notes text,
  origin_sale_id uuid,
  origin_cashea_order_id uuid,
  replacement_sale_id uuid,
  returned_items jsonb
)
language plpgsql
security definer
set search_path = ''
as $_$
declare
  v_actor uuid := (select auth.uid());
  v_exchange_rate numeric(12,4);
  v_notes text := nullif(btrim(p_notes), '');
  v_item jsonb;
  v_line_number integer;
  v_product_id uuid;
  v_quantity integer;
  v_price_usd numeric(12,2);
  v_price_ves numeric(12,2);
  v_line_total_usd numeric(12,2);
  v_line_total_ves numeric(12,2);
  v_normalized_items jsonb := '[]'::jsonb;
  v_line_totals_usd numeric[] := '{}'::numeric[];
  v_allocated_line_ves numeric[];
  v_credit_usd numeric := 0;
  v_credit_ves numeric;
  v_diff_usd numeric(12,2);
  v_diff_ves numeric(12,2);
  v_request_payload jsonb;
  v_request returns.return_requests%rowtype;
  v_return public.returns%rowtype;
  v_return_item public.return_items%rowtype;
  v_receipt_lines jsonb := '[]'::jsonb;
  v_date date := (now() at time zone 'America/Caracas')::date;
  v_time time := (now() at time zone 'America/Caracas')::time;
begin
  perform private.require_business_permission(
    p_business_id,
    'returns.refund',
    'Solo un administrador puede procesar devoluciones'
  );

  if p_request_id is null then
    raise exception 'Falta la clave de confirmación de la Devolución.';
  end if;

  if p_exchange_rate is null or p_exchange_rate <= 0 then
    raise exception 'La tasa de cambio es requerida y debe ser mayor a 0';
  end if;

  v_exchange_rate := private.validate_exchange_rate(p_exchange_rate);

  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'El motivo de la devolución no puede superar 500 caracteres.';
  end if;

  if p_returned_items is null
     or jsonb_typeof(p_returned_items) is distinct from 'array'
     or jsonb_array_length(p_returned_items) = 0 then
    raise exception 'Debe indicar al menos un producto devuelto.';
  end if;

  for v_item, v_line_number in
    select value, ordinality
    from jsonb_array_elements(p_returned_items) with ordinality
  loop
    begin
      if jsonb_typeof(v_item) is distinct from 'object' then
        raise exception 'Cada renglón debe ser un objeto válido.';
      end if;

      if v_item - array['product_id', 'quantity', 'price_usd'] <> '{}'::jsonb then
        raise exception 'El renglón contiene campos no admitidos.';
      end if;

      if jsonb_typeof(v_item->'product_id') is distinct from 'string' then
        raise exception 'El producto es requerido.';
      end if;
      v_product_id := (v_item->>'product_id')::uuid;

      if jsonb_typeof(v_item->'quantity') is distinct from 'number'
         or v_item->>'quantity' !~ '^[1-9][0-9]*$' then
        raise exception 'La cantidad debe ser un entero positivo.';
      end if;
      v_quantity := (v_item->>'quantity')::integer;

      if jsonb_typeof(v_item->'price_usd') is distinct from 'number' then
        raise exception 'El precio unitario es requerido.';
      end if;
      v_price_usd := private.validate_money_amount((v_item->>'price_usd')::numeric, 'El precio unitario');
      if v_price_usd <= 0 then
        raise exception 'El precio unitario debe ser mayor a 0.';
      end if;
      if v_price_usd >= 10000000000 then
        raise exception 'El precio unitario excede el máximo permitido.';
      end if;

      v_line_total_usd := private.validate_money_amount(v_price_usd * v_quantity, 'El importe del renglón');
      if v_line_total_usd >= 10000000000 then
        raise exception 'El importe del renglón excede el máximo permitido.';
      end if;
    exception
      when raise_exception or invalid_parameter_value then
        raise exception 'Renglón %: %', v_line_number, sqlerrm;
      when data_exception then
        raise exception 'Renglón %: Revisa el formato y los límites de los datos.', v_line_number;
    end;

    v_credit_usd := private.validate_money_amount(v_credit_usd + v_line_total_usd, 'El Valor de lo devuelto');
    if v_credit_usd >= 10000000000 then
      raise exception 'El Valor de lo devuelto excede el máximo permitido.';
    end if;

    v_line_totals_usd := array_append(v_line_totals_usd, v_line_total_usd);
    v_normalized_items := v_normalized_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product_id,
        'quantity', v_quantity,
        'price_usd', v_price_usd
      )
    );
  end loop;

  v_request_payload := jsonb_build_object(
    'returned_items', v_normalized_items,
    'exchange_rate', v_exchange_rate,
    'notes', v_notes
  );

  insert into returns.return_requests (
    business_id,
    user_id,
    request_id,
    operation_kind,
    request_payload
  )
  values (
    p_business_id,
    v_actor,
    p_request_id,
    'standalone_refund',
    v_request_payload
  )
  on conflict on constraint return_requests_pkey do nothing
  returning * into v_request;

  if not found then
    select *
    into strict v_request
    from returns.return_requests r
    where r.business_id = p_business_id
      and r.user_id = v_actor
      and r.request_id = p_request_id;

    if v_request.operation_kind <> 'standalone_refund'
       or v_request.request_payload is distinct from v_request_payload then
      raise exception 'La clave de confirmación ya se usó con otra Devolución.';
    end if;

    return query
    select
      r.id,
      r.business_id,
      r.user_id,
      r.type,
      r.credit_usd,
      r.credit_ves,
      r.difference_usd,
      r.difference_ves,
      r.exchange_rate,
      r.date,
      r.time,
      r.created_at,
      r.notes,
      r.origin_sale_id,
      r.origin_cashea_order_id,
      r.replacement_sale_id,
      v_request.receipt_lines
    from public.returns r
    where r.business_id = p_business_id
      and r.id = v_request.return_id;
    return;
  end if;

  v_credit_ves := private.usd_to_ves(v_credit_usd, v_exchange_rate);
  if v_credit_ves >= 10000000000 then
    raise exception 'El Valor de lo devuelto en bolívares excede el máximo permitido.';
  end if;
  v_diff_usd := -v_credit_usd;
  v_diff_ves := -v_credit_ves;
  v_allocated_line_ves := private.allocate_ves_amounts(v_line_totals_usd, v_exchange_rate);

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
    v_notes,
    null,
    null,
    null
  )
  returning * into v_return;

  for v_item, v_line_number in
    select value, ordinality
    from jsonb_array_elements(v_normalized_items) with ordinality
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    v_price_usd := (v_item->>'price_usd')::numeric;

    if not exists (
      select 1
      from public.products p
      where p.business_id = p_business_id
        and p.id = v_product_id
    ) then
      raise exception 'Renglón %: Producto devuelto inexistente o perteneciente a otro negocio.', v_line_number;
    end if;

    v_line_total_ves := v_allocated_line_ves[v_line_number];
    v_price_ves := case
      when v_quantity = 1 then v_line_total_ves
      else private.usd_to_ves(v_price_usd, v_exchange_rate)
    end;

    if v_price_ves <= 0 then
      raise exception 'Renglón %: El importe convertido en bolívares debe ser mayor a 0.', v_line_number;
    end if;

    -- Triggers capture historical product_code/product_description and apply stock + inventory movement.
    insert into public.return_items (
      business_id,
      return_id,
      product_id,
      quantity,
      price_usd,
      price_ves
    )
    values (
      p_business_id,
      v_return.id,
      v_product_id,
      v_quantity,
      v_price_usd,
      v_price_ves
    )
    returning * into v_return_item;

    v_receipt_lines := v_receipt_lines || jsonb_build_array(
      jsonb_build_object(
        'id', v_return_item.id,
        'product_id', v_return_item.product_id,
        'product_code', v_return_item.product_code,
        'product_description', v_return_item.product_description,
        'quantity', v_return_item.quantity,
        'price_usd', v_return_item.price_usd,
        'price_ves', v_return_item.price_ves,
        'total_usd', v_line_totals_usd[v_line_number],
        'total_ves', v_line_total_ves
      )
    );
  end loop;

  update returns.return_requests
  set return_id = v_return.id,
      receipt_lines = v_receipt_lines
  where returns.return_requests.business_id = p_business_id
    and returns.return_requests.user_id = v_actor
    and returns.return_requests.request_id = p_request_id;

  return query
  select
    v_return.id,
    v_return.business_id,
    v_return.user_id,
    v_return.type,
    v_return.credit_usd,
    v_return.credit_ves,
    v_return.difference_usd,
    v_return.difference_ves,
    v_return.exchange_rate,
    v_return.date,
    v_return.time,
    v_return.created_at,
    v_return.notes,
    v_return.origin_sale_id,
    v_return.origin_cashea_order_id,
    v_return.replacement_sale_id,
    v_receipt_lines;
end;
$_$;

revoke all on function returns.confirm_standalone_refund(uuid, uuid, jsonb, numeric, text) from public, anon;
grant execute on function returns.confirm_standalone_refund(uuid, uuid, jsonb, numeric, text) to authenticated, service_role;

create or replace function api.confirm_standalone_refund(
  p_business_id uuid,
  p_request_id uuid,
  p_returned_items jsonb,
  p_exchange_rate numeric,
  p_notes text default null
)
returns table (
  return_id uuid,
  business_id uuid,
  user_id uuid,
  type public.return_types,
  credit_usd numeric(12,2),
  credit_ves numeric(12,2),
  difference_usd numeric(12,2),
  difference_ves numeric(12,2),
  exchange_rate numeric(12,4),
  date date,
  "time" time without time zone,
  created_at timestamptz,
  notes text,
  origin_sale_id uuid,
  origin_cashea_order_id uuid,
  replacement_sale_id uuid,
  returned_items jsonb
)
language sql
security invoker
set search_path = ''
as $$
  select *
  from returns.confirm_standalone_refund(
    p_business_id,
    p_request_id,
    p_returned_items,
    p_exchange_rate,
    p_notes
  );
$$;

revoke all on function api.confirm_standalone_refund(uuid, uuid, jsonb, numeric, text) from public, anon;
grant execute on function api.confirm_standalone_refund(uuid, uuid, jsonb, numeric, text) to authenticated, service_role;
