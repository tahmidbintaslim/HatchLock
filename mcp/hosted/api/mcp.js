import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { checkSuppressions } from "../suppressions.js";

const maxRequestBytes = 320_000;
const allowedOrigins = new Set(["https://hatchlock.tahmid.space", "https://chatgpt.com", "https://platform.openai.com"]);
const codeSnippet = z.string().max(20_000);
const suppressionCheckTitle = "Check a proposed edit for suppressions";

function createServer() {
  const server = new McpServer({ name: "hatchlock", version: "1.3.2" }, {
    instructions: "Use HatchLock to check a short proposed code edit for new suppression patterns. Only send snippets the user explicitly asks HatchLock to check, along with a sample filename if possible. Do not send secrets or unrelated source code. A clear result is a pattern check, not a compiler result.",
  });

  server.registerTool("check_suppressions", {
    title: suppressionCheckTitle,
    description: "Compare explicitly supplied code snippets and report line numbers for newly introduced type-checker and linter suppression patterns. Pass a filename only to select the language. Supports JavaScript, TypeScript, Vue, Svelte, Astro, Python, PHP, Rust, Go, Java, Kotlin, C#, Swift, Ruby, Dart, Shell, C, C++, Elixir, Lua, Terraform and R. Send only the relevant snippet without credentials or secrets.",
    inputSchema: {
      filename: z.string().trim().min(1).max(128).regex(/^[^/\\\u0000-\u001f\u007f]+$/u).describe("Filename only, such as sample.ts. This selects rules without opening a file."),
      proposed: codeSnippet.describe("The explicitly supplied proposed code snippet."),
      original: codeSnippet.optional().describe("The explicitly supplied original snippet for comparison."),
    },
    outputSchema: {
      status: z.enum(["found", "clear", "unsupported"]),
      count: z.number().int().nonnegative(),
      lines: z.array(z.number().int().positive()).max(10),
    },
    annotations: {
      title: suppressionCheckTitle,
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
      idempotentHint: true,
    },
  }, input => {
    const result = checkSuppressions(input);
    const messages = {
      unsupported: "HatchLock has no suppression rules for this filename.",
      clear: "No new suppression patterns detected in the supplied snippet.",
      found: `Found ${result.count} line(s) with new suppression patterns. Flagged line numbers (up to 10): ${result.lines.join(", ")}.`,
    };
    return { content: [{ type: "text", text: messages[result.status] }], structuredContent: result };
  });

  return server;
}

function httpError(status, message, headers = {}) {
  return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message } }, { status, headers });
}

export async function POST(request) {
  const origin = request.headers.get("origin");
  // Same origin: the page's own checker, also on preview deployments.
  if (origin && origin !== new URL(request.url).origin && !allowedOrigins.has(origin)) {
    return httpError(403, "Origin is not supported.");
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return httpError(415, "Send an application/json request.");
  }
  if (!request.body || Number(request.headers.get("content-length")) > maxRequestBytes) {
    return httpError(request.body ? 413 : 400, "A bounded JSON request body is required.");
  }

  let parsedBody;
  const reader = request.body.getReader();
  try {
    let bytes = 0;
    let body = "";
    const decoder = new TextDecoder("utf-8", { fatal: true });
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      bytes += chunk.value.byteLength;
      if (bytes > maxRequestBytes) {
        await reader.cancel();
        return httpError(413, "Request body is too large.");
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    parsedBody = JSON.parse(body + decoder.decode());
  } catch {
    return httpError(400, "Invalid JSON request.");
  } finally {
    reader.releaseLock();
  }
  if (Array.isArray(parsedBody)) return httpError(400, "Send one MCP request at a time.");

  const server = createServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  try {
    await server.connect(transport);
    return await transport.handleRequest(request, { parsedBody });
  } finally {
    await server.close();
  }
}

export function GET() {
  return httpError(405, "Use POST for this stateless MCP endpoint.", { Allow: "POST" });
}

export const DELETE = GET;
