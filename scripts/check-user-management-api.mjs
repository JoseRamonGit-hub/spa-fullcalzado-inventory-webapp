import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const { API_URL, PUBLISHABLE_KEY, SERVICE_ROLE_KEY } = JSON.parse(
  execSync("npx --no-install supabase status -o json", { encoding: "utf8" }),
);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const fullCalzado = "10000000-0000-0000-0000-000000000001";
const estilos = "10000000-0000-0000-0000-000000000002";
const missingBusiness = "99999999-0000-0000-0000-000000000099";
const mariaId = "a0000000-0000-0000-0000-000000000001";

const fixtures = createClient(API_URL, SERVICE_ROLE_KEY, options);
const anon = createClient(API_URL, PUBLISHABLE_KEY, options);

async function signIn(email, password = "password123") {
  const client = createClient(API_URL, PUBLISHABLE_KEY, options);
  const { error } = await client.auth.signInWithPassword({ email, password });
  assert.ifError(error);
  return client;
}

async function readFunctionError(error) {
  const response = error?.context;
  if (!(response instanceof Response)) return { status: 0, message: error?.message ?? "" };
  const body = await response
    .clone()
    .json()
    .catch(() => null);
  return { status: response.status, message: body?.error ?? body?.message ?? error.message };
}

const admin = await signIn("maria@tienda.com");
const employee = await signIn("carlos@tienda.com");
const adminApi = admin.schema("api");
const employeeApi = employee.schema("api");
const suffix = crypto.randomUUID().slice(0, 8);

assert.equal((await anon.schema("api").rpc("list_managed_users")).status, 401);
assert.equal(
  (
    await anon.schema("api").rpc("update_user", {
      p_user_id: "a0000000-0000-0000-0000-000000000002",
      p_fullname: "Bloqueado",
      p_role: "employee",
      p_is_active: true,
      p_business_ids: [fullCalzado],
      p_default_business_id: fullCalzado,
    })
  ).status,
  401,
);

const internalSchemaRead = await admin.schema("identity").rpc("list_managed_users");
assert.equal(internalSchemaRead.status, 406);
assert.equal(internalSchemaRead.error?.code, "PGRST106");

const anonCreate = await anon.functions.invoke("admin-create-user", { body: {} });
assert.equal((await readFunctionError(anonCreate.error)).status, 401);

const empDirectory = await employeeApi.rpc("list_managed_users");
assert.equal(empDirectory.error?.message, "Solo un administrador puede consultar usuarios");

const empUpdate = await employeeApi.rpc("update_user", {
  p_user_id: "a0000000-0000-0000-0000-000000000004",
  p_fullname: "Bloqueado",
  p_role: "employee",
  p_is_active: true,
  p_business_ids: [estilos],
  p_default_business_id: estilos,
});
assert.equal(empUpdate.error?.message, "Solo un administrador puede actualizar usuarios");

const empCreate = await employee.functions.invoke("admin-create-user", { body: {} });
assert.deepEqual(await readFunctionError(empCreate.error), {
  status: 403,
  message: "Solo un administrador activo puede crear usuarios.",
});

const privateColumnRead = await employee.from("users").select("email");
assert.equal(privateColumnRead.error?.code, "42501");

const directAccessWrite = await employee
  .from("user_business_access")
  .insert({ user_id: "a0000000-0000-0000-0000-000000000002", business_id: estilos });
assert.equal(directAccessWrite.error?.code, "42501");

const rollbackEmail = `rollback-${suffix}@example.com`;
const failedCreate = await admin.functions.invoke("admin-create-user", {
  body: {
    fullname: "Usuario Fallido",
    email: rollbackEmail,
    password: "password123",
    role: "employee",
    business_ids: [missingBusiness],
    default_business_id: missingBusiness,
  },
});
const failedCreateInfo = await readFunctionError(failedCreate.error);
assert.equal(failedCreateInfo.status, 400);
assert.match(failedCreateInfo.message, /no existen o están inactivos/);

const { data: leftoverProfiles } = await fixtures.from("users").select("id").eq("email", rollbackEmail).throwOnError();
assert.deepEqual(leftoverProfiles, []);

const lastAdminDeactivate = await adminApi.rpc("update_user", {
  p_user_id: mariaId,
  p_fullname: "Maria Admin",
  p_role: "admin",
  p_is_active: false,
  p_business_ids: [],
  p_default_business_id: fullCalzado,
});
assert.equal(lastAdminDeactivate.error?.message, "No puedes desactivar el último administrador activo");

const createdUserIds = [];
let createdProductId = null;

try {
  const employeeEmail = `emp-${suffix}@example.com`;
  const employeePassword = `Pass-${suffix}!`;
  const employeeName = `Empleado ${suffix}`;
  const { data: createdEmployee, error: createEmpError } = await admin.functions.invoke("admin-create-user", {
    body: {
      fullname: employeeName,
      email: employeeEmail,
      password: employeePassword,
      role: "employee",
      business_ids: [fullCalzado],
      default_business_id: fullCalzado,
    },
  });
  assert.ifError(createEmpError);
  createdUserIds.push(createdEmployee.id);
  assert.equal(createdEmployee.email, employeeEmail);
  assert.equal(createdEmployee.role, "employee");
  assert.equal(createdEmployee.is_active, true);
  assert.deepEqual(createdEmployee.business_ids, [fullCalzado]);
  assert.equal(createdEmployee.default_business_id, fullCalzado);

  const { data: directory } = await adminApi.rpc("list_managed_users").throwOnError();
  const listedEmployee = directory.find((row) => row.id === createdEmployee.id);
  assert.ok(listedEmployee, "Created employee must appear in api.list_managed_users");
  assert.deepEqual(listedEmployee.business_ids, [fullCalzado]);

  const createdEmployeeClient = await signIn(employeeEmail, employeePassword);
  const createdEmployeeApi = createdEmployeeClient.schema("api");
  const { data: initialAccess } = await createdEmployeeApi.rpc("my_access").single().throwOnError();
  assert.deepEqual(initialAccess.permissions, ["operations.use"]);
  assert.deepEqual(initialAccess.business_ids, [fullCalzado]);

  const { data: initialBusinesses } = await createdEmployeeApi
    .from("accessible_businesses")
    .select("id")
    .throwOnError();
  assert.deepEqual(
    initialBusinesses.map(({ id }) => id),
    [fullCalzado],
  );

  const { data: createdProduct } = await createdEmployeeClient
    .from("products")
    .insert({
      business_id: fullCalzado,
      code: `USR-${suffix}`,
      description: "Prueba atribución",
      stock: 1,
      price_usd: 25,
    })
    .select("id")
    .single()
    .throwOnError();
  createdProductId = createdProduct.id;

  const { data: reassigned } = await adminApi
    .rpc("update_user", {
      p_user_id: createdEmployee.id,
      p_fullname: employeeName,
      p_role: "employee",
      p_is_active: true,
      p_business_ids: [estilos, estilos],
      p_default_business_id: estilos,
    })
    .single()
    .throwOnError();
  assert.deepEqual(reassigned.business_ids, [estilos]);
  assert.equal(reassigned.default_business_id, estilos);

  const { data: updatedAccess } = await createdEmployeeApi.rpc("my_access").single().throwOnError();
  assert.deepEqual(updatedAccess.business_ids, [estilos]);
  const { data: updatedBusinesses } = await createdEmployeeApi
    .from("accessible_businesses")
    .select("id")
    .throwOnError();
  assert.deepEqual(
    updatedBusinesses.map(({ id }) => id),
    [estilos],
  );

  const { data: deactivated } = await adminApi
    .rpc("update_user", {
      p_user_id: createdEmployee.id,
      p_fullname: employeeName,
      p_role: "employee",
      p_is_active: false,
      p_business_ids: [],
      p_default_business_id: estilos,
    })
    .single()
    .throwOnError();
  assert.equal(deactivated.is_active, false);
  assert.deepEqual(deactivated.business_ids, []);

  assert.deepEqual((await createdEmployeeApi.rpc("my_access").throwOnError()).data, []);
  assert.deepEqual((await createdEmployeeApi.from("accessible_businesses").select("id").throwOnError()).data, []);
  const deniedOp = await createdEmployeeApi.rpc("confirm_inventory_entry", {
    p_business_id: estilos,
    p_request_id: crypto.randomUUID(),
    p_lines: [{ code: `DENIED-${suffix}`, description: "Bloqueada", quantity: 1, price_usd: 10 }],
  });
  assert.equal(deniedOp.error?.message, "Rol sin permisos operativos");

  const { data: historicalMoves } = await employeeApi
    .rpc("get_product_history", {
      p_business_id: fullCalzado,
      p_product_id: createdProductId,
    })
    .throwOnError();
  assert.equal(historicalMoves[0]?.user_fullname, employeeName);

  const { data: attributedMovements } = await employee
    .from("inventory_movements")
    .select("id, users(fullname)")
    .eq("product_id", createdProductId)
    .throwOnError();
  assert.equal(attributedMovements[0]?.users?.fullname, employeeName);

  const secondAdminEmail = `adm-${suffix}@example.com`;
  const secondAdminPassword = `Admin-${suffix}!`;
  const { data: createdAdmin, error: createAdminError } = await admin.functions.invoke("admin-create-user", {
    body: {
      fullname: `Admin ${suffix}`,
      email: secondAdminEmail,
      password: secondAdminPassword,
      role: "admin",
      business_ids: [fullCalzado],
      default_business_id: fullCalzado,
    },
  });
  assert.ifError(createAdminError);
  createdUserIds.push(createdAdmin.id);
  assert.deepEqual(createdAdmin.business_ids, [fullCalzado]);

  const secondAdminClient = await signIn(secondAdminEmail, secondAdminPassword);
  const secondAdminApi = secondAdminClient.schema("api");
  const { data: adminAccess } = await secondAdminApi.rpc("my_access").single().throwOnError();
  assert.ok(adminAccess.permissions.includes("businesses.all"));
  assert.deepEqual(adminAccess.business_ids, [fullCalzado, estilos]);
  const { data: adminBusinesses } = await secondAdminApi.from("accessible_businesses").select("id").throwOnError();
  assert.deepEqual(adminBusinesses.map(({ id }) => id).sort(), [fullCalzado, estilos]);
} finally {
  if (createdProductId) {
    await fixtures.from("inventory_movements").delete().eq("product_id", createdProductId).throwOnError();
    await fixtures.from("products").delete().eq("id", createdProductId).throwOnError();
  }
  for (const userId of createdUserIds) {
    await fixtures.from("user_business_access").delete().eq("user_id", userId).throwOnError();
    await fixtures.from("users").delete().eq("id", userId).throwOnError();
    assert.ifError((await fixtures.auth.admin.deleteUser(userId)).error);
  }
}
