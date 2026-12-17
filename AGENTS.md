Use the repository's existing checks.

## Verification workflow

- **Iterate fast:** run targeted tests with `npx vitest run <file>` instead of the full suite while developing.
- **Before pushing:** run `npm run check:changed -- --compact` (format check, ESLint + custom repo rules, `scripts/check-architecture.mjs`, `tsc -b`, Knip dead-code check, `vitest related` dependency-graph tests, and route-tree/DB artifact freshness). CI runs the full test suite, production build, and `supabase test db`.
- **Pre-commit hooks:** run `npm run hooks:install` once per clone/worktree to activate `.githooks/pre-commit` (formats and lints staged files automatically).

## Where code lives

- `src/features/<domain>/`: business features with an explicit `index.ts` public seam; organize growing features into vertical slices (`data/`, `shared/`, `<sub-flow>/`). Route entrypoints (`page.tsx`, `*-page.tsx`) stay direct imports for `src/routes/`.
- `src/components/ui/`: shadcn/Radix primitives and shared table/metric surfaces (`DESIGN.md` tokens only).
- `src/components/modals/`: global operational modals (`in-modal`, `out-modal`, `return-modal`) with isolated internals (`shared/` and `store/` only for cross-modal sharing).
- `src/routes/`: thin TanStack Router route definitions with Zod `validateSearch` schemas (`src/routeTree.gen.ts` is auto-generated).
- `src/services/`: thin, stateless Supabase adapters (no Supabase imports outside `src/services/` and `src/lib/`).
- `src/types/`: domain-split TypeScript contracts re-exported from `src/types/index.ts` (`src/types/supabase.ts` is auto-generated).
- `src/utils/` & `src/hooks/`: app-wide pure formatters/helpers (`src/utils/formatters.ts` owns all currency/date formatting) and shared hooks (`@/hooks/form` owns `useAppForm`).
- `scripts/`: repo tooling and guardrails in `kebab-case` (linted by ESLint and `scripts/check-architecture.mjs`).

## Environment safety

1. **Never kill processes by broad pattern** (e.g. `pkill -f`, `Stop-Process -Name node`): you may terminate your own agent harness or another active dev server. Stop only PIDs you spawned.
2. **Never edit generated DB files or reset remote DBs:** `supabase/schema.sql` and `src/types/supabase.ts` are auto-generated; use migrations + `npm run db:sync` locally. Never run destructive Supabase commands against remote/production.
3. **Never commit scratch artifacts:** keep temporary plans, research notes, and PR screenshots outside git (upload PR evidence to GitHub instead).

## Engineering standards

Treat existing code structure as editable, not fixed. When a change would require workaround flags, duplicate guards, or glue wrappers around an awkward seam, refactor the seam into a single source of truth instead of layering a patch on top.

- **Deep modules**: hide coordination behind small, cohesive interfaces and apply the deletion test before adding helpers or wrapper types; see `.agents/skills/codebase-design/SKILL.md`.
- **Real seams**: test against real framework types and adapters rather than inventing mock-only interfaces for a single caller.
- **Stateless adapters**: keep `src/services/` thin and stateless over Supabase; place cross-cutting lifecycle and state coordination in feature modules.
- **Self-explanatory code & zero warnings**: simplify code that would need a comment to justify a workaround; omit redundant or apologetic comments (max 4 lines, no dividers/TODOs without `#issue`, enforced by `repo/no-low-value-comments`). Every lint rule is `error` or `off`, and every `eslint-disable` / `@ts-*` directive requires `-- <reason>` (`repo/require-suppression-reason`).
- **Design system boundaries**: consume semantic tokens from `src/styles.css` (`DESIGN.md`) and compose primitives from `src/components/ui/` rather than borrowing `*Variants` or raw palette/hex colors (`repo/no-raw-colors`, `repo/no-sparkles-icon`).
- **React Compiler first**: do not add manual `useMemo`/`useCallback`/`memo` (`repo/no-manual-memoization`).
- **Explicit naming & `kebab-case`**: use `kebab-case` as the sole convention for files and directories under `src/` (outside TanStack Router route syntax and `routeTree.gen.ts`). Prefer explicit, descriptive names for files, functions, and variables — do not shorten names at the expense of clarity; longer names are encouraged when they clearly state what the unit does.
- **Feature seams & vertical slices**: cross-feature imports must go through each feature's public `index.ts` seam (`@/features/<feature>`), keeping route pages (`page.tsx`, `*-page.tsx`) as direct route entrypoints to preserve code splitting. Organize growing features into business vertical slices (e.g. `src/features/cashea/{data,shared,orders,order-form,deposits,returns,reconciliation}/`) rather than flat `components/` or `hooks/` folders, and keep domain types split by module under `src/types/`. Automated rules live in `scripts/check-architecture.mjs` and `knip.jsonc` (executed by `npm run lint`).

## Key surfaces to check

Before calling a change done, check which of these apply:

- **Multi-business isolation:** scope queries, TanStack Query keys, caches, and RLS policies by the active `business_id`.
- **Two-layer RBAC:** gate UI and routes with `can`/`useCan` (never by role name) and enforce permissions in PostgreSQL (`private.has_permission` / `private.require_business_permission`); see `docs/rbac.md`.
- **Desktop, mobile (`390px`), and themes:** preserve responsive layouts (table/detail vs mobile drawer) and light/dark semantic tokens.
- **Cross-feature cache invalidation:** sales, entries, returns, and Cashea mutations affect Dashboard, Inventory, Product History, and Cash Closes.

## Documentation hygiene

- Most code changes do not need a doc update; agents can read the code.
- Keep docs focused on cross-cutting invariants, architectural decisions, and non-obvious traps — avoid file catalogs, field/method enumerations, or PR/verification logs.
- When a documented decision or constraint changes, rewrite or remove the affected section instead of appending notes.

## CLI commands

### Supabase CLI

Always run Supabase CLI via `npx supabase ...` (never bare `supabase ...`; it is installed as a local dependency, not globally).

## Guides by area

Read the matching guide before changing code in that area:

| Area | Read first |
| --- | --- |
| Database schema & migrations | `docs/agents/database.md` — read `supabase/schema.sql` & `src/types/supabase.ts` (never scan `supabase/migrations/`); run `npm run db:sync` after migration changes |
| Cashea & cross-module impacts (sales, returns, movements, product history, cash closes, dashboard) | `docs/agents/cashea.md` — cross-cutting Cashea invariants, SQL joins, and cache coupling; read `docs/adr/0002–0004` for domain rationale |
| Permissions & multi-business RBAC | `docs/rbac.md` |
| UI design system & layout principles | `DESIGN.md`, `docs/design-inspiration.md` |
| Product context & domain model | `PRODUCT.md`, `GLOSSARY.md`, `docs/adr/` (`docs/agents/domain.md`) |
| Testing & keep bar | `docs/agents/testing.md` |
| Issue tracker & triage | `docs/agents/issue-tracker.md`, `docs/agents/triage-labels.md` |
| TanStack Table | Run `npm exec --no -- intent list` and load `@tanstack/react-table` / `@tanstack/table-core` skills |
