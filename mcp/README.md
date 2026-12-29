# hatchlock-mcp

HatchLock's type-safety checks as a local [MCP](https://modelcontextprotocol.io) server. Use it in any editor or agent that supports MCP (Cursor, VS Code, Claude Desktop, Cline, Zed, Kiro, Windsurf/Devin, JetBrains and others) to stop AI-written code from hiding type errors.

It runs on your machine with the compilers you already have. **No network calls, no account, nothing is sent anywhere.**

For clients that support Streamable HTTP, HatchLock also provides a [hosted snippet checker](https://hatchlock.tahmid.space/docs/). The hosted service processes only the snippets you submit. [Watch two example checks](https://hatchlock.tahmid.space/hosted-demo/).

## Tools

| Tool | When the agent should call it | What it does |
| :--- | :--- | :--- |
| `check_suppressions` | Before writing or editing a file | Reports new `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `as any`, `: any`, `# type: ignore`, `# pyright: ignore`, `@phpstan-ignore`, `#[allow(dead_code)]`, `//nolint` |
| `review_staged` | Before committing | Check staged Git blobs for new suppressions and inline exceptions, including edits made outside the editor. |
| `verify_file` | After editing a file | Fast check of that file with local tools (pyright, shellcheck, gofmt, `php -l`, ...) |
| `capture_baseline` | Before the first edit of a task | Records the errors the project compilers report now, in a cache file outside the project |
| `verify_project` | Before saying the task is done | Project compilers (`tsc`, `cargo check`, `go vet`, ...) for languages with uncommitted changes |
| `compare_baseline` | Before saying the task is done | Reruns those compilers and lists the errors the change introduced, the ones it fixed and how many were already there |
| `doctor` | Any time | Which compilers and language servers are available |

All tools except `capture_baseline` are read-only. `capture_baseline` writes only its cache file, never the project. The server also serves HatchLock's skills (`tight-diff`, `optimize`, `architect`, `clean`, `doctor`, `review-staged`) as `skill://` resources.

An MCP server can't force the agent to call it. For blocking that the agent can't skip, use the HatchLock plugin in Claude Code, GitHub Copilot, Cursor, Grok Build or Google Antigravity.

### Reading the local suppression result

The current source checkout returns `status` alongside `blocked`. Only `clear` means the check ran and found no new unapproved matches. Continue running your compiler.

| Status | Blocked | What the agent should do |
| --- | --- | --- |
| `blocked` | true | Review the flagged lines and fix the type. |
| `clear` | false | Continue with normal project checks. |
| `unsupported` | false | Report a skipped file, such as a TypeScript declaration or Markdown file. |
| `disabled` | false | Report that the language was disabled and respect the project setting. |

Published npm 1.3.1 returns only `blocked`. Its false result alone cannot tell you whether a check ran. The [hosted tool](https://hatchlock.tahmid.space/docs/) uses its own result format.

### Did the file check run?

With the source checkout, read `verify_file.status` after an edit. Only `passed` means a checker ran successfully. A `failed` result includes diagnostics. Skips keep the legacy `passed: true` boolean for compatibility. Published npm 1.3.1 lacks the status field.

| Skipped status | Next step |
| --- | --- |
| `missing` | Check the filename and project directory. |
| `symlink` or `outside_project` | Use a regular file inside the project. The edit hook also skips symbolic links to files. |
| `disabled` | Respect the language opt-out. |
| `no_checker` | Check installed tools and configuration. TypeScript uses `verify_project` for changed files. |

### Did a project check run?

In the source checkout, call `verify_project` with the project directory and read `status`. The tool considers staged, unstaged and untracked changes, including files staged before the first commit. Compilers read **the current files on disk**. Use `review_staged` separately to inspect the Git index for suppression patterns.

- `passed` means at least one project check ran and all checks that ran succeeded.
- `failed` includes compiler feedback.
- `unchanged`, `not_git` and `no_checker` mean no check ran. Check for local changes, a Git working tree and enabled project tools.

The compatibility boolean `passed` remains true for skips. Only the status distinguishes those from a completed check. Published npm 1.3.1 lacks this field.

### Checking a partial edit with the local server

In this checkout, pass the replaced fragment as `old_text` and its replacement as `new_text`. For an insertion, set `old_text` to `""`. Omit it only when `new_text` contains the full proposed file, so HatchLock compares against the file on disk.

Changing line endings between CRLF and LF preserves existing directives. Each original line covers one occurrence. For example, inserting a second copy of an existing directive should return `blocked: true`.

```json
{"path":"cart.ts","old_text":"","new_text":"// @ts-ignore legacy"}
```

The published npm package 1.3.1 can miss a second copy even with the full before and after text. For this check, run the local server from the repository after installing its dependencies with `npm ci` in `mcp/`.

## Review an agent handoff before committing

Available from this source checkout. The published 1.3.1 package and hosted snippet checker do not include this tool.

Ask the agent to “Review staged changes in this repository, show new suppressions by file and line, and flag exceptions for human review.” The local MCP server supports `review_staged` with an optional absolute `project_dir`. You can also run the same check from your project with Node 20+ and Git. To compare a whole branch, see [Check a branch or pull request](../README.md#check-a-branch-or-pull-request).

```sh
node /absolute/path/to/HatchLock/mcp/review.mjs
```

```json
{"checked":2,"skipped":0,"count":1,"findings":[{"path":"src/api.ts","line":14,"kind":"exception"}]}
```

Exit 0 means zero findings, 1 means review required and 2 means incomplete. Check the file counts before relying on the result. The tool emits paths and line numbers without source text. It reads the index against HEAD, excluding deleted, unstaged and untracked changes. It skips unsupported file types, symlinks and submodules. An exact Git rename keeps existing suppressions when the extension and rules stay the same. Renaming a declaration file to a checked source file triggers a fresh scan. A move with edits or a whitespace change can still surface an existing suppression. Copied lines count separately. A new `hatchlock-allow` reason still requires review.

The first 50 locations are shown with the full count. Limits are 2,000 supported files, 1 MiB per Git output, 16 MiB across blobs and a 15-second budget for Git operations (60 seconds for a branch). Invalid UTF-8, binary content in supported files and conflicts can make the review incomplete. The scan uses patterns and can match examples in strings or comments.

## Install

Requires Node.js 20+, `bash` and `jq`.

### Generate tested settings for a source checkout

To use all seven tools in Cursor, Claude Desktop or the Cline extension, start in a trusted HatchLock checkout with Git. Run these commands from the repository root.

```sh
npm ci --prefix mcp --include=dev
node mcp/setup.mjs
```

Setup uses the dev dependency for an MCP client. It calls all five tools in a temporary project. It checks two synthetic snippets, a clean shell file, an unchanged Git project, toolchain diagnostics and staged edits. It does not run your project’s compilers. After pulling updates, restart the server to load the checkout’s current scripts and skills, even if you previously ran `npm pack`. It prints local JSON only on success. Merge just the `hatchlock` entry into your editor’s `mcpServers` after checking for an existing entry. Keep these absolute paths private. If Node or the checkout moves, regenerate the settings. The source command does not install an editor plugin or change your settings.

### Verify the editor connection

Tool discovery alone does not verify that the local checker can run. Call `check_suppressions` on a new `example.ts` with `new_text` set to `// @ts-ignore`. Expect `blocked: true`. Repeat with `const x: number = 3;` and expect `blocked: false`.

If both results are clear, check the PATH inherited by the editor, restart the MCP server and retry. The published npm 1.3.1 package can report a clean result when Bash or jq is missing. In this checkout, the three script-backed checks return an MCP tool error for missing prerequisites or an invalid working directory. Treat that as an incomplete check. A missing optional language compiler can still cause a skip.

### Published npm 1.3.1 settings (four tools)

**Cursor** (`.cursor/mcp.json`), **Claude Desktop** (`claude_desktop_config.json`), **Cline**, **Windsurf**:

```json
{
  "mcpServers": {
    "hatchlock": { "command": "npx", "args": ["-y", "hatchlock-mcp@1.3.1"] }
  }
}
```

**VS Code** (`.vscode/mcp.json`):

```json
{
  "servers": {
    "hatchlock": { "type": "stdio", "command": "npx", "args": ["-y", "hatchlock-mcp@1.3.1"] }
  }
}
```

**Zed** (`settings.json`):

```json
{
  "context_servers": {
    "hatchlock": { "command": "npx", "args": ["-y", "hatchlock-mcp@1.3.1"] }
  }
}
```

Tip: add a line to your agent rules such as "Before your first edit, call `capture_baseline`. Before writing code, call `check_suppressions`. Before finishing, call `compare_baseline` and fix every error it lists as new."

### Reading the baseline comparison

`compare_baseline` matches errors by file, error code and message, so code that moved to another line is not reported as new. `new` lists up to 50 errors with their checker, file, line and code; `new_count` has the full count.

| Status | What the agent should do |
| --- | --- |
| `new_errors` | Fix the errors in `new`. They did not exist when the baseline was recorded. |
| `no_new_errors` | The change added no errors. `still_failing` counts errors that were already there. |
| `no_baseline` | Call `capture_baseline` before the next task. |
| `no_checker`, `not_git`, `disabled` | Skipped. Report that no comparison ran. |

## Up-to-date docs

HatchLock checks types; it doesn't fetch documentation. To have the agent read current library docs for each language, also add a docs server such as [Context7](https://github.com/upstash/context7) (`https://mcp.context7.com/mcp`, free API key).

MIT licensed. Source: https://github.com/tahmidbintaslim/HatchLock
