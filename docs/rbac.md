# Autorización por roles y negocios (RBAC)

Referencia para agentes al implementar o extender permisos por rol y alcance de negocio.

## Modelo y matriz de permisos

Toda operación de negocio exige una cuenta activa, el permiso requerido y un negocio activo dentro del alcance del actor. `identity.my_access()` calcula el alcance y los permisos efectivos para la API y las políticas RLS. Sin negocios activos, la cuenta conserva solo su perfil y recibe listas vacías de negocios y permisos.

| Permiso | `employee` | `admin` | Alcance |
| --- | --- | --- | --- |
| `operations.use` | Sí | Sí | Lecturas operativas, altas y entradas, ventas, cierres de caja, tasa de cambio, cambios sin saldo a favor y asociación Cashea del día |
| `businesses.all` | No | Sí | Todos los negocios activos, incluso con filas en `user_business_access` |
| `users.manage` | No | Sí | Directorio administrativo, creación y edición de usuarios y asignaciones |
| `products.manage` | No | Sí | Editar, activar, desactivar y ajustar existencias |
| `returns.refund` | No | Sí | Devoluciones y cambios con saldo a favor |
| `cashea.manage` | No | Sí | Conciliar, cobrar, revertir depósitos, ajustar, anular y tramitar devoluciones de órdenes |
| `cashea.configure` | No | Sí | Configurar tasas de Cashea |
| `cashea.attach_past` | No | Sí | Asociar una orden a una venta de otra fecha |

- El alcance de negocio de un `employee` proviene de `user_business_access`; `businesses.all` otorga todos los negocios activos.
- El negocio predeterminado y la selección guardada en el navegador son solo preferencias. La lista de `api.accessible_businesses` se limita al alcance verificado del perfil. En la edición de un `admin`, las asignaciones acotan únicamente las opciones de negocio predeterminado.

## Contrato por capa

### PostgreSQL y RLS

- **Fuente única de permisos:** `private.permissions_for(role)`. Cualquier rol sin rama explícita recibe `'{}'`.
- **Verificación de permisos:** usar `private.has_permission(permission)` (evalúa `auth.uid()` y el estado vigente en base de datos).
- **Alcance de negocio:** usar `private.accessible_business_ids()`. En políticas RLS, envolver la llamada en `(select ...)` para evaluarla una vez por consulta.
- **RPC `SECURITY DEFINER`:** validar permiso y alcance antes de leer o escribir datos. Usar `private.require_business_permission(business_id, permission)` para escrituras por negocio; en operaciones multi-negocio, validar cada `business_id` involucrado.
- **Lectura de `public.users`:** los clientes autenticados solo tienen `SELECT` directo sobre `id` y `fullname` (compartido entre negocios para atribución histórica). Obtener el perfil propio vía `api.my_access()` y el directorio completo con asignaciones activas vía `api.list_managed_users()` (requiere `users.manage`).

### Edge Functions y gestión de usuarios

- `admin-create-user` valida identidad y permiso vía `api.my_access()` antes de crear credenciales de servicio (`service_role`), y configura perfil y asignaciones mediante `api.update_user(...)`.
- Las mutaciones de perfil y asignaciones (`api.update_user(...)` / `identity.update_user(...)`) revalidan el permiso y la invariante de último `admin` activo en PostgreSQL.
- El filtro por correo que oculta la cuenta técnica en listados es solo de presentación; esa cuenta sigue las mismas reglas RBAC de su rol.

### Frontend

- Autorizar siempre por permiso con `can(user, permission)` (rutas y lógica fuera de React) y `useCan(permission)` (`src/features/auth/permissions.ts`) en componentes, nunca por nombre de rol.
- Pasar capacidades booleanas derivadas (como `canManageProducts`) a componentes hijos.
- Usar el tipo `Permission` generado desde Supabase (`src/types/supabase.ts` / `@/types`).
- El acceso se actualiza vía `api.my_access()` al iniciar sesión, recargar, recuperar foco, renovar sesión y editar la propia cuenta (sin suscripción en tiempo real). Ante un fallo de red en segundo plano, conservar el último estado verificado y delegar la denegación inmediata a PostgreSQL.

## Cómo extender permisos o roles

1. Confirmar si la acción requiere un permiso independiente. Si se separa de `operations.use`, cubrir tanto políticas RLS de escritura directa como RPCs asociadas.
2. Agregar el nuevo valor a `public.app_permission` en una migración dedicada y usarlo en una **migración posterior** (PostgreSQL exige confirmar el `ALTER TYPE ... ADD VALUE` antes de referenciarlo).
3. Actualizar `private.permissions_for`, las políticas/RPCs y las pruebas positivas y negativas en pgTAP (`supabase/tests/`).
4. Ejecutar `npm run db:sync` y cablear el permiso generado en rutas, prefetches y controles de UI.
5. Para un rol nuevo: definir su alcance, etiqueta y reglas de asignación en el editor, en `admin-create-user` y en SQL. Conceder `users.manage` permite asignar `admin`; un rol con administración delegada requiere restringir explícitamente qué roles y negocios puede otorgar.
6. Verificar con `npm run lint`, `npm run test:run` y `npm run build`, además de probar una revocación con la pantalla abierta si el cambio afecta UI.
