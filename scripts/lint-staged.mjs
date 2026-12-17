#!/usr/bin/env node
/**
 * Runs Prettier + ESLint only on staged files, plus check-architecture when src/ or scripts/ is touched.
 * Invoked by `.githooks/pre-commit` (activated via `npm run hooks:install`).
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const TOOL_BINS = {
  prettier: path.join(ROOT, "node_modules", "prettier", "bin", "prettier.cjs"),
  eslint: path.join(ROOT, "node_modules", "eslint", "bin", "eslint.js"),
};

function runNode(scriptPath, args) {
  execFileSync(process.execPath, [scriptPath, ...args], {
    cwd: ROOT,
    stdio: "inherit",
  });
}

const stagedRaw = execFileSync(
  "git",
  ["-c", "core.quotepath=false", "diff", "--cached", "--name-only", "--diff-filter=ACMR"],
  { cwd: ROOT, encoding: "utf-8" },
).trim();

const staged = stagedRaw
  .split(/\r?\n/)
  .map((line) => line.trim().replaceAll("\\", "/"))
  .filter((rel) => rel && existsSync(path.join(ROOT, rel)));

if (staged.length === 0) process.exit(0);

const formatTargets = staged.filter(
  (rel) =>
    (rel.startsWith("src/") || rel.startsWith("scripts/")) &&
    rel !== "src/routeTree.gen.ts" &&
    rel !== "src/types/supabase.ts" &&
    /\.(?:ts|tsx|js|mjs|cjs|json|css|md)$/.test(rel),
);

if (formatTargets.length > 0) {
  runNode(TOOL_BINS.prettier, ["--write", ...formatTargets]);
  execFileSync("git", ["add", ...formatTargets], { cwd: ROOT, stdio: "inherit" });
}

const lintConfigStaged = staged.some((rel) => rel === "eslint.config.js" || rel === "scripts/eslint-plugin-repo.mjs");
const lintTargets = staged.filter(
  (rel) =>
    (rel.startsWith("src/") || rel.startsWith("scripts/") || rel === "vite.config.ts") &&
    rel !== "src/routeTree.gen.ts" &&
    rel !== "src/types/supabase.ts" &&
    /\.(?:ts|tsx|mjs)$/.test(rel),
);

if (lintConfigStaged) {
  runNode(TOOL_BINS.eslint, ["--cache", "--cache-location", "node_modules/.cache/eslint/", "."]);
} else if (lintTargets.length > 0) {
  runNode(TOOL_BINS.eslint, ["--cache", "--cache-location", "node_modules/.cache/eslint/", ...lintTargets]);
}

if (staged.some((rel) => rel.startsWith("src/") || rel.startsWith("scripts/"))) {
  runNode(path.join(ROOT, "scripts", "check-architecture.mjs"), []);
}
