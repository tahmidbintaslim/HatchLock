import { timingSafeEqual } from "node:crypto";
import { GET as handleGet, POST as handlePost } from "./mcp.js";

function gatewayRequest(request, handle) {
  const token = Buffer.from(request.headers.get("x-mcprush-token") ?? "");
  const configured = [process.env.MCPRUSH_TOKEN, process.env.MCPRUSH_TOKEN_NEXT];
  const authenticated = token.length > 0 && configured.some(value => {
    if (!value) return false;
    const expected = Buffer.from(value);
    return token.length === expected.length && timingSafeEqual(token, expected);
  });

  if (!authenticated) {
    return Response.json({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32001, message: "A valid MCPRush gateway token is required." },
    }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const headers = new Headers(request.headers);
  headers.delete("x-mcprush-token");
  return handle(new Request(request, { headers }));
}

export function POST(request) {
  return gatewayRequest(request, handlePost);
}

export function GET(request) {
  return gatewayRequest(request, handleGet);
}

export const DELETE = GET;
