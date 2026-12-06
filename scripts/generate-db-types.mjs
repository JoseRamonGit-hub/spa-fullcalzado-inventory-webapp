import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");
const outputPath = path.join(repoRoot, "src/types/supabase.ts");

const typesOutput = execSync("npx supabase gen types typescript --local", {
  cwd: repoRoot,
  encoding: "utf-8",
  stdio: ["ignore", "pipe", "inherit"],
});

if (!typesOutput.includes("export type Database")) {
  throw new Error(
    "Unexpected output from `npx supabase gen types typescript --local`: missing `export type Database`.",
  );
}

writeFileSync(outputPath, typesOutput, "utf-8");

execSync("npx prettier --write src/types/supabase.ts", {
  cwd: repoRoot,
  stdio: "inherit",
});
