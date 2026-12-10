-- Replace the prior signature so existing calls resolve through the defaults.
drop function public.process_return(uuid, text, jsonb, jsonb, numeric, text);
drop function private.process_return(uuid, text, jsonb, jsonb, numeric, text);

create function private.process_return(
  p_business_id uuid,
  p_type text,
  p_returned_items jsonb,
  p_new_items jsonb,
  p_exchange_rate numeric,
  p_notes text,
  p_origin_sale_id uuid,
  p_pending_cashea_order_id uuid
) returns jsonb
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_user_role public.roles;
  v_return_id uuid;
  v_credit_usd numeric(12,2) := 0;
  v_credit_ves numeric(12,2) := 0;
  v_new_total_usd numeric(12,2) := 0;
  v_new_total_ves numeric(12,2) := 0;
  v_diff_usd numeric(12,2) := 0;
  v_diff_ves numeric(12,2) := 0;
  v_return_type public.return_types;
  v_item jsonb;
  v_product_id uuid;
  v_quantity integer;
  v_date date := (now() at time zone 'America/Caracas')::date;
  v_time time := (now() at time zone 'America/Caracas')::time;
begin
  perform private.require_business_write_access(p_business_id);
  v_user_role := private.current_user_role();

  if p_origin_sale_id is not null and not exists (
    select 1
    from public.sales s
    where s.business_id = p_business_id
      and s.id = p_origin_sale_id
  ) then
    raise exception 'Venta original inexistente o perteneciente a otro negocio';
  end if;

  if p_exchange_rate is null or p_exchange_rate <= 0 then
    raise exception 'La tasa de cambio es requerida y debe ser mayor a 0';
  end if;

  if p_returned_items is null
     or jsonb_typeof(p_returned_items) <> 'array'
     or jsonb_array_length(p_returned_items) = 0 then
    raise exception 'Debe indicar al menos un producto devuelto';
  end if;

  if p_new_items is not null and jsonb_typeof(p_new_items) <> 'array' then
    raise exception 'Los productos nuevos deben enviarse como una lista';
  end if;

  v_return_type := p_type::public.return_types;

  for v_item in select value from jsonb_array_elements(p_returned_items) loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;

    if v_quantity <= 0 then
      raise exception 'Las cantidades deben ser mayores a cero';
    end if;

    if not exists (
      select 1
      from public.products p
      where p.business_id = p_business_id
        and p.id = v_product_id
    ) then
      raise exception 'Producto devuelto no pertenece al negocio';
    end if;
  end loop;

  if p_new_items is not null then
    for v_item in select value from jsonb_array_elements(p_new_items) loop
      v_product_id := (v_item->>'product_id')::uuid;
      v_quantity := (v_item->>'quantity')::integer;

      if v_quantity <= 0 then
        raise exception 'Las cantidades deben ser mayores a cero';
      end if;

      if not exists (
        select 1
        from public.products p
        where p.business_id = p_business_id
          and p.id = v_product_id
          and p.active
      ) then
        raise exception 'Producto de cambio inexistente, inactivo o de otro negocio';
      end if;
    end loop;
  end if;

  select
    coalesce(sum((item->>'price_usd')::numeric * (item->>'quantity')::integer), 0),
    coalesce(sum((item->>'price_ves')::numeric * (item->>'quantity')::integer), 0)
  into v_credit_usd, v_credit_ves
  from jsonb_array_elements(p_returned_items) item;

  if p_new_items is not null and jsonb_array_length(p_new_items) > 0 then
    select
      coalesce(sum((item->>'price_usd')::numeric * (item->>'quantity')::integer), 0),
      coalesce(sum((item->>'price_ves')::numeric * (item->>'quantity')::integer), 0)
    into v_new_total_usd, v_new_total_ves
    from jsonb_array_elements(p_new_items) item;
  end if;

  v_diff_usd := v_new_total_usd - v_credit_usd;
  v_diff_ves := v_new_total_ves - v_credit_ves;

  if v_user_role = 'employee' then
    if v_return_type = 'refund' then
      raise exception 'Solo un administrador puede procesar devoluciones';
    end if;

    if v_diff_usd < 0 then
      raise exception 'Solo un administrador puede procesar cambios con saldo a favor';
    end if;
  end if;

  if p_pending_cashea_order_id is not null then
    perform private.require_business_admin_access(p_business_id);

    -- Serialize with collection and cancellation of the order shown in the wizard.
    perform 1
    from public.cashea_orders o
    where o.business_id = p_business_id
      and o.sale_id = p_origin_sale_id
      and o.id = p_pending_cashea_order_id
      and o.status = 'pending'
    for update;

    if not found then
      raise exception 'La Orden Cashea ya no está pendiente para esta Venta';
    end if;
  end if;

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
    origin_sale_id
  )
  values (
    p_business_id,
    v_return_type,
    v_credit_usd,
    v_credit_ves,
    v_diff_usd,
    v_diff_ves,
    p_exchange_rate,
    v_actor,
    v_date,
    v_time,
    p_notes,
    p_origin_sale_id
  )
  returning id into v_return_id;

  for v_item in select value from jsonb_array_elements(p_returned_items) loop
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
      v_return_id,
      (v_item->>'product_id')::uuid,
      (v_item->>'quantity')::integer,
      (v_item->>'price_usd')::numeric,
      (v_item->>'price_ves')::numeric
    );
  end loop;

  if p_new_items is not null and jsonb_array_length(p_new_items) > 0 then
    for v_item in select value from jsonb_array_elements(p_new_items) loop
      insert into public.transactions (
        business_id,
        product_id,
        quantity,
        price_usd,
        price_ves,
        exchange_rate,
        user_id,
        date,
        time,
        return_id
      )
      values (
        p_business_id,
        (v_item->>'product_id')::uuid,
        (v_item->>'quantity')::integer,
        (v_item->>'price_usd')::numeric,
        (v_item->>'price_ves')::numeric,
        p_exchange_rate,
        v_actor,
        v_date,
        v_time,
        v_return_id
      );
    end loop;
  end if;

  return jsonb_build_object(
    'id', v_return_id,
    'business_id', p_business_id,
    'type', v_return_type,
    'credit_usd', v_credit_usd,
    'credit_ves', v_credit_ves,
    'difference_usd', v_diff_usd,
    'difference_ves', v_diff_ves,
    'exchange_rate', p_exchange_rate,
    'date', v_date,
    'time', v_time
  );
end;
$$;

create function public.process_return(
  p_business_id uuid,
  p_type text,
  p_returned_items jsonb,
  p_new_items jsonb default null,
  p_exchange_rate numeric default null,
  p_notes text default null,
  p_origin_sale_id uuid default null,
  p_pending_cashea_order_id uuid default null
) returns jsonb
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $_$
  select private.process_return($1, $2, $3, $4, $5, $6, $7, $8)
$_$;

revoke all on function private.process_return(uuid, text, jsonb, jsonb, numeric, text, uuid, uuid)
  from public, anon;
grant execute on function private.process_return(uuid, text, jsonb, jsonb, numeric, text, uuid, uuid)
  to authenticated, service_role;

revoke all on function public.process_return(uuid, text, jsonb, jsonb, numeric, text, uuid, uuid)
  from public, anon;
grant execute on function public.process_return(uuid, text, jsonb, jsonb, numeric, text, uuid, uuid)
  to authenticated, service_role;
