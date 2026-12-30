# Changelog

## [1.1.5] - 2026-12-30
- The launcher works when several runs start at once, download and dependencies alike, and mends a half-made download


## [1.1.4] - 2026-12-15
- Il punto e virgola nel testo di una nota o di un messaggio rompe il diagramma: misurato, con la correzione


## [1.1.3] - 2026-11-24
- Antigravity plugin manifest and install line removed: the plugins run in Claude Code; Gemini is used only through savvy-flow's relay tier.


## [1.1.2] - 2026-11-24
- Antigravity (Gemini) plugin manifest and install line.


## [1.1.1] - 2026-10-07
- Labels and captions in the document's language: accented letters parse and render (measured), the rule is plain text, no entities, no tags; bootstrap VERSION 1.1.1


## [1.1.0] - 2026-10-07
- English throughout: SKILL.md, README, smoke test, the scripts' comments and messages and package.json, translated with every rule, measurement and dead end kept; no person or project in it (the example tree is neutral, the person-specific anecdotes became the facts they measured); leaner (337 -> 276 lines: the two dead-end sections merged into the table of what breaks a diagram, the flat-bin reasons into one list); the living-doc line goes (a lesson rewrites the skill in place); bootstrap VERSION 1.1.0


## [1.0.0] - 2026-10-07
- First published version: the developer's live copy from ~/.claude/skills becomes a plugin here, the single source. New: bootstrap/mermaid.mjs, the launcher a project copies as scripts/mermaid.mjs (node scripts/mermaid.mjs check|render ...; pins the version, finds the skill like backlog-gate.mjs, installs the deps once in its cached clone); the validator finds the blocks of a CRLF file too (it found none and passed)

