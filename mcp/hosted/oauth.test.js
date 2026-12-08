import assert from "node:assert/strict";
import { test } from "node:test";
import { generateKeyPair, SignJWT } from "jose";
import { authorize, getOAuthConfig, resource, scope } from "./lib/oauth.js";
import { POST } from "./api/oauth-mcp.js";
import { GET as metadata } from "./api/oauth-resource.js";

const issuer = "https://identity.example/";
const config = { issuer, keys: new URL("https://identity.example/jwks") };
const { publicKey, privateKey } = await generateKeyPair("RS256");

function token(overrides = {}, type = "at+jwt", key = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ sub: "test-user", iss: issuer, aud: resource, scope, iat: now, exp: now + 60, ...overrides })
    .setProtectedHeader({ alg: "RS256", typ: type }).sign(key);
}

function request(value) {
  return new Request(resource, { method: "POST", headers: value ? { Authorization: "Bearer " + value } : {} });
}

test("deployment requires a trusted HTTPS issuer and key set", () => {
  assert.equal(getOAuthConfig({}), null);
  assert.equal(getOAuthConfig({ HATCHLOCK_OAUTH_ISSUER: issuer, HATCHLOCK_OAUTH_JWKS_URL: "http://example.org/keys" }), null);
});

test("resource discovery points clients to the configured issuer", async t => {
  const previous = {
    issuer: process.env.HATCHLOCK_OAUTH_ISSUER,
    keys: process.env.HATCHLOCK_OAUTH_JWKS_URL,
  };
  t.after(() => {
    for (const [key, value] of [["HATCHLOCK_OAUTH_ISSUER", previous.issuer], ["HATCHLOCK_OAUTH_JWKS_URL", previous.keys]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  delete process.env.HATCHLOCK_OAUTH_ISSUER;
  assert.equal(metadata().status, 503);
  process.env.HATCHLOCK_OAUTH_ISSUER = issuer;
  process.env.HATCHLOCK_OAUTH_JWKS_URL = config.keys.href;
  const response = metadata();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    resource, authorization_servers: [issuer], scopes_supported: [scope], bearer_methods_supported: ["header"],
  });
});

test("OAuth failure is closed and configured endpoint advertises discovery", async () => {
  assert.equal((await authorize(request(), null)).status, 503);
  const response = await authorize(request(), config);
  assert.equal(response.status, 401);
  assert.match(response.headers.get("WWW-Authenticate"), /resource_metadata="https:\/\/hatchlock\.tahmid\.space\/\.well-known\/oauth-protected-resource\/api\/oauth-mcp"/);
  // Exercise the Vercel entry point without a bearer token.
  assert.ok([401, 503].includes((await POST(request())).status));
});

test("accept a scoped resource-specific access token and reject unrelated or expired credentials", async () => {
  assert.equal(await authorize(request(await token()), config, publicKey), null);
  for (const claims of [{ aud: "another-resource" }, { iss: "https://another.example/" }, { exp: 1 }]) {
    assert.equal((await authorize(request(await token(claims)), config, publicKey)).status, 401);
  }
  assert.equal((await authorize(request(await token({}, "JWT")), config, publicKey)).status, 401);
  const other = await generateKeyPair("RS256");
  assert.equal((await authorize(request(await token({}, "at+jwt", other.privateKey)), config, publicKey)).status, 401);
  assert.equal((await authorize(request(await token({ scope: "other" })), config, publicKey)).status, 403);
});
