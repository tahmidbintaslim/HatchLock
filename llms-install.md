# Install HatchLock in Cline

Choose **one** connection per profile. Hosted checks the snippets you submit. Local can also run your project tools. Both use the name `hatchlock`.

## Check before installing

In Cline CLI, run `cline config --json` and inspect the `mcp` list locally. In the extension, inspect MCP Servers. If `hatchlock` is already present, check its settings, even if it is disabled. Reuse the matching connection. If the transport differs, stop and confirm which connection to keep before changing anything. Keep all unrelated entries.

Do not run both install commands in one profile. With Cline CLI 3.0.76, `--yes` can replace an existing connection of the same name without warning. The commands below open the wizard for review. After installing, verify that `hatchlock` is enabled and the description in `cline config --json` starts with `stdio` for local or `streamableHttp` for hosted.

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

If the local `as any` example returns `blocked: false`, stop and check that Bash and `jq` are on the editor’s PATH. The published 1.3.1 package can list tools even when it cannot run checks. Restart the MCP server and repeat both examples before relying on the results.

## Optional local source setup for the Cline extension

For staged review, use this option instead of npm 1.3.1 or hosted MCP. From the root of a trusted HatchLock checkout with Node 20+, Bash, jq and recent Git with `--no-lazy-fetch`, run the following.

```sh
npm ci --prefix mcp --include=dev
node mcp/setup.mjs
```

The second command tests synthetic snippets and staged changes in a temporary project. It prints the server settings after the checks pass. Merge only the generated `hatchlock` entry into the extension's existing `mcpServers`. Keep automatic approvals off. Restart the server and confirm that seven tools appear, including `review_staged` and `compare_baseline`. Use the local snippet examples above to verify the connection inside Cline.

## Hosted snippet checks

For a read-only check of snippets you choose to send to HatchLock, use the hosted connection. It requires no npm package or token.

```sh
cline mcp install hatchlock --transport http https://hatchlock.tahmid.space/mcp
```

In a client with a remote server form, select Streamable HTTP and enter `https://hatchlock.tahmid.space/mcp`. This connection exposes one tool, `check_suppressions`. Use `filename` and `proposed` here. Include `original` to compare against an earlier version.

Ask Cline to check `// @ts-ignore` in `example.ts`. Expect one finding on line 1. Try `const x: number = 3;` and expect zero findings. Run your project type checker separately.
