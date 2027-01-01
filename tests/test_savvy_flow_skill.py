"""Tests for the savvy-flow skill: published as a plugin whose root is the skill and whose `agents/` folder ships the
tiered workers and the Codex relay, with the upstream licence and attribution travelling alongside."""

from __future__ import annotations

import json
import pathlib
import re
import shutil
import subprocess
import sys
import typing
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from published_skill_checks import REPO, PublishedSkillChecks, frontmatter  # noqa: E402  pylint: disable=wrong-import-position

SKILL = "savvy-flow"
SOURCE = REPO / "skills" / SKILL
PUBLISHED = REPO / "published" / "workflow" / SKILL
MARKETPLACE = REPO / ".claude-plugin" / "marketplace.json"
CODEX_LIMITS = "--disable plugins --disable apps --disable computer_use --disable browser_use"
CODEX_RELAYS = ("savvy-codex-astra", "savvy-codex-luna", "savvy-codex-sol", "savvy-codex-terra")
WORKERS = ("savvy-careful-lean", "savvy-careful", *CODEX_RELAYS, "savvy-fable", "savvy-heavy-lean", "savvy-heavy",
           "savvy-light", "savvy-medium", "savvy-tools")
#: The tiers that run with a tool allowlist rather than every tool the parent has.
LEAN_WORKERS = ("savvy-light", "savvy-medium")
#: The costly tiers without the session's connected tools: they keep skills and the web.
LEAN_TWINS = ("savvy-careful-lean", "savvy-heavy-lean")
#: The relays that run Codex: lean too, and they edit no project file themselves.
RELAY_WORKERS = CODEX_RELAYS
#: Not a worker: the agents panel starts it on a report, so it has no step count, no edit and a verdict to give.
TESTER = "savvy-tester"
#: The MIT licence asks for its copyright and permission notice to stay with every copy.
COPYRIGHT = "Copyright (c) 2026 johnnyvizz"
PERMISSION = "The above copyright notice and this permission notice shall be included in all"
ATTRIBUTION = "Originally by johnnyvizz (github.com/johnnyvizz/claude-kit), MIT; imported from main on 2026-10-11."
#: The host app's MCP servers for its task list and turn summary, and for separate sessions: a worker reports to the
#: orchestrator, so it gets neither.
HOST_ORCHESTRATION_SERVERS = {"mcp__ccd_turn", "mcp__ccd_session"}
#: The agents panel's manifest, whose `theme` option the chat themes follow.
PANEL_MANIFEST = REPO / "skills" / "savvy-progress" / ".claude-plugin" / "plugin.json"
#: The panel's `theme` values that name no chat theme of their own.
PANEL_NON_THEMES = {"auto", "classic"}
#: The chat themes, out of the skill's core: one section per month, read a section or a row at a time.
THEMES = pathlib.Path("references") / "themes.md"
#: How a flow works from the project's backlog, out of the core: most flows have no register and never read it.
BACKLOG = pathlib.Path("references") / "backlog.md"
#: How a long flow is ordered, out of the core: a small plan is one round and never reads it.
ROUNDS = pathlib.Path("references") / "rounds.md"
MAX_ROUNDS_BYTES = 4_500
#: Which tasks get a tester and how its brief is written, out of the core: most tasks have none.
TESTING = pathlib.Path("references") / "tester.md"
MAX_TESTING_CHARS = 4_120
#: The tester's rules are read again at each of its steps, and it follows what is written: few words, no repeats.
MAX_TESTER_WORDS = 460
#: The size SKILL.md has reached, in bytes: it is paid at every step, so a new subject goes in a reference, not in the core.
MAX_SKILL_BYTES = 57_200
MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November",
          "December")
#: A feast that moves with Easter names no month in its window: the months the panel's calendar can put it in
#: (Carnival, 58 to 47 days before Easter; the Easter holidays, 3 days before to 2 after; Easter and its Monday).
MOVABLE_FEASTS = {"carnival": ("January", "February", "March"), "easter-holidays": ("March", "April"),
                  "easter": ("March", "April")}
#: A window from a day of one month to a day, or the end, of another: `March 1 – May 31`, `the end of February`.
MONTH_SPAN = re.compile(r"({0}) \d+ – (?:({0}) \d+|the end of ({0}))".format("|".join(MONTHS)))


def _read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def _flat(text: str) -> str:
    """The text with every run of whitespace as one space, so a rule reads the same however its lines wrap."""
    return " ".join(text.split())


def _months_of(theme: str, window: str) -> typing.Tuple[str, ...]:
    """The months a theme's window can reach, read off the window as the table words it."""
    if theme in MOVABLE_FEASTS:
        return MOVABLE_FEASTS[theme]
    span = MONTH_SPAN.search(window)
    if span is None:
        return tuple(month for month in MONTHS if month in window)
    first, last = MONTHS.index(span.group(1)), MONTHS.index(span.group(2) or span.group(3))
    return tuple(MONTHS[(first + step) % 12] for step in range((last - first) % 12 + 1))


def _theme_sections(text: str) -> typing.Dict[str, typing.Dict[str, str]]:
    """Each month's section of the themes file: its rows by theme id."""
    sections: typing.Dict[str, typing.Dict[str, str]] = {}
    month = ""
    for line in text.splitlines():
        if line.startswith("## "):
            month = line.removeprefix("## ").strip()
            sections[month] = {}
        elif month and line.startswith("| `"):
            sections[month][line.split("`")[1]] = line
    return sections


def _flow_list(value: str) -> typing.Set[str]:
    """The items of a one-line YAML flow sequence such as ``[a, b]``."""
    return {item.strip() for item in value.strip().removeprefix("[").removesuffix("]").split(",") if item.strip()}


class TestSavvyFlowSkill(PublishedSkillChecks, unittest.TestCase):
    SKILL = SKILL


@unittest.skipUnless(shutil.which("node"), "node is not installed")
class TestCodexStatusScript(unittest.TestCase):
    def test_node_suite_passes(self) -> None:
        for script in ("scripts/codex-status.test.mjs", "codex/scripts/flow-status.test.mjs"):
            with self.subTest(script=script):
                result = subprocess.run(
                    ["node", "--test", "--test-isolation=none", str(SOURCE / script)], cwd=REPO,
                    capture_output=True, text=True, encoding="utf-8", check=False, timeout=30,
                )
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


class TestCodexVersion(unittest.TestCase):
    """What Codex installs: its own orchestrator and worker rules, and nothing that only Claude Code can run."""

    PACKAGE = REPO / "codex" / SKILL / "skills" / SKILL

    def setUp(self) -> None:
        self.files = {path.relative_to(self.PACKAGE).as_posix() for path in self.PACKAGE.rglob("*") if path.is_file()}
        self.skill = _flat(_read(self.PACKAGE / "SKILL.md"))

    def test_it_ships_its_own_files_and_the_licence_never_the_claude_agents(self) -> None:
        self.assertLessEqual({"SKILL.md", "LICENSE", "references/worker.md", "scripts/flow-status.mjs"}, self.files)
        self.assertFalse([name for name in self.files if name.startswith("agents/") or "savvy-progress" in name])

    def test_every_file_it_names_is_shipped(self) -> None:
        named = set(re.findall(r"<skill>/([\w./-]+\.\w+)", self.skill))
        self.assertTrue(named, "control: the skill names files of its own")
        self.assertLessEqual(named, self.files)

    def test_it_asks_for_no_tool_or_model_only_claude_code_has(self) -> None:
        for text in (self.skill, _flat(_read(self.PACKAGE / "references" / "worker.md"))):
            self.assertIsNone(re.search(r"mcp__|subagent_type|SendMessage|Opus|Sonnet|Haiku|Fable|\.claude/", text))

    def test_its_review_checks_what_the_claude_code_version_checks(self) -> None:
        claude = _read(PUBLISHED / "references" / "codex-review.md")
        start, end = claude.index("Read the change, then"), claude.index("Fill the answer like this:")
        self.assertIn(claude[start:end], _read(self.PACKAGE / "references" / "review.md"))
        self.assertIn("<skill>/references/review.md", self.skill)

    def test_it_runs_only_on_request_and_pins_every_worker(self) -> None:
        description = frontmatter(_read(self.PACKAGE / "SKILL.md"))["description"]
        self.assertIn("never on your own initiative", description)
        self.assertIn("it holds for the later work of the session too, until the user stops it", description)
        self.assertIn("If the user never asked for savvy flow by name in this session, close this file", self.skill)
        self.assertIn("always pass both", self.skill)
        self.assertIn("each launch on the user's explicit yes", self.skill)
        self.assertIn("Never launch `agy`".lower(), self.skill.lower())


class TestWorkers(unittest.TestCase):
    """The workers ship in the plugin's `agents/` folder, as the source has them."""

    def test_the_workers_are_published_as_the_source(self) -> None:
        expected = sorted(f"{name}.md" for name in (*WORKERS, TESTER))
        self.assertEqual(sorted(path.name for path in (SOURCE / "agents").glob("*.md")), expected)
        self.assertEqual(sorted(path.name for path in (PUBLISHED / "agents").glob("*.md")), expected, "publish the skill")
        for name in expected:
            self.assertEqual(_read(PUBLISHED / "agents" / name), _read(SOURCE / "agents" / name), name)

    def test_each_worker_is_named_by_its_file_and_runs_on_a_model(self) -> None:
        for name in WORKERS:
            with self.subTest(worker=name):
                fields = frontmatter(_read(PUBLISHED / "agents" / f"{name}.md"))
                self.assertEqual(fields.get("name"), name)
                self.assertTrue(fields.get("model"), "a worker names its model")
                self.assertTrue(fields.get("description"))

    def test_each_worker_is_denied_the_host_task_list_and_session_tools(self) -> None:
        for name in WORKERS:
            with self.subTest(worker=name):
                fields = frontmatter(_read(PUBLISHED / "agents" / f"{name}.md"))
                self.assertEqual(_flow_list(fields.get("disallowedTools", "")), HOST_ORCHESTRATION_SERVERS)

    def test_the_lean_workers_keep_files_shell_and_progress_and_nothing_else(self) -> None:
        # Light and Medium start without the listing of every tool and skill, which is most of a fresh worker's
        # context; they keep what their tasks use and the step tool the agents panel reads.
        for name in LEAN_WORKERS:
            with self.subTest(worker=name):
                tools = _flow_list(frontmatter(_read(PUBLISHED / "agents" / f"{name}.md")).get("tools", ""))
                self.assertTrue({"Read", "Edit", "Write", "Bash", "ToolSearch", "mcp__savvy-progress"} <= tools)
                self.assertFalse({"Skill", "Agent"} & tools, "a lean worker loads no skill and spawns no agent")
        for name in set(WORKERS) - set(LEAN_WORKERS) - set(LEAN_TWINS) - set(RELAY_WORKERS):
            with self.subTest(worker=name):
                self.assertNotIn("tools", frontmatter(_read(PUBLISHED / "agents" / f"{name}.md")))

    def test_a_lean_twin_is_its_tier_without_the_connected_tools(self) -> None:
        # The names of a session's connected tools were most of a fresh worker's context, and few tasks use one. The
        # work must not get worse: the model, the effort, the skills and every rule stay those of the full worker.
        for name in LEAN_TWINS:
            with self.subTest(worker=name):
                lean = _read(PUBLISHED / "agents" / f"{name}.md")
                full = _read(PUBLISHED / "agents" / f"{name.removesuffix('-lean')}.md")
                fields, full_fields = frontmatter(lean), frontmatter(full)
                tools = _flow_list(fields.get("tools", ""))
                self.assertTrue({"Read", "Edit", "Write", "Bash", "PowerShell", "Skill", "WebFetch", "WebSearch", "TaskStop",
                                 "ToolSearch", "mcp__savvy-progress"} <= tools)
                self.assertEqual({t for t in tools if t.startswith("mcp__")}, {"mcp__savvy-progress"})
                self.assertNotIn("Agent", tools)
                for key in ("model", "effort"):
                    self.assertEqual(fields.get(key), full_fields.get(key))
                rules = [line for line in full.splitlines() if line.startswith("- ")]
                self.assertEqual([rule for rule in rules if rule not in lean], [], "every rule of the full worker holds")
        body = _flat(_read(PUBLISHED / "SKILL.md"))
        self.assertIn("The full ones are for a brief that needs a connected tool, and for doubt.", body)

    def test_the_codex_relays_run_codex_and_edit_nothing_themselves(self) -> None:
        for name in CODEX_RELAYS:
            with self.subTest(relay=name):
                self._check_relay(name)

    def _check_relay(self, name: str) -> None:
        fields = frontmatter(_read(PUBLISHED / "agents" / f"{name}.md"))
        tools = _flow_list(fields.get("tools", ""))
        self.assertEqual(fields.get("model"), "sonnet", "the relay is cheap: the work is Codex's")
        self.assertTrue({"Read", "Bash", "ToolSearch", "mcp__savvy-progress"} <= tools)
        self.assertFalse({"Edit", "Skill", "Agent"} & tools, "the relay never edits project files or spawns agents")
        body = _flat(_read(PUBLISHED / "agents" / f"{name}.md"))
        family = name.removeprefix("savvy-codex-")
        self.assertIn(f"whose `slug` ends with `-{family}`", body, "the relay picks the newest model of its family")
        self.assertIn("`codex login status`", body)
        self.assertIn("Never `danger-full-access`", body)
        self.assertIn("`-s read-only`", body)
        self.assertIn(f"`codex exec {CODEX_LIMITS} --json --skip-git-repo-check resume <session id> -o <last.md> - < <prompt> 2> <stderr> | node <root>/scripts/codex-status.mjs <new name> <resolved slug> > <log>`", body)
        self.assertIn("`codexStatus: <name>`", body, "the relay declares its status file to the agents panel")

    def test_codex_never_reaches_the_users_desktop_or_accounts(self) -> None:
        # A Codex worker that wanted to look at a drawing went for the user's open browser window.
        for name in CODEX_RELAYS:
            with self.subTest(relay=name):
                body = _flat(_read(PUBLISHED / "agents" / f"{name}.md"))
                runs = re.findall(r"`codex exec (?=--)[^`]*<[^`]*`", body)
                self.assertEqual(len(runs), 4, "a task, a critical review, a plain review and a resume")
                for run in runs:
                    self.assertTrue(run.startswith(f"`codex exec {CODEX_LIMITS} "), run)
                self.assertIn("Never use the user's desktop, open windows or browser", body)

    def test_a_relay_never_gives_codex_s_own_review_a_prompt(self) -> None:
        # The CLI refuses `review --uncommitted`, `--base` or `--commit` beside a prompt: such a review never started.
        for name in CODEX_RELAYS:
            with self.subTest(relay=name):
                body = _flat(_read(PUBLISHED / "agents" / f"{name}.md"))
                self.assertIn("review --uncommitted < /dev/null 2> <stderr> |", body)
                self.assertIn("These flags take NO instructions", body)
                self.assertNotIn("with review instructions", body)

    def test_a_relay_reviews_a_diff_read_only_with_the_shipped_prompt_and_schema(self) -> None:
        for name in CODEX_RELAYS:
            with self.subTest(relay=name):
                body = _flat(_read(PUBLISHED / "agents" / f"{name}.md"))
                self.assertIn("-s read-only --output-schema <root>/references/codex-review.schema.json", body)
                for shipped in re.findall(r"<root>/([\w./-]+\.\w+)", body):
                    self.assertTrue((PUBLISHED / shipped).is_file(), shipped)

    def test_the_review_schema_is_strict_and_the_prompt_explains_every_field(self) -> None:
        # Codex's structured output refuses an object that leaves a property optional or allows unknown ones.
        schema = json.loads(_read(PUBLISHED / "references" / "codex-review.schema.json"))
        finding = schema["properties"]["findings"]["items"]
        for node in (schema, finding):
            self.assertIs(node["additionalProperties"], False)
            self.assertEqual(sorted(node["required"]), sorted(node["properties"]))
        prompt = _read(PUBLISHED / "references" / "codex-review.md").split("\n---\n")[1]
        self.assertEqual(set(re.findall(r"{{(\w+)}}", prompt)), {"TARGET", "INTENT", "FOCUS"})
        for field in (*schema["properties"], *(set(finding["properties"]) - {"severity", "title"})):
            self.assertIn(f"`{field}`", prompt)

    def test_a_relay_never_does_the_task_itself(self) -> None:
        # A relay judged a dictated edit too small for Codex, made it in its own shell and spent the session's quota.
        for name in CODEX_RELAYS:
            with self.subTest(relay=name):
                body = _flat(_read(PUBLISHED / "agents" / f"{name}.md"))
                self.assertIn("You never do the task yourself, however small: no Codex run means no result", body)

    def test_a_relay_falls_back_on_a_capacity_error_only_when_the_brief_allows_it(self) -> None:
        # A relay retried a 503 identically and stopped; the orchestrator then had to pick another model by hand.
        for name in CODEX_RELAYS:
            with self.subTest(relay=name):
                body = _flat(_read(PUBLISHED / "agents" / f"{name}.md"))
                self.assertIn("when the brief allows a fallback model, run the task again on the next model of your "
                              "family", body)
                self.assertIn("return at once with the error, never after a second identical attempt", body)
        self.assertIn("A brief may allow a same-family fallback model", _flat(_read(PUBLISHED / "SKILL.md")))

    def test_every_worker_closes_its_step_count_before_reporting(self) -> None:
        # The report itself is rarely reported as a step: without a closing call a finished worker stays at 5/7.
        for name in WORKERS:
            with self.subTest(worker=name):
                body = _flat(_read(PUBLISHED / "agents" / f"{name}.md"))
                self.assertIn("Before your final report, make one last call with `done` equal to `total`", body)

    def test_every_worker_says_how_many_steps_it_skipped_instead_of_counting_them_done(self) -> None:
        # A closed count alone reads 6/6 for a worker that skipped a step as for one that did them all.
        for name in WORKERS:
            with self.subTest(worker=name):
                body = _flat(_read(PUBLISHED / "agents" / f"{name}.md"))
                self.assertIn("if you left planned steps undone, `skipped` set to how many (a step merged into another "
                              "is done, not skipped)", body)
                self.assertIn("Name the skipped steps in your report.", body)
                self.assertNotIn("whatever steps you merged or skipped", body)

    def test_every_worker_reports_each_step_as_it_starts_and_before_each_long_command(self) -> None:
        # A worker that reports only as a step finishes is silent for the whole of a long step: its row stayed at 0/7
        # through twenty minutes of timed runs, and the user took it for a stuck agent.
        for name in WORKERS:
            with self.subTest(worker=name):
                body = _flat(_read(PUBLISHED / "agents" / f"{name}.md"))
                self.assertIn("call it again at the start of each step", body)
                self.assertIn("and before any command you expect to run longer than a minute, its `note` naming that "
                              "command", body)
                self.assertNotIn("never \"working\", as each step finishes", body)

    def test_every_worker_leaves_the_advisor_to_a_brief_that_asks_for_it(self) -> None:
        # Some setups give every agent a second model to consult. It was a fifth of the Careful runs' cost, and denying the
        # tool in the definition does not take it away.
        for name in WORKERS:
            with self.subTest(worker=name):
                body = _flat(_read(PUBLISHED / "agents" / f"{name}.md"))
                self.assertIn("If an `advisor` tool is among your tools, do not call it unless the brief asks for it", body)

    def test_every_worker_leaves_no_background_command_running_after_its_report(self) -> None:
        # The host moves a long foreground command to the background, and a polling loop with it; both outlive the
        # report, and the host keeps a worker that owns live background work listed as waiting, not finished.
        for name in WORKERS:
            with self.subTest(worker=name):
                body = _flat(_read(PUBLISHED / "agents" / f"{name}.md"))
                self.assertIn("is moved to the background by the host and keeps running", body)
                self.assertIn("`run_in_background: true`", body)
                self.assertIn("Never wait with an unbounded polling loop", body)
                self.assertIn("stop every background command you started that is still running (`TaskStop`", body)
        for name in (*LEAN_WORKERS, *RELAY_WORKERS):
            with self.subTest(worker=name):
                tools = _flow_list(frontmatter(_read(PUBLISHED / "agents" / f"{name}.md")).get("tools", ""))
                self.assertIn("TaskStop", tools, "a lean worker stops its own background commands")

    def test_the_orchestrator_neither_repeats_the_step_rule_nor_accepts_leftover_background_work(self) -> None:
        body = _flat(_read(PUBLISHED / "SKILL.md"))
        self.assertIn("a brief does not repeat the step rule", body)
        self.assertIn("is waiting on its own background work", body)

    def test_the_plugin_root_brings_the_agents_with_it(self) -> None:
        # Claude Code finds `agents/` at the plugin root (savvy-flow:savvy-careful and so on) under the default
        # entry; declaring them too would register each worker twice, and an own manifest would conflict with it.
        [entry] = [plugin for plugin in json.loads(_read(MARKETPLACE))["plugins"] if plugin["name"] == SKILL]
        self.assertEqual(entry["skills"], ["./"])
        self.assertIs(entry["strict"], False)
        self.assertNotIn("agents", entry)
        self.assertFalse((PUBLISHED / ".claude-plugin").exists())


class TestTester(unittest.TestCase):
    """The tester tries a task it was told nothing about; the panel reads its verdict and its line for each piece."""

    def setUp(self) -> None:
        self.definition = _read(SOURCE / "agents" / f"{TESTER}.md")
        self.fields = frontmatter(self.definition)
        self.body = _flat(self.definition)
        self.rules = _flat(_read(SOURCE / TESTING))
        self.skill = _flat(_read(SOURCE / "SKILL.md"))

    def test_it_runs_as_medium_and_can_only_read_and_run(self) -> None:
        medium = frontmatter(_read(SOURCE / "agents" / "savvy-medium.md"))
        self.assertEqual(self.fields.get("name"), TESTER)
        for key in ("model", "effort", "disallowedTools"):
            self.assertEqual(self.fields.get(key), medium.get(key), key)
        self.assertEqual(_flow_list(self.fields.get("tools", "")), {"Read", "Bash", "Grep", "Glob", "TaskStop"})

    def test_it_opens_with_a_verdict_and_lists_every_piece(self) -> None:
        self.assertIn("with nothing before its first line: 1. `VERDICT: PASS` or `VERDICT: FAIL`", self.body)
        self.assertIn("one line for each, all of them: `name PASS` or `name FAIL`", self.body)

    def test_only_what_is_wrong_in_use_fails_the_work(self) -> None:
        self.assertIn("Only high fails the work: medium and low are listed, and pass.", self.body)
        self.assertIn("What you doubt goes under `Doubts`, with the reason, and does not fail it.", self.body)

    def test_it_looks_for_no_answer_and_changes_nothing(self) -> None:
        self.assertIn("No reports, plans, answer keys, git history or other rounds", self.body)
        self.assertIn("Change nothing in the project.", self.body)

    def test_the_orchestrator_is_pointed_at_the_rules_and_the_field(self) -> None:
        self.assertIn(f"`{TESTER}`", self.skill)
        self.assertIn("read `references/tester.md` once, when planning", self.skill)
        self.assertIn("`tester`, only if the schema offers it: the path of the task's test brief", self.skill)

    def test_the_brief_is_written_from_the_request_and_never_names_the_key(self) -> None:
        self.assertIn("never from the plan or the solution", self.rules)
        self.assertIn("The test brief names the folder and its pieces, never the key.", self.rules)
        self.assertIn("`p04 fault` or `p13 good`", self.rules)

    def test_without_the_panel_s_field_the_orchestrator_starts_it(self) -> None:
        self.assertIn(f"its schema offers no `tester`, start `{TESTER}` yourself before you accept", self.rules)

    def test_a_task_not_passed_is_closed_by_a_ruling(self) -> None:
        ruling = self.rules.split("## The ruling", 1)[1].split("## ", 1)[0]
        for outcome in ("redone", "kept", "waits", "approved"):
            self.assertIn(f"- `{outcome}`: ", ruling)
        self.assertIn("only with a proof, in `why`, that the tester is wrong", ruling)
        self.assertIn("not passed: rule on it, never a fourth round of the same", self.rules)

    def test_the_rules_stay_short(self) -> None:
        self.assertLess(len(self.definition.split("---\n", 2)[2].split()), MAX_TESTER_WORDS)
        self.assertLess(len(_read(SOURCE / TESTING)), MAX_TESTING_CHARS)


class TestSkill(unittest.TestCase):
    def test_the_skill_runs_only_when_asked_for(self) -> None:
        # Claude may invoke it, but only when the user asks for it: the description says so, and the
        # frontmatter no longer blocks model invocation (a blocked skill made the user retype every task).
        fields = frontmatter(_read(PUBLISHED / "SKILL.md"))
        self.assertNotIn("disable-model-invocation", fields)
        self.assertIn("never on your own initiative", fields.get("description", ""))
        self.assertIn("it holds for the later work of the session too, until the user stops it", fields.get("description", ""))
        self.assertEqual(fields.get("argument-hint"), "<task description>")

    def test_one_request_holds_until_the_user_stops_it(self) -> None:
        text = _flat(_read(PUBLISHED / "SKILL.md"))
        self.assertIn("each later piece of work opens a flow of its own, unasked, until the user says to stop", text)
        self.assertIn("before the work's first command, and say it is on only after the answer", text)
        self.assertIn("No flow for a quick question", text)

    def test_the_skill_names_every_worker_it_delegates_to(self) -> None:
        text = _read(PUBLISHED / "SKILL.md")
        for name in WORKERS:
            self.assertIn(f"`{name}`", text)


class TestModels(unittest.TestCase):
    """Workers run at their tier's model: an agent with no model of its own inherits the session's, the orchestrator's."""

    def setUp(self) -> None:
        self.text = _flat(_read(PUBLISHED / "SKILL.md"))

    def test_every_agent_call_runs_a_savvy_type_never_one_that_inherits(self) -> None:
        self.assertIn("**Every Agent call you make runs a savvy worker type.**", self.text)
        self.assertIn("Never `fork`; never `general-purpose`.", self.text)
        self.assertIn("Use an Explore subagent only for wide searches, with `model` set to `haiku` or `sonnet`", self.text)

    def test_the_model_rule_comes_before_the_flow_and_the_themes_after_it(self) -> None:
        self.assertLess(self.text.index("## Models: every worker runs at its tier's model"), self.text.index("## 1. Understand"))
        self.assertGreater(self.text.index("## Themes"), self.text.index("## 6. Close"))

    def test_fable_runs_only_with_the_user_s_yes_and_a_reason(self) -> None:
        self.assertIn("**`savvy-fable` and `savvy-codex-astra` are for plans only**", self.text)
        self.assertIn("**Each launch, and each resume, runs on the user's explicit yes**, whatever model you are", self.text)
        self.assertIn("why Fable rather than Heavy", self.text)
        self.assertIn("record their words with the `decide` tool (`tier: \"fable\"` or `\"astra\"`;", self.text)
        self.assertIn("goes to Heavy, or Sol for Codex, unless the user explicitly asks for Fable",
                      self.text)
        self.assertIn("**Spend**: split every piece by kind of work", self.text)
        self.assertIn("One fresh worker per step, never one worker resumed for hours", self.text)

    def test_the_orchestrator_is_the_session_s_model_never_another(self) -> None:
        self.assertIn("**You are the session's model.** The orchestrator runs on the model and effort the user selected "
                      "for the session", self.text)
        self.assertIn("Never switch the session's model or effort, and never propose another.", self.text)
        self.assertNotIn("reference setup", self.text)
        self.assertNotIn("Fable is the reference", _flat(_read(PUBLISHED / "README.md")))

    def test_a_general_instruction_on_model_or_effort_covers_every_task_it_describes(self) -> None:
        self.assertIn("A general instruction (every agent on one model, every review at one effort) covers every task it "
                      "describes", self.text)
        self.assertIn("it holds until they change it: never ask again task by task", self.text)
        self.assertIn("Setting Fable this way is the yes its rule asks for.", self.text)
        self.assertIn("settles that task only, unless they set Fable themselves for more (next rule)", self.text)

    def test_a_model_or_effort_the_user_sets_reaches_the_call_the_plan_and_the_bar(self) -> None:
        self.assertIn("**A model or an effort the user sets wins over the tier's.**", self.text)
        self.assertIn("Pass it as `model` / `effort` in each such task's Agent call", self.text)
        self.assertIn("declare it in the bar (the task's `effort`, `model`), never in the title", self.text)
        self.assertIn("A worker already running keeps what it started with", self.text)
        self.assertIn("A Codex task takes it in its brief", self.text)
        self.assertIn("plus `effort`, `model` and `agent` where section \"Models\" says so, and `check`, all repeated every time", self.text)

    def test_a_code_task_carries_the_check_its_report_waits_for(self) -> None:
        self.assertIn("`check`: on a task that changes code, the one command that proves it", self.text)
        self.assertIn("sends the worker's report back until it has passed after the last change", self.text)
        # A command that could not pass even on the untouched code sent a correct report back twice.
        self.assertIn("One that has not passed yet in this flow you first run yourself on the unchanged tree", self.text)
        self.assertIn("Leave it out when no command proves the task", self.text)
        self.assertIn("one not verified is a defect, unless the report explains it", self.text)

    def test_an_agent_the_project_requires_is_a_task_of_the_plan_and_of_the_bar(self) -> None:
        self.assertIn("**An agent the project requires** (its own reviewer, its auditor) runs as that type", self.text)
        self.assertIn('declared in the bar with `tier: "other"`, `agent` (its type) and its `model` and `effort`', self.text)

    def test_legwork_and_late_requests_get_a_tier(self) -> None:
        self.assertIn("**Legwork has a tier too**", self.text)
        self.assertIn("never sent to a generic agent", self.text)

    def test_codex_is_optional_marked_in_the_plan_and_reviewed(self) -> None:
        self.assertIn("one shell call at the start, `codex login status; codex --version;", self.text)
        self.assertIn("`codex update` runs on their yes, never while a Codex job runs on the machine", self.text)
        self.assertIn("A Codex task is marked as such in the plan you present before it is delegated, with its intensity.", self.text)
        self.assertIn("Its work gets the same adversarial review as any other tier.", self.text)

    def test_the_unused_connected_tools_are_proposed_once_and_blocked_on_a_yes(self) -> None:
        # The names of tools nobody calls are read again at every turn. Only the person says whether they go, and only here.
        self.assertIn("scripts/unused-tools.mjs", self.text)
        self.assertIn("read `references/unused-tools.md`: its question joins the batch below", self.text)
        rules = _flat(_read(PUBLISHED / "references" / "unused-tools.md"))
        self.assertIn("Only the user's answer to this question allows `block`", rules)
        self.assertIn("in this project only", rules)
        self.assertIn("Never use a switch that turns a connector off for the whole account", rules)
        self.assertTrue((PUBLISHED / "scripts" / "unused-tools.mjs").is_file())

    def test_the_flow_never_launches_the_antigravity_cli(self) -> None:
        self.assertIn("**No Antigravity CLI.** Never launch `agy` from this flow", self.text)
        self.assertNotIn("agy -p", self.text)
        self.assertNotIn("savvy-gemini", self.text)
        self.assertNotIn("savvy-agy", self.text)
        self.assertFalse(list((PUBLISHED / "agents").glob("savvy-gemini-*.md")))
        self.assertFalse(list((PUBLISHED / "agents").glob("savvy-agy-*.md")))

    def test_a_second_opinion_comes_from_another_family(self) -> None:
        self.assertIn("take it from another family: Codex Sol, when it is available.", self.text)

    def test_a_balanced_plan_gives_every_signed_in_family_its_share_tier_for_tier(self) -> None:
        routing = _flat(_read(PUBLISHED / "references" / "routing.md"))
        self.assertIn("## Balancing the families", routing)
        self.assertIn("Light ↔ Codex Luna; Medium ↔ Codex Terra; Careful ↔ Codex Sol", routing)
        self.assertIn("U means unmeasured, not weaker.", routing)
        self.assertIn("the families' weekly projections at reset come out close to one another", routing)
        self.assertIn("a window marked `stale: true` is an old reading", routing)
        self.assertIn("every signed-in family takes its share", self.text)

    def test_codex_gets_the_claude_skills_it_needs_by_path(self) -> None:
        self.assertIn("**Codex does not load Claude Code's skills or `CLAUDE.md`.**", self.text)
        self.assertIn("reaches it only when the brief names its `SKILL.md` by absolute path", self.text)


class TestQualitySkills(unittest.TestCase):
    """Skills that set a bar for code, when the session has any, reach every piece that writes code; with none, the
    flow is unchanged. Naming domain skills in a brief was not enough: workers on lean tiers loaded none."""

    def setUp(self) -> None:
        self.text = _flat(_read(PUBLISHED / "SKILL.md"))

    def test_the_rule_is_generic_and_does_nothing_without_such_skills(self) -> None:
        self.assertIn("## Quality skills", _read(PUBLISHED / "SKILL.md"))
        self.assertIn("recognise them by their descriptions, never assume one", self.text)
        self.assertIn("**With none installed, this section does nothing**", self.text)

    def test_they_are_picked_when_planning_by_their_listed_names(self) -> None:
        self.assertIn("**Find them when planning** (section 1)", self.text)
        self.assertIn("Write each name exactly as the listing shows it (`plugin:skill` for a plugin's)", self.text)
        self.assertIn("the **quality skills** it must load, when the session has any", self.text)

    def test_every_code_brief_requires_them_each_at_its_moment(self) -> None:
        self.assertIn("**Every brief that writes or changes code requires them** (section 4), each at its moment: the "
                      "design review before the first edit", self.text)
        self.assertIn("the diff review and the verification gates before the report", self.text)
        self.assertIn("A brief that writes or changes code also requires the quality skills", self.text)

    def test_code_leaves_the_lean_tiers_except_for_dictated_mechanical_edits(self) -> None:
        self.assertIn("**Code goes to a tier that can load them.**", self.text)
        self.assertIn("goes to Careful or above, or to a Codex relay from Terra up with each "
                      "skill's `SKILL.md` by absolute path", self.text)
        self.assertIn("the purely mechanical edit whose every line the brief dictates", self.text)
        self.assertIn("A code task cut below Careful goes to Terra with the paths, or waits", self.text)
        self.assertIn("The floor wins over every other pick of a tier: the budget's cuts", self.text)

    def test_review_checks_them_and_the_orchestrator_applies_them_to_itself(self) -> None:
        self.assertIn("the quality skills it required against the ones the report says were loaded", self.text)
        self.assertIn("**They hold for you too.** Before each commit you make, run the diff review on the staged diff",
                      self.text)
        self.assertIn("follows the architecture-documents skill when one is installed", self.text)

    def test_the_workers_that_load_skills_report_the_ones_they_loaded(self) -> None:
        for name in set(WORKERS) - set(LEAN_WORKERS) - set(RELAY_WORKERS):
            with self.subTest(worker=name):
                body = _flat(_read(PUBLISHED / "agents" / f"{name}.md"))
                self.assertIn("Load each skill the brief names before the step it names", body)
                self.assertIn("name the skills you loaded in your report's Result line", body)


class TestHostTools(unittest.TestCase):
    """A host's own task list, turn summary and sessions run alongside the flow, never in place of it."""

    def setUp(self) -> None:
        self.text = _flat(_read(PUBLISHED / "SKILL.md"))

    def test_the_host_task_list_holds_the_tiered_plan_and_the_progress_bar_stays(self) -> None:
        self.assertIn("**The host's task list holds the plan.** Its steps are the worker tasks, in plan order, each led "
                      "by its tier", self.text)
        self.assertIn("a step is done when its task is accepted in review (section 5), not when the worker returns",
                      self.text)
        self.assertIn("The progress bar stays current as well.", self.text)

    def test_workers_are_never_moved_to_a_separate_session(self) -> None:
        self.assertIn("**Workers are always Agent tool calls.** Never move a worker task to a separate session",
                      self.text)

    def test_a_turn_summary_does_not_close_the_flow(self) -> None:
        self.assertIn("**A turn summary closes a turn, not the flow.**", self.text)
        self.assertIn("Section 6 runs once, after the last task is accepted.", self.text)

    def test_the_budget_is_reported_in_local_time_to_the_minute_never_as_utc(self) -> None:
        self.assertIn("**Report the budget in the user's local time, to the minute.**", self.text)
        self.assertIn("one compact line per window of each family you report (5-hour and weekly)", self.text)
        self.assertIn("with the day when it is not today, and the time of the reading", self.text)
        self.assertIn("are UTC (`...Z`): read the machine's local time and offset first", self.text)
        self.assertIn("never present a UTC time as local", self.text)
        self.assertLess(self.text.index("## 4. Delegate"), self.text.index("**Report the budget in the user's local"))


class TestPlanningAndBudget(unittest.TestCase):
    """Rules drawn from real runs: work waited on a capped family, followed the listed order, was checked on the
    orchestrator's own model, met constraints a preflight would have found, and was held for a reset nobody asked
    to wait for."""

    def setUp(self) -> None:
        self.text = _flat(_read(PUBLISHED / "SKILL.md"))

    def test_ready_tasks_move_to_an_allowed_family_with_headroom_before_tiers_are_cut(self) -> None:
        self.assertIn("at every read, list the open tasks with no unmet dependency", self.text)
        self.assertIn("move those tasks there first, at the floor the quality skills allow", self.text)
        self.assertIn("No allowed family with headroom stays idle while such tasks wait.", self.text)
        self.assertIn("first move the ready tasks to an allowed family with headroom (section 4), then cut a tier",
                      self.text)
        self.assertNotIn("move work to the other family only while", self.text)

    def test_a_signed_in_codex_not_yet_allowed_is_asked_about_once_at_the_start(self) -> None:
        self.assertIn("Move code there only while Codex is **allowed** for this work", self.text)
        self.assertIn("**Ask once, at the start, in one batch**", self.text)
        self.assertIn("never hold work later to ask them", self.text)
        self.assertNotIn("offer the Codex tier for self-contained tasks", self.text)

    def test_dependencies_come_from_real_inputs_never_from_the_listed_order(self) -> None:
        self.assertIn("The order in which the user listed the steps is not by itself a dependency", self.text)
        self.assertIn("which steps run ahead of the listed order and why", self.text)
        self.assertIn("independent tasks of different topics run in parallel", self.text)
        self.assertNotIn("start parallel workers only for tasks that are independent and long", self.text)

    def test_every_check_goes_to_a_worker_with_its_evidence_in_the_report(self) -> None:
        self.assertIn("each check is a required verification whose evidence the report carries", self.text)
        self.assertIn("goes back to a cheap worker (Light or Medium) as a targeted check, not to your own tools",
                      self.text)
        self.assertIn("its log saved to a file and only the exit code, totals and failures read", self.text)
        self.assertNotIn("Re-run the verification yourself when it is cheap", self.text)

    def test_a_recipe_is_preflighted_before_its_brief_is_launched(self) -> None:
        self.assertIn("**Preflight a recipe before its brief.**", self.text)
        self.assertIn("the target records against the known constraints of the tool or app (required fields, states, "
                      "permissions)", self.text)
        self.assertIn("its questions go to the user first, all together", self.text)

    def test_a_5_hour_cap_follows_the_user_s_answer_and_is_never_a_silent_hold(self) -> None:
        self.assertIn("**A 5-hour cap is not a weekly risk.**", self.text)
        self.assertIn('`decide({ family, cap: "resume" | "hold", answer: "<their words>" })`', self.text)
        self.assertIn('`fiveHour` window then carries `cap: "resume" | "hold" | null`', self.text)
        self.assertIn("Hold only when the user chose `hold`.", self.text)
        self.assertNotIn("hold the costly work until the short window resets", self.text)


class TestBacklog(unittest.TestCase):
    """Where the project has a backlog, a flow starts from an entry and leaves it up to date; elsewhere nothing changes."""

    def setUp(self) -> None:
        self.text = _flat(_read(PUBLISHED / "SKILL.md"))
        self.rules = _flat(_read(PUBLISHED / BACKLOG))

    def test_the_reference_is_read_only_with_the_skill_and_a_register(self) -> None:
        self.assertIn("when the session lists a `backlog` skill and the project worked on has a register "
                      "(`docs/implementations/BACKLOG.md`, or the `docsDir` of `.claude/backlog.json`), read "
                      "`references/backlog.md` once", self.text)
        self.assertIn("Otherwise nothing is read, asked or said.", self.text)

    def test_the_panel_gets_the_entry_only_when_its_tool_offers_the_field(self) -> None:
        self.assertIn("`entry`, only if the tool's schema offers it", self.text)
        self.assertIn("Only when the `progress` tool's schema offers `entry`", self.rules)
        self.assertIn("`project` is the absolute root of the project worked on.", self.rules)

    def test_what_was_spent_is_copied_from_the_panel_s_answer_never_worked_out(self) -> None:
        self.assertIn("**Get the `spent:` line first.**", self.rules)
        self.assertIn("`Spent`: the value of the `spent:` line as given.", self.rules)
        self.assertIn("With no panel or no such line, `Spent` is not written", self.rules)

    def test_a_phase_is_done_only_when_verified(self) -> None:
        self.assertIn("the phase's row: done only when it is also verified.", self.rules)

    def test_the_last_edit_follows_the_finished_call_and_comes_before_the_report(self) -> None:
        self.assertIn("`finished: true` comes first, then the register's last edit, then the report", self.text)

    def test_the_register_is_the_orchestrator_s_alone(self) -> None:
        self.assertIn("**Workers never edit the register**", self.rules)
        self.assertIn("It is not a yes to commit or to push.", self.rules)

    def test_the_core_does_not_grow(self) -> None:
        self.assertLessEqual(len(_read(PUBLISHED / "SKILL.md").encode("utf-8")), MAX_SKILL_BYTES)


class TestRounds(unittest.TestCase):
    """Work found on the way is gathered and opened as a round, so a long flow is ordered without being limited."""

    def setUp(self) -> None:
        self.text = _flat(_read(PUBLISHED / "SKILL.md"))
        self.rules = _flat(_read(PUBLISHED / ROUNDS))

    def test_the_plan_points_at_the_reference_when_a_second_round_is_in_sight(self) -> None:
        self.assertIn("read `references/rounds.md` once", self.text)

    def test_a_finding_beyond_the_returned_task_goes_to_the_list(self) -> None:
        self.assertIn("goes to the list, not to a new task (`references/rounds.md`)", self.text)
        self.assertIn("**a line in a list, not a task**", self.rules)

    def test_the_goal_ends_the_flow_with_no_limit_and_no_question(self) -> None:
        self.assertIn("It ends the flow, not a count.", self.rules)
        self.assertIn("no limit on tasks, workers or rounds, no question to the user to go on", self.rules)

    def test_a_defect_that_blocks_a_task_under_way_does_not_wait(self) -> None:
        self.assertIn("**Exception**: a defect that blocks a task under way", self.rules)

    def test_a_round_is_checked_once(self) -> None:
        self.assertIn("never one per group of fixes", self.rules)

    def test_minor_findings_get_a_single_last_round(self) -> None:
        self.assertIn("for a single last round", self.rules)
        self.assertIn("looks only at its own changes", self.rules)

    def test_the_panel_gets_the_round_only_when_its_tool_offers_the_field(self) -> None:
        self.assertIn("`round`, only if the tool's schema offers it", self.text)
        self.assertIn("Only when the `progress` tool's schema offers `round`", self.rules)

    def test_the_flow_keeps_its_title_from_round_to_round(self) -> None:
        self.assertIn("under the same `title`", self.text)
        self.assertNotIn("the new `title`", self.text)
        self.assertIn("Keep the flow's `title` for every round", self.rules)

    def test_a_task_title_is_not_used_twice(self) -> None:
        self.assertIn("A task's title is never used twice in a flow", self.rules)

    def test_the_flow_never_finishes_with_lines_left(self) -> None:
        self.assertIn("**Never finish with lines still in the list.**", self.rules)

    def test_the_reference_stays_short(self) -> None:
        self.assertLessEqual(len(_read(PUBLISHED / ROUNDS).encode("utf-8")), MAX_ROUNDS_BYTES)


class TestThemes(unittest.TestCase):
    """The chat theme is the user's ask, else the agents panel's `theme` option, else the calendar: one setting for
    both, so chat and panel never disagree."""

    def setUp(self) -> None:
        self.text = _flat(_read(PUBLISHED / "SKILL.md"))

    def test_a_theme_the_user_asks_for_holds_for_the_session(self) -> None:
        self.assertIn("**The user asks for one** (by name, or for none) → that one for the rest of the session",
                      self.text)

    def test_the_panel_option_is_read_from_the_host_and_classic_keeps_chat_plain(self) -> None:
        self.assertIn("`claude plugin configure savvy-progress@pablolok-skills --json`: its `inputs.theme`", self.text)
        self.assertIn("`classic` means no theme in chat", self.text)
        self.assertIn("falls through to the calendar", self.text)

    def test_a_theme_set_from_the_panel_switches_chat_from_the_next_message(self) -> None:
        self.assertIn("A `/savvy-theme` run or the panel's note that the theme changed, met during the flow,", self.text)
        self.assertIn("switches chat to that theme from your next message", self.text)

    def test_the_calendar_puts_a_holiday_over_a_period_and_a_period_over_its_season(self) -> None:
        self.assertIn("A holiday wins over the period it falls in, a period over its season.", self.text)

    def test_the_themes_live_in_a_reference_read_a_month_or_a_row_at_a_time(self) -> None:
        self.assertEqual(_read(PUBLISHED / THEMES), _read(SOURCE / THEMES), "publish the skill")
        self.assertNotIn("| Theme | When |", self.text, "the table loads with every flow: it belongs in the reference")
        self.assertIn("The themes are in `references/themes.md`, one section per month", self.text)
        self.assertIn("the current month's section alone", self.text)
        self.assertIn("its row alone", self.text)

    def test_every_theme_the_panel_can_pin_has_a_chat_row(self) -> None:
        options = json.loads(_read(PANEL_MANIFEST))["userConfig"]["theme"]["options"]
        rows = {theme for section in _theme_sections(_read(PUBLISHED / THEMES)).values() for theme in section}
        self.assertEqual(rows, set(options) - PANEL_NON_THEMES)

    def test_each_month_holds_every_theme_whose_window_can_reach_it_and_no_other(self) -> None:
        sections = _theme_sections(_read(PUBLISHED / THEMES))
        self.assertEqual(tuple(sections), MONTHS)
        rows = {theme: row for section in sections.values() for theme, row in section.items()}
        for theme, row in sorted(rows.items()):
            with self.subTest(theme=theme):
                window = row.split("|")[2].strip()
                holding = tuple(month for month in MONTHS if theme in sections[month])
                self.assertEqual(holding, tuple(sorted(_months_of(theme, window), key=MONTHS.index)))
                # One theme, one row: the same marks whichever month it is read from.
                self.assertEqual({sections[month][theme] for month in holding}, {row})

    def test_each_theme_row_has_every_mark_the_rules_use(self) -> None:
        text = _read(PUBLISHED / THEMES)
        header = next(line for line in text.splitlines() if line.startswith("| Theme |"))
        columns = [cell.strip() for cell in header.strip("|").split("|")]
        self.assertEqual(columns, ["Theme", "When", "Fable", "Heavy", "Careful", "Medium", "Light", "You",
                                   "Accepted · returned · escalated", "Closing line"])
        for month, section in _theme_sections(text).items():
            for theme, row in section.items():
                with self.subTest(month=month, theme=theme):
                    cells = [cell.strip() for cell in row.strip("|").split("|")]
                    self.assertEqual(len(cells), len(columns))
                    self.assertTrue(all(cells), "an empty cell")


class TestLicence(unittest.TestCase):
    def test_the_upstream_licence_and_attribution_travel_with_every_copy(self) -> None:
        for folder in (SOURCE, PUBLISHED):
            with self.subTest(folder=folder.relative_to(REPO).as_posix()):
                licence = _read(folder / "LICENSE")
                self.assertIn(COPYRIGHT, licence)
                self.assertIn(PERMISSION, licence)
                self.assertIn(ATTRIBUTION, " ".join(_read(folder / "README.md").split()))


if __name__ == "__main__":
    unittest.main()
