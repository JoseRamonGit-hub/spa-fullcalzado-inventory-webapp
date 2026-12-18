import { defineConfig } from "vitest/config";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import { readdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "path";
import babel from "@rolldown/plugin-babel";

const isTest = Boolean(process.env.VITEST);

const BROWSER_STORAGE_TS_TESTS = [
  "src/features/auth/refresh-access.test.ts",
  "src/features/business/store/use-business-store.test.ts",
];

const MODULE_MOCK_PATTERN = /\bvi\.(?:mock|doMock)\s*\(/;

function collectDomTestsByIsolation() {
  const root = import.meta.dirname;
  const domFiles: string[] = [...BROWSER_STORAGE_TS_TESTS];

  function walk(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.endsWith(".test.tsx")) {
        domFiles.push(path.relative(root, full).replaceAll("\\", "/"));
      }
    }
  }

  walk(path.join(root, "src"));

  const shared: string[] = [];
  const isolated: string[] = [];
  for (const rel of domFiles) {
    const source = readFileSync(path.join(root, rel), "utf-8");
    if (MODULE_MOCK_PATTERN.test(source)) {
      isolated.push(rel);
    } else {
      shared.push(rel);
    }
  }
  return { shared, isolated };
}

const domProjects = (() => {
  const { shared, isolated } = collectDomTestsByIsolation();
  return [
    ...(shared.length > 0
      ? [
          {
            extends: true as const,
            test: {
              name: "dom",
              environment: "happy-dom" as const,
              isolate: false,
              setupFiles: ["./src/test-setup-node.ts", "./src/test-setup.ts"],
              include: shared,
            },
          },
        ]
      : []),
    ...(isolated.length > 0
      ? [
          {
            extends: true as const,
            test: {
              name: "dom-isolated",
              environment: "happy-dom" as const,
              isolate: true,
              setupFiles: ["./src/test-setup-node.ts", "./src/test-setup.ts"],
              include: isolated,
            },
          },
        ]
      : []),
  ];
})();

export default defineConfig({
  server: {
    allowedHosts: ["promotion-instructional-forever-kidney.trycloudflare.com"],
  },
  plugins: isTest
    ? []
    : [
        tanstackRouter({
          target: "react",
          autoCodeSplitting: true,
        }),
        react(),
        babel({ presets: [reactCompilerPreset()] }),
        tailwindcss(),
      ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "vendor-react", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30 },
            { name: "vendor-supabase", test: /node_modules[\\/]@supabase[\\/]/, priority: 25 },
            {
              name: "vendor-tanstack",
              test: /node_modules[\\/]@tanstack[\\/](react-router|router-core|router-utils|history|react-query|query-core|react-store|store|pacer-lite)[\\/]/,
              priority: 20,
            },
            { name: "vendor-radix", test: /node_modules[\\/](radix-ui|@radix-ui)[\\/]/, priority: 15 },
            { name: "vendor-zod", test: /node_modules[\\/]zod[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
  test: {
    globals: true,
    css: false,
    pool: "threads",
    maxWorkers: Math.min(4, Math.max(2, Math.floor(os.availableParallelism() / 2))),
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          isolate: false,
          setupFiles: ["./src/test-setup-node.ts"],
          include: ["src/**/*.test.ts", "scripts/**/*.test.mjs"],
          exclude: BROWSER_STORAGE_TS_TESTS,
        },
      },
      ...domProjects,
    ],
  },
});
