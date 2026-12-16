import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import pluginQuery from "@tanstack/eslint-plugin-query";
import { defineConfig, globalIgnores } from "eslint/config";
import eslintPluginPrettierRecommended from "eslint-plugin-prettier/recommended";

const MANUAL_MEMO_APIS = new Set(["useMemo", "useCallback", "memo"]);

const reactCompilerHintsPlugin = {
  rules: {
    "no-manual-memoization": {
      meta: {
        type: "suggestion",
        docs: {
          description: "Discourage manual React memoization APIs when React Compiler is enabled.",
        },
        messages: {
          unnecessary:
            "React Compiler is enabled in this project; avoid manual memoization with `{{name}}` unless profiling shows a specific need.",
        },
      },
      create(context) {
        return {
          CallExpression(node) {
            const { callee } = node;
            const directName = callee.type === "Identifier" ? callee.name : null;
            const memberName =
              callee.type === "MemberExpression" &&
              callee.object.type === "Identifier" &&
              callee.object.name === "React" &&
              callee.property.type === "Identifier"
                ? callee.property.name
                : null;
            const name = directName ?? memberName;

            if (name && MANUAL_MEMO_APIS.has(name)) {
              context.report({ node, messageId: "unnecessary", data: { name } });
            }
          },
        };
      },
    },
  },
};

export default defineConfig([
  globalIgnores(["dist", "supabase/functions", "supabase/.temp", ".claude", ".agents"]),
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
      "react-compiler": reactCompilerHintsPlugin,
    },
    rules: {
      ...pluginQuery.configs.recommended.rules,
      "react-compiler/no-manual-memoization": "warn",
    },
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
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
      "react-compiler/no-manual-memoization": "off",
    },
  },
  {
    files: ["src/components/ui/**/*.{ts,tsx}", "src/features/**/columns.tsx"],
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
  eslintPluginPrettierRecommended,
]);
