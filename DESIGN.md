---
name: HatchLock
description: Code review for edits that hide type errors and linter warnings.
colors:
  ground: "#faf9f6"
  ink: "#1b1c19"
  muted: "#555752"
  line: "#dbdbd4"
  surface: "#ffffff"
  accent: "#ff591d"
  link: "#b43300"
  blocked: "#a92c0a"
  blocked-soft: "#ffe7db"
  pass: "#135d3c"
  pass-soft: "#e2f6e9"
typography:
  display:
    fontFamily: "Onest, Arial, sans-serif"
    fontWeight: 550
  body:
    fontFamily: "Onest, Arial, sans-serif"
    fontSize: "16px"
  code:
    fontFamily: "JetBrains Mono, monospace"
---

# HatchLock web design

The homepage answers a developer’s first question with a concrete edit. A comment hides a type error, a shopping cart displays 31, and removing the comment reveals what needs fixing. Keep the same example in the quickstart, live demo and walkthrough. Visitors can also check their own lines there. The comparison table shows each tool’s name and icon, dates the check, and includes the rows where HatchLock loses. On phones each question takes its own line above the four answers; the table never scrolls sideways.

The opening offers one link per app, with its icon and whether it blocks edits or checks on request. Terminal commands live on `/install/`, not on the homepage.

## Identity

Pair the double slash in a clipped orange square with the HatchLock wordmark. Use the isometric scanner to show which line triggered a check. Keep its linework, paper path and highlighted code legible on small screens. On the homepage the paper feeds in once and the marked line appears; it moves again only when a visitor picks a language, and stays still under reduced motion. The icon and scanner live in `mcp/hosted/public/brand/`.

Use warm paper behind product pages and white behind technical guides. Orange marks the scanner and small details. Use darker rust for text links, ink for primary actions and a fine rule between sections. Show findings and clear results with explicit labels alongside color.

## Type and layout

Use locally hosted Onest for headings and text. Set the main headline at 40–78px, with tight spacing and short lines. Use JetBrains Mono for code, file names and figure captions. Keep prose in a readable central column. Long code scrolls inside its own panel.

The marketing shell is at most 1184px wide. Pair the headline with the illustration, then show the working comparison. At 800px and below stack the illustration and code panels. Keep the proposed edit first.

## Documentation

Group guides by task, client, local development and reference. Keep guide IDs stable. Support direct links, keyboard search, copyable commands and a mobile guide selector. All guides must remain readable without JavaScript. Provide a transcript with video.

Distinguish automatic local write checks from manual hosted calls and staged review. State what is sent before a visitor runs anything. A clear result means no matching suppression was found. Use the project compiler and tests to check behavior. Use only demonstrable results. Avoid endorsements or unverified adoption claims.
