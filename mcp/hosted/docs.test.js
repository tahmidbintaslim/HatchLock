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
    const body = JSON.parse(options.body);
    if (calls.length) assert.equal(request.headers.get("MCP-Protocol-Version"), "2025-11-25");
    calls.push(body);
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
  assert.deepEqual(calls.map(call => call.method), [
    "initialize", "notifications/initialized", "tools/list", "tools/call", "tools/call",
  ]);
  assert.equal("id" in calls[1], false);
  assert.deepEqual(calls.slice(3).map(call => call.params), snippets.map(proposed => ({
    name: "check_suppressions", arguments: { filename: "sample.ts", proposed },
  })));
  assert.match(status.textContent, /^2 of 2 passed/);
  assert.equal(button.disabled, false);
});

test("docs allow retry after a failed connection and reject malformed initialization", async () => {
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
test("docs stop before sending samples when the server or tool cannot be verified", async () => {
  for (const fault of ["server", "notification", "missing", "writable", "mismatched id"]) {
    const methods = [];
    const { button, status } = controls(async (path, options) => {
      const { method } = JSON.parse(options.body);
      methods.push(method);
      const actual = await POST(new Request("https://hatchlock.tahmid.space" + path, options));
      if (method === "notifications/initialized") {
        return fault === "notification" ? new Response(null, { status: 500 }) : actual;
      }
      const body = await actual.json();
      if (method === "initialize" && fault === "server") body.result.serverInfo.name = "other";
      if (method === "tools/list") {
        if (fault === "missing") body.result.tools = [];
        if (fault === "writable") body.result.tools[0].annotations.readOnlyHint = false;
        if (fault === "mismatched id") body.id++;
      }
      return Response.json(body);
    });
    await button.click();
    const steps = ["initialize", "notifications/initialized", "tools/list"];
    assert.deepEqual(methods, steps.slice(0, fault === "server" ? 1 : fault === "notification" ? 2 : 3), fault);
    assert.match(status.textContent, /Could not verify/);
    assert.equal(button.disabled, false);
  }
});

test("docs identify each failed sample and let the user retry", async () => {
  let fault = 1;
  let calls = 0;
  const { button, status } = controls(async (path, options) => {
    const { id, method } = JSON.parse(options.body);
    if (method === "tools/call" && ++calls === fault) {
      return Response.json({ jsonrpc: "2.0", id, result: {
        structuredContent: { status: "clear", count: 0, lines: fault === 1 ? [] : [1] },
      } });
    }
    return POST(new Request("https://hatchlock.tahmid.space" + path, options));
  });
  for (fault of [1, 2, 0]) {
    calls = 0;
    await button.click();
    assert.equal(button.disabled, false);
    assert.match(status.textContent, fault ? new RegExp("Could not verify sample " + fault) : /2 of 2 passed/);
  }
});

test("every guide is in the sidebar and legacy setup links still resolve", () => {
  const guides = [...html.matchAll(/<section id="([^"]+)"/g)].map(match => match[1]);
  const sidebar = html.split('id="side"')[1].split("</nav>")[0];
  const links = [...sidebar.matchAll(/href="#([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(links, guides);
  assert.equal(new Set(guides).size, guides.length);
  for (const id of ["connect", "connection-test", "claude", "cursor", "cline", "plugin", "api", "auth"]) {
    assert.ok(guides.includes(id), id);
  }
  for (const file of ["index.html", "hosted-demo/index.html", "contact/index.html", "privacy.html", "llms.txt"]) {
    const source = readFileSync(new URL("./public/" + file, import.meta.url), "utf8");
    for (const [, id] of source.matchAll(/\/docs\/#([\w-]+)/g)) {
      assert.ok(guides.includes(id), file + " links to unknown guide " + id);
    }
  }
});

test("the homepage and standalone demo expose the controls used by the live checker", () => {
  for (const file of ["index.html", "hosted-demo/index.html"]) {
    const page = readFileSync(new URL("./public/" + file, import.meta.url), "utf8");
    for (const id of ["main", "lab", "before", "after", "left", "right", "file", "state", "run", "why"]) {
      assert.equal(page.split('id="' + id + '"').length, 2, file + " needs exactly one #" + id);
    }
    assert.match(page, /href="#main"/);
    assert.match(page, /src="\/review.js"/);
    assert.match(page, /id="state" role="status"/);
    assert.match(page, /href="\/privacy.html"/);
  }
});
