const MANUAL_MEMO_APIS = new Set(["useMemo", "useCallback", "memo"]);

const DIRECTIVE_PATTERN = /^\s*\*?\s*(?:eslint-(?:disable|enable)|@ts-(?:expect-error|ignore|nocheck))/u;
const ESLINT_DISABLE_PATTERN = /^\s*\*?\s*eslint-disable(?:-next-line|-line)?\b(.*)$/su;
const TS_DIRECTIVE_PATTERN = /^\s*\*?\s*@ts-(?:expect-error|ignore|nocheck)(?![\w-])(.*)$/su;
const EMPTY_COMMENT_PATTERN = /^[\s*]*$/u;

const TS_FILE_PATTERN = /\.[cm]?tsx?$/u;
const LOW_VALUE_DIRECTIVE_PATTERN =
  /^\s*(?:eslint-|@ts-|prettier-ignore|biome-ignore|c8 |istanbul |v8 |#(?:end)?region)/u;
const DIVIDER_LINE_PATTERN = /^(?:[-=*#~_/+]{3,}.*|.*[-=*#~_]{3,})$/u;
const TEST_STEP_PATTERN = /^(?:arrange|act|assert|given|when|then)\s*[:.]?$/iu;
const TASK_MARKER_PATTERN = /\b(?:TODO|FIXME|XXX|HACK)\b/u;
const TASK_LINK_PATTERN = /#\d+|https?:\/\//u;
const LICENSE_PATTERN = /^!|@license|\bcopyright\b|\bSPDX-License-Identifier\b/iu;
const JSDOC_TYPE_PATTERN = /^@(?:param|returns?|type|typedef)\s+\{/u;
const EMPTY_JSDOC_TAG_PATTERN = /^@(?:param(?:\s+\[?[\w$.]+\]?)?|returns?)$/u;
const COMMENTED_CODE_PATTERN =
  /^(?:(?:(?:const|let|var)\s+[\w${}[\], ]+=.*|import\s.+\sfrom\s+["'].+["']|(?:await\s+|return\s+)?[\w$.]+\(.*\)|[\w$.[\]]+\s*=\s*.+);|(?:if|for|while|switch)\s*\(.*\)\s*\{|\}(?:\s*else\s*\{)?)$/u;
const DECLARATION_PATTERN =
  /^\s*(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:static\s+)?(?:readonly\s+)?(?:(?:const|let|var|function\*?|class|interface|type|enum)\s+)?([A-Za-z_$][\w$]*)\s*[?!]?\s*[:=(<{]/u;
const FILLER_WORDS = new Set(
  "a an the of for to in on at by with from and or is are be this that it its as get set return create new current value given whether el la los las de del en por para con sin un una".split(
    " ",
  ),
);
const MAX_COMMENT_LINES = 4;

const RAW_TAILWIND_COLOR_PATTERN =
  /(?:^|[\s:'"`])(?:[\w[\]&:*-]+:)*(?:bg|text|border|ring|fill|stroke|outline|decoration|accent|caret|from|via|to)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|[1-9]00|950)(?:\/\d+)?|\[(?:#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla|oklch|oklab|lch|lab)\([^)]+\))\])(?=$|[\s'"`])/u;

const TEST_CALL_NAMES = new Set(["it", "test", "describe"]);
const QUARANTINE_ISSUE_PATTERN = /#\d+|https?:\/\//u;

function stem(word) {
  return word.length > 3 ? word.replace(/([^s])s$/u, "$1") : word;
}

function words(text) {
  return (text.toLowerCase().match(/[a-z0-9]+/gu) ?? [])
    .filter((word) => !FILLER_WORDS.has(word))
    .map(stem)
    .filter((word) => !FILLER_WORDS.has(word));
}

function identifierWords(name) {
  return words(name.replace(/([a-z0-9])([A-Z])/gu, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/gu, "$1 $2"));
}

function commentLines(comment) {
  return comment.value
    .split("\n")
    .map((line) => line.replace(/^\s*\*?\s?/u, "").trim())
    .filter((line) => line !== "");
}

function buildOwnLineCommentMap(sourceCode, comments) {
  const map = new Map();
  for (const comment of comments) {
    const { line, column } = comment.loc.start;
    if ((sourceCode.lines[line - 1] ?? "").slice(0, column).trim() === "") {
      map.set(comment.loc.end.line, comment);
    }
  }
  return map;
}

function hasExplanationAbove(ownLineCommentsByEndLine, comment) {
  let above = ownLineCommentsByEndLine.get(comment.loc.start.line - 1);
  while (above && (DIRECTIVE_PATTERN.test(above.value) || EMPTY_COMMENT_PATTERN.test(above.value))) {
    above = ownLineCommentsByEndLine.get(above.loc.start.line - 1);
  }
  return above !== undefined;
}

const noManualMemoization = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow manual React memoization APIs when React Compiler is enabled.",
    },
    messages: {
      unnecessary:
        "React Compiler is enabled in this project; remove manual `{{name}}` unless profiling proves a compiler bailout (justify with `-- <reason>`).",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        const directName = callee.type === "Identifier" ? callee.name : null;
        const memberName =
          callee.type === "MemberExpression" &&
          callee.object.type === "Identifier" &&
          callee.object.name === "React" &&
          callee.property.type === "Identifier"
            ? callee.property.name
            : null;
        const name = directName ?? memberName;

        if (name && MANUAL_MEMO_APIS.has(name)) {
          context.report({ node, messageId: "unnecessary", data: { name } });
        }
      },
    };
  },
};

const requireSuppressionReason = {
  meta: {
    type: "problem",
    docs: {
      description: "Require every lint or TypeScript suppression comment to state why.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      Program() {
        const comments = sourceCode.getAllComments();
        const ownLineMap = buildOwnLineCommentMap(sourceCode, comments);

        for (const comment of comments) {
          const eslintMatch = ESLINT_DISABLE_PATTERN.exec(comment.value);
          if (eslintMatch) {
            const rest = eslintMatch[1] ?? "";
            const sepIndex = rest.indexOf("--");
            const justification = sepIndex >= 0 ? rest.slice(sepIndex + 2).trim() : "";
            if (!justification && !hasExplanationAbove(ownLineMap, comment)) {
              context.report({
                loc: comment.loc,
                message:
                  "Say why: end the eslint-disable directive with `-- <reason>` or explain it on the line above.",
              });
            }
            continue;
          }

          const tsMatch = TS_DIRECTIVE_PATTERN.exec(comment.value);
          if (tsMatch) {
            const reason = (tsMatch[1] ?? "").replace(/^[\s:-]+/u, "").trim();
            if (!reason && !hasExplanationAbove(ownLineMap, comment)) {
              context.report({
                loc: comment.loc,
                message: "Say why: add the reason after the @ts-* directive or on the line above.",
              });
            }
          }
        }
      },
    };
  },
};

const noLowValueComments = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Reject comments that only repeat code, divide sections, narrate tests, or exceed 4 lines.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    const isTypeScript = TS_FILE_PATTERN.test(context.filename);

    return {
      Program() {
        const groups = [];
        for (const comment of sourceCode.getAllComments()) {
          const previous = groups.at(-1)?.comments.at(-1);
          const continues =
            comment.type === "Line" &&
            previous?.type === "Line" &&
            previous.loc.end.line === comment.loc.start.line - 1 &&
            previous.loc.start.column === comment.loc.start.column;
          if (continues) {
            groups.at(-1).comments.push(comment);
            groups.at(-1).lines.push(...commentLines(comment));
          } else {
            groups.push({ comments: [comment], lines: commentLines(comment) });
          }
        }

        const restatesNextName = (lastLine, lines) => {
          if (lines.some((line) => line.startsWith("@"))) return false;
          const name = DECLARATION_PATTERN.exec(sourceCode.lines[lastLine] ?? "")?.[1];
          if (name === undefined) return false;
          const content = words(lines.join(" "));
          if (content.length === 0 || content.length > 6) return false;
          const nameWords = new Set(identifierWords(name));
          return content.every((word) => nameWords.has(word));
        };

        for (const { comments, lines } of groups) {
          const text = comments.map((comment) => comment.value).join("\n");
          if (lines.length === 0 || comments.some((comment) => LOW_VALUE_DIRECTIVE_PATTERN.test(comment.value))) {
            continue;
          }
          const isLine = comments[0].type === "Line";
          let message;
          if (lines.some((line) => DIVIDER_LINE_PATTERN.test(line))) {
            message = "Drop the section divider; split the file or let code structure show grouping.";
          } else if (isLine && lines.length === 1 && TEST_STEP_PATTERN.test(lines[0])) {
            message = "Drop the test step label (Arrange/Act/Assert).";
          } else if (TASK_MARKER_PATTERN.test(text) && !TASK_LINK_PATTERN.test(text)) {
            message = "Link the GitHub issue tracking this TODO/FIXME, or remove the marker.";
          } else if (isTypeScript && lines.some((line) => JSDOC_TYPE_PATTERN.test(line))) {
            message = "Drop JSDoc type annotations; TypeScript already carries the types.";
          } else if (lines.some((line) => EMPTY_JSDOC_TAG_PATTERN.test(line))) {
            message = "Drop empty JSDoc tags.";
          } else if (isLine && lines.every((line) => COMMENTED_CODE_PATTERN.test(line))) {
            message = "Delete commented-out code; git keeps the history.";
          } else if (restatesNextName(comments.at(-1).loc.end.line, lines)) {
            message = "Drop the comment; it only repeats the identifier below it. Explain why, or omit it.";
          } else if (lines.length > MAX_COMMENT_LINES && !LICENSE_PATTERN.test(text)) {
            message = `Cut this comment to ${MAX_COMMENT_LINES} lines or fewer: keep the constraint, drop background.`;
          }

          if (message) {
            context.report({
              loc: { start: comments[0].loc.start, end: comments.at(-1).loc.end },
              message,
            });
          }
        }
      },
    };
  },
};

const noRawColors = {
  meta: {
    type: "problem",
    docs: {
      description: "Require semantic design tokens from src/styles.css instead of raw Tailwind palette or hex colors.",
    },
  },
  create(context) {
    const checkText = (node, text) => {
      const match = RAW_TAILWIND_COLOR_PATTERN.exec(text);
      if (match) {
        context.report({
          node,
          message: `Use semantic tokens from src/styles.css (DESIGN.md) instead of raw color utility "${match[0].trim()}".`,
        });
      }
    };

    return {
      Literal(node) {
        if (typeof node.value === "string") checkText(node, node.value);
      },
      TemplateElement(node) {
        if (typeof node.value.cooked === "string") checkText(node, node.value.cooked);
      },
    };
  },
};

const noSparklesIcon = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow Sparkles icons; choose an icon that represents the concrete action.",
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (node.source.value !== "lucide-react") return;
        for (const specifier of node.specifiers) {
          if (specifier.type !== "ImportSpecifier") continue;
          const imported =
            specifier.imported.type === "Identifier" ? specifier.imported.name : specifier.imported.value;
          if (/sparkle/iu.test(imported)) {
            context.report({
              node: specifier,
              message: "Avoid decorative Sparkles icons; pick an icon that communicates the concrete action.",
            });
          }
        }
      },
    };
  },
};

const noRealTimeWaitInTests = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow real-time setTimeout sleep promises in tests.",
    },
  },
  create(context) {
    return {
      NewExpression(node) {
        if (node.callee.type !== "Identifier" || node.callee.name !== "Promise") return;
        const [executor] = node.arguments;
        if (!executor || (executor.type !== "ArrowFunctionExpression" && executor.type !== "FunctionExpression")) {
          return;
        }
        const text = context.sourceCode.getText(executor);
        if (/\bsetTimeout\s*\(/u.test(text)) {
          context.report({
            node,
            message:
              "Avoid real-time setTimeout sleeps in tests. Use fake timers (vi.useFakeTimers) or waitFor/findBy assertions.",
          });
        }
      },
    };
  },
};

const noTestTimeoutOrUnreasonedSkip = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow focused .only tests, per-test timeout numbers, and .skip/.todo without a linked issue.",
    },
  },
  create(context) {
    const { sourceCode } = context;

    const hasIssueCommentAbove = (node) => {
      const startLine = node.loc.start.line;
      return sourceCode
        .getAllComments()
        .some((c) => c.loc.end.line === startLine - 1 && QUARANTINE_ISSUE_PATTERN.test(c.value));
    };

    return {
      CallExpression(node) {
        const { callee, arguments: args } = node;

        if (
          callee.type === "MemberExpression" &&
          callee.object.type === "Identifier" &&
          TEST_CALL_NAMES.has(callee.object.name) &&
          callee.property.type === "Identifier"
        ) {
          const prop = callee.property.name;
          if (prop === "only") {
            context.report({
              node: callee.property,
              message: "Do not commit `.only` in tests.",
            });
          } else if ((prop === "skip" || prop === "todo") && !hasIssueCommentAbove(node)) {
            context.report({
              node: callee.property,
              message: `Skipped/todo test must link a GitHub issue on the line above (e.g. \`// quarantine: #123 <why>\`).`,
            });
          }
        }

        const isTestCall =
          (callee.type === "Identifier" && (callee.name === "it" || callee.name === "test")) ||
          (callee.type === "MemberExpression" &&
            callee.object.type === "Identifier" &&
            (callee.object.name === "it" || callee.object.name === "test"));

        if (isTestCall && args.length >= 3) {
          const third = args[2];
          if (third.type === "Literal" && typeof third.value === "number") {
            context.report({
              node: third,
              message: "Do not pass per-test timeouts; fix slow or hanging async work instead.",
            });
          }
        }
      },
    };
  },
};

const noServiceModuleMock = {
  meta: {
    type: "problem",
    docs: {
      description: "Require vi.spyOn on service objects instead of vi.mock on src/services modules.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee, arguments: args } = node;
        if (
          callee.type !== "MemberExpression" ||
          callee.object.type !== "Identifier" ||
          callee.object.name !== "vi" ||
          callee.property.type !== "Identifier" ||
          (callee.property.name !== "mock" && callee.property.name !== "doMock")
        ) {
          return;
        }
        const [firstArg] = args;
        if (
          firstArg?.type === "Literal" &&
          typeof firstArg.value === "string" &&
          /^@\/services\/|(?:^|\/)services\/[^/]+-service(?:\.[jt]s)?$/u.test(firstArg.value)
        ) {
          context.report({
            node: firstArg,
            message:
              'Use `vi.spyOn(<service>, "<method>")` instead of mocking `@/services/*` modules so the real service contract stays intact and DOM tests share workers safely.',
          });
        }
      },
    };
  },
};

const noVitestWaitForInDomTests = {
  meta: {
    type: "problem",
    docs: {
      description: "Require @testing-library/react waitFor instead of vi.waitFor in React DOM tests.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type === "MemberExpression" &&
          callee.object.type === "Identifier" &&
          callee.object.name === "vi" &&
          callee.property.type === "Identifier" &&
          callee.property.name === "waitFor"
        ) {
          context.report({
            node: callee,
            message:
              "Use `waitFor` or `findBy*` from `@testing-library/react` instead of `vi.waitFor` so React state updates stay wrapped in `act(...)`.",
          });
        }
      },
    };
  },
};

export default {
  rules: {
    "no-manual-memoization": noManualMemoization,
    "require-suppression-reason": requireSuppressionReason,
    "no-low-value-comments": noLowValueComments,
    "no-raw-colors": noRawColors,
    "no-sparkles-icon": noSparklesIcon,
    "no-real-time-wait-in-tests": noRealTimeWaitInTests,
    "no-test-timeout-or-unreasoned-skip": noTestTimeoutOrUnreasonedSkip,
    "no-service-module-mock": noServiceModuleMock,
    "no-vitest-wait-for-in-dom-tests": noVitestWaitForInDomTests,
  },
};
