# HatchLock content plan

How the website explains HatchLock. Written Dec 14, 2026. Uses April Dunford's positioning steps (alternatives, unique attributes, value, who cares, market frame), then a message hierarchy that every page follows.

## 1. Positioning

**What people do today instead (competitive alternatives)**

| Alternative | Why it falls short |
| :--- | :--- |
| Tell the agent in CLAUDE.md or the prompt: "never use `any`" | Instructions are advice. Under pressure to make `tsc` pass, agents still reach for `as any`, `@ts-ignore` or `# type: ignore`. |
| Lint rules such as `ban-ts-comment`, `no-explicit-any` | They run after the turn, often only in CI, so the shortcut lands in a branch and is found in review. Turning them on flags every old suppression too. |
| Write your own Claude Code hook | Possible, but one language at a time, and you maintain the patterns, the diffing and the agent-facing message yourself. |
| Review every agent diff by hand | Works until you miss one. A one-word `as any` is easy to skim past. |

**What only HatchLock does (unique attributes)**
- Runs inside the agent's edit loop and holds the edit *before* it is written.
- Compares the edit with the text it replaces, so only *new* suppressions are held. Existing ones keep working.
- Tells the agent exactly what went wrong and to fix the type, in the same turn.
- Covers TypeScript/JavaScript/Vue, Python, PHP, Rust and Go, plus per-file checks after each edit and the project compiler at the end of the turn.
- Local, no telemetry, MIT. Works in Claude Code, Copilot CLI, Cursor and other agents; an optional hosted MCP check for clients without hooks.

**Value (what that means for the user)**
- The type error gets fixed while the agent still has the context, not hidden until review or production.
- You can add it to an old repository today, with no cleanup and no config.
- Exceptions stay deliberate: a suppression needs `hatchlock-allow:` and a reason, and can be locked to human review.

**Who cares most**
Developers and small teams who let coding agents edit typed codebases (TypeScript first) and review the agent's pull requests. They have already found an `as any` an agent slipped in.

**Market frame**
A guardrail for coding agents. Not a linter, not a type checker, not AI code review. It sits between the agent and your files and keeps your existing tools honest.

## 2. Message hierarchy

1. **Promise (hero):** Make your coding agent fix type errors, not hide them.
2. **Problem:** When an agent can't make an error go away, it often silences it: `@ts-ignore`, `as any`, `# type: ignore`. The checker goes quiet; the bug stays.
3. **How:** Three checks in every turn: before each write, after each edit, at the end of the turn.
4. **Why not a lint rule:** It works at a different moment, inside the turn, and only on new suppressions.
5. **Safe to adopt:** Only new shortcuts, explicit exceptions, runs locally, free.
6. **Proof:** The real guardrail message and the live check. No invented numbers.
7. **Act:** Install for your agent.

## 3. Voice

- Say what it does in plain words. Short sentences. Name the shortcut (`as any`), not "unsafe patterns".
- Every claim must be true of the shipped code. No "AI-powered", no "fixes your code", no statistics we don't have.
- Admit limits on the page (matches text, shell edits can bypass the hook). Honesty is the trust signal for developers.

## 4. Homepage outline

| Section | Job | Key line |
| :--- | :--- | :--- |
| Hero | Promise + install | Make your coding agent fix type errors, not hide them. |
| Problem | Name the pain in the user's words | The error disappears. The bug doesn't. |
| How it works | Three checkpoints | Before each write · after each edit · end of the turn |
| Shortcuts it holds | Show it's concrete, per language | Only new ones are held |
| Compared with | Answer "why not my linter / CLAUDE.md?" | Instructions are advice. HatchLock is a check. |
| Where your code goes | Remove the privacy objection | Three of four modes never send code anywhere |
| Live check | Proof | Run both edits |
| FAQ | Remaining objections | Fixes code? Old suppressions? Exceptions? Bypass? Cost? |
| Install | Act | Two commands |

## 5. Docs principles

- Every page answers one question, named in its title ("Install in Claude Code", not "Getting started").
- Quickstart in under a minute: install, see one held edit, done.
- Reference pages list facts in tables; guides tell steps in order.
