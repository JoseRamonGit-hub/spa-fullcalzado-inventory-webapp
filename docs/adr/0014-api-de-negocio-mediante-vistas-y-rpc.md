# Una API de negocio con vistas y RPC en Supabase

El esquema `api` será el único esquema de negocio expuesto por la Data API al terminar la transición. Cada dominio será propietario de sus vistas de lectura y RPC, mientras las tablas, relaciones físicas y funciones de uso interno permanecerán fuera de la superficie expuesta. Esto permite sustituir `transactions` y reorganizar los esquemas del [ADR 0012](./0012-esquemas-internos-por-dominio.md) sin propagar al cliente nombres de claves foráneas o detalles del almacenamiento.

Una lectura relacional sencilla podrá filtrarse, ordenarse y paginarse mediante una vista de columnas explícitas. Las escrituras de negocio y consultas que necesiten reglas significativas usarán RPC. Por ejemplo, el navegador podrá registrar una Entrada o una Venta completa. El descuento aislado de existencias por Venta será una capacidad interna de Inventario.

## Autorización y transición

- Solo se concederán los privilegios necesarios para cada contrato. Una vista `security_invoker` requiere conservar los permisos de lectura pertinentes y las políticas RLS sobre sus relaciones subyacentes. Las RPC expuestas se ejecutarán con los permisos del invocante. Las funciones internas que necesiten `SECURITY DEFINER` limitarán la ejecución, fijarán la ruta de búsqueda, calificarán los objetos y verificarán al actor, permiso y Negocio.
- Se mantendrá temporalmente la compatibilidad con `public`. Antes de retirar cada acceso se migrarán y verificarán los consumidores, incluidos los de identidad y administración. Se revisarán también las demás vías de exposición como GraphQL. Los servicios de plataforma de Supabase conservan sus propias interfaces.
- El esquema generado incluirá los objetos gestionados y los tipos de la aplicación cubrirán los contratos públicos. La integración continua verificará que las tablas internas y funciones privilegiadas no sean rutas públicas y que el cliente deje de depender de la estructura retirada.

Usar `public` exclusivamente para contratos también permitiría aislar los datos. Un esquema dedicado distingue desde el inicio los contratos nuevos de los accesos heredados y permite auditarlos de forma independiente.
