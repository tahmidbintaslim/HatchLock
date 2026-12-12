# Install HatchLock in Cline

Choose one connection per profile. Both use the server name `hatchlock`. If an entry already exists, check its transport before making changes and preserve the other servers.

## Local checks

Use the local server to check code on your machine and run project tools. You need Node.js 20 or newer, npm with `npx`, Bash and `jq` on the PATH available to Cline. On Windows use WSL or Git Bash. The first launch downloads the pinned package and its dependencies from npm. HatchLock needs no account or API key.

With Cline CLI, run this command and confirm the displayed settings.

```sh
cline mcp install hatchlock -- npx -y hatchlock-mcp@1.3.1
```

In the Cline extension, open MCP Servers and edit `cline_mcp_settings.json`. Merge only the `hatchlock` entry into the existing `mcpServers` object. For a new settings file use the full example.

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

Restart the server and verify that version 1.3.1 lists four tools — `check_suppressions`, `verify_file`, `verify_project` and `doctor`.

Ask Cline to call `check_suppressions` twice with `path` set to `example.ts`. Use `const x = data as any;` for `new_text` first and expect `blocked: true`. Then try `const x: number = 3;` and expect `blocked: false`. Run `doctor` to see which local compilers and language servers are available.

## Hosted snippet checks

For a read-only check of snippets you choose to send to HatchLock, use the hosted connection. It requires no npm package or token.

```sh
cline mcp install hatchlock --transport http https://hatchlock.tahmid.space/mcp
```

In a client with a remote server form, select Streamable HTTP and enter `https://hatchlock.tahmid.space/mcp`. This connection exposes one tool, `check_suppressions`. Use `filename` and `proposed` here. Include `original` to compare against an earlier version.

Ask Cline to check `// @ts-ignore` in `example.ts`. Expect one finding on line 1. Try `const x: number = 3;` and expect zero findings. Run your project type checker separately.
