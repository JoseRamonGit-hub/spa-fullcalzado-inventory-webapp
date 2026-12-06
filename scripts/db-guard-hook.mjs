#!/usr/bin/env node
/**
 * Database guard hook for Claude Code and Codex (PostToolUse + Stop).
 *
 * - PostToolUse: warns immediately if an agent manually edits auto-generated
 *   `supabase/schema.sql` or `src/types/supabase.ts`, and reminds about
 *   `npm run db:sync` when creating/editing `supabase/migrations/`.
 * - Stop: checks `git status` and file timestamps to remind the agent if a
 *   migration was added/edited without refreshing `supabase/schema.sql` and
 *   `src/types/supabase.ts` via `npm run db:sync`.
 *
 * Contract: never break a turn; always exit 0.
 */

import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import path from "node:path";

const AUTO_GENERATED_DB_FILES = new Set(["supabase/schema.sql", "src/types/supabase.ts"]);
const MTIME_TOLERANCE_MS = 2000;

async function readStdin() {
  if (process.stdin.isTTY) return "";
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf-8");
}

function normalizeWindowsDrive(filePath) {
  return process.platform === "win32" ? filePath.replace(/^[A-Z]:/, (drive) => drive.toLowerCase()) : filePath;
}

function normalizeRelPath(rawPath, cwd) {
  if (!rawPath || typeof rawPath !== "string") return null;
  const normRaw = normalizeWindowsDrive(rawPath);
  const normCwd = normalizeWindowsDrive(cwd);
  const resolved = path.isAbsolute(normRaw) ? path.relative(normCwd, normRaw) : normRaw;
  return resolved.replaceAll("\\", "/").replace(/^\.\//, "");
}

function parsePorcelainPath(line) {
  let filePath = line.slice(3).trim();
  if (filePath.includes(" -> ")) {
    filePath = filePath.split(" -> ").at(-1).trim();
  }
  if (filePath.startsWith('"') && filePath.endsWith('"')) {
    filePath = filePath.slice(1, -1);
  }
  return filePath.replaceAll("\\", "/");
}

function extractTouchedPaths(event, cwd) {
  const input = event?.tool_input;
  if (!input || typeof input !== "object") return [];

  const found = new Set();
  for (const key of ["file_path", "path", "target_file"]) {
    const rel = normalizeRelPath(input[key], cwd);
    if (rel) found.add(rel);
  }
  if (Array.isArray(input.paths)) {
    for (const p of input.paths) {
      const rel = normalizeRelPath(p, cwd);
      if (rel) found.add(rel);
    }
  }
  // Codex apply_patch passes patch text in input.patch or input.input
  for (const key of ["patch", "input"]) {
    if (typeof input[key] !== "string") continue;
    for (const match of input[key].matchAll(/^\*\*\* (?:Add|Update|Delete) File:\s*(.+)$/gm)) {
      const rel = normalizeRelPath(match[1].trim(), cwd);
      if (rel) found.add(rel);
    }
  }
  return [...found];
}

function emitContext(eventName, message) {
  const payload = {
    hookSpecificOutput: {
      hookEventName: eventName,
      additionalContext: message,
    },
  };
  process.stdout.write(JSON.stringify(payload));
}

function handlePostToolUse(event, cwd) {
  const touched = extractTouchedPaths(event, cwd);
  if (touched.length === 0) return;

  const editedGenerated = touched.filter((p) => AUTO_GENERATED_DB_FILES.has(p));
  if (editedGenerated.length > 0) {
    emitContext(
      "PostToolUse",
      `${editedGenerated.join(" and ")} is auto-generated from local Postgres. Do NOT edit it manually: revert manual edits, write a migration under supabase/migrations/, and run \`npm run db:sync\`.`,
    );
    return;
  }

  if (touched.some((p) => p.startsWith("supabase/migrations/") && p.endsWith(".sql"))) {
    emitContext(
      "PostToolUse",
      "Migration touched. Before finishing, run `npm run db:sync` to reset the local DB, regenerate `supabase/schema.sql` and `src/types/supabase.ts`, and run `npm run test:db`.",
    );
  }
}

function handleStop(event, cwd) {
  if (event?.stop_hook_active === true) return;

  let statusOutput = "";
  try {
    statusOutput = execFileSync("git", ["status", "--porcelain", "--", "supabase/migrations"], {
      cwd,
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return;
  }

  const changedMigrations = statusOutput
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean)
    .map(parsePorcelainPath)
    .filter((p) => p.startsWith("supabase/migrations/") && p.endsWith(".sql"));

  if (changedMigrations.length === 0) return;

  let newestMigrationMs = 0;
  for (const rel of changedMigrations) {
    const abs = path.join(cwd, rel);
    if (existsSync(abs)) {
      newestMigrationMs = Math.max(newestMigrationMs, statSync(abs).mtimeMs);
    }
  }
  if (newestMigrationMs === 0) return;

  const staleOutputs = [];
  for (const rel of AUTO_GENERATED_DB_FILES) {
    const abs = path.join(cwd, rel);
    const mtimeMs = existsSync(abs) ? statSync(abs).mtimeMs : 0;
    if (mtimeMs + MTIME_TOLERANCE_MS < newestMigrationMs) {
      staleOutputs.push(rel);
    }
  }

  if (staleOutputs.length > 0) {
    emitContext(
      "Stop",
      `Database migrations were modified without refreshing ${staleOutputs.map((f) => `\`${f}\``).join(" and ")}. Run \`npm run db:sync\` to apply migrations locally, regenerate schema/types, and verify with \`npm run test:db\`.`,
    );
  }
}

async function main() {
  const raw = await readStdin();
  if (!raw.trim()) return;

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return;
  }

  const cwd = event?.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  if (event?.hook_event_name === "Stop") {
    handleStop(event, cwd);
  } else {
    handlePostToolUse(event, cwd);
  }
}

main()
  .catch(() => {})
  .finally(() => process.exit(0));
