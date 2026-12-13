// Run against HatchLock's stateless JSON endpoint only after a button click.
const examples = ['// @ts-ignore\nconst n: number = "3";', 'const n: number = 3;'];
const protocolVersion = "2025-11-25";

export async function checkExamples(send = fetch, progress = () => {}) {
  const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  async function request(id, method, params) {
    const response = await send("/mcp", {
      method: "POST", credentials: "omit", redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: { ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    if (!response.ok) throw new Error("Endpoint unavailable");
    if (id === undefined) {
      if (response.status !== 202) throw new Error("Notification not accepted");
      return;
    }
    const body = await response.json();
    if (body.jsonrpc !== "2.0" || body.id !== id || body.error || !body.result || body.result.isError) {
      throw new Error("Unexpected MCP response");
    }
    return body.result;
  }

  progress("the MCP connection");
  const server = await request(1, "initialize", {
    protocolVersion, capabilities: {}, clientInfo: { name: "hatchlock-docs", version: "1.0.0" },
  });
  if (server.protocolVersion !== protocolVersion || server.serverInfo?.name !== "hatchlock" ||
      !server.capabilities?.tools) throw new Error("Unexpected server");
  headers["MCP-Protocol-Version"] = protocolVersion;
  await request(undefined, "notifications/initialized");

  progress("the read-only checker");
  const { tools } = await request(2, "tools/list", {});
  const tool = tools.find(item => item.name === "check_suppressions");
  if (tool?.annotations?.readOnlyHint !== true || tool.annotations.destructiveHint !== false) {
    throw new Error("Missing read-only checker");
  }

  for (const [index, proposed] of examples.entries()) {
    progress("sample " + (index + 1));
    const { structuredContent: result } = await request(index + 3, "tools/call", {
      name: "check_suppressions", arguments: { filename: "sample.ts", proposed },
    });
    if (result?.status !== (index === 0 ? "found" : "clear") ||
        result.count !== (index === 0 ? 1 : 0) ||
        !Array.isArray(result.lines) || result.lines.length !== result.count ||
        (index === 0 && result.lines[0] !== 1)) {
      throw new Error("Unexpected checker result");
    }
  }
}

export function setupCheck(button, status, send = fetch) {
  button.addEventListener("click", async () => {
    if (button.disabled) return;
    button.disabled = true;
    let stage = "the MCP connection";
    try {
      await checkExamples(send, step => {
        stage = step;
        status.textContent = "Checking " + step + "…";
      });
      status.textContent = "2 of 2 passed. The read-only tool flagged line 1 in sample 1 and found no suppressions in sample 2. Now try it in your client.";
    } catch {
      status.textContent = "Could not verify " + stage + ". Check your connection and try again.";
    } finally {
      button.disabled = false;
      button.textContent = "Run again";
    }
  });
  button.hidden = false;
}

if (typeof document !== "undefined") {
  setupCheck(document.querySelector("#run-check"), document.querySelector("#check-status"));
}
