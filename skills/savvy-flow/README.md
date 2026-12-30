# Savvy Flow

An orchestrated delivery flow. `/savvy-flow:savvy-flow <task>`: the session model plans, owns the design, delegates
every task to tiered worker subagents, each pinned to its own model, and reviews what they return adversarially.

Originally by johnnyvizz (github.com/johnnyvizz/claude-kit), MIT; imported from main on 2026-10-11. The licence and
its copyright notice are in `LICENSE` and stay with every copy of this folder.

## Installing

```bash
claude plugin marketplace add pablolok/claude-skills
claude plugin install savvy-flow@pablolok-skills --scope user
```

Restart the session afterwards. Inside it the skill is `/savvy-flow:savvy-flow` (the user names it, or asks for savvy flow and Claude invokes it;
never on Claude's own initiative; asked for once, it holds for the session's later work until the user says stop), the agents `savvy-flow:savvy-light` … `savvy-flow:savvy-fable` and the tester, `savvy-flow:savvy-tester`. The agents come with the
plugin (its `agents/` folder): a managed copy under `.claude/skills/savvy-flow/` carries the skill alone.

## What it holds

| File | Role |
| :--- | :--- |
| `SKILL.md` | The orchestrator's playbook: the model rule (every worker a savvy type, so none inherits the orchestrator's model), plan (tasks grouped by topic), quality skills (required in every code brief when the session has any), design (never delegated), tiering, delegation (one persistent worker per topic, rotated by context size), adversarial review, close; a host's own task list, turn summary and sessions run alongside it. |
| `scripts/codex-status.mjs` | Bounded atomic status snapshots from JSON stdout and positioned rollout tails; no dependencies. |
| `scripts/unused-tools.mjs` | Reads this project's own transcripts (Claude Code) and lists the connected servers it has not called in 30 days, or hardly: server names and counts, nothing else. `block`, `unblock` and `keep` record the user's answer; `block` writes deny rules in the project's `.claude/settings.local.json`. |
| `references/codex-review.md`, `codex-review.schema.json` | The prompt and the answer's JSON schema of the critical review a Codex relay runs on a diff: a verdict, and findings with file, lines, scenario, evidence, confidence and fix. |
| `references/backlog.md` | Working from the project's backlog: finding the entry, planning from its phase, the panel's `entry`, what is written back and when. Read once per flow, only where the project has a register and the session the `backlog` skill. |
| `references/rounds.md` | Long work in rounds: the goal that ends the flow, findings gathered in a list, one check per round, a single last round for the minor ones, the panel's `round`. Read once, when a second round is in sight. |
| `references/tester.md` | Which tasks get a tester, how its test brief is written and what its outcome asks for. Read once, when planning. |
| `references/unused-tools.md` | What to ask at the start of a flow when that script lists servers, and what to do with the answer. |
| `references/themes.md` | The chat themes, one section per month: each theme's window, its mascot per tier, the orchestrator's mark, the review marks and the closing line. The orchestrator reads the current month's section, or one theme's row. |
| `agents/savvy-fable.md` | Fable / high: plans only, on the user's yes for each launch. |
| `agents/savvy-heavy.md` | Opus / xhigh: unfamiliar code, unclear root cause. |
| `agents/savvy-careful.md` | Opus / high: delicate but well-understood changes. |
| `agents/savvy-heavy-lean.md`, `agents/savvy-careful-lean.md` | The same two with a tool allowlist: files, the shell, skills, the web and the savvy-progress tools, none of the session's connected tools. The usual ones to launch. |
| `agents/savvy-medium.md` | Sonnet / medium, lean tools: standard feature work. |
| `agents/savvy-light.md` | Sonnet / low, lean tools: mechanical edits, builds, tests. |
| `agents/savvy-tools.md` | Sonnet / medium with the session's connected tools (MCP servers, apps): mechanical work through them from a recipe in the brief. |
| `agents/savvy-tester.md` | Sonnet / medium, files to read and a shell: tries a finished task with a fresh eye. Not a worker: the panel starts it. |
| `agents/savvy-codex-luna.md` … `savvy-codex-astra.md` | Sonnet / low relays for the Codex CLI, one per OpenAI intensity (Luna, Terra, Sol, Astra): each picks the newest model of its family from Codex's model list, runs one task with `codex exec` (sandboxed), checks the diff and the tests, reports the Codex usage. |
| `codex/` | The version Codex gets in place of the files above (`CODEX-SKILL.md`, the workers' rules, `flow-status.mjs`). Claude Code never reads it. |
| `LICENSE` | The upstream MIT licence. |

`savvy-fable` runs on the Fable model (`model: fable` in its file). Every worker denies the host app's task-list and
session tools (`disallowedTools: [mcp__ccd_turn, mcp__ccd_session]`): it reports to the orchestrator only. Where the
host has no such tools the deny does nothing. Light and Medium also carry a tool allowlist (`tools`: files, the shell,
`ToolSearch` and the savvy-progress tools): without the listing of every tool and skill a fresh worker starts at a
fraction of the context, so a task that needs a skill, a browser or the web goes to Careful or above. The `-lean` Heavy and
Careful keep skills and the web and leave out the connected tools, whose names alone were most of a fresh worker's
context in a session with many of them (78k tokens at the start against 26k). Few tasks use one; those go to the full
workers.

**Quality skills.** When the session has skills installed that set a bar for code (a design review before the first
edit, code and language standards, test standards, a diff review, verification gates, an architecture-docs method),
the orchestrator picks the ones each task touches while planning, requires them in every brief that writes or changes
code (each at its moment), sends code to tiers that can load them (Careful and above, or a Codex relay given
each `SKILL.md` by path; Light and Medium keep only work that writes no code and purely mechanical edits), checks the
report names the skills loaded, and applies the diff review and the gates to its own commits. With none installed,
nothing changes.

## The tester

A task can pass its tests and still be wrong. Where that would go unnoticed or cost much (permissions, money, personal
data, stored data, an interface others use, a result judged by eye), the orchestrator gives the task a tester and says
why in the plan. When the worker hands in its report, savvy-progress starts `savvy-tester`: it was told nothing of the
work, tries it from a short test brief written from your request, and answers PASS or FAIL. Defects go back to the
worker, three rounds at most, and the orchestrator is woken once, by work that was tried. Only what is
wrong or cannot be so fails it; slight defects, matters of finish and doubts are said and fail nothing.

For work judged by eye, results whose answer is known (faults you once caught, results you accepted) are mixed in with
the new ones: a tester that gets those wrong is set aside. The orchestrator still reviews the diff and looks last. Where
the panel is missing or too old to start testers, the orchestrator starts it itself.

## Working from the backlog

Where the session has the `backlog` skill and the project keeps a register (`docs/implementations/BACKLOG.md`, or the
`docsDir` of `.claude/backlog.json`), a flow starts from an entry: the one you name (`/savvy-flow:savvy-flow BKLG-012`), the open
one your request is about, or "the next one". The phase under way becomes the workers' tasks, and the briefs point at the
entry's doc instead of repeating it. When the phase's last task is accepted, the orchestrator updates the entry in one
edit: the phase's row, the Status and, with a savvy-progress that knows the entry, the time and cost in `Spent`. A
phase built but not yet checked is never marked done, an entry with a manual step is closed only on your yes, and
workers never touch the register. Its format stays the backlog skill's. Without the skill or the register, nothing changes.

## A strong orchestrator, cheap workers

The orchestrator is the session's own model, whichever the user selected (Fable on a Fable session, Opus on an Opus
one): the skill never switches it or proposes another. It keeps the plan, the design and the review, and delegates
every task. A
worker's model is pinned in its agent file; an Agent call of a type with no model of its own (`general-purpose`, a
fork) inherits the session's model and would run as the orchestrator, so the skill allows only the savvy types, and
built-in ones (Explore) with an explicit `model`. Audits, verification passes and other legwork get a tier like any
task. `savvy-fable` (like Codex Astra) is for plans only and never starts on the orchestrator's choice alone: each launch
and resume needs the user's yes, recorded with the `decide` tool (savvy-progress refuses it otherwise); anything else
goes to Heavy unless the user asks for Fable. A model or an effort the user sets for some tasks wins
over the tier's: it goes in those tasks' Agent calls, in the plan and in the progress bar. An agent the project
requires (its own reviewer or auditor) runs as its own type and is a task of the plan like any other.

## In Codex, without Claude Code

`codex plugin add savvy-flow@pablolok-skills` installs the version in `codex/`: the same plan, delegate, review and
close, on Codex's own subagents. Each one is spawned with its model and effort (Luna / low, Terra / medium, Sol / high
or xhigh, Astra / high for plans only, on the user's yes), so nothing is written to `~/.codex/agents`. The rules every
worker follows are in `references/worker.md`, named by each brief. What Claude Code enforces with the savvy-progress
hooks (the budget, the yes for a top-tier launch) is there a rule the orchestrator keeps by itself, reading models and
usage with `scripts/flow-status.mjs`; there is no panel and no theme.

## Codex (OpenAI models)

With the Codex CLI installed and signed in (`codex login status`), the orchestrator gains four Codex tiers, one per
intensity: Luna (Light-sized work), Terra (Medium), Sol (Careful or Heavy, and second opinions) and Astra (plans
only, each launch on the user's yes). A relay `savvy-codex-<intensity>`
runs a task with `codex exec` (read-only for a second opinion and for the critical review of a diff, workspace-write for a
task in a tree nobody else writes; never `danger-full-access`), resumes the same Codex session for follow-ups, checks
the git diff and the tests itself, and reports Codex usage from its small status snapshot. Use it for a second opinion
from another model family, or to run work on OpenAI models. A Codex task is marked in the plan before it goes out: the
code goes to a second vendor. Without the CLI the tier simply does not exist.
A relay runs Codex with its plugins, connected apps, computer use and browser use off, so a task never reaches the
user's desktop, open windows or accounts; the MCP servers of Codex's own configuration stay.
A relay never does the task itself, however small: no Codex run, no result. On a capacity error (HTTP 503) it moves to
the next model of its family only when the brief allows a fallback; otherwise it returns the error at once.
Codex reads `AGENTS.md` and the project's `.agents/skills` on its own, but not Claude Code's skills or `CLAUDE.md`: the
brief names each `SKILL.md` a task needs by absolute path, and Codex follows it.

The relay sends `codex exec --json` stdout through the plugin's zero-dependency Node script
`scripts/codex-status.mjs <unique-name> [resolved-model]`, keeping `-o <last.md>` for the final answer and stderr
separate. It finds the savvy-flow root through `CLAUDE_PLUGIN_ROOT` when available, or the parent of its active
`agents/` directory in the plugin cache (`skills/savvy-flow` in a source checkout). Each invocation, including a
resume, declares a new safe `codexStatus` name through `step` without `done`. JSON events pass through to the relay's
log, while an atomic snapshot of at most 16 KiB in `~/.codex/savvy-status/<name>.json` updates about once a second.
It reports session id, model, running/done/failed, an actual action of at most 60 characters, cumulative usage,
optional plan windows and update time, and in `actions` the last 40 commands (cut at 300 characters) and patches (up
to 10 paths) with their times, the oldest dropped first when the snapshot would not fit. EOF before completion records failure. A repeated name is rejected.

`turn.completed.usage` is added to the session's prior instrumented snapshots, so resumes keep a cumulative total
and savvy-progress counts that session once. Usage before instrumentation cannot be recovered. Cached input is
part of input; reasoning is part of output (and stays null when the stream omits its count). Once the session id is
known, the Node writer finds that session's rollout under `~/.codex/sessions/YYYY/MM/DD/`
by the id in its filename. It reads only the last 512 KiB with a positioned read at discovery, at most every 30 seconds
while running, and once more at completion. The last complete `turn_context` model and `token_count.rate_limits`
fill the snapshot even when JSON stdout omits them. `CODEX_HOME`, when set, replaces `~/.codex` for both writer
status files and rollout discovery. Missing metadata stays absent; no plan usage is inferred. The panel never reads
rollouts. The panel polls running snapshots at most once every three seconds, shows their current action, and keeps the row running while fresh Codex heartbeats arrive, even if the Claude relay has stopped. A running
snapshot older than 15 seconds stops overriding the relay's state. Command actions remove pwsh/powershell, cmd and
bash wrappers before their 60-character limit; startup error/warning items do not become actions before a turn starts.
All workers report concrete step notes ("reading CreatureProbe.cs", "running EditMode tests"), never "working".

The recorded local CLI probe and the separate documentation sample used by the tests are described in
[`scripts/fixtures/README.md`](scripts/fixtures/README.md).

## No Antigravity CLI

The flow never launches `agy` nor routes work to Gemini: Google's terms forbid it and an account can be suspended.

## Themes

The orchestrator's chat messages wear the theme of the day, by the Italian calendar and in the same windows as the
savvy-progress panel: a holiday while one is on (from New Year's Day and the Befana to Republic Day, Ferragosto, All
Souls' Day — a sober one — and New Year's Eve), otherwise a period (Carnival, the Easter and summer holidays, the
sales, back to school, the Christmas season), otherwise the season (spring, summer, autumn, winter, from the 1st of
March, June, September and December). Each theme has a mascot per tier (in summer 🛟 Fable afloat, 🤿 Heavy diving, 🪣 Careful building a sandcastle, 🍉 Medium, 🏄 Light surfing), a mark of
the orchestrator's own that also opens the progress bar's title (🌞), marks for accepted, returned and escalated tasks,
and a closing line. Chat only: files, commits, briefs and task titles stay plain.
With savvy-progress installed, the agents panel dresses its figures for the same themes, animated.

The theme is chosen when the flow starts, the first that applies:

1. **Asked in chat** — "use the winter theme", "no theme": it holds for the rest of the session.
2. **The panel's `theme` option** — one setting for both. The orchestrator reads savvy-progress's `theme` with
   `claude plugin configure savvy-progress@pablolok-skills --json` (`inputs.theme`): a theme's id (`republic-day`,
   `winter`, …) pins it in chat too until `auto` is chosen again, `classic` keeps chat plain, `auto` follows the
   calendar. Set it with `/savvy-theme <theme|auto>`, the theme picker in the panel or `/config`: the panel redraws at
   once, and a flow under way switches chat from its next message.
3. **The calendar** — the holiday, period or season of the day.

## With savvy-progress

The skill and the agents run fine alone. With the savvy-progress plugin of the same marketplace installed, the
orchestrator reports the plan and the accepted tasks to a progress bar above the prompt, and each worker reports its
own steps to the agents panel. Its budget summary paces the costly tiers against the plan's 5-hour and weekly
windows: while a family the user set to `within` has a projection that asks for their decision, its Agent calls at Fable, Heavy or Careful (Codex
Sol or Astra) are refused until the user's yes is recorded (`decide`, or `/savvy-budget <family> once`), valid until
the next reset. The default is the `pace` policy: a family nobody set refuses nothing for the budget, and the
orchestrator keeps every window at or under 100 % by moving ready tasks to an allowed family with headroom, then
re-tiering, and asks only once, at the start: how a 5-hour cap is handled (resume after it, or hold, recorded with
`decide`) and, when Codex is signed in but not yet allowed, whether it may take tasks; `/savvy-budget <family> within`
opts back into being asked. Without it those calls are skipped, and the pacing rules fall back to the host's plan usage.

### Work that always needs your yes

A line in the project's own instructions (`CLAUDE.md`) names it, for example "the owner approves the still poses before the motion is made".
The orchestrator marks those tasks when it plans, accepts each on your yes, and the panel gives what waits for one no clock time. Keep the line
narrow: every kind of work it names stops the flow until you answer.

## Tests

```bash
python -m unittest tests.test_savvy_flow_skill
node --test --test-isolation=none skills/savvy-flow/scripts/codex-status.test.mjs
```
