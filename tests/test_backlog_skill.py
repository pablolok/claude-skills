"""Tests for the backlog skill: the published plugin carries its scripts, its gates run from that copy on a project
that has it, and its Node suite."""

from __future__ import annotations

import glob
import os
import pathlib
import shutil
import subprocess
import tempfile
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from launcher_fetch_checks import LauncherFetchChecks  # noqa: E402  pylint: disable=wrong-import-position
from published_skill_checks import rules_text, unnamed_references  # noqa: E402  pylint: disable=wrong-import-position

REPO = pathlib.Path(__file__).resolve().parents[1]
SOURCE = REPO / "skills" / "backlog"
PUBLISHED = REPO / "published" / "workflow" / "backlog"

REGISTER = """# Backlog

## Pending verification
Nothing pending.

## Open

## BKLG-001 — Checkout drops the discount on retry
- **Status**: open
- **Priority**: high
- **Added**: 2026-10-07
- **Manual**: no
- **Architecture**: —
- **Doc**: [bugs/checkout-retry/plan.md](bugs/checkout-retry/plan.md)
- **Summary**: A retried payment rebuilds the cart without the code.
"""


def _write(root: str, rel: str, text: str) -> None:
    path = os.path.join(root, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(text)


class TestPublishedPlugin(unittest.TestCase):
    """The plugin installs the published folder: it carries the skill and every script the source has."""

    def test_the_published_copy_carries_the_skill_and_its_scripts(self) -> None:
        for rel in ("SKILL.md", "scripts/check-doc-refs.mjs", "scripts/backlog-github-sync.mjs", "scripts/project.mjs",
                    "bootstrap/backlog-gate.mjs"):
            self.assertTrue((PUBLISHED / rel).is_file(), rel)
        source_scripts = sorted(path.name for path in (SOURCE / "scripts").glob("*.mjs"))
        published_scripts = sorted(path.name for path in (PUBLISHED / "scripts").glob("*.mjs"))
        self.assertEqual(published_scripts, source_scripts, "publish the skill: python automate_publish.py backlog ...")

    def test_every_reference_is_named_by_the_core(self) -> None:
        self.assertTrue(list((SOURCE / "references").glob("*.md")), "control: the references exist")
        self.assertEqual(unnamed_references(SOURCE), [], "say in SKILL.md when to read each reference")
        self.assertEqual(unnamed_references(PUBLISHED), [], "publish the references with the skill")


class TestClosing(unittest.TestCase):
    """The end of a piece of work is the archived entry: the close asks for the retrospective, no hook does."""

    def test_the_close_runs_the_retrospective(self) -> None:
        core = (SOURCE / "SKILL.md").read_text(encoding="utf-8")
        closing = (SOURCE / "references" / "closing.md").read_text(encoding="utf-8")
        for text in (core, closing):
            self.assertIn("`skill-retrospective` skill", text)
        self.assertIn("references/closing.md", core)

    def test_the_moved_procedures_are_still_the_skill_s(self) -> None:
        rules = " ".join(rules_text(SOURCE).split())
        for rule in ("Copy it exactly: a project's own tools may parse that line",
                     "check the filesystem, not just the entry", "Fail-soft", "Never back-filled",
                     "The dashboard counts a row only in this form"):
            with self.subTest(rule=rule):
                self.assertIn(rule, rules)


@unittest.skipUnless(shutil.which("node") and shutil.which("git"), "node and git are needed")
class TestGatesOnAProject(unittest.TestCase):
    """The gates run from the published copy, on the project — and the skill's own docs never turn them red."""

    def setUp(self) -> None:
        self.tmp = tempfile.mkdtemp()
        self.project = os.path.join(self.tmp, "project")
        # Committed inside the project (not git-ignored), so the gate also reads the skill's own SKILL.md and README.
        shutil.copytree(PUBLISHED, os.path.join(self.project, ".claude", "skills", "backlog"))
        _write(self.project, "docs/implementations/BACKLOG.md", REGISTER)
        _write(self.project, "docs/implementations/bugs/checkout-retry/plan.md", "# plan\n")
        subprocess.run(["git", "init", "-q"], cwd=self.project, check=True)
        self.scripts = os.path.join(self.project, ".claude", "skills", "backlog", "scripts")

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp)

    def _gate(self, script: str, *args: str, cwd: str = "") -> subprocess.CompletedProcess:
        env = {k: v for k, v in os.environ.items() if k != "CLAUDE_PROJECT_DIR"}
        return subprocess.run(
            ["node", os.path.join(self.scripts, script), *args],
            cwd=cwd or os.path.join(self.project, "docs"), env=env,
            capture_output=True, text=True, encoding="utf-8", check=False,
        )

    def test_a_clean_project_passes_every_gate_from_a_subfolder(self) -> None:
        _write(self.project, "docs/implementations/BACKLOG-HISTORY.md", "# History\n- **BKLG-000** the first, closed\n")
        gates = (("check-doc-refs.mjs", ()), ("backlog-anchor.mjs", ("--all",)), ("architecture-shape.mjs", ()),
                 ("backlog-coherence.mjs", ()), ("closed-defects.mjs", ()), ("phase-tables.mjs", ()),
                 ("related-docs.mjs", ()))
        for script, args in gates:
            result = self._gate(script, *args)
            self.assertEqual(result.returncode, 0, f"{script}\n{result.stdout}{result.stderr}")
        # Control: the gate did read this project (its activity folder), not the scripts' own tree.
        self.assertIn("activity folders: 1 · claimed by an open entry: 1", self._gate("check-doc-refs.mjs").stdout)

    def test_an_orphan_folder_and_a_bare_id_turn_it_red(self) -> None:
        _write(self.project, "docs/implementations/features/forgotten/spec.md", "# spec\n")
        _write(self.project, "docs/notes.md", "see BKLG-001\n")
        result = self._gate("check-doc-refs.mjs")
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn("[folder]", result.stdout)
        self.assertIn("BKLG-001 without double brackets", result.stdout)

    def test_the_project_config_moves_the_register(self) -> None:
        shutil.move(os.path.join(self.project, "docs", "implementations"), os.path.join(self.project, "handbook"))
        _write(self.project, ".claude/backlog.json", '{ "docsDir": "handbook" }\n')
        result = self._gate("check-doc-refs.mjs", cwd=self.project)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("claimed by an open entry: 1", result.stdout)

    def test_a_typo_in_the_config_stops_the_gate(self) -> None:
        _write(self.project, ".claude/backlog.json", '{ "docDir": "handbook" }\n')
        result = self._gate("check-doc-refs.mjs")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('unknown key "docDir"', result.stderr)


class TestBootstrap(unittest.TestCase):
    def test_the_bootstrap_pins_the_version_it_ships_with(self) -> None:
        # A project copies the bootstrap at a release: it must pin that release, not an older one.
        import json  # pylint: disable=import-outside-toplevel
        import re  # pylint: disable=import-outside-toplevel

        version = json.loads((SOURCE / "metadata.json").read_text(encoding="utf-8"))["version"]
        text = (SOURCE / "bootstrap" / "backlog-gate.mjs").read_text(encoding="utf-8")
        pinned = re.search(r'^const VERSION = "([^"]+)";', text, re.M)
        self.assertIsNotNone(pinned)
        self.assertEqual(pinned.group(1), version, "bump VERSION in bootstrap/backlog-gate.mjs with the release")


@unittest.skipUnless(shutil.which("node") and shutil.which("git"), "node and git are needed")
class TestBootstrapFetch(LauncherFetchChecks, unittest.TestCase):
    LAUNCHER = SOURCE / "bootstrap" / "backlog-gate.mjs"
    PUBLISHED_PATH = "published/workflow/backlog"
    ARGS = ("next-id",)
    SCRIPT = "scripts/next-id.mjs"


@unittest.skipUnless(shutil.which("node"), "node is not installed")
class TestNodeSuite(unittest.TestCase):
    def test_node_suite_passes(self) -> None:
        # the files, not the folder: recent Node versions do not accept a folder argument
        files = sorted(glob.glob(str(SOURCE / "scripts" / "*.test.mjs")))
        self.assertGreaterEqual(len(files), 6)
        result = subprocess.run(["node", "--test", *files], capture_output=True, text=True, encoding="utf-8", check=False)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


@unittest.skipUnless(shutil.which("claude"), "the Claude Code CLI runs a mod's checks and tests")
class TestSharedRegisterCases(unittest.TestCase):
    """The panel of savvy-progress reads the register too; both readers are held to one set of cases, a copy in each."""

    def test_the_two_copies_are_the_same(self) -> None:
        panel = REPO / "skills" / "savvy-progress" / "hooks" / "register-cases.fixture.ts"
        own = SOURCE / "scripts" / "register-cases.fixture.mjs"
        self.assertEqual(panel.read_text(encoding="utf-8"), own.read_text(encoding="utf-8"))


class TestMod(unittest.TestCase):
    """The published plugin is a mod: Claude Code reads its hooks module, and the mod's own tests pass."""

    def _claude(self, *args: str) -> subprocess.CompletedProcess:
        return subprocess.run(["claude", "plugin", *args], cwd=PUBLISHED, capture_output=True, text=True,
                              encoding="utf-8", check=False)

    def test_the_mod_validates_and_registers_its_command(self) -> None:
        result = self._claude("validate", ".")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("command.run{command=backlog-dashboard}", result.stdout)
        self.assertNotIn("without .catch", result.stdout)

    def test_the_mod_tests_pass(self) -> None:
        result = self._claude("test")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertRegex(result.stdout + result.stderr, r"\b[1-9]\d* pass")

    def test_nothing_claude_code_generates_is_published(self) -> None:
        self.assertFalse((PUBLISHED / ".claude-plugin" / "types").exists(), "automate_publish skips the generated types")
        self.assertFalse((PUBLISHED / "tsconfig.json").exists(), "automate_publish skips the generated tsconfig")


if __name__ == "__main__":
    unittest.main()
