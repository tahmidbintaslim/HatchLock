import { page, REPO } from "./layout.mjs";
import { lab } from "./home.mjs";

export const demo = page({
  path: "/hosted-demo/",
  title: "Live check · HatchLock",
  description: "Run HatchLock’s hosted checker on two sample edits in TypeScript, Python or Go. No account needed.",
  bodyClass: "is-plain",
  body: `<main id="main">
  <section class="sheet pink plain-head" aria-labelledby="title">
    <div class="sheet-in">
      <h1 id="title">Which edit hides the error?</h1>
      <p class="intro">Each pair makes the same error disappear. One fixes it, the other tells the checker to look away. Run both and see which one HatchLock holds.</p>
      ${lab("h2")}
    </div>
  </section>
  <section class="sheet white" aria-labelledby="walk">
    <div class="sheet-in walk">
      <div>
        <h2 id="walk">The same check inside a chat</h2>
        <p>This recording shows the hosted checker connected to an agent. It flags the line, the agent fixes the value, and the second check comes back clear.</p>
        <p>The hosted checker matches patterns. It doesn’t run your code, so keep your compiler and tests. For blocking inside the agent’s edit loop, <a href="/docs/quickstart/">install the plugin</a>.</p>
        <p class="note-line"><a href="/hosted-demo/walkthrough.mp4" download>Download video</a> · <a href="/hosted-demo/flagged.png">Flagged edit</a> · <a href="/hosted-demo/clean.png">Correction</a></p>
      </div>
      <div class="field video"><span class="lab">Walkthrough · synthetic code</span><video controls playsinline preload="metadata" poster="/hosted-demo/flagged.png" aria-label="HatchLock code review walkthrough" src="/hosted-demo/walkthrough.mp4"></video></div>
    </div>
  </section>
</main>`,
  scripts: ["/review.js"],
});

export const contact = page({
  path: "/contact/",
  title: "Contact · HatchLock",
  description: "How to report a bug, ask a question or reach the HatchLock maintainer.",
  bodyClass: "is-plain",
  body: `<main id="main">
  <section class="sheet white plain-head" aria-labelledby="title">
    <div class="sheet-in narrow">
      <h1 id="title">Contact</h1>
      <p class="intro">Tahmid Bin Taslim Rafi maintains the project.</p>
      <div class="split-note">
        <div class="field">
          <span class="lab">Project support</span>
          <p>For bugs, client compatibility and feature requests, open a GitHub issue. Include the client name, installation mode and a minimal synthetic example.</p>
          <p><a href="${REPO}/issues">Open project issues</a></p>
        </div>
        <div class="field">
          <span class="lab">Project maintainer</span>
          <p>Find the project maintainer and public contact information on the developer’s profile. For a sensitive report, request a private channel before sharing details.</p>
          <p><a href="https://github.com/tahmidbintaslim">View the maintainer profile</a></p>
        </div>
      </div>
    </div>
  </section>
</main>`,
});
