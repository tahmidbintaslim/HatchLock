// Shared page shell for the static HatchLock website. `npm run site` writes public/.
export const ORIGIN = "https://hatchlock.tahmid.space";
export const REPO = "https://github.com/tahmidbintaslim/HatchLock";

export const esc = s => String(s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// A labelled code box. `label` sits inside the box like a form field label.
export function code(label, text, { copy = true, lang = "" } = {}) {
  return `<figure class="field code"${copy ? " data-copy" : ""}>
  <figcaption class="lab">${esc(label)}</figcaption>
  <pre${lang ? ` data-lang="${lang}"` : ""}><code>${esc(text)}</code></pre>
</figure>`;
}

export const INSTALL = "claude plugin marketplace add tahmidbintaslim/HatchLock\nclaude plugin install hatchlock@hatchlock-marketplace";

const icon = `<img src="/brand/icon.svg" alt="" width="30" height="30">`;

// Worn-ink texture for rubber stamps; referenced as filter: url(#worn).
const inkFilter = `<svg class="defs" width="0" height="0" aria-hidden="true" focusable="false"><filter id="worn" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="11" result="noise"/><feColorMatrix in="noise" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -1.6 1.45" result="speckle"/><feComposite in="SourceGraphic" in2="speckle" operator="in" result="inked"/><feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="1" seed="3" result="warp"/><feDisplacementMap in="inked" in2="warp" scale="2.2"/></filter></svg>`;

const nav = [
  ["/docs/", "Docs"],
  ["/hosted-demo/", "Live check"],
  [REPO, "GitHub"],
];

export function header(current, tone = "") {
  const links = nav.map(([href, label]) => {
    const here = current && (href === current || (href !== "/" && current.startsWith(href)));
    return `<a href="${href}"${here ? ' aria-current="page"' : ""}>${label}</a>`;
  }).join("");
  return `<header class="strip ${tone}">
  <div class="strip-in">
    <a class="mark" href="/">${icon}<span>HatchLock</span></a>
    <nav aria-label="Main">${links}</nav>
  </div>
</header>`;
}

export function footer() {
  return `<footer class="foot">
  <div class="foot-in">
    <a class="mark" href="/">${icon}<span>HatchLock</span></a>
    <nav aria-label="Footer">
      <a href="/docs/">Docs</a><a href="/docs/quickstart/">Quickstart</a><a href="/hosted-demo/">Live check</a><a href="${REPO}">GitHub</a><a href="/privacy.html">Privacy</a><a href="/contact/">Contact</a><a href="/llms.txt">llms.txt</a>
    </nav>
    <p class="fine">Built by Tahmid Bin Taslim Rafi · <a href="${REPO}/blob/main/LICENSE">MIT license</a> · Not affiliated with Anthropic or OpenAI.</p>
    <a class="badge" href="https://serverdex.io/server/io-github-tahmidbintaslim-hatchlock?utm_source=badge"><img src="https://serverdex.io/brand/badge.svg" alt="HatchLock — listed on Serverdex" width="123" height="40" loading="lazy"></a>
  </div>
</footer>`;
}

export function page({ path, title, description, body, scripts = [], bodyClass = "", current = path, tone = "" }) {
  const url = ORIGIN + path;
  const extra = scripts.map(src => `<script type="module" src="${src}"></script>`).join("\n    ");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <meta name="theme-color" content="#f6da4f">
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
    <link rel="icon" href="/favicon.png" type="image/png" sizes="192x192">
    <link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">
    <link rel="preload" href="/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="/assets/site.css">
    <script type="module" src="/assets/site.js"></script>
    ${extra}
  </head>
  <body class="${bodyClass}">
    <a class="skip" href="#main">Skip to content</a>
    ${inkFilter}
    ${header(current, tone)}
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
    .map(([, id, text]) => `<a href="#${id}">${text.replace(/<[^>]+>/g, "")}</a>`).join("");
  const side = DOCS.map(([group, items]) => `<div class="side-group">
        <p class="lab">${group}</p>
        ${items.map(([href, label]) => `<a href="${href}"${href === path ? ' aria-current="page"' : ""}>${label}</a>`).join("\n        ")}
      </div>`).join("\n      ");
  const prev = flat[index - 1], next = flat[index + 1];
  const pager = `<nav class="pager" aria-label="Previous and next">
        ${prev ? `<a class="field" href="${prev[0]}"><span class="lab">Previous</span>${prev[1]}</a>` : "<span></span>"}
        ${next ? `<a class="field next" href="${next[0]}"><span class="lab">Next</span>${next[1]}</a>` : ""}
      </nav>`;
  const main = `<div class="docs">
  <details class="side-toggle"><summary>Docs menu · ${esc(flat[index][1])}</summary><nav aria-label="Documentation" class="side side-mobile">
      ${side}
    </nav></details>
  <nav aria-label="Documentation" class="side side-wide">
      ${side}
  </nav>
  <main id="main" class="article">
    <h1>${title}</h1>
    <p class="lede">${lede}</p>
    ${withIds}
    ${pager}
    <p class="edit"><a href="${REPO}/tree/main/mcp/hosted/site">Edit this page on GitHub</a></p>
  </main>
  ${toc ? `<nav class="toc" aria-label="On this page"><p class="lab">On this page</p>${toc}</nav>` : ""}
</div>`;
  return page({ path, title: `${title.replace(/<[^>]+>/g, "")} · HatchLock docs`, description: description || lede.replace(/<[^>]+>/g, ""), body: main, scripts, bodyClass: "is-docs", current: "/docs/" });
}
