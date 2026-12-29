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

import { check, samples, verdict } from "./public/review.js";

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
  for (const file of ["index.html", "hosted-demo/index.html", "contact/index.html", "install/index.html", "privacy.html", "llms.txt"]) {
    const source = readFileSync(new URL("./public/" + file, import.meta.url), "utf8");
    for (const [, id] of source.matchAll(/\/docs\/#([\w-]+)/g)) {
      assert.ok(guides.includes(id), file + " links to unknown guide " + id);
    }
  }
});

test("the checker accepts its own origin and refuses others", async () => {
  const send = (origin) => POST(new Request("https://preview.example/mcp", {
    method: "POST",
    headers: { origin, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  }));
  assert.equal((await send("https://preview.example")).status, 200);
  assert.equal((await send("https://other.example")).status, 403);
});

test("the checker sends cookies only on preview deployments", async () => {
  const credentials = async (hostname) => {
    globalThis.location = { hostname };
    let sent;
    try {
      await check("a.ts", "let a = 1;", 1, (_, options) => {
        sent = options.credentials;
        return POST(new Request("https://hatchlock.tahmid.space/mcp", options));
      });
    } finally {
      delete globalThis.location;
    }
    return sent;
  };
  assert.equal(await credentials("hatchlock.tahmid.space"), "omit");
  assert.equal(await credentials("hatchlock-mcp.vercel.app"), "same-origin");
});

test("own-code results name every line, a capped list and an unknown file type", async () => {
  const lines = async (filename, source) => verdict(await check(filename, source, 9, (_, options) =>
    POST(new Request("https://hatchlock.tahmid.space/mcp", options))));
  assert.equal(await lines("a.ts", "let a = 1;\nconst b = c as any;"), "Suppression on line 2");
  assert.match(await lines("a.py", Array(12).fill("x = 1  # type: ignore").join("\n")), /^Suppressions on lines 1, 2, .*10 and more$/);
  assert.equal(await lines("a.go", "x := 1"), "No suppressions found");
  assert.match(await lines("a.xyz", "x"), /no rules/);
});

test("every language example on the homepage is one the checker flags", async () => {
  const page = readFileSync(new URL("./public/index.html", import.meta.url), "utf8");
  const extensions = {
    "TypeScript, JavaScript": ["ts", "js"], Python: ["py"], Go: ["go"], Rust: ["rs"], Java: ["java"], Kotlin: ["kt"],
    "C#": ["cs"], PHP: ["php"], Swift: ["swift"], Ruby: ["rb"], Dart: ["dart"], "C and C++": ["c", "cpp"], Shell: ["sh"],
    Elixir: ["ex"], Lua: ["lua"], Terraform: ["tf"], R: ["R"],
  };
  const rows = [...page.matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g)];
  assert.equal(rows.length, 17);
  for (const [, language, code] of rows) {
    for (const extension of extensions[language]) {
      const result = await check("a." + extension, code, 1, (_, options) =>
        POST(new Request("https://hatchlock.tahmid.space/mcp", options)));
      assert.equal(result.status, "found", language + ": " + code);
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

test("install links decode to this repository and the hosted checker", () => {
  const page = readFileSync(new URL("./public/index.html", import.meta.url), "utf8");
  const apps = page.split('class="apps"')[1].split("</ul>")[0];
  const links = [...apps.matchAll(/href="([^"]+)"/g)].map(match => new URL(match[1].replaceAll("&amp;", "&"), "https://hatchlock.tahmid.space"));
  const [claudeCode, vscode, cursor, claude, codex, github] = links;
  const mcp = "https://hatchlock.tahmid.space/mcp";
  assert.equal(links.length, 6);
  assert.equal(claudeCode.searchParams.get("q"), "/plugin install hatchlock --marketplace tahmidbintaslim/HatchLock");
  assert.equal(vscode.protocol + vscode.pathname, "vscode:mcp/install");
  assert.deepEqual(JSON.parse(decodeURIComponent(vscode.search.slice(1))), { name: "hatchlock", type: "http", url: mcp });
  assert.deepEqual(JSON.parse(atob(cursor.searchParams.get("config"))), { url: mcp });
  assert.equal(claude.searchParams.get("connectorUrl"), mcp);
  assert.match(codex.searchParams.get("prompt"), /codex mcp add hatchlock --url https:\/\/hatchlock\.tahmid\.space\/mcp/);
  const install = readFileSync(new URL("./public/install/index.html", import.meta.url), "utf8");
  assert.ok(install.includes('id="' + github.hash.slice(1) + '"'));
  for (const [, icon] of (page + install).matchAll(/src="(\/brand\/apps\/[^"]+)"/g)) {
    assert.ok(readFileSync(new URL("./public" + icon, import.meta.url)).length, icon);
  }
});
