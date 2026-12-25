grant usage on schema identity to authenticated, service_role;
grant execute on function identity.my_access() to authenticated, service_role;

create or replace function api.my_access()
returns table(profile public.users, permissions public.app_permission[], business_ids uuid[])
language sql stable security invoker set search_path = ''
as $$
  select * from identity.my_access()
$$;

create or replace function public.my_access()
returns table(profile public.users, permissions public.app_permission[], business_ids uuid[])
language sql stable security invoker set search_path = ''
as $$
  select * from identity.my_access()
$$;

drop function private.my_access();

drop function api.accessible_businesses();

create view api.accessible_businesses
with (security_invoker = true) as
select id, name, slug, is_active, created_at, updated_at
from public.businesses;

revoke all on table api.accessible_businesses from public, anon, authenticated;
grant select on table api.accessible_businesses to authenticated;
