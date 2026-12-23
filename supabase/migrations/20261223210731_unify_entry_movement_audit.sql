alter function private.log_product_entry() set schema inventory;
alter function private.sync_stock_on_entry_movement() set schema inventory;

-- Legacy product inserts already carry their stock. Forward only the delta for auditing.
create or replace function inventory.log_product_entry()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_quantity integer;
begin
  if pg_trigger_depth() > 1 or current_setting('app.suppress_log_entry', true) = 'true' then
    return new;
  end if;

  perform private.require_business_permission(new.business_id, 'operations.use');
  v_quantity := new.stock - case when tg_op = 'INSERT' then 0 else old.stock end;
  if v_quantity > 0 then
    insert into public.inventory_movements (business_id, product_id, type, quantity, user_id)
    values (new.business_id, new.id, 'entry', v_quantity, auth.uid());
  end if;
  return new;
end;
$$;

create or replace function inventory.sync_stock_on_entry_movement()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_product public.products%rowtype;
begin
  if new.type <> 'entry' then
    return new;
  end if;

  select * into v_product from public.products
  where business_id = new.business_id and id = new.product_id
  for update;

  if not found then
    raise exception 'Producto inexistente o perteneciente a otro negocio';
  end if;

  new.price_usd := coalesce(new.price_usd, v_product.price_usd);
  if pg_trigger_depth() > 1 then
    new.stock_before := v_product.stock - new.quantity;
  else
    if not v_product.active then
      raise exception 'No se puede agregar existencia a un producto inactivo';
    end if;
    new.stock_before := v_product.stock;
    update public.products set stock = stock + new.quantity, updated_at = now()
    where business_id = new.business_id and id = new.product_id;
  end if;
  return new;
end;
$$;

create or replace function inventory.apply_entry_line(p_entry inventory.entries, p_number integer, p_line jsonb)
returns void language plpgsql set search_path = ''
as $$
declare
  v_product_id uuid;
  v_movement_id uuid;
begin
  if jsonb_typeof(p_line->'quantity') is distinct from 'number'
     or p_line->>'quantity' !~ '^[1-9][0-9]*$' then
    raise exception 'La cantidad debe ser un entero positivo.';
  end if;

  if p_line ? 'product_id' then
    if p_line - 'product_id' - 'quantity' <> '{}' or p_line->>'product_id' is null then
      raise exception 'La reposición solo admite el Producto y la cantidad.';
    end if;
    v_product_id := (p_line->>'product_id')::uuid;
  else
    if jsonb_typeof(p_line->'code') is distinct from 'string' or btrim(p_line->>'code') = ''
       or jsonb_typeof(p_line->'description') is distinct from 'string' or btrim(p_line->>'description') = ''
       or jsonb_typeof(p_line->'price_usd') is distinct from 'number' or (p_line->>'price_usd')::numeric < 0 then
      raise exception 'Revisa el código, la descripción y el precio del Producto nuevo.';
    end if;

    if p_line - array['code', 'description', 'quantity', 'price_usd'] <> '{}' then
      raise exception 'El Producto nuevo contiene campos no admitidos.';
    end if;
    if (p_line->>'price_usd')::numeric <> round((p_line->>'price_usd')::numeric, 2) then
      raise exception 'El precio admite hasta dos decimales.';
    end if;

    insert into public.products (business_id, code, description, price_usd, stock)
    values (p_entry.business_id, btrim(p_line->>'code'), btrim(p_line->>'description'),
            (p_line->>'price_usd')::numeric, 0)
    on conflict (business_id, code) do nothing
    returning id into v_product_id;
    if not found then
      raise exception 'El código % ya existe.', btrim(p_line->>'code');
    end if;
  end if;

  -- The existing entry movement trigger locks the product and applies the stock change.
  insert into public.inventory_movements (business_id, product_id, type, quantity, user_id)
  values (p_entry.business_id, v_product_id, 'entry', (p_line->>'quantity')::integer, p_entry.user_id)
  returning id into v_movement_id;

  insert into inventory.entry_lines (business_id, entry_id, line_number, movement_id, code, description)
  select p_entry.business_id, p_entry.id, p_number, v_movement_id, p.code, p.description
  from public.products p where p.business_id = p_entry.business_id and p.id = v_product_id;
exception
  when raise_exception then
    raise exception 'Renglón %: %', p_number, sqlerrm;
  when data_exception then
    raise exception 'Renglón %: Revisa el formato y los límites de los datos.', p_number;
end;
$$;
