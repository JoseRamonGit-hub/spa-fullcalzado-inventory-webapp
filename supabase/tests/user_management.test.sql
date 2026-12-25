BEGIN;

SELECT plan(28);

SELECT ok(
  NOT has_function_privilege('anon', 'api.list_managed_users()', 'execute'),
  'Anonymous sessions cannot list managed users via api'
);

SELECT ok(
  NOT has_function_privilege(
    'anon',
    'api.update_user(uuid, text, public.roles, boolean, uuid[], uuid)',
    'execute'
  ),
  'Anonymous sessions cannot update users via api'
);

SELECT ok(
  NOT has_function_privilege(
    'authenticated',
    'identity.validate_business_access_payload(public.roles, uuid[], uuid, boolean)',
    'execute'
  ),
  'Authenticated sessions cannot invoke internal identity payload validation directly'
);

SELECT ok(
  NOT has_function_privilege(
    'authenticated',
    'identity.replace_user_business_access(uuid, public.roles, boolean, uuid[], uuid)',
    'execute'
  ),
  'Authenticated sessions cannot invoke internal identity access replacement directly'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000002', true);

SELECT throws_ok(
  $$ SELECT * FROM api.list_managed_users() $$,
  'P0001',
  'Solo un administrador puede consultar usuarios',
  'Employee cannot list managed users via api'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.update_user(
      'a0000000-0000-0000-0000-000000000004',
      'Blocked Update',
      'employee'::public.roles,
      true,
      ARRAY['10000000-0000-0000-0000-000000000002'::uuid],
      '10000000-0000-0000-0000-000000000002'::uuid
    )
  $$,
  'P0001',
  'Solo un administrador puede actualizar usuarios',
  'Employee cannot update users via api'
);

SELECT throws_ok(
  $$
    SELECT public.admin_update_user(
      'a0000000-0000-0000-0000-000000000004',
      'Blocked Update',
      'employee'::public.roles,
      true,
      ARRAY['10000000-0000-0000-0000-000000000002'::uuid],
      '10000000-0000-0000-0000-000000000002'::uuid
    )
  $$,
  'P0001',
  'Solo un administrador puede actualizar usuarios',
  'Employee cannot update users via legacy wrapper'
);

RESET ROLE;

INSERT INTO auth.users (
  id,
  email,
  instance_id,
  aud,
  role,
  encrypted_password,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change,
  email_confirmed_at
)
VALUES (
  'b0000000-0000-0000-0000-000000000010',
  'multi.employee@tienda.com',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  extensions.crypt('password123', extensions.gen_salt('bf')),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"fullname":"Multi Employee"}'::jsonb,
  now(),
  now(),
  '',
  '',
  '',
  '',
  now()
);

SELECT is(
  (
    SELECT default_business_id::text
    FROM public.users
    WHERE email = 'multi.employee@tienda.com'
  ),
  '10000000-0000-0000-0000-000000000001',
  'Auth trigger creates a public profile with fallback default business'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT throws_ok(
  $$
    SELECT * FROM api.update_user(
      'b0000000-0000-0000-0000-000000000010',
      'Multi Employee',
      'employee'::public.roles,
      true,
      ARRAY['10000000-0000-0000-0000-000000000001'::uuid],
      NULL
    )
  $$,
  'P0001',
  'El negocio predeterminado es requerido',
  'Default business is required'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.update_user(
      'b0000000-0000-0000-0000-000000000010',
      'Multi Employee',
      'employee'::public.roles,
      true,
      ARRAY[]::uuid[],
      '10000000-0000-0000-0000-000000000001'::uuid
    )
  $$,
  'P0001',
  'Un empleado activo debe tener al menos un negocio asignado',
  'Employee requires at least one assigned business'
);

SELECT is(
  (
    SELECT business_ids
    FROM api.update_user(
      'b0000000-0000-0000-0000-000000000010',
      'Multi Employee',
      'employee'::public.roles,
      true,
      ARRAY[
        '10000000-0000-0000-0000-000000000002'::uuid,
        '10000000-0000-0000-0000-000000000001'::uuid,
        '10000000-0000-0000-0000-000000000002'::uuid
      ],
      '10000000-0000-0000-0000-000000000002'::uuid
    )
  ),
  ARRAY[
    '10000000-0000-0000-0000-000000000001'::uuid,
    '10000000-0000-0000-0000-000000000002'::uuid
  ],
  'Admin can assign an employee to multiple businesses via api.update_user with deduplicated business_ids'
);

SELECT is(
  (
    SELECT business_ids
    FROM api.list_managed_users()
    WHERE id = 'b0000000-0000-0000-0000-000000000010'
  ),
  ARRAY[
    '10000000-0000-0000-0000-000000000001'::uuid,
    '10000000-0000-0000-0000-000000000002'::uuid
  ],
  'api.list_managed_users includes active business assignments for managed users'
);

SELECT is(
  (
    SELECT business_ids
    FROM api.update_user(
      'a0000000-0000-0000-0000-000000000001',
      'Maria Admin',
      'admin'::public.roles,
      true,
      ARRAY['10000000-0000-0000-0000-000000000001'::uuid],
      '10000000-0000-0000-0000-000000000001'::uuid
    )
  ),
  ARRAY['10000000-0000-0000-0000-000000000001'::uuid],
  'Admin can store explicit assignment preference on an admin account'
);

SELECT is(
  (SELECT business_ids FROM api.my_access()),
  ARRAY[
    '10000000-0000-0000-0000-000000000001'::uuid,
    '10000000-0000-0000-0000-000000000002'::uuid
  ],
  'Admin retains global access to all active businesses even with explicit assignments and default preference'
);

SELECT is(
  (SELECT count(*)::int FROM api.accessible_businesses),
  2,
  'Admin accessible_businesses view still returns all active businesses regardless of assignment rows'
);

RESET ROLE;

SELECT is(
  (
    SELECT role::text
    FROM public.users
    WHERE email = 'multi.employee@tienda.com'
  ),
  'employee',
  'Managed profile has employee role'
);

SELECT ok(
  (
    SELECT is_active
    FROM public.users
    WHERE email = 'multi.employee@tienda.com'
  ),
  'Managed user is active'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.user_business_access uba
    JOIN public.users u ON u.id = uba.user_id
    WHERE u.email = 'multi.employee@tienda.com'
  ),
  2,
  'Employee has two assigned businesses'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT lives_ok(
  $$
    SELECT public.admin_set_user_business_access(
      'b0000000-0000-0000-0000-000000000010',
      ARRAY['10000000-0000-0000-0000-000000000001'::uuid],
      '10000000-0000-0000-0000-000000000001'::uuid
    )
  $$,
  'Admin can reduce business access via legacy compatibility wrapper'
);

RESET ROLE;

SELECT is(
  (
    SELECT count(*)::int
    FROM public.user_business_access uba
    JOIN public.users u ON u.id = uba.user_id
    WHERE u.email = 'multi.employee@tienda.com'
  ),
  1,
  'Employee keeps only one assigned business'
);

SELECT set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000010', true);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*)::int FROM api.accessible_businesses),
  1,
  'Active employee can read exactly the assigned business via api'
);

RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);

SELECT lives_ok(
  $$
    SELECT * FROM api.update_user(
      'b0000000-0000-0000-0000-000000000010',
      'Multi Employee Disabled',
      'employee'::public.roles,
      false,
      ARRAY[]::uuid[],
      '10000000-0000-0000-0000-000000000001'::uuid
    )
  $$,
  'Admin can deactivate an employee even without active business assignments'
);

SELECT throws_ok(
  $$
    SELECT * FROM api.update_user(
      'b0000000-0000-0000-0000-000000000010',
      'Multi Employee Reactivated',
      'employee'::public.roles,
      true,
      ARRAY[]::uuid[],
      '10000000-0000-0000-0000-000000000001'::uuid
    )
  $$,
  'P0001',
  'Un empleado activo debe tener al menos un negocio asignado',
  'Reactivating an employee without assigned businesses is still rejected'
);

SELECT is(
  (
    SELECT business_ids
    FROM api.list_managed_users()
    WHERE id = 'b0000000-0000-0000-0000-000000000010'
  ),
  ARRAY[]::uuid[],
  'Deactivated employee without assignments reports empty business_ids in api.list_managed_users'
);

SELECT lives_ok(
  $$
    SELECT * FROM api.update_user(
      'a0000000-0000-0000-0000-000000000002',
      'Carlos Perez',
      'employee'::public.roles,
      false,
      ARRAY['10000000-0000-0000-0000-000000000001'::uuid],
      '10000000-0000-0000-0000-000000000001'::uuid
    )
  $$,
  'Admin can deactivate an employee with historical operations'
);

RESET ROLE;

SELECT set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000010', true);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*)::int FROM api.accessible_businesses),
  0,
  'Inactive user cannot read assigned businesses'
);

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000003', true);

SELECT ok(
  EXISTS (
    SELECT 1
    FROM public.transactions t
    JOIN public.users u ON u.id = t.user_id
    WHERE t.business_id = '10000000-0000-0000-0000-000000000001'
      AND t.user_id = 'a0000000-0000-0000-0000-000000000002'
      AND u.fullname = 'Carlos Perez'
  ),
  'Active operator can still identify deactivated operator on authorized historical operations'
);

SELECT throws_ok(
  $$ SELECT * FROM api.list_managed_users() $$,
  'P0001',
  'Solo un administrador puede consultar usuarios',
  'Active employee reading historical attribution still cannot access managed directory'
);

SELECT * FROM finish();

ROLLBACK;
