# Database Schema & Migrations

How agents should inspect and modify this repository's Postgres/Supabase database.

## Reading the current schema

- The generated `supabase/schema.sql` snapshot covers `api`, `cashea`, `identity`, `inventory`, `returns`, `sales`, `public` and `private`. Search for the relevant tables, views, policies, grants and functions before reading individual sections.
- The generated `src/types/supabase.ts` covers the schemas exposed in `supabase/config.toml`.
- **Auth trigger exception:** `on_auth_user_created` on `auth.users` lives outside `public`/`private` and invokes `private.handle_new_user()` (whose body is in `supabase/schema.sql`).
- **Do NOT scan `supabase/migrations/`** to reconstruct current database state. Migrations are append-only history and are excluded from global search via `.rgignore` to avoid context rot and stale definitions. Only read a specific migration when investigating historical changes.
- **Do NOT use the remote Supabase MCP** (`mcp.supabase.com`) for routine schema inspection. It targets the linked remote project, adds latency, and may lag behind the current Git branch. Use it only when the user explicitly asks to inspect or act on the remote/production project.

## Modifying the database

1. Never edit `supabase/schema.sql` or `src/types/supabase.ts` by hand — both are auto-generated.
2. Always invoke the Supabase CLI via `npx supabase ...` (never bare `supabase ...`).
3. Create a new migration under `supabase/migrations/` (for example, `npx supabase migration new <descriptive_name>`).
4. Add or update pgTAP tests under `supabase/tests/` whenever changing SQL functions, triggers, constraints, or RLS policies.
5. Run `npm run db:sync` (start local Supabase with `npm run supabase:start` first if it isn't running) to reset the local DB, regenerate `supabase/schema.sql` and `src/types/supabase.ts`, and run `npm run test:db`.

## Migrating product access

Apply the migration before adding `api` to the hosted Data API's exposed schemas. Keep `public` available. PostgREST cannot load a configured schema that does not yet exist. When upgrading an existing local volume, apply `npx supabase migration up --local` before restarting Supabase to pick up the new configuration. Check the seeded local API with `node scripts/check-inventory-entry-api.mjs`.

The Entrada selector reads `api.entry_products` with the caller's permissions. Keep `authenticated` access to the view and the underlying `public.products` columns while the view uses them. RLS checks `operations.use` and active business access. The browser filters by business and searches the complete catalog locally, including inactive and out-of-stock products.

Before retiring `public.products`, migrate Inventory lists and detail, the Venta, Devolución, Cambio and Cashea selectors, and the embedded product reads in Movements, Sales and Returns. Preserve `operations.use` for product creation and replenishment, and `products.manage` for catalog edits, activation and stock adjustments. Review the corresponding RPCs and GraphQL access before revoking grants.

To roll back this read, redeploy the previous client or point the Entrada query back to `productsService.getAll(businessId)`. The selector accepts both projections. Confirmation uses `api.confirm_inventory_entry`. Reuse the same request ID for retries of an unchanged draft. Both new products (created at zero stock) and replenishments go through the existing entry movement trigger. Keep the legacy insert contracts until all older clients have migrated. The local API check creates test products and exercises concurrent confirmations.

Stock adjustments use `api.adjust_product_stock`. Retry with the original request ID and reviewed balance even if the product has refreshed. A replay returns the accepted Movement, whose resulting balance may differ from current stock after a sale. Keep the database ordering when rendering product history because JavaScript dates lose sub-millisecond precision. Run `node scripts/check-stock-adjustment-api.mjs` against the seeded local stack to exercise concurrent confirmations and a sale.
