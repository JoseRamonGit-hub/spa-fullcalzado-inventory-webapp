import { describe, expect, it } from "vitest";
import { Linter } from "eslint";
import tseslint from "typescript-eslint";
import repoPlugin from "./eslint-plugin-repo.mjs";

function lintRule(ruleName, code, filename = "src/example.tsx") {
  const linter = new Linter({ configType: "flat" });
  return linter
    .verify(
      code,
      [
        {
          files: ["**/*.{ts,tsx,mjs}"],
          languageOptions: {
            parser: tseslint.parser,
            parserOptions: { ecmaFeatures: { jsx: true } },
          },
          plugins: { repo: repoPlugin },
          rules: { [`repo/${ruleName}`]: "error" },
        },
      ],
      filename,
    )
    .filter((message) => message.ruleId === `repo/${ruleName}`);
}

describe("eslint-plugin-repo", () => {
  it("flags manual React memoization APIs", () => {
    expect(lintRule("no-manual-memoization", "const x = useMemo(() => 1, []);")).toHaveLength(1);
    expect(lintRule("no-manual-memoization", "const f = React.useCallback(() => {}, []);")).toHaveLength(1);
    expect(lintRule("no-manual-memoization", "const x = computeValue();")).toHaveLength(0);
  });

  it("requires a reason on eslint-disable and @ts-* suppressions", () => {
    expect(
      lintRule("require-suppression-reason", "// eslint-disable-next-line no-console\nconsole.log(1);"),
    ).toHaveLength(1);
    expect(
      lintRule(
        "require-suppression-reason",
        "// eslint-disable-next-line no-console -- CLI entry output\nconsole.log(1);",
      ),
    ).toHaveLength(0);
    expect(lintRule("require-suppression-reason", "// @ts-expect-error\nconst x: number = 'a';")).toHaveLength(1);
    expect(
      lintRule(
        "require-suppression-reason",
        "// @ts-expect-error third-party type omits field\nconst x: number = 'a';",
      ),
    ).toHaveLength(0);
  });

  it("flags low-value comments and allows concise why comments", () => {
    expect(lintRule("no-low-value-comments", "// --- helpers ---\nexport const x = 1;")).toHaveLength(1);
    expect(lintRule("no-low-value-comments", "// Arrange\nconst a = 1;")).toHaveLength(1);
    expect(lintRule("no-low-value-comments", "// TODO fix this later\nexport const x = 1;")).toHaveLength(1);
    expect(lintRule("no-low-value-comments", "// TODO #42 handle batch retry\nexport const x = 1;")).toHaveLength(0);
    expect(lintRule("no-low-value-comments", "// 1\n// 2\n// 3\n// 4\n// 5\nexport const x = 1;")).toHaveLength(1);
    expect(
      lintRule("no-low-value-comments", "// Keeps order deterministic across timezones.\nexport const x = 1;"),
    ).toHaveLength(0);
  });

  it("flags raw Tailwind palette and arbitrary hex colors", () => {
    expect(lintRule("no-raw-colors", 'const cls = "hover:bg-red-400/10";')).toHaveLength(1);
    expect(lintRule("no-raw-colors", 'const cls = "text-[#ff0000]";')).toHaveLength(1);
    expect(lintRule("no-raw-colors", 'const cls = "bg-destructive/10 text-success";')).toHaveLength(0);
  });

  it("flags Sparkles imports from lucide-react", () => {
    expect(lintRule("no-sparkles-icon", 'import { Sparkles } from "lucide-react";')).toHaveLength(1);
    expect(lintRule("no-sparkles-icon", 'import { Check } from "lucide-react";')).toHaveLength(0);
  });

  it("flags real-time sleeps and unreasoned skips/only/timeouts in tests", () => {
    expect(
      lintRule("no-real-time-wait-in-tests", "await new Promise((r) => setTimeout(r, 50));", "src/a.test.ts"),
    ).toHaveLength(1);
    expect(lintRule("no-test-timeout-or-unreasoned-skip", 'it.only("x", () => {});', "src/a.test.ts")).toHaveLength(1);
    expect(lintRule("no-test-timeout-or-unreasoned-skip", 'it.skip("x", () => {});', "src/a.test.ts")).toHaveLength(1);
    expect(
      lintRule(
        "no-test-timeout-or-unreasoned-skip",
        '// quarantine: #99 flaky\nit.skip("x", () => {});',
        "src/a.test.ts",
      ),
    ).toHaveLength(0);
    expect(lintRule("no-test-timeout-or-unreasoned-skip", 'it("x", () => {}, 10000);', "src/a.test.ts")).toHaveLength(
      1,
    );
    expect(
      lintRule("no-service-module-mock", 'vi.mock("@/services/cashea-service", () => ({}));', "src/a.test.tsx"),
    ).toHaveLength(1);
    expect(
      lintRule(
        "no-service-module-mock",
        'vi.spyOn(casheaService, "getOrders").mockResolvedValue([]);',
        "src/a.test.tsx",
      ),
    ).toHaveLength(0);
    expect(
      lintRule("no-vitest-wait-for-in-dom-tests", "await vi.waitFor(() => expect(true).toBe(true));", "src/a.test.tsx"),
    ).toHaveLength(1);
  });
});
