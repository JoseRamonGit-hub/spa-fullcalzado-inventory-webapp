# Conciliación de Reporte semanal Cashea en el cliente y cobro multinegocio acotado

La conciliación del Reporte semanal Cashea se ejecuta íntegramente en el navegador mediante lectura diferida del archivo. El cruce por número de orden impide cobros duplicados y los importes quedan auditados en cada Orden Cashea y en su Depósito Cashea.

Al confirmar el cobro, el Negocio activo identifica el origen del reporte. Solo los depósitos de otros negocios guardan ese origen en `cashea_deposits.report_business_id`, incluso si todas las órdenes se registraron en un único negocio distinto del activo. El listado consulta el depósito vigente de cada orden para mostrar el indicador. Al revertir el depósito se conserva el origen en el historial y la orden pierde el indicador.

Por defecto la conciliación opera únicamente sobre el Negocio activo. Como excepción deliberada y acotada para cerrar semanas históricas donde Cashea emitió un único reporte y un único pago en bolívares por ventas repartidas entre negocios, el Administrador puede ampliar la búsqueda bajo demanda a los demás negocios autorizados sin mover Ventas ni Órdenes Cashea entre negocios. Al confirmar un cobro que abarca varios negocios, `register_cashea_deposits_across_businesses` valida el rol de Administrador en cada negocio, recibe los bolívares prorrateados en proporción al Neto esperado de cada uno (con ajuste de céntimos para conservar la suma exacta) y registra un Depósito Cashea independiente por negocio en una sola transacción. Cada depósito conserva el aislamiento por `business_id` y puede revertirse individualmente con `revert_cashea_deposit`.

## Ajustes del reporte

Al incluir todas las órdenes del reporte, el Administrador puede aplicar por concepto los ajustes identificados en el Excel. El depósito conserva el neto original, los importes aceptados con signo y la observación opcional junto con el autor y la fecha del registro. El neto ajustado sirve de base para la tasa implícita y la diferencia. Revertir conserva esta información. Las órdenes y las tasas del negocio permanecen intactas.

Para un reporte compartido, la aplicación reparte la retención según el IVA de cada negocio, los demás ajustes por neto original y los bolívares por neto ajustado. La base comprueba que las partes sumen el ajuste aceptado y que los netos originales sigan vigentes al registrar los depósitos en la misma transacción. La lectura del Excel y la identificación de sus conceptos siguen a cargo del cliente.

Si un negocio revierte su depósito y los demás siguen cobrados, el Administrador puede volver a cargar el reporte. El conciliador descuenta una vez los ajustes de cada depósito vigente cuando coinciden el origen, todas sus órdenes, fechas, importes y netos originales. En un cruce incompleto no se ofrecen ajustes globales para un cobro parcial.

## Alternativas rechazadas

- **Mover Ventas u Órdenes Cashea entre negocios para cuadrar semanas mixtas.** Rompe el aislamiento por `business_id`, altera existencias, Historial de producto y Cierres de caja históricos en contra de [ADR 0001](./0001-ventas-con-identidad-sin-reconstruir-el-historico.md) y [ADR 0002](./0002-cashea-registro-manual-con-cuentas-por-cobrar.md).
- **Guardar columnas del Reporte semanal Cashea o un identificador de lote multinegocio en `cashea_deposits`.** Acopla el esquema a un formato externo cambiante y añade complejidad permanente por un conjunto acotado de semanas históricas que no volverán a mezclarse.
- **Encadenar llamadas secuenciales a `register_cashea_deposit` desde el cliente.** Un fallo de red o una concurrencia en el segundo negocio dejaría el primer depósito aplicado a medias y obligaría a revertirlo manualmente.
