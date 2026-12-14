import { page, code, esc, INSTALL, REPO } from "./layout.mjs";
import { icon, github } from "./icons.mjs";

// The guardrail's real output for this edit (scripts/guard-escape-hatches.sh).
export const HELD_MESSAGE = `[HatchLock Guardrail] Blocked: this edit would hide a type error in src/cart.ts:
1:// @ts-ignore
Fix the type instead. Only add "hatchlock-allow: <reason>" on the same line if the user explicitly asked for this suppression or the line is a test that expects a type error; never add it on your own to get past this check.`;

const section = (id, title, intro, body, cls = "") => `<section class="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-24 ${cls}" aria-labelledby="${id}">
  <div class="max-w-2xl">
    <h2 id="${id}" class="text-3xl font-bold tracking-tight sm:text-4xl">${title}</h2>
    ${intro ? `<p class="mt-4 text-lg text-muted-foreground">${intro}</p>` : ""}
  </div>
  ${body}
</section>`;

// Interactive two-edit check against the hosted checker (driven by /review.js).
export function lab() {
  return `<div id="lab" class="card mt-10 gap-0 overflow-hidden py-0" hidden>
  <div class="flex flex-wrap items-center gap-3 border-b bg-muted/40 px-5 py-3">
    <div class="choices tabs-list" role="group" aria-label="Language"></div>
    <span class="ml-auto inline-flex items-center gap-2 text-sm text-muted-foreground">${icon("file-code-2")}<strong id="file" class="font-mono font-medium text-foreground"></strong></span>
  </div>
  <div class="grid md:grid-cols-2">
    <div class="border-b p-5 md:border-b-0 md:border-r">
      <h3 class="flex items-center gap-2 text-sm font-semibold"><span class="badge badge-held">Edit A</span>Hides the error</h3>
      <pre id="before" class="mt-3 min-h-28 overflow-x-auto rounded-lg border bg-muted/60 p-3 text-[13px] leading-6"></pre>
      <p id="left" class="pending">Ready to check</p>
    </div>
    <div class="p-5">
      <h3 class="flex items-center gap-2 text-sm font-semibold"><span class="badge badge-passed">Edit B</span>Fixes the cause</h3>
      <pre id="after" class="mt-3 min-h-28 overflow-x-auto rounded-lg border bg-muted/60 p-3 text-[13px] leading-6"></pre>
      <p id="right" class="pending">Ready to check</p>
    </div>
  </div>
  <div class="flex flex-wrap items-center gap-4 border-t bg-muted/30 px-5 py-4">
    <button id="run" type="button" class="btn btn-default">${icon("play")}Run both edits</button>
    <p id="state" role="status" class="text-sm text-muted-foreground">Only the displayed samples and filename go to HatchLock.</p>
  </div>
  <div class="border-t px-5 py-4 text-sm"><span class="font-medium">Why it matters: </span><span id="why" class="text-muted-foreground"></span></div>
</div>
<noscript><p class="mt-6">Turn on JavaScript to run the live check, or call the <a class="underline" href="/docs/reference/hosted-api/">hosted API</a> directly.</p></noscript>`;
}

const installTabs = [
  ["Claude Code", INSTALL],
  ["Copilot CLI", "copilot plugin marketplace add tahmidbintaslim/HatchLock\ncopilot plugin install hatchlock@hatchlock-marketplace"],
  ["Cursor", "git clone https://github.com/tahmidbintaslim/HatchLock.git\ncursor-agent --plugin-dir \"$PWD/HatchLock\""],
  ["MCP", "claude mcp add --transport http hatchlock https://hatchlock.tahmid.space/mcp"],
];

const tabs = (name, items) => `<div data-tabs class="code-block">
  <div class="flex items-center gap-2 border-b border-white/10 px-2 py-1.5">
    <div role="tablist" aria-label="${name}" class="flex min-w-0 flex-1 gap-1 overflow-x-auto">
      ${items.map(([label], i) => `<button type="button" role="tab" id="${name}-t${i}" aria-controls="${name}-p${i}" aria-selected="${i === 0}" tabindex="${i ? -1 : 0}" class="shrink-0 rounded-md px-2.5 py-1 text-xs font-medium text-code-foreground/60 transition-colors hover:text-code-foreground aria-selected:bg-white/10 aria-selected:text-code-foreground cursor-pointer">${label}</button>`).join("")}
    </div>
    <span data-copy-slot></span>
  </div>
  ${items.map(([, text], i) => `<div role="tabpanel" id="${name}-p${i}" aria-labelledby="${name}-t${i}"${i ? " hidden" : ""} data-copy><pre class="!pr-4"><code>${esc(text)}</code></pre></div>`).join("\n  ")}
</div>`;

const agents = ["Claude Code", "Cursor", "GitHub Copilot CLI", "Grok Build", "Devin", "JetBrains Junie", "Google Antigravity", "Cline", "Claude.ai", "ChatGPT and Codex"];

const steps = [
  ["shield-check", "Before each write", "The new text is scanned for suppressions. If the edit adds one, the write is held and the agent is told to fix the type.", "PreToolUse · Write, Edit, NotebookEdit"],
  ["file-search", "After each edit", "A quick check runs on that one file, such as pyright, php -l or gofmt -e. Errors go straight back to the agent.", "PostToolUse · Write, Edit"],
  ["flag", "End of the turn", "Your project compilers run once, such as tsc --noEmit, cargo check or go vet. If they fail, the agent gets one more round.", "Stop · at most once per turn"],
];

const languages = [
  ["TypeScript", "cart.ts", ["@ts-ignore", "@ts-expect-error", "@ts-nocheck", "eslint-disable", "as any", ": any", "<any>", "Record<string, any>"], '+ const user = raw as any as User;', "Validate the incoming data before using it."],
  ["Python", "cart.py", ["# type: ignore", "# pyright: ignore"], '+ count: int = "3"  # type: ignore', "Use an integer, or convert the value where it comes in."],
  ["PHP", "Cart.php", ["@phpstan-ignore", "@psalm-suppress"], "+ /** @psalm-suppress InvalidArgument */", "Pass the type the function expects."],
  ["Rust", "cart.rs", ["#[allow(dead_code)]", "#[allow(unused…)]"], "+ #[allow(unused_variables)]", "Use the value or remove it."],
  ["Go", "save.go", ["//nolint"], "+ file.Close() //nolint:errcheck", "Return the error so the caller can handle it."],
];

const langTabs = `<div data-tabs class="card min-w-0 gap-0 py-0 lg:col-span-2">
  <div class="card-header gap-3 border-b py-5">
    <h3 class="card-title text-lg">Held when an edit adds</h3>
    <div role="tablist" aria-label="Languages" class="tabs-list max-w-full justify-start overflow-x-auto">
      ${languages.map(([l], i) => `<button type="button" role="tab" id="lang-t${i}" aria-controls="lang-p${i}" aria-selected="${i === 0}" tabindex="${i ? -1 : 0}" class="tabs-trigger flex-none">${l}</button>`).join("")}
    </div>
  </div>
  ${languages.map(([, file, pats, line, fix], i) => `<div role="tabpanel" id="lang-p${i}" aria-labelledby="lang-t${i}"${i ? " hidden" : ""} class="card-content grid gap-5 py-6">
    <div class="flex flex-wrap gap-2">${pats.map(p => `<code class="badge badge-outline font-mono text-[0.8rem]">${esc(p)}</code>`).join("")}</div>
    <div class="overflow-hidden rounded-lg border">
      <div class="flex items-center justify-between border-b bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground"><span class="font-mono">${file}</span><span class="badge badge-held">Held</span></div>
      <pre class="overflow-x-auto bg-destructive-soft px-3 py-2.5 text-[13px] text-destructive">${esc(line)}</pre>
    </div>
    <p class="flex items-start gap-2 text-sm text-muted-foreground">${icon("lightbulb", "mt-0.5 size-4 shrink-0 text-foreground")}${fix}</p>
  </div>`).join("\n  ")}
</div>`;

const compare = [
  ["When it runs", "When you build or run the type checker", "When you run the linter, often only in CI", "Before the agent’s write lands, after each edit and at the end of the turn"],
  ["Sees a new <code>@ts-ignore</code>", "No. The suppression hides the error from it", "Yes, if you turn on a rule such as <code>ban-ts-comment</code>", "Yes, in TypeScript, Python, PHP, Rust and Go"],
  ["Existing suppressions", "Not applicable", "Flags all of them unless you add a baseline", "Left alone. Only new ones are held"],
  ["What the agent hears", "Nothing, once the error is hidden", "A lint error, if it runs the linter", "Fix the type instead, in the same turn"],
];

const privacy = [
  ["laptop", "Plugin hooks", "Local", "Each edit the agent makes, and your project for compiler checks. No network calls, no telemetry."],
  ["terminal", "Local MCP tools", "Local", "Snippets and files your agent passes to the hatchlock-mcp package on your machine."],
  ["git-commit-horizontal", "Staged review", "Local", "What Git has staged, checked from a HatchLock checkout."],
  ["cloud", "Hosted check", "Hosted", "Only the filename and snippets sent to it. Processed in memory on Vercel and not stored."],
];

const faq = [
  ["Does HatchLock fix my code?", "No. It holds the edit and tells the agent what went wrong. The agent, or you, makes the fix. HatchLock then runs your compilers to check the result."],
  ["Will it flag the suppressions already in my repository?", "No. It compares each edit with the text it replaces and only holds suppressions the edit adds. You can install it in an old codebase without cleaning up first."],
  ["What if I really need a suppression?", "Put <code>hatchlock-allow:</code> and a reason on the same line. To keep every exception for human review, start your agent with <code>HATCHLOCK_ALLOW_INLINE=0</code>."],
  ["Does my code leave my machine?", "Not with the plugin, the local MCP tools or staged review. The optional hosted check only sees the snippets your agent sends to it, and doesn’t store them."],
  ["Can an agent get around it?", "Edits made through shell commands don’t pass through the before-write hook. Run staged review before committing, and keep your linter rules in CI."],
  ["What does it cost?", "Nothing. HatchLock is free and open source under the MIT license."],
];

export default page({
  path: "/",
  title: "HatchLock — Stop your coding agent from hiding type errors",
  description: "HatchLock checks each edit before it’s written. When an AI agent adds @ts-ignore, as any or # type: ignore, the edit is held and the agent fixes the type instead.",
  body: `<main id="main">
  <section class="relative isolate overflow-hidden" aria-labelledby="title">
    <div aria-hidden="true" class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px] bg-[radial-gradient(60%_60%_at_70%_0%,color-mix(in_oklab,var(--primary)_14%,transparent),transparent)]"></div>
    <div class="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pb-24">
      <div class="min-w-0">
        <h1 id="title" class="text-4xl font-bold tracking-tight sm:text-5xl lg:text-[3.6rem] lg:leading-[1.04]">Stop your coding agent from hiding type&nbsp;errors.</h1>
        <p class="mt-6 max-w-xl text-lg leading-8 text-muted-foreground">HatchLock checks each edit before it’s written. If the agent adds <code>@ts-ignore</code>, <code>as any</code> or <code># type: ignore</code> to make an error go away, the edit is held and the agent fixes the type instead.</p>
        <div class="mt-8 max-w-xl">${tabs("install", installTabs)}</div>
        <div class="mt-6 flex flex-wrap gap-3">
          <a href="/docs/quickstart/" class="btn btn-default btn-lg">Read the quickstart${icon("arrow-right")}</a>
          <a href="/hosted-demo/" class="btn btn-outline btn-lg">${icon("play")}Try the live check</a>
        </div>
        <ul class="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
          <li class="flex items-center gap-2">${icon("scale", "size-4 text-foreground")}Free, MIT licensed</li>
          <li class="flex items-center gap-2">${icon("laptop", "size-4 text-foreground")}Runs on your machine</li>
          <li class="flex items-center gap-2">${icon("eye-off", "size-4 text-foreground")}No telemetry</li>
        </ul>
      </div>

      <div class="relative min-w-0">
        <div aria-hidden="true" class="absolute -inset-4 -z-10 rounded-[2rem] bg-gradient-to-tr from-primary/15 via-transparent to-coral/15 blur-2xl"></div>
        <figure class="window slip" data-state="held">
          <div class="window-bar">
            <div class="window-dots" aria-hidden="true"><span></span><span></span><span></span></div>
            <span class="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">${icon("file-code-2", "size-3.5")}<span class="truncate font-mono">src/cart.ts · agent edit</span></span>
            <span class="ml-auto"><span class="badge badge-held when-held">${icon("octagon-x", "size-3")}Held before write</span><span class="badge badge-passed when-passed">${icon("circle-check-big", "size-3")}Written</span></span>
          </div>
          <div class="relative py-3 font-mono text-[13px] leading-7">
            <div class="when-held"><div class="diff-line diff-add"><span class="ln">1</span><span>+ // @ts-ignore</span></div><div class="diff-line diff-add"><span class="ln">2</span><span>+ const count: number = "3";</span></div></div>
            <div class="when-passed"><div class="diff-line diff-fix"><span class="ln">1</span><span>+ const count: number = 3;</span></div></div>
            <div class="diff-line"><span class="ln">3</span><span class="text-muted-foreground">  console.log(count + 1);</span></div>
            <span class="absolute right-5 top-3 when-held"><span class="stamp landing" aria-hidden="true">Held</span></span>
            <span class="absolute right-5 top-2 when-passed"><span class="stamp stamp-passed landing" aria-hidden="true">Passed</span></span>
          </div>
          <div class="border-t p-4">
            <div class="alert alert-held when-held">${icon("octagon-alert")}<div class="alert-title">What the agent is told</div><div class="alert-description"><pre class="whitespace-pre-wrap font-mono text-[12px] leading-5">${esc(HELD_MESSAGE)}</pre></div></div>
            <div class="alert alert-passed when-passed">${icon("circle-check-big")}<div class="alert-title">Nothing. The edit is written.</div><div class="alert-description"><p>HatchLock stays quiet when an edit is fine. Adding 1 now gives 4, not "31".</p></div></div>
          </div>
          <figcaption class="flex items-center justify-between gap-3 border-t bg-muted/40 px-4 py-3">
            <span class="text-xs text-muted-foreground">The real message from HatchLock’s guardrail</span>
            <button type="button" class="btn btn-outline btn-sm flip" aria-pressed="false" hidden>Show the fix</button>
          </figcaption>
        </figure>
      </div>
    </div>
  </section>

  <section class="border-y bg-muted/30" aria-label="Works with">
    <div class="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-3 px-4 py-6 sm:px-6">
      <span class="text-sm font-medium text-muted-foreground">Works with</span>
      ${agents.map(a => `<span class="badge badge-outline bg-background px-2.5 py-1 text-[0.8rem]">${a}</span>`).join("")}
    </div>
  </section>

  ${section("how", "Three checks, no setup", "HatchLock runs at three points in every agent turn. You don’t configure anything, and you only hear from it when something is wrong.", `
  <ol class="mt-12 grid gap-4 lg:grid-cols-3">
    ${steps.map(([ic, title, text, hook], i) => `<li class="card relative gap-4">
      <div class="card-header gap-3">
        <div class="flex items-center gap-3"><span class="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">${icon(ic, "size-5")}</span><span class="text-sm font-medium text-muted-foreground">Step ${i + 1}</span></div>
        <h3 class="card-title text-lg">${title}</h3>
        <p class="card-description text-[0.95rem] leading-relaxed">${text}</p>
      </div>
      <div class="card-content mt-auto"><code class="badge badge-secondary font-mono">${hook}</code></div>
    </li>`).join("")}
  </ol>
  <p class="mt-6 flex items-center gap-2 text-sm text-muted-foreground">${icon("info", "size-4")}Everything runs locally. A missing tool skips its check instead of failing. <a href="/docs/how-it-works/" class="font-medium text-foreground underline underline-offset-4">How it works</a></p>`)}

  <section class="border-t bg-muted/30">
  ${section("held", "Only the new shortcuts get held", "Existing suppressions keep working, so you can add HatchLock to an old repository today.", `
  <div class="mt-12 grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
    ${langTabs}
    <div class="grid min-w-0 grid-cols-1 gap-4">
      <div class="card gap-3 py-5">
        <div class="card-header"><h3 class="card-title flex items-center gap-2">${icon("lock", "size-4")}Need one on purpose?</h3><p class="card-description">Add <code>hatchlock-allow:</code> and a reason on the same line. The agent is told never to add one just to get past the check.</p></div>
        <div class="card-content"><pre class="overflow-x-auto rounded-lg border bg-muted p-3 text-[12px]">// @ts-expect-error hatchlock-allow: asserting
// this call is a type error</pre></div>
      </div>
      <div class="card overflow-hidden py-0 gap-0">
        <img src="/brand/mascot.webp" alt="HatchLock’s indigo turtle, whose shell is a padlock" width="1100" height="733" loading="lazy" class="aspect-[3/2] w-full object-cover">
        <p class="px-5 py-4 text-sm text-muted-foreground">The HatchLock turtle keeps its shell locked. Your type checker should too.</p>
      </div>
    </div>
  </div>`)}
  </section>

  ${section("linter", "Keep your linter. This works at a different moment.", "Your compiler finds the error and a lint rule can ban suppressions. HatchLock sits inside the agent’s edit loop, so the fix happens in the same turn instead of in your review.", `
  <div class="table-wrap mt-10 [&_table]:min-w-[44rem]">
    <table>
      <thead><tr><th scope="col"><span class="sr-only">Question</span></th><th scope="col">Compiler</th><th scope="col">Lint rule</th><th scope="col" class="text-primary">HatchLock</th></tr></thead>
      <tbody>${compare.map(([q, a, b, c]) => `<tr><th scope="row">${q}</th><td class="text-muted-foreground">${a}</td><td class="text-muted-foreground">${b}</td><td class="bg-accent/40 font-medium">${c}</td></tr>`).join("")}</tbody>
    </table>
  </div>
  <div class="alert alert-note mt-6">${icon("info")}<div class="alert-title">What HatchLock isn’t</div><div class="alert-description"><p>It doesn’t fix code and it isn’t a type checker. It matches text, so an example in a comment can trigger it, and a clean result doesn’t prove the code works. Keep your compiler, linter and tests.</p></div></div>`)}

  <section class="border-t bg-muted/30">
  ${section("privacy", "Where your code goes", "Three of the four ways to run HatchLock never send code anywhere. The hosted check only sees what you choose to send.", `
  <div class="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
    ${privacy.map(([ic, title, where, text]) => `<div class="card gap-3 py-5">
      <div class="card-header gap-3">
        <div class="flex items-center justify-between"><span class="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">${icon(ic)}</span><span class="badge ${where === "Local" ? "badge-passed" : "badge-secondary"}">${where}</span></div>
        <h3 class="card-title">${title}</h3>
        <p class="card-description leading-relaxed">${text}</p>
      </div>
    </div>`).join("")}
  </div>
  <p class="mt-6 text-sm text-muted-foreground"><a class="font-medium text-foreground underline underline-offset-4" href="/privacy.html">Read the privacy policy</a></p>`)}
  </section>

  ${section("try", "Try the check on two edits", "This runs the hosted checker on sample code. Pick a language, then run both edits.", lab())}

  <section class="border-t bg-muted/30">
  <div class="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 sm:py-24 lg:grid-cols-[1fr_1.4fr]">
    <div>
      <h2 id="faq" class="text-3xl font-bold tracking-tight sm:text-4xl">Questions</h2>
      <p class="mt-4 text-lg text-muted-foreground">Still unsure? <a class="font-medium text-foreground underline underline-offset-4" href="${REPO}/issues">Ask on GitHub</a>.</p>
    </div>
    <div class="card px-6 py-1">
      ${faq.map(([q, a], i) => `<details class="accordion-item"${i === 0 ? " open" : ""}><summary>${q}${icon("chevron-down")}</summary><div class="accordion-content"><p>${a}</p></div></details>`).join("\n      ")}
    </div>
  </div>
  </section>

  <section class="mx-auto max-w-6xl px-4 py-20 sm:px-6" aria-labelledby="start">
    <div class="relative overflow-hidden rounded-3xl bg-primary px-6 py-12 text-primary-foreground sm:px-12">
      <div class="grid items-center gap-10 lg:grid-cols-[1.2fr_1fr]">
        <div class="min-w-0">
          <h2 id="start" class="text-3xl font-bold tracking-tight sm:text-4xl">Two commands. Then it stays out of your way.</h2>
          <p class="mt-4 max-w-lg text-primary-foreground/80">Install the plugin in Claude Code and keep working. You’ll only see HatchLock when an edit tries to hide an error.</p>
          <div class="mt-8 max-w-xl">${code("Terminal", INSTALL)}</div>
          <div class="mt-6 flex flex-wrap gap-3">
            <a href="/docs/quickstart/" class="btn btn-lg bg-primary-foreground text-primary hover:bg-primary-foreground/90">Read the quickstart</a>
            <a href="${REPO}" class="btn btn-lg border border-primary-foreground/30 hover:bg-primary-foreground/10">${github("size-4")}View on GitHub</a>
          </div>
        </div>
        <img src="/brand/mascot.webp" alt="" width="1100" height="733" loading="lazy" class="hidden aspect-[3/2] w-full rounded-2xl object-cover shadow-2xl lg:block">
      </div>
    </div>
  </section>
</main>`,
  scripts: ["/review.js"],
});
