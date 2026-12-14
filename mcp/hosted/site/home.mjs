import { page, code, esc, INSTALL, REPO } from "./layout.mjs";

// The guardrail's real output for this edit (scripts/guard-escape-hatches.sh).
export const HELD_MESSAGE = `[HatchLock Guardrail] Blocked: this edit would hide a type error in src/cart.ts:
1:// @ts-ignore
Fix the type instead. Only add "hatchlock-allow: <reason>" on the same line if the user explicitly asked for this suppression or the line is a test that expects a type error; never add it on your own to get past this check.`;

export function lab(heading = "h2") {
  return `<div id="lab" class="lab-sheet" hidden>
      <div class="choices" role="group" aria-label="Language"></div>
      <div class="lab-grid">
        <div class="cell wide"><span class="lab">File</span><strong id="file" class="typed"></strong></div>
        <div class="cell">
          <${heading} class="lab">Edit A · hides the error</${heading}>
          <pre id="before" class="typed"></pre>
          <p id="left" class="pending">Ready to check</p>
        </div>
        <div class="cell">
          <${heading} class="lab">Edit B · fixes the cause</${heading}>
          <pre id="after" class="typed"></pre>
          <p id="right" class="pending">Ready to check</p>
        </div>
        <div class="cell wide run-row">
          <button id="run" type="button" class="btn">Run both edits</button>
          <p id="state" role="status">Only the displayed samples and filename go to HatchLock.</p>
        </div>
        <div class="cell wide"><span class="lab">Why it matters</span><p id="why"></p></div>
      </div>
    </div>
    <noscript><p>Turn on JavaScript to run the live check, or call the <a href="/docs/reference/hosted-api/">hosted API</a> directly.</p></noscript>`;
}

const languages = [
  ["TypeScript, JavaScript, Vue", "@ts-ignore · @ts-expect-error · @ts-nocheck · eslint-disable · as any · : any · &lt;any&gt; · Record&lt;string, any&gt;"],
  ["Python and notebooks", "# type: ignore · # pyright: ignore"],
  ["PHP", "@phpstan-ignore · @psalm-suppress"],
  ["Rust", "#[allow(dead_code)] · #[allow(unused…)]"],
  ["Go", "//nolint"],
];

const routes = [
  ["Claude Code", "The plugin. Holds edits before they’re written, checks files after each edit and runs your compilers at the end of the turn. Includes six skills.", "/docs/quickstart/", "Quickstart"],
  ["Cursor", "The plugin with a Write hook, or MCP tools your agent calls when you ask.", "/docs/guides/cursor/", "Cursor guide"],
  ["Copilot CLI, Grok Build, Devin, Junie, Antigravity", "The same plugin. What runs depends on each tool’s hook support.", "/docs/guides/other-agents/", "Other agents"],
  ["Claude.ai, Cline and other MCP clients", "The hosted check. Send a snippet and get back the lines that add a suppression.", "/docs/guides/connect/", "Connect a client"],
  ["ChatGPT and Codex", "The skills, as guidance for the agent. Nothing is blocked.", "/docs/guides/other-agents/#chatgpt-and-codex", "Other agents"],
  ["Before a commit", "Review staged files, including edits made from a terminal.", "/docs/guides/staged-review/", "Staged review"],
];

const installBox = (id) => `<div class="field install" data-copy>
          <span class="lab" id="${id}">Install in Claude Code</span>
          <pre aria-labelledby="${id}"><code>${esc(INSTALL)}</code></pre>
        </div>`;

export default page({
  path: "/",
  title: "HatchLock — Stop your coding agent from hiding type errors",
  description: "HatchLock checks each edit before it’s written. When an AI agent adds @ts-ignore, as any or # type: ignore, the edit is held and the agent fixes the type instead.",
  bodyClass: "is-home",
  tone: "on-canary",
  body: `<main id="main">
  <section class="sheet canary first" aria-labelledby="title">
    <div class="sheet-in">
    <div class="form slip" data-state="held">
      <div class="cell title">
        <h1 id="title">Stop your coding agent from hiding type&nbsp;errors.</h1>
        <p class="lede">HatchLock checks each edit before it’s written. If the agent adds <code>@ts-ignore</code>, <code>as any</code> or <code># type: ignore</code> to make an error go away, the edit is held and the agent fixes the type instead.</p>
      </div>
      <div class="cell action">
        ${installBox("install-top")}
        <p class="aside">Free and MIT licensed. Runs on your machine with the compilers you already have. <a href="/docs/guides/other-agents/">Using another agent?</a></p>
      </div>
      <div class="cell change">
        <span class="lab">Change from agent · src/cart.ts</span>
        <pre class="typed diff"><span class="when-held">+ // @ts-ignore
+ const count: number = "3";</span><span class="when-passed">+ const count: number = 3;</span></pre>
      </div>
      <div class="cell meta"><span class="lab">Checkpoint</span><span class="typed">Before write</span></div>
      <div class="cell decision">
        <span class="lab">Decision</span>
        <span class="stamp held when-held" aria-hidden="true">Held</span>
        <span class="stamp passed when-passed" aria-hidden="true">Passed</span>
        <span class="visually-hidden" aria-live="polite"><span class="when-held">Held</span><span class="when-passed">Passed</span></span>
        <button type="button" class="btn ghost flip" aria-pressed="false" hidden>Show the fix</button>
        <p class="release"><span class="lab">To release on purpose</span><code>hatchlock-allow: &lt;reason&gt;</code> on the same line. The reason is required.</p>
      </div>
      <div class="cell message">
        <span class="lab">What the agent is told</span>
        <pre class="typed when-held">${esc(HELD_MESSAGE)}</pre>
        <p class="typed when-passed">Nothing. The edit is written, and HatchLock stays quiet.</p>
      </div>
    </div>
    </div>
  </section>

  <section class="sheet white" aria-labelledby="how">
    <div class="sheet-in">
      <h2 id="how">Three checks. No setup.</h2>
      <p class="intro">HatchLock runs at three points in every agent turn. You don’t configure anything, and you only hear from it when something is wrong.</p>
      <table class="form-table checks">
        <thead><tr><th scope="col">When</th><th scope="col">What happens</th></tr></thead>
        <tbody>
          <tr><th scope="row">Before each write</th><td>The new text is scanned for suppressions. If it adds one, the write is held and the agent is told to fix the type.</td></tr>
          <tr><th scope="row">After each edit</th><td>A quick check runs on that one file, such as <code>pyright</code>, <code>php -l</code> or <code>gofmt -e</code>. Errors go back to the agent.</td></tr>
          <tr><th scope="row">End of the turn</th><td>Your project compilers run once, such as <code>tsc --noEmit</code>, <code>cargo check</code> or <code>go vet</code>. If they fail, the agent gets one more round to fix them.</td></tr>
        </tbody>
      </table>
      <p class="note-line">Everything runs locally. A missing tool skips that check instead of failing. HatchLock makes no network calls and sends no telemetry. <a href="/docs/how-it-works/">How it works</a></p>
    </div>
  </section>

  <section class="sheet blue" aria-labelledby="held">
    <div class="sheet-in">
      <h2 id="held">What gets held</h2>
      <p class="intro">New suppressions in these languages. Existing ones keep working, so you can add HatchLock to an old repository today.</p>
      <table class="form-table patterns">
        <thead><tr><th scope="col">Language</th><th scope="col">Held when an edit adds</th></tr></thead>
        <tbody>
          ${languages.map(([lang, list]) => `<tr><th scope="row">${lang}</th><td><code class="list">${list}</code></td></tr>`).join("\n          ")}
        </tbody>
      </table>
      <div class="split-note">
        <div class="field">
          <span class="lab">Need one on purpose?</span>
          <p>Put <code>hatchlock-allow:</code> and a reason on the same line. The reason is required, and the agent is told never to add one just to get past the check.</p>
          <pre class="typed">// @ts-expect-error hatchlock-allow: asserting this call is a type error</pre>
        </div>
        <div class="field">
          <span class="lab">Keep every exception for review</span>
          <p>Start your agent with <code>HATCHLOCK_ALLOW_INLINE=0</code> and new suppressions are held even with a reason. <a href="/docs/exceptions/">Exceptions and settings</a></p>
        </div>
      </div>
    </div>
  </section>

  <section class="sheet white" aria-labelledby="differ">
    <div class="sheet-in two-col">
      <div>
        <h2 id="differ">Keep your linter. This works at a different moment.</h2>
      </div>
      <div class="prose-col">
        <p>Your compiler finds the type error. A lint rule can ban <code>@ts-ignore</code>, but it usually runs after the edit is made and flags every old suppression in the repository too.</p>
        <p>HatchLock runs inside the agent’s edit loop. It holds only the suppressions this edit adds, and the message tells the agent what to do instead, so the fix happens in the same turn instead of in your review.</p>
        <p>It doesn’t fix code for you, and it isn’t a type checker. It matches text, so an example in a comment can trigger it, and a clean result doesn’t prove the code works. Keep your compiler, linter and tests.</p>
      </div>
    </div>
  </section>

  <section class="sheet blue" aria-labelledby="privacy">
    <div class="sheet-in">
      <h2 id="privacy">Where your code goes</h2>
      <p class="intro">Three of the four ways to run HatchLock never send code anywhere. The hosted check only sees what you choose to send.</p>
      <table class="form-table privacy">
        <thead><tr><th scope="col">Mode</th><th scope="col">What it reads</th><th scope="col">Where it runs</th></tr></thead>
        <tbody>
          <tr><th scope="row">Plugin hooks</th><td>Each edit the agent makes, and your project for compiler checks.</td><td>Your machine. No network calls, no telemetry.</td></tr>
          <tr><th scope="row">Local MCP tools</th><td>Snippets and files your agent passes in.</td><td>Your machine, through the <code>hatchlock-mcp</code> package.</td></tr>
          <tr><th scope="row">Staged review</th><td>What Git has staged.</td><td>Your machine, from a HatchLock checkout.</td></tr>
          <tr><th scope="row">Hosted check</th><td>Only the filename and snippets sent to it.</td><td>A stateless service on Vercel. Snippets are processed in memory and not stored. <a href="/privacy.html">Privacy policy</a></td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section class="sheet pink" aria-labelledby="try">
    <div class="sheet-in">
      <h2 id="try">Try the check on two edits</h2>
      <p class="intro">This runs the hosted checker on sample code. Pick a language, then run both edits.</p>
      ${lab("h3")}
    </div>
  </section>

  <section class="sheet white" aria-labelledby="where">
    <div class="sheet-in">
      <h2 id="where">Use it where you work</h2>
      <table class="form-table routes">
        <thead><tr><th scope="col">Where</th><th scope="col">What you get</th><th scope="col"><span class="visually-hidden">Guide</span></th></tr></thead>
        <tbody>
          ${routes.map(([where, what, href, label]) => `<tr><th scope="row">${where}</th><td>${what}</td><td><a href="${href}">${label}</a></td></tr>`).join("\n          ")}
        </tbody>
      </table>
    </div>
  </section>

  <section class="sheet canary close" aria-labelledby="start">
    <div class="sheet-in close-in">
      <h2 id="start">Two commands. Then it stays out of your way.</h2>
      ${installBox("install-bottom")}
      <p class="close-links"><a class="btn" href="/docs/quickstart/">Read the quickstart</a><a class="btn ghost" href="${REPO}">View on GitHub</a></p>
    </div>
  </section>
</main>`,
  scripts: ["/review.js"],
});
