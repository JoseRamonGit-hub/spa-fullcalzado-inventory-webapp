# Database Schema & Migrations

How agents should inspect and modify this repository's Postgres/Supabase database.

## Reading the current schema

- **Schema DDL & SQL logic:** `supabase/schema.sql` is the auto-generated `pg_dump` snapshot of the `public` and `private` schemas (tables, constraints, indexes, triggers, RLS policies, `REVOKE`/`GRANT` privileges, and full function bodies). Because it is ~5k lines, prefer searching for the relevant table or function and reading targeted sections when working on a specific area, rather than loading the entire file upfront.
- **TypeScript types & public RPC signatures:** `src/types/supabase.ts`.
- **Auth trigger exception:** `on_auth_user_created` on `auth.users` lives outside `public`/`private` and invokes `private.handle_new_user()` (whose body is in `supabase/schema.sql`).
- **Do NOT scan `supabase/migrations/`** to reconstruct current database state. Migrations are append-only history and are excluded from global search via `.rgignore` to avoid context rot and stale definitions. Only read a specific migration when investigating historical changes.
- **Do NOT use the remote Supabase MCP** (`mcp.supabase.com`) for routine schema inspection. It targets the linked remote project, adds latency, and may lag behind the current Git branch. Use it only when the user explicitly asks to inspect or act on the remote/production project.

## Modifying the database

1. Never edit `supabase/schema.sql` or `src/types/supabase.ts` by hand — both are auto-generated.
2. Always invoke the Supabase CLI via `npx supabase ...` (never bare `supabase ...`).
3. Create a new migration under `supabase/migrations/` (for example, `npx supabase migration new <descriptive_name>`).
4. Add or update pgTAP tests under `supabase/tests/` whenever changing SQL functions, triggers, constraints, or RLS policies.
5. Run `npm run db:sync` (start local Supabase with `npm run supabase:start` first if it isn't running) to reset the local DB, regenerate `supabase/schema.sql` and `src/types/supabase.ts`, and run `npm run test:db`.
