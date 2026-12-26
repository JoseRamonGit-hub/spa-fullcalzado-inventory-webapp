-- Trazabilidad de entregas y Cambios sucesivos (#150 · Historias 19, 38 · ADR 0001, 0009, 0010).
-- Vincula cada renglón devuelto (public.return_items) con su entrega efectiva en public.transactions
-- (Venta, Cambio o Venta heredada) sin crear Ventas ficticias ni inferir relaciones para datos heredados.

alter table public.transactions
  add constraint transactions_business_id_id_key unique (business_id, id),
  add constraint transactions_business_id_id_product_id_key unique (business_id, id, product_id);

alter table public.return_items
  add column origin_transaction_id uuid;

comment on column public.return_items.origin_transaction_id is
  'Renglón de entrega efectiva (Venta, Cambio o Venta heredada) del que proviene este Producto devuelto (opcional; ADR 0009, 0010).';

alter table public.return_items
  add constraint return_items_business_origin_transaction_product_fkey
  foreign key (business_id, origin_transaction_id, product_id)
  references public.transactions (business_id, id, product_id)
  on delete restrict;

create index return_items_business_origin_transaction_idx
  on public.return_items using btree (business_id, origin_transaction_id)
  where origin_transaction_id is not null;

create or replace function returns.delivery_kind(
  p_sale_id uuid,
  p_return_id uuid
)
returns text
language sql
immutable
set search_path to ''
as $$
  select case
    when p_sale_id is not null then 'sale'::text
    when p_return_id is not null then 'exchange'::text
    else 'legacy_sale'::text
  end;
$$;

revoke all on function returns.delivery_kind(uuid, uuid) from public, anon;
grant execute on function returns.delivery_kind(uuid, uuid) to authenticated, service_role;

create or replace function returns.assert_origin_sale_compatible(
  p_business_id uuid,
  p_sale_id uuid,
  p_allow_collected_cashea boolean
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_order public.cashea_orders%rowtype;
begin
  if p_sale_id is null then
    return;
  end if;

  select *
  into v_order
  from public.cashea_orders co
  where co.business_id = p_business_id
    and co.sale_id = p_sale_id
    and (co.status <> 'voided'::public.cashea_order_status or co.void_reason = 'customer_return'::public.cashea_void_reason)
  order by
    case when co.status <> 'voided'::public.cashea_order_status then 0 else 1 end,
    co.created_at desc,
    co.id desc
  limit 1;

  if not found then
    return;
  end if;

  if v_order.status = 'pending'::public.cashea_order_status then
    raise exception 'Las devoluciones de Ventas con Orden Cashea pendiente deben registrarse desde Cashea.';
  end if;

  if v_order.status = 'voided'::public.cashea_order_status
     and v_order.void_reason = 'customer_return'::public.cashea_void_reason then
    raise exception 'La Venta de origen ya fue devuelta mediante anulación de su Orden Cashea.';
  end if;

  if v_order.status = 'collected'::public.cashea_order_status and not p_allow_collected_cashea then
    raise exception 'Para una Venta con Orden Cashea cobrada solo se admite Cambio sin alterar la orden.';
  end if;
end;
$$;

revoke all on function returns.assert_origin_sale_compatible(uuid, uuid, boolean) from public, anon, authenticated;

-- Conservar el código y la descripción históricos cuando ya fueron fijados por una entrega vinculada,
-- o capturar los vigentes del catálogo en caso contrario.
create or replace function inventory.capture_product_identity()
returns trigger
language plpgsql
set search_path to ''
as $$
declare
  v_code text;
  v_description text;
begin
  select p.code, p.description
  into v_code, v_description
  from public.products p
  where p.business_id = new.business_id
    and p.id = new.product_id
  for update;

  if new.product_code is null then
    new.product_code := v_code;
  end if;

  if new.product_description is null then
    new.product_description := v_description;
  end if;

  return new;
end;
$$;

-- Invariante de tabla para todo renglón devuelto con entrega de origen:
-- bloquea la entrega efectiva, impide autorreferencias, exige el precio entregado y valida unidades disponibles.
create or replace function returns.enforce_return_item_origin()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_origin_tx public.transactions%rowtype;
  v_return_type public.return_types;
  v_total_returned integer;
begin
  if new.origin_transaction_id is null then
    return new;
  end if;

  select *
  into v_origin_tx
  from public.transactions t
  where t.business_id = new.business_id
    and t.id = new.origin_transaction_id
  for update;

  if not found then
    raise exception 'La entrega de origen no existe o pertenece a otro negocio.';
  end if;

  if v_origin_tx.product_id is distinct from new.product_id then
    raise exception 'El producto no coincide con la entrega de origen.';
  end if;

  if v_origin_tx.return_id is not distinct from new.return_id then
    raise exception 'Una devolución no puede vincularse a una salida generada por ella misma.';
  end if;

  if v_origin_tx.price_usd is distinct from new.price_usd then
    raise exception 'El precio unitario no coincide con la entrega de origen.';
  end if;

  select r.type
  into v_return_type
  from public.returns r
  where r.business_id = new.business_id
    and r.id = new.return_id;

  perform returns.assert_origin_sale_compatible(
    new.business_id,
    v_origin_tx.sale_id,
    v_return_type = 'exchange'::public.return_types
  );

  select coalesce(sum(ri.quantity), 0)::integer
  into v_total_returned
  from public.return_items ri
  where ri.business_id = new.business_id
    and ri.origin_transaction_id = new.origin_transaction_id;

  if v_total_returned > v_origin_tx.quantity then
    raise exception 'La cantidad devuelta excede las unidades disponibles de la entrega de origen.';
  end if;

  return new;
end;
$$;

revoke all on function returns.enforce_return_item_origin() from public, anon, authenticated;

create trigger enforce_return_item_origin
  after insert or update of business_id, return_id, product_id, quantity, price_usd, origin_transaction_id
  on public.return_items
  for each row
  when (new.origin_transaction_id is not null)
  execute function returns.enforce_return_item_origin();

-- Validación compartida de renglones devueltos (con soporte opcional para origin_transaction_id).
create or replace function returns.validate_returned_lines(
  p_business_id uuid,
  p_items jsonb,
  p_empty_message text,
  p_line_label text,
  p_total_label text,
  p_allow_collected_cashea boolean
)
returns table(
  normalized_items jsonb,
  line_totals_usd numeric[],
  product_ids uuid[],
  origin_transaction_ids uuid[],
  total_usd numeric,
  origin_sale_id uuid
)
language plpgsql
security definer
set search_path to ''
as $_$
declare
  v_item jsonb;
  v_line_number integer;
  v_line_prefix text;
  v_product_id uuid;
  v_quantity integer;
  v_price_usd numeric(12,2);
  v_has_price boolean;
  v_origin_tx_id uuid;
  v_origin_tx public.transactions%rowtype;
  v_line_total_usd numeric(12,2);
  v_normalized jsonb := '[]'::jsonb;
  v_normalized_line jsonb;
  v_totals numeric[] := '{}'::numeric[];
  v_product_ids uuid[] := '{}'::uuid[];
  v_origin_tx_ids uuid[] := '{}'::uuid[];
  v_sum_usd numeric := 0;
  v_all_from_single_sale boolean := true;
  v_candidate_sale_id uuid := null;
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
    v_line_prefix := case
      when nullif(btrim(p_line_label), '') is null then format('Renglón %s', v_line_number)
      else format('Renglón %s %s', v_line_number, btrim(p_line_label))
    end;

    begin
      if jsonb_typeof(v_item) is distinct from 'object' then
        raise exception 'Cada renglón debe ser un objeto válido.';
      end if;

      if v_item - array['product_id', 'quantity', 'price_usd', 'origin_transaction_id'] <> '{}'::jsonb then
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

      v_origin_tx_id := null;
      if v_item ? 'origin_transaction_id' and jsonb_typeof(v_item->'origin_transaction_id') is distinct from 'null' then
        if jsonb_typeof(v_item->'origin_transaction_id') is distinct from 'string' then
          raise exception 'La entrega de origen no es válida.';
        end if;
        v_origin_tx_id := (v_item->>'origin_transaction_id')::uuid;
      end if;

      v_has_price := v_item ? 'price_usd' and jsonb_typeof(v_item->'price_usd') is distinct from 'null';
      v_price_usd := null;
      if v_has_price or v_origin_tx_id is null then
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
      end if;

      if v_origin_tx_id is not null then
        select *
        into v_origin_tx
        from public.transactions t
        where t.business_id = p_business_id
          and t.id = v_origin_tx_id;

        if not found then
          raise exception 'La entrega de origen no existe o pertenece a otro negocio.';
        end if;

        if v_origin_tx.product_id is distinct from v_product_id then
          raise exception 'El producto no coincide con la entrega de origen.';
        end if;

        perform returns.assert_origin_sale_compatible(
          p_business_id,
          v_origin_tx.sale_id,
          p_allow_collected_cashea
        );

        if v_price_usd is null then
          v_price_usd := v_origin_tx.price_usd;
        elsif v_price_usd is distinct from v_origin_tx.price_usd then
          raise exception 'El precio unitario no coincide con la entrega de origen.';
        end if;

        if v_origin_tx.sale_id is null then
          v_all_from_single_sale := false;
        elsif v_candidate_sale_id is null then
          v_candidate_sale_id := v_origin_tx.sale_id;
        elsif v_candidate_sale_id is distinct from v_origin_tx.sale_id then
          v_all_from_single_sale := false;
        end if;

        v_origin_tx_ids := array_append(v_origin_tx_ids, v_origin_tx_id);
      else
        v_all_from_single_sale := false;
      end if;

      v_line_total_usd := private.validate_money_amount(v_price_usd * v_quantity, 'El importe del renglón');
      if v_line_total_usd >= 10000000000 then
        raise exception 'El importe del renglón excede el máximo permitido.';
      end if;
    exception
      when raise_exception or invalid_parameter_value then
        raise exception '%: %', v_line_prefix, sqlerrm;
      when data_exception then
        raise exception '%: Revisa el formato y los límites de los datos.', v_line_prefix;
    end;

    v_sum_usd := private.validate_money_amount(v_sum_usd + v_line_total_usd, p_total_label);
    if v_sum_usd >= 10000000000 then
      raise exception '% excede el máximo permitido.', p_total_label;
    end if;

    v_product_ids := array_append(v_product_ids, v_product_id);
    v_totals := array_append(v_totals, v_line_total_usd);

    v_normalized_line := jsonb_build_object(
      'product_id', v_product_id,
      'quantity', v_quantity,
      'price_usd', v_price_usd
    );
    if v_origin_tx_id is not null then
      v_normalized_line := v_normalized_line || jsonb_build_object('origin_transaction_id', v_origin_tx_id);
    end if;

    v_normalized := v_normalized || jsonb_build_array(v_normalized_line);
  end loop;

  return query
  select
    v_normalized,
    v_totals,
    v_product_ids,
    v_origin_tx_ids,
    v_sum_usd::numeric(12,2),
    case when v_all_from_single_sale then v_candidate_sale_id else null end;
end;
$_$;

revoke all on function returns.validate_returned_lines(uuid, jsonb, text, text, text, boolean) from public, anon, authenticated;

-- Bloquea entregas de origen en orden determinista y revalida disponibilidad y compatibilidad bajo concurrencia.
create or replace function returns.lock_and_validate_origins(
  p_business_id uuid,
  p_normalized_items jsonb,
  p_origin_transaction_ids uuid[],
  p_line_label text,
  p_allow_collected_cashea boolean
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_distinct_origin_ids uuid[];
  v_item jsonb;
  v_line_number integer;
  v_line_prefix text;
  v_origin_tx_id uuid;
  v_product_id uuid;
  v_quantity integer;
  v_price_usd numeric(12,2);
  v_origin_tx public.transactions%rowtype;
  v_already_returned integer;
  v_prior_in_request integer;
  v_available integer;
begin
  if p_origin_transaction_ids is null or cardinality(p_origin_transaction_ids) = 0 then
    return;
  end if;

  select array_agg(distinct id order by id)
  into v_distinct_origin_ids
  from unnest(p_origin_transaction_ids) as u(id);

  perform t.id
  from public.transactions t
  where t.business_id = p_business_id
    and t.id = any(v_distinct_origin_ids)
  order by t.id
  for update;

  for v_item, v_line_number in
    select value, ordinality::integer
    from jsonb_array_elements(p_normalized_items) with ordinality
  loop
    if not (v_item ? 'origin_transaction_id') then
      continue;
    end if;

    v_line_prefix := case
      when nullif(btrim(p_line_label), '') is null then format('Renglón %s', v_line_number)
      else format('Renglón %s %s', v_line_number, btrim(p_line_label))
    end;

    v_origin_tx_id := (v_item->>'origin_transaction_id')::uuid;
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    v_price_usd := (v_item->>'price_usd')::numeric;

    select *
    into v_origin_tx
    from public.transactions t
    where t.business_id = p_business_id
      and t.id = v_origin_tx_id;

    if not found then
      raise exception '%: La entrega de origen no existe o pertenece a otro negocio.', v_line_prefix;
    end if;

    if v_origin_tx.product_id is distinct from v_product_id then
      raise exception '%: El producto no coincide con la entrega de origen.', v_line_prefix;
    end if;

    if v_origin_tx.price_usd is distinct from v_price_usd then
      raise exception '%: El precio unitario no coincide con la entrega de origen.', v_line_prefix;
    end if;

    begin
      perform returns.assert_origin_sale_compatible(
        p_business_id,
        v_origin_tx.sale_id,
        p_allow_collected_cashea
      );
    exception
      when raise_exception then
        raise exception '%: %', v_line_prefix, sqlerrm;
    end;

    select coalesce(sum(ri.quantity), 0)::integer
    into v_already_returned
    from public.return_items ri
    where ri.business_id = p_business_id
      and ri.origin_transaction_id = v_origin_tx_id;

    select coalesce(sum((prev.value->>'quantity')::integer), 0)::integer
    into v_prior_in_request
    from jsonb_array_elements(p_normalized_items) with ordinality as prev(value, ord)
    where prev.ord < v_line_number
      and prev.value ? 'origin_transaction_id'
      and (prev.value->>'origin_transaction_id')::uuid = v_origin_tx_id;

    v_available := greatest(v_origin_tx.quantity - v_already_returned - v_prior_in_request, 0);

    if v_quantity > v_available then
      raise exception '%: La cantidad devuelta excede las unidades disponibles de la entrega de origen (disponibles: %).',
        v_line_prefix,
        v_available;
    end if;
  end loop;
end;
$$;

revoke all on function returns.lock_and_validate_origins(uuid, jsonb, uuid[], text, boolean) from public, anon, authenticated;

-- Inserción compartida de renglones devueltos y construcción de su comprobante JSONB.
create or replace function returns.insert_returned_items(
  p_business_id uuid,
  p_return_id uuid,
  p_normalized_items jsonb,
  p_line_totals_usd numeric[],
  p_allocated_line_ves numeric[],
  p_exchange_rate numeric,
  p_line_label text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_item jsonb;
  v_line_number integer;
  v_line_prefix text;
  v_product_id uuid;
  v_quantity integer;
  v_price_usd numeric(12,2);
  v_price_ves numeric(12,2);
  v_line_total_ves numeric(12,2);
  v_origin_tx_id uuid;
  v_origin_tx public.transactions%rowtype;
  v_origin_delivery_kind text;
  v_return_item public.return_items%rowtype;
  v_receipt_lines jsonb := '[]'::jsonb;
begin
  for v_item, v_line_number in
    select value, ordinality::integer
    from jsonb_array_elements(p_normalized_items) with ordinality
  loop
    v_line_prefix := case
      when nullif(btrim(p_line_label), '') is null then format('Renglón %s', v_line_number)
      else format('Renglón %s %s', v_line_number, btrim(p_line_label))
    end;

    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    v_price_usd := (v_item->>'price_usd')::numeric;
    v_origin_tx_id := case
      when v_item ? 'origin_transaction_id' then (v_item->>'origin_transaction_id')::uuid
      else null
    end;

    if not exists (
      select 1
      from public.products p
      where p.business_id = p_business_id
        and p.id = v_product_id
    ) then
      raise exception '%: Producto devuelto inexistente o perteneciente a otro negocio.', v_line_prefix;
    end if;

    v_origin_tx := null;
    v_origin_delivery_kind := null;
    if v_origin_tx_id is not null then
      select *
      into strict v_origin_tx
      from public.transactions t
      where t.business_id = p_business_id
        and t.id = v_origin_tx_id;

      v_origin_delivery_kind := returns.delivery_kind(v_origin_tx.sale_id, v_origin_tx.return_id);
    end if;

    v_line_total_ves := p_allocated_line_ves[v_line_number];
    v_price_ves := case
      when v_quantity = 1 then v_line_total_ves
      else private.usd_to_ves(v_price_usd, p_exchange_rate)
    end;

    if v_price_ves <= 0 then
      raise exception '%: El importe convertido en bolívares debe ser mayor a 0.', v_line_prefix;
    end if;

    insert into public.return_items (
      business_id,
      return_id,
      product_id,
      origin_transaction_id,
      product_code,
      product_description,
      quantity,
      price_usd,
      price_ves
    )
    values (
      p_business_id,
      p_return_id,
      v_product_id,
      v_origin_tx_id,
      v_origin_tx.product_code,
      v_origin_tx.product_description,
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
        'total_usd', p_line_totals_usd[v_line_number],
        'total_ves', v_line_total_ves,
        'origin_transaction_id', v_return_item.origin_transaction_id,
        'origin_delivery_kind', v_origin_delivery_kind,
        'origin_sale_id', v_origin_tx.sale_id,
        'origin_return_id', v_origin_tx.return_id
      )
    );
  end loop;

  return v_receipt_lines;
end;
$$;

revoke all on function returns.insert_returned_items(uuid, uuid, jsonb, numeric[], numeric[], numeric, text) from public, anon, authenticated;

-- Actualizar returns.confirm_standalone_refund con trazabilidad opcional de entrega de origen.
create or replace function returns.confirm_standalone_refund(
  p_business_id uuid,
  p_request_id uuid,
  p_returned_items jsonb,
  p_exchange_rate numeric,
  p_notes text default null
)
returns table(
  return_id uuid,
  business_id uuid,
  user_id uuid,
  type public.return_types,
  credit_usd numeric,
  credit_ves numeric,
  difference_usd numeric,
  difference_ves numeric,
  exchange_rate numeric,
  date date,
  "time" time without time zone,
  created_at timestamp with time zone,
  notes text,
  origin_sale_id uuid,
  origin_cashea_order_id uuid,
  replacement_sale_id uuid,
  returned_items jsonb
)
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_exchange_rate numeric(12,4);
  v_notes text := nullif(btrim(p_notes), '');
  v_normalized_items jsonb;
  v_line_totals_usd numeric[];
  v_product_ids uuid[];
  v_origin_tx_ids uuid[];
  v_distinct_product_ids uuid[];
  v_allocated_line_ves numeric[];
  v_credit_usd numeric(12,2);
  v_credit_ves numeric;
  v_diff_usd numeric(12,2);
  v_diff_ves numeric(12,2);
  v_origin_sale_id uuid;
  v_request_payload jsonb;
  v_request returns.return_requests%rowtype;
  v_return public.returns%rowtype;
  v_receipt_lines jsonb;
  v_now timestamptz := now();
  v_date date := (v_now at time zone 'America/Caracas')::date;
  v_time time := (v_now at time zone 'America/Caracas')::time;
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

  select
    v.normalized_items,
    v.line_totals_usd,
    v.product_ids,
    v.origin_transaction_ids,
    v.total_usd,
    v.origin_sale_id
  into
    v_normalized_items,
    v_line_totals_usd,
    v_product_ids,
    v_origin_tx_ids,
    v_credit_usd,
    v_origin_sale_id
  from returns.validate_returned_lines(
    p_business_id,
    p_returned_items,
    'Debe indicar al menos un producto devuelto.',
    '',
    'El Valor de lo devuelto',
    false
  ) v;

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

  perform returns.lock_and_validate_origins(
    p_business_id,
    v_normalized_items,
    v_origin_tx_ids,
    '',
    false
  );

  select array_agg(distinct id order by id)
  into v_distinct_product_ids
  from unnest(v_product_ids) as u(id);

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
    created_at,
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
    v_now,
    v_notes,
    v_origin_sale_id,
    null,
    null
  )
  returning * into v_return;

  v_receipt_lines := returns.insert_returned_items(
    p_business_id,
    v_return.id,
    v_normalized_items,
    v_line_totals_usd,
    v_allocated_line_ves,
    v_exchange_rate,
    ''
  );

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
$$;

-- Actualizar returns.confirm_exchange con trazabilidad opcional de entrega de origen en los renglones devueltos.
create or replace function returns.confirm_exchange(
  p_business_id uuid,
  p_request_id uuid,
  p_returned_items jsonb,
  p_exchange_items jsonb,
  p_exchange_rate numeric,
  p_notes text default null
)
returns table(
  return_id uuid,
  business_id uuid,
  user_id uuid,
  type public.return_types,
  credit_usd numeric,
  credit_ves numeric,
  new_purchase_usd numeric,
  new_purchase_ves numeric,
  difference_usd numeric,
  difference_ves numeric,
  exchange_rate numeric,
  date date,
  "time" time without time zone,
  created_at timestamp with time zone,
  notes text,
  origin_sale_id uuid,
  origin_cashea_order_id uuid,
  replacement_sale_id uuid,
  returned_items jsonb,
  exchange_items jsonb
)
language plpgsql
security definer
set search_path to ''
as $$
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
  v_returned_origin_tx_ids uuid[];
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
  v_origin_sale_id uuid;
  v_request_payload jsonb;
  v_request returns.return_requests%rowtype;
  v_return public.returns%rowtype;
  v_exchange_tx public.transactions%rowtype;
  v_returned_receipt_lines jsonb;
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

  select
    v.normalized_items,
    v.line_totals_usd,
    v.product_ids,
    v.origin_transaction_ids,
    v.total_usd,
    v.origin_sale_id
  into
    v_normalized_returned_items,
    v_returned_line_totals_usd,
    v_returned_product_ids,
    v_returned_origin_tx_ids,
    v_credit_usd,
    v_origin_sale_id
  from returns.validate_returned_lines(
    p_business_id,
    p_returned_items,
    'Debe indicar al menos un producto devuelto.',
    'de entrada',
    'El Valor de lo devuelto',
    true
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

  perform returns.lock_and_validate_origins(
    p_business_id,
    v_normalized_returned_items,
    v_returned_origin_tx_ids,
    'de entrada',
    true
  );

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
    v_origin_sale_id,
    null,
    null
  )
  returning * into v_return;

  v_returned_receipt_lines := returns.insert_returned_items(
    p_business_id,
    v_return.id,
    v_normalized_returned_items,
    v_returned_line_totals_usd,
    v_allocated_returned_ves,
    v_exchange_rate,
    'de entrada'
  );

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
$$;

-- Vistas de trazabilidad de entregas y renglones devueltos (ADR 0009, 0010, 0014).
create or replace view returns.returnable_deliveries
with (security_invoker = true) as
select
  t.id,
  t.business_id,
  returns.delivery_kind(t.sale_id, t.return_id) as delivery_kind,
  t.sale_id,
  t.return_id,
  t.line_number,
  t.product_id,
  coalesce(t.product_code, p.code::text) as product_code,
  coalesce(t.product_description, p.description::text) as product_description,
  (t.product_code is null or t.product_description is null) as is_current_product_reference,
  t.quantity as delivered_quantity,
  case
    when cashea_voided.is_voided_return then t.quantity
    else coalesce(ret.returned_quantity, 0)::integer
  end as returned_quantity,
  case
    when cashea_voided.is_voided_return then 0
    else greatest(t.quantity - coalesce(ret.returned_quantity, 0), 0)::integer
  end as available_quantity,
  t.price_usd,
  t.price_ves,
  t.total_usd,
  t.total_ves,
  t.exchange_rate,
  t.user_id,
  t.date,
  t.time,
  t.created_at
from public.transactions t
join public.products p
  on p.business_id = t.business_id
  and p.id = t.product_id
left join lateral (
  select sum(ri.quantity)::integer as returned_quantity
  from public.return_items ri
  where ri.business_id = t.business_id
    and ri.origin_transaction_id = t.id
) ret on true
left join lateral (
  select exists (
    select 1
    from public.cashea_orders co
    where t.sale_id is not null
      and co.business_id = t.business_id
      and co.sale_id = t.sale_id
      and co.status = 'voided'::public.cashea_order_status
      and co.void_reason = 'customer_return'::public.cashea_void_reason
  ) as is_voided_return
) cashea_voided on true;

create or replace view api.returnable_deliveries
with (security_invoker = true) as
select
  id,
  business_id,
  delivery_kind,
  sale_id,
  return_id,
  line_number,
  product_id,
  product_code,
  product_description,
  is_current_product_reference,
  delivered_quantity,
  returned_quantity,
  available_quantity,
  price_usd,
  price_ves,
  total_usd,
  total_ves,
  exchange_rate,
  user_id,
  date,
  "time",
  created_at
from returns.returnable_deliveries;

create or replace view returns.return_lines
with (security_invoker = true) as
select
  ri.id,
  ri.business_id,
  ri.return_id,
  r.type as return_type,
  r.date as return_date,
  r.created_at as return_created_at,
  ri.product_id,
  coalesce(ri.product_code, p.code::text) as product_code,
  coalesce(ri.product_description, p.description::text) as product_description,
  (ri.product_code is null or ri.product_description is null) as is_current_product_reference,
  ri.quantity,
  ri.price_usd,
  ri.price_ves,
  ri.origin_transaction_id,
  case
    when ot.id is null then null::text
    else returns.delivery_kind(ot.sale_id, ot.return_id)
  end as origin_delivery_kind,
  ot.sale_id as origin_sale_id,
  ot.return_id as origin_return_id,
  ot.date as origin_date,
  ot.created_at as origin_created_at,
  ot.line_number as origin_line_number,
  case
    when ot.id is null then null::text
    else coalesce(ot.product_code, op.code::text)
  end as origin_product_code,
  case
    when ot.id is null then null::text
    else coalesce(ot.product_description, op.description::text)
  end as origin_product_description,
  ot.quantity as origin_delivered_quantity,
  ot.price_usd as origin_price_usd
from public.return_items ri
join public.returns r
  on r.business_id = ri.business_id
  and r.id = ri.return_id
join public.products p
  on p.business_id = ri.business_id
  and p.id = ri.product_id
left join public.transactions ot
  on ot.business_id = ri.business_id
  and ot.id = ri.origin_transaction_id
left join public.products op
  on op.business_id = ot.business_id
  and op.id = ot.product_id;

create or replace view api.return_lines
with (security_invoker = true) as
select
  id,
  business_id,
  return_id,
  return_type,
  return_date,
  return_created_at,
  product_id,
  product_code,
  product_description,
  is_current_product_reference,
  quantity,
  price_usd,
  price_ves,
  origin_transaction_id,
  origin_delivery_kind,
  origin_sale_id,
  origin_return_id,
  origin_date,
  origin_created_at,
  origin_line_number,
  origin_product_code,
  origin_product_description,
  origin_delivered_quantity,
  origin_price_usd
from returns.return_lines;

revoke all on table returns.returnable_deliveries from public, anon;
revoke all on table api.returnable_deliveries from public, anon;
revoke all on table returns.return_lines from public, anon;
revoke all on table api.return_lines from public, anon;

grant select on table returns.returnable_deliveries to authenticated, service_role;
grant select on table api.returnable_deliveries to authenticated, service_role;
grant select on table returns.return_lines to authenticated, service_role;
grant select on table api.return_lines to authenticated, service_role;

-- Actualizar sales.sales para reconocer también devoluciones vinculadas a nivel de renglón (incluidas ventas heredadas).
create or replace view sales.sales
with (security_invoker = true) as
select
  ('sale:'::text || (s.id)::text) as id,
  s.business_id,
  s.id as sale_id,
  'sale'::text as source_kind,
  s.user_id,
  (u.fullname)::text as seller_fullname,
  s.date,
  s.time,
  s.created_at,
  coalesce(s.exchange_rate, agg.exchange_rate) as exchange_rate,
  agg.line_count,
  agg.quantity,
  (agg.products_total_usd + s.surcharge_usd) as total_usd,
  (agg.products_total_ves + s.surcharge_ves) as total_ves,
  agg.lines,
  co.id as cashea_order_id,
  co.order_number as cashea_order_number,
  co.status as cashea_order_status,
  co.void_reason as cashea_order_void_reason,
  rr.id as replacement_return_id,
  rr.date as replacement_return_date,
  orr.id as origin_return_id,
  orr.date as origin_return_date,
  agg.products_total_usd,
  agg.products_total_ves,
  s.surcharge_usd,
  s.surcharge_ves
from public.sales s
join lateral (
  select
    (min(l.exchange_rate))::numeric(12,4) as exchange_rate,
    (count(*))::integer as line_count,
    (sum(l.quantity))::integer as quantity,
    sum(l.total_usd) as products_total_usd,
    sum(l.total_ves) as products_total_ves,
    jsonb_agg(
      jsonb_build_object(
        'id', l.id,
        'product_id', l.product_id,
        'product_code', l.product_code,
        'product_description', l.product_description,
        'is_current_product_reference', l.is_current_product_reference,
        'quantity', l.quantity,
        'price_usd', l.price_usd,
        'price_ves', l.price_ves,
        'total_usd', l.total_usd,
        'total_ves', l.total_ves
      )
      order by coalesce(l.line_number, 2147483647), l.created_at, l.id
    ) as lines
  from sales.sale_lines l
  where l.business_id = s.business_id
    and l.sale_id = s.id
  having count(*) > 0
) agg on true
left join public.users u on u.id = s.user_id
left join lateral (
  select o.id, o.order_number, o.status, o.void_reason
  from public.cashea_orders o
  where o.business_id = s.business_id
    and o.sale_id = s.id
    and (o.status <> 'voided'::public.cashea_order_status or o.void_reason = 'customer_return'::public.cashea_void_reason)
  order by
    case when o.status <> 'voided'::public.cashea_order_status then 0 else 1 end,
    o.created_at desc,
    o.id desc
  limit 1
) co on true
left join lateral (
  select r.id, r.date
  from public.returns r
  where r.business_id = s.business_id
    and r.replacement_sale_id = s.id
  order by r.created_at desc, r.id desc
  limit 1
) rr on true
left join lateral (
  select r.id, r.date
  from public.returns r
  where r.business_id = s.business_id
    and (
      r.origin_sale_id = s.id
      or exists (
        select 1
        from public.return_items ri
        join public.transactions t
          on t.business_id = ri.business_id
          and t.id = ri.origin_transaction_id
        where ri.business_id = r.business_id
          and ri.return_id = r.id
          and t.sale_id = s.id
      )
    )
  order by r.created_at desc, r.id desc
  limit 1
) orr on true
union all
select
  l.sale_record_id as id,
  l.business_id,
  null::uuid as sale_id,
  l.source_kind,
  l.user_id,
  (u.fullname)::text as seller_fullname,
  l.date,
  l.time,
  l.created_at,
  l.exchange_rate,
  1 as line_count,
  l.quantity,
  (l.total_usd)::numeric as total_usd,
  (l.total_ves)::numeric as total_ves,
  jsonb_build_array(
    jsonb_build_object(
      'id', l.id,
      'product_id', l.product_id,
      'product_code', l.product_code,
      'product_description', l.product_description,
      'is_current_product_reference', l.is_current_product_reference,
      'quantity', l.quantity,
      'price_usd', l.price_usd,
      'price_ves', l.price_ves,
      'total_usd', l.total_usd,
      'total_ves', l.total_ves
    )
  ) as lines,
  null::uuid as cashea_order_id,
  null::text as cashea_order_number,
  null::public.cashea_order_status as cashea_order_status,
  null::public.cashea_void_reason as cashea_order_void_reason,
  null::uuid as replacement_return_id,
  null::date as replacement_return_date,
  orr.id as origin_return_id,
  orr.date as origin_return_date,
  (l.total_usd)::numeric as products_total_usd,
  (l.total_ves)::numeric as products_total_ves,
  (0)::numeric(12,2) as surcharge_usd,
  (0)::numeric(12,2) as surcharge_ves
from sales.sale_lines l
left join public.users u on u.id = l.user_id
left join lateral (
  select r.id, r.date
  from public.return_items ri
  join public.returns r
    on r.business_id = ri.business_id
    and r.id = ri.return_id
  where ri.business_id = l.business_id
    and ri.origin_transaction_id = l.id
  order by r.created_at desc, r.id desc
  limit 1
) orr on true
where l.sale_id is null;
