import { page, REPO } from "./layout.mjs";
import { lab } from "./home.mjs";
import { icon, github } from "./icons.mjs";

export const plainHead = (title, lede) => `<section class="border-b bg-muted/30">
    <div class="mx-auto max-w-6xl px-4 pb-12 pt-14 sm:px-6 sm:pt-20">
      <h1 id="title" class="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">${title}</h1>
      ${lede ? `<p class="mt-5 max-w-2xl text-lg text-muted-foreground">${lede}</p>` : ""}
    </div>
  </section>`;

export const demo = page({
  path: "/hosted-demo/",
  title: "Live check · HatchLock",
  description: "Run HatchLock’s hosted checker on two sample edits in TypeScript, Python or Go. No account needed.",
  body: `<main id="main" aria-labelledby="title">
  ${plainHead("Which edit hides the error?", "Each pair makes the same error disappear. One fixes it, the other tells the checker to look away. Run both and see which one HatchLock flags.")}
  <section class="mx-auto max-w-6xl px-4 pb-8 sm:px-6">${lab()}</section>
  <section class="mx-auto grid max-w-6xl items-start gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1.3fr]" aria-labelledby="walk">
    <div>
      <h2 id="walk" class="text-2xl font-bold tracking-tight sm:text-3xl">The same check inside a chat</h2>
      <p class="mt-4 text-muted-foreground">This recording shows the hosted checker connected to an agent. It flags the line, the agent fixes the value, and the second check comes back clear.</p>
      <div class="alert alert-note mt-6">${icon("info")}<div class="alert-title">A pattern check, not a compiler</div><div class="alert-description"><p>The hosted checker doesn’t run your code, so keep your compiler and tests. To hold edits inside the agent’s edit loop, <a class="font-medium text-foreground underline underline-offset-4" href="/docs/quickstart/">install the plugin</a>.</p></div></div>
      <div class="mt-6 flex flex-wrap gap-2">
        <a class="btn btn-outline btn-sm" href="/hosted-demo/walkthrough.mp4" download>Download video</a>
        <a class="btn btn-ghost btn-sm" href="/hosted-demo/flagged.png">Flagged edit</a>
        <a class="btn btn-ghost btn-sm" href="/hosted-demo/clean.png">Correction</a>
      </div>
    </div>
    <figure class="window">
      <div class="window-bar"><div class="window-dots" aria-hidden="true"><span></span><span></span><span></span></div><span class="text-xs text-muted-foreground">Walkthrough · synthetic code</span></div>
      <video class="block w-full" controls playsinline preload="metadata" poster="/hosted-demo/flagged.png" aria-label="HatchLock code review walkthrough" src="/hosted-demo/walkthrough.mp4"></video>
    </figure>
  </section>
</main>`,
  scripts: ["/review.js"],
});

const contactCard = (ic, title, text, href, label, ext) => `<div class="card">
      <div class="card-header gap-3"><span class="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">${ic}</span><h2 class="card-title text-lg">${title}</h2><p class="card-description leading-relaxed">${text}</p></div>
      <div class="card-footer mt-auto"><a class="btn btn-outline" href="${href}">${label}${ext ? icon("external-link") : ""}</a></div>
    </div>`;

export const contact = page({
  path: "/contact/",
  title: "Contact · HatchLock",
  description: "How to report a bug, ask a question or reach the HatchLock maintainer.",
  body: `<main id="main" aria-labelledby="title">
  ${plainHead("Contact", "Tahmid Bin Taslim Rafi maintains the project.")}
  <section class="mx-auto grid max-w-6xl gap-4 px-4 py-14 sm:px-6 md:grid-cols-2">
    ${contactCard(icon("circle-help", "size-5"), "Project support", "For bugs, client compatibility and feature requests, open a GitHub issue. Include the client name, installation mode and a minimal synthetic example.", `${REPO}/issues`, "Open project issues", true)}
    ${contactCard(github("size-5"), "Project maintainer", "Find the maintainer and public contact details on their GitHub profile. For a sensitive report, ask for a private channel before sharing details.", "https://github.com/tahmidbintaslim", "View the maintainer profile", true)}
  </section>
</main>`,
});
