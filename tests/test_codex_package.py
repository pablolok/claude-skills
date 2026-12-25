"""Tests for build_codex.py: the same plugins in the layout Codex loads, beside an unchanged Claude Code package."""

from __future__ import annotations

import json
import pathlib
import re
import shutil
import sys
import tempfile
import unittest

REPO = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO))

import build_codex  # noqa: E402  pylint: disable=wrong-import-position
import build_marketplace  # noqa: E402  pylint: disable=wrong-import-position


class TestBuild(unittest.TestCase):
    def setUp(self) -> None:
        self.root = pathlib.Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root)

    def _write(self, path: str, value: object) -> None:
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        # LF on every machine, as the repository checks its files out: the package is compared byte for byte.
        target.write_text(value if isinstance(value, str) else json.dumps(value), encoding="utf-8", newline="\n")

    def _skill(self, folder: str, name: str) -> None:
        self._write(f"{folder}/SKILL.md", f"---\nname: {name}\ndescription: x\n---\n")

    def _plugin(self, name: str, **metadata: object) -> str:
        folder = f"published/workflow/{name}"
        self._write(f"{folder}/metadata.json", {"name": name, "version": "1.2.3", "description": "does x", **metadata})
        return folder

    def _config(self, skills: dict) -> None:
        self._write(build_marketplace.INSTALL_CONFIG, {"schemaVersion": 2, "skills": skills})

    def test_a_root_skill_moves_to_the_folder_codex_looks_in_with_its_scripts(self) -> None:
        folder = self._plugin("alpha")
        self._skill(folder, "alpha")
        self._write(f"{folder}/scripts/run.mjs", "1\n")
        self._write(f"{folder}/.claude-plugin/plugin.json", {"name": "alpha"})
        self._write(f"{folder}/plugin-entry.json", {"strict": True})
        self._config({"alpha": {"category": "workflow"}})
        files = build_codex.build(self.root)
        self.assertEqual(sorted(files), [
            ".agents/plugins/marketplace.json", "codex/alpha/.codex-plugin/plugin.json",
            "codex/alpha/skills/alpha/SKILL.md", "codex/alpha/skills/alpha/metadata.json",
            "codex/alpha/skills/alpha/scripts/run.mjs",
        ])
        manifest = json.loads(files["codex/alpha/.codex-plugin/plugin.json"])
        self.assertEqual((manifest["name"], manifest["version"], manifest["skills"]), ("alpha", "1.2.3", "./skills/"))
        [listed] = json.loads(files[".agents/plugins/marketplace.json"])["plugins"]
        self.assertEqual(listed["source"], {"source": "local", "path": "./codex/alpha"})

    def test_a_bundle_keeps_its_skills_where_they_are(self) -> None:
        folder = self._plugin("area", kind="bundle")
        self._skill(f"{folder}/skills/one", "one")
        self._config({"area": {"category": "workflow", "kind": "bundle"}})
        self.assertIn("codex/area/skills/one/SKILL.md", build_codex.build(self.root))

    def test_a_plugin_that_opts_out_is_left_out(self) -> None:
        self._skill(self._plugin("alpha"), "alpha")
        self._config({"alpha": {"category": "workflow", "codex": False}})
        self.assertEqual(list(build_codex.build(self.root)), [".agents/plugins/marketplace.json"])

    def test_a_plugin_with_no_skill_must_opt_out(self) -> None:
        folder = self._plugin("mod")
        self._write(f"{folder}/plugin-entry.json", {"strict": True})
        self._write(f"{folder}/.claude-plugin/plugin.json", {"name": "mod"})
        self._config({"mod": {"category": "workflow", "skill": False}})
        with self.assertRaisesRegex(build_marketplace.MarketplaceError, "\"codex\": false"):
            build_codex.build(self.root)

    def test_a_skill_s_own_codex_version_ships_in_place_of_the_claude_one(self) -> None:
        folder = self._plugin("alpha")
        self._skill(folder, "alpha")
        self._write(f"{folder}/LICENSE", "licence\n")
        self._write(f"{folder}/agents/worker.md", "claude only\n")
        self._write(f"{folder}/codex/CODEX-SKILL.md", "for codex\n")
        self._write(f"{folder}/codex/references/worker.md", "rules\n")
        self._write(f"{folder}/codex-entry.json", {"description": "does y"})
        self._config({"alpha": {"category": "workflow"}})
        files = build_codex.build(self.root)
        skill = "codex/alpha/skills/alpha/"
        self.assertEqual(sorted(name[len(skill):] for name in files if name.startswith(skill)),
                         ["LICENSE", "SKILL.md", "metadata.json", "references/worker.md"])
        self.assertEqual(files[skill + "SKILL.md"], b"for codex\n")
        self.assertEqual(json.loads(files["codex/alpha/.codex-plugin/plugin.json"])["description"], "does y")

    def test_an_unknown_codex_field_fails(self) -> None:
        folder = self._plugin("alpha")
        self._skill(folder, "alpha")
        self._write(f"{folder}/codex-entry.json", {"agents": []})
        self._config({"alpha": {"category": "workflow"}})
        with self.assertRaisesRegex(build_marketplace.MarketplaceError, "unknown field"):
            build_codex.build(self.root)

    def test_write_drops_what_is_no_longer_published(self) -> None:
        self._skill(self._plugin("alpha"), "alpha")
        self._config({"alpha": {"category": "workflow"}})
        self._write("codex/gone/skills/gone/SKILL.md", "old")
        files = build_codex.build(self.root)
        build_codex.write(self.root, files)
        self.assertEqual(build_codex.committed(self.root), files)


class TestCommittedPackage(unittest.TestCase):
    def setUp(self) -> None:
        self.files = build_codex.committed()
        self.claude = {p["name"]: p for p in build_marketplace.build()["plugins"]}
        self.config = json.loads((REPO / build_marketplace.INSTALL_CONFIG).read_text(encoding="utf-8"))["skills"]

    def _manifests(self) -> dict:
        return {name.split("/")[1]: json.loads(content) for name, content in self.files.items()
                if name.endswith("/.codex-plugin/plugin.json")}

    def test_the_committed_package_matches_the_published_skills(self) -> None:
        self.assertEqual(build_codex.main(["--check"]), 0, "run `python build_codex.py`")

    def test_both_tools_get_the_same_plugins_at_the_same_version(self) -> None:
        expected = {name: plugin["version"] for name, plugin in self.claude.items()
                    if self.config[name].get("codex", True)}
        self.assertEqual({name: manifest["version"] for name, manifest in self._manifests().items()}, expected)

    def test_every_skill_claude_code_gets_is_where_codex_looks(self) -> None:
        for name, plugin in self.claude.items():
            if not self.config[name].get("codex", True):
                continue
            for skill in plugin["skills"]:
                leaf = name if skill == "./" else pathlib.PurePosixPath(skill).name
                self.assertIn(f"codex/{name}/skills/{leaf}/SKILL.md", self.files)

    def test_a_declared_hook_runs_a_file_the_plugin_ships(self) -> None:
        commands = [(name, hook["command"]) for name, manifest in self._manifests().items()
                    for groups in manifest.get("hooks", {}).values() for group in groups for hook in group["hooks"]]
        self.assertTrue(commands, "control: at least one Codex hook is declared")
        for name, command in commands:
            path = re.search(r"\$\{PLUGIN_ROOT\}/([^\"]+)", command)
            self.assertIsNotNone(path, command)
            self.assertIn(f"codex/{name}/{path.group(1)}", self.files)

    def test_claude_code_never_reads_the_codex_copy(self) -> None:
        for plugin in self.claude.values():
            self.assertTrue(plugin["source"].startswith("./published/"), plugin["name"])


if __name__ == "__main__":
    unittest.main()
