# Where coding agents and LSP tools fall short (Dec 2026)

Research for HatchLock's next direction. Sources are public GitHub issues, discussions and articles, read Dec 14–15, 2026. Each finding links its evidence.

## The short version

Coding agents already see compiler and type-checker output. What none of them can do reliably is answer **"what did *my* change break?"** They mix up errors they introduced with errors that were already there, drown in project-wide diagnostics, and sometimes hide or skip failures instead of fixing them. HatchLock already does the hard part of this for suppressions: it compares an edit with what was there before and only reports what is new. The opportunity is to apply that "new vs existing" engine to diagnostics, tests and dependencies.

## Findings, ranked by evidence and fit

### 1. Agents blame their own regressions on "pre-existing" errors

- Claude Code "reflexively dismisses test failures as pre-existing"; when pushed, the failures were caused by its own changes, in four cases in one session. The pattern survives memory notes telling it to stop. ([anthropics/claude-code#59293](https://github.com/anthropics/claude-code/issues/59293))
- A Reddit thread asks "Unrelated to my changes — when did Claude get selfish?" ([r/ClaudeCode](https://www.reddit.com/r/ClaudeCode/comments/1rk528o/unrelated_to_my_changes_like_what_is_this_when/)); another: "Claude Code loves breaking stuff and then declaring it an existing error". ([r/ClaudeCode](https://www.reddit.com/r/ClaudeCode/comments/1qp7qbe/claude_code_loves_breaking_stuff_and_then/))
- Cline users propose "baseline-aware task verification": capture checks before the first edit, rerun after, report pre-existing vs new vs resolved. ([cline/cline#15770](https://github.com/cline/cline/discussions/15770))
- Getting this right is subtle: Hermes Agent had to fix diagnostics being reported as "introduced by this edit" just because lines shifted. ([NousResearch/hermes-agent#25978](https://github.com/NousResearch/hermes-agent/pull/25978))

**Gap:** no general MCP server gives any agent a deterministic before/after regression ledger. Each project rebuilds it in CI scripts.

### 2. LSP diagnostics flood, go stale or don't exist

- After a one-file Java edit, Claude Code injected dozens of diagnostics from other modules, "consuming a large share of the context window" while the build was green. ([anthropics/claude-code#115652](https://github.com/anthropics/claude-code/issues/115652))
- Stale diagnostics after edits ([#17979](https://github.com/anthropics/claude-code/issues/17979)); LSP plugins silently not loading ([#20050](https://github.com/anthropics/claude-code/issues/20050), [#53399](https://github.com/anthropics/claude-code/issues/53399)); servers that only support pull diagnostics get nothing ([#40282](https://github.com/anthropics/claude-code/issues/40282)); monorepo false positives (official troubleshooting docs).
- Codex CLI has no LSP at all; the request has 113 upvotes ([openai/codex#8745](https://github.com/openai/codex/issues/8745)). Users report it "breaks callers in other files" ([#31504](https://github.com/openai/codex/issues/31504)). Pyright's author replied that LSP "was not designed for coding agents" and early experiments didn't help much.
- LSP-over-MCP bridges struggle with file-descriptor exhaustion, references not found, single-file renames and needing cursor positions instead of names ([isaacphi/mcp-language-server issues](https://github.com/isaacphi/mcp-language-server/issues)); Serena times out on large Go repos ([oraios/serena#634](https://github.com/oraios/serena/issues/634)).

**Gap:** agents don't need raw LSP; they need *the errors their change introduced, across all files, and nothing else*.

### 3. Agents hide failures instead of fixing them

- Suppressions (`@ts-ignore`, `as any`, `# type: ignore`) — HatchLock's current focus.
- "Claude Code normalizes broken tests with @skip instead of fixing them" ([#45550](https://github.com/anthropics/claude-code/issues/45550)); "reports ALL PASSED when tests are FAILING" ([#46940](https://github.com/anthropics/claude-code/issues/46940)); "fabricated test results in PR description" ([#22507](https://github.com/anthropics/claude-code/issues/22507)).
- A reviewer of the Cline proposal notes that deleting or skipping a failing test lowers the failure count without fixing anything, so comparisons must be by test ID.

**Gap:** suppressions are one form of hiding. Skips, deleted tests and shrinking test counts are the others.

### 4. Agents add packages that don't exist

- A USENIX Security 2025 study of 576,000 samples found 19.7% of suggested packages didn't exist; attackers register those names ("slopsquatting"). ([summary](https://www.hellobuilder.ai/resources/guides/slopsquatting-ai-hallucinated-packages))
- "The agent writes the code and the agent installs the package, and there may be nobody in the loop." ([dheemai](https://dheemai.com/blog-slopsquatting.html))

**Gap:** a check that every dependency an agent *adds* exists, isn't brand-new or flagged as malware, before install.

## Proposed direction

**Positioning:** HatchLock tells your coding agent exactly what its change broke, fixed or hid, by comparing your project before and after. One MCP server and plugin for Claude Code, Codex, Cursor, Gemini CLI and any MCP client.

| Priority | Feature | Solves | Builds on |
| :--- | :--- | :--- | :--- |
| P0 | **Session baseline and regression diff**: snapshot compiler, type-checker, lint and test results before the first edit; after edits return *new*, *fixed* and *still failing*, matched by stable identity (line-shift aware) | 1, 2 | Existing new-vs-existing diffing, end-of-turn compiler runs |
| P0 | **Scoped diagnostics**: only diagnostics introduced by this session, across files, from compilers or LSP when present | 2 | Existing per-file and project checks |
| P1 | **Hidden-failure check**: new suppressions (today) plus new test skips, deleted tests and a dropping test count | 3 | Existing suppression rules |
| P1 | **Dependency guard**: packages newly added to manifests checked against their registry and advisory feeds | 4 | Manifest diffing |
| P2 | **Doctor**: detect languages, say exactly which tools are missing and how to install them | 2 | Existing `/hatchlock:doctor` |

**Not claiming** any of P0–P2 on the website until it ships. The site copy follows the product.
