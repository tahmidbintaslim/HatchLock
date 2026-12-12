// Keep these rules aligned with scripts/guard-escape-hatches.sh. The hosted
// checker only compares supplied text and returns line numbers.
const typescript = /@ts-(?:ignore|expect-error|nocheck)|eslint-disable|(?:^|[^\p{L}\p{N}_])as any(?=\s*(?:[\]);,.}]|$))|:\s*any(?=\s*(?:[\]);,=|>}\[]|$))|[<,]\s*any\s*[>,]/u;
const python = /#\s*(?:type|pyright):\s*ignore/u;
const patterns = new Map([
  ...["ts", "tsx", "js", "jsx", "mjs", "cjs", "vue"].map(extension => [extension, typescript]),
  ...["py", "pyi", "ipynb"].map(extension => [extension, python]),
  ["php", /@(?:phpstan-ignore|psalm-suppress)/u],
  ["rs", /#!?\[allow\((?:dead_code|unused)/u],
  ["go", /\/\/\s*nolint/u],
]);
const allowedLine = /hatchlock-allow:\s*\S/u;
const splitLines = text => text.split(/\r?\n/u);

export function suppressionPattern(filename) {
  const extension = filename.split(".").pop().toLowerCase();
  const pattern = filename.toLowerCase().endsWith(".d.ts") ? undefined : patterns.get(extension);
  return filename.includes(".") ? pattern : undefined;
}

export function checkSuppressions({ filename, proposed, original = "" }) {
  const pattern = suppressionPattern(filename);
  if (!pattern) {
    return { status: "unsupported", count: 0, lines: [] };
  }

  const existing = new Set(splitLines(original).filter(line => pattern.test(line)));
  const lines = [];
  let count = 0;
  for (const [index, line] of splitLines(proposed).entries()) {
    if (!pattern.test(line) || allowedLine.test(line) || existing.has(line)) continue;
    count++;
    if (lines.length < 10) lines.push(index + 1);
  }
  return { status: count ? "found" : "clear", count, lines };
}
