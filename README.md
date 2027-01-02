<p align="center">
  <a href="https://hatchlock.tahmid.space/"><img src="https://hatchlock.tahmid.space/brand/social.jpg" alt="HatchLock" width="100%"></a>
</p>

# HatchLock

[![CI](https://github.com/tahmidbintaslim/HatchLock/actions/workflows/ci.yml/badge.svg)](https://github.com/tahmidbintaslim/HatchLock/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/tahmidbintaslim/HatchLock)](https://github.com/tahmidbintaslim/HatchLock/releases)
[![License: MIT](https://img.shields.io/github/license/tahmidbintaslim/HatchLock)](LICENSE)
[![Stars](https://img.shields.io/github/stars/tahmidbintaslim/HatchLock?style=flat)](https://github.com/tahmidbintaslim/HatchLock/stargazers)

**Did your coding agent fix the error or hide it?** Adding `// @ts-ignore` can make a type error disappear while the code still adds 1 to the string `"3"` and produces `"31"`. HatchLock flags the new comment so you can ask the agent to fix the value.

[Try the live examples](https://hatchlock.tahmid.space/hosted-demo/) in TypeScript, Python and Go. No installation or account required.

Use HatchLock if you want to catch new exceptions during agent edits while leaving existing ones alone. If your lint rules already do that when you need them to, you may not need another tool. Keep your compiler and tests.

[Website](https://hatchlock.tahmid.space/) · [API and MCP docs](https://hatchlock.tahmid.space/docs/) · [Walkthrough](https://hatchlock.tahmid.space/hosted-demo/) · [Privacy](https://hatchlock.tahmid.space/privacy.html) · [Contact](https://hatchlock.tahmid.space/contact/) · [MIT license](LICENSE)

| Choose | Use it for |
| --- | --- |
| **Hosted MCP** | Compare two snippets and get the count and line numbers of newly introduced suppressions. The hosted server reads only the text you send. |
| **[Local MCP](mcp/)** | Run the snippet checker, file checks, project compilers and environment diagnostics on your machine. |
| **Claude Code plugin** | Check edits before writing and run local compilers after changes. Install instructions follow below. |

## Try the hosted checker

Connect a compatible MCP client to `https://hatchlock.tahmid.space/mcp` using Streamable HTTP. This public snippet checker accepts requests without credentials. In Claude Code, run:

```bash
claude mcp add --transport http hatchlock https://hatchlock.tahmid.space/mcp
```

Call `check_suppressions` with `filename`, `proposed` and optionally `original`. The filename selects language rules and the original snippet establishes which suppressions already exist. Adding `// @ts-ignore` on the first line of a TypeScript edit returns `{"status":"found","count":1,"lines":[1]}`.

[Run the demo](https://hatchlock.tahmid.space/hosted-demo/) · [Flagged snippet](https://hatchlock.tahmid.space/hosted-demo/flagged.png) · [Clean edit](https://hatchlock.tahmid.space/hosted-demo/clean.png) · [LLM reference](https://hatchlock.tahmid.space/llms.txt)

For publisher-managed integrations, the hosted server also supports a token-checked MCPRush gateway and an OAuth resource for deployments with an identity provider. The [deployment guide](mcp/hosted/README.md) covers credentials, scopes and token rotation.

## Install

```bash
claude plugin marketplace add tahmidbintaslim/HatchLock
```

```bash
claude plugin install hatchlock@hatchlock-marketplace
```

Or run from a local clone:

```bash
git clone https://github.com/tahmidbintaslim/HatchLock.git
```

```bash
claude --plugin-dir ./HatchLock
```

### Updating

Third-party marketplaces do not auto-update by default:

```bash
claude plugin marketplace update hatchlock-marketplace
```

---

## How it works

HatchLock checks code at four points, and [once more in CI](#check-a-branch-or-pull-request) if you want:

| Stage | Hook | What happens |
| :--- | :--- | :--- |
| **Session start** | `SessionStart` (in the background) | The project compilers run once and their errors are saved outside the project as the session's baseline, with a copy of the source files that have uncommitted changes. |
| **Before each write** | `PreToolUse` on `Write`/`Edit`/`NotebookEdit` | The new text is scanned for escape hatches. If one is found, the write is **blocked** and Claude is told to fix the type instead. |
| **After each edit** | `PostToolUse` on `Write`/`Edit` | A fast syntax/type check runs on that one file. Errors go back to Claude. |
| **End of each turn** | `Stop` | Whole-project compilers run once for each language with uncommitted changes. Errors make Claude continue and fix them (at most once per turn, never a loop). With a baseline, only errors this session introduced count, and Claude is told they are new. New escape hatches that reached a file without the edit hook, for example through a shell command, are reported too. |

### Errors that were already there

Coding agents often meet a failing build and say the errors were there before they started, even when their own change caused them. The opposite also happens: an agent spends a turn fixing old errors nobody asked about.

At the start of each Claude Code session, HatchLock records the errors that `tsc`, `cargo check`, `go vet`, `dotnet build` and `swift build` report. At the end of each turn it compares against that record:

- **New errors** block the turn. Claude is told the session introduced them, so it cannot describe them as pre-existing.
- **Errors that were already there** are counted but do not block.
- **Fixed errors** are counted.

Errors are matched by file, error code and message, not by line number, so an edit that moves code up or down does not turn an old error into a new one. If files change while the baseline runs, HatchLock drops it and every error counts, as before. Resumed sessions keep their first baseline. `javac` and `terraform validate` check only the files you changed, so their errors always count.

Set `HATCHLOCK_BASELINE=0` to count every error, as in earlier versions. This also turns off the check for code written by shell commands. Other agents can use the `capture_baseline` and `compare_baseline` MCP tools.

### Blocked escape hatches

| Language | Blocked |
| :--- | :--- |
| TypeScript, Vue, Svelte, Astro | `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `as any`, `: any`, `<any>`, `Record<string, any>`, `as never`, `as unknown as T`, and everything in the JavaScript row |
| JavaScript | `eslint-disable`, `biome-ignore`, `oxlint-disable`, `@ts-nocheck`, `@type {any}`, `it.skip`, `it.only`, `xit`, `fdescribe`, an empty `catch {}` block, an assertion that cannot fail such as `expect(true).toBe(true)` |
| Python (incl. notebooks) | `# type: ignore`, `# noqa`, `# pyright: ignore`, `# pylint: disable`, `# mypy: ignore-errors`, `cast(Any, …)`, skipped and `xfail` tests, `except: pass`, `assert True` |
| PHP | `@phpstan-ignore`, `@psalm-suppress`, `phpcs:ignore`, an empty `catch` block |
| Rust | `#[allow(…)]`, `#[expect(…)]`, `#[ignore]` |
| Go | `//nolint`, `//lint:ignore`, `t.Skip` |
| Java, Kotlin | `@SuppressWarnings`, `@Suppress`, `@Disabled`, `@Ignore`, an empty `catch` block, `assertTrue(true)` |
| C# | `#pragma warning disable`, `[SuppressMessage]`, `#nullable disable`, skipped tests, an empty `catch` block |
| `package.json` | A script that ends in `\|\| true` or `\|\| exit 0` |
| Swift, Ruby, Dart, Shell, C / C++, Elixir, Lua, Terraform, R | The usual ones, such as `swiftlint:disable`, `rubocop:disable`, `ignore_for_file`, `shellcheck disable`, `NOLINT`, `credo:disable`, `luacheck: ignore`, `tfsec:ignore` |

[Every case the tests cover](tests/suppression-cases.json), including lines that look similar and must pass.

An empty `catch` block, a `pass` under `except`, an assertion on two constants and a script that ends in `|| true` all make a failure disappear without a suppression comment. A `catch` block that holds a comment or any code passes, and so does `.catch(() => {})`, the usual way to drop a rejection on purpose.

Changing `type User = { id: number };` to `type User = any;` lets callers pass a string where a user object is required. The hosted checker and current source flag new single-line aliases like this. Keep the contract and fix the caller. This check covers direct aliases with simple names. It does not resolve aliases across files or parse generic declarations.

A TypeScript double assertion like `raw as any as User` can silence a compiler error without checking the value. HatchLock flags this pattern and array assertions like `raw as any[]` on a single line. Validate the incoming data before using it. The checker matches text and can also flag examples in comments or strings.

HatchLock checks only **new** suppressions. The source hooks and hosted checker cover TypeScript modules (`.mts` and `.cts`) and skip declaration files (`.d.ts`, `.d.mts` and `.d.cts`).

**Genuinely need one?** Put `hatchlock-allow: <reason>` on the same line (the reason is required):

```ts
// @ts-expect-error hatchlock-allow: asserting this call is a type error
```

**Keep exceptions under human review.** Set `HATCHLOCK_ALLOW_INLINE=0` in the environment that starts your agent. For example, run `HATCHLOCK_ALLOW_INLINE=0 claude` from a checkout with the local plugin installed. The pre-edit hook will block a new suppression even if the agent supplies a reason. An existing, unchanged suppression can stay. Copying it onto another line counts as a new suppression.

This setting applies to edits that go through the local hook. Shell commands and other editors can write outside it. In Claude Code the end-of-turn check compares the project with the start of the session and reports what they added. Everywhere else, use `/hatchlock:review-staged` or the command below.

### Check a branch or pull request

The same rules run without an agent. From your project, with Node 20+ and Git:

```bash
npx hatchlock check               # staged changes
npx hatchlock check --base main   # everything this branch added
```

It prints each new line that hides an error and exits 1. Lines that were already there do not count. Lines with a `hatchlock-allow` reason are listed and pass, unless you add `--strict`. Test files the change deletes are listed too, and fail with `--strict`. If nothing is staged, it says how many changed files it left out. It reads Git objects only: no compilers, no network.

As a GitHub Action, it marks the lines on the pull request:

```yaml
on: pull_request
permissions:
  contents: read
jobs:
  hatchlock:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 2
      - uses: tahmidbintaslim/HatchLock@main
```

### What the hooks run

Everything runs locally with tools you already have installed. A missing tool means that check is skipped, never a failure. **HatchLock makes no network calls, has no telemetry and sends no data anywhere.** The project checks run the project's own compilers, which can run its build scripts or download its packages, so turn HatchLock on only in projects you trust.

| Language | After each edit (that file) | End of turn (project) |
| :--- | :--- | :--- |
| TypeScript / JS / Vue | — | `node_modules/.bin/tsc --noEmit --incremental` (needs `tsconfig.json`; build info kept outside the repo) |
| Python | `pyright <file>` → fallback `python3` compile check | — |
| Rust | — | `cargo check` (needs `Cargo.toml`) |
| Go | `gofmt -e` | `go vet ./...` (needs `go.mod`) |
| C / C++ | `clang-check -p` (only with `compile_commands.json`) | — |
| Zig | `zig ast-check` | — |
| Java | — | `javac -Xlint:all` on changed files, output to a temp dir (skipped for Maven/Gradle projects) |
| C# | — | `dotnet build --no-restore` (needs `*.csproj`) |
| PHP | `php -l` | — |
| Ruby | `ruby -c` | — |
| Elixir | parse with `Code.string_to_quoted!` | — |
| Swift | — | `swift build` (needs `Package.swift`) |
| Dart | `dart analyze <file>` | — |
| Lua | `luac -p` | — |
| Bash / Shell | `shellcheck -S warning` → fallback `bash -n` | — |
| Terraform | — | `terraform validate` in changed, initialized directories |
| R | `parse(file=…)` | — |
| Kotlin | — | — (no check; `kotlinc` is too slow for a hook) |

Requires `jq`. Without it the hooks cannot check anything, and Claude Code shows a warning when the session starts. For the Cursor plugin, run `bash scripts/check-cursor.sh` from a trusted checkout to verify both allow and deny decisions before trying it in the editor.

---

## Architecture

![HatchLock architecture: agents, the plugin's hooks, skills and local MCP server, the hosted MCP and the website](docs/architecture.svg)

Source: [`docs/architecture.excalidraw`](docs/architecture.excalidraw) (open it at [excalidraw.com](https://excalidraw.com)).

## Language servers

HatchLock bundles LSP configs **only for languages Anthropic does not ship an official LSP plugin for**:

| Language | Server | Install |
| :--- | :--- | :--- |
| Zig | `zls` | `brew install zls` |
| Elixir | `elixir-ls` | `brew install elixir-ls` |
| Dart | `dart language-server` | `brew install dart-sdk` |
| Bash / Shell | `bash-language-server` | `npm i -g bash-language-server` |
| Terraform | `terraform-ls` | `brew install hashicorp/tap/terraform-ls` |
| R | `languageserver` | `R -e 'install.packages("languageserver")'` |

For TypeScript, Python, Rust, Go, C/C++, Java, C#, PHP, Ruby, Swift, Kotlin and Lua, install Anthropic's official plugins, for example:

```bash
claude plugin install typescript-lsp@claude-plugins-official
```

Run `/hatchlock:doctor` to see what is installed and what to add for the languages in your project (`/hatchlock:doctor --all` lists every language).

**Cloud sessions:** Claude Code does not start language servers in cloud sessions. The hooks still run.

---

## Skills

| Command | What it does |
| :--- | :--- |
| `tight-diff` (auto) | Minimal, surgical changes; LSP lookups before changing signatures; no escape hatches; verify before moving on. |
| `/hatchlock:optimize [target]` | First-principles performance: N+1 queries, accidental O(N²), memory, LLM prompt/prefix-cache layout. |
| `/hatchlock:architect [feature]` | Data-first design: schemas and state machines first, then a 3-option trade-off matrix. |
| `/hatchlock:clean [file]` | Inline single-use abstractions, flatten nesting, remove dead code without behaviour changes. |
| `/hatchlock:doctor` | Audit installed language servers and compilers. |
| `/hatchlock:review-staged` | Review staged changes across files and flag new suppressions, including inline exceptions. Requires the local tool or source checkout. |

### Example prompts

1. "Fix the type errors in `src/billing.ts` without using `any` or `@ts-ignore`."
2. "/hatchlock:optimize the `/orders` endpoint, it's doing one query per line item."
3. "/hatchlock:clean `lib/report_builder.py`, then confirm behaviour is unchanged."

---

## Settings

**Disabled languages.** HatchLock needs no setup. To turn it off for languages you don't want checked, set `HATCHLOCK_DISABLED_LANGUAGES` to a comma-separated list in the `env` block of your Claude Code settings (`~/.claude/settings.json`, or `.claude/settings.json` for one project):

```json
{ "env": { "HATCHLOCK_DISABLED_LANGUAGES": "go, rust" } }
```

Names: `typescript`, `python`, `rust`, `go`, `cpp`, `zig`, `java`, `csharp`, `php`, `ruby`, `elixir`, `swift`, `kotlin`, `dart`, `lua`, `shell`, `terraform`, `r`.

A disabled language skips all three checks: the block before writing, the check after each edit, and the end-of-turn project check.

## Enterprise

Organizations that set `allowManagedHooksOnly` in managed settings disable plugin hooks, including HatchLock's. The skills and language servers still work.

## Works with

| Tool | Install | What you get |
| :--- | :--- | :--- |
| **Claude Code** | `claude plugin marketplace add tahmidbintaslim/HatchLock`, then `claude plugin install hatchlock@hatchlock-marketplace` | Everything |
| **GitHub Copilot CLI** | `copilot plugin marketplace add tahmidbintaslim/HatchLock`, then `copilot plugin install hatchlock@hatchlock-marketplace` | Six skills, six LSP configurations, and Bash hooks for file-tool guardrails and compiler checks |
| **Cursor Agent plugin** | [Load a checkout with `--plugin-dir`](docs/cursor/README.md#try-the-plugin-from-source) | Write hook, six skills and a rule |
| **Cursor MCP** | [Connect hosted or local](docs/cursor/README.md#connect-one-mcp-server) | One hosted snippet tool, four local npm tools or five from source including [staged review](docs/cursor/README.md#review-staged-changes) |
| **Grok Build** | `grok plugin marketplace add tahmidbintaslim/HatchLock` | Blocking before writes, skills |
| **Devin (Windsurf)** | `devin plugins install tahmidbintaslim/HatchLock` | Everything |
| **JetBrains Junie** | `/extensions marketplace add https://github.com/tahmidbintaslim/HatchLock` | Everything |
| **Google Antigravity** | Build with `./scripts/build-antigravity.sh`, then `agy plugin install dist/antigravity/hatchlock` | Blocking before writes, end-of-turn check, skills |
| **ChatGPT / Codex** | OpenAI plugin directory (skills only) | Skills as guidance |
| **Cline** | [Choose a hosted or local connection](llms-install.md) | Hosted snippet checks or local code and project checks |
| **Any MCP client** (VS Code, Claude Desktop, Zed, Kiro and others) | [`hatchlock`](mcp/README.md) | Checks the agent can call, plus the skills |

Copilot CLI hooks require Bash and `jq`. The before-write guard covers structured file creation and edits. The Copilot adapter also checks `apply_patch`. Shell commands can bypass the hook. Hooks also depend on the client's workspace trust and hook settings. Please [report](https://github.com/tahmidbintaslim/HatchLock/issues) any host compatibility issues.

The skills follow the open [Agent Skills](https://agentskills.io) format, so you can also copy `skills/` into any tool that reads `.agents/skills/`.

**Current docs:** `tight-diff` tells the agent to check the docs for the library version your project uses before calling an API. For live docs for every language, also add a docs server such as [Context7](https://github.com/upstash/context7).

Maintainers: listing steps for every store are in [docs/LAUNCH.md](docs/LAUNCH.md).

## Website

The landing page lives in `site/` (Astro). Design notes are in `DESIGN.md` and `PRODUCT.md`.

```bash
cd site && npm install && npm run dev
```

## Development

```bash
./tests/test-suite.sh
```

```bash
claude plugin validate . --strict
```

To verify the local MCP package before release, run these checks from a trusted checkout with Node.js 20+, npm, Git, Bash, jq and tar.

```bash
cd mcp
npm ci
npm test
npm run test:packed
```

The last command builds a tarball in a temporary copy and installs it into a clean project. It uses npm to resolve runtime dependencies, launches the installed executable, exercises all seven tools and reads all six skill resources. It leaves the checkout unchanged and does not publish.

Behaviour tests (uses your Claude credentials, about $0.40 for all cases at 3 runs each):

```bash
claude plugin eval . --trust-plugin --allow-tools Write Edit --ablation none
```

## Privacy

HatchLock collects and sends no data. See [PRIVACY.md](PRIVACY.md).

## Support

Report bugs and ask questions in [GitHub Issues](https://github.com/tahmidbintaslim/HatchLock/issues).

## Inspired by

The `tight-diff` principles are adapted from [Andrej Karpathy's January 2026 post on LLM coding pitfalls](https://x.com/karpathy/status/2015883857489522876). HatchLock is an independent project and is not affiliated with or endorsed by Andrej Karpathy, Anthropic or OpenAI.

## Credits

Turtle icon by [Aslan](https://dribbble.com/reggid), [SVG Repo](https://www.svgrepo.com/svg/500123/turtle), [CC BY](https://creativecommons.org/licenses/by/4.0/). The HatchLock mark adds the shell colours and the keyhole.

## ☕ Support the project

- ⭐ Star the repository
- ☕ [Buy Me a Coffee](https://buymeacoffee.com/tahmid)
- 🌐 [Tahmid Bin Taslim Rafi](https://tahmid.space)

MIT License.
