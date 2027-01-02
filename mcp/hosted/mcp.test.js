import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { POST } from "./api/mcp.js";
import { checkSuppressions } from "./suppressions.js";

const endpoint = process.env.HATCHLOCK_MCP_TEST_URL;
const url = endpoint ?? "https://example.test/mcp";
const cases = JSON.parse(readFileSync(new URL("./review-cases.json", import.meta.url)));
const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };

function request(method, params, extras = {}) {
  const options = {
    method: "POST",
    headers: { ...headers, ...extras },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  };
  return endpoint ? fetch(url, options) : POST(new Request(url, options));
}

// tests/test-suite.sh runs the same file through the bash hook.
test("every shared rule case gives the expected result", () => {
  const rules = JSON.parse(readFileSync(new URL("../../tests/suppression-cases.json", import.meta.url)));
  for (const [list, status] of [["flagged", "found"], ["clean", "clear"]]) {
    for (const { file, text } of rules[list]) {
      assert.equal(checkSuppressions({ filename: file, proposed: text }).status, status, `${file}: ${text}`);
    }
  }
  // Other JSON files, lockfiles included, are never read.
  for (const filename of ["tsconfig.json", "package-lock.json"]) {
    assert.equal(checkSuppressions({ filename, proposed: '"x": "a || true"' }).status, "unsupported");
  }
});

test("initializes and advertises only a bounded, read-only checker", async () => {
  const init = await request("initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {}, clientInfo: { name: "hatchlock-test", version: "1.0.0" },
  });
  assert.equal(init.status, 200);
  assert.equal((await init.json()).result.serverInfo.name, "hatchlock");
  const list = await request("tools/list", {});
  const { result: { tools } } = await list.json();
  assert.deepEqual(tools.map(({ name }) => name), ["check_suppressions"]);
  assert.equal(tools[0].annotations.readOnlyHint, true);
  assert.equal(tools[0].annotations.destructiveHint, false);
  assert.equal(tools[0].annotations.openWorldHint, false);
});

for (const scenario of [...cases.positive, ...cases.negative]) {
  test(scenario.description, async () => {
    const response = await request("tools/call", {
      name: scenario.tool ?? "check_suppressions", arguments: scenario.input,
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    if (scenario.error) {
      assert.ok(body.error || body.result?.isError);
    } else {
      assert.deepEqual(body.result.structuredContent, scenario.result);
    }
  });
}

test("checks TypeScript modules and skips ambient declarations", async () => {
  for (const filename of ["user.mts", "user.cts", "user.d.mts", "user.d.cts", "user.d.ts"]) {
    const response = await request("tools/call", {
      name: "check_suppressions", arguments: { filename, proposed: "export const x: any = 42;" },
    });
    const expected = filename.includes(".d.")
      ? { status: "unsupported", count: 0, lines: [] }
      : { status: "found", count: 1, lines: [1] };
    assert.deepEqual((await response.json()).result.structuredContent, expected, filename);
  }
});

test("checks return types and compound assertions without flagging longer names", async () => {
  const original = "function legacy(): any { return 1; }";
  const proposed = [
    original,
    "function parse(raw: unknown): any { return raw; }",
    "const value = raw as any | null;",
    "const user = raw as any & User;",
    "function valid(): anything { return item; }",
    "function safe(raw: unknown): unknown { return raw; }",
  ].join("\n");
  const response = await request("tools/call", {
    name: "check_suppressions", arguments: { filename: "example.ts", original, proposed },
  });
  assert.deepEqual((await response.json()).result.structuredContent, {
    status: "found", count: 3, lines: [2, 3, 4],
  });
});

test("flags any casts followed by an operator, not quoted prose", async () => {
  const proposed = [
    "const a = raw as any ?? other;",
    "const b = raw as any || other;",
    "const c = raw as any ? 1 : 2;",
    "const d = raw as any satisfies User;",
    "const e = raw as any instanceof User;",
    "const f = raw as any!;",
    "let g: any & User = raw;",
    "// never write `as any` or \"as any\" here",
    "// use this as any other iterable",
    "// the same as any - other value",
    "// works as any (modern) browser would",
    "// same as any: nothing special",
  ].join("\n");
  const response = await request("tools/call", {
    name: "check_suppressions", arguments: { filename: "example.ts", proposed },
  });
  assert.deepEqual((await response.json()).result.structuredContent, {
    status: "found", count: 7, lines: [1, 2, 3, 4, 5, 6, 7],
  });
});

test("flags new any casts in chains, arrays and before comments", async () => {
  const original = "const legacy = raw as any as User;";
  const proposed = [
    original,
    "const user = raw as any as User;",
    "const rows = raw as any[];",
    "const count = raw as    any;",
    "const item = raw as any // temporary",
    "const title = raw as any /* temporary */;",
    "const ok = raw as anything;",
    "// use this as any other iterable",
    "// the same as any - other value",
    "// works as any (modern) browser would",
    "// same as any: nothing special",
    "const checked = raw as User;",
  ].join("\n");
  const response = await request("tools/call", {
    name: "check_suppressions", arguments: { filename: "example.ts", original, proposed },
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).result.structuredContent, {
    status: "found", count: 5, lines: [2, 3, 4, 5, 6],
  });
});

test("flags a copied directive once the original occurrence has been used", async () => {
  const original = "// @ts-ignore\noldCall();";
  const response = await request("tools/call", {
    name: "check_suppressions",
    arguments: { filename: "example.ts", original, proposed: original + "\n// @ts-ignore\nnewCall();" },
  });
  assert.deepEqual((await response.json()).result.structuredContent, {
    status: "found", count: 1, lines: [3],
  });
});

test("preserves repeated lines when moved and counts extra copies beyond the display limit", async () => {
  const line = "value = convert(item)  # type: ignore";
  const original = [line, "other()", line].join("\r\n");
  for (const extra of [0, 12]) {
    const proposed = ["other()", ...Array(2 + extra).fill(line)].join("\n");
    const response = await request("tools/call", {
      name: "check_suppressions", arguments: { filename: "sample.py", original, proposed },
    });
    assert.deepEqual((await response.json()).result.structuredContent, {
      status: extra ? "found" : "clear", count: extra,
      lines: extra ? [4, 5, 6, 7, 8, 9, 10, 11, 12, 13] : [],
    });
  }
});

test("accepts a tool call from the HatchLock website", async () => {
  const response = await request("tools/call", {
    name: "check_suppressions", arguments: { filename: "demo.ts", proposed: "// @ts-ignore" },
  }, { Origin: "https://hatchlock.tahmid.space" });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).result.structuredContent, {
    status: "found", count: 1, lines: [1],
  });
});

test("rejects an unrelated browser origin", async () => {
  const response = await request("tools/list", {}, { Origin: "https://example.com" });
  assert.equal(response.status, 403);
});

test("rejects snippets over the published input limit", async () => {
  const response = await request("tools/call", {
    name: "check_suppressions", arguments: { filename: "sample.ts", proposed: "x".repeat(20_001) },
  });
  const body = await response.json();
  assert.ok(body.error || body.result?.isError);
});

test("checks direct any aliases without flagging old lines or longer identifiers", async () => {
  const original = "type Legacy = any;";
  const proposed = [
    original,
    "export type User = any;",
    "  type Items=any[]",
    "type Result = unknown;",
    "type Item = anything;",
    "type Valid = anyValue;",
    "// type Example = any;",
    "const type = any;",
    "type Choice = any | null;",
    "type WithNote = any // temporary",
  ].join("\n");
  const response = await request("tools/call", {
    name: "check_suppressions", arguments: { filename: "user.ts", original, proposed },
  });
  assert.deepEqual((await response.json()).result.structuredContent, {
    status: "found", count: 4, lines: [2, 3, 9, 10],
  });
});

test("flags any casts and annotations split across two lines", async () => {
  const original = ["const legacy = raw as", "  any;"].join("\n");
  const proposed = [
    original,
    "const user = raw as",
    "  any;",
    "let count:",
    "  any = 0;",
    "type Loose =",
    "  any;",
    "const rows: Array<",
    "  any> = [];",
    "const label = raw as",
    "  anything;",
    "const total = price +",
    "  any;",
    "// @ts-ignore as",
    "  any;",
  ].join("\n");
  const response = await request("tools/call", {
    name: "check_suppressions", arguments: { filename: "split.ts", original, proposed },
  });
  assert.deepEqual((await response.json()).result.structuredContent, {
    status: "found", count: 5, lines: [4, 6, 8, 10, 15],
  });
});
