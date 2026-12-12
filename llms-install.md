# Installing hatchlock-mcp in Cline

HatchLock's MCP server runs locally over stdio. It needs no API key, no account and no network access.

## Requirements

- Node.js 20 or newer
- `bash` and `jq` on the PATH (Windows: use WSL or Git Bash)

## Configuration

Add this entry to `cline_mcp_settings.json`:

```json
{
  "mcpServers": {
    "hatchlock": {
      "command": "npx",
      "args": ["-y", "hatchlock-mcp@1.3.1"],
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

No environment variables are required.

## Check that it works

1. Restart the server from Cline's MCP Servers view. It should list four tools: `check_suppressions`, `verify_file`, `verify_project` and `doctor`.
2. Ask Cline: "Use hatchlock check_suppressions on `const x = data as any;` in a file named example.ts." The result should report one `as any` finding.
3. Ask Cline: "Run hatchlock doctor." It lists which compilers and language servers are available on this machine.

## Optional: hosted checker

Clients that support Streamable HTTP can use the hosted, read-only snippet checker at `https://hatchlock.tahmid.space/mcp` instead. It offers only `check_suppressions` and processes only the snippets you send.

## Recommended rule

Add this to your Cline rules so the agent calls the tools: "Before writing code, call `check_suppressions`; before finishing, call `verify_project`."
