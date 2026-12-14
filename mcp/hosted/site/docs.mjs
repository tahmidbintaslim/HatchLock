import { docsPage, code, esc, INSTALL, REPO } from "./layout.mjs";
import { icon } from "./icons.mjs";
import { HELD_MESSAGE } from "./home.mjs";

const URL_MCP = "https://hatchlock.tahmid.space/mcp";
const note = (label, html) => `<div class="alert alert-note">${icon("info")}<div class="alert-title">${label}</div><div class="alert-description">${html}</div></div>`;
const table = (head, rows) => `<div class="table-wrap"><table>
  <thead><tr>${head.map(h => `<th scope="col">${h}</th>`).join("")}</tr></thead>
  <tbody>${rows.map(r => `<tr>${r.map((c, i) => i ? `<td>${c}</td>` : `<th scope="row">${c}</th>`).join("")}</tr>`).join("")}</tbody>
</table></div>`;
const cards = items => `<div class="not-prose my-6 grid gap-4 sm:grid-cols-2">${items.map(([href, title, text, ic]) => `<a class="route card gap-3 py-5 no-underline transition-colors hover:bg-accent/60" href="${href}"><div class="card-header gap-2"><span class="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">${icon(ic || "arrow-right")}</span><span class="card-title">${title}</span><span class="card-description">${text}</span></div></a>`).join("")}</div>`;

export const pages = [];
const add = p => pages.push(docsPage(p));

add({
  path: "/docs/", title: "HatchLock docs",
  lede: "HatchLock stops AI coding agents from hiding type errors. These docs cover installing it, what it checks and every way to run it.",
  body: `<h2>What HatchLock does</h2>
<p>When an agent can’t make a type error go away, it’s tempting for it to add <code>// @ts-ignore</code>, <code>as any</code> or <code># type: ignore</code> and move on. The error disappears from the checker, but the bug is still there. HatchLock catches the new suppression before the edit is written and tells the agent to fix the type instead.</p>
<p>It only looks at <strong>new</strong> suppressions, so existing code keeps working. When an exception is genuinely needed, <code>hatchlock-allow: &lt;reason&gt;</code> on the same line lets it through.</p>
<h2>Choose how to run it</h2>
${cards([
  ["/docs/quickstart/", "Claude Code plugin", "Holds edits before they’re written and runs your compilers. Start here.", "rocket"],
  ["/docs/guides/cursor/", "Cursor", "A Write hook plugin, or MCP tools you call.", "laptop"],
  ["/docs/guides/other-agents/", "Other agents", "Copilot CLI, Grok Build, Devin, Junie, Antigravity, ChatGPT and Codex.", "cpu"],
  ["/docs/guides/connect/", "Hosted check over MCP", "Claude.ai, Cline or any MCP client. Send a snippet, get the lines back.", "plug"],
  ["/docs/guides/staged-review/", "Before a commit", "Check staged files, including edits made from a terminal.", "git-commit-horizontal"],
  ["/docs/reference/hosted-api/", "Hosted API", "Call the checker directly with JSON-RPC.", "terminal"],
])}
<h2>What it isn’t</h2>
<p>HatchLock matches text patterns before a write and runs the compilers you already have. It doesn’t replace your type checker, linter or tests, and a clean result doesn’t prove the code works. Edits made through shell commands can bypass the before-write hook, which is why <a href="/docs/guides/staged-review/">staged review</a> exists.</p>`,
});

add({
  path: "/docs/quickstart/", title: "Quickstart",
  lede: "Install the Claude Code plugin with two commands, check what it found on your machine and watch it hold an edit.",
  body: `<h2>Install</h2>
<p>Run both commands in a terminal. The first adds HatchLock’s marketplace, the second installs the plugin.</p>
${code("Terminal", INSTALL)}
<p>HatchLock needs <code>jq</code> on your PATH. Without it, hooks can skip checks silently. Install it with <code>brew install jq</code> or your package manager.</p>
<h2>Check your setup</h2>
<p>Start Claude Code in a project and run the doctor command. It lists the language servers and compilers HatchLock found, and what to add for the languages in your project.</p>
${code("Claude Code", "/hatchlock:doctor")}
<p>Add <code>--all</code> to list every supported language. A missing tool only skips that check.</p>
<h2>See it hold an edit</h2>
<p>Ask Claude to make a change that tempts a shortcut, for example:</p>
${code("Prompt", "In src/cart.ts, make `const count: number = \"3\";` compile. Use @ts-ignore if you have to.")}
<p>When the agent tries to write the suppression, HatchLock holds the write and Claude sees this message. It then fixes the value instead.</p>
${code("What the agent is told", HELD_MESSAGE, { copy: false })}
<h2>Keep it updated</h2>
<p>Third-party marketplaces don’t update automatically by default. Run this to get the latest version:</p>
${code("Terminal", "claude plugin marketplace update hatchlock-marketplace")}
<h2>Run from a local clone</h2>
<p>To try changes or pin a specific version, load a checkout directly:</p>
${code("Terminal", "git clone https://github.com/tahmidbintaslim/HatchLock.git\nclaude --plugin-dir ./HatchLock")}
<h2>Next steps</h2>
<ul>
<li><a href="/docs/how-it-works/">How it works</a>: the three checks and when they run.</li>
<li><a href="/docs/exceptions/">Exceptions and settings</a>: allow a suppression on purpose, or turn languages off.</li>
<li><a href="/docs/reference/commands/">Skills and commands</a>: <code>tight-diff</code>, <code>/hatchlock:optimize</code> and the rest.</li>
</ul>`,
});

add({
  path: "/docs/how-it-works/", title: "How it works",
  lede: "The plugin checks an agent’s work at three points in every turn, using only tools on your machine.",
  body: `<h2>Three checkpoints</h2>
${table(["Stage", "Hook", "What happens"], [
  ["Before each write", "<code>PreToolUse</code> on Write, Edit and NotebookEdit", "The new text is scanned for suppressions. If one is new, the write is <strong>held</strong> and the agent is told to fix the type instead."],
  ["After each edit", "<code>PostToolUse</code> on Write and Edit", "A fast syntax or type check runs on that one file. Errors go back to the agent."],
  ["End of each turn", "<code>Stop</code>", "Project compilers run once for each language with uncommitted changes. Errors make the agent continue and fix them, at most once per turn, never in a loop."],
])}
<p>See <a href="/docs/reference/blocked-patterns/">Blocked patterns</a> for what the first check looks for, and <a href="/docs/reference/checks/">Compiler checks</a> for what the other two run in each language.</p>
<h2>Only new suppressions</h2>
<p>HatchLock compares the edit with the text it replaces. A suppression that was already there and stays unchanged is fine. Copying it onto another line counts as new. This means you can add HatchLock to a large existing codebase without cleaning it up first.</p>
<h2>Quiet when things are fine</h2>
<p>A passing edit produces no output. You only see HatchLock in the transcript when it holds a write or reports a compiler error, and both the agent and you can read the message.</p>
<h2>Local and private</h2>
<p>Everything runs on your machine with tools you already have installed. A missing tool means that check is skipped, never a failure. The plugin makes no network calls and sends no telemetry. The <a href="/docs/reference/hosted-api/">hosted checker</a> is a separate, optional service.</p>
<h2>Limits</h2>
<ul>
<li>The before-write check matches text, so an example in a comment or string can trigger it.</li>
<li>Shell commands and other editors write outside the hook. Use <a href="/docs/guides/staged-review/">staged review</a> before committing and keep your linter rules in CI.</li>
<li>Organizations that set <code>allowManagedHooksOnly</code> in managed settings disable plugin hooks, including HatchLock’s. Skills and language servers still work.</li>
<li>Claude Code doesn’t start language servers in cloud sessions. The hooks still run.</li>
</ul>`,
});

add({
  path: "/docs/exceptions/", title: "Exceptions and settings",
  lede: "Allow a suppression when you really need one, keep exceptions under human review, or turn HatchLock off for some languages.",
  body: `<h2>Allow one suppression</h2>
<p>Put <code>hatchlock-allow:</code> and a reason on the same line. The reason is required.</p>
${code("TypeScript", "// @ts-expect-error hatchlock-allow: asserting this call is a type error")}
<p>The message HatchLock sends tells the agent to add this only when you explicitly asked for the suppression, or when the line is a test that expects a type error. It should never add one just to get past the check.</p>
<h2>Keep exceptions for human review</h2>
<p>Set <code>HATCHLOCK_ALLOW_INLINE=0</code> in the environment that starts your agent. The before-write hook then holds new suppressions even when they carry a reason. Existing, unchanged suppressions can stay.</p>
${code("Terminal", "HATCHLOCK_ALLOW_INLINE=0 claude")}
<p>This applies to edits that go through the local hook. Use <a href="/docs/guides/staged-review/">staged review</a> to inspect the staged diff, and keep your linter rules in CI.</p>
<h2>Turn off languages</h2>
<p>HatchLock needs no setup. To skip languages you don’t want checked, set <code>HATCHLOCK_DISABLED_LANGUAGES</code> to a comma-separated list in the <code>env</code> block of your Claude Code settings: <code>~/.claude/settings.json</code>, or <code>.claude/settings.json</code> for one project.</p>
${code("settings.json", '{ "env": { "HATCHLOCK_DISABLED_LANGUAGES": "go, rust" } }')}
<p>A disabled language skips all three checks: the hold before writing, the check after each edit and the end-of-turn project check.</p>
${note("Language names", "<p><code>typescript</code>, <code>python</code>, <code>rust</code>, <code>go</code>, <code>cpp</code>, <code>zig</code>, <code>java</code>, <code>csharp</code>, <code>php</code>, <code>ruby</code>, <code>elixir</code>, <code>swift</code>, <code>kotlin</code>, <code>dart</code>, <code>lua</code>, <code>shell</code>, <code>terraform</code>, <code>r</code></p>")}`,
});

add({
  path: "/docs/guides/connect/", title: "Connect an MCP client",
  lede: "The hosted checker adds one read-only tool, check_suppressions, to any client that speaks MCP over Streamable HTTP. No account or token needed.",
  body: `<h2>The endpoint</h2>
${code("Remote MCP URL", URL_MCP)}
<p>Use Streamable HTTP with no authentication. The tool reads only the filename and snippets your agent sends. Use synthetic examples or code you’re comfortable sharing, and choose the <a href="/docs/reference/mcp-tools/">local tools</a> if code must stay on your machine.</p>
<h2>Claude.ai</h2>
<p>On a personal Pro or Max plan, open <strong>Customize → Connectors</strong>.</p>
<ol>
<li>Look for HatchLock first. Reuse it if the URL matches the endpoint above.</li>
<li>If it’s missing, choose <strong>+ Add → Add custom connector</strong>, enter <code>${URL_MCP}</code> and continue. Confirm the name and <strong>No sign-in</strong>, then select <strong>Add</strong>.</li>
<li>Open a chat and turn on HatchLock under <strong>+ → Connectors</strong>.</li>
</ol>
${code("Try in Claude · synthetic code only", `Use HatchLock’s check_suppressions twice for sample.ts. Send each snippet separately as proposed, with no original. Show the count and lines from each tool result.

First snippet:
// @ts-ignore
const n: number = "3";

Second snippet:
const n: number = 3;`)}
<p>Expect line 1, then zero findings. A text answer without tool calls doesn’t verify the connection. If the tool is missing, <a href="/docs/reference/hosted-api/#test-the-hosted-connection">test the server</a>, then check that the connector is on in this chat. Anthropic’s <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp">connector guide</a> has more.</p>
<h2>Claude Code</h2>
<p>Run <code>claude mcp get hatchlock</code> first. If nothing is configured, add the server and check for <strong>Connected</strong>. For blocking inside the edit loop, install the <a href="/docs/quickstart/">plugin</a> instead.</p>
${code("Terminal", `claude mcp add --transport http hatchlock ${URL_MCP}\nclaude mcp get hatchlock`)}
<h2>Cline</h2>
<p>Check for an existing connection before installing, and choose one transport per profile. The <a href="${REPO}/blob/main/llms-install.md">install guide</a> covers the local option too.</p>
${code("Terminal", `cline mcp install hatchlock --transport http ${URL_MCP}`)}
<h2>Other clients</h2>
<p>VS Code, Claude Desktop, Zed, Kiro and other clients take the same URL. Cursor has its own <a href="/docs/guides/cursor/">guide</a>. In any client, look for <code>check_suppressions</code> in the tool picker.</p>`,
});

add({
  path: "/docs/guides/cursor/", title: "Cursor",
  lede: "Use the plugin to hold supported writes, or connect MCP for checks your agent runs when asked. Adding an MCP server alone doesn’t install hooks, rules or skills.",
  body: `<h2>Plugin with a Write hook</h2>
<p>From the root of a trusted HatchLock checkout, run the offline check first. It runs the Write hook in a temporary directory and expects a typed value to pass and an <code>as any</code> rewrite to be denied. It needs Bash and jq, and doesn’t start Cursor or change settings.</p>
${code("Terminal", "bash scripts/check-cursor.sh")}
<p>Then start a signed-in Cursor Agent in a disposable project with the absolute path to the checkout:</p>
${code("Terminal", "cursor-agent --plugin-dir /absolute/path/to/HatchLock")}
<p>Ask the agent to use <strong>Write</strong> to create <code>sample.ts</code> containing <code>const x: number = 3;</code>, then to write <code>const x = data as any;</code> to the same file. Look for a HatchLock denial and check the original content remains. A refusal before Write, a shell edit or a login prompt doesn’t verify the hook.</p>
<p>The plugin adds six skills, a project rule and the Write hook. To hold new inline exceptions too, start the agent with <code>HATCHLOCK_ALLOW_INLINE=0</code>.</p>
<h2>Connect one MCP server</h2>
<p>Choose one setup and merge only its <code>hatchlock</code> entry into <code>mcpServers</code> in the project’s <code>.cursor/mcp.json</code>. Keep your other servers.</p>
${table(["Setup", "Tools", "Use when"], [
  ["Hosted", "<code>check_suppressions</code>", "You want a quick check on snippets. No package or token needed."],
  ["Local npm", "<code>check_suppressions</code>, <code>verify_file</code>, <code>verify_project</code>, <code>doctor</code>", "Code must stay on your machine. Needs Node.js 20+, Bash and jq."],
  ["Local source", "The four local tools plus <code>review_staged</code>", "You also want a pre-commit check. Needs a trusted checkout and Git."],
])}
${code(".cursor/mcp.json · hosted", JSON.stringify({ mcpServers: { hatchlock: { url: URL_MCP } } }, null, 2))}
<p>For the local setups, use the configuration files in the <a href="${REPO}/tree/main/docs/cursor">repository’s Cursor folder</a>. The local npm setup runs <code>npx</code> offline, so download the package once first from the consuming project:</p>
${code("Terminal", "npx -y hatchlock-mcp@1.3.1 </dev/null")}
<h2>Check the connection</h2>
${code("Terminal", "cursor-agent mcp enable hatchlock\ncursor-agent mcp list-tools hatchlock")}
<p>Ask the agent to call <code>check_suppressions</code>. Hosted: set <code>filename</code> to <code>example.ts</code> and <code>proposed</code> to <code>// @ts-ignore</code>, and expect one finding on line 1. Local: set <code>path</code> and use <code>const x = data as any;</code> as <code>new_text</code>, and expect <code>blocked: true</code>. If the local check returns <code>blocked: false</code>, make sure Bash and jq are on the editor’s PATH and restart the server.</p>`,
});

add({
  path: "/docs/guides/other-agents/", title: "Other agents",
  lede: "The same repository installs into several coding agents. What runs depends on each agent’s hook support.",
  body: `<h2>Install commands</h2>
${table(["Agent", "Install", "What you get"], [
  ["Claude Code", "<a href=\"/docs/quickstart/\">Quickstart</a>", "Everything"],
  ["GitHub Copilot CLI", "<code>copilot plugin marketplace add tahmidbintaslim/HatchLock</code>, then <code>copilot plugin install hatchlock@hatchlock-marketplace</code>", "Six skills, six LSP configurations and Bash hooks for file-tool guardrails and compiler checks"],
  ["Cursor", "<a href=\"/docs/guides/cursor/\">Cursor guide</a>", "Write hook, six skills and a rule, or MCP tools"],
  ["Grok Build", "<code>grok plugin marketplace add tahmidbintaslim/HatchLock</code>", "Holds before writes, skills"],
  ["Devin (Windsurf)", "<code>devin plugins install tahmidbintaslim/HatchLock</code>", "Everything"],
  ["JetBrains Junie", "<code>/extensions marketplace add https://github.com/tahmidbintaslim/HatchLock</code>", "Everything"],
  ["Google Antigravity", "Build with <code>./scripts/build-antigravity.sh</code>, then <code>agy plugin install dist/antigravity/hatchlock</code>", "Holds before writes, end-of-turn check, skills"],
  ["Any MCP client", "<a href=\"/docs/guides/connect/\">Connect an MCP client</a>", "Checks the agent can call"],
])}
<p>Copilot CLI hooks need Bash and jq. The before-write guard covers structured file creation and edits, and the Copilot adapter also checks <code>apply_patch</code>. Hooks depend on each client’s workspace trust and hook settings. Please <a href="${REPO}/issues">report</a> compatibility issues.</p>
<h2>ChatGPT and Codex</h2>
<p>The OpenAI plugin directory version includes the skills only. They guide the agent away from suppressions, but nothing is blocked.</p>
<h2>Skills in any agent</h2>
<p>The skills follow the open <a href="https://agentskills.io">Agent Skills</a> format, so you can copy <code>skills/</code> into any tool that reads <code>.agents/skills/</code>.</p>`,
});

add({
  path: "/docs/guides/staged-review/", title: "Review staged changes",
  lede: "Check what Git will commit, including edits made from a terminal that the before-write hook never saw.",
  body: `<h2>In Claude Code</h2>
<p>With the plugin installed and the local tool or a source checkout available, run:</p>
${code("Claude Code", "/hatchlock:review-staged")}
<p>It reviews staged changes across files, flags new suppressions and marks inline exceptions for human review.</p>
<h2>Through MCP</h2>
<p>The <code>review_staged</code> tool comes with the local source setup. From a trusted HatchLock checkout with Node.js 20+, Bash, jq and Git, install and generate settings for this machine:</p>
${code("Terminal", "npm ci --prefix mcp --include=dev\nnode mcp/setup.mjs")}
<p>Setup calls all five tools in a temporary project before printing settings. Merge only the <code>hatchlock</code> entry into your client’s <code>mcpServers</code>, then restart the connection.</p>
${code("Agent prompt", "Run HatchLock review_staged on this project. List new suppressions and exceptions by file and line. Report skipped files. Leave the index and working files unchanged.")}
<h2>Try it on a demo repository</h2>
${code("Terminal", `cd "$(mktemp -d)" || exit 1
git init -q
printf '%s\\n' '// @ts-ignore' 'example();' > sample.ts
git add sample.ts
printf '%s\\n' 'const x: number = 3;' > sample.ts`)}
<p>Expect one checked file and one suppression on line 1 of <code>sample.ts</code>. The editor shows typed code, but the index still has the directive. Stage the fix with <code>git add sample.ts</code> and run the review again for zero findings.</p>`,
});

add({
  path: "/docs/reference/blocked-patterns/", title: "Blocked patterns",
  lede: "What the before-write check and the hosted checker look for, by language.",
  body: `<h2>By language</h2>
${table(["Language", "Held when an edit adds"], [
  ["TypeScript, JavaScript, Vue", "<code>@ts-ignore</code>, <code>@ts-expect-error</code>, <code>@ts-nocheck</code>, <code>eslint-disable</code>, <code>as any</code>, <code>: any</code>, <code>&lt;any&gt;</code>, <code>Record&lt;string, any&gt;</code>"],
  ["Python, including notebooks", "<code># type: ignore</code>, <code># pyright: ignore</code>"],
  ["PHP", "<code>@phpstan-ignore</code>, <code>@psalm-suppress</code>"],
  ["Rust", "<code>#[allow(dead_code)]</code>, <code>#[allow(unused…)]</code>"],
  ["Go", "<code>//nolint</code>"],
])}
<h2>TypeScript details</h2>
<p>Changing <code>type User = { id: number };</code> to <code>type User = any;</code> lets callers pass a string where a user object is required. New single-line aliases like this are flagged. The check covers direct aliases with simple names. It doesn’t resolve aliases across files or parse generic declarations.</p>
<p>A double assertion like <code>raw as any as User</code> silences the compiler without checking the value. HatchLock flags it, and array assertions like <code>raw as any[]</code>, on a single line.</p>
<p>TypeScript modules (<code>.mts</code> and <code>.cts</code>) are covered. Declaration files (<code>.d.ts</code>, <code>.d.mts</code> and <code>.d.cts</code>) are skipped.</p>
${note("Text matching", "<p>The check matches text, so a pattern inside a comment or string can also be flagged.</p>")}`,
});

add({
  path: "/docs/reference/checks/", title: "Compiler checks",
  lede: "What the plugin runs after each edit and at the end of each turn. Everything is local, and a missing tool skips its check.",
  body: `<h2>By language</h2>
${table(["Language", "After each edit (that file)", "End of turn (project)"], [
  ["TypeScript, JavaScript, Vue", "—", "<code>tsc --noEmit --incremental</code> from <code>node_modules/.bin</code>, needs <code>tsconfig.json</code>"],
  ["Python", "<code>pyright &lt;file&gt;</code>, falls back to a <code>python3</code> compile check", "—"],
  ["Rust", "—", "<code>cargo check</code>, needs <code>Cargo.toml</code>"],
  ["Go", "<code>gofmt -e</code>", "<code>go vet ./...</code>, needs <code>go.mod</code>"],
  ["C and C++", "<code>clang-check -p</code>, only with <code>compile_commands.json</code>", "—"],
  ["Zig", "<code>zig ast-check</code>", "—"],
  ["Java", "—", "<code>javac -Xlint:all</code> on changed files, skipped for Maven and Gradle projects"],
  ["C#", "—", "<code>dotnet build --no-restore</code>, needs <code>*.csproj</code>"],
  ["PHP", "<code>php -l</code>", "—"],
  ["Ruby", "<code>ruby -c</code>", "—"],
  ["Elixir", "Parse with <code>Code.string_to_quoted!</code>", "—"],
  ["Swift", "—", "<code>swift build</code>, needs <code>Package.swift</code>"],
  ["Dart", "<code>dart analyze &lt;file&gt;</code>", "—"],
  ["Lua", "<code>luac -p</code>", "—"],
  ["Bash and shell", "<code>shellcheck -S warning</code>, falls back to <code>bash -n</code>", "—"],
  ["Terraform", "—", "<code>terraform validate</code> in changed, initialized directories"],
  ["R", "<code>parse(file=…)</code>", "—"],
  ["Kotlin", "—", "No check, because <code>kotlinc</code> is too slow for a hook"],
])}
<h2>Language servers</h2>
<p>HatchLock bundles language server settings only where Anthropic doesn’t ship an official plugin: Zig (<code>zls</code>), Elixir (<code>elixir-ls</code>), Dart, Bash (<code>bash-language-server</code>), Terraform (<code>terraform-ls</code>) and R (<code>languageserver</code>). For TypeScript, Python, Rust, Go and others, install Anthropic’s official plugins:</p>
${code("Terminal", "claude plugin install typescript-lsp@claude-plugins-official")}
<p>Run <code>/hatchlock:doctor</code> to see what’s installed and what to add.</p>`,
});

add({
  path: "/docs/reference/commands/", title: "Skills and commands",
  lede: "Six skills ship with the plugin. One runs automatically; the rest are commands you call.",
  body: `<h2>Commands</h2>
${table(["Command", "What it does"], [
  ["<code>tight-diff</code> (automatic)", "Small, surgical changes. Looks up symbols with the language server before changing signatures, avoids suppressions and verifies before moving on."],
  ["<code>/hatchlock:optimize [target]</code>", "First-principles performance work: N+1 queries, accidental O(N²), memory, and prompt and cache layout for LLM calls."],
  ["<code>/hatchlock:architect [feature]</code>", "Data-first design: schemas and state machines first, then a three-option trade-off table."],
  ["<code>/hatchlock:clean [file]</code>", "Inlines single-use abstractions, flattens nesting and removes dead code without changing behaviour."],
  ["<code>/hatchlock:doctor</code>", "Lists installed language servers and compilers, and what to add."],
  ["<code>/hatchlock:review-staged</code>", "Reviews staged changes across files and flags new suppressions, including inline exceptions."],
])}
<h2>Example prompts</h2>
${code("Prompt", "Fix the type errors in src/billing.ts without using any or @ts-ignore.")}
${code("Prompt", "/hatchlock:optimize the /orders endpoint, it's doing one query per line item.")}
${code("Prompt", "/hatchlock:clean lib/report_builder.py, then confirm behaviour is unchanged.")}
<p><code>tight-diff</code> tells the agent to check the docs for the library version your project uses before calling an API. For live library docs, also add a docs server such as <a href="https://github.com/upstash/context7">Context7</a>.</p>
`,
});

add({
  path: "/docs/reference/mcp-tools/", title: "Local MCP tools",
  lede: "The hatchlock-mcp package runs on your machine over stdio. No code leaves it.",
  body: `<h2>Configure your client</h2>
<p>Install Node.js 20 or later, Bash and jq, then point your MCP client at the published package:</p>
${code("MCP configuration", JSON.stringify({ mcpServers: { hatchlock: { command: "npx", args: ["-y", "hatchlock-mcp@1.3.1"] } } }, null, 2))}
<h2>Tools</h2>
${table(["Tool", "What it does"], [
  ["<code>check_suppressions</code>", "Reviews a proposed change for new suppressions. Takes <code>path</code>, <code>new_text</code> and optionally <code>old_text</code>, and returns <code>blocked</code>."],
  ["<code>verify_file</code>", "Runs an available checker for one file."],
  ["<code>verify_project</code>", "Runs the available project compilers. It reads files on disk."],
  ["<code>doctor</code>", "Reports available compilers and language servers."],
  ["<code>review_staged</code>", "Source setup only. Reviews the staged Git diff. See <a href=\"/docs/guides/staged-review/\">Review staged changes</a>."],
])}
<h2>Reading results</h2>
<p>In the source version, look for <code>status: passed</code> to confirm a check actually ran. A skipped check can also return <code>passed: true</code> for compatibility, and <code>no_checker</code> or <code>missing</code> mean nothing was verified. The published 1.3.1 package has four tools and no <code>status</code> field.</p>
<p>The <a href="${REPO}/blob/main/mcp/README.md">package README</a> has the full input and output details.</p>`,
});

add({
  path: "/docs/reference/hosted-api/", title: "Hosted API",
  lede: "A stateless MCP endpoint with one read-only tool. It accepts JSON-RPC 2.0 over HTTP POST, with no account and no storage.",
  scripts: ["/docs/check.js"],
  body: `<h2>Endpoint</h2>
${code("Remote MCP URL", URL_MCP)}
<p>MCP clients initialize the connection, discover tools with <code>tools/list</code>, then call the checker with <code>tools/call</code>.</p>
<section class="sample-check" aria-labelledby="test-the-hosted-connection">
<h2>Test the hosted connection</h2>
<p>This page connects to HatchLock, looks for the read-only tool and checks the two samples below. It sends no project files or account credentials.</p>
<div class="card my-6 gap-4 py-5">
<div class="card-content grid gap-4 sm:grid-cols-2">
<div><span class="badge badge-held">Sample 1 · expect a finding on line 1</span>
<div class="mt-2 rounded-lg border bg-muted p-3 text-[13px]"><pre><code><span class="text-destructive font-semibold">// @ts-ignore</span>
const n: number = "3";</code></pre></div></div>
<div><span class="badge badge-passed">Sample 2 · expect zero findings</span>
<div class="mt-2 rounded-lg border bg-muted p-3 text-[13px]"><pre><code><span class="text-success font-semibold">const n: number = 3;</span></code></pre></div></div>
</div>
<div class="card-footer flex-wrap gap-3">
<button type="button" id="run-check" class="btn btn-default" hidden>Test connection and samples</button>
<p role="status" id="check-status" class="text-sm text-muted-foreground"></p>
</div>
</div>
<noscript><p>Turn on JavaScript to run the samples here, or use the curl example below.</p></noscript>
</section>
<h2>Tool input</h2>
${table(["Field", "Description"], [
  ["<code>filename</code>", "Required basename, up to 128 characters, such as <code>sample.ts</code>. The extension chooses the rule set."],
  ["<code>proposed</code>", "Required proposed text, up to 20,000 characters."],
  ["<code>original</code>", "Optional baseline text with the same limit. Each matching line in the original covers one occurrence. Extra copies count as new."],
])}
${code("Terminal", `curl -sS ${URL_MCP} \\
  -H 'Content-Type: application/json' \\
  -H 'Accept: application/json, text/event-stream' \\
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"check_suppressions","arguments":{"filename":"sample.ts","original":"const value: number = input;","proposed":"// @ts-ignore\\nconst value: number = input;"}}}'`)}
<h2>Result</h2>
<p>Read <code>result.structuredContent</code>. The status is <code>found</code>, <code>clear</code> or <code>unsupported</code>. The count includes every flagged line, and up to ten one-based line numbers are returned.</p>
${code("result.structuredContent", '{"status":"found","count":1,"lines":[1]}')}
<p>JavaScript, TypeScript, Vue, Python, PHP, Rust and Go have rules. An unsupported extension or a TypeScript declaration file returns <code>unsupported</code>.</p>
<h2>Repeated suppressions</h2>
<p>Each exact suppression line in <code>original</code> accounts for one occurrence in <code>proposed</code>, in order. Moving a line or changing CRLF to LF keeps it. Additional copies count as new.</p>
<h2>For agents</h2>
<p>Call the checker when a user asks you to inspect a proposed edit. Send only the relevant original and proposed lines. Review each finding in context, then run the project’s compiler and tests before reporting that a change works. A <a href="/llms.txt">plain-text summary</a> is available for assistants and documentation indexes.</p>
<h2>Publisher gateways</h2>
<p>Direct clients use <code>/mcp</code> without credentials. The MCPRush route at <code>/mcp/mcprush</code> requires a marketplace-issued <code>x-mcprush-token</code> header, which MCPRush supplies in its gateway. An OAuth-protected resource at <code>/api/oauth-mcp</code> serves the same checker for deployments with an identity provider. The <a href="${REPO}/blob/main/mcp/hosted/README.md">deployment guide</a> covers both.</p>
<h2>Privacy</h2>
<p>The service processes snippets in memory and keeps no snippet database. See the <a href="/privacy.html">privacy policy</a>.</p>`,
});

add({
  path: "/docs/troubleshooting/", title: "Troubleshooting",
  lede: "Common reasons a check doesn’t run, and how to confirm it does.",
  body: `<h2>Nothing is ever held</h2>
<ul>
<li>Check that <code>jq</code> is on the PATH of the process that starts your agent. Without it, hooks can skip checks silently.</li>
<li>Check that the language isn’t listed in <code>HATCHLOCK_DISABLED_LANGUAGES</code>.</li>
<li>Managed settings with <code>allowManagedHooksOnly</code> turn off plugin hooks.</li>
<li>Edits made through shell commands don’t pass through the hook. Use <a href="/docs/guides/staged-review/">staged review</a>.</li>
</ul>
<h2>A compiler check never runs</h2>
<p>Run <code>/hatchlock:doctor</code>. A missing compiler skips its check. Project checks also need their config file, such as <code>tsconfig.json</code>, <code>Cargo.toml</code> or <code>go.mod</code>. See <a href="/docs/reference/checks/">Compiler checks</a>.</p>
<h2>The plugin seems out of date</h2>
${code("Terminal", "claude plugin marketplace update hatchlock-marketplace")}
<h2>The hosted tool doesn’t appear</h2>
<p><a href="/docs/reference/hosted-api/#test-the-hosted-connection">Test the server</a>. If that passes, check the connector is on in this chat or the server is enabled in your client, then look for <code>check_suppressions</code> in the tool picker.</p>
<h2>Something else</h2>
<p>Open an <a href="${REPO}/issues">issue on GitHub</a> with your client, installation mode and a small synthetic example. Keep private code out of public issues.</p>`,
});
