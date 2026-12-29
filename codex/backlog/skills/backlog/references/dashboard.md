# The dashboard

The register's progress, what is in progress (phases, last commit), what comes next, the pending ledgers, recent
activity, and every document of the project readable and linked — read-only, rebuilt from the register and git each
time. Two ways to open it:

- **In Claude Code** (the plugin is a mod): the user types **`/backlog-dashboard`**; a pane opens in the session,
  driven by keys (1–6 views, Enter opens a row, `b` back, `r` refresh, `l` language, Esc closes). Claude cannot open
  it: tell the user the command. Any other agent (Codex) has no pane and no such command: use the browser.
- **In a browser**, from any agent: start `node <skill>/scripts/dashboard.mjs` **in the background** (in a project
  with the launcher: `node scripts/backlog-gate.mjs dashboard`; `--port N`, `--no-open`) and give the user the URL it
  prints.

Both speak English unless the user picks Italian — never guessed from the locale: in the pane `l` (kept in the
plugin's `language` option), on the page the header's language button (kept by that browser). The register's own
words are shown as written.

Fenced `mermaid` diagrams in a document are drawn in both: the page by loading `mermaid` itself, the pane through the
project's mermaid launcher (the copy of the `mermaid-diagrams` skill's bootstrap script) — a project without it sees the
diagram as its source, with the reason.

Its "next" is a hint; the move is `review-backlog`'s. In a project with no register yet the pane says where one
would start (`/backlog add …` creates it; `docsDir` in **.claude/backlog.json** moves it) — a state, not an error; the
browser page refuses to start there.

“Last touched” and the pane's “Working on now” card follow the newest commit of an entry: the one its subject names or,
when the subject names none, the one open entry whose own documents (its `Doc` links outside `archive/`, and the files
in their work folder) the commit changed. Documents of two or more entries, the register alone, or an id only in the
body give none. With no such recent commit the card shows the first in-progress entry.

The overview's two shares are entries closed of all, and phases done of those not dropped — the closed entries'
phases included, so closing an entry never lowers it. With nothing to count (no entry, no phase table) a share is a
dash with the reason, never `0%`.
Both dashboards draw done, to verify, in progress, not started and dropped in that order in their bars and keys.
`🔎` adds to the phase total and shows a separate count when present. The first phase to verify is current when
there is no active phase. `Spent`, when present, stays on the entry card and is excluded from browser grouping.

Both dashboards show sizes on sized entries and phases. The browser's **Group by → Size** uses the
entry's canonical value, in order `S`, `M`, `L`, `XL`, `?`, then entries without a size. The board JSON
carries `size` on entries that give a valid Size field and on phases with a size suffix. The phase
label in the board excludes that suffix.

**It shows only what the register writes in its own forms**: phase tables, pending ledgers, and the Status and
Priority words — words in the register's language count only once mapped (`github.statusWords`,
`github.priorityWords`; unmapped, every entry reads as having none). To show more of the project in it (a roadmap of
groups, the checks still owed), write it in those forms before building a second view: one phase per group in the
umbrella entry, that entry `in-progress` while it runs, a `## Pending verification` line per shipped change awaiting a
check. A table that restates another document's counts gets a check against that source, or it drifts.
