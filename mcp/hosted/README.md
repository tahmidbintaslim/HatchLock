# HatchLock hosted MCP

The public HTTPS service provides `check_suppressions` for bounded snippets supplied by the caller. It identifies newly added type-checker and linter suppression patterns and returns a count and up to ten line numbers. The filename selects the language rules. The existing local HatchLock MCP server provides compiler and project checks.

The service accepts MCP Streamable HTTP requests at `/mcp`. It uses no accounts or storage and does not log submitted snippets. The hosted privacy policy is served from `/privacy.html`.

## Compare repeated suppressions

Each exact suppression line in `original` accounts for one occurrence in `proposed`, in order. Moving a line or changing CRLF to LF preserves it. Additional copies count as new. The checker reports up to ten line numbers and includes all findings in the count.

For example, call `check_suppressions` with this input. The second directive is new, so the result is `{"status":"found","count":1,"lines":[3]}`.

```json
{
  "filename": "example.ts",
  "original": "// @ts-ignore\noldCall();",
  "proposed": "// @ts-ignore\noldCall();\n// @ts-ignore\nnewCall();"
}
```

## MCPRush gateway

MCPRush connects to `https://hatchlock.tahmid.space/mcp/mcprush` over Streamable HTTP. Its gateway sends a listing-specific credential in the `x-mcprush-token` header. Store the token from Publisher Studio as the sensitive production environment variable `MCPRUSH_TOKEN` and deploy. The gateway route returns HTTP 401 when its credential is missing or invalid, including when no token is configured. After deployment, run the endpoint check and submit the connection for review in Publisher Studio.

Studio switches tokens immediately when rotation is confirmed. Keep the previous credential in `MCPRUSH_TOKEN`, save the replacement as `MCPRUSH_TOKEN_NEXT` and redeploy promptly. New gateway calls may fail until that deployment is ready. Once Studio validates the replacement, move it to `MCPRUSH_TOKEN`, remove `MCPRUSH_TOKEN_NEXT` and deploy again. The `/mcp` endpoint remains available for direct clients and existing directory listings.

## Develop and test

Run `npm ci` and `npm test` in this directory. Set `HATCHLOCK_MCP_TEST_URL` to run the same protocol and tool tests against a deployed HTTPS endpoint. Review fixture snippets are in `review-cases.json`.

Deploy this directory as a standalone Node.js Vercel project with a public production domain. Set `OPENAI_DOMAIN_CHALLENGE` in the production environment to the exact token shown in the OpenAI submission portal, then redeploy. The challenge route returns the configured token as plain text.

## User sign-in with OAuth

The protected resource at `/api/oauth-mcp` serves the same read-only snippet checker. Its challenge advertises the resource metadata at `/.well-known/oauth-protected-resource/api/oauth-mcp`. The separate `/mcp` endpoint remains public. This service delegates account sign-in and token issuance to a configured authorization server.

1. Register the API audience `https://hatchlock.tahmid.space/api/oauth-mcp` and scope `suppressions:check` in the publisher's identity-provider tenant. Configure RFC 9068 access tokens signed with RS256, type `at+jwt`, and the API audience. The provider must support the OAuth authorization-code flow with PKCE S256 and RFC 8707 resource indicators.
2. Configure the client registration method supported by the provider and the MCP client. For Claude, test with a custom connector before updating the directory submission.
3. Set `HATCHLOCK_OAUTH_ISSUER` to the authorization server's exact HTTPS issuer, including its trailing slash when applicable. Set `HATCHLOCK_OAUTH_JWKS_URL` to the HTTPS key-set URI from that issuer's discovery document and redeploy. Both settings are public provider identifiers. The signing keys stay with the provider.
4. Connect using the protected resource URL, sign in, grant the checker scope, and run a synthetic snippet. The endpoint returns HTTP 503 while unconfigured, 401 when a bearer token is missing or invalid, and 403 when the requested scope was not granted.
