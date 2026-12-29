/**
 * Tests of `dashboard-board`: the board read from a register — phases, pending ledgers, links between entries, the
 * order of what comes next, the closed lines — each "counts" case next to a "does not count" one.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBoard, closedEntries, docLinks, docsToRead, pendingLedgers, phasesIn, withoutFences } from "./dashboard-board.mjs";
import { parseConfig } from "./project.mjs";

const REGISTER = `# Backlog

## Pending verification
Committed but not yet verified.

- **Review**: [[BKLG-002]] — someone looks at the import report
- **Playtest**: [[BKLG-003]] — the retry flow,
  on a slow network

## Open

## BKLG-004 — Export the ledger
- **Status**: blocked — on [[BKLG-003]]: the retry flow lands first
- **Priority**: low
- **Added**: 2026-10-05
- **Doc**: —
- **Summary**: CSV export.

## BKLG-003 — Retry flow
- **Status**: open
- **Priority**: medium
- **Added**: 2026-10-02
- **Doc**: [plan](bugs/retry/plan.md)
- **Summary**: The retry drops the discount.

## BKLG-002 — Import pipeline
- **Status**: in-progress — P2 dedupe half done
- **Priority**: high
- **Added**: 2026-10-01
- **Doc**: [spec](features/import/spec.md) · [old report](archive/old/report.md)
- **Summary**: Import the bank file. Related: [[BKLG-003]].

  | | state |
  |---|---|
  | **P1** parse the file | ✅ — six of eleven columns already read |
  | **P2** dedupe | ⏳ half done |
  | **P3** background job | ⛔ dropped — the import takes 2 s |

## BKLG-001 — Old cleanup
- **Status**: open
- **Priority**: high
- **Added**: 2026-09-01
- **Doc**: —
- **Summary**: Tidy up.

## Done / Archived
`;

const HISTORY = `# Backlog history

Format:
\`\`\`
- **BKLG-099** An example only — **Done**: 2026-01-01
\`\`\`

- **BKLG-002 P0** Import spike — measured the file · **Done**: 2026-09-30 (commit \`abc\`)
- **BKLG-000** First entry — shipped · **Done**: 2026-09-29 · [doc](archive/first/report.md)
`;

const SPEC = `# Import

| phase | state |
|---|---|
| **P1** parse the file | ✅ — already counted from the card |
| **P4** error report | 📋 not started |
| **P5** retries | 🔨 building |

| measure | value |
|---|---|
| **rows** per file | 1200 |
`;

const config = parseConfig(null);
const board = buildBoard({
  backlog: REGISTER,
  history: HISTORY,
  config,
  docTexts: new Map([["docs/implementations/features/import/spec.md", SPEC], ["docs/implementations/archive/old/report.md", "| **P9** x | ✅ |"]]),
  commits: [
    { sha: "c2", date: "2026-10-08T10:00:00Z", subject: "BKLG-002 P2: dedupe", ids: ["BKLG-002"], mentions: [] },
    { sha: "c1", date: "2026-10-07T10:00:00Z", subject: "BKLG-003: repro", ids: ["BKLG-003"], mentions: [] },
  ],
});
const entry = (id) => board.entries.find((e) => e.id === id);

test("phases are the marked rows of a table whose first cell opens with a bold name", () => {
  assert.deepEqual(phasesIn(SPEC).map((p) => [p.name, p.state]), [["P1", "done"], ["P4", "planned"], ["P5", "active"]]);
  assert.equal(phasesIn("| **rows** per file | 1200 |").length, 0, "a table without marks has no phases");
  assert.equal(phasesIn(SPEC)[0].note, "already counted from the card");
});

test("a name alone in its cell takes its label from the cells between it and the state", () => {
  const table = "| | phase | where | state |\n|---|---|---|---|\n| **F1** | the contract | workspace | ✅ — written |\n| **F2** parse inline | here | 📋 |";
  assert.deepEqual(phasesIn(table).map((p) => [p.name, p.label, p.note]), [
    ["F1", "the contract · workspace", "written"],
    ["F2", "parse inline", ""],
  ]);
});

test("a leading 🔎 reads as a phase to verify, with its note", () => {
  assert.deepEqual(phasesIn("| **P1** parse | 🔎 — check empty cells |"), [
    { name: "P1", label: "parse", state: "verify", note: "check empty cells" },
  ]);
});

test("an entry's phases come from its card and its own docs, each name once, never from an archived doc", () => {
  const e = entry("BKLG-002");
  assert.deepEqual(e.phases.map((p) => p.name), ["P1", "P2", "P3", "P4", "P5"]);
  assert.deepEqual(e.phaseCounts, { done: 1, verify: 0, active: 2, planned: 1, dropped: 1 });
  assert.equal(e.phases.find((p) => p.name === "P1").note, "six of eleven columns already read", "the card's row wins");
});

test("phases to verify count separately from done on the entry and in the board totals", () => {
  const withVerify = buildBoard({
    backlog: REGISTER,
    history: HISTORY,
    config,
    docTexts: new Map([["docs/implementations/features/import/spec.md", `${SPEC}\n| **P6** preview | 🔎 — review output |`]]),
  });
  const expected = { done: 1, verify: 1, active: 2, planned: 1, dropped: 1 };
  assert.deepEqual(withVerify.entries.find((e) => e.id === "BKLG-002").phaseCounts, expected);
  assert.deepEqual(withVerify.totals.phases, expected);
  assert.deepEqual(Object.keys(withVerify.totals.phases), ["done", "verify", "active", "planned", "dropped"]);
});

test("the docs to read for phases are the open entries' own docs", () => {
  assert.deepEqual(docsToRead(REGISTER, config), ["docs/implementations/bugs/retry/plan.md", "docs/implementations/features/import/spec.md"]);
  assert.deepEqual(docLinks("[a](../x.md) · [web](https://example.com)", "docs/implementations"), [{ label: "a", path: "docs/x.md" }]);
});

test("the docs to read also include those the history's whole closes link, never a phase line's", () => {
  const history = `${HISTORY}- **BKLG-002 P1** parse · **Done**: 2026-10-01 · [notes](archive/p1/notes.md)\n`;
  assert.deepEqual(docsToRead(REGISTER, config, history), [
    "docs/implementations/bugs/retry/plan.md",
    "docs/implementations/features/import/spec.md",
    "docs/implementations/archive/first/report.md",
  ]);
});

test("⭐ a closed entry's phases still count in the totals: its open rows as dropped, the open entries' counts unchanged", () => {
  const report = "| | state |\n|---|---|\n| **P1** a | ✅ |\n| **P2** b | ✅ — shipped |\n| **P3** c | ⏳ half |\n| **P4** d | 📋 |\n| **P5** e | ⛔ dropped |\n| **P6** f | 🔎 — review output |";
  const card = "### BKLG-005 — Card kept whole\n**Done**: 2026-09-20\n\n| | state |\n|---|---|\n| **C1** only in the card | ✅ |\n| **C2** never started | 📋 |\n";
  const withClosed = buildBoard({
    backlog: REGISTER,
    history: `${HISTORY}\n${card}`,
    config,
    docTexts: new Map([
      ["docs/implementations/features/import/spec.md", SPEC],
      ["docs/implementations/archive/first/report.md", report],
    ]),
  });
  // The open side alone is the shared board's: done 1, active 2, dropped 1, planned 1.
  assert.deepEqual(withClosed.totals.phases, { done: 1 + 2 + 1, verify: 0, active: 2, planned: 1, dropped: 1 + 4 + 1 });
  assert.deepEqual(withClosed.entries.map((e) => e.phaseCounts), board.entries.map((e) => e.phaseCounts));
  // Control: the same history with no closed docs read counts only the card's rows.
  const unread = buildBoard({ backlog: REGISTER, history: `${HISTORY}\n${card}`, config, docTexts: new Map([["docs/implementations/features/import/spec.md", SPEC]]) });
  assert.deepEqual(unread.totals.phases, { done: 1 + 1, verify: 0, active: 2, planned: 1, dropped: 1 + 1 });
});

test("· a phase line of the history adds no phases, and an id both open and closed is counted once, open", () => {
  const history = `- **BKLG-002 P1** parse · **Done**: 2026-10-01 · [notes](archive/p1/notes.md)\n- **BKLG-003** closed and open at once · [r](archive/x/r.md)\n`;
  const twice = buildBoard({
    backlog: REGISTER,
    history,
    config,
    docTexts: new Map([
      ["docs/implementations/features/import/spec.md", SPEC],
      ["docs/implementations/archive/p1/notes.md", "| **N1** x | ✅ |"],
      ["docs/implementations/archive/x/r.md", "| **R1** x | ✅ |"],
    ]),
  });
  assert.deepEqual(twice.totals.phases, board.totals.phases);
});

test("· a closed line linking an open entry's live spec or the register adds nothing: those phases are the open side's", () => {
  const history = "- **BKLG-007** a spike — see [the spec](features/import/spec.md) and [the card](BACKLOG.md#BKLG-002)\n";
  const cites = buildBoard({
    backlog: REGISTER,
    history,
    config,
    docTexts: new Map([["docs/implementations/features/import/spec.md", SPEC], ["docs/implementations/BACKLOG.md", REGISTER]]),
  });
  assert.deepEqual(cites.totals.phases, board.totals.phases);
  assert.ok(!docsToRead(REGISTER, config, history).includes("docs/implementations/BACKLOG.md"));
});

test("statuses and priorities are read canonically; totals add up", () => {
  assert.deepEqual(board.totals, {
    open: 4, inProgress: 1, blocked: 1, notStarted: 2, closed: 1, pending: 2,
    byPriority: { high: 2, medium: 1, low: 1, none: 0 },
    phases: { done: 1, verify: 0, active: 2, planned: 1, dropped: 1 },
  });
  assert.deepEqual(board.inProgress, ["BKLG-002"]);
  assert.deepEqual(board.blocked, ["BKLG-004"]);
});

test("a blocked entry waits on what its Status cites, and that entry unblocks it", () => {
  assert.deepEqual(entry("BKLG-004").waitsOn, ["BKLG-003"]);
  assert.deepEqual(entry("BKLG-003").unblocks, ["BKLG-004"]);
  assert.deepEqual(entry("BKLG-003").citedBy.sort(), ["BKLG-002", "BKLG-004"]);
  assert.deepEqual(entry("BKLG-001").waitsOn, [], "an open entry waits on nothing");
});

test("next: what unblocks others first, then the written priority, then the oldest; started and blocked left out", () => {
  assert.deepEqual(board.next.map((n) => n.id), ["BKLG-003", "BKLG-001"]);
  assert.deepEqual(board.next[0], { id: "BKLG-003", unblocks: 1, citedBy: 2, priority: "medium", added: "2026-10-02" });
});

test("being cited does not rank: a tracker cited by everything stays behind a higher priority", () => {
  const tracker = buildBoard({
    backlog: `## Open\n\n## BKLG-002 — Tracker\n- **Status**: open\n- **Priority**: low\n\n## BKLG-001 — Fix\n- **Status**: open\n- **Priority**: high\n- **Summary**: part of [[BKLG-002]]\n`,
    history: "",
  });
  assert.deepEqual(tracker.next.map((n) => n.id), ["BKLG-001", "BKLG-002"]);
});

test("the last commit naming an entry is its last touch", () => {
  assert.equal(entry("BKLG-002").last.sha, "c2");
  assert.equal(entry("BKLG-001").last, null);
  assert.deepEqual(board.activity.map((c) => c.sha), ["c2", "c1"]);
});

test("pending ledgers: one item per list line, wrapped lines joined, ids cited", () => {
  const [ledger] = pendingLedgers(REGISTER, config);
  assert.equal(ledger.kind, "verification");
  assert.deepEqual(ledger.items.map((i) => [i.label, i.ids]), [["Review", ["BKLG-002"]], ["Playtest", ["BKLG-003"]]]);
  assert.match(ledger.items[1].text, /retry flow, on a slow network$/);
  assert.equal(pendingLedgers("## Open\n- **Review**: x\n", config).length, 0, "no ledger, no items");
});

test("pending ledgers: a register in another language names its ledgers with words.pending", () => {
  const italian = { ...config, words: { ...config.words, open: "Aperte", pending: ["In attesa di"] } };
  const text = "## In attesa di verifica\n\n- **Prova dal vivo**: [[BKLG-004]] x\n\n## Aperte\n- **Review**: y\n";
  const ledgers = pendingLedgers(text, italian);
  assert.equal(ledgers.length, 1, "the open section ends the ledger");
  assert.equal(ledgers[0].kind, "verifica");
  assert.deepEqual(ledgers[0].items.map((i) => i.ids), [["BKLG-004"]]);
  assert.equal(pendingLedgers(text, config).length, 0, "without the word the heading is not a ledger");
});

test("closed lines: a fenced example is not an entry; a phase line closes its phase only", () => {
  const closed = closedEntries(HISTORY, { ...config, docsDir: "docs/implementations" });
  assert.deepEqual(closed.map((c) => [c.id, c.phase]), [["BKLG-002", "P0"], ["BKLG-000", ""]]);
  assert.equal(closed[1].title, "First entry");
  assert.equal(closed[1].day, "2026-09-29");
  assert.deepEqual(closed[1].docs, [{ label: "doc", path: "docs/implementations/archive/first/report.md" }]);
  assert.equal(withoutFences("a\n```\nb\n```\nc"), "a\n\n\n\nc");
});

test("⭐ a closed entry is read whole: the title in the bold, its wrapped lines, the close field's day, a link below", () => {
  const history = [
    "- **BKLG-211 — A deferred account starts as an asset and its rows are refused** —",
    "  closed, outside the roadmap. Shipped with 3.70.2 (online since 2026-10-11 at 22:15).",
    "  **Chiusa**: 2026-10-12 · [docs/releases/3.70.2.md](../releases/3.70.2.md)",
    "",
    "- **BKLG-006 — Shared expenses with real users** — **Scartata** il 2026-09-27, kept local",
    "- **BKLG-005 — Released 2026-09-01, no close field** — the first day stands",
    "- **BKLG-000** First entry — shipped",
    "  on two lines,",
    "a lazy line at the margin · **Done**: 2026-09-29",
    "### Closed on 2026-01-01",
  ].join("\n");
  const italian = parseConfig(JSON.stringify({ fieldNames: { Done: "Chiusa", Obsolete: "Scartata" } }));
  const [deferred, dropped, noField, plain] = closedEntries(history, { ...italian, docsDir: "docs/implementations" });
  assert.equal(deferred.title, "A deferred account starts as an asset and its rows are refused");
  assert.equal(
    deferred.text,
    "closed, outside the roadmap. Shipped with 3.70.2 (online since 2026-10-11 at 22:15). " +
      "**Chiusa**: 2026-10-12 · [docs/releases/3.70.2.md](../releases/3.70.2.md)",
  );
  assert.equal(deferred.day, "2026-10-12", "the close field's day, not the release day the body mentions first");
  assert.deepEqual(deferred.docs, [{ label: "docs/releases/3.70.2.md", path: "docs/releases/3.70.2.md" }]);
  assert.deepEqual([dropped.title, dropped.day], ["Shared expenses with real users", "2026-09-27"]);
  assert.equal(noField.day, "2026-09-01", "no close field: the first day of the entry");
  assert.equal(plain.title, "First entry");
  assert.equal(
    plain.text,
    "First entry — shipped on two lines, a lazy line at the margin · **Done**: 2026-09-29",
    "a lazy line goes on the entry, a heading ends it",
  );
});

test("· a whole card kept in the history is read to the next heading, its lines kept", () => {
  const history = [
    "### BKLG-006 — Shared expenses with real users",
    "",
    "**Scartata** il 2026-09-27, during a comparison: the participants stay local",
    "([report](archive/split/report.md)).",
    "",
    "- **Status**: dropped",
    "",
    "### BKLG-004 — The next card",
  ].join("\n");
  const italian = parseConfig(JSON.stringify({ fieldNames: { Obsolete: "Scartata" } }));
  const [card, next] = closedEntries(history, { ...italian, docsDir: "docs/implementations" });
  assert.equal(card.title, "Shared expenses with real users");
  assert.equal(
    card.text,
    "Shared expenses with real users\n\n**Scartata** il 2026-09-27, during a comparison: the participants stay local\n" +
      "([report](archive/split/report.md)).\n\n- **Status**: dropped",
  );
  assert.equal(card.day, "2026-09-27");
  assert.deepEqual(card.docs, [{ label: "report", path: "docs/implementations/archive/split/report.md" }]);
  assert.deepEqual([next.id, next.text, next.day], ["BKLG-004", "The next card", null]);
});

test("an empty register gives an empty board, not an error", () => {
  const empty = buildBoard({ backlog: "", history: "" });
  assert.equal(empty.totals.open, 0);
  assert.deepEqual(empty.next, []);
});
