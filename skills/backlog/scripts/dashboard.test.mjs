/** Tests of `dashboard` run as a command: a project with no register is a state for the pane, a failure for the page. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

test("the page in a project with no register still refuses to start", () => {
  inEmptyProject((root) => {
    const result = run(["--root", root, "--no-open", "--port", "0"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /no register at docs\/implementations\/BACKLOG\.md/);
  });
});
