Use the repository's existing checks.

## Engineering standards

Treat existing code structure as editable, not fixed. When a change would require workaround flags, duplicate guards, or glue wrappers around an awkward seam, refactor the seam into a single source of truth instead of layering a patch on top.

- **Deep modules**: hide coordination behind small, cohesive interfaces and apply the deletion test before adding helpers or wrapper types; see `.agents/skills/codebase-design/SKILL.md`.
- **Real seams**: test against real framework types and adapters rather than inventing mock-only interfaces for a single caller.
- **Stateless adapters**: keep `src/services/` thin and stateless over Supabase; place cross-cutting lifecycle and state coordination in feature modules.
- **Self-explanatory code**: simplify code that would need a comment to justify a workaround; omit redundant or apologetic comments.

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
