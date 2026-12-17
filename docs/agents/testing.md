# Testing

Rules for writing, keeping, and reviewing tests in this repository.

## What to test (keep bar)

- **Proof is not automatically a permanent test.** Verify every fix with a repro command, test run, or UI check, but commit a new test only when both hold:
  1. It catches a realistic regression that TypeScript, Zod schemas, ESLint/architecture checks, and existing tests would miss.
  2. Users would hit it in daily operations — **or** it guards a high-consequence boundary: stock/inventory math, sales/return atomicity, Cashea receivables/reconciliation, RBAC/RLS policies, or database migrations.
- **Leave out:** behavior already guaranteed by TypeScript/Zod, trivial static markup, mock-call mirrors, cosmetic/spacing tweaks, and duplicate cases covering the same branch.
- **Extend before adding:** add a case or row to the colocated `*.test.ts(x)` file before creating a standalone test file. Colocation with the subject module is enforced by `scripts/check-architecture.mjs`.

## Determinism and real seams

- **Real seams over mock soup:** test pure domain modules with zero mocks. For React/TanStack/Zustand tests, prefer real framework instances (`QueryClient`, stores, Zod schemas) and narrow service-boundary fakes over sprawling mock bags.
- **No real-time sleeps or timeouts:** never use `new Promise((r) => setTimeout(r, ...))`, per-test timeout numbers, or `.only`. Use `vi.useFakeTimers()` for timer logic and Testing Library `findBy`/`waitFor` for async UI assertions.
- **Quarantined skips require an issue:** `it.skip` / `describe.skip` / `it.todo` must carry a GitHub issue reference on the line immediately above (e.g. `// quarantine: #123 <why>`).
- **Automated enforcement:** `repo/no-real-time-wait-in-tests` and `repo/no-test-timeout-or-unreasoned-skip` run as errors in ESLint.

## Running tests

- **Iterate locally:** `npx vitest run <file>` (add `-t "<pattern>"` for focused runs).
- **Before pushing:** `npm run check:changed -- --compact` runs `vitest related` across the import graph of your modified files alongside lint, formatting, architecture, typecheck, and Knip.
- **Database logic:** whenever changing SQL functions, triggers, constraints, or RLS policies, add/update pgTAP tests under `supabase/tests/` and run `npm run db:sync`.
