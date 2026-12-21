# Precisión monetaria y conversión por operación

El dólar estadounidense será la referencia comercial. El Total facturado en bolívares de cada nueva Operación facturada se obtendrá convirtiendo su importe comercial completo, incluido el recargo que corresponda, a la tasa aplicada. El desglose de financiación y la cantidad de unidades no deben cambiar esa equivalencia.

## Redondeo y distribución

Los importes se expresarán con dos decimales y las tasas de cambio con hasta cuatro. PostgreSQL empleará aritmética decimal exacta y la aplicación utilizará unidades enteras escaladas o su equivalente exacto. En los empates se redondeará alejándose de cero, de manera que la misma entrada produzca el mismo resultado en ambos entornos. El formato de presentación se aplicará al final.

Tres pares de $16,40 a 91,2345 Bs/USD suman $49,20, equivalentes a Bs 4.488,74. Multiplicar tres precios unitarios ya redondeados daría Bs 4.488,75. Cuando se requiera un desglose, se distribuirán los céntimos residuales de forma determinista para conservar el total, incluso al separar renglones iguales.

Adoptamos el cálculo de Cashea sobre el importe completo de la operación porque así el Total facturado es el mismo si se registran los tres pares en un renglón o en tres. Convertir por separado la Inicial y el saldo aún puede dejar una diferencia de un céntimo.

En una Venta Cashea cuadrada se preservará la Inicial convertida y la equivalencia de la Cuenta por cobrar absorberá el residuo de conversión. En el ejemplo, una Inicial de $19,68 equivale a Bs 1.795,49. Los $29,52 por cobrar se presentan por Bs 2.693,25 para que las dos partes sumen Bs 4.488,74. Al anular se aplicará la misma prioridad a la tasa del día de la anulación según el [ADR 0003](./0003-devoluciones-cashea-atomicas-sin-editar-ventas.md). Una discrepancia comercial en dólares requiere resolución explícita y nunca se absorberá como redondeo.

## Alcance

El Neto esperado se seguirá calculando por combinación de porcentajes, con las bases y el orden de cálculo del Reporte semanal Cashea. Se conservarán el tratamiento del Cupón de cuota inicial y el reparto exacto del [ADR 0004](./0004-conciliacion-cashea-client-side-y-cobro-multinegocio-acotado.md). Estas reglas se aplicarán a operaciones nuevas sin recalcular importes históricos.
