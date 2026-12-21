# Versiones inmutables de los Cierres de caja

Cada generación del Cierre de caja guardará una versión completa e inmutable por Negocio y fecha de Caracas. Actualizar el cierre del día generará otra versión y conservará la anterior. Conocer solo quién cerró y a qué hora resulta insuficiente para explicar qué importes cambiaron.

Cada versión conservará el corte, responsable, tasa, conteos, Total facturado, Total producido, créditos y componentes de Cashea en ambas monedas, con el desglose necesario para reproducir el cuadre. La lectura de los totales y la identificación de las operaciones incluidas deberán corresponder al mismo corte. Una operación concurrente deberá quedar incluida de forma íntegra o fuera de esa versión.

## Consulta histórica

Por defecto se mostrará la versión vigente de cada jornada. Al consultar una versión anterior, sus cifras y el detalle del cuadre corresponderán a los datos guardados, incluso si después se corrige una Orden Cashea. El Dashboard comercial podrá incorporar una corrección en la fecha de la Venta según el [ADR 0011](./0011-correcciones-comerciales-antes-de-la-facturacion-fiscal.md) sin alterar lo que se conocía al cerrar.

Se conservarán las cifras y la información de versiones antiguas que realmente existan. Se mantendrá la distinción del [ADR 0001](./0001-ventas-con-identidad-sin-reconstruir-el-historico.md) entre conteos exactos de Operaciones facturadas y conteos heredados. La migración nunca reconstruirá cifras perdidas a partir de datos actuales.

El Cierre de caja interno seguirá separado de cualquier futuro cierre fiscal.
