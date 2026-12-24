create or replace function inventory.entry_receipt_lines(p_business_id uuid, p_entry_id uuid)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_agg(jsonb_build_object(
    'movement_id', m.id, 'product_id', m.product_id, 'quantity', m.quantity,
    'code', l.code, 'description', l.description, 'price_usd', m.price_usd
  ) order by l.line_number)
  from inventory.entry_lines l
  join public.inventory_movements m on m.business_id = l.business_id and m.id = l.movement_id
  where l.business_id = p_business_id and l.entry_id = p_entry_id;
$$;

revoke all on function inventory.entry_receipt_lines(uuid, uuid) from public, anon, authenticated;

create or replace function inventory.confirm_entry(p_business_id uuid, p_request_id uuid, p_lines jsonb)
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

  return query select v_entry.id, p_business_id, v_actor, v_entry.created_at,
    inventory.entry_receipt_lines(p_business_id, v_entry.id);
end;
$$;

create or replace function inventory.get_entry(p_business_id uuid, p_movement_id uuid)
returns table(entry_id uuid, business_id uuid, created_at timestamptz, author_name text, lines jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_business_read_access(p_business_id);

  return query
    select e.id, e.business_id, e.created_at, u.fullname::text,
      inventory.entry_receipt_lines(e.business_id, e.id)
    from inventory.entry_lines l
    join inventory.entries e on e.business_id = l.business_id and e.id = l.entry_id
    join public.users u on u.id = e.user_id
    where l.business_id = p_business_id and l.movement_id = p_movement_id;
  if found then
    return;
  end if;

  return query
    select null::uuid, m.business_id, coalesce(m.created_at, (m.date + m.time) at time zone 'America/Caracas'),
      u.fullname::text, jsonb_build_array(jsonb_build_object(
        'movement_id', m.id, 'product_id', m.product_id, 'quantity', m.quantity,
        'code', p.code, 'description', p.description, 'price_usd', m.price_usd
      ))
    from public.inventory_movements m
    join public.products p on p.business_id = m.business_id and p.id = m.product_id
    join public.users u on u.id = m.user_id
    where m.business_id = p_business_id and m.id = p_movement_id and m.type = 'entry';
end;
$$;

create or replace function api.get_inventory_entry(p_business_id uuid, p_movement_id uuid)
returns table(entry_id uuid, business_id uuid, created_at timestamptz, author_name text, lines jsonb)
language sql stable security invoker set search_path = ''
as $$
  select * from inventory.get_entry(p_business_id, p_movement_id);
$$;

revoke all on function inventory.get_entry(uuid, uuid), api.get_inventory_entry(uuid, uuid) from public, anon;
grant execute on function inventory.get_entry(uuid, uuid), api.get_inventory_entry(uuid, uuid) to authenticated;
