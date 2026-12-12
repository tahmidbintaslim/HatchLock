import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { POST } from "./api/mcp.js";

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
