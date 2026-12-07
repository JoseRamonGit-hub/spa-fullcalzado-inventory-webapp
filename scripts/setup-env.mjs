// Extracts local Supabase publishable key into .env.development.
// API URL is derived at runtime from window.location.hostname (see src/lib/supabase.ts).
import { execSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");
const envPath = path.join(repoRoot, ".env.development");
const configPath = path.join(repoRoot, "supabase/config.toml");
const force = process.argv.includes("--force");

const stripQuotes = (value) => value.trim().replace(/^["']|["']$/g, "");

const extractEnvValue = (content, key) => {
  const match = content.match(new RegExp(`^${key}=(.+)$`, "m"));
  return match ? stripQuotes(match[1]) : "";
};

const existingContent = existsSync(envPath) ? readFileSync(envPath, "utf-8") : "";
const hasValidKey = extractEnvValue(existingContent, "VITE_SUPABASE_ANON_KEY").length > 0;
const configNewer =
  existsSync(envPath) && existsSync(configPath) && statSync(configPath).mtimeMs > statSync(envPath).mtimeMs;

if (!force && hasValidKey && !configNewer) {
  process.exit(0);
}

try {
  const output = execSync("npx --no-install supabase status -o env", {
    cwd: repoRoot,
    encoding: "utf-8",
    timeout: 15_000,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const key = extractEnvValue(output, "PUBLISHABLE_KEY");
  if (key) {
    const line = `VITE_SUPABASE_ANON_KEY="${key}"`;
    const nextContent = /^VITE_SUPABASE_ANON_KEY=.*$/m.test(existingContent)
      ? existingContent.replace(/^VITE_SUPABASE_ANON_KEY=.*$/m, line)
      : existingContent.trimEnd()
        ? `${existingContent.trimEnd()}\n${line}\n`
        : `${line}\n`;
    writeFileSync(envPath, nextContent, "utf-8");
  }
} catch {
  if (!hasValidKey) {
    console.warn(
      "[setup-env] Local Supabase is not running; .env.development was not updated. Run `npm run supabase:env` once Supabase is up.",
    );
  }
}
