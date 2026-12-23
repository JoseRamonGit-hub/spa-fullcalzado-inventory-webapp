create schema inventory;
revoke all on schema inventory from public, anon, authenticated;
grant usage on schema inventory to authenticated;

create table inventory.entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  user_id uuid not null references public.users(id),
  created_at timestamptz not null default now(),
  request_id uuid not null,
  requested_lines jsonb not null,
  constraint entry_request unique (business_id, user_id, request_id),
  unique (business_id, id)
);

alter table public.inventory_movements add unique (business_id, id);

-- Each line extends a single audited movement with the catalog values at receipt.
create table inventory.entry_lines (
  business_id uuid not null,
  entry_id uuid not null,
  line_number integer not null,
  movement_id uuid not null unique,
  code text not null,
  description text not null,
  primary key (business_id, entry_id, line_number),
  foreign key (business_id, entry_id) references inventory.entries(business_id, id),
  foreign key (business_id, movement_id) references public.inventory_movements(business_id, id)
);

alter table inventory.entries enable row level security;
alter table inventory.entry_lines enable row level security;
revoke all on inventory.entries, inventory.entry_lines from public, anon, authenticated;

create function inventory.apply_entry_line(p_entry inventory.entries, p_number integer, p_line jsonb)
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

revoke all on function inventory.apply_entry_line(inventory.entries, integer, jsonb) from public, anon, authenticated;

create function inventory.confirm_entry(p_business_id uuid, p_request_id uuid, p_lines jsonb)
returns table(entry_id uuid, business_id uuid, user_id uuid, created_at timestamptz, lines jsonb)
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_entry inventory.entries%rowtype;
  v_line jsonb;
  v_number integer;
begin
  perform private.require_business_permission(p_business_id, 'operations.use');
  if p_request_id is null then
    raise exception 'Falta la clave de confirmación de la Entrada.';
  end if;

  if jsonb_typeof(p_lines) is distinct from 'array' or p_lines = '[]'::jsonb then
    raise exception 'La Entrada debe tener al menos un renglón.';
  end if;

  insert into inventory.entries (business_id, user_id, request_id, requested_lines)
  values (p_business_id, v_actor, p_request_id, p_lines)
  on conflict on constraint entry_request do nothing
  returning * into v_entry;

  if not found then
    select e.* into strict v_entry from inventory.entries e
    where e.business_id = p_business_id and e.user_id = v_actor and e.request_id = p_request_id;
    if v_entry.requested_lines is distinct from p_lines then
      raise exception 'La clave de confirmación ya se usó con otra Entrada.';
    end if;
  else
    for v_line, v_number in
      select value, ordinality from jsonb_array_elements(p_lines) with ordinality
    loop
      perform inventory.apply_entry_line(v_entry, v_number, v_line);
    end loop;
  end if;

  return query
    select v_entry.id, p_business_id, v_actor, v_entry.created_at,
      jsonb_agg(jsonb_build_object(
        'movement_id', m.id, 'product_id', m.product_id, 'quantity', m.quantity,
        'code', l.code, 'description', l.description, 'price_usd', m.price_usd
      ) order by l.line_number)
    from inventory.entry_lines l
    join public.inventory_movements m on m.business_id = l.business_id and m.id = l.movement_id
    where l.business_id = p_business_id and l.entry_id = v_entry.id;
end;
$$;

create function api.confirm_inventory_entry(p_business_id uuid, p_request_id uuid, p_lines jsonb)
returns table(entry_id uuid, business_id uuid, user_id uuid, created_at timestamptz, lines jsonb)
language sql security invoker set search_path = ''
as $$
  select * from inventory.confirm_entry(p_business_id, p_request_id, p_lines);
$$;

revoke all on function inventory.confirm_entry(uuid, uuid, jsonb) from public, anon;
revoke all on function api.confirm_inventory_entry(uuid, uuid, jsonb) from public, anon;
grant execute on function inventory.confirm_entry(uuid, uuid, jsonb) to authenticated;
grant execute on function api.confirm_inventory_entry(uuid, uuid, jsonb) to authenticated;
