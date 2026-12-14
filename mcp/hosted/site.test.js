import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { test } from "node:test";
import { render } from "./site/build.mjs";

test("committed website pages match the site source", () => {
  for (const [file, html] of Object.entries(render())) {
    const path = new URL("./public/" + file, import.meta.url);
    assert.ok(existsSync(path), "missing public/" + file + "; run npm run site");
    assert.equal(readFileSync(path, "utf8"), html, "public/" + file + " is stale; run npm run site");
  }
});

test("every internal link points at a page or file that exists", () => {
  const pages = render();
  for (const [file, html] of Object.entries(pages)) {
    for (const [, href] of html.matchAll(/href="(\/[^"#?]*)/g)) {
      const target = href.endsWith("/") ? href.slice(1) + "index.html" : href.slice(1);
      assert.ok(existsSync(new URL("./public/" + target, import.meta.url)), `${file} links to missing ${href}`);
    }
  }
});
