// Keep these rules aligned with scripts/guard-escape-hatches.sh. Both engines
// run every case in tests/suppression-cases.json. The hosted checker only
// compares supplied text and returns line numbers.
const either = (...patterns) => new RegExp(patterns.map(pattern => pattern.source).join("|"), "u");

// Directives count inside a comment, so a string that names one is not a finding.
const directive = /(?:(?:\/\/|\/\*|<!--).*|^\s*(?:\*\s*)?)(?:@ts-(?:ignore|expect-error|nocheck)|(?:eslint|oxlint)-disable|tslint:disable|(?:biome|svelte|deno-lint)-ignore)/u;
const skippedTest = /(?:^|[^\p{L}\p{N}_$.])(?:(?:describe|it|test|suite|context)(?:\.[a-z]+)*\.(?:skip|only|fixme)(?:\s*[(`]|\.each)|(?:x(?:it|describe|test|context)|fdescribe)\s*\()/u;
const jsdocAny = /@type\s*\{\s*any\s*\}/u;
// A catch block with nothing in it. A comment inside counts as a reason.
// `.catch(() => {})` is left alone: it is the usual way to drop a rejection on purpose.
const emptyCatch = /(?:^|[^\p{L}\p{N}_$.])catch\s*(?:\([^)]*\))?\s*\{\s*\}/u;
// An assertion that cannot fail.
const literal = /(?:true|false|null|undefined|\d+)/u.source;
const tautology = new RegExp(`(?:^|[^\\p{L}\\p{N}_$.])(?:expect\\(\\s*${literal}\\s*\\)\\s*\\.(?:(?:not\\.)?to(?:Be|Equal|StrictEqual)\\(\\s*${literal}\\s*\\)|toBeTruthy\\(\\s*\\))|assert(?:\\.ok)?\\(\\s*true\\s*\\))`, "u");
const assertTrue = /assertTrue\(\s*[Tt]rue\s*\)/u;
const javascript = either(directive, skippedTest, jsdocAny, emptyCatch, tautology);
const cast = /(?:^|[^\p{L}\p{N}_])as\s+(?:any|never)(?=\s+(?:as|satisfies|instanceof)\s|\s*(?:[\]);,.}!=>?+*%|&]|\[\s*\]|\/[/*]|$))|(?:^|[^\p{L}\p{N}_])as\s+unknown\s+as\s/u;
const annotation = /\)\s*:\s*any\s*\{|:\s*any(?=\s*(?:[\]);,=|&>}\[]|$))/u;
const generic = /<\s*any\s*[>,]|,\s*any\s*>|<[^(){};>]*,\s*any\s*,|=\s*any\s*>/u;
const union = /(?:^|[^|])\|\s*any(?:[^\p{L}\p{N}_$(.]|$)|=>\s*any(?:[^\p{L}\p{N}_$(.]|$)/u;
const directAlias = /^\s*(?:export\s+)?(?:declare\s+)?type\s+[A-Za-z_$][A-Za-z0-9_$]*\s*=\s*any\s*(?:[;|&]|\[\s*\]|\/[/*]|$)/u;
const typescript = either(directive, skippedTest, cast, annotation, generic, union, directAlias, emptyCatch, tautology);
const python = /#\s*(?:(?:type|pyright|ty|pyrefly):\s*ignore|pyright:.*=\s*(?:false|none)|mypy:\s*(?:ignore|disable)|pyre-(?:ignore|fixme)|(?:(?:ruff|flake8):\s*)?[Nn][Oo][Qq][Aa]|pylint:\s*(?:disable|skip-file))|cast\(\s*(?:typing\.)?Any\s*,|@pytest\.mark\.(?:skip|xfail)(?:[^\p{L}\p{N}_]|$)|@unittest\.skip\(|pytest\.skip\(|(?:^|[^\p{L}\p{N}_])except(?:\s[^:]*)?:\s*pass(?:[^\p{L}\p{N}_]|$)|(?:^|[^\p{L}\p{N}_.])assert\s+(?:True|1)\s*(?:[,#]|$)|assertTrue\(\s*True\s*\)/u;
const jvm = /@(?:file:)?Suppress(?:Warnings|Lint)?\s*\(|\/\/\s*(?:NOSONAR|NOPMD)|CHECKSTYLE:\s*OFF|@(?:Disabled|Ignore)(?:[^\p{L}\p{N}_]|$)/u;
const jvmAll = either(jvm, emptyCatch, assertTrue);
// A script that reports success whatever its command returned.
const npmScripts = /\|\|\s*(?:true|exit\s+0)(?:[^\p{L}\p{N}_]|$)/u;
const native = /#\s*pragma\s+(?:(?:GCC|clang)\s+diagnostic\s+ignored|warning\s*\(\s*disable)|\/[/*]\s*(?:NOLINT|cppcheck-suppress)/u;
const languages = [
  ["js jsx mjs cjs", javascript],
  ["ts tsx mts cts vue svelte astro", typescript],
  ["py pyi ipynb", python],
  ["php", either(/@(?:phpstan-ignore|psalm-suppress|phan-suppress)|phpcs:(?:ignore|disable)|markTestSkipped\(/u, emptyCatch)],
  ["rs", /#!?\[(?:cfg_attr\([^\]]*)?(?:allow|expect)\(|#\[ignore/u],
  ["go", /\/\/\s*(?:nolint|lint:(?:file-)?ignore|#nosec)|(?:^|[^\p{L}\p{N}_.])[tb]\.Skip(?:f|Now)?\(/u],
  ["java kt kts", jvmAll],
  ["cs", either(/#\s*pragma\s+warning\s+disable|#\s*nullable\s+disable|\[.*SuppressMessage\(|\/\/\s*ReSharper\s+disable|[(,]\s*Skip\s*=|\[Ignore/u, emptyCatch)],
  ["swift", /swiftlint:disable|@unchecked\s+Sendable|nonisolated\(unsafe\)|XCTSkip\(/u],
  ["rb", /#\s*(?:rubocop:\s*(?:disable|todo)|typed:\s*ignore|steep:ignore)|T\.unsafe\(|^\s*x(?:it|describe|context)\s/u],
  ["sh bash zsh", /#\s*shellcheck\s+disable=/u],
  ["dart", /\/\/\s*ignore(?:_for_file)?:/u],
  ["c cpp cc h hpp", native],
  ["ex exs", /#\s*credo:disable|@dialyzer.*(?:nowarn|no_)|@(?:module)?tag\s+:skip/u],
  ["lua", /---\s*@diagnostic\s+disable|--\s*luacheck:\s*(?:ignore|push\s+ignore)/u],
  ["tf tfvars", /(?:#|\/\/)\s*(?:tflint-ignore|tfsec:ignore|checkov:skip|trivy:ignore)/u],
  ["r", /#\s*nolint/u],
];
const patterns = new Map(languages.flatMap(([extensions, pattern]) => extensions.split(" ").map(extension => [extension, pattern])));
const allowedLine = /hatchlock-allow:\s*\S/u;
const splitLines = text => text.split(/\r?\n/u);
// Rules that span two lines, as [second line starts, first line ends]:
// TypeScript lets `any` start the line after `as`, `:`, `<`, `,` or `=`;
// an empty catch block closes on the next line; Python puts `pass` under `except`.
const joins = [
  [/^\s*any(?![\p{L}\p{N}_$])/u, /(?:(?:^|[^\p{L}\p{N}_$])as|[:<,=])\s*$/u],
  [/^\s*\}/u, /catch\s*(?:\([^)]*\))?\s*\{\s*$/u],
  [/^\s*pass\s*$/u, /(?:^|[^\p{L}\p{N}_])except(?:\s[^:]*)?:\s*$/u],
];

// Indexes of matching lines. A rule split across two lines counts on its second line.
export function matchingLines(lines, pattern) {
  return lines.flatMap((line, index) => {
    if (pattern.test(line)) return [index];
    const previous = lines[index - 1];
    if (previous === undefined || pattern.test(previous)
      || !joins.some(([starts, ends]) => starts.test(line) && ends.test(previous))) return [];
    return pattern.test(previous.trimEnd() + " " + line.trimStart()) ? [index] : [];
  });
}

export function suppressionPattern(filename) {
  const extension = filename.split(".").pop().toLowerCase();
  // Only package.json among JSON files: it holds the scripts CI and Git hooks run.
  if (extension === "json") return /(?:^|[\\/])package\.json$/iu.test(filename) ? npmScripts : undefined;
  const pattern = /\.d\.[mc]?ts$/iu.test(filename) ? undefined : patterns.get(extension);
  return filename.includes(".") ? pattern : undefined;
}

export function checkSuppressions({ filename, proposed, original = "" }) {
  const pattern = suppressionPattern(filename);
  if (!pattern) {
    return { status: "unsupported", count: 0, lines: [] };
  }

  // Each exact line in the original excuses one occurrence, even if moved.
  const existing = new Map();
  const before = splitLines(original);
  for (const index of matchingLines(before, pattern)) {
    existing.set(before[index], (existing.get(before[index]) ?? 0) + 1);
  }
  const lines = [];
  let count = 0;
  const after = splitLines(proposed);
  for (const index of matchingLines(after, pattern)) {
    const line = after[index];
    if (allowedLine.test(line)) continue;
    const remaining = existing.get(line);
    if (remaining) {
      existing.set(line, remaining - 1);
      continue;
    }
    count++;
    if (lines.length < 10) lines.push(index + 1);
  }
  return { status: count ? "found" : "clear", count, lines };
}
