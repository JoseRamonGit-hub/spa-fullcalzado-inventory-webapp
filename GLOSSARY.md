# Gestión de inventario y ventas

Este contexto describe el lenguaje de negocio compartido por la operación de las zapaterías. Cada dato operativo pertenece a un negocio y se consulta dentro del negocio activo.

## Negocios

**Negocio activo**:
Negocio seleccionado por el usuario y única frontera para consultar ventas, inventario, movimientos y métricas.

## Catálogo e inventario

**Producto**:
Artículo inventariable identificado por un código dentro de un negocio, con descripción, existencias, precio y estado. La descripción puede contener el modelo que el negocio considere necesario.
_Avoid_: Zapato, modelo, variante

**Producto inactivo**:
Producto retirado del reabastecimiento que puede venderse hasta agotar sus existencias y continúa aceptando devoluciones.

**Stock disponible**:
Suma de las existencias actuales de todos los Productos que aún tienen unidades, incluidos los Productos inactivos en liquidación.

**Stock bajo**:
Condición de reposición de un Producto activo cuyas existencias actuales son iguales o inferiores a tres unidades, incluido cero. Los Productos inactivos no generan esta alerta.
_Avoid_: Stock mínimo, mínimo por producto

**Producto estancado**:
Producto activo o inactivo con existencias positivas y sin salidas comerciales mediante una Venta o un Cambio durante treinta días completos. Las entradas, los ajustes y las devoluciones no reinician el período; si nunca tuvo una salida comercial, se cuenta desde su primera existencia positiva.
_Avoid_: Producto sin movimiento

**Historial de producto**:
Secuencia cronológica de eventos auditados de un Producto: entradas, Ventas, devoluciones, salidas por Cambio, ajustes, activaciones y desactivaciones. Cada evento identifica cuándo ocurrió y quién fue responsable.

**Última actividad**:
Evento auditado más reciente del Historial de producto, aunque no haya modificado sus existencias.
_Avoid_: Último movimiento

## Ventas

**Venta**:
Operación de caja confirmada como una unidad, compuesta por uno o más Renglones de venta.
_Avoid_: Transacción, fila de venta, producto vendido

**Renglón de venta**:
Parte de una Venta que registra un Producto, su cantidad y los importes aplicados a ese producto.
_Avoid_: Venta, operación, ticket

**Devolución**:
Operación que recibe uno o más Productos entregados previamente y reconoce su valor como crédito. Puede concluir con un reembolso o con un Cambio.

**Cambio**:
Devolución que entrega uno o más Productos de reemplazo y puede generar una diferencia monetaria.

**Valor de lo devuelto**:
Importe de los Productos que el cliente devuelve en una Devolución o Cambio y que se acredita a su favor.
_Avoid_: Crédito bruto de Productos

**Nueva compra**:
Importe de los Productos que la tienda entrega al cliente en un Cambio o reemplazo.
_Avoid_: Total de Productos de salida, Total de la Venta de reemplazo

**Resultado de devolución**:
Saldo final en caja tras una Devolución o Cambio: «Tienda devuelve», «Cliente paga», «Cambio exacto» o «Sin movimiento en caja».
_Avoid_: Entregar al cliente en caja, Cobrar al cliente en caja

**Operación facturada**:
Venta o Cambio que entrega Productos y aporta sus importes brutos al Total facturado. Una devolución sin reemplazo no es una Operación facturada.
_Avoid_: Renglón de venta, transacción

**Total facturado**:
Suma bruta de las ventas registradas durante un período, sin descontar devoluciones ni aplicar las diferencias generadas por cambios.
_Avoid_: Ganancia, ingreso neto

**Total producido**:
Cifra real resultante en caja durante un período, después de aplicar al Total facturado los créditos de devoluciones, las diferencias generadas por Cambios, el Monto financiado (más Cupón de cuota inicial) de las Ventas Cashea y el Cashea anulado por devolución.
_Avoid_: Total facturado, ganancia

**Ticket promedio**:
Total facturado de un período dividido entre su cantidad de Operaciones facturadas.
_Avoid_: Promedio por producto, promedio por renglón

## Cashea

**Venta Cashea**:
Venta cuyo importe se paga en parte en la tienda y en parte mediante financiamiento de Cashea. Tiene una Orden Cashea asociada.
_Avoid_: Venta a crédito, venta a cuotas

**Orden Cashea**:
Registro en Full Calzado de la orden creada en el panel de Cashea para una Venta Cashea: número de orden, Total de la orden, Inicial, Monto financiado y número de factura.

**Inicial**:
Importe que el cliente paga directamente a la tienda al realizar una Venta Cashea.
_Avoid_: Cobrado hoy, anticipo

**Monto financiado**:
Parte de una Venta Cashea que Cashea financia y adeuda a la tienda, fuera de caja. Es el término visible en tablas, resúmenes, modales y cierres de caja.
_Avoid_: Por cobrar Cashea

**Cupón de cuota inicial**:
Parte de un cupón de Cashea aplicada a la cuota inicial que Cashea reembolsa a la tienda junto con el Monto financiado, sin descuento por adelanto. Se muestra solo cuando es mayor que cero.

**Cuenta por cobrar Cashea**:
Saldo de una Orden Cashea que Cashea adeuda a la tienda (Monto financiado más Cupón de cuota inicial, si existe) mientras no haya sido depositado. Estados: Pendiente, Cobrada, Anulada. El estado indica si Cashea ya depositó esa orden y es independiente del estado de la orden en el panel de Cashea.

**Cashea anulado por devolución**:
Suma del Monto financiado y el Cupón de cuota inicial de las Órdenes Cashea anuladas ese día con el motivo «Devolución del cliente», valorada en bolívares a la tasa del día de la anulación. Se suma al Total producido del cierre de caja para compensar que la Devolución resta el valor completo aunque de caja solo salió el reembolso de la Inicial.

**Depósito Cashea**:
Pago agrupado que Cashea hace a la tienda, en bolívares y neto de deducciones, por una o varias Órdenes Cashea.
_Avoid_: Lote, liquidación

**Reporte semanal Cashea**:
Estado de cuenta emitido por Cashea para un período con el desglose de ventas, deducciones, cupones, ajustes, neto a pagar y el detalle de las Órdenes Cashea incluidas.
_Avoid_: Archivo Cashea, factoring, liquidación, planilla

**Total de deducciones Cashea**:
Suma de los servicios tecnológicos y el descuento sobre el Monto financiado. A los servicios prestados se les suma el IVA y se les resta el ISLR retenido, ambos calculados sobre el importe del servicio antes de impuestos.

**Neto esperado**:
Monto financiado menos el total de deducciones Cashea más el reembolso del cupón de cuota inicial (sin comisión de adelanto), en dólares. En resúmenes y depósitos se calcula sobre los totales agregados por combinación de tasas para coincidir con el reporte semanal de Cashea.

**Ajuste del reporte**:
Importe del Reporte semanal Cashea que el Administrador acepta aplicar al Depósito Cashea. La retención de IVA suma al neto. Las cancelaciones de períodos anteriores y sus reintegros se desglosan cuando el subtotal y el reintegro coinciden con el ajuste neto del reporte. Los errores bancarios se aplican con el signo del reporte y los reversos de cupones restan.

**Neto ajustado**:
Neto esperado original más los ajustes del reporte aceptados. Para ese depósito se usa al calcular la Tasa implícita y la Diferencia entre lo esperado y lo recibido. Las órdenes conservan sus importes originales.

**Diferencia entre lo esperado y lo recibido**:
Neto esperado del depósito (Neto ajustado si se aceptaron ajustes) menos el equivalente en dólares del monto recibido a la tasa aplicada. Un valor positivo indica cuánto se recibió de menos y uno negativo, cuánto se recibió de más.

**Tasa implícita**:
Bolívares recibidos en un Depósito Cashea entre el Neto ajustado o, si no hay ajustes, el Neto esperado de sus órdenes. Sirve para descubrir qué tasa aplica Cashea.
