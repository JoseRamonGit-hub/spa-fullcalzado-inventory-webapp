import { defineConfig } from "vitest/config";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import babel from "@rolldown/plugin-babel";

export default defineConfig({
  server: {
    allowedHosts: ["promotion-instructional-forever-kidney.trycloudflare.com"],
  },
  plugins: [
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
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
  },
});
