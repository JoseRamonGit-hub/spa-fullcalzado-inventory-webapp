# Correcciones comerciales antes de la facturación fiscal

El recargo comercial efectivamente pagado pertenece a la Venta completa. Una Venta con $89 en Productos y $1 de recargo aporta $90 al Total facturado y $89 al desempeño de Productos. Si es la única Operación facturada del período, el Ticket promedio es $90. Según el [ADR 0002](./0002-cashea-registro-manual-con-cuentas-por-cobrar.md), la Cuenta por cobrar Cashea se descuenta al calcular el Total producido.

Mientras no haya facturación fiscal integrada, solo el Administrador podrá corregir el importe de una Venta confirmada. La corrección será un registro asociado a la Venta y al Negocio, con importe anterior, importe corregido, diferencia, motivo, autor, fecha de registro y Orden Cashea relacionada cuando exista. Esto amplía el [ADR 0003](./0003-devoluciones-cashea-atomicas-sin-editar-ventas.md) sin editar los Renglones de venta ni alterar existencias.

## Cómo resolver una discrepancia

| Hecho comprobado                                       | Tratamiento                                                                                                                                                                 |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Se olvidó asociar Cashea el día de la Venta            | El Empleado autorizado puede asociar la Orden. Si los importes difieren, queda una discrepancia visible y pendiente para el Administrador. Se conservan ambos importes.     |
| La Venta pertenece a otra fecha                        | La asociación mantiene el permiso específico para fechas anteriores. La corrección comercial requiere autorización administrativa propia.                                   |
| Se cobró un recargo y se omitió al registrar la Venta  | Corregir explícitamente la Venta por la diferencia comprobada. Si ya se reconoció el recargo, evitar sumarlo otra vez.                                                      |
| Se registró de más o se corrigió un importe equivocado | Registrar la rectificación con su motivo y conservar todos los valores previos.                                                                                             |
| La transcripción de una Orden Pendiente era errónea    | Ajustar la Orden con su auditoría. La Venta conserva su valor comercial.                                                                                                    |
| Se anuló la Orden por Error de registro                | Retirar la asociación financiera sin compensación y permitir reasociar. Verificar por separado si corresponde rectificar el recargo.                                        |
| Se asoció Cashea más tarde a una Venta de reemplazo    | Conservar el resultado del Cambio y la ausencia de recargo por Cambio.                                                                                                      |
| Se revirtió un Depósito Cashea                         | Restablecer las Cuentas por cobrar según el [ADR 0004](./0004-conciliacion-cashea-client-side-y-cobro-multinegocio-acotado.md). La reversión por sí sola no corrige Ventas. |

Una diferencia entre la Orden y los Productos es un indicio. Por sí sola no acredita un recargo ni un descuento. La resolución conservará el resultado de la revisión y evitará aplicar dos veces la misma corrección.

## Fecha comercial y fecha de corrección

Si el viernes se acredita que el lunes se cobraron $90 en lugar de los $89 registrados, el Dashboard comercial del lunes reflejará $90. El viernes queda como fecha de corrección sin generar otra Venta, otra entrega ni otro cobro. El cierre guardado del lunes conservará los $89 según el [ADR 0007](./0007-versiones-inmutables-de-los-cierres-de-caja.md).

Cuando se integre facturación fiscal, el documento emitido será la fuente de su número e importe. Las rectificaciones se someterán al procedimiento fiscal aplicable. Esta excepción operativa no concede autoridad para modificar documentos fiscales.
