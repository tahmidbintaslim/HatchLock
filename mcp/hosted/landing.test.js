import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const home = readFileSync(new URL("./public/index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("./public/landing.css", import.meta.url), "utf8");

test("landing page keeps functioning demo, documentation and accessibility paths", () => {
  assert.match(home, /<body class="landing">/);
  assert.match(home, /<main id="main">/);
  assert.match(home, /<h1 id="hero-heading">/);
  assert.match(home, /href="\/hosted-demo\/"/);
  assert.match(home, /href="\/docs\/#connect"/);
  assert.match(home, /href="\/docs\/#source"/);
  assert.match(home, /href="\/privacy\.html"/);
  assert.match(home, /href="#main"/);
  assert.match(home, /href="\/landing\.css"/);
  assert.doesNotMatch(home, /href="\/review\.css"/);
});

test("demonstration is grounded and names both the shortcut and the limitation", () => {
  assert.match(home, /\+ \/\/ @ts-ignore/);
  assert.match(home, /const count: number = "3"/);
  assert.match(home, /const count: number = 3/);
  assert.match(home, /HatchLock reports the suppression/);
  assert.match(home, /clean result does not prove/);
  assert.match(home, /only sees code you choose to send/);
});

test("layout is scoped, responsive and respects reduced motion", () => {
  assert.match(css, /\.landing-grid\s*\{/);
  assert.match(css, /\.editor-showcase\s*\{/);
  assert.match(css, /@media \(max-width: 700px\)/);
  assert.match(css, /@media \(max-width: 420px\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /:focus-visible/);
});
