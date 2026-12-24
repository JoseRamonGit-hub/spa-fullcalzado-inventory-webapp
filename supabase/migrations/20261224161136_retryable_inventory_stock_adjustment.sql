create table inventory.stock_adjustment_requests (
  business_id uuid not null,
  user_id uuid not null references public.users(id),
  request_id uuid not null,
  movement_id uuid not null unique,
  primary key (business_id, user_id, request_id),
  foreign key (business_id, movement_id) references public.inventory_movements(business_id, id)
);

alter table inventory.stock_adjustment_requests enable row level security;
revoke all on inventory.stock_adjustment_requests from public, anon, authenticated;

create function inventory.adjust_product_stock(
  p_business_id uuid, p_request_id uuid, p_product_id uuid,
  p_expected_stock integer, p_new_stock integer, p_reason text
) returns public.inventory_movements
language plpgsql security definer
set search_path = ''
as $$
declare
  v_previous_suppression text := current_setting('app.suppress_log_entry', true);
  v_actor uuid := auth.uid();
  v_product public.products%rowtype;
  v_movement public.inventory_movements%rowtype;
  v_reason text := btrim(p_reason);
  v_recorded_at timestamptz := now();
begin
  perform private.require_business_permission(
    p_business_id, 'products.manage', 'Solo un administrador puede ajustar existencias'
  );

  if p_request_id is null then
    raise exception using errcode = '22023', message = 'Falta la clave de confirmación del ajuste';
  end if;
  if p_expected_stock is null or p_expected_stock < 0 then
    raise exception using errcode = '22023', message = 'El stock esperado no es válido';
  end if;
  if p_new_stock is null or p_new_stock < 0 then
    raise exception using errcode = '22023', message = 'Las existencias no pueden ser negativas';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception using errcode = '22023', message = 'Indica un motivo de al menos 3 caracteres';
  end if;
  if char_length(v_reason) > 240 then
    raise exception using errcode = '22023', message = 'El motivo no puede superar 240 caracteres';
  end if;

  select * into v_product from public.products
  where business_id = p_business_id and id = p_product_id
  for update;
  if not found then
    raise exception 'Producto no encontrado';
  end if;

  select m.* into v_movement
  from inventory.stock_adjustment_requests r
  join public.inventory_movements m on m.business_id = r.business_id and m.id = r.movement_id
  where r.business_id = p_business_id and r.user_id = v_actor and r.request_id = p_request_id;
  if found then
    if v_movement.product_id <> p_product_id or v_movement.stock_before <> p_expected_stock
      or v_movement.stock_before + v_movement.quantity <> p_new_stock
      or v_movement.adjustment_reason <> v_reason then
      raise exception 'La clave de confirmación ya se usó con otro ajuste.';
    end if;
    return v_movement;
  end if;

  if v_product.stock <> p_expected_stock then
    raise exception using errcode = '40001', message = format(
      'Las existencias cambiaron de %s a %s mientras revisabas el ajuste. Actualiza el producto e inténtalo nuevamente.',
      p_expected_stock, v_product.stock
    );
  end if;
  if p_new_stock = v_product.stock then
    raise exception using errcode = '22023', message = 'Las nuevas existencias deben ser diferentes a las actuales';
  end if;

  if v_product.updated_at > v_recorded_at then
    v_recorded_at := clock_timestamp();
  end if;
  perform set_config('app.suppress_log_entry', 'true', true);
  update public.products set stock = p_new_stock, updated_at = v_recorded_at
  where business_id = p_business_id and id = p_product_id;
  perform set_config('app.suppress_log_entry', v_previous_suppression, true);

  insert into public.inventory_movements (
    business_id, type, product_id, quantity, user_id, stock_before, price_usd, adjustment_reason,
    created_at, date, time
  ) values (
    p_business_id, 'edit', p_product_id, p_new_stock - v_product.stock, v_actor,
    v_product.stock, v_product.price_usd, v_reason, v_recorded_at,
    (v_recorded_at at time zone 'America/Caracas')::date, (v_recorded_at at time zone 'America/Caracas')::time
  ) returning * into v_movement;

  insert into inventory.stock_adjustment_requests (business_id, user_id, request_id, movement_id)
  values (p_business_id, v_actor, p_request_id, v_movement.id);

  return v_movement;
end;
$$;

create function api.adjust_product_stock(
  p_business_id uuid, p_request_id uuid, p_product_id uuid,
  p_expected_stock integer, p_new_stock integer, p_reason text
) returns table (
  movement_id uuid, business_id uuid, product_id uuid, user_id uuid, created_at timestamptz,
  stock_before integer, stock_after integer, quantity integer, reason text
)
language sql security invoker set search_path = ''
as $$
  select m.id, m.business_id, m.product_id, m.user_id, m.created_at,
    m.stock_before, m.stock_before + m.quantity, m.quantity, m.adjustment_reason
  from inventory.adjust_product_stock($1, $2, $3, $4, $5, $6) m;
$$;

create or replace function public.adjust_product_stock(
  p_business_id uuid, p_product_id uuid, p_expected_stock integer, p_new_stock integer, p_reason text
) returns jsonb
language sql security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.product_id, 'business_id', a.business_id, 'stock_before', a.stock_before,
    'stock_after', a.stock_after, 'quantity', a.quantity, 'reason', a.reason
  ) from api.adjust_product_stock($1, gen_random_uuid(), $2, $3, $4, $5) a;
$$;

drop function private.adjust_product_stock(uuid, uuid, integer, integer, text);

revoke all on function inventory.adjust_product_stock(uuid, uuid, uuid, integer, integer, text) from public, anon;
revoke all on function api.adjust_product_stock(uuid, uuid, uuid, integer, integer, text) from public, anon;
grant execute on function inventory.adjust_product_stock(uuid, uuid, uuid, integer, integer, text) to authenticated, service_role;
grant execute on function api.adjust_product_stock(uuid, uuid, uuid, integer, integer, text) to authenticated, service_role;

create or replace function private.process_sale_transaction() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_product public.products%rowtype;
  v_recorded_at timestamptz := new.created_at;
begin
  select * into v_product from public.products
  where business_id = new.business_id and id = new.product_id
  for update;
  if not found then
    raise exception 'Producto inexistente o perteneciente a otro negocio';
  end if;
  if v_product.stock < new.quantity then
    raise exception 'Existencia insuficiente para el producto %', v_product.code;
  end if;

  -- Una Venta puede empezar antes que el ajuste que obtuvo primero el bloqueo.
  if v_product.updated_at > now() then
    v_recorded_at := clock_timestamp();
  end if;
  update public.products set stock = stock - new.quantity, updated_at = greatest(now(), v_recorded_at)
  where business_id = new.business_id and id = new.product_id;

  insert into public.inventory_movements (
    business_id, type, product_id, quantity, user_id, date, time, created_at,
    sale_id, return_id, stock_before, price_usd
  ) values (
    new.business_id, 'exit', new.product_id, new.quantity, new.user_id, new.date, new.time, v_recorded_at,
    new.sale_id, new.return_id, v_product.stock, new.price_usd
  );
  return new;
end;
$$;
