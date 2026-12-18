import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import pluginQuery from "@tanstack/eslint-plugin-query";
import { defineConfig, globalIgnores } from "eslint/config";
import eslintConfigPrettier from "eslint-config-prettier/flat";
import repoPlugin from "./scripts/eslint-plugin-repo.mjs";

const UI_VARIANT_EXPORTS = [
  "badgeVariants",
  "buttonGroupVariants",
  "buttonVariants",
  "dataTableFooterVariants",
  "toggleVariants",
];

export default defineConfig([
  globalIgnores([
    "dist",
    "supabase/functions",
    "supabase/.temp",
    ".claude",
    ".agents",
    ".agent",
    ".codex",
    ".impeccable",
    ".tanstack",
    "backups",
    "src/routeTree.gen.ts",
    "src/types/supabase.ts",
  ]),
  {
    linterOptions: {
      reportUnusedDisableDirectives: "error",
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    plugins: {
      "@tanstack/query": pluginQuery,
      repo: repoPlugin,
    },
    rules: {
      ...pluginQuery.configs.recommended.rules,
      "repo/no-manual-memoization": "error",
      "repo/require-suppression-reason": "error",
      "repo/no-low-value-comments": "error",
      "repo/no-sparkles-icon": "error",
    },
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
  },
  {
    files: ["scripts/**/*.mjs"],
    extends: [js.configs.recommended],
    plugins: {
      repo: repoPlugin,
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
      "repo/require-suppression-reason": "error",
      "repo/no-low-value-comments": "error",
    },
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.node,
    },
  },
  {
    files: ["scripts/benchmark-inventory.mjs"],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/services/**/*.{ts,tsx}", "src/lib/**/*.{ts,tsx}", "src/test-setup.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@tanstack/react-form",
              importNames: ["useForm"],
              message: "Use the typed useAppForm hook from @/hooks/form.",
            },
          ],
          patterns: [
            {
              regex: "(?:^|/)lib/supabase(?:\\.[jt]s)?$|^@supabase/supabase-js(?:/|$)",
              allowTypeImports: true,
              message: "Access Supabase through src/services.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/ui/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/components/ui/*", "../components/ui/*", "./ui/*"],
              importNames: UI_VARIANT_EXPORTS,
              message: "Compose the component from src/components/ui instead of borrowing its CVA variants helper.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/ui/**/*.{ts,tsx}", "src/**/*.test.{ts,tsx}"],
    rules: {
      "repo/no-raw-colors": "error",
    },
  },
  {
    files: ["src/**/*.test.{ts,tsx}"],
    rules: {
      "repo/no-real-time-wait-in-tests": "error",
      "repo/no-test-timeout-or-unreasoned-skip": "error",
      "repo/no-service-module-mock": "error",
    },
  },
  {
    files: ["src/**/*.test.tsx"],
    rules: {
      "repo/no-vitest-wait-for-in-dom-tests": "error",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/utils/formatters.ts", "src/components/ui/calendar.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "MemberExpression[object.name='Intl'][property.name=/^(NumberFormat|DateTimeFormat)$/]",
          message: "Use src/utils/formatters for monetary amounts and business dates.",
        },
        {
          selector: "CallExpression[callee.property.name=/^toLocale(String|DateString|TimeString)$/]",
          message: "Use the shared display formatters.",
        },
      ],
    },
  },
  {
    files: ["src/components/ui/**/*.{ts,tsx}"],
    rules: {
      "repo/no-manual-memoization": "off",
      "repo/no-low-value-comments": "off",
    },
  },
  {
    files: ["src/components/ui/**/*.{ts,tsx}", "src/features/**/*columns.tsx"],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  },
  {
    files: ["src/components/ui/data-table.tsx"],
    rules: {
      "react-hooks/incompatible-library": "off",
    },
  },
  eslintConfigPrettier,
]);
