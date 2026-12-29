/**
 * Tests of `dashboard-activity`: commits parsed from `git log`, an entry touched by a commit whose subject names it or,
 * when it names none, by one that changed the documents of that entry alone.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { lastTouched, parseLog, withInferredIds } from "./dashboard-activity.mjs";

const U = "\x1f";
const R = "\x1e";
/** What git prints for `LOG_ARGS`: a commit's files follow its fields, and one with none (a merge) ends at the NUL. */
const LOG = [
  `${R}aaa${U}2026-10-08T10:00:00+02:00${U}BKLG-20 K9: the loincloth${U}Related: BKLG-052, BKLG-020.\n${U}\0\nsrc/a.js\0docs/caffè nero/b c.md\0\0`,
  `${R}bbb${U}2026-10-07T10:00:00+02:00${U}docs: tidy${U}${U}\0`,
  `${R}ccc${U}2026-10-06T10:00:00+02:00${U}BKLG-052 G5 and BKLG-020${U}${U}\0\nsrc/a.js\0`,
].join("");

/** Owners by file, for the decision alone; a file not listed is nobody's. */
const OWNERS = { "a.md": ["BKLG-001"], "a.png": ["BKLG-001"], "b.md": ["BKLG-002"], "shared.md": ["BKLG-001", "BKLG-002"] };
const ownersOf = (file) => OWNERS[file] ?? [];
const commit = (fields) => ({ sha: "s", date: "2026-10-08T10:00:00Z", subject: "tidy", ids: [], mentions: [], files: [], ...fields });
const inferred = (fields) => withInferredIds([commit(fields)], ownersOf)[0];

test("each commit: hash, date, subject, the ids its subject names (zero-padded) and those only its body mentions", () => {
  const commits = parseLog(LOG);
  assert.deepEqual(commits.map((c) => [c.sha, c.ids, c.mentions]), [
    ["aaa", ["BKLG-020"], ["BKLG-052"]],
    ["bbb", [], []],
    ["ccc", ["BKLG-052", "BKLG-020"], []],
  ]);
  assert.equal(commits[0].subject, "BKLG-20 K9: the loincloth");
});

test("each commit carries the files it changed, spaces and accents as they are; a merge has none", () => {
  assert.deepEqual(parseLog(LOG).map((c) => c.files), [["src/a.js", "docs/caffè nero/b c.md"], [], ["src/a.js"]]);
});

test("a subject that names entries decides alone, whatever documents the commit changed", () => {
  assert.deepEqual(inferred({ ids: ["BKLG-009"], files: ["a.md"] }).ids, ["BKLG-009"]);
});

test("a subject that names none: the commit is of the one entry whose documents it changed", () => {
  assert.deepEqual(inferred({ files: ["src/x.js", "a.md", "a.png"] }).ids, ["BKLG-001"]);
  assert.deepEqual(inferred({ files: ["src/x.js"] }).ids, [], "nobody's files");
  assert.deepEqual(inferred({ files: [] }).ids, []);
});

test("documents of two entries with no id in the subject: a sweep, no entry", () => {
  assert.deepEqual(inferred({ files: ["a.md", "b.md"] }).ids, []);
  assert.deepEqual(inferred({ files: ["shared.md"] }).ids, [], "one document of both");
});

test("an id only in the body neither adds an entry nor removes the one the documents give", () => {
  const byDocs = inferred({ mentions: ["BKLG-002"], files: ["a.md"] });
  assert.deepEqual([byDocs.ids, byDocs.mentions], [["BKLG-001"], ["BKLG-002"]]);
  const none = inferred({ mentions: ["BKLG-002"], files: ["src/x.js"] });
  assert.deepEqual([none.ids, none.mentions], [[], ["BKLG-002"]]);
});

test("the files decide and go: no commit carries its list on", () => {
  assert.deepEqual(inferred({ files: ["a.md"] }), { sha: "s", date: "2026-10-08T10:00:00Z", subject: "tidy", ids: ["BKLG-001"], mentions: [] });
  assert.equal("files" in inferred({ ids: ["BKLG-009"], files: ["a.md"] }), false);
});

test("the last touch of an entry is the newest commit whose subject names it — a body mention is not one", () => {
  const last = lastTouched(parseLog(LOG));
  assert.equal(last.get("BKLG-020").sha, "aaa");
  assert.equal(last.get("BKLG-052").sha, "ccc");
  assert.equal(last.size, 2);
});

test("no output, no commits", () => {
  assert.deepEqual(parseLog(""), []);
});
