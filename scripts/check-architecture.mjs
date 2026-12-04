import { existsSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const configPath = "tsconfig.app.json";
const { config, error } = ts.readConfigFile(configPath, ts.sys.readFile);
if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, "\n"));
const { fileNames, options } = ts.parseJsonConfigFileContent(config, ts.sys, process.cwd());
const program = ts.createProgram(fileNames, options);
const checker = program.getTypeChecker();

function report(file, node, message) {
  const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
  console.error(`${path.relative(process.cwd(), file.fileName)}:${line + 1} ${message}`);
  process.exitCode = 1;
}

for (const name of fileNames) {
  const file = program.getSourceFile(name);
  if (!file) continue;
  if (/\.test\.tsx?$/.test(name)) {
    const stem = name.replace(/\.test\.tsx?$/, "");
    const hasSibling = [".ts", ".tsx"].some((ext) => existsSync(stem + ext));
    const importsSibling = file.statements.some((node) => {
      if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) return false;
      const resolved = ts.resolveModuleName(node.moduleSpecifier.text, name, options, ts.sys).resolvedModule;
      return resolved && path.dirname(resolved.resolvedFileName) === path.dirname(name);
    });
    if (!hasSibling && !importsSibling) report(file, file, "Colocate the test with its subject.");
  }
  if (!name.replaceAll("\\", "/").includes("/src/routes/")) continue;
  function visit(node) {
    if (ts.isPropertyAssignment(node) && node.name.getText(file).replace(/['"]/g, "") === "validateSearch") {
      const validator = checker.getTypeAtLocation(node.initializer);
      if (!validator.getProperty("_zod")) report(file, node, "Use a Zod schema for route search parameters.");
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
}
