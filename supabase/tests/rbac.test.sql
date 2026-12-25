begin;
select plan(34);

select ok(not has_function_privilege('anon', 'public.my_access()', 'execute'), 'Anonymous sessions cannot resolve access');
select ok(not has_function_privilege('anon', 'public.list_managed_users()', 'execute'), 'Anonymous sessions cannot list profiles');
select ok(not has_function_privilege('anon', 'api.list_managed_users()', 'execute'), 'Anonymous sessions cannot list profiles via api');
select ok(not has_function_privilege('anon', 'identity.list_managed_users()', 'execute'), 'Anonymous sessions cannot execute internal managed directory');
select ok(not has_function_privilege('authenticated', 'private.permissions_for(public.roles)', 'execute'), 'Clients cannot request grants for arbitrary roles');
select is(private.permissions_for(null), '{}'::public.app_permission[], 'No implicit permissions');
select ok(not has_column_privilege('authenticated','public.users','email','select'), 'Email is not in the operator directory');
select ok(not has_column_privilege('authenticated','public.users','role','select'), 'Role is not in the operator directory');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);
select is((select (profile).id from public.my_access()), auth.uid(), 'The profile belongs to the caller');
select is((select permissions from public.my_access()), array['operations.use']::public.app_permission[], 'Employee has only operational permissions');
select is((select business_ids from public.my_access()), array['10000000-0000-0000-0000-000000000001']::uuid[], 'Employee scope matches assignment');
select is((select count(*) from public.list_managed_users()), 0::bigint, 'Management RPC denies employees');
select ok(exists(select 1 from public.transactions t join public.users u on u.id=t.user_id where u.fullname is not null), 'Historical operator names remain available');

reset role;
delete from public.user_business_access where user_id = auth.uid();
set local role authenticated;
select is((select permissions from public.my_access()), '{}'::public.app_permission[], 'No effective grants without an active business');
select is_empty('select id from public.users', 'No attribution directory without operational access');
select is((select (profile).id from api.my_access()), auth.uid(), 'The caller keeps their own profile');
select is_empty('select id from api.accessible_businesses', 'A default business grants no access');
select ok(not has_function_privilege('anon', 'api.my_access()', 'execute'), 'Anonymous sessions cannot read identity');
select ok(not has_function_privilege('anon', 'identity.my_access()', 'execute'), 'Anonymous sessions cannot execute internal identity access');
select ok(
  not has_table_privilege('anon', 'api.accessible_businesses', 'select')
  and not has_table_privilege('authenticated', 'api.accessible_businesses', 'insert, update, delete'),
  'Accessible businesses view is read-only for operators and unavailable to anonymous clients'
);

select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
select is((select permissions from public.my_access()), array[
  'operations.use','businesses.all','users.manage','products.manage',
  'returns.refund','cashea.manage','cashea.configure','cashea.attach_past'
]::public.app_permission[], 'Administrator grants are explicit');
select is((select cardinality(business_ids) from public.my_access()), 2, 'Administrator can use both businesses');
select ok(exists(select 1 from public.list_managed_users() where email is not null), 'Administrators see full profiles');
select ok(exists(select 1 from api.list_managed_users() where email is not null and cardinality(business_ids) > 0), 'Administrators see full profiles and assignments via api');

reset role;
update public.users set is_active = false where id <> auth.uid() and role = 'admin';
set local role authenticated;
select throws_ok(
  $$ select * from api.update_user(auth.uid(), 'Admin', 'admin', false,
    '{}'::uuid[], '10000000-0000-0000-0000-000000000001') $$,
  'P0001', 'No puedes desactivar el último administrador activo', 'Cannot disable the last administrator via api'
);
select throws_ok(
  $$ select public.admin_update_user(auth.uid(), 'Admin', 'admin', false,
    '{}'::uuid[], '10000000-0000-0000-0000-000000000001') $$,
  'P0001', 'No puedes desactivar el último administrador activo', 'Cannot disable the last administrator'
);
select throws_ok(
  $$ select public.admin_update_user(auth.uid(), 'Admin', 'employee', true,
    array['10000000-0000-0000-0000-000000000001']::uuid[], '10000000-0000-0000-0000-000000000001') $$,
  'P0001', 'Debe existir al menos un administrador activo', 'Cannot demote the last administrator'
);

reset role;
update public.businesses set is_active = false where id = '10000000-0000-0000-0000-000000000002';
set local role authenticated;
select is((select cardinality(business_ids) from public.my_access()), 1, 'Inactive businesses leave global scope');
select is((select count(*) from public.products where business_id = '10000000-0000-0000-0000-000000000002'), 0::bigint, 'RLS also excludes inactive businesses');

reset role;
update public.users set role = 'employee' where id = auth.uid();
set local role authenticated;
select ok(not private.has_permission('users.manage'), 'Demotion takes effect on the next statement');
select is((select count(*) from public.list_managed_users()), 0::bigint, 'Demotion revokes profile access');
select throws_ok(
  $$ select * from api.list_managed_users() $$,
  'P0001', 'Solo un administrador puede consultar usuarios', 'Demotion revokes api directory access'
);
reset role;
update public.users set is_active = false where id = auth.uid();
set local role authenticated;
select is((select count(*) from public.my_access()), 0::bigint, 'An inactive account has no session profile');
select is((select count(*) from public.user_business_access), 0::bigint, 'An inactive user cannot read assignments');

select * from finish();
rollback;
