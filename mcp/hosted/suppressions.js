// Keep these rules aligned with scripts/guard-escape-hatches.sh. The hosted
// checker only compares supplied text and returns line numbers.
const typePatterns = /@ts-(?:ignore|expect-error|nocheck)|eslint-disable|(?:^|[^\p{L}\p{N}_])as\s+any(?=\s+(?:as|satisfies|instanceof)\s|\s*(?:[\]);,.}!=>?+*%|&]|\[\s*\]|\/[/*]|$))|\)\s*:\s*any\s*\{|:\s*any(?=\s*(?:[\]);,=|&>}\[]|$))|[<,]\s*any\s*[>,]/u;
const directAlias = /^\s*(?:export\s+)?(?:declare\s+)?type\s+[A-Za-z_$][A-Za-z0-9_$]*\s*=\s*any\s*(?:[;|&]|\[\s*\]|\/[/*]|$)/u;
const typescript = new RegExp(typePatterns.source + "|" + directAlias.source, "u");
const python = /#\s*(?:type|pyright):\s*ignore/u;
const patterns = new Map([
  ...["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs", "vue"].map(extension => [extension, typescript]),
  ...["py", "pyi", "ipynb"].map(extension => [extension, python]),
  ["php", /@(?:phpstan-ignore|psalm-suppress)/u],
  ["rs", /#!?\[allow\((?:dead_code|unused)/u],
  ["go", /\/\/\s*nolint/u],
]);
const allowedLine = /hatchlock-allow:\s*\S/u;
const splitLines = text => text.split(/\r?\n/u);
// TypeScript lets `any` start the line after `as`, `:`, `<`, `,` or `=`.
const startsWithAny = /^\s*any(?![\p{L}\p{N}_$])/u;
const endsBeforeType = /(?:(?:^|[^\p{L}\p{N}_$])as|[:<,=])\s*$/u;

// Indexes of matching lines. A TypeScript type split across two lines counts on its `any` line.
export function matchingLines(lines, pattern) {
  return lines.flatMap((line, index) => {
    if (pattern.test(line)) return [index];
    const previous = lines[index - 1];
    if (pattern !== typescript || previous === undefined || pattern.test(previous)
      || !startsWithAny.test(line) || !endsBeforeType.test(previous)) return [];
    return pattern.test(previous.trimEnd() + " " + line.trimStart()) ? [index] : [];
  });
}

export function suppressionPattern(filename) {
  const extension = filename.split(".").pop().toLowerCase();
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
