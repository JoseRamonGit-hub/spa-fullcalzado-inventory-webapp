alter table public.inventory_movements
  add column code_before text,
  add column code_after text,
  add column description_after text;

alter function private.edit_product(uuid, uuid, varchar, varchar, numeric, integer) set schema inventory;

create or replace function inventory.edit_product(
  p_business_id uuid, p_product_id uuid, p_code varchar default null,
  p_description varchar default null, p_price_usd numeric default null, p_stock integer default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_old public.products%rowtype;
  v_code text;
  v_description text;
  v_price numeric;
begin
  perform private.require_business_permission(
    p_business_id, 'products.manage', 'Solo un administrador puede editar productos'
  );

  select * into v_old from public.products
  where business_id = p_business_id and id = p_product_id for update;
  if not found then
    raise exception 'Producto no encontrado';
  end if;

  if p_stock is not null and p_stock <> v_old.stock then
    raise exception using errcode = '22023',
      message = 'Las existencias deben modificarse mediante un ajuste de inventario';
  end if;

  v_code := coalesce(btrim(p_code), v_old.code);
  v_description := coalesce(btrim(p_description), v_old.description);
  v_price := coalesce(p_price_usd, v_old.price_usd);

  if v_code = '' then
    raise exception using errcode = '22023', message = 'El código es obligatorio';
  elsif char_length(v_code) > 20 then
    raise exception using errcode = '22023', message = 'El código no puede superar 20 caracteres';
  elsif v_description = '' then
    raise exception using errcode = '22023', message = 'La descripción es obligatoria';
  elsif char_length(v_description) > 120 then
    raise exception using errcode = '22023', message = 'La descripción no puede superar 120 caracteres';
  elsif v_price < 0 then
    raise exception using errcode = '22023', message = 'El precio no puede ser negativo';
  elsif v_price > 9999999999.99 or v_price <> round(v_price, 2) then
    raise exception using errcode = '22023', message = 'Revisa el precio y usa hasta dos decimales';
  end if;

  if (v_code, v_description, v_price) = (v_old.code, v_old.description, v_old.price_usd) then
    raise exception using errcode = '22023', message = 'No se detectaron cambios en los datos del producto';
  end if;

  begin
    update public.products
    set code = v_code, description = v_description, price_usd = v_price, updated_at = now()
    where business_id = p_business_id and id = p_product_id;
  exception when unique_violation then
    raise exception using errcode = '23505', message = 'El código ya existe en este negocio. Elige otro código.';
  end;

  insert into public.inventory_movements (
    business_id, product_id, type, quantity, user_id, stock_before, price_usd,
    price_usd_before, code_before, code_after, description_before, description_after
  ) values (
    p_business_id, p_product_id, 'edit', 0, auth.uid(), v_old.stock, v_price,
    nullif(v_old.price_usd, v_price), nullif(v_old.code, v_code), v_code,
    nullif(v_old.description, v_description), v_description
  );

  return jsonb_build_object(
    'id', p_product_id, 'business_id', p_business_id,
    'stock_before', v_old.stock, 'stock_after', v_old.stock,
    'price_usd_before', v_old.price_usd, 'price_usd_after', v_price
  );
end;
$$;

create or replace function public.edit_product(
  p_business_id uuid, p_product_id uuid, p_code varchar default null,
  p_description varchar default null, p_price_usd numeric default null, p_stock integer default null
) returns jsonb
language sql security invoker set search_path = ''
as $$
  select inventory.edit_product($1, $2, $3, $4, $5, $6);
$$;

create function api.edit_product(
  p_business_id uuid, p_product_id uuid, p_code varchar default null,
  p_description varchar default null, p_price_usd numeric default null
) returns void
language sql security invoker set search_path = ''
as $$
  select inventory.edit_product($1, $2, $3, $4, $5);
$$;

create function api.get_product_history(
  p_business_id uuid, p_product_id uuid, p_start_date date default null,
  p_end_date date default null, p_show_all boolean default false
) returns table (
  id uuid, business_id uuid, product_id uuid, user_id uuid, type public.movement_types,
  quantity integer, date date, "time" time, created_at timestamptz, sale_id uuid, return_id uuid,
  stock_before integer, price_usd numeric, price_usd_before numeric, description_before text,
  adjustment_reason text, user_fullname text, is_replacement_exit boolean,
  cashea_order_id uuid, cashea_order_number text, cashea_order_status public.cashea_order_status,
  cashea_order_void_reason public.cashea_void_reason, code_before text, code_after text, description_after text
)
language sql stable security invoker set search_path = ''
as $$
  select h.id, h.business_id, h.product_id, h.user_id, h.type, h.quantity, h.date, h.time,
    h.created_at, h.sale_id, h.return_id, h.stock_before, h.price_usd, h.price_usd_before,
    h.description_before, h.adjustment_reason, h.user_fullname, h.is_replacement_exit,
    h.cashea_order_id, h.cashea_order_number, h.cashea_order_status, h.cashea_order_void_reason,
    m.code_before, m.code_after, m.description_after
  from public.get_product_history($1, $2, $3, $4, $5) with ordinality h
  join public.inventory_movements m on m.business_id = h.business_id and m.id = h.id
  order by h.ordinality;
$$;

revoke all on function api.edit_product(uuid, uuid, varchar, varchar, numeric),
  api.get_product_history(uuid, uuid, date, date, boolean) from public, anon;
grant execute on function api.edit_product(uuid, uuid, varchar, varchar, numeric),
  api.get_product_history(uuid, uuid, date, date, boolean) to authenticated;

alter function private.set_product_active(uuid, uuid, boolean) set schema inventory;

create or replace function public.set_product_active(p_business_id uuid, p_product_id uuid, p_active boolean)
returns void language sql security invoker set search_path = ''
as $$
  select inventory.set_product_active($1, $2, $3);
$$;

create function api.set_product_active(p_business_id uuid, p_product_id uuid, p_active boolean)
returns void language sql security invoker set search_path = ''
as $$
  select inventory.set_product_active($1, $2, $3);
$$;

revoke all on function api.set_product_active(uuid, uuid, boolean) from public, anon;
grant execute on function api.set_product_active(uuid, uuid, boolean) to authenticated;

alter table public.transactions add column product_code text, add column product_description text;
alter table public.return_items add column product_code text, add column product_description text;

create function inventory.capture_product_identity()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  select p.code, p.description into new.product_code, new.product_description
  from public.products p
  where p.business_id = new.business_id and p.id = new.product_id
  for update;

  return new;
end;
$$;

revoke all on function inventory.capture_product_identity() from public, anon, authenticated;

create trigger capture_sale_product before insert on public.transactions
for each row execute function inventory.capture_product_identity();

create trigger capture_return_product before insert on public.return_items
for each row execute function inventory.capture_product_identity();
