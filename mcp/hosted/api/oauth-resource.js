import { getOAuthConfig, resource, scope, unavailable } from "../lib/oauth.js";

export function GET() {
  const config = getOAuthConfig();
  if (!config) return unavailable();
  return Response.json({
    resource,
    authorization_servers: [config.issuer],
    scopes_supported: [scope],
    bearer_methods_supported: ["header"],
  }, { headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } });
}
