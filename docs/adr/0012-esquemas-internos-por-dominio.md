# Esquemas internos por dominio

Separaremos el almacenamiento y la lógica operativa por dominio dentro del monolito del [ADR 0005](./0005-monolito-modular-con-autoridad-transaccional-en-postgresql.md). Un esquema interno identifica al propietario de las escrituras y permite restringir el acceso a sus objetos. Para hacer efectiva esa propiedad se necesitan también permisos, contratos internos y pruebas de dependencias.

| Esquema     | Autoridad                                                                     |
| ----------- | ----------------------------------------------------------------------------- |
| `identity`  | Usuarios, Negocios, acceso y autorización.                                    |
| `inventory` | Catálogo, Entradas, existencias y Movimientos.                                |
| `sales`     | Ventas, Renglones de venta, recargos y correcciones comerciales.              |
| `returns`   | Devoluciones, Cambios y trazabilidad de los Productos recibidos y entregados. |
| `cashea`    | Órdenes, Cuentas por cobrar, configuración, Depósitos, ajustes y reversiones. |
| `cash`      | Cierres de caja y sus versiones.                                              |
| `reporting` | Proyecciones de consulta y métricas derivadas de contratos de los dominios.   |
| `private`   | Funciones internas transversales con una responsabilidad técnica justificada. |

Catálogo e Inventario permanecerán juntos porque comparten la recepción y disponibilidad de los Productos. Movimientos e Historial serán consultas sobre hechos registrados por Inventario. Las Tasas de cambio conservarán una única fuente por Negocio y una interfaz propia, sin requerir un esquema físico exclusivo.

Mantener todas las tablas en `public` y la lógica en `private` reduciría el coste inicial, pero dejaría la propiedad de las escrituras sujeta a convenciones de nombres. Exponer directamente cada esquema de dominio trasladaría al cliente cada reorganización interna. Aceptamos el coste de gestionar permisos y dependencias entre esquemas a cambio de poder restringir las escrituras por dominio y mantener estable el contrato del cliente.

## Aislamiento y dependencias

La separación por dominio es independiente de la separación por Negocio. Las relaciones operativas conservarán la identidad del Negocio en ambos extremos, con claves foráneas compuestas cuando corresponda. Se mantendrán RLS y la autorización por permiso dentro de la operación. La excepción de conciliación multinegocio seguirá limitada al [ADR 0004](./0004-conciliacion-cashea-client-side-y-cobro-multinegocio-acotado.md).

Los contratos internos permitirán coordinar escrituras sin exponerlas a React. Analítica podrá consultar los resultados sin modificar las entidades de origen. La migración se hará por dominio detrás de la interfaz del [ADR 0014](./0014-api-de-negocio-mediante-vistas-y-rpc.md), evitando un cambio simultáneo de todos los consumidores.
