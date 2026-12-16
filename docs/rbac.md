# Autorización por roles y negocios

## Auditoría

| Hallazgo | Cambio aplicado |
| --- | --- |
| Las rutas, los menús, los formularios, las funciones SQL y la creación de usuarios interpretaban el rol por separado. | PostgreSQL asigna permisos explícitos en `private.permissions_for`. La aplicación y la función de creación consumen `my_access()`. |
| La interfaz de devoluciones bloqueaba al empleado por nombre de rol. Un perfil ausente podía superar esa comprobación. | Se exige acceso operativo y, cuando corresponde, permiso de reembolso. La RPC repite la decisión con los importes calculados en el servidor. |
| El navegador recuperaba un perfil persistido antes de validarlo. Una renovación sin perfil conservaba el usuario anterior. | El arranque espera un perfil válido. La aplicación conserva los permisos en memoria y limpia las consultas al cambiar el alcance. |
| Los perfiles completos de todos los usuarios estaban disponibles para cualquier cuenta operativa. | La lectura directa de `users` concede solo `id` y `fullname` para los historiales. El perfil propio y el directorio administrativo se consultan por separado. |
| Los negocios inactivos podían aparecer en consultas directas aunque las operaciones los rechazaban. La pantalla sugería que las asignaciones limitaban a un administrador. | Las políticas de lectura y las operaciones usan el mismo conjunto de negocios activos. La interfaz aclara el alcance global. |
| Dos ediciones simultáneas podían decidir que quedaba otro administrador activo. | La actualización bloquea los administradores activos en orden estable y vuelve a verificar al actor antes de modificar al destinatario. |

## Matriz vigente

Cada cuenta tiene un rol global. La autorización de una operación de negocio exige una cuenta activa, el permiso correspondiente y un negocio activo dentro del alcance. Una cuenta sin negocios puede obtener su perfil pero no tiene acceso a datos operativos de ningún negocio.

| Permiso | Empleado | Administrador | Alcance |
| --- | --- | --- | --- |
| `operations.use` | Sí | Sí | Lecturas operativas, altas y entradas, ventas, cierres de caja, tasa de cambio, cambios sin saldo a favor y asociación Cashea del día |
| `businesses.all` | No | Sí | Todos los negocios activos, incluso con asignaciones explícitas |
| `users.manage` | No | Sí | Directorio completo, creación y modificación de usuarios y asignaciones |
| `products.manage` | No | Sí | Editar, activar, desactivar y ajustar existencias |
| `returns.refund` | No | Sí | Devoluciones y cambios con saldo a favor |
| `cashea.manage` | No | Sí | Conciliar, cobrar, revertir depósitos, ajustar, anular y tramitar devoluciones de órdenes |
| `cashea.configure` | No | Sí | Configurar las tasas de Cashea |
| `cashea.attach_past` | No | Sí | Asociar una orden a una venta de otra fecha |

Los empleados reciben los negocios de `user_business_access`. El negocio predeterminado y la última selección del navegador solo expresan preferencias. En la edición de un administrador, las asignaciones acotan las opciones de negocio predeterminado.

## Contrato y mantenimiento

- `private.permissions_for(role)` contiene la matriz. Un rol sin asignación explícita recibe un conjunto vacío. `private.has_permission(permission)` verifica al actor identificado por `auth.uid()` y su estado actual.
- `private.accessible_business_ids()` resuelve el alcance. Las políticas RLS calculan el conjunto una vez por consulta. Las RPC con privilegios elevados deben comprobar el alcance antes de acceder a datos. Para una escritura restringida se puede usar `private.require_business_permission(business_id, permission)`. En una operación de varios negocios se valida cada uno.
- `public.my_access()` devuelve el perfil propio, los permisos y los negocios en una consulta. La aplicación usa `can(user, permission)` en rutas y `useCan(permission)` en React. Los componentes hijos reciben capacidades como `canManageProducts`. Los tipos proceden de Supabase.
- `public.list_managed_users()` requiere `users.manage`. La función `admin-create-user` valida la identidad y el permiso con el cliente del solicitante antes de usar credenciales de servicio. La modificación del perfil vuelve a comprobar el permiso en PostgreSQL.
- La base aplica las revocaciones al consultar los datos vigentes. La interfaz actualiza el acceso al iniciar sesión, recargar, recuperar el foco, renovar la sesión y editar la propia cuenta. Una desconexión durante una actualización en segundo plano conserva la última vista verificada. La interfaz no recibe avisos en tiempo real.
- La cuenta técnica que la lista oculta por correo sigue sujeta a las mismas reglas que cualquier otra cuenta de su rol. Ese filtro es de presentación. El directorio reducido de nombres e identificadores sigue siendo compartido entre negocios para mantener la atribución histórica.

## Cómo extenderlo

1. Definir la acción que necesita una decisión independiente. Si debe separarse de `operations.use`, revisar tanto las escrituras directas y sus políticas como las RPC que realizan esa operación.
2. Agregar el valor a `public.app_permission` por migración. Usarlo en una migración posterior una vez confirmado el cambio del enum. Actualizar la matriz, las comprobaciones SQL y las pruebas positivas y negativas en pgTAP.
3. Ejecutar `npm run db:sync` en el entorno local. Usar el permiso generado en rutas, consultas anticipadas y controles de la interfaz. Probar una revocación con la pantalla abierta.
4. Para un rol nuevo, definir su alcance, etiqueta y reglas de asignación en el editor, la función de alta y la validación SQL. Conceder `users.manage` implica poder asignar el rol administrador. Los roles con administración delegada requerirían limitar los roles y negocios que pueden otorgar.
5. Ejecutar `npm run lint`, `npm run test:run` y `npm run build`.

## Despliegue

Coordinar la migración, la función `admin-create-user` y el cliente web en una misma ventana. La migración retira la lectura de perfiles completos que usaban las versiones anteriores. Aplicar primero la base de datos, actualizar la función y publicar el cliente. Recargar las pestañas antiguas. Comprobar el inicio de sesión de ambos roles, las relaciones de históricos, el cambio de negocio y el alta administrativa. Una reversión exclusiva del cliente dejaría el inicio de sesión incompatible.
