# HatchLock hosted MCP

The public HTTPS service provides `check_suppressions` for bounded snippets supplied by the caller. It identifies newly added type-checker and linter suppression patterns and returns a count and up to ten line numbers. The filename selects the language rules. The existing local HatchLock MCP server provides compiler and project checks.

The service accepts MCP Streamable HTTP requests at `/mcp`. It uses no accounts or storage and does not log submitted snippets. The hosted privacy policy is served from `/privacy.html`.

## Develop and test

Run `npm ci` and `npm test` in this directory. Set `HATCHLOCK_MCP_TEST_URL` to run the same protocol and tool tests against a deployed HTTPS endpoint. Review fixture snippets are in `review-cases.json`.

Deploy this directory as a standalone Node.js Vercel project with a public production domain. Set `OPENAI_DOMAIN_CHALLENGE` in the production environment to the exact token shown in the OpenAI submission portal, then redeploy. The challenge route returns the configured token as plain text.
