create or replace function inventory.apply_entry_line(p_entry inventory.entries, p_number integer, p_line jsonb)
returns void language plpgsql set search_path = ''
as $_$
declare
  v_edit jsonb := p_line->'catalog_edit';
  v_product_id uuid;
  v_movement_id uuid;
begin
  if jsonb_typeof(p_line->'quantity') is distinct from 'number'
     or p_line->>'quantity' !~ '^[1-9][0-9]*$' then
    raise exception 'La cantidad debe ser un entero positivo.';
  end if;

  if p_line ? 'product_id' then
    if p_line - array['product_id', 'quantity', 'catalog_edit'] <> '{}' or p_line->>'product_id' is null then
      raise exception 'La reposición contiene campos no admitidos.';
    end if;
    v_product_id := (p_line->>'product_id')::uuid;

    if v_edit is not null then
      if jsonb_typeof(v_edit) <> 'object' or v_edit = '{}'
         or v_edit - array['description', 'price_usd'] <> '{}'
         or (v_edit ? 'description' and jsonb_typeof(v_edit->'description') <> 'string')
         or (v_edit ? 'price_usd' and jsonb_typeof(v_edit->'price_usd') <> 'number') then
        raise exception 'Revisa los cambios de descripción y precio del Producto.';
      end if;

      perform inventory.edit_product(
        p_entry.business_id, v_product_id,
        p_description => v_edit->>'description',
        p_price_usd => (v_edit->>'price_usd')::numeric
      );
    end if;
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
  when raise_exception or invalid_parameter_value then
    raise exception 'Renglón %: %', p_number, sqlerrm;
  when data_exception then
    raise exception 'Renglón %: Revisa el formato y los límites de los datos.', p_number;
end;
$_$;
