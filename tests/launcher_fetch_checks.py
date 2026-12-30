"""What every launcher a project copies must hold about what it puts in the shared cache: several runs can start at once
on a version that none of them has yet, a folder left half made is replaced, and what the system refuses for a moment is
tried again. The skill's repository is a local one here, through git's own `insteadOf`, and npm stays offline."""

from __future__ import annotations

import io
import json
import os
import pathlib
import shutil
import stat
import subprocess
import tarfile
import tempfile
import typing

REPO_URL = "https://github.com/pablolok/claude-skills.git"
AT_ONCE = 5
#: What the stand-in for a skill script exits with: no launcher does.
SCRIPT_RAN = 7

#: Loaded before a launcher: it refuses the first renames, or every removal, as Windows does while another program holds a
#: file, and does not wait between two tries.
REFUSALS = """
const fs = require("node:fs");
const refused = () => { throw Object.assign(new Error("EPERM: operation not permitted"), { code: "EPERM" }); };
const rename = fs.renameSync;
let left = Number(process.env.REFUSED_RENAMES ?? 0);
fs.renameSync = (...args) => (left-- > 0 ? refused() : rename(...args));
if (process.env.REFUSED_REMOVALS) fs.rmSync = refused;
Atomics.wait = () => "timed-out";
require("node:module").syncBuiltinESMExports();
"""


def write(path: pathlib.Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def _git(folder: pathlib.Path, *args: str) -> None:
    subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", *args],
                   cwd=folder, check=True, capture_output=True)


def remove_tree(folder: pathlib.Path) -> None:
    """Remove a folder that holds repositories: git's objects are read-only, which Windows does not delete."""
    for path in folder.rglob("*"):
        if path.is_file():
            path.chmod(stat.S_IWRITE | stat.S_IREAD)
    shutil.rmtree(folder)


def packed_module(folder: pathlib.Path, name: str) -> str:
    """An npm package as a file, and how a package.json asks for it: installed as a copy, with no registry."""
    folder.mkdir(parents=True, exist_ok=True)
    packed = folder / f"{name}-1.0.0.tgz"
    files = {"package.json": json.dumps({"name": name, "version": "1.0.0", "main": "index.js"}), "index.js": "module.exports = {};\n"}
    with tarfile.open(packed, "w:gz") as archive:
        for path, text in files.items():
            entry = tarfile.TarInfo(f"package/{path}")
            entry.size = len(text.encode())
            archive.addfile(entry, io.BytesIO(text.encode()))
    return f"file:{packed.as_posix()}"


class LauncherFetchChecks:
    """Mixed into a `unittest.TestCase` that names the launcher, its skill and how it is called."""

    LAUNCHER: pathlib.Path
    PUBLISHED_PATH: str
    ARGS: typing.Sequence[str]
    #: The script `ARGS` runs, in the skill's folder.
    SCRIPT: str

    def setUp(self) -> None:
        self.tmp = pathlib.Path(tempfile.mkdtemp())
        self.addCleanup(remove_tree, self.tmp)
        self.repository, self.project, self.cache = (self.tmp / name for name in ("repository", "project", "cache"))
        self.project.mkdir()
        # Out of this repository, so that no copy of the skill in it is found first.
        self.launcher = self.project / "scripts" / self.LAUNCHER.name
        write(self.launcher, self.LAUNCHER.read_text(encoding="utf-8"))
        text = self.launcher.read_text(encoding="utf-8")
        skill, version = (text.split(f'const {name} = "')[1].split('"')[0] for name in ("SKILL", "VERSION"))
        self.tag = f"{skill}@{version}"
        self.skill = self.repository / self.PUBLISHED_PATH
        write(self.skill / self.SCRIPT, f"process.exit({SCRIPT_RAN});\n")

    def publish(self) -> None:
        """Commit the skill's repository as it is now, under the tag the launcher asks for."""
        _git(self.repository, "init", "-q")
        _git(self.repository, "add", "-A")
        _git(self.repository, "commit", "-q", "-m", "stub")
        _git(self.repository, "tag", self.tag)

    def run_at_once(self, count: int = AT_ONCE, **extra: str) -> typing.List[typing.Tuple[int, str, str]]:
        """The exit code, the output and the errors of each of several runs that start together."""
        env = {k: v for k, v in os.environ.items() if k not in ("BACKLOG_SKILL_DIR", "MERMAID_SKILL_DIR", "NODE_OPTIONS")}
        env.update({"CLAUDE_SKILLS_CACHE": str(self.cache), "GIT_CONFIG_COUNT": "1",
                    "GIT_CONFIG_KEY_0": f"url.{self.repository.as_uri()}.insteadOf", "GIT_CONFIG_VALUE_0": REPO_URL,
                    "npm_config_offline": "true", "npm_config_audit": "false", "npm_config_update_notifier": "false", **extra})
        runs = [subprocess.Popen(["node", str(self.launcher), *self.ARGS], cwd=self.project, env=env, stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE, text=True, encoding="utf-8") for _ in range(count)]
        outputs = [run.communicate(timeout=60) for run in runs]
        return [(run.returncode, *output) for run, output in zip(runs, outputs)]

    def run_refused(self, **refusals: str) -> typing.Tuple[int, str, str]:
        """One run on a system that refuses what `REFUSALS` reads of `refusals`."""
        preload = self.tmp / "refusals.cjs"
        write(preload, REFUSALS)
        return self.run_at_once(1, NODE_OPTIONS=f'--require "{preload.as_posix()}"', **refusals)[0]

    def assert_all_ran(self, runs: typing.List[typing.Tuple[int, str, str]]) -> None:
        self.assertEqual([code for code, *_ in runs], [SCRIPT_RAN] * len(runs), runs)
        self.assertEqual([entry.name for entry in self.cache.iterdir()], [self.tag], "one copy stays, and nothing else")

    def assert_gave_up_on(self, folder: pathlib.Path, run: typing.Tuple[int, str, str]) -> None:
        code, _, errors = run
        self.assertEqual(code, 2, errors)
        self.assertEqual(len(errors.strip().splitlines()), 1, errors)
        self.assertIn(str(folder), errors)

    def test_runs_that_start_at_once_with_no_download_yet_all_work(self) -> None:
        self.publish()
        self.assert_all_ran(self.run_at_once())

    def test_a_download_left_half_made_is_replaced_also_by_several_runs_at_once(self) -> None:
        self.publish()
        write(self.cache / self.tag / ".git" / "HEAD", "ref: refs/heads/main\n")
        self.assert_all_ran(self.run_at_once())

    def test_a_download_that_cannot_be_put_in_place_for_a_moment_is_tried_again(self) -> None:
        self.publish()
        self.assert_all_ran([self.run_refused(REFUSED_RENAMES="3")])

    def test_a_download_that_can_never_be_put_in_place_stops_the_run_in_one_sentence(self) -> None:
        self.publish()
        self.assert_gave_up_on(self.cache / self.tag, self.run_refused(REFUSED_RENAMES="1000"))
        self.assertEqual(list(self.cache.iterdir()), [])

    def test_what_cannot_be_cleaned_up_stops_nothing(self) -> None:
        self.publish()
        code, _, errors = self.run_refused(REFUSED_REMOVALS="1")
        self.assertEqual(code, SCRIPT_RAN, errors)

    def test_a_cache_that_cannot_be_written_stops_the_run_in_one_sentence(self) -> None:
        self.publish()
        write(self.cache, "a file, where the folder should be")
        self.assert_gave_up_on(self.cache, self.run_at_once(1)[0])
