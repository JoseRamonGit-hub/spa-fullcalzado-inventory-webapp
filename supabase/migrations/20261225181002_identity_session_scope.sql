create schema identity;
revoke all on schema identity from public, anon, authenticated;

create function identity.my_access()
returns table(profile public.users, permissions public.app_permission[], business_ids uuid[])
language sql stable security definer set search_path = ''
as $$
  with actor as (
    select u as profile, private.permissions_for(u.role) as grants
    from public.users u
    where u.id = (select auth.uid()) and u.is_active
  ), scoped as (
    select actor.*, array(
      select b.id from public.businesses b
      where b.is_active and 'operations.use' = any(actor.grants)
        and ('businesses.all' = any(actor.grants) or exists (
          select 1 from public.user_business_access a
          where a.user_id = (actor.profile).id and a.business_id = b.id
        ))
      order by b.id
    ) as ids
    from actor
  )
  select profile, case when cardinality(ids) > 0 then grants else '{}'::public.app_permission[] end, ids
  from scoped
$$;
revoke all on function identity.my_access() from public, anon, authenticated;

create or replace function private.my_access()
returns table(profile public.users, permissions public.app_permission[], business_ids uuid[])
language sql stable security definer set search_path = ''
as $$
  select * from identity.my_access()
$$;

create or replace function private.has_permission(p_permission public.app_permission)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from identity.my_access() where p_permission = any(permissions))
$$;

create or replace function private.accessible_business_ids()
returns uuid[] language sql stable security definer set search_path = ''
as $$
  select coalesce((select business_ids from identity.my_access()), '{}'::uuid[])
$$;

create function api.my_access()
returns table(profile public.users, permissions public.app_permission[], business_ids uuid[])
language sql stable security invoker set search_path = ''
as $$
  select * from private.my_access()
$$;

create function api.accessible_businesses()
returns setof public.businesses language sql stable security invoker set search_path = ''
as $$
  select id, name, slug, is_active, created_at, updated_at from public.businesses
$$;

revoke all on function api.my_access(), api.accessible_businesses() from public, anon;
grant execute on function api.my_access(), api.accessible_businesses() to authenticated;
