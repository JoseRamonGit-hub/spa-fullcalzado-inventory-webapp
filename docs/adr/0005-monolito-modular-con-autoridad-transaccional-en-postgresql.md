# Monolito modular con autoridad transaccional en PostgreSQL

Una Venta Cashea exige que la Venta, sus Renglones, las existencias, los Movimientos y la Orden Cashea queden confirmados juntos. Mantendremos una aplicación React y una base PostgreSQL. Cada módulo será responsable de sus datos y reglas, y una única operación de negocio coordinará a los módulos participantes dentro de la misma transacción.

PostgreSQL comprobará el actor, los permisos vigentes, el alcance por Negocio y las invariantes persistentes incluso si el consumidor omite validaciones. El navegador conservará los borradores, las previsualizaciones y la confirmación del operador. Seguirá interpretando el Reporte semanal Cashea según el [ADR 0004](./0004-conciliacion-cashea-client-side-y-cobro-multinegocio-acotado.md), mientras la base comprobará el cobro antes de hacerlo efectivo.

## Consecuencias

- Cada función que coordine una operación utilizará las capacidades internas de los módulos propietarios. Por ejemplo, Ventas solicita a Inventario la salida de existencias. Así se conserva una única regla de descuento y trazabilidad para Ventas y Cambios.
- Una solicitud repetida por pérdida de la respuesta debe poder recuperar el resultado de la misma confirmación sin duplicar efectos. Dos confirmaciones intencionalmente distintas podrán contener exactamente los mismos Productos.
- Las funcionalidades de React compartirán solo sus interfaces públicas. Los adaptadores de Supabase traducirán contratos sin conservar estado. La funcionalidad que coordina la confirmación actualizará las consultas del Negocio de origen, aunque el usuario ya haya cambiado de tienda.

Distribuir estas escrituras entre servicios independientes exigiría resolver confirmaciones parciales y compensaciones entre sistemas. La transacción local cubre las garantías que requieren hoy las tiendas. El primer flujo completo será la Entrada de inventario descrita en el [ADR 0006](./0006-entradas-de-inventario-con-identidad-y-registro-atomico.md). Combina altas, reposiciones y edición autorizada del catálogo. Permite comprobar la coordinación y los reintentos antes de extender el diseño a operaciones que afectan a Caja.

La [especificación del fundamento modular](https://github.com/JoseRamonGit-hub/spa-fullcalzado-inventory-webapp/issues/134) detalla la transición por etapas y los criterios de aceptación en la API pública de Supabase y los flujos críticos de React.
