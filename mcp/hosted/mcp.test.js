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
