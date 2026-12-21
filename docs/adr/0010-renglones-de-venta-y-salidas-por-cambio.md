# Separar los Renglones de venta de las salidas por Cambio

La entidad `transactions` mezcla Renglones de venta, salidas por Cambio y Ventas heredadas. Los nuevos registros distinguirán el documento que entrega los Productos y los renglones que le pertenecen. Operación facturada será una proyección común para el Dashboard y Caja, lo que permite conservar los conteos del [ADR 0001](./0001-ventas-con-identidad-sin-reconstruir-el-historico.md) sin crear otro documento comercial.

| Operación                                        | Ventas nuevas | Operaciones facturadas |
| ------------------------------------------------ | ------------: | ---------------------: |
| Venta ordinaria o Venta Cashea                   |             1 |                      1 |
| Devolución sin reemplazo                         |             0 |                      0 |
| Cambio ordinario o con Orden Cashea vigente      |             0 |                      1 |
| Anulación de Orden Cashea con Venta de reemplazo |             1 |                      1 |

En el último caso, la Devolución y la Venta de reemplazo se registrarán juntas según el [ADR 0003](./0003-devoluciones-cashea-atomicas-sin-editar-ventas.md). La interfaz de Devoluciones y el Historial de producto presentarán el conjunto como Cambio. El detalle abierto desde un cierre respetará la clasificación del cuadre guardado. Ningún Cambio generará un recargo, incluso si implica una Venta de reemplazo. La diferencia entre el Valor de lo devuelto y la Nueva compra sí podrá producir un movimiento de caja.

## Trazabilidad progresiva

Una Devolución podrá referirse a la entrega efectiva de cada Producto. Si se cambia A por B, luego B por C y finalmente se devuelve C, el último renglón podrá identificar la salida de C sin crear una Venta ficticia. Se mantendrá el formulario independiente sin exigir factura ni búsqueda de la Venta original.

Los registros sin Venta ni Devolución de origen seguirán contando individualmente como Ventas heredadas. Las salidas que ya identifican un Cambio conservarán esa relación. La transición mantendrá las lecturas anteriores hasta comprobar que las cantidades, los precios y los conteos coinciden.
