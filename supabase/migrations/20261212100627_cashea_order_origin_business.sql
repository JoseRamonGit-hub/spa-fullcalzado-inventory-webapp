-- The report may cover sales recorded in a different business. Keep the
-- reference on the deposit so reverting it also unlinks the order from it.
alter table public.cashea_deposits
  add column report_business_id uuid references public.businesses(id),
  add constraint cashea_deposits_report_business_check check (report_business_id <> business_id);

drop function public.register_cashea_deposits_across_businesses(jsonb, numeric, date, numeric, text);
drop function private.register_cashea_deposits_across_businesses(jsonb, numeric, date, numeric, text);

create function private.register_cashea_deposits_across_businesses(
  p_entries jsonb,
  p_total_received_ves numeric,
  p_deposit_date date,
  p_applied_rate numeric default null,
  p_reference text default null,
  p_report_business_id uuid default null
) returns table (business_id uuid, deposit_id uuid)
language plpgsql security definer set search_path = ''
as $$
declare
  v_entry_count integer;
  v_distinct_business_count integer;
  v_sum_received_ves numeric := 0;
  v_entry record;
  v_business_id uuid;
  v_order_ids uuid[];
  v_received_ves numeric;
begin
  if not private.is_admin() then
    raise exception 'Solo un administrador puede registrar un Depósito Cashea';
  end if;

  if p_entries is null or jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) = 0 then
    raise exception 'Selecciona al menos un negocio con Órdenes Cashea';
  end if;

  if p_total_received_ves is null or p_total_received_ves <= 0 then
    raise exception 'Los bolívares recibidos deben ser mayores a cero';
  end if;

  if p_total_received_ves <> round(p_total_received_ves, 2) then
    raise exception 'Los bolívares recibidos admiten como máximo dos decimales';
  end if;

  if p_total_received_ves >= 1000000000000 then
    raise exception 'Los bolívares recibidos exceden el máximo permitido';
  end if;

  if p_report_business_id is not null then
    perform private.require_business_admin_access(p_report_business_id);
  end if;

  v_entry_count := jsonb_array_length(p_entries);

  for v_entry in
    select value as payload
    from jsonb_array_elements(p_entries)
  loop
    if jsonb_typeof(v_entry.payload) <> 'object' then
      raise exception 'Formato inválido en el desglose del depósito por negocio';
    end if;

    if jsonb_typeof(v_entry.payload->'business_id') <> 'string' then
      raise exception 'Cada entrada del depósito debe indicar un negocio válido';
    end if;

    begin
      v_business_id := (v_entry.payload->>'business_id')::uuid;
    exception
      when invalid_text_representation then
        raise exception 'Cada entrada del depósito debe indicar un negocio válido';
    end;

    if jsonb_typeof(v_entry.payload->'order_ids') <> 'array' then
      raise exception 'Selecciona al menos una Orden Cashea';
    end if;

    if jsonb_typeof(v_entry.payload->'received_ves') <> 'number' then
      raise exception 'Los bolívares recibidos deben ser mayores a cero';
    end if;

    v_received_ves := (v_entry.payload->>'received_ves')::numeric;
    if v_received_ves <= 0 then
      raise exception 'Los bolívares recibidos deben ser mayores a cero';
    end if;

    if v_received_ves <> round(v_received_ves, 2) then
      raise exception 'Los bolívares recibidos admiten como máximo dos decimales';
    end if;

    v_sum_received_ves := v_sum_received_ves + v_received_ves;
  end loop;

  select count(distinct (elem->>'business_id')::uuid)
  into v_distinct_business_count
  from jsonb_array_elements(p_entries) elem;

  if v_distinct_business_count < v_entry_count then
    raise exception 'Un negocio está repetido en el depósito';
  end if;

  if v_sum_received_ves <> p_total_received_ves then
    raise exception 'La suma de bolívares por negocio no coincide con el total recibido';
  end if;

  for v_entry in
    select
      (elem->>'business_id')::uuid as entry_business_id,
      elem->'order_ids' as raw_order_ids,
      (elem->>'received_ves')::numeric as entry_received_ves
    from jsonb_array_elements(p_entries) elem
    order by (elem->>'business_id')::uuid
  loop
    begin
      select coalesce(array_agg(order_id_text::uuid), array[]::uuid[])
      into v_order_ids
      from jsonb_array_elements_text(v_entry.raw_order_ids) as order_id_text;
    exception
      when invalid_text_representation then
        raise exception 'Orden Cashea inexistente o perteneciente a otro negocio';
    end;

    business_id := v_entry.entry_business_id;
    deposit_id := private.register_cashea_deposit(
      v_entry.entry_business_id,
      v_order_ids,
      v_entry.entry_received_ves,
      p_deposit_date,
      p_applied_rate,
      p_reference
    );
    if p_report_business_id is not null and p_report_business_id <> v_entry.entry_business_id then
      update public.cashea_deposits d
      set report_business_id = p_report_business_id
      where d.id = register_cashea_deposits_across_businesses.deposit_id
        and d.business_id = v_entry.entry_business_id;
    end if;
    return next;
  end loop;
end;
$$;

create function public.register_cashea_deposits_across_businesses(
  p_entries jsonb,
  p_total_received_ves numeric,
  p_deposit_date date,
  p_applied_rate numeric default null,
  p_reference text default null,
  p_report_business_id uuid default null
) returns table (business_id uuid, deposit_id uuid)
language sql set search_path = ''
as $$
  select r.business_id, r.deposit_id
  from private.register_cashea_deposits_across_businesses($1, $2, $3, $4, $5, $6) r
$$;

revoke all on function private.register_cashea_deposits_across_businesses(jsonb, numeric, date, numeric, text, uuid) from public, anon;
revoke all on function public.register_cashea_deposits_across_businesses(jsonb, numeric, date, numeric, text, uuid) from public, anon;
grant execute on function private.register_cashea_deposits_across_businesses(jsonb, numeric, date, numeric, text, uuid) to authenticated, service_role;
grant execute on function public.register_cashea_deposits_across_businesses(jsonb, numeric, date, numeric, text, uuid) to authenticated, service_role;
