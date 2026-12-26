-- Ordinary exchange confirmation API in the returns domain schema (ADR 0001, 0005, 0008, 0009, 0010, 0012, 0014).

alter table returns.return_requests
  drop constraint return_requests_operation_kind_check,
  add constraint return_requests_operation_kind_check
    check (operation_kind in ('standalone_refund', 'ordinary_exchange')),
  add column if not exists exchange_receipt_lines jsonb;

create or replace function returns.validate_return_lines(
  p_items jsonb,
  p_empty_message text,
  p_line_label text,
  p_total_label text
)
returns table (
  normalized_items jsonb,
  line_totals_usd numeric[],
  product_ids uuid[],
  total_usd numeric(12,2)
)
language plpgsql
set search_path = ''
as $_$
declare
  v_item jsonb;
  v_line_number integer;
  v_product_id uuid;
  v_quantity integer;
  v_price_usd numeric(12,2);
  v_line_total_usd numeric(12,2);
  v_normalized jsonb := '[]'::jsonb;
  v_totals numeric[] := '{}'::numeric[];
  v_product_ids uuid[] := '{}'::uuid[];
  v_sum_usd numeric := 0;
begin
  if p_items is null
     or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception '%', p_empty_message;
  end if;

  for v_item, v_line_number in
    select value, ordinality::integer
    from jsonb_array_elements(p_items) with ordinality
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
        raise exception 'Renglón % %: %', v_line_number, p_line_label, sqlerrm;
      when data_exception then
        raise exception 'Renglón % %: Revisa el formato y los límites de los datos.', v_line_number, p_line_label;
    end;

    v_sum_usd := private.validate_money_amount(v_sum_usd + v_line_total_usd, p_total_label);
    if v_sum_usd >= 10000000000 then
      raise exception '% excede el máximo permitido.', p_total_label;
    end if;

    v_product_ids := array_append(v_product_ids, v_product_id);
    v_totals := array_append(v_totals, v_line_total_usd);
    v_normalized := v_normalized || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product_id,
        'quantity', v_quantity,
        'price_usd', v_price_usd
      )
    );
  end loop;

  return query select v_normalized, v_totals, v_product_ids, v_sum_usd::numeric(12,2);
end;
$_$;

revoke all on function returns.validate_return_lines(jsonb, text, text, text) from public, anon, authenticated;

create or replace function returns.confirm_exchange(
  p_business_id uuid,
  p_request_id uuid,
  p_returned_items jsonb,
  p_exchange_items jsonb,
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
  new_purchase_usd numeric(12,2),
  new_purchase_ves numeric(12,2),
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
  returned_items jsonb,
  exchange_items jsonb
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
  v_line_total_ves numeric(12,2);
  v_normalized_returned_items jsonb;
  v_normalized_exchange_items jsonb;
  v_returned_line_totals_usd numeric[];
  v_exchange_line_totals_usd numeric[];
  v_returned_product_ids uuid[];
  v_exchange_product_ids uuid[];
  v_distinct_product_ids uuid[];
  v_allocated_returned_ves numeric[];
  v_allocated_exchange_ves numeric[];
  v_credit_usd numeric(12,2);
  v_credit_ves numeric;
  v_new_purchase_usd numeric(12,2);
  v_new_purchase_ves numeric;
  v_diff_usd numeric(12,2);
  v_diff_ves numeric(12,2);
  v_request_payload jsonb;
  v_request returns.return_requests%rowtype;
  v_return public.returns%rowtype;
  v_return_item public.return_items%rowtype;
  v_exchange_tx public.transactions%rowtype;
  v_returned_receipt_lines jsonb := '[]'::jsonb;
  v_exchange_receipt_lines jsonb := '[]'::jsonb;
  v_now timestamptz := now();
  v_date date := (v_now at time zone 'America/Caracas')::date;
  v_time time := (v_now at time zone 'America/Caracas')::time;
begin
  perform private.require_business_permission(p_business_id, 'operations.use');

  if p_request_id is null then
    raise exception 'Falta la clave de confirmación del Cambio.';
  end if;

  if p_exchange_rate is null or p_exchange_rate <= 0 then
    raise exception 'La tasa de cambio es requerida y debe ser mayor a 0';
  end if;

  v_exchange_rate := private.validate_exchange_rate(p_exchange_rate);

  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'El motivo del cambio no puede superar 500 caracteres.';
  end if;

  select v.normalized_items, v.line_totals_usd, v.product_ids, v.total_usd
  into v_normalized_returned_items, v_returned_line_totals_usd, v_returned_product_ids, v_credit_usd
  from returns.validate_return_lines(
    p_returned_items,
    'Debe indicar al menos un producto devuelto.',
    'de entrada',
    'El Valor de lo devuelto'
  ) v;

  select v.normalized_items, v.line_totals_usd, v.product_ids, v.total_usd
  into v_normalized_exchange_items, v_exchange_line_totals_usd, v_exchange_product_ids, v_new_purchase_usd
  from returns.validate_return_lines(
    p_exchange_items,
    'Debe indicar al menos un producto de salida para el Cambio.',
    'de salida',
    'La Nueva compra'
  ) v;

  v_diff_usd := v_new_purchase_usd - v_credit_usd;

  if v_diff_usd < 0 then
    perform private.require_business_permission(
      p_business_id,
      'returns.refund',
      'Solo un administrador puede procesar cambios con saldo a favor'
    );
  end if;

  v_request_payload := jsonb_build_object(
    'returned_items', v_normalized_returned_items,
    'exchange_items', v_normalized_exchange_items,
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
    'ordinary_exchange',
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

    if v_request.operation_kind <> 'ordinary_exchange'
       or v_request.request_payload is distinct from v_request_payload then
      raise exception 'La clave de confirmación ya se usó con otro Cambio o Devolución.';
    end if;

    return query
    select
      r.id,
      r.business_id,
      r.user_id,
      r.type,
      r.credit_usd,
      r.credit_ves,
      (r.credit_usd + r.difference_usd)::numeric(12,2),
      (r.credit_ves + r.difference_ves)::numeric(12,2),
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
      v_request.receipt_lines,
      v_request.exchange_receipt_lines
    from public.returns r
    where r.business_id = p_business_id
      and r.id = v_request.return_id;
    return;
  end if;

  select array_agg(distinct id order by id)
  into v_distinct_product_ids
  from unnest(v_returned_product_ids || v_exchange_product_ids) as u(id);

  perform p.id
  from public.products p
  where p.business_id = p_business_id
    and p.id = any(v_distinct_product_ids)
  order by p.id
  for update;

  v_credit_ves := private.usd_to_ves(v_credit_usd, v_exchange_rate);
  if v_credit_ves >= 10000000000 then
    raise exception 'El Valor de lo devuelto en bolívares excede el máximo permitido.';
  end if;

  v_new_purchase_ves := private.usd_to_ves(v_new_purchase_usd, v_exchange_rate);
  if v_new_purchase_ves >= 10000000000 then
    raise exception 'La Nueva compra en bolívares excede el máximo permitido.';
  end if;

  v_diff_ves := v_new_purchase_ves - v_credit_ves;
  v_allocated_returned_ves := private.allocate_ves_amounts(v_returned_line_totals_usd, v_exchange_rate);
  v_allocated_exchange_ves := private.allocate_ves_amounts(v_exchange_line_totals_usd, v_exchange_rate);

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
    created_at,
    notes,
    origin_sale_id,
    origin_cashea_order_id,
    replacement_sale_id
  )
  values (
    p_business_id,
    'exchange',
    v_credit_usd,
    v_credit_ves,
    v_diff_usd,
    v_diff_ves,
    v_exchange_rate,
    v_actor,
    v_date,
    v_time,
    v_now,
    v_notes,
    null,
    null,
    null
  )
  returning * into v_return;

  for v_item, v_line_number in
    select value, ordinality::integer
    from jsonb_array_elements(v_normalized_returned_items) with ordinality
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
      raise exception 'Renglón % de entrada: Producto devuelto inexistente o perteneciente a otro negocio.', v_line_number;
    end if;

    v_line_total_ves := v_allocated_returned_ves[v_line_number];
    v_price_ves := case
      when v_quantity = 1 then v_line_total_ves
      else private.usd_to_ves(v_price_usd, v_exchange_rate)
    end;

    if v_price_ves <= 0 then
      raise exception 'Renglón % de entrada: El importe convertido en bolívares debe ser mayor a 0.', v_line_number;
    end if;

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

    v_returned_receipt_lines := v_returned_receipt_lines || jsonb_build_array(
      jsonb_build_object(
        'id', v_return_item.id,
        'product_id', v_return_item.product_id,
        'product_code', v_return_item.product_code,
        'product_description', v_return_item.product_description,
        'quantity', v_return_item.quantity,
        'price_usd', v_return_item.price_usd,
        'price_ves', v_return_item.price_ves,
        'total_usd', v_returned_line_totals_usd[v_line_number],
        'total_ves', v_line_total_ves
      )
    );
  end loop;

  for v_item, v_line_number in
    select value, ordinality::integer
    from jsonb_array_elements(v_normalized_exchange_items) with ordinality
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
      raise exception 'Renglón % de salida: Producto de cambio inexistente o perteneciente a otro negocio.', v_line_number;
    end if;

    v_line_total_ves := v_allocated_exchange_ves[v_line_number];
    v_price_ves := private.usd_to_ves(v_price_usd, v_exchange_rate);

    if v_price_ves <= 0 then
      raise exception 'Renglón % de salida: El importe convertido en bolívares debe ser mayor a 0.', v_line_number;
    end if;

    insert into public.transactions (
      business_id,
      return_id,
      sale_id,
      line_number,
      product_id,
      quantity,
      price_usd,
      price_ves,
      total_ves,
      exchange_rate,
      user_id,
      date,
      time,
      created_at
    )
    values (
      p_business_id,
      v_return.id,
      null,
      v_line_number,
      v_product_id,
      v_quantity,
      v_price_usd,
      v_price_ves,
      v_line_total_ves,
      v_exchange_rate,
      v_actor,
      v_date,
      v_time,
      v_now
    )
    returning * into v_exchange_tx;

    v_exchange_receipt_lines := v_exchange_receipt_lines || jsonb_build_array(
      jsonb_build_object(
        'id', v_exchange_tx.id,
        'line_number', v_exchange_tx.line_number,
        'product_id', v_exchange_tx.product_id,
        'product_code', v_exchange_tx.product_code,
        'product_description', v_exchange_tx.product_description,
        'quantity', v_exchange_tx.quantity,
        'price_usd', v_exchange_tx.price_usd,
        'price_ves', v_exchange_tx.price_ves,
        'total_usd', v_exchange_tx.total_usd,
        'total_ves', v_exchange_tx.total_ves
      )
    );
  end loop;

  update returns.return_requests
  set return_id = v_return.id,
      receipt_lines = v_returned_receipt_lines,
      exchange_receipt_lines = v_exchange_receipt_lines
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
    v_new_purchase_usd::numeric(12,2),
    v_new_purchase_ves::numeric(12,2),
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
    v_returned_receipt_lines,
    v_exchange_receipt_lines;
end;
$_$;

revoke all on function returns.confirm_exchange(uuid, uuid, jsonb, jsonb, numeric, text) from public, anon;
grant execute on function returns.confirm_exchange(uuid, uuid, jsonb, jsonb, numeric, text) to authenticated, service_role;

create or replace function api.confirm_exchange(
  p_business_id uuid,
  p_request_id uuid,
  p_returned_items jsonb,
  p_exchange_items jsonb,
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
  new_purchase_usd numeric(12,2),
  new_purchase_ves numeric(12,2),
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
  returned_items jsonb,
  exchange_items jsonb
)
language sql
security invoker
set search_path = ''
as $$
  select *
  from returns.confirm_exchange(
    p_business_id,
    p_request_id,
    p_returned_items,
    p_exchange_items,
    p_exchange_rate,
    p_notes
  );
$$;

revoke all on function api.confirm_exchange(uuid, uuid, jsonb, jsonb, numeric, text) from public, anon;
grant execute on function api.confirm_exchange(uuid, uuid, jsonb, jsonb, numeric, text) to authenticated, service_role;
