import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { POST } from "./api/mcp.js";
import { setupCheck } from "./public/docs/check.js";

const html = readFileSync(new URL("./public/docs/index.html", import.meta.url), "utf8");

function controls(send) {
  const button = {
    hidden: true,
    addEventListener(event, handler) {
      assert.equal(event, "click");
      this.click = handler;
    },
  };
  const status = {};
  setupCheck(button, status, send);
  return { button, status };
}

test("docs send only the displayed snippets after a click and check both real responses", async () => {
  assert.match(html, /id="run-check"[^>]+hidden/);
  assert.match(html, /role="status" id="check-status"/);
  assert.match(html, /type="module" src="\/docs\/check.js"/);
  const calls = [];
  const { button, status } = controls((path, options) => {
    assert.equal(path, "/mcp");
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    const request = new Request("https://hatchlock.tahmid.space/mcp", options);
    request.headers.set("Origin", "https://hatchlock.tahmid.space");
    calls.push(JSON.parse(options.body).params);
    return POST(request);
  });
  assert.equal(button.hidden, false);
  assert.equal(calls.length, 0);
  const pending = button.click();
  assert.equal(button.disabled, true);
  await button.click();
  await pending;
  const samples = html.split('class="sample-check"')[1].split("</section>")[0];
  const snippets = [...samples.matchAll(/<pre><code>(.*?)<\/code><\/pre>/gs)]
    .map(match => match[1].replace(/<[^>]+>/g, ""));
  assert.equal(snippets.length, 2);
  assert.deepEqual(calls, snippets.map(proposed => ({
    name: "check_suppressions", arguments: { filename: "sample.ts", proposed },
  })));
  assert.match(status.textContent, /^2 of 2 passed/);
  assert.equal(button.disabled, false);
});

test("docs allow retry after a failed call and reject a misleading clear result", async () => {
  let attempts = 0;
  const { button, status } = controls(() => {
    attempts++;
    if (attempts === 1) return new Response(null, { status: 503 });
    return Response.json({ id: 1, result: { structuredContent: { status: "clear", count: 0, lines: [] } } });
  });
  for (let attempt = 1; attempt <= 2; attempt++) {
    await button.click();
    assert.equal(attempts, attempt);
    assert.match(status.textContent, /Could not verify/);
    assert.equal(button.disabled, false);
  }
});

import { check, samples } from "./public/review.js";

test("interactive review compares all displayed examples against the MCP handler", async () => {
  for (const [, filename, before, after] of samples) {
    const send = (path, options) => POST(new Request("https://hatchlock.tahmid.space" + path, options));
    assert.deepEqual(await check(filename, before, 1, send), {status: "found", count: 1, lines: [1]});
    assert.deepEqual(await check(filename, after, 2, send), {status: "clear", count: 0, lines: []});
  }
});

test("demo rejects mismatched IDs, partial responses and contradictory results", async () => {
  for (const body of [
    {id: 2, result: {structuredContent: {status: "clear", count: 0, lines: []}}},
    {id: 1, result: {}},
    {id: 1, result: {structuredContent: {status: "clear", count: 1, lines: [1]}}},
  ]) {
    await assert.rejects(check("cart.ts", "// @ts-ignore", 1, () => Response.json(body)));
  }
});
