# Changelog

## [1.17.2] - 2026-12-30
- The launcher works when several runs start at once on a new version and mends a half-made download; look for the proof of a pending check yourself


## [1.17.1] - 2026-12-29
- The dashboard pane finds the register when the session is in a subfolder: it goes up to the nearest project with one, never out of the git work tree.


## [1.17.0] - 2026-12-29
- Entries and phases have a size (S, M, L, XL, or ? when not known): the dashboard shows it, and backlog-coherence fails while an entry in progress has none and lists the others. The dashboard recognises the entry of a commit from the documents it touched when its subject names none


## [1.16.0] - 2026-12-29
- A phase can be marked built, still to verify (🔎): it is counted apart and never as done. Entries gain an optional Spent field (time and cost). The dashboard shows an entry in progress under Working on now when no commit names one.


## [1.15.2] - 2026-12-26
- A wait for something to be seen live names where it is recorded, or it is not a closing condition.


## [1.15.1] - 2026-12-21
- The dashboard instructions name the browser page for agents without the Claude Code pane (Codex)


## [1.15.0] - 2026-12-09
- sync-all also closes the open issue of every entry closed in BACKLOG-HISTORY.md (as close-issue does, with its comment); an open issue whose id is in neither register is reported, never closed


## [1.14.0] - 2026-12-06
- Pending ledgers in the register's language: words.pending names the words opening their headings ("In attesa di" reads "## In attesa di verifica"); before, the dashboard counted only "## Pending …"


## [1.13.5] - 2026-12-05
- The dashboard no longer fails when an entry's Doc links a folder: a path that is not a file reads as absent


## [1.13.4] - 2026-12-01
- check-doc-refs: a file:line or path in the text of a link to another site names that site's file, not the repo's — no longer judged


## [1.13.3] - 2026-11-30
- dashboard: the phase labels under the working-on-now track line up with their blocks


## [1.13.2] - 2026-11-30
- process: when an entry moves to in-progress, turn the doc's steps into the phase table and run phase-tables in the same change


## [1.13.1] - 2026-11-24
- Antigravity plugin manifest and install line removed: the plugins run in Claude Code; Gemini is used only through savvy-flow's relay tier.


## [1.13.0] - 2026-11-24
- Antigravity manifest and install line; the browser dashboard is the Antigravity route for the Claude-only panel.


## [1.12.0] - 2026-11-12
- Dashboard language: English by default, never guessed from the locale; Italian on request — the pane's l key (kept in the new language plugin option), the page's header button (kept by the browser). A pane the plugin reloaded under reads the register again


## [1.11.0] - 2026-11-07
- Dashboard: con 0 su 0 mostra «—» invece di 0%, le fasi delle voci chiuse restano contate (chiudere una voce non abbassa più la quota); nuovo controllo phase-tables per il lavoro in corso a più passi senza tabella delle fasi


## [1.10.2] - 2026-10-23
- Chiusura: dopo git mv si cerca il vecchio percorso in tutti i documenti, archiviati compresi


## [1.10.1] - 2026-10-21
- The dashboard pane says why the diagrams could not be drawn (the script's first error line) instead of showing the code in silence


## [1.10.0] - 2026-10-21
- The dashboard draws fenced mermaid diagrams: the browser page loads mermaid, the pane has the document cut at its diagrams and drawn through the project's mermaid launcher (cached by source hash), with the source and the reason when it cannot


## [1.9.2] - 2026-10-20
- a field value of several paragraphs is read whole: a blank line no longer ends it, so the GitHub mirror stops truncating a Summary to its first paragraph and reporting up to date


## [1.9.1] - 2026-10-19
- git mv stages both sides: never git add the old path after archiving


## [1.9.0] - 2026-10-16
- The core keeps the rules; closing and archiving, phase tables, the dashboard, the GitHub mirror, the Architecture field and the gates move to references/, each named at its step. The close now runs the skill-retrospective skill: the archived entry is the moment it is due.


## [1.8.10] - 2026-10-15
- A check that can pass only after a step the person owns (a default-branch scanner, a merge) keeps the entry open even when asked to close first: say so, report a prediction, close once it passes


## [1.8.9] - 2026-10-13
- The dashboard reads a closed entry whole: its title inside the bold (`- **BKLG-NNN — Title** — …`), the lines it wraps onto (lazy lines included) and a card up to the next heading, so its title, its close day (the project's Done field, then Obsolete, then the first date) and its links are no longer lost below the first line


## [1.8.8] - 2026-10-11
- The bootstrap pins the version it ships with (1.8.7 had shipped with 1.8.6)


## [1.8.7] - 2026-10-11
- Doc links always point to a file: a folder link breaks the dashboard (EISDIR)


## [1.8.6] - 2026-10-11
- Phase table: the exact row form the dashboard counts, and the --json check after editing a table


## [1.8.5] - 2026-10-11
- A project with no register yet: the dashboard pane says where one would start instead of a red error; the browser page still refuses to start there


## [1.8.4] - 2026-10-11
- The dashboard shows only what the register writes in its forms: write a plan there before building a second view; a step partly done is ⏳, never ✅ with a count


## [1.8.3] - 2026-10-10
- Manual: check connected tools before writing a step as Manual; leave only the irreducible consent to the person.


## [1.8.2] - 2026-10-10
- The dashboard mod loads again: a parameter named register in titleBar counted as a second declaration of the module's register entry point, and the hooks loader refused the module


## [1.8.1] - 2026-10-10
- A Manual step is written as the path the person follows on screen, in the UI's words, with what to bring back. Bootstrap VERSION 1.8.1.


## [1.8.0] - 2026-10-10
- The dashboard draws a dropped phase apart from one not started (its own colour, a hatch and a ✕ mark, with a key of the states), and every phase is pressable: it opens its detail in place, the label and the whole note of its state cell. A phase whose name stands alone in its cell takes its label from the cells before its state. Bootstrap VERSION 1.8.0.


## [1.7.0] - 2026-10-10
- The dashboard overview opens with a Working-on-now card: the entry whose commit is newest, whatever its status, with every phase as a block, the live phase and that commit


## [1.6.0] - 2026-10-10
- The dashboard pane draws vector cards on the desktop app: progress rings, tiles, rounded phase bars and a title bar; the terminal keeps its text view


## [1.5.2] - 2026-10-09
- next-id counts the ids the register CLAIMS (a card heading, a history line, an activity folder's name), not every mention: a history line citing another project's entries no longer hands out a number past them; mentions above the highest claim are a warning on stderr. Bootstrap VERSION 1.5.2.


## [1.5.1] - 2026-10-09
- a script started through a symbolic link runs instead of exiting silently with 0 (entry point compared as real paths, macOS and Windows); the mod loads again (a local const shadowed its register())


## [1.5.0] - 2026-10-09
- The plugin is a mod: /backlog-dashboard opens the dashboard in a Claude Code pane (overview, in progress, next, to verify, documents, activity; keys 1-6, Enter, b, r, Esc), drawn from dashboard.mjs --json; documents read in the pane with their links. Its own .claude-plugin/plugin.json and hooks/hooks.json, so its marketplace entry is strict (plugin-entry.json).


## [1.4.0] - 2026-10-09
- A local dashboard (dashboard.mjs): progress, the entries in progress with their phases and last commit, what comes next, the pending ledgers, recent activity, and every document readable and linked - rebuilt from the register and git on each refresh. canonicalField: the one reading of Status/Priority in the project's words.


## [1.3.1] - 2026-10-07
- Dead code removed: leadingKeyword, PRIORITY_LABELS and STATUS_LABELS, which nothing called since the labels follow the project's words. Bootstrap VERSION 1.3.1.


## [1.3.0] - 2026-10-07
- The scripts read the project's conventions instead of imposing fixed ones: citation (wiki [[BKLG-NNN]] by default, or bare ids) through one helper for every gate (bare: a prose id is a citation, rule 4 has nothing to report); words.open names the ## Open section; github.labels, github.closeComment, github.statusWords and github.priorityWords for the mirror, which matches a value's leading word past an emoji and warns on a Status/Priority value no word matches instead of leaving it unlabelled. The BKLG prefix and the folder names stay fixed, with the reasons in the README. Bootstrap VERSION 1.3.0.


## [1.2.0] - 2026-10-07
- Follows the project's conventions: the close line in the project's declared form (preamble, fieldNames.Done/Obsolete, or the history's own lines), commit messages in the project's format, field and section names the project's; new next-id script: the next id from the backlog folder's documents only (registers, activity folders, archive), also used by sync-all's adoption; bootstrap VERSION 1.2.0


## [1.1.5] - 2026-10-07
- The description fits 500 characters and is the metadata's too (it was 777 against a different 128-character summary); bootstrap VERSION 1.1.5


## [1.1.4] - 2026-10-07
- the README and the bootstrap no longer name the retired installer: the skill installs as a plugin


## [1.1.3] - 2026-10-07
- The preamble may link a conventions document beside the register when the rules outgrow it: the skill reads it too


## [1.1.2] - 2026-10-07
- The 1.1.1 changelog line quoted an entry id outside backticks, which check-doc-refs reports in a project that keeps the skill's files in git: quoted as code


## [1.1.1] - 2026-10-07
- History lines that carry the title inside the bold (`- **BKLG-085 — Title**`) close the entry (they read as phases); links with any URI scheme (mem:, vscode:) are not repo files; the bootstrap's first fetch is quiet


## [1.1.0] - 2026-10-07
- One reader of the registers for every gate (register.mjs): ## or ### entries, history one-liners, phases and whole cards; the project's field names and document words in .claude/backlog.json (fieldNames, words, architectureExclusions); new gates backlog-coherence and closed-defects, and related-docs (from three projects' versions); backlog-anchor --all reads the history once (minutes to seconds on large registers); bootstrap/backlog-gate.mjs runs a gate from CI or git hooks at a pinned version


## [1.0.0] - 2026-10-07
- First release: the backlog skill made generic — BACKLOG.md register, doc folders archived on close, the doc gates and the GitHub Issues mirror shipped as Node scripts inside the skill; project values in .claude/backlog.json, repo and branch read from git

