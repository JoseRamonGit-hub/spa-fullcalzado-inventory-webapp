import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const { API_URL, PUBLISHABLE_KEY, SERVICE_ROLE_KEY } = JSON.parse(
  execSync("npx --no-install supabase status -o json", { encoding: "utf8" }),
);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const fixtures = createClient(API_URL, SERVICE_ROLE_KEY, options);
const client = createClient(API_URL, PUBLISHABLE_KEY, options);
const api = client.schema("api");
const business = "10000000-0000-0000-0000-000000000001";
const otherBusiness = "10000000-0000-0000-0000-000000000002";
const credentials = { email: `identity-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID() };
const draft = {
  p_business_id: business,
  p_request_id: crypto.randomUUID(),
  p_lines: [{ code: "SESSION-143", description: "Prueba", quantity: 1, price_usd: 10 }],
};

assert.equal((await api.rpc("my_access")).status, 401);
assert.equal((await api.rpc("confirm_inventory_entry", draft)).status, 401);

const { data, error } = await fixtures.auth.admin.createUser({ ...credentials, email_confirm: true });
assert.ifError(error);
const userId = data.user.id;
try {
  assert.ifError((await client.auth.signInWithPassword(credentials)).error);
  const access = async () => (await api.rpc("my_access").single().throwOnError()).data;
  const businesses = async () => (await api.rpc("accessible_businesses").throwOnError()).data.map(({ id }) => id);
  const assignment = { user_id: userId, business_id: business };
  await fixtures.from("user_business_access").insert(assignment).throwOnError();
  assert.deepEqual((await access()).business_ids, [business]);
  assert.deepEqual(await businesses(), [business]);
  const crossed = await api.rpc("confirm_inventory_entry", { ...draft, p_business_id: otherBusiness });
  assert.equal(crossed.error?.message, "Negocio inexistente, inactivo o no autorizado");

  await fixtures.from("user_business_access").delete().match(assignment).throwOnError();
  const { profile, permissions, business_ids } = await access();
  assert.equal(profile.id, userId);
  assert.deepEqual(permissions, []);
  assert.deepEqual(business_ids, []);
  assert.deepEqual(await businesses(), []);
  assert.deepEqual((await client.from("users").select("id,fullname").throwOnError()).data, []);
  assert.equal((await api.rpc("confirm_inventory_entry", draft)).error?.message, "Rol sin permisos operativos");

  await fixtures.from("user_business_access").insert(assignment).throwOnError();
  await fixtures.from("users").update({ is_active: false }).eq("id", userId).throwOnError();
  assert.deepEqual((await api.rpc("my_access").throwOnError()).data, []);
  assert.equal((await api.rpc("confirm_inventory_entry", draft)).error?.message, "Rol sin permisos operativos");
} finally {
  assert.ifError((await fixtures.auth.admin.deleteUser(userId)).error);
}
