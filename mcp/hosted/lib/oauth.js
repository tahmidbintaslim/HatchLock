import { createRemoteJWKSet, errors, jwtVerify } from "jose";

export const resource = "https://hatchlock.tahmid.space/api/oauth-mcp";
export const scope = "suppressions:check";
const metadata = "https://hatchlock.tahmid.space/.well-known/oauth-protected-resource/api/oauth-mcp";

export function getOAuthConfig(env = process.env) {
  if (!env.HATCHLOCK_OAUTH_ISSUER || !env.HATCHLOCK_OAUTH_JWKS_URL) return null;
  try {
    const issuer = new URL(env.HATCHLOCK_OAUTH_ISSUER);
    const keys = new URL(env.HATCHLOCK_OAUTH_JWKS_URL);
    if ([issuer, keys].some(url => url.protocol !== "https:" || url.username || url.password || url.hash || url.search)) return null;
    return { issuer: env.HATCHLOCK_OAUTH_ISSUER, keys };
  } catch {
    return null;
  }
}

export function unavailable() {
  return Response.json({ error: "temporarily_unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
}

function challenge(status, error) {
  const parts = [`resource_metadata="${metadata}"`, `scope="${scope}"`];
  if (error) parts.push(`error="${error}"`);
  return Response.json({ error: error || "unauthorized" }, {
    status,
    headers: { "Cache-Control": "no-store", "WWW-Authenticate": "Bearer " + parts.join(", ") },
  });
}

// Keep jose's JWKS cache across requests. Only deployment configuration supplies its URL.
let cached;
function trustedKeys(url) {
  if (cached?.url !== url.href) cached = { url: url.href, resolve: createRemoteJWKSet(url) };
  return cached.resolve;
}

export async function authorize(request, config = getOAuthConfig(), resolveKey) {
  if (!config) return unavailable();
  const header = request.headers.get("Authorization");
  if (!header) return challenge(401);
  const match = /^Bearer ([A-Za-z0-9._~-]+)$/i.exec(header);
  if (!match) return challenge(401, "invalid_token");

  try {
    const { payload } = await jwtVerify(match[1], resolveKey ?? trustedKeys(config.keys), {
      issuer: config.issuer, audience: resource, algorithms: ["RS256"], typ: "at+jwt",
      requiredClaims: ["sub", "iat", "exp"],
    });
    if (typeof payload.scope !== "string" || !payload.scope.split(" ").includes(scope)) {
      return challenge(403, "insufficient_scope");
    }
    return null;
  } catch (error) {
    if (error instanceof errors.JWTClaimValidationFailed || error instanceof errors.JWTExpired
      || error instanceof errors.JWSInvalid || error instanceof errors.JWTInvalid
      || error instanceof errors.JOSEAlgNotAllowed || error instanceof errors.JOSENotSupported
      || error instanceof errors.JWSSignatureVerificationFailed || error instanceof errors.JWKSNoMatchingKey) {
      return challenge(401, "invalid_token");
    }
    return unavailable();
  }
}
