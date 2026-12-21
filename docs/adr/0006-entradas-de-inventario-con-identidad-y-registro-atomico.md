# Entradas de inventario con identidad y registro atómico

El operador confirma una recepción de mercancía como una sola acción, aunque combine altas de Productos y reposiciones. Una Entrada de inventario tendrá identidad propia dentro del Negocio, fecha, responsable y uno o más Renglones de entrada. Una sola confirmación registrará el documento, los cambios de catálogo autorizados, las existencias y los Movimientos correspondientes.

## Consecuencias para la operación

- El formulario conservará el desbloqueo explícito de precio y descripción. La reposición ordinaria solo sumará unidades al Producto existente. Si el Administrador desbloquea y modifica datos, se comprobará `products.manage` y se auditará el cambio junto a la Entrada. El documento conservará los valores resultantes según el [ADR 0009](./0009-datos-historicos-de-los-productos-en-documentos-comerciales.md).
- Si se desactiva un Producto mientras se prepara la Entrada, la confirmación se rechazará completa y el operador podrá corregir el renglón sin perder el borrador. Un reintento de la misma confirmación ya aceptada recuperará la Entrada registrada.
- Un Producto inactivo podrá venderse o entregarse en un Cambio mientras queden existencias y seguirá aceptando Devoluciones. Queda excluido del reabastecimiento y de la alerta de Stock bajo.
- Una diferencia de conteo se resolverá con **Ajustar existencias**, que conserva el Movimiento original y registra la variación. Evitamos así una segunda operación de corrección con el mismo propósito.

Crear Productos y registrar reposiciones desde solicitudes independientes permite que solo una parte de la recepción quede confirmada. Inventario será el único responsable de aplicar cada variación y registrarla una vez. Los Movimientos históricos sin documento común conservarán su identidad original.
