Use the repository's existing checks.

## CLI commands

### Supabase CLI

Always run Supabase CLI via `npx supabase ...` (never bare `supabase ...`; it is installed as a local dependency, not globally).

## Agent skills

### TanStack Table

For table changes, run `npm exec --no -- intent list` and load the relevant skills from the installed `@tanstack/react-table` and `@tanstack/table-core` packages.

### Issue tracker

Issues and specs are tracked in this repository’s GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

Triage uses the canonical `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, and `wontfix` labels. See `docs/agents/triage-labels.md`.

### Domain docs

Domain documentation uses a single-context layout. See `docs/agents/domain.md`.

### Database schema

Read `supabase/schema.sql` and `src/types/supabase.ts` for current database state — do not scan `supabase/migrations/`. After any migration change, run `npm run db:sync`. See `docs/agents/database.md`.
