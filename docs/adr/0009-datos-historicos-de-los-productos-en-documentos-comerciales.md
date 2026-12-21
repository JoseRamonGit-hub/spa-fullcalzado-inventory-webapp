# Datos históricos de los Productos en documentos comerciales

El código identifica al Producto dentro de un Negocio y puede cambiar. Cada renglón nuevo de Entrada de inventario, Venta, Devolución o Cambio conservará la referencia estable al Producto y una copia del código, la descripción y el precio relevante al confirmar el documento. Así podremos leer lo ocurrido aunque el catálogo cambie al día siguiente.

Una Entrada que modifique el catálogo conservará los valores resultantes y el historial identificará los cambios. En una Devolución vinculada se preservará el precio comercial de la entrega identificada, incluso si ese mismo Producto figura en otros renglones a precios distintos. Esta copia local permite interpretar el documento independientemente del catálogo actual.

Los Negocios podrán mantener Productos distintos con el mismo código. Los cambios de código quedarán auditados sin imponer una reserva perpetua. Para registros anteriores se conservará la información conocida. Si se muestra un dato actual como referencia, se distinguirá de un valor histórico comprobado, en línea con el [ADR 0001](./0001-ventas-con-identidad-sin-reconstruir-el-historico.md).
