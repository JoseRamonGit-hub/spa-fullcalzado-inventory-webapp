# Inventory Management Web App

Single-page web application built with React, TypeScript, Vite, Tailwind CSS, TanStack Router/Query/Table/Form, and Supabase.

## Prerequisites

- Node.js 22+ and npm
- Docker (required for local Supabase)

## Getting started

```bash
npm install
npm run hooks:install
npm run supabase:start
npm run dev
```

`npm run dev` syncs local environment variables via `scripts/setup-env.mjs` and starts the Vite dev server.

## Common scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start local dev server |
| `npm run build` | Generate routes, typecheck, and build for production |
| `npm run lint` | Run ESLint, Prettier check, architecture checks, and Knip |
| `npm run check:changed -- --compact` | Run fast checks and related tests for changed files |
| `npm run test:run` | Run the full Vitest suite |
| `npm run test:db` | Run pgTAP database tests against local Supabase |
| `npm run db:sync` | Reset local DB, regenerate `supabase/schema.sql` and `src/types/supabase.ts`, and run DB tests |

## Contributing

See [AGENTS.md](./AGENTS.md) for architecture conventions, verification workflow, and area guides.
