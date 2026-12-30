# HatchLock Privacy Policy

_Last updated: 2026-12-30_

## Local plugin and local MCP server

These tools operate on your machine. Your AI client may send its conversation and tool results to its own provider.

- **Data collected:** the local tools do not collect analytics or telemetry.
- **Data transmitted:** none. The hook scripts run only tools already installed on your machine (compilers, type checkers, linters) against files in your project, and send nothing over the network. A compiler can download the packages your project declares, as it does when you run it yourself.
- **Data stored:** HatchLock stores no personal data. In Claude Code, the TypeScript check may keep a compiler cache file (`hatchlock-*.tsbuildinfo`) in the plugin data directory or your system temp directory.
  It also keeps the errors your compilers reported at the start of the session, and a copy of source files with uncommitted changes, in the same place, so that it can tell what the session added. Baselines older than 30 days are deleted when a new session starts.
- **Third parties:** none. Your AI assistant provider's own privacy policy governs your conversations.

## Hosted snippet checker

When you choose the hosted service, the snippets you send are processed on the hosted endpoint. Read the [hosted privacy policy](https://hatchlock.tahmid.space/privacy.html) for what is transmitted and how it is handled.

[Contact the publisher](https://hatchlock.tahmid.space/contact/)
