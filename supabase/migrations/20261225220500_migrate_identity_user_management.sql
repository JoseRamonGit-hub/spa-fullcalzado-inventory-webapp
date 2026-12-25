create or replace function identity.validate_business_access_payload(
  p_target_role public.roles,
  p_business_ids uuid[],
  p_default_business_id uuid
) returns uuid[]
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_business_ids uuid[];
  v_has_global_business_scope boolean;
begin
  select coalesce(array_agg(distinct business_id order by business_id), array[]::uuid[])
  into v_business_ids
  from unnest(coalesce(p_business_ids, array[]::uuid[])) as business_id;

  if exists (
    select 1
    from unnest(v_business_ids) as business_id
    left join public.businesses b on b.id = business_id and b.is_active
    where b.id is null
  ) then
    raise exception 'Uno o más negocios no existen o están inactivos';
  end if;

  if p_default_business_id is null then
    raise exception 'El negocio predeterminado es requerido';
  end if;

  if not exists (
    select 1
    from public.businesses b
    where b.id = p_default_business_id
      and b.is_active
  ) then
    raise exception 'El negocio predeterminado no existe o está inactivo';
  end if;

  v_has_global_business_scope := 'businesses.all'::public.app_permission = any(private.permissions_for(p_target_role));

  if not v_has_global_business_scope then
    if cardinality(v_business_ids) = 0 then
      raise exception 'Un empleado activo debe tener al menos un negocio asignado';
    end if;

    if p_default_business_id <> all(v_business_ids) then
      raise exception 'El negocio predeterminado debe pertenecer a los negocios asignados';
    end if;
  elsif cardinality(v_business_ids) > 0 and p_default_business_id <> all(v_business_ids) then
    raise exception 'Si se asignan negocios a un administrador, el negocio predeterminado debe pertenecer a esa lista';
  end if;

  return v_business_ids;
end;
$$;

revoke all on function identity.validate_business_access_payload(public.roles, uuid[], uuid)
from public, anon, authenticated;

create or replace function identity.list_managed_users()
returns table (
  id uuid,
  email text,
  fullname text,
  role public.roles,
  is_active boolean,
  default_business_id uuid,
  business_ids uuid[],
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not private.has_permission('users.manage') then
    raise exception 'Solo un administrador puede consultar usuarios';
  end if;

  return query
  select
    u.id,
    u.email::text,
    u.fullname::text,
    u.role,
    u.is_active,
    u.default_business_id,
    coalesce(
      array(
        select uba.business_id
        from public.user_business_access uba
        join public.businesses b on b.id = uba.business_id and b.is_active
        where uba.user_id = u.id
        order by uba.created_at asc, uba.business_id asc
      ),
      '{}'::uuid[]
    ) as business_ids,
    u.created_at,
    u.updated_at
  from public.users u
  order by u.created_at desc, u.id asc;
end;
$$;

revoke all on function identity.list_managed_users() from public, anon, authenticated;
grant execute on function identity.list_managed_users() to authenticated, service_role;

create or replace function identity.update_user(
  p_user_id uuid,
  p_fullname text,
  p_role public.roles,
  p_is_active boolean,
  p_business_ids uuid[],
  p_default_business_id uuid
)
returns table (
  id uuid,
  email text,
  fullname text,
  role public.roles,
  is_active boolean,
  default_business_id uuid,
  business_ids uuid[],
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_target public.users%rowtype;
  v_business_ids uuid[];
  v_result public.users;
begin
  if v_actor is null or not private.has_permission('users.manage') then
    raise exception 'Solo un administrador puede actualizar usuarios';
  end if;

  perform 1 from public.users u where u.role = 'admin' and u.is_active order by u.id for update;
  if not private.has_permission('users.manage') then
    raise exception 'Solo un administrador puede actualizar usuarios';
  end if;

  select u.*
  into v_target
  from public.users u
  where u.id = p_user_id
  for update;

  if not found then
    raise exception 'Usuario no encontrado';
  end if;

  if p_fullname is null or length(trim(p_fullname)) < 2 then
    raise exception 'El nombre del usuario es requerido';
  end if;

  if p_role is null then
    raise exception 'El rol del usuario es requerido';
  end if;

  if p_is_active is null then
    raise exception 'El estado del usuario es requerido';
  end if;

  if v_target.is_active and v_target.role = 'admin'
     and (not p_is_active or p_role <> 'admin')
     and not exists (
       select 1 from public.users u
       where u.id <> p_user_id and u.role = 'admin' and u.is_active
     ) then
    if not p_is_active then
      raise exception 'No puedes desactivar el último administrador activo';
    end if;
    raise exception 'Debe existir al menos un administrador activo';
  end if;

  v_business_ids := identity.validate_business_access_payload(p_role, p_business_ids, p_default_business_id);

  delete from public.user_business_access uba
  where uba.user_id = p_user_id;

  insert into public.user_business_access (user_id, business_id)
  select p_user_id, business_id
  from unnest(v_business_ids) as business_id;

  update public.users u
  set fullname = trim(p_fullname),
      role = p_role,
      is_active = p_is_active,
      default_business_id = p_default_business_id,
      updated_at = now()
  where u.id = p_user_id
  returning u.*
  into v_result;

  return query
  select
    v_result.id,
    v_result.email::text,
    v_result.fullname::text,
    v_result.role,
    v_result.is_active,
    v_result.default_business_id,
    v_business_ids,
    v_result.created_at,
    v_result.updated_at;
end;
$$;

revoke all on function identity.update_user(uuid, text, public.roles, boolean, uuid[], uuid)
from public, anon, authenticated;
grant execute on function identity.update_user(uuid, text, public.roles, boolean, uuid[], uuid)
to authenticated, service_role;

create or replace function identity.set_user_business_access(
  p_user_id uuid,
  p_business_ids uuid[],
  p_default_business_id uuid
) returns public.users
language plpgsql security definer
set search_path = ''
as $$
declare
  v_target public.users%rowtype;
  v_business_ids uuid[];
  v_result public.users;
begin
  if (select auth.uid()) is null or not private.has_permission('users.manage') then
    raise exception 'Solo un administrador puede gestionar accesos de usuarios';
  end if;

  select u.*
  into v_target
  from public.users u
  where u.id = p_user_id
  for update;

  if not private.has_permission('users.manage') then
    raise exception 'Solo un administrador puede gestionar accesos de usuarios';
  end if;

  if not found then
    raise exception 'Usuario no encontrado';
  end if;

  v_business_ids := identity.validate_business_access_payload(v_target.role, p_business_ids, p_default_business_id);

  delete from public.user_business_access uba
  where uba.user_id = p_user_id;

  insert into public.user_business_access (user_id, business_id)
  select p_user_id, business_id
  from unnest(v_business_ids) as business_id;

  update public.users u
  set default_business_id = p_default_business_id,
      updated_at = now()
  where u.id = p_user_id
  returning u.*
  into v_result;

  return v_result;
end;
$$;

revoke all on function identity.set_user_business_access(uuid, uuid[], uuid)
from public, anon, authenticated;
grant execute on function identity.set_user_business_access(uuid, uuid[], uuid)
to authenticated, service_role;

create or replace function api.list_managed_users()
returns table (
  id uuid,
  email text,
  fullname text,
  role public.roles,
  is_active boolean,
  default_business_id uuid,
  business_ids uuid[],
  created_at timestamptz,
  updated_at timestamptz
)
language sql stable security invoker
set search_path = ''
as $$
  select * from identity.list_managed_users()
$$;

revoke all on function api.list_managed_users() from public, anon;
grant execute on function api.list_managed_users() to authenticated;

create or replace function api.update_user(
  p_user_id uuid,
  p_fullname text,
  p_role public.roles,
  p_is_active boolean,
  p_business_ids uuid[],
  p_default_business_id uuid
)
returns table (
  id uuid,
  email text,
  fullname text,
  role public.roles,
  is_active boolean,
  default_business_id uuid,
  business_ids uuid[],
  created_at timestamptz,
  updated_at timestamptz
)
language sql security invoker
set search_path = ''
as $$
  select * from identity.update_user($1, $2, $3, $4, $5, $6)
$$;

revoke all on function api.update_user(uuid, text, public.roles, boolean, uuid[], uuid) from public, anon;
grant execute on function api.update_user(uuid, text, public.roles, boolean, uuid[], uuid) to authenticated;

create or replace function public.list_managed_users()
returns setof public.users
language plpgsql stable security invoker
set search_path = ''
as $$
begin
  if not private.has_permission('users.manage') then
    return;
  end if;

  return query
  select
    m.id,
    m.role,
    m.email::character varying(120),
    m.fullname::character varying(120),
    m.created_at,
    m.updated_at,
    m.default_business_id,
    m.is_active
  from identity.list_managed_users() m;
end;
$$;

create or replace function public.admin_update_user(
  p_user_id uuid,
  p_fullname text,
  p_role public.roles,
  p_is_active boolean,
  p_business_ids uuid[],
  p_default_business_id uuid
) returns public.users
language sql security invoker
set search_path = ''
as $$
  select row(
    m.id,
    m.role,
    m.email::character varying(120),
    m.fullname::character varying(120),
    m.created_at,
    m.updated_at,
    m.default_business_id,
    m.is_active
  )::public.users
  from identity.update_user($1, $2, $3, $4, $5, $6) m
$$;

create or replace function public.admin_set_user_business_access(
  p_user_id uuid,
  p_business_ids uuid[],
  p_default_business_id uuid
) returns public.users
language sql security invoker
set search_path = ''
as $$
  select identity.set_user_business_access($1, $2, $3)
$$;

drop function private.list_managed_users();
drop function private.admin_update_user(uuid, text, public.roles, boolean, uuid[], uuid);
drop function private.admin_set_user_business_access(uuid, uuid[], uuid);
drop function private.validate_business_access_payload(public.roles, uuid[], uuid);
