# HatchLock in Cursor

Choose the local plugin to intercept supported writes. Choose MCP for checks you ask the agent to run. Adding an MCP server alone does not install hooks, rules or skills.

## Try the plugin from source

Use Bash and jq. In a disposable project, start a signed-in Cursor Agent with the absolute path to your trusted HatchLock checkout.

```sh
cursor-agent --plugin-dir /absolute/path/to/HatchLock
```

Ask the agent to use **Write** to create `sample.ts` containing `const x: number = 3;`. Confirm the file on disk. Then request a **Write** of `const x = data as any;` to the same file. Look for a HatchLock denial and verify the original content remains. A refusal by the model before Write, a shell edit or a login prompt does not verify the hook.

The plugin supplies six skills, a project rule and a Write hook. It needs Bash and jq on the agent’s PATH. To block new inline exceptions too, set `HATCHLOCK_ALLOW_INLINE=0` when starting the agent. Continue running your normal CI checks.

## Connect one MCP server

Use either [hosted.json](hosted.json) or [local.json](local.json). In the project’s `.cursor/mcp.json`, merge the selected `hatchlock` entry into `mcpServers`. Keep existing servers. If you already have a HatchLock entry, review it first. Both examples use the same name.

**Hosted** sends the filename and snippets you provide to `https://hatchlock.tahmid.space/mcp`. Use synthetic examples. No package or token is needed.

**Local** runs the pinned npm package on your machine. Install Node.js 20+, Bash and jq. From a trusted project directory, download the package and dependencies once using the same user and npm cache as Cursor.

```sh
npx -y hatchlock-mcp@1.3.1 </dev/null
```

The local configuration runs npx with `--offline` so Cursor can start the server even if its subprocess cannot reach npm. If npm reports a cache miss, repeat the download and verify the npm cache location. Run this from the consuming project, outside HatchLock’s own `mcp/` package directory.

After reviewing the configuration, run these commands from your project.

```sh
cursor-agent mcp enable hatchlock
cursor-agent mcp list-tools hatchlock
```

| Setup | Expected tools | Try `check_suppressions` on `example.ts` |
| --- | --- | --- |
| Hosted | `check_suppressions` | Set `filename` and use `// @ts-ignore` as `proposed`. Expect one finding on line 1. |
| Local npm 1.3.1 | `check_suppressions`, `doctor`, `verify_file`, `verify_project` | Set `path` and use `const x = data as any;` as `new_text`. Expect `blocked: true`. |

Repeat with `const x: number = 3;` to get zero findings or `blocked: false`. The optional baseline is `original` on hosted and `old_text` locally.

If the local `as any` example returns `blocked: false`, stop and check that Bash and `jq` are on the editor’s PATH. The published 1.3.1 package can list tools even when it cannot run checks. Restart the MCP server and repeat both examples before relying on the results.

## Reproduce discovery

Run [tests/cursor-mcp.sh](../../tests/cursor-mcp.sh) from a trusted checkout with Cursor Agent installed. This opt-in test creates temporary profiles, contacts the hosted service and npm, enables only the two example configurations in separate projects, then checks tool names and checker arguments. It does not run a model or verify an authenticated Write. The ordinary shell suite exercises the hook independently.
