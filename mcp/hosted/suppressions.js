// Keep these rules aligned with scripts/guard-escape-hatches.sh. The hosted
// checker only compares supplied text and returns line numbers.
const typePatterns = /@ts-(?:ignore|expect-error|nocheck)|eslint-disable|(?:^|[^\p{L}\p{N}_])as\s+any(?=\s+as\s|\s*(?:[\]);,.}]|\[\s*\]|\/[/*]|[|&](?![|&])|$))|\)\s*:\s*any\s*\{|:\s*any(?=\s*(?:[\]);,=|>}\[]|$))|[<,]\s*any\s*[>,]/u;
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
  for (const line of splitLines(original)) {
    if (pattern.test(line)) existing.set(line, (existing.get(line) ?? 0) + 1);
  }
  const lines = [];
  let count = 0;
  for (const [index, line] of splitLines(proposed).entries()) {
    if (!pattern.test(line) || allowedLine.test(line)) continue;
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
