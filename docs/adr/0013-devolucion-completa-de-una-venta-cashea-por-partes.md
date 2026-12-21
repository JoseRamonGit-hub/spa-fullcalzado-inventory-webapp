# Devolución completa de una Venta Cashea por partes

Al cancelar definitivamente una Orden Cashea Pendiente tras devolver todos los Productos sin reemplazos pendientes, el cliente recuperará en total la Inicial que pagó. El resultado debe ser el mismo si entrega los Productos juntos o en varias visitas. Esta decisión amplía la devolución completa del [ADR 0003](./0003-devoluciones-cashea-atomicas-sin-editar-ventas.md).

## Ejemplo de dos visitas

La Venta incluye un par de $40, otro de $60 y un recargo original de $10. La Orden de $110 tiene una Inicial de $50 y $60 financiados. El cliente devuelve el primer par y recibe $40 mientras la Orden sigue vigente.

Al devolver el segundo par y cancelar la Orden, quedan $70 de crédito por reconocer, incluidos los $10 del recargo original una sola vez. Al compensar los $60 financiados, la tienda entrega $10. El cliente ha recuperado $50 en total. Hoy solo se reintegra el segundo par al inventario. Este ejemplo es un reembolso sin Nueva compra. Los Cambios conservan su propia diferencia comercial y jamás generan recargos.

## Antecedentes y excepción manual

- Se considerarán los reembolsos y unidades ya reconocidos que puedan vincularse de forma verificable. Un Cambio anterior exige distinguir su Nueva compra del Valor de lo devuelto. El crédito bruto de un Cambio no equivale al efectivo reembolsado.
- Cuando exista una Devolución independiente sin vínculo verificable, el Administrador podrá indicar en el paso Productos qué unidades ya recibió la tienda, cuánto dinero entregó al cliente y el motivo. La confirmación distinguirá lo anterior de lo que entra y se paga ahora. Se conservarán autor, momento e importes de la intervención. Se excluye el buscador de Devoluciones anteriores en esta etapa.
- Si la operación completa ya se registró por separado, se conservará la acción de solo anular la Orden, evitando duplicar el crédito o el inventario. Un fallo de consulta de antecedentes no demuestra que no haya reembolsos previos.

En el ejemplo de dos visitas, si la primera Devolución fue independiente, el Administrador marca el primer par como recibido anteriormente e indica los $40 ya entregados. El resumen muestra «Recibido antes · 1 par · $40 reembolsados» y «Hoy · 1 par · Tienda devuelve $10». Si ya se conoce la primera Devolución por su vínculo, se presenta una sola vez y se evita duplicarla manualmente.

La base volverá a comprobar el estado de la Orden, las cantidades y los importes al confirmar. La anulación, el crédito pendiente, el reintegro y cualquier reemplazo permitido compartirán una transacción. La compensación incluirá el Cupón de cuota inicial cuando corresponda y seguirá la tasa de la anulación y el criterio del [ADR 0008](./0008-precision-monetaria-y-conversion-por-operacion.md). Los cierres históricos permanecerán intactos.
