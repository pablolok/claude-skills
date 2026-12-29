/**
 * Tests of `register.mjs`: the one place that knows what an entry looks like — in both layouts projects use.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalField } from "./backlog-github-sync.mjs";
import { buildBoard, docsToRead } from "./dashboard-board.mjs";
import { closedIds, closedLines, entryBlock, entryFields, entryIdOfLine, openEntries, openIds } from "./register.mjs";
import { parseConfig } from "./project.mjs";
import { REGISTER_CASES } from "./register-cases.fixture.mjs";

const LEVEL2 = `# Backlog

Template: \`## BKLG-NNN — <title>\`

## BKLG-NNN — <title>
- **Status**: the template, never an entry

## Pending verification
- **Tests**: [[BKLG-002]] — not an entry

## Open

## BKLG-002 — Second
- **Status**: open
- **Summary**: first line
  and its continuation

### A subheading inside the entry
more text of BKLG-002

## BKLG-001 — First
- **Status**: in-progress — step 2

## Done
- old notes
`;

const LEVEL3 = `# Backlog

## Open

### BKLG-012 — Uno
- **Stato**: open
- **Architettura**: billing.md#D2 — la tabella cambia
- **Priorità**: alta

### BKLG-011 — Due
- **Stato**: open

## Archived
`;

const HISTORY = `# History
- **BKLG-NNN** <title> — the template
- **BKLG-009** closed whole · **Done**: 2026-10-01
- **BKLG-012 F1** a closed phase only
- **BKLG-008** closed whole
`;

test("open ids: both heading levels, the template never", () => {
  assert.deepEqual(openIds(LEVEL2), ["BKLG-002", "BKLG-001"]);
  assert.deepEqual(openIds(LEVEL3), ["BKLG-012", "BKLG-011"]);
});

test("closed lines carry their phase; only a whole line closes the entry", () => {
  assert.deepEqual(closedLines(HISTORY).map((c) => c.label), ["BKLG-009", "BKLG-012 F1", "BKLG-008"]);
  assert.deepEqual(closedIds(HISTORY), ["BKLG-009", "BKLG-008"]);
});

test("· a title inside the bold is not a phase: `- **BKLG-085 — Title** — closed` closes the entry", () => {
  const history = "- **BKLG-085 — Phone payments** — closed\n- **BKLG-077 F1** a phase\n";
  assert.deepEqual(closedIds(history), ["BKLG-085"]);
  assert.deepEqual(closedLines(history).map((c) => c.label), ["BKLG-085", "BKLG-077 F1"]);
});

test("· every closed line carries its title and its line: inside the bold, after it, a phase, a card, a wrapped one", () => {
  const history = [
    "# History",
    "",
    "- **BKLG-085 — Phone payments** — closed",
    "- **BKLG-009** Import spike — shipped",
    "- **BKLG-077 F1** Parser — a phase",
    "## BKLG-274 — archived as a card",
    "- **BKLG-090 — A title long enough to wrap the line** —",
    "  closed on the next line",
  ].join("\n");
  assert.deepEqual(closedLines(history).map((c) => [c.label, c.title, c.index]), [
    ["BKLG-085", "Phone payments", 2],
    ["BKLG-009", "Import spike", 3],
    ["BKLG-077 F1", "Parser", 4],
    ["BKLG-274", "archived as a card", 5],
    ["BKLG-090", "A title long enough to wrap the line", 6],
  ]);
});

test("⭐ a history that keeps whole cards closes them by their heading too", () => {
  const history = "# History\n\n## BKLG-274 — archived as a card\n- **Status**: done\n\n- **BKLG-280** a one-liner\n";
  assert.deepEqual(closedIds(history), ["BKLG-274", "BKLG-280"]);
  assert.match(entryBlock(history, "BKLG-274"), /Status\*\*: done/);
});

test("a ## entry keeps its ### subheading and ends at the next entry", () => {
  const block = entryBlock(LEVEL2, "BKLG-002");
  assert.match(block, /A subheading inside the entry/);
  assert.match(block, /more text of BKLG-002/);
  assert.doesNotMatch(block, /BKLG-001 — First/);
});

test("the last entry ends where its section ends, not at the end of the file", () => {
  assert.doesNotMatch(entryBlock(LEVEL2, "BKLG-001"), /old notes/);
  assert.doesNotMatch(entryBlock(LEVEL3, "BKLG-011"), /Archived/);
});

test("a ### entry ends at the next ### entry", () => {
  const block = entryBlock(LEVEL3, "BKLG-012");
  assert.match(block, /Architettura/);
  assert.doesNotMatch(block, /BKLG-011/);
});

test("a history line is its own block; a phase line is not the entry's", () => {
  assert.equal(entryBlock(HISTORY, "BKLG-009"), "- **BKLG-009** closed whole · **Done**: 2026-10-01");
  assert.equal(entryBlock(HISTORY, "BKLG-012"), "");
});

test("entryIdOfLine reads an opening heading or a history line, never the template", () => {
  assert.equal(entryIdOfLine("### BKLG-042 — x"), "BKLG-042");
  assert.equal(entryIdOfLine("## BKLG-042 — x"), "BKLG-042");
  assert.equal(entryIdOfLine("- **BKLG-042 F2** x"), "BKLG-042");
  assert.equal(entryIdOfLine("## BKLG-NNN — <title>"), null);
  assert.equal(entryIdOfLine("see [[BKLG-042]]"), null);
});

test("fields are read under the project's names and returned under the canonical ones", () => {
  const config = parseConfig(JSON.stringify({ fieldNames: { Status: "Stato", Architecture: "Architettura", Priority: "Priorità" } }));
  const fields = entryFields(entryBlock(LEVEL3, "BKLG-012"), config);
  assert.equal(fields.Architecture, "billing.md#D2 — la tabella cambia");
  assert.equal(fields.Priority, "alta");
  assert.equal(fields.Status, "open");
  // Control: without the mapping the field keeps its own name.
  assert.equal(entryFields(entryBlock(LEVEL3, "BKLG-012")).Architettura, "billing.md#D2 — la tabella cambia");
});

test("open entries: only under ## Open, with titles and wrapped values", () => {
  const entries = openEntries(LEVEL2);
  assert.deepEqual(entries.map((e) => e.id), ["BKLG-002", "BKLG-001"]);
  assert.equal(entries[0].title, "Second");
  assert.equal(entries[0].fields.Summary, "first line and its continuation");
  assert.deepEqual(openEntries("# no open section\n## BKLG-001 — x\n"), []);
});

test("open entries read a renamed Spent field and leave it absent on unmeasured entries", () => {
  const config = parseConfig(JSON.stringify({ fieldNames: { Spent: "Consuntivo" } }));
  const register = "## Open\n\n## BKLG-001 — Measured\n- **Consuntivo**: 5 h 40 min · $148\n\n## BKLG-002 — Unmeasured\n";
  assert.deepEqual(openEntries(register, config).map((e) => e.fields), [{ Spent: "5 h 40 min · $148" }, {}]);
});

test("a value of several paragraphs is read whole: a blank line does not end it, an unindented line does", () => {
  const block = [
    "## BKLG-007 — Seven",
    "- **Status**: open",
    "- **Summary**: first paragraph",
    "  still the first",
    "",
    "  second paragraph, after a blank line",
    "",
    "  third paragraph",
    "- **Doc**: —",
    "",
    "Unindented text after a blank line belongs to no field.",
    "  and an indented line after that belongs to none either",
  ].join("\n");
  const fields = entryFields(block);
  assert.equal(
    fields.Summary,
    "first paragraph still the first second paragraph, after a blank line third paragraph",
  );
  // Control: the next field opens normally, and the stray text above stayed out of it.
  assert.equal(fields.Doc, "—");
  assert.equal(fields.Status, "open");
});

test("open entries: the section is the project's `words.open`", () => {
  const text = "# Registro\n\n## Aperte\n\n### BKLG-003 — Tre\n- **Status**: open\n\n## Chiuse\n- old\n";
  const config = parseConfig(JSON.stringify({ words: { open: "Aperte" } }));
  assert.deepEqual(openEntries(text, config).map((e) => e.id), ["BKLG-003"]);
  // Control: under the default word the same register has no open section.
  assert.deepEqual(openEntries(text), []);
});

// The same cases hold the reader of savvy-progress's panel, a plugin that cannot load this one's files.
for (const { name, config, register, id, entry, docPaths, docTexts, phases, sizes, open } of REGISTER_CASES) {
  test(`a case shared with the panel's reader: ${name}`, () => {
    const settings = parseConfig(JSON.stringify(config ?? {}));
    const block = entryBlock(register, id);
    if (!entry) return assert.equal(block, "");
    const { Spent: spent } = entryFields(block, settings);
    assert.equal(spent, entry.spent);
    if (docPaths) assert.deepEqual(docsToRead(register, settings), docPaths);
    if (phases) {
      const board = buildBoard({
        backlog: register,
        history: "",
        config: settings,
        docTexts: new Map(docTexts?.map(({ path, text }) => [path, text])),
      });
      const card = board.entries.find((candidate) => candidate.id === id);
      assert.deepEqual(card?.phases.map(({ name, label, state }) => ({ name, label, state })), phases);
    }
    if (sizes) {
      const card = buildBoard({ backlog: register, history: "", config: settings }).entries.find((candidate) => candidate.id === id);
      assert.deepEqual({ entry: card?.size ?? null, phases: card?.phases.map((phase) => phase.size ?? null) }, sizes);
    }
    if (open) assert.deepEqual(openEntries(register, settings).map(({ id, title, fields }) => ({
      id,
      title,
      status: canonicalField(fields, "Status", settings),
      priority: canonicalField(fields, "Priority", settings),
    })), open);
  });
}
