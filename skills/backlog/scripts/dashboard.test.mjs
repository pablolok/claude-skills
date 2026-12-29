/**
 * Tests of `dashboard` run as a command: a project with no register is a state for the pane, a failure for the page;
 * the commits it reads from a real git repository, and none outside one.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "dashboard.mjs");

function inEmptyProject(fn) {
  const root = mkdtempSync(path.join(tmpdir(), "backlog-dashboard-"));
  try {
    fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const run = (args) => spawnSync("node", [SCRIPT, ...args], { encoding: "utf8", timeout: 20000 });

test("--json in a project with no register answers where the register would be, and succeeds", () => {
  inEmptyProject((root) => {
    const result = run(["--json", "--root", root]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { root, missing: "docs/implementations/BACKLOG.md" });
  });
});

test("an entry whose doc links a folder does not stop the board", () => {
  inEmptyProject((root) => {
    mkdirSync(path.join(root, "docs/implementations/features/import"), { recursive: true });
    writeFileSync(
      path.join(root, "docs/implementations/BACKLOG.md"),
      "# Backlog\n\n## Open\n\n## BKLG-001 — Import\n- **Status**: open\n- **Priority**: low\n- **Added**: 2026-10-01\n- **Doc**: [folder](features/import/)\n- **Summary**: Import.\n",
    );
    const result = run(["--json", "--root", root]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).board.totals.open, 1);
  });
});

/** Writes a file of the project, its folders included. */
function write(root, rel, text) {
  mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  writeFileSync(path.join(root, rel), text);
}

const registerWith = (id) =>
  `# Backlog\n\n## Open\n\n## ${id} — Import\n- **Status**: open\n- **Priority**: low\n- **Added**: 2026-10-01\n- **Summary**: Import.\n`;

/** What `--json` answers with the session's folder at `rel` under `root`. */
function askFrom(root, rel) {
  mkdirSync(path.join(root, rel), { recursive: true });
  const result = run(["--json", "--root", path.join(root, rel)]);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test("from a subfolder the pane reads the register of the project above it", () => {
  inEmptyProject((root) => {
    write(root, "docs/implementations/BACKLOG.md", registerWith("BKLG-001"));
    const answer = askFrom(root, "client/src/app");
    assert.equal(answer.root, root);
    assert.equal(answer.board.totals.open, 1);
  });
});

test("from a subfolder a register in the project's own folder is found through its config", () => {
  inEmptyProject((root) => {
    write(root, ".claude/backlog.json", JSON.stringify({ docsDir: "handbook" }));
    write(root, "handbook/BACKLOG.md", registerWith("BKLG-001"));
    assert.equal(askFrom(root, "client/src").board.totals.open, 1);
  });
});

test("the nearest register wins over one further up", () => {
  inEmptyProject((root) => {
    write(root, "docs/implementations/BACKLOG.md", registerWith("BKLG-001"));
    write(root, "packages/app/docs/implementations/BACKLOG.md", registerWith("BKLG-002"));
    assert.equal(askFrom(root, "packages/app/src").root, path.join(root, "packages", "app"));
  });
});

test("a repository with no register never shows the one of the folder it sits in, and names its own root", () => {
  inEmptyProject((root) => {
    write(root, "docs/implementations/BACKLOG.md", registerWith("BKLG-001"));
    mkdirSync(path.join(root, "other", ".git"), { recursive: true });
    assert.deepEqual(askFrom(root, "other/src"), { root: path.join(root, "other"), missing: "docs/implementations/BACKLOG.md" });
  });
});

/** Commits everything under `root` as it is, apart from the machine's git config (identity, signing, hooks). */
function commitAll(root, message, date) {
  const env = {
    ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(root, ".git", "no-global-config"),
    GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.invalid", GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.invalid", GIT_COMMITTER_DATE: date,
  };
  for (const args of [["init", "-q"], ["add", "-A"], ["commit", "-q", "-m", message]]) {
    const result = spawnSync("git", args, { cwd: root, env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  }
}

const DOCS = "docs/implementations";
const REGISTER = `# Backlog

## Open

## BKLG-002 — Coffee
- **Status**: in-progress — brewing
- **Doc**: [spec](features/caff%C3%A8%20nero/spec.md)

## BKLG-001 — Tea
- **Status**: in-progress — steeping
- **Doc**: [plan](bugs/tea/plan.md)
`;

/** The board's commits as subject → ids, and each entry's last commit, read from the command's output. */
function readActivity(root) {
  const result = run(["--json", "--root", root]);
  assert.equal(result.status, 0, result.stderr);
  const { board } = JSON.parse(result.stdout);
  return {
    commits: board.activity.map((c) => [c.subject, c.ids]),
    last: Object.fromEntries(board.entries.map((e) => [e.id, e.last?.subject ?? null])),
    keys: [...new Set(board.activity.flatMap(Object.keys))],
  };
}

test("⭐ in a real repository a commit is of the entry its subject names, else of the one whose documents it changed", () => {
  inEmptyProject((root) => {
    write(root, `${DOCS}/BACKLOG.md`, REGISTER);
    write(root, `${DOCS}/features/caffè nero/spec.md`, "one\n");
    write(root, `${DOCS}/bugs/tea/plan.md`, "one\n");
    commitAll(root, "start", "2026-10-01T10:00:00Z");
    write(root, `${DOCS}/bugs/tea/plan.md`, "two\n");
    commitAll(root, "BKLG-001: steep longer", "2026-10-02T10:00:00Z");
    write(root, `${DOCS}/features/caffè nero/spec.md`, "two\n");
    write(root, `${DOCS}/BACKLOG.md`, `${REGISTER}\n`);
    commitAll(root, "grind finer\n\nSee BKLG-001.", "2026-10-03T10:00:00Z");
    write(root, `${DOCS}/features/caffè nero/più note.md`, "beside\n");
    commitAll(root, "a note", "2026-10-04T10:00:00Z");
    write(root, "src/app.js", "code\n");
    commitAll(root, "only code", "2026-10-05T10:00:00Z");

    const { commits, last, keys } = readActivity(root);
    assert.deepEqual(commits, [
      ["only code", []], ["a note", ["BKLG-002"]], ["grind finer", ["BKLG-002"]], ["BKLG-001: steep longer", ["BKLG-001"]], ["start", []],
    ]);
    assert.deepEqual(last, { "BKLG-002": "a note", "BKLG-001": "BKLG-001: steep longer" });
    assert.deepEqual(keys, ["sha", "date", "subject", "ids", "mentions"], "no list of files");
  });
});

test("a project in a subfolder of its repository finds its documents too", () => {
  inEmptyProject((top) => {
    const root = path.join(top, "apps", "shop");
    write(root, `${DOCS}/BACKLOG.md`, REGISTER);
    commitAll(top, "start", "2026-10-01T10:00:00Z");
    write(root, `${DOCS}/bugs/tea/plan.md`, "one\n");
    commitAll(top, "the plan", "2026-10-02T10:00:00Z");
    write(top, "README.md", "outside the project\n");
    commitAll(top, "elsewhere", "2026-10-03T10:00:00Z");
    assert.deepEqual(readActivity(root).commits, [["elsewhere", []], ["the plan", ["BKLG-001"]], ["start", []]]);
  });
});

test("a file moved from one entry's folder to another's changed the documents of both: no entry", () => {
  inEmptyProject((root) => {
    write(root, `${DOCS}/BACKLOG.md`, REGISTER);
    write(root, `${DOCS}/bugs/tea/note.md`, "the same text on both sides\n");
    commitAll(root, "start BKLG-001", "2026-10-01T10:00:00Z");
    mkdirSync(path.join(root, DOCS, "features/caffè nero"), { recursive: true });
    renameSync(path.join(root, DOCS, "bugs/tea/note.md"), path.join(root, DOCS, "features/caffè nero/note.md"));
    commitAll(root, "move the note", "2026-10-02T10:00:00Z");
    assert.deepEqual(readActivity(root).commits, [["move the note", []], ["start BKLG-001", ["BKLG-001"]]]);
  });
});

test("outside git the board has no commits", () => {
  inEmptyProject((root) => {
    write(root, `${DOCS}/BACKLOG.md`, REGISTER);
    assert.deepEqual(readActivity(root), { commits: [], last: { "BKLG-002": null, "BKLG-001": null }, keys: [] });
  });
});

test("the page in a project with no register still refuses to start", () => {
  inEmptyProject((root) => {
    const result = run(["--root", root, "--no-open", "--port", "0"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /no register at docs\/implementations\/BACKLOG\.md/);
  });
});
