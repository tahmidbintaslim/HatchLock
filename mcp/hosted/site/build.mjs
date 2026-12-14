// Renders the HatchLock website into ../public. Run with `npm run site`.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import home from "./home.mjs";
import { demo, contact, plainHead } from "./pages.mjs";
import { pages as docs } from "./docs.mjs";
import { page, DOCS } from "./layout.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, "..", "public");

const privacy = page({
  path: "/privacy.html",
  title: "Privacy · HatchLock",
  description: "How HatchLock processes snippet checks and website requests.",
  body: `<main id="main" aria-labelledby="title">
  ${plainHead("Privacy", "How HatchLock processes snippet checks and website requests.")}
  <article class="prose-page mx-auto max-w-3xl px-4 py-14 sm:px-6">
    ${readFileSync(join(here, "privacy-body.html"), "utf8").trim()}
  </article>
</main>`,
});

export function render() {
  const files = { "index.html": home, "hosted-demo/index.html": demo, "contact/index.html": contact, "privacy.html": privacy };
  const paths = DOCS.flatMap(([, items]) => items.map(([href]) => href));
  docs.forEach((html, i) => { files[paths[i].slice(1) + "index.html"] = html; });
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [file, html] of Object.entries(render())) {
    const out = join(pub, file);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, html);
    console.log("wrote public/" + file);
  }
}
