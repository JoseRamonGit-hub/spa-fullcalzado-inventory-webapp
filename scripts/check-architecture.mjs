import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "src");
const SCRIPTS_DIR = path.join(ROOT, "scripts");

const MAX_SOURCE_FILE_LINES = 500;
const MAX_TEST_FILE_LINES = 750;
const MAX_FEATURE_DIRECTORY_SOURCE_FILES = 12;

const KEBAB_SEGMENT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KEBAB_FILE = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.test)?\.[a-z0-9]+$/;
const VAGUE_FEATURE_FILENAMES = new Set([
  "util",
  "utils",
  "helper",
  "helpers",
  "misc",
  "common",
  "stuff",
  "temp",
  "data",
]);
const ROUTE_FILE_PATTERN =
  /^(?:__root|_[a-z0-9]+(?:-[a-z0-9]+)*|(?:[a-z0-9]+(?:-[a-z0-9]+)*_?\.)*(?:\$[a-zA-Z0-9]+|[a-z0-9]+(?:-[a-z0-9]+)*))\.tsx?$/;

const LINE_LIMIT_EXEMPT_PREFIXES = ["src/components/ui/"];
const LINE_LIMIT_EXEMPT_FILES = new Set(["src/types/supabase.ts", "src/routeTree.gen.ts"]);

function toPosix(filePath) {
  return filePath.replaceAll("\\", "/");
}

function toKebabSuggestion(value) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .replace(/_/g, "-")
    .toLowerCase();
}

function reportError(relPath, line, message) {
  const location = line ? `${relPath}:${line}` : relPath;
  console.error(`${location} ${message}`);
  process.exitCode = 1;
}

function reportNode(file, node, message) {
  const relPath = toPosix(path.relative(ROOT, file.fileName));
  const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
  reportError(relPath, line + 1, message);
}

function isRoutePageSubpath(subPath) {
  const clean = subPath.replace(/\.(?:tsx?)$/, "");
  return clean === "page" || clean.endsWith("-page") || clean === "login/page";
}

function checkFilesystemConventions() {
  const featureDirSourceCounts = new Map();

  function walk(dir) {
    if (!existsSync(dir)) return;
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      const rel = toPosix(path.relative(ROOT, full));

      if (entry.isDirectory()) {
        const isRouteLayoutDir = rel.startsWith("src/routes/") && /^_[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.name);
        if (!isRouteLayoutDir && !KEBAB_SEGMENT.test(entry.name)) {
          reportError(rel, null, `Directory names must use kebab-case (expected "${toKebabSuggestion(entry.name)}").`);
        }
        walk(full);
        continue;
      }

      if (rel === "src/routeTree.gen.ts") continue;

      if (rel.startsWith("src/routes/")) {
        if (!ROUTE_FILE_PATTERN.test(entry.name)) {
          reportError(rel, null, "Route files must use kebab-case with TanStack Router route conventions only.");
        }
      } else if (!KEBAB_FILE.test(entry.name)) {
        const match = entry.name.match(/^(.+?)(\.test)?(\.[a-z0-9]+)$/i);
        const suggested = match
          ? `${toKebabSuggestion(match[1])}${match[2] ?? ""}${match[3].toLowerCase()}`
          : toKebabSuggestion(entry.name);
        reportError(rel, null, `File names must use kebab-case (expected "${suggested}").`);
      }

      if (rel.startsWith("src/features/") && /\.(?:tsx?)$/.test(entry.name)) {
        const isTest = /\.test\.tsx?$/.test(entry.name);
        const stem = entry.name.replace(/(?:\.test)?\.tsx?$/, "");
        if (VAGUE_FEATURE_FILENAMES.has(stem)) {
          reportError(
            rel,
            null,
            `Avoid vague file name "${entry.name}". Use a descriptive kebab-case name that states its exact responsibility.`,
          );
        }
        if (!isTest) {
          const dirRel = toPosix(path.relative(ROOT, dir));
          featureDirSourceCounts.set(dirRel, (featureDirSourceCounts.get(dirRel) ?? 0) + 1);
        }
      }
    }
  }

  walk(SRC_DIR);
  walk(SCRIPTS_DIR);

  for (const [dirRel, count] of featureDirSourceCounts) {
    if (count > MAX_FEATURE_DIRECTORY_SOURCE_FILES) {
      reportError(
        dirRel,
        null,
        `Directory has ${count} non-test source files (max ${MAX_FEATURE_DIRECTORY_SOURCE_FILES}). Group cohesive sub-flows into vertical slice folders instead of accumulating files in a flat directory.`,
      );
    }
  }
}

checkFilesystemConventions();

const configPath = "tsconfig.app.json";
const { config, error } = ts.readConfigFile(configPath, ts.sys.readFile);
if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, "\n"));
const { fileNames, options } = ts.parseJsonConfigFileContent(config, ts.sys, ROOT);
const program = ts.createProgram(fileNames, options);
const checker = program.getTypeChecker();

for (const name of fileNames) {
  const file = program.getSourceFile(name);
  if (!file) continue;

  const rel = toPosix(path.relative(ROOT, name));
  const isTest = /\.test\.tsx?$/.test(rel);
  const ownFeature = rel.match(/^src\/features\/([^/]+)\//)?.[1] ?? null;
  const ownModal = rel.match(/^src\/components\/modals\/([^/]+)\//)?.[1] ?? null;
  const isFeatureBarrel = /^src\/features\/[^/]+\/index\.ts$/.test(rel);

  if (!LINE_LIMIT_EXEMPT_FILES.has(rel) && !LINE_LIMIT_EXEMPT_PREFIXES.some((prefix) => rel.startsWith(prefix))) {
    const lineCount = file.getLineAndCharacterOfPosition(file.getEnd()).line + 1;
    const limit = isTest ? MAX_TEST_FILE_LINES : MAX_SOURCE_FILE_LINES;
    if (lineCount > limit) {
      reportError(
        rel,
        null,
        `File has ${lineCount} lines (max ${limit} for ${isTest ? "test" : "source"} files). Split cohesive responsibilities into descriptive kebab-case modules.`,
      );
    }
  }

  if (isTest) {
    const stem = name.replace(/\.test\.tsx?$/, "");
    const hasSibling = [".ts", ".tsx"].some((ext) => existsSync(stem + ext));
    const importsSibling = file.statements.some((node) => {
      if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) return false;
      const resolved = ts.resolveModuleName(node.moduleSpecifier.text, name, options, ts.sys).resolvedModule;
      return resolved && path.dirname(resolved.resolvedFileName) === path.dirname(name);
    });
    if (!hasSibling && !importsSibling) reportNode(file, file, "Colocate the test with its subject.");
  }

  function resolveTargetRel(specifier) {
    const resolved = ts.resolveModuleName(specifier, name, options, ts.sys).resolvedModule;
    if (resolved && !resolved.isExternalLibraryImport) {
      return toPosix(path.relative(ROOT, resolved.resolvedFileName));
    }
    if (specifier.startsWith("@/")) return `src/${specifier.slice(2)}`;
    if (specifier.startsWith(".")) return toPosix(path.relative(ROOT, path.resolve(path.dirname(name), specifier)));
    return null;
  }

  function checkModuleSpecifier(node, specifier) {
    const targetRel = resolveTargetRel(specifier);
    if (!targetRel) return;

    const featureMatch = targetRel.match(/^src\/features\/([^/]+)\/(.+)$/);
    if (featureMatch) {
      const [, targetFeature, rawSubPath] = featureMatch;
      const cleanSubPath = rawSubPath.replace(/\.(?:tsx?)$/, "");

      if (targetFeature === ownFeature && !isFeatureBarrel && !isTest && cleanSubPath === "index") {
        reportNode(
          file,
          node,
          `Do not import your own feature barrel ("${specifier}") from inside src/features/${ownFeature}; import the internal module directly to avoid circular dependencies.`,
        );
      }

      if (targetFeature !== ownFeature && cleanSubPath !== "index") {
        const allowRoutePage = isRoutePageSubpath(cleanSubPath) && (rel.startsWith("src/routes/") || isTest);
        const allowTestSetupStore = rel === "src/test-setup.ts" && cleanSubPath.startsWith("store/");
        if (!allowRoutePage && !allowTestSetupStore) {
          reportNode(
            file,
            node,
            `Import from "@/features/${targetFeature}" (the feature's public index.ts seam) instead of deep path "${specifier}".`,
          );
        }
      }
    }

    if (isFeatureBarrel && featureMatch && featureMatch[1] === ownFeature) {
      if (isRoutePageSubpath(featureMatch[2])) {
        reportNode(
          file,
          node,
          `Do not re-export route page "${specifier}" from feature index.ts; routes must import page entrypoints directly to preserve code splitting.`,
        );
      }
    }

    const modalMatch = targetRel.match(/^src\/components\/modals\/([^/]+)\/(.+)$/);
    if (modalMatch) {
      const [, targetModal] = modalMatch;
      if (targetModal !== "shared" && targetModal !== "store" && targetModal !== ownModal) {
        reportNode(
          file,
          node,
          `Do not import modal internals from "${specifier}". Export shared code from its owning feature or src/components/modals/shared.`,
        );
      }
    }
  }

  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      if (ts.isStringLiteral(node.moduleSpecifier)) {
        checkModuleSpecifier(node.moduleSpecifier, node.moduleSpecifier.text);
      }
    } else if (ts.isCallExpression(node)) {
      const exprText = node.expression.getText(file);
      if (
        (exprText === "vi.mock" || exprText === "vi.doMock" || exprText === "vi.importActual") &&
        node.arguments.length > 0 &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        checkModuleSpecifier(node.arguments[0], node.arguments[0].text);
      }
    }

    if (
      rel.startsWith("src/routes/") &&
      ts.isPropertyAssignment(node) &&
      node.name.getText(file).replace(/['"]/g, "") === "validateSearch"
    ) {
      const validator = checker.getTypeAtLocation(node.initializer);
      if (!validator.getProperty("_zod")) reportNode(file, node, "Use a Zod schema for route search parameters.");
    }

    ts.forEachChild(node, visit);
  }

  visit(file);
}
