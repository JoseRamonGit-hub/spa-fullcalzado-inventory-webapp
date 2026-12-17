#!/usr/bin/env node
/**
 * Fast branch verification for local dev and coding agents (modeled on t3code's check:changed).
 * Usage: node scripts/check-changed.mjs [base-ref] [--compact] [--format] [--no-cache] [--timeout <sec>]
 */
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const CACHE_PATH = path.join(ROOT, "node_modules", ".cache", "check-changed", "last-pass.json");
const DEFAULT_TIMEOUT_SEC = 300;
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
const PRIMARY_DIAG_LINE = /(?:^|\s)(?:FAIL\b|×\s|✕\s|✗\s|✖\s|error\s+TS\d+:|^\s*\d+:\d+\s+error\b)/;
const FALLBACK_DIAG_LINE = /(?:^|\s)(?:Error:|AssertionError|SyntaxError|TypeError|ReferenceError|error:)/;
const FORMATTABLE_EXT = /\.(?:ts|tsx|js|mjs|cjs|json|css|md)$/;
const LINTABLE_EXT = /\.(?:ts|tsx|mjs)$/;
const TYPECHECK_EXT = /\.(?:ts|tsx)$/;
const TOOL_BINS = {
  prettier: path.join(ROOT, "node_modules", "prettier", "bin", "prettier.cjs"),
  eslint: path.join(ROOT, "node_modules", "eslint", "bin", "eslint.js"),
  tsc: path.join(ROOT, "node_modules", "typescript", "bin", "tsc"),
  knip: path.join(ROOT, "node_modules", "knip", "bin", "knip.js"),
  vitest: path.join(ROOT, "node_modules", "vitest", "vitest.mjs"),
};
const CONFIG_FILES = [
  "package.json",
  "eslint.config.js",
  "knip.jsonc",
  "tsconfig.json",
  "tsconfig.app.json",
  "tsconfig.node.json",
  "scripts/check-architecture.mjs",
  "scripts/eslint-plugin-repo.mjs",
];

function toPosix(filePath) {
  return filePath.replaceAll("\\", "/");
}

function git(args) {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

function resolveBaseRef(explicitRef) {
  if (explicitRef) {
    return git(["merge-base", "HEAD", explicitRef]) || explicitRef;
  }
  for (const candidate of ["origin/main", "main", "origin/master", "master"]) {
    const mergeBase = git(["merge-base", "HEAD", candidate]);
    if (mergeBase) return mergeBase;
  }
  return "HEAD";
}

function collectChangedFiles(baseRef) {
  const lists = [
    git(["-c", "core.quotepath=false", "diff", "--name-only", `${baseRef}...HEAD`]),
    git(["-c", "core.quotepath=false", "diff", "--name-only", "--cached"]),
    git(["-c", "core.quotepath=false", "diff", "--name-only"]),
    git(["-c", "core.quotepath=false", "ls-files", "--others", "--exclude-standard"]),
  ];
  const unique = new Set();
  for (const output of lists) {
    for (const line of output.split(/\r?\n/)) {
      const cleaned = toPosix(line.trim());
      if (cleaned) unique.add(cleaned);
    }
  }
  return [...unique].sort();
}

export function compactStepOutput(output, maxLines = 40) {
  const raw = output.trimEnd().split(/\r?\n/);
  let first = 0;
  while (first < raw.length && raw[first].trim() === "") first += 1;
  const lines = raw.slice(first);
  if (lines.length <= maxLines) return lines.join("\n");
  const stripped = lines.map((line) => line.replace(ANSI_ESCAPE, ""));
  let firstDiag = stripped.findIndex((line) => PRIMARY_DIAG_LINE.test(line));
  if (firstDiag < 0) firstDiag = stripped.findIndex((line) => FALLBACK_DIAG_LINE.test(line));
  if (firstDiag >= 0) {
    const start = Math.min(Math.max(0, firstDiag - 2), Math.max(0, lines.length - maxLines));
    const end = Math.min(lines.length, start + maxLines);
    const out = [];
    if (start > 0) out.push(`... (${start} earlier lines omitted)`);
    out.push(...lines.slice(start, end));
    if (end < lines.length) {
      out.push(`... (${lines.length - end} more lines omitted; rerun without --compact for full output)`);
    }
    return out.join("\n");
  }
  const head = Math.floor(maxLines / 2);
  const tail = maxLines - head;
  return [
    ...lines.slice(0, head),
    `... (${lines.length - maxLines} lines omitted; rerun without --compact for full output)`,
    ...lines.slice(lines.length - tail),
  ].join("\n");
}

function hashInputs(files) {
  const hash = createHash("sha256");
  const tracked = new Set([...files, ...CONFIG_FILES]);
  for (const rel of [...tracked].sort()) {
    const abs = path.join(ROOT, rel);
    hash.update(`${rel}\0`);
    if (existsSync(abs) && statSync(abs).isFile()) {
      hash.update(readFileSync(abs));
    } else {
      hash.update("deleted");
    }
    hash.update("\0");
  }
  return hash.digest("hex");
}

function runNodeScript(scriptPath, args, timeoutSec) {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, timeoutSec * 1000);

    child.stdout.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const elapsedSec = ((Date.now() - started) / 1000).toFixed(1);
      if (timedOut) {
        resolve({
          outcome: "TIMEOUT",
          output: `${output}\nTimed out after ${timeoutSec}s. Raise --timeout <sec> if needed.`,
          time: `${elapsedSec}s`,
        });
        return;
      }
      resolve({ outcome: code === 0 ? "pass" : "FAIL", output, time: `${elapsedSec}s` });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      const elapsedSec = ((Date.now() - started) / 1000).toFixed(1);
      resolve({ outcome: "FAIL", output: err.message, time: `${elapsedSec}s` });
    });
  });
}

async function runWithConcurrency(steps, concurrency) {
  const results = new Array(steps.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < steps.length) {
      const current = nextIndex++;
      const step = steps[current];
      const res = await step.run();
      results[current] = { name: step.name, ...res };
    }
  }
  const workerCount = Math.min(Math.max(1, concurrency), steps.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

function checkStaleDbArtifacts(changedFiles) {
  const migrations = changedFiles.filter(
    (file) => file.startsWith("supabase/migrations/") && file.endsWith(".sql") && existsSync(path.join(ROOT, file)),
  );
  if (migrations.length === 0) return null;

  const newestMigration = Math.max(...migrations.map((rel) => statSync(path.join(ROOT, rel)).mtimeMs));
  const stale = ["supabase/schema.sql", "src/types/supabase.ts"].filter((rel) => {
    const abs = path.join(ROOT, rel);
    return !existsSync(abs) || statSync(abs).mtimeMs + 2000 < newestMigration;
  });
  if (stale.length === 0) return null;

  return {
    name: "db artifacts",
    outcome: "FAIL",
    time: "0.0s",
    output: `Migrations changed without refreshing ${stale.join(" and ")}. Run \`npm run db:sync\`.`,
  };
}

function checkStaleRouteTree(changedFiles) {
  const routeFiles = changedFiles.filter(
    (file) => file.startsWith("src/routes/") && /\.(?:tsx?)$/.test(file) && !/\.test\.tsx?$/.test(file),
  );
  if (routeFiles.length === 0) return null;

  const routeTreeAbs = path.join(ROOT, "src/routeTree.gen.ts");
  if (!existsSync(routeTreeAbs)) {
    return {
      name: "route tree",
      outcome: "FAIL",
      time: "0.0s",
      output: "Missing src/routeTree.gen.ts. Run `npm run generate-routes`.",
    };
  }
  const routeTreeText = readFileSync(routeTreeAbs, "utf-8");
  const issues = [];
  for (const rel of routeFiles) {
    const importPath = `./${rel.slice("src/".length).replace(/\.tsx?$/, "")}`;
    const referenced = routeTreeText.includes(`'${importPath}'`) || routeTreeText.includes(`"${importPath}"`);
    const exists = existsSync(path.join(ROOT, rel));
    if (exists && !referenced) issues.push(`missing route import "${importPath}"`);
    if (!exists && referenced) issues.push(`stale deleted route import "${importPath}"`);
  }
  if (issues.length === 0) return null;

  return {
    name: "route tree",
    outcome: "FAIL",
    time: "0.0s",
    output: `src/routeTree.gen.ts is out of sync (${issues.join(", ")}). Run \`npm run generate-routes\`.`,
  };
}

function parseCliArgs(argv) {
  let compact = false;
  let format = false;
  let noCache = false;
  let timeoutSec = DEFAULT_TIMEOUT_SEC;
  let ref;

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--compact") compact = true;
    else if (arg === "--format") format = true;
    else if (arg === "--no-cache") noCache = true;
    else if (arg === "--timeout" && argv[index + 1]) {
      const parsed = Number(argv[++index]);
      if (Number.isFinite(parsed) && parsed > 0) timeoutSec = parsed;
    } else if (!arg.startsWith("--") && !ref) {
      ref = arg;
    }
  }
  return { compact, format, noCache, timeoutSec, ref };
}

async function main() {
  const { compact, format, noCache, timeoutSec, ref } = parseCliArgs(process.argv.slice(2));
  const baseRef = resolveBaseRef(ref);
  const changed = collectChangedFiles(baseRef);

  if (changed.length === 0) {
    console.log("check:changed summary\n  No changed files relative to base.");
    return;
  }

  const inputHash = hashInputs(changed);
  if (!noCache && !format && existsSync(CACHE_PATH)) {
    try {
      const cached = JSON.parse(readFileSync(CACHE_PATH, "utf-8"));
      if (cached.key === inputHash && Array.isArray(cached.summary)) {
        console.log(`${cached.summary.join("\n")}\n  cache: hit (unchanged inputs)`);
        return;
      }
    } catch {
      // Ignore corrupt cache and run fresh checks.
    }
  }

  const present = changed.filter((rel) => existsSync(path.join(ROOT, rel)));
  const formatFiles = present.filter(
    (rel) =>
      (rel.startsWith("src/") || rel.startsWith("scripts/")) &&
      rel !== "src/routeTree.gen.ts" &&
      rel !== "src/types/supabase.ts" &&
      FORMATTABLE_EXT.test(rel),
  );
  const lintConfigChanged = changed.some(
    (rel) => rel === "eslint.config.js" || rel === "scripts/eslint-plugin-repo.mjs",
  );
  const lintFiles = present.filter(
    (rel) =>
      (rel.startsWith("src/") || rel.startsWith("scripts/") || rel === "vite.config.ts") &&
      rel !== "src/routeTree.gen.ts" &&
      rel !== "src/types/supabase.ts" &&
      LINTABLE_EXT.test(rel),
  );
  const needsArch = changed.some(
    (rel) => rel.startsWith("src/") || rel.startsWith("scripts/") || rel === "scripts/check-architecture.mjs",
  );
  const needsTypes = changed.some(
    (rel) => TYPECHECK_EXT.test(rel) || rel === "package.json" || /^tsconfig.*\.json$/.test(rel),
  );
  const needsKnip = changed.some(
    (rel) =>
      rel.startsWith("src/") ||
      rel.startsWith("scripts/") ||
      rel === "package.json" ||
      rel === "knip.jsonc" ||
      rel === "vite.config.ts",
  );
  const testRelatedSources = present.filter(
    (rel) =>
      (rel.startsWith("src/") || rel.startsWith("scripts/")) &&
      rel !== "src/routeTree.gen.ts" &&
      rel !== "src/types/supabase.ts" &&
      LINTABLE_EXT.test(rel),
  );

  const results = [];

  if (format && formatFiles.length > 0) {
    const res = await runNodeScript(TOOL_BINS.prettier, ["--write", ...formatFiles], timeoutSec);
    results.push({ name: `format --write (${formatFiles.length} files)`, ...res });
  }

  const steps = [];
  if (!format && formatFiles.length > 0) {
    steps.push({
      name: `format (${formatFiles.length} files)`,
      run: () => runNodeScript(TOOL_BINS.prettier, ["--check", ...formatFiles], timeoutSec),
    });
  }
  if (lintConfigChanged || lintFiles.length > 0) {
    const targets = lintConfigChanged ? ["."] : lintFiles;
    steps.push({
      name: lintConfigChanged ? "eslint (all)" : `eslint (${lintFiles.length} files)`,
      run: () =>
        runNodeScript(
          TOOL_BINS.eslint,
          ["--cache", "--cache-location", "node_modules/.cache/eslint/", ...targets],
          timeoutSec,
        ),
    });
  }
  if (needsArch) {
    steps.push({
      name: "architecture",
      run: () => runNodeScript(path.join(ROOT, "scripts", "check-architecture.mjs"), [], timeoutSec),
    });
  }
  if (needsTypes) {
    steps.push({
      name: "typecheck",
      run: () => runNodeScript(TOOL_BINS.tsc, ["-b"], timeoutSec),
    });
  }
  if (needsKnip) {
    steps.push({
      name: "knip",
      run: () => runNodeScript(TOOL_BINS.knip, ["--no-config-hints"], timeoutSec),
    });
  }
  if (testRelatedSources.length > 0) {
    steps.push({
      name: `test related (${testRelatedSources.length} files)`,
      serial: true,
      run: () =>
        runNodeScript(TOOL_BINS.vitest, ["related", "--run", "--passWithNoTests", ...testRelatedSources], timeoutSec),
    });
  }

  const dbCheck = checkStaleDbArtifacts(changed);
  if (dbCheck) results.push(dbCheck);

  const routeCheck = checkStaleRouteTree(changed);
  if (routeCheck) results.push(routeCheck);

  const parallelSteps = steps.filter((step) => !step.serial);
  const serialSteps = steps.filter((step) => step.serial);
  const concurrency = Math.max(1, Math.min(3, Math.floor(os.availableParallelism() / 2)));
  results.push(...(await runWithConcurrency(parallelSteps, concurrency)));
  for (const step of serialSteps) {
    const res = await step.run();
    results.push({ name: step.name, ...res });
  }

  for (const res of results) {
    if (res.outcome !== "pass") {
      console.error(`\n=== ${res.outcome}: ${res.name} (${res.time}) ===`);
      console.error(compact ? compactStepOutput(res.output) : res.output.trimEnd());
    } else if (!compact && res.output.trim()) {
      console.log(`\n=== pass: ${res.name} (${res.time}) ===`);
      console.log(res.output.trimEnd());
    }
  }

  const summary = ["check:changed summary"];
  for (const res of results) {
    summary.push(`  ${res.outcome}  ${res.name}  ${res.time}`);
  }
  summary.push("  CI also runs: full vitest suite, vite build, supabase test db (if DB files changed)");
  console.log(`\n${summary.join("\n")}`);

  if (results.some((res) => res.outcome !== "pass")) {
    process.exitCode = 1;
    return;
  }

  const afterHash = hashInputs(collectChangedFiles(baseRef));
  if (afterHash === inputHash) {
    mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
    const temp = `${CACHE_PATH}.${process.pid}`;
    writeFileSync(temp, JSON.stringify({ key: inputHash, summary }, null, 2));
    renameSync(temp, CACHE_PATH);
    console.log("  cache: updated");
  }
}

if (import.meta.main) {
  await main();
}
