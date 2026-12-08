import * as mcp from "./mcp.js";
import { authorize } from "../lib/oauth.js";

export async function POST(request) {
  return (await authorize(request)) ?? mcp.POST(request);
}

export async function GET(request) {
  return (await authorize(request)) ?? mcp.GET(request);
}

export const DELETE = GET;
