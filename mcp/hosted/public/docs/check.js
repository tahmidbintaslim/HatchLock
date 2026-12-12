// Only these two synthetic snippets leave the page, and only on a button click.
const examples = ['// @ts-ignore\nconst n: number = "3";', 'const n: number = 3;'];

export async function checkExamples(send = fetch) {
  const signal = AbortSignal.timeout(30000);
  for (const [index, proposed] of examples.entries()) {
    const id = index + 1;
    const response = await send("/mcp", {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      signal,
      body: JSON.stringify({
        jsonrpc: "2.0", id, method: "tools/call",
        params: { name: "check_suppressions", arguments: { filename: "sample.ts", proposed } },
      }),
    });
    if (!response.ok) throw new Error("Endpoint unavailable");
    const body = await response.json();
    const result = body.result?.structuredContent;
    if (body.id !== id || body.error || body.result?.isError ||
        result?.status !== (index === 0 ? "found" : "clear") ||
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
    status.textContent = "Checking both samples…";
    try {
      await checkExamples(send);
      status.textContent = "2 of 2 passed. HatchLock flagged line 1 in the first sample and found no suppressions in the second.";
    } catch {
      status.textContent = "Could not verify both results. Check your connection and try again.";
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
