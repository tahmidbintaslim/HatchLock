# HatchLock in Cursor

Choose the local plugin to intercept supported writes. Choose MCP for checks you ask the agent to run. Adding an MCP server alone does not install hooks, rules or skills.

## Try the plugin from source

First, run this offline check from the root of the trusted checkout you intend to load.

```sh
bash scripts/check-cursor.sh
```

This checks the manifest and runs the Write hook in a temporary directory. It expects a typed value to pass and an `as any` rewrite to be denied on line 1. It needs Bash and jq. It does not start Cursor, require a login or change editor settings.

If the check fails, verify that jq is on PATH and TypeScript is enabled in HatchLock. Without jq the normal hook silently skips checks, so a successful write alone proves little. The editor can use a different PATH from your terminal.

Next, confirm Cursor loads the plugin. In a disposable project, start a signed-in Cursor Agent with the absolute path to your trusted HatchLock checkout.

```sh
cursor-agent --plugin-dir /absolute/path/to/HatchLock
```

Ask the agent to use **Write** to create `sample.ts` containing `const x: number = 3;`. Confirm the file on disk. Then request a **Write** of `const x = data as any;` to the same file. Look for a HatchLock denial and verify the original content remains. A refusal by the model before Write, a shell edit or a login prompt does not verify the hook.

The plugin supplies six skills, a project rule and a Write hook. It needs Bash and jq on the agent’s PATH. To block new inline exceptions too, set `HATCHLOCK_ALLOW_INLINE=0` when starting the agent. Continue running your normal CI checks.

## Connect one MCP server

Choose [hosted snippets](hosted.json), [local npm](local.json) or [local source with staged review](source.json). All three use the name `hatchlock`. In the project’s `.cursor/mcp.json`, merge just the selected entry into `mcpServers`. Preserve other servers and review any existing HatchLock entry before changing it.

**Hosted** sends the filename and snippets you provide to `https://hatchlock.tahmid.space/mcp`. Use synthetic examples. No package or token is needed.

**Local npm** runs the pinned npm package on your machine. Install Node.js 20+, Bash and jq. From a trusted project directory, download the package and dependencies once using the same user and npm cache as Cursor.

```sh
npx -y hatchlock-mcp@1.3.1 </dev/null
```

The local configuration runs npx with `--offline` so Cursor can start the server even if its subprocess cannot reach npm. If npm reports a cache miss, repeat the download and verify the npm cache location. Run this from the consuming project, outside HatchLock’s own `mcp/` package directory.

**Local source** adds `review_staged` for a pre-commit check, including changes made from a shell. Use a trusted HatchLock checkout, Node.js 20+, Bash, jq and Git with `--no-lazy-fetch` support. From the checkout root, install dependencies and generate settings for this machine.

```sh
npm ci --prefix mcp --include=dev
node mcp/setup.mjs
```

The second command starts the local server in a temporary project. It calls all five tools, including a check of a clean shell file and a staged change before and after a fix. When those checks pass, it prints JSON with absolute paths for Node and HatchLock. Merge only the `hatchlock` entry into your project’s `.cursor/mcp.json`. Do not redirect output over your settings. The command leaves editor settings untouched.

For manual setup use [source.json](source.json) and replace the placeholder with the absolute path to `mcp/index.mjs`. Keep machine-specific paths out of shared commits. Restart the server after changing the checkout. Check the connection in Cursor too, since it may have a different PATH.

### Check the connection

After reviewing the configuration, run these commands from the project you want to check.

```sh
cursor-agent mcp enable hatchlock
cursor-agent mcp list-tools hatchlock
```

| Setup | Expected tools | Try `check_suppressions` on `example.ts` |
| --- | --- | --- |
| Hosted | `check_suppressions` | Set `filename` and use `// @ts-ignore` as `proposed`. Expect one finding on line 1. |
| Local npm 1.3.1 | `check_suppressions`, `doctor`, `verify_file`, `verify_project` | Set `path` and use `const x = data as any;` as `new_text`. Expect `blocked: true`. |
| Local source | The four local tools plus `review_staged (project_dir)` | Use the same arguments and result as local npm. |

Repeat with `const x: number = 3;` to get zero findings or `blocked: false`. The optional baseline is `original` on hosted and `old_text` locally.

With local source, also check `status`. Expect `blocked` then `clear`. Repeat the first example with `example.d.ts` and expect `unsupported`. That file was skipped. The published npm 1.3.1 tool lacks this status field.

If the local `as any` example returns `blocked: false`, stop and check that Bash and `jq` are on the editor’s PATH. The published 1.3.1 package can list tools even when it cannot run checks. Restart the MCP server and repeat both examples before relying on the results.

## Confirm that a file check ran

With the local source connection, ask Cursor to call `verify_file` on a missing file in a disposable project. Expect `status: missing`. Check an existing TypeScript file and expect `no_checker` because TypeScript needs a project check. Neither result confirms a successful check, even though the compatibility field `passed` is true. Only `status: passed` confirms success. [Read the local status guide](../../mcp/README.md#did-the-file-check-run).

## Review staged changes

Only the source connection includes this tool. In a disposable Git repository, create a small staged change and leave a different version on disk.

```sh
cd "$(mktemp -d)" || exit 1
pwd
git init -q
printf '%s\n' '// @ts-ignore' 'example();' > sample.ts
git add sample.ts
printf '%s\n' 'const x: number = 3;' > sample.ts
git diff --cached
```

Open that demo repository in Cursor with the source connection enabled. Use this prompt.

> Call HatchLock’s `review_staged` with the absolute path to this repository as `project_dir`. Report checked and skipped files and findings by path and line. Leave the files and index untouched.

Expect one checked file, zero skipped and one suppression on line 1 of `sample.ts`. The editor shows typed code, but the index still contains the directive. Stage the correction with `git add sample.ts` and repeat. Expect one checked file with zero findings. Run your normal type checker separately.

## Reproduce discovery

After installing source dependencies, run `./tests/cursor-mcp.sh --source-only` from the HatchLock root to test local source discovery. Run [the script](../../tests/cursor-mcp.sh) without arguments to also check the hosted service and npm. Each setup uses its own temporary profile. These checks exercise tool discovery and argument names. The shell suite tests the Write hook separately. A signed-in agent edit is still required to verify the full Write flow.
