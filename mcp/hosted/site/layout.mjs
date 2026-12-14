// Shared page shell for the static HatchLock website. `npm run site` (in mcp/hosted) writes public/.
// Styling: Tailwind CSS with shadcn/ui tokens and component recipes; see styles.css.
import { icon, github } from "./icons.mjs";

export const ORIGIN = "https://hatchlock.tahmid.space";
export const REPO = "https://github.com/tahmidbintaslim/HatchLock";
export const INSTALL = "claude plugin marketplace add tahmidbintaslim/HatchLock\nclaude plugin install hatchlock@hatchlock-marketplace";

export const esc = s => String(s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Dark code block with a label and a Copy button (added by site.js).
export function code(label, text, { copy = true } = {}) {
  return `<figure class="code-block"${copy ? " data-copy" : ""}>
  <figcaption class="code-label"><span>${esc(label)}</span><span data-copy-slot></span></figcaption>
  <pre><code>${esc(text)}</code></pre>
</figure>`;
}

const mark = (cls = "size-7") => `<img src="/brand/icon.svg" alt="" class="${cls} rounded-md" width="28" height="28">`;

// Worn-ink texture for the inspection stamps; referenced as filter: url(#worn).
const inkFilter = `<svg class="defs" aria-hidden="true" focusable="false"><filter id="worn" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="11" result="noise"/><feColorMatrix in="noise" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -1.4 1.4" result="speckle"/><feComposite in="SourceGraphic" in2="speckle" operator="in"/></filter></svg>`;

const nav = [
  ["/docs/", "Docs"],
  ["/docs/quickstart/", "Quickstart"],
  ["/hosted-demo/", "Live check"],
];

export function header(current) {
  const link = ([href, label]) => {
    const here = current === href || (href === "/docs/" && current?.startsWith("/docs/") && current !== "/docs/quickstart/");
    return `<a href="${href}" class="rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground ${here ? "text-foreground" : "text-muted-foreground"}"${here ? ' aria-current="page"' : ""}>${label}</a>`;
  };
  return `<header class="sticky top-0 z-40 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/70">
  <div class="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
    <a href="/" class="flex items-center gap-2.5 text-[1.05rem] font-bold tracking-tight">${mark()}<span>HatchLock</span></a>
    <nav aria-label="Main" class="ml-4 hidden items-center gap-1 md:flex">${nav.map(link).join("")}</nav>
    <div class="ml-auto flex items-center gap-2">
      <a href="${REPO}" class="btn btn-ghost btn-sm hidden sm:inline-flex" aria-label="HatchLock on GitHub">${github("size-4")}<span>GitHub</span></a>
      <a href="/docs/quickstart/" class="btn btn-default btn-sm hidden sm:inline-flex">Install</a>
      <details class="relative md:hidden" data-menu>
        <summary class="btn btn-outline btn-icon list-none [&::-webkit-details-marker]:hidden" aria-label="Open menu">${icon("menu")}</summary>
        <nav aria-label="Mobile" class="absolute right-0 top-11 z-50 grid w-56 gap-1 rounded-xl border bg-popover p-2 shadow-lg">
          ${nav.map(link).join("\n          ")}
          <a href="${REPO}" class="flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent">${github("size-4")}GitHub</a>
          <a href="/docs/quickstart/" class="btn btn-default btn-sm mt-1">Install</a>
        </nav>
      </details>
    </div>
  </div>
</header>`;
}

export function footer() {
  const col = (title, links) => `<div><p class="text-sm font-semibold">${title}</p><ul class="mt-3 space-y-2 text-sm">${links.map(([h, l]) => `<li><a href="${h}" class="text-muted-foreground transition-colors hover:text-foreground">${l}</a></li>`).join("")}</ul></div>`;
  return `<footer class="border-t bg-muted/30">
  <div class="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
    <div class="max-w-xs">
      <a href="/" class="flex items-center gap-2.5 font-bold tracking-tight">${mark()}<span>HatchLock</span></a>
      <p class="mt-3 text-sm text-muted-foreground">Stops AI coding agents from hiding type errors. Free and MIT licensed.</p>
      <a class="mt-4 inline-block" href="https://serverdex.io/server/io-github-tahmidbintaslim-hatchlock?utm_source=badge"><img src="https://serverdex.io/brand/badge.svg" alt="HatchLock — listed on Serverdex" width="123" height="40" loading="lazy"></a>
    </div>
    ${col("Product", [["/docs/quickstart/", "Install"], ["/hosted-demo/", "Live check"], ["/docs/how-it-works/", "How it works"], ["/docs/reference/blocked-patterns/", "What gets held"]])}
    ${col("Developers", [["/docs/", "Documentation"], ["/docs/reference/hosted-api/", "Hosted API"], ["/docs/reference/mcp-tools/", "Local MCP tools"], ["/llms.txt", "llms.txt"]])}
    ${col("Project", [[REPO, "GitHub"], [REPO + "/issues", "Issues"], ["/privacy.html", "Privacy"], ["/contact/", "Contact"]])}
  </div>
  <div class="border-t">
    <p class="mx-auto max-w-6xl px-4 py-5 text-xs text-muted-foreground sm:px-6">Built by Tahmid Bin Taslim Rafi · <a href="${REPO}/blob/main/LICENSE" class="underline underline-offset-4">MIT license</a> · Not affiliated with Anthropic or OpenAI.</p>
  </div>
</footer>`;
}

export function page({ path, title, description, body, scripts = [], current = path }) {
  const url = ORIGIN + path;
  const extra = scripts.map(src => `<script type="module" src="${src}"></script>`).join("\n    ");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <meta name="theme-color" content="#24206b">
    <meta name="color-scheme" content="light dark">
    <link rel="canonical" href="${url}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="HatchLock">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(description)}">
    <meta property="og:url" content="${url}">
    <meta property="og:image" content="${ORIGIN}/brand/social.jpg">
    <meta property="og:image:alt" content="HatchLock and its indigo turtle mascot">
    <meta name="twitter:card" content="summary_large_image">
    <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48 64x64">
    <link rel="icon" href="/brand/icon.svg" type="image/svg+xml">
    <link rel="icon" href="/favicon.png" type="image/png" sizes="192x192">
    <link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">
    <link rel="preload" href="/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="/assets/site.css">
    <script type="module" src="/assets/site.js"></script>
    ${extra}
  </head>
  <body>
    <a class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 btn btn-default" href="#main">Skip to content</a>
    ${inkFilter}
    ${header(current)}
    ${body}
    ${footer()}
    <script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "2420919e73114037a7581a98dc3597de"}'></script>
  </body>
</html>
`;
}

// Docs navigation. Order sets the sidebar and the previous/next links.
export const DOCS = [
  ["Get started", [
    ["/docs/", "Overview"],
    ["/docs/quickstart/", "Quickstart"],
    ["/docs/how-it-works/", "How it works"],
    ["/docs/exceptions/", "Exceptions and settings"],
  ]],
  ["Guides", [
    ["/docs/guides/connect/", "Connect an MCP client"],
    ["/docs/guides/cursor/", "Cursor"],
    ["/docs/guides/other-agents/", "Other agents"],
    ["/docs/guides/staged-review/", "Review staged changes"],
  ]],
  ["Reference", [
    ["/docs/reference/blocked-patterns/", "Blocked patterns"],
    ["/docs/reference/checks/", "Compiler checks"],
    ["/docs/reference/commands/", "Skills and commands"],
    ["/docs/reference/mcp-tools/", "Local MCP tools"],
    ["/docs/reference/hosted-api/", "Hosted API"],
  ]],
  ["Help", [
    ["/docs/troubleshooting/", "Troubleshooting"],
  ]],
];

const slug = s => s.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z]+;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function docsPage({ path, title, lede, description, body, scripts = [] }) {
  const flat = DOCS.flatMap(([, items]) => items);
  const index = flat.findIndex(([href]) => href === path);
  if (index < 0) throw new Error("Docs page missing from DOCS: " + path);
  const ids = new Set();
  const withIds = body.replace(/<h2>(.*?)<\/h2>/g, (_, text) => {
    let id = slug(text);
    while (ids.has(id)) id += "-2";
    ids.add(id);
    return `<h2 id="${id}">${text}</h2>`;
  });
  const toc = [...withIds.matchAll(/<h2 id="([^"]+)">(.*?)<\/h2>/g)]
    .map(([, id, text]) => `<a class="toc-link" href="#${id}">${text.replace(/<[^>]+>/g, "")}</a>`).join("");
  const side = DOCS.map(([group, items]) => `<div>
        <p class="mb-1.5 px-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground/80">${group}</p>
        ${items.map(([href, label]) => `<a class="side-link" href="${href}"${href === path ? ' aria-current="page"' : ""}>${label}</a>`).join("\n        ")}
      </div>`).join("\n      ");
  const prev = flat[index - 1], next = flat[index + 1];
  const pagerLink = ([href, label], dir) => `<a href="${href}" class="group flex flex-col gap-1 rounded-xl border p-4 transition-colors hover:bg-accent ${dir === "next" ? "items-end text-right" : ""}"><span class="text-xs text-muted-foreground">${dir === "next" ? "Next" : "Previous"}</span><span class="font-medium">${label}</span></a>`;
  const main = `<div class="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[14rem_minmax(0,1fr)] xl:grid-cols-[14rem_minmax(0,1fr)_12rem]">
  <aside class="hidden lg:block">
    <nav aria-label="Documentation" class="sticky top-20 grid max-h-[calc(100vh-6rem)] gap-6 overflow-y-auto py-10 pr-2">
      ${side}
    </nav>
  </aside>
  <main id="main" class="min-w-0 py-8 lg:py-10">
    <details class="mb-6 rounded-xl border lg:hidden">
      <summary class="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">Menu · ${esc(flat[index][1])}${icon("chevron-down", "size-4 text-muted-foreground")}</summary>
      <nav aria-label="Documentation" class="grid gap-5 border-t px-2 py-4">
      ${side}
      </nav>
    </details>
    <h1 class="text-3xl font-bold tracking-tight sm:text-4xl">${title}</h1>
    <p class="mt-3 max-w-2xl text-lg text-muted-foreground">${lede}</p>
    <div class="doc mt-10 max-w-3xl">
    ${withIds}
    </div>
    <nav class="mt-14 grid max-w-3xl gap-3 sm:grid-cols-2" aria-label="Previous and next">
      ${prev ? pagerLink(prev, "prev") : "<span></span>"}
      ${next ? pagerLink(next, "next") : ""}
    </nav>
    <p class="mt-8 text-sm"><a class="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground" href="${REPO}/tree/main/mcp/hosted/site">${github("size-3.5")}Edit this page on GitHub</a></p>
  </main>
  ${toc ? `<aside class="hidden xl:block"><nav class="sticky top-20 py-10" aria-label="On this page"><p class="mb-2 text-sm font-semibold">On this page</p>${toc}</nav></aside>` : ""}
</div>`;
  return page({ path, title: `${title.replace(/<[^>]+>/g, "")} · HatchLock docs`, description: description || lede.replace(/<[^>]+>/g, ""), body: main, scripts, current: path });
}
