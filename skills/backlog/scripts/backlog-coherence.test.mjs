/** Tests of `backlog-coherence.mjs`: one entry, one place. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contradictions, sizeReport } from "./backlog-coherence.mjs";
import { parseConfig } from "./project.mjs";

const open = (...ids) => `## Open\n\n${ids.map((id) => `### ${id} — t\n- **Status**: open\n`).join("\n")}`;
const history = (...labels) => labels.map((l) => `- **${l}** done`).join("\n");

test("a coherent pair has no contradiction — and the counts say what was read", () => {
  const r = contradictions(open("BKLG-003", "BKLG-002"), history("BKLG-001", "BKLG-002 F1"));
  assert.deepEqual([r.openAndClosed, r.openTwice, r.closedTwice], [[], [], []]);
  assert.deepEqual(r.counts, { open: 2, closed: 1, phases: 1 });
});

test("⛔ an entry open and closed at once", () => {
  assert.deepEqual(contradictions(open("BKLG-004"), history("BKLG-004")).openAndClosed, ["BKLG-004"]);
});

test("· a closed PHASE does not make its open entry a contradiction", () => {
  assert.deepEqual(contradictions(open("BKLG-004"), history("BKLG-004 F1")).openAndClosed, []);
});

test("· closed twice is the history when one line says the entry was reopened (the project's word)", () => {
  const history = "## BKLG-246 — the final card\n\n- **BKLG-246** _(RIAPERTO 2026-07-24)_ — first close\n";
  assert.deepEqual(contradictions("", history).closedTwice, ["BKLG-246"], "control: in English 'riaperto' means nothing");
  const { words } = parseConfig(JSON.stringify({ words: { reopened: ["riaperto", "riaperta"] } }));
  assert.deepEqual(contradictions("", history, words).closedTwice, []);
});

test("⛔ the same entry open twice, the same label closed twice", () => {
  assert.deepEqual(contradictions(open("BKLG-005", "BKLG-005"), "").openTwice, ["BKLG-005"]);
  assert.deepEqual(contradictions("", history("BKLG-006", "BKLG-006")).closedTwice, ["BKLG-006"]);
  // Control: an entry and its phase are two labels.
  assert.deepEqual(contradictions("", history("BKLG-006", "BKLG-006 F1")).closedTwice, []);
});

const card = (status, sizeLine = "") => `## Open\n\n## BKLG-001 — Read the numbers\n- **Status**: ${status}\n${sizeLine}\n`;

test("a missing in-progress size fails the report", () => {
  const report = sizeReport(card("in-progress — running the checks"));
  assert.equal(report.failed, true);
  assert.match(report.lines.join("\n"), /1 in progress.*Size[\s\S]*BKLG-001 — Read the numbers/);
});

for (const status of ["open", "blocked"]) {
  test(`a missing size on an ${status} entry is advisory`, () => {
    const report = sizeReport(card(status));
    assert.equal(report.failed, false);
    assert.match(report.lines.join("\n"), /1 not started.*Size \(advisory\)[\s\S]*BKLG-001 — Read the numbers/);
  });
}

test("an explicit unknown size is counted on one line and satisfies the gate", () => {
  const report = sizeReport(card("in-progress", "- **Size**: ?"));
  assert.deepEqual(report, { failed: false, lines: ["Sizes marked ? (not known yet): 1."] });
});

test("an out-of-range size fails an in-progress entry", () => {
  const report = sizeReport(card("in-progress", "- **Size**: XXL"));
  assert.equal(report.failed, true);
  assert.match(report.lines.join("\n"), /missing or invalid Size[\s\S]*BKLG-001 — Read the numbers/);
});

test("a project's renamed size field is read", () => {
  const config = parseConfig(JSON.stringify({ fieldNames: { Size: "Effort" } }));
  const report = sizeReport(card("in-progress", "- **Effort**: S"), config);
  assert.deepEqual(report, { failed: false, lines: ["Sizes marked ? (not known yet): 0."] });
});

test("the size repair gives the project's field name and the meaning of each choice", () => {
  const config = parseConfig(JSON.stringify({ fieldNames: { Size: "Effort" } }));
  const output = sizeReport(card("open"), config).lines.join("\n");
  assert.match(output, /Write - \*\*Effort\*\*: <value>/);
  assert.match(output, /Propose a size.*the person can correct it/);
  assert.match(output, /S — one place.*\n   M — a few files.*\n   L — several parts.*\n   XL — work still to be understood.*split.*\n   \? — size not known yet/);
});

test("a lower-case size is valid", () => {
  const report = sizeReport(card("in-progress", "- **Size**: xl"));
  assert.deepEqual(report, { failed: false, lines: ["Sizes marked ? (not known yet): 0."] });
});

test("a size can carry a comment", () => {
  const report = sizeReport(card("in-progress", "- **Size**: M — two files"));
  assert.deepEqual(report, { failed: false, lines: ["Sizes marked ? (not known yet): 0."] });
});

test("the size check leaves out a card already closed whole in the history", () => {
  const backlog = card("in-progress") + "\n## BKLG-002 — Open card\n- **Status**: open\n";
  const closed = history("BKLG-001");
  const { openAndClosed } = contradictions(backlog, closed);
  const output = sizeReport(backlog, parseConfig(null), openAndClosed).lines.join("\n");
  assert.match(output, /BKLG-002 — Open card/);
  assert.doesNotMatch(output, /BKLG-001/);
});

test("advisory lists show the first ten entries and the number omitted", () => {
  const cards = Array.from({ length: 12 }, (_, i) => `## BKLG-${101 + i} — Check ${i + 1}\n- **Status**: open\n`);
  const report = sizeReport(`## Open\n\n${cards.join("\n")}`);
  const listed = report.lines.filter((line) => line.includes("BKLG-"));
  assert.equal(listed.length, 10);
  assert.match(listed[0], /BKLG-101 — Check 1$/);
  assert.match(listed[9], /BKLG-110 — Check 10$/);
  assert.ok(report.lines.includes("   · 2 more"));
});

test("the gate exits 1 when an in-progress entry needs a size", () => {
  const root = mkdtempSync(join(tmpdir(), "backlog-coherence-"));
  const script = fileURLToPath(new URL("./backlog-coherence.mjs", import.meta.url));
  try {
    const docs = join(root, "docs", "implementations");
    mkdirSync(docs, { recursive: true });
    writeFileSync(join(docs, "BACKLOG.md"), card("in-progress"));
    writeFileSync(join(docs, "BACKLOG-HISTORY.md"), "## BKLG-002 — Archive the import\n- **Status**: in-progress\n");
    const result = spawnSync(process.execPath, [script], { env: { ...process.env, CLAUDE_PROJECT_DIR: root }, encoding: "utf8" });
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /⛔ 1 in progress.*Size[\s\S]*BKLG-001 — Read the numbers/);
    assert.doesNotMatch(result.stdout, /BKLG-002/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
