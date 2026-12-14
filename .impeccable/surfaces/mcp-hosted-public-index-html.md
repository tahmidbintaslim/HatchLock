---
version: 1
slug: "mcp-hosted-public-index-html"
primary_target: "mcp/hosted/public/index.html"
related_targets: ["mcp/hosted/public/docs/index.html","mcp/hosted/public/hosted-demo/index.html"]
---

# Surface brief: HatchLock website and docs (mcp/hosted/public)

Scope: homepage, live check page, docs (multi-page), contact, privacy. Mode: Persuade (home, live check); Read (docs).
Audience: developers who let AI coding agents edit typed code and review the diffs.
Job: make clear in one viewport that HatchLock holds an agent's edit that hides a type error, and get the two install commands copied.
Proof on hand: the real guardrail message (scripts/guard-escape-hatches.sh output), the live hosted checker, real install commands, MIT license. No users, stars or numbers exist; invent none.
Constraints: PRODUCT.md voice (plain, no hype, no superlatives); never imply Anthropic/OpenAI endorsement; keep docs.test.js behaviour (connection test, lab samples); static files served by Vercel with /api routes.

## Direction contract

THESIS: Every edit an AI agent makes is goods at a checkpoint, and HatchLock is the inspector who stamps it HELD or PASSED before it reaches the codebase. Refuses the lavender split-hero SaaS page and the dark neon terminal page.

OWN-WORLD: Multipart carbonless inspection forms: canary, pink and blue copies over a white original, printed in dropout-blue form ink with hairline boxes, condensed caps field labels set inside the boxes, typed fill-ins in mono, perforated tear lines between copies, rubber stamps in red (HELD) and green (PASSED) with worn ink. Archivo across its width axis; JetBrains Mono only for code and typed values.

STORY: The visitor sees an agent's edit held with the real message the agent receives, flips it to the fix and sees it pass, copies two commands into Claude Code, sees exactly what is held per language, tries the live checker, and finds docs for their editor.

FIRST VIEWPORT: Full-bleed canary sheet. The page header is the form's top strip (wordmark, Docs, Live check, GitHub). Under it a full-width title box with the h1 and one plain sentence, then the install field (two commands, Copy) as the primary action, then the slip rows: change submitted, file, checkpoint, decision box with the HELD stamp crossing the boxes, and the agent's message. A "Show the fix" control swaps the row and re-lands a PASSED stamp.

FORM: Customs inspection slips and carbon forms, position 3 of 7 in my grounded list; seed:ad570369dc63f0e6 (degraded roll, no challengers).

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

Open decisions: positioning leads with the Claude Code plugin; hosted checker and other editors are secondary routes.
