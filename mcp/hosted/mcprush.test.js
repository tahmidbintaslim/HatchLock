import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { GET, POST } from "./api/mcprush.js";

const url = "https://example.test/mcp/mcprush";

function call(headers = {}, method = "ping") {
  return POST(new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: {} }),
  }));
}

test("the gateway authenticates each request and supports overlapping credentials during rotation", async () => {
  const initial = randomBytes(32).toString("hex");
  const replacement = randomBytes(32).toString("hex");
  const previous = { current: process.env.MCPRUSH_TOKEN, next: process.env.MCPRUSH_TOKEN_NEXT };
  try {
    delete process.env.MCPRUSH_TOKEN;
    delete process.env.MCPRUSH_TOKEN_NEXT;
    assert.equal((await call()).status, 401);
    assert.equal((await call({ "x-mcprush-token": initial })).status, 401);
    process.env.MCPRUSH_TOKEN = initial;
    assert.equal((await call()).status, 401);
    assert.equal((await call({ Authorization: `Bearer ${initial}` })).status, 401);
    assert.equal((await call({ "x-mcprush-token": replacement })).status, 401);
    const tools = await call({ "x-mcprush-token": initial }, "tools/list");
    assert.equal(tools.status, 200);
    assert.deepEqual((await tools.json()).result.tools.map(tool => tool.name), ["check_suppressions"]);
    assert.equal(GET(new Request(url)).status, 401);
    assert.equal(GET(new Request(url, { headers: { "x-mcprush-token": initial } })).status, 405);
    process.env.MCPRUSH_TOKEN_NEXT = replacement;
    assert.equal((await call({ "x-mcprush-token": initial })).status, 200);
    assert.equal((await call({ "x-mcprush-token": replacement })).status, 200);
    process.env.MCPRUSH_TOKEN = replacement;
    delete process.env.MCPRUSH_TOKEN_NEXT;
    assert.equal((await call({ "x-mcprush-token": initial })).status, 401);
    assert.equal((await call({ "x-mcprush-token": replacement })).status, 200);
  } finally {
    if (previous.current === undefined) delete process.env.MCPRUSH_TOKEN;
    else process.env.MCPRUSH_TOKEN = previous.current;
    if (previous.next === undefined) delete process.env.MCPRUSH_TOKEN_NEXT;
    else process.env.MCPRUSH_TOKEN_NEXT = previous.next;
  }
});
