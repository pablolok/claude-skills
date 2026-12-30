# Backlog

Open work on this repository's plugins. savvy-flow keeps its own register of orchestration rules
(`skills/savvy-flow/BACKLOG.md`). Work is verified with the plugin's own tests (`claude plugin test`), `claude plugin
validate` and the Python suite in `tests/`; it ships through `skills/skill-publisher/SKILL.md`.

## Pending verification

- **Real panel**: [[BKLG-001]] P1 — in a real flow, reuse a worker on its next task: the first one stays in Finished and the
  cost does not drop. 1.32.0 still loses the row when the orchestrator drops the accepted task before the reuse; 1.33.0 fixes it
- **Real panel**: [[BKLG-001]] P2 — the button switches at once, the figures move, the texts stay in their chips; over five
  minutes with work running the app uses no more CPU than with the list (in a browser, 15 s a run: 6% more in classic, half in christmas)
- **Real panel**: [[BKLG-001]] P3 — in a real flow a new worker walks out of the orchestrator, a reused one walks from its last
  chip, letters go both ways, and all is still two seconds later, also when the last worker has ended
- **Real panel**: [[BKLG-001]] P3b — nothing jumps while the panel redraws; a new worker arrives in its egg, which opens at the chip
- **Real panel**: [[BKLG-001]] P6 — a press on a chip, on a list row and on a Gantt row opens the right card, one on the orchestrator the
  Gantt, and Back returns; the transparent buttons lie on their chips, down to the last row
- **Real panel**: [[BKLG-001]] P6b — in a real flow a task has the same end on the worker's card and in the Gantt, a late one says
  "longer than usual" and the ones after it "after N"
- **Desktop session**: [[BKLG-004]] P1 — a flow started from an entry leaves its phase, `Spent` and commit subject right, with the
  planning in `Spent`; the dashboard shows the phase under "Working on now"
- **Real panel**: [[BKLG-004]] P2 — in a flow started from an entry the Gantt shows its phases, the one under way in the frame and
  "Next, in the backlog"; an edit of the register shows within about five seconds
- **Real panel**: [[BKLG-004]] P2 — with no flow, or one with no entry, the Gantt shows what is under way and next in the backlog, and it
  opens from an empty circuit; in a project with no register it is as before
- **Real panel**: [[BKLG-004]] P2b — a press on a phase opens its popup and a second one closes it; the worker's card names the phase and
  lists the steps with their times, the one under way changing as the worker reports
- **Real panel**: [[BKLG-005]] P1 — a worker's red test run shows the orange ring with its number, also when piped, for Claude and for Codex;
  while a relay waits for Codex its steps stay open and the open one says what Codex is doing; steps skipped have one row with no tick
- **Real panel**: [[BKLG-006]] P1 — in a flow with rounds a press opens and closes a line, what was opened stays open, the round that ends
  folds into its line once, and a look-up after the end goes under "Outside the flow"
- **Real panel**: [[BKLG-006]] P3 — a round opened in one view is open in the list and in the Gantt too; the Gantt's times cover the open
  rounds alone; a look-up after the end does not move "Ended"
- **Long flow**: [[BKLG-006]] P2 — with a goal to reach, findings are gathered and opened as whole rounds, with one check each and no
  question asked; tasks and checks per round, and cost, beside those in its doc
- **Codex run**: [[BKLG-004]] P1 — a relay's Codex has no computer use, browser or connected apps, and fewer of its commands fail
- **Desktop session**: [[BKLG-002]] P1 — a worker whose check has not passed gets its report back, at most twice, then runs it
- **Codex run**: [[BKLG-001]] P6 — the card of a relay shows what its Codex session did
- **Real panel**: [[BKLG-010]] P1 — in a real flow the Gantt's rows follow one another as the workers do, the end is a range, and a worker
  past its usual time keeps an end that does not slide at every look
- **Real panel**: [[BKLG-010]] P2 — a task planned with a size shows it in the Gantt and on the card, in a project with a backlog and in one without
- **Dashboard**: [[BKLG-010]] P3 — sizes show in the pane and on the web page; in another project, after its update, the gate names the entries with none
- **Desktop session**: [[BKLG-007]] — a check that cannot start reaches the orchestrator at once, with the reason
- **Dashboard**: [[BKLG-011]] — with the session in a subfolder of a project, `/backlog-dashboard` shows that project's entries
- **Real panel**: [[BKLG-012]] — the mouse on a stretch of a worker's timeline opens its popup, with files or commands; with the worker at work it stays
  open long enough to be read
- **Real panel**: [[BKLG-003]] P1 — a flow's cost rises as much as `/cost` does, an advisor's call included
- **Real panel**: [[BKLG-003]] P2 — under the Gantt the five parts add up to the cost in the header, and the cost stands still once the flow is finished
- **Codex run**: [[BKLG-003]] P3 — a relay that waits for Codex in the background stays one row at its first attempt, and its sample has Codex's model
- **Real flows**: [[BKLG-009]] P1 — returns and defects of the lean Careful and Heavy are no more than before, and their cost is lower

## Open

## BKLG-012 — savvy-progress: the timeline says what each stretch was

- **Status**: in-progress — built and tested on 2026-12-30, way of opening it tried in the app; to see in the real panel
- **Priority**: medium
- **Size**: S
- **Added**: 2026-12-29
- **Manual**: yes (see it in the real panel)
- **Architecture**: —
- **Doc**: —
- **Summary**: on a worker's card, resting the mouse on a stretch of the timeline opens a small popup: what it was (reads, writes, runs a
  command, thinks), how long and from when to when, and the files with their edits or the commands with their outcome, red tests
  included. Today a stretch keeps its kind and times alone, so the names must be kept with it; a command keeps its program and
  subcommand, never its arguments. No hook runs and no tokens go. Narrow stretches need a wider zone to rest on.
  Tried in the app: a `Box` lights under the mouse, but two joined by a hover `scope` do not open; an interactive
  `Svg` with its own CSS does, at exact pixels.

## BKLG-011 — backlog: the dashboard pane finds the register from a subfolder

- **Status**: in-progress — cause found on 2026-12-29 with 1.17.0; fixed, tested and published the same day, to see in the pane
- **Priority**: medium
- **Size**: S — one place, a known cause, one check
- **Added**: 2026-12-29
- **Manual**: no
- **Architecture**: —
- **Doc**: —
- **Summary**: when the session's shell moves into a subfolder of the project, `/backlog-dashboard` says that the register is missing:
  `load` in `skills/backlog/hooks/backlog-mod.js` passes `$.session.cwd()` to `scripts/dashboard.mjs --root` as it is, and the script
  looks for it only there. Seen in a real project: from a folder like `client/src/app` the script answers `missing`, from the root it reads all
  the entries. The fix: go up from that folder to the project's root, as `projectRoot` in `scripts/project.mjs` already does with git.
- **Acceptance**: a test opens the pane with the session in a subfolder and sees the entries, red before the fix; a project with no
  register still gets the "no register yet" state.

## BKLG-010 — savvy-flow, savvy-progress and backlog: times that hold, and a size for each task

- **Status**: in-progress — design agreed with the owner on 2026-12-29; all three phases are built and published, to see in a real flow
- **Priority**: high
- **Size**: L — three plugins, tried on past plans
- **Added**: 2026-12-29
- **Manual**: no
- **Architecture**: —
- **Doc**: [spec.md](features/times-and-sizes/spec.md)
- **Summary**: the Gantt starts every ready task at once, uses the usual time of all projects and leaves out the pauses, so on past plans
  the work took about twice as long. The times follow the flow at hand and the end is a range. Each task gets a size (S, M, L, XL):
  from the entry or the phase where the project has a backlog, from the orchestrator where it has none.
- **Spent**: 36 min · $20.9

## BKLG-009 — savvy-flow: the same work for fewer tokens

- **Status**: in-progress — P1, the lean Careful and Heavy, is written, tried and published on 2026-12-29; the workers no longer call the advisor, published; P2, the output of commands, measures 0.4% and P4, a summary at a flow's end, 2%: both to drop if the owner agrees; the connected tools a project never uses measure about 6%: P5, a proposal to block them in the project at the start of a flow, is published, to see in a real flow
- **Priority**: high
- **Size**: L — four parts, each with its trial
- **Added**: 2026-12-29
- **Manual**: no
- **Architecture**: —
- **Doc**: [spec.md](features/leaner-workers/spec.md)
- **Summary**: most of what a flow spends is context read again at every turn, and much of it is never used. Leaner workers (the
  session's connected tools left out where the task needs none), long command output kept in files, the skill's rare parts in references, one
  entry per session. **Limit set by the owner: workers must not work worse**: model, effort, quality skills, checks and review stay as
  they are. The measures and the trials are in the doc.
- **Acceptance**: each point is tried alone, on the same tasks before and after, and kept only if the checks pass, returns and defects found
  in review do not rise, and the cost falls. One that makes the work worse is taken back.
- **Spent**: 9 min · $5.00

## BKLG-008 — backlog: the skill says that a commit names its entry in the subject

- **Status**: in-progress — written and published on 2026-12-29: the rule is one line of the skill, and a commit with no id in its subject counts for the one entry whose documents it changed
- **Priority**: medium
- **Size**: S
- **Added**: 2026-12-29
- **Manual**: no
- **Architecture**: —
- **Doc**: —
- **Summary**: the dashboard picks "Working on now" and "last touched" from the newest commit whose subject names an entry, but only
  the skill's `README.md` and `references/dashboard.md` say so. Seen on 2026-12-29: a day of commits with the id left out, or only in the
  body, kept the previous day's entry on show. In `skills/backlog/SKILL.md`, step 5 of `process` and "Conventions" gain the rule: every
  commit of a tracked change names its entry in the subject, in the form the project's log uses; an id only in the body is a mention.

## BKLG-007 — savvy-flow: a task's check is run once before a worker gets it

- **Status**: in-progress — written and published on 2026-12-29: the orchestrator runs a new check once before the worker, and the panel tells it when a check could not start
- **Priority**: medium
- **Size**: M
- **Added**: 2026-12-29
- **Manual**: no
- **Architecture**: —
- **Doc**: —
- **Summary**: seen in a real flow on 2026-12-29: the orchestrator wrote a `check` with the wrong test runner, which could not pass even
  on the untouched code, and the panel sent a correct report back twice. In `skills/savvy-flow/SKILL.md`, the `check` bullet of
  "Progress bar" and "Preflight a recipe before its brief" (section 4) gain one rule: take the command from the project's own scripts and run
  it once on the unchanged tree before sending it to the bar. It must pass there, or fail only for the behaviour the task adds; a failure
  of the setup (a missing environment, a runner that does not load the config) means the command is wrong. Patch version.
- **Spent**: 25 min · $10.5

## BKLG-006 — savvy-flow and savvy-progress: a long flow works in rounds

- **Status**: in-progress — design approved by the owner on 2026-12-29; P1, the circuit, and P2, the rule, are shipped in savvy-progress 1.39.0 and savvy-flow 2.8.0, and P3, the list and the Gantt, in savvy-progress 1.40.0; all to see in a real flow
- **Priority**: high
- **Size**: L — circuit, list, Gantt and the rule
- **Added**: 2026-12-29
- **Manual**: yes (look at the rounds in the real panel, during a long flow)
- **Architecture**: —
- **Doc**: [spec.md](features/work-in-rounds/spec.md)
- **Spent**: 1 h 24 min · $39.1
- **Summary**: a flow that started with 4 tasks reached 36, one or two at a time, and its board 50 workers. With no limit on them
  and no question asked, the work goes by rounds: what is found is gathered, then opened as a named group with its workers and one
  check at the end. The panel folds each finished round to a line that opens and closes, and keeps apart what is not the flow's.

## BKLG-005 — savvy-flow and savvy-progress: failed commands told right, and fewer of them

- **Status**: in-progress — measured and designed on 2026-12-29: 98% of the Claude workers' red test runs show as passed, while commands fail in 2.3% of cases; P1, the three marks, is shipped in savvy-progress 1.42.0 and savvy-flow 2.11.0, with a worker's steps told right (a waiting worker keeps its count, a skipped step is never drawn as done), to see in the real panel; P2, the generic rules, is dropped: measured, nothing to gain; it is also the trial of [[BKLG-004]]
- **Priority**: medium
- **Size**: M
- **Added**: 2026-12-29
- **Manual**: yes (look at the marks on a worker's card)
- **Architecture**: —
- **Doc**: [spec.md](features/failed-commands/spec.md)
- **Spent**: 18 min · $10.5
- **Summary**: a worker's card marks a command by its exit code alone, so a Claude worker that pipes its test run shows green over red
  tests, while Codex passes the exit code on and shows a cross. Three marks for both families, read from the output with no tokens:
  passed, ran with red tests and how many, error.

## BKLG-004 — savvy-flow and savvy-progress: work from the project's backlog, when it has one

- **Status**: in-progress — design approved on 2026-12-29; P1, the link, is proven in a command-line session; P2, the panel, is shipped in savvy-progress 1.37.0, its Gantt with no entry named in 1.38.0, and P2b, a phase in detail and a worker's steps, in 1.40.0; all to see in the real panel; P3, the trial, comes after [[BKLG-006]]
- **Priority**: medium
- **Size**: L — three plugins and a trial
- **Added**: 2026-12-28
- **Manual**: yes (look at the panel during the trial of P3)
- **Architecture**: —
- **Doc**: [spec.md](features/flow-from-backlog/spec.md)
- **Spent**: 1 h 47 min · $44.2
- **Summary**: where a project uses both the `backlog` skill and savvy-flow, a flow starts from an entry, follows its phases and leaves it
  up to date, with time and cost. The panel shows the entry's phases, the one under way opened into the workers' tasks, and what comes
  next; it reads the register itself, read-only, so it costs no tokens. Without a register nothing changes.

## BKLG-003 — savvy-progress: where the money went, and each tier's record

- **Status**: in-progress — measured and designed on 2026-12-29, built and tested on 2026-12-30; to see in the real panel
- **Priority**: medium
- **Size**: M
- **Spent**: 1 h 2 min · $42.3
- **Added**: 2026-12-28
- **Manual**: no
- **Architecture**: —
- **Doc**: [spec.md](features/money-and-record/spec.md)
- **Summary**: the panel leaves out the orchestrator and the advisor, over half of the spend, and shows the workers 50% above their cost.
  It reads Claude Code's own ledger instead; under the Gantt it tells where the money went (orchestrator, first round, further rounds,
  stopped runs, outside the plan). Per tier and model, over sessions, it keeps how many tasks were accepted at the first round, with
  median cost and time, and the orchestrator gets that in the short answer it already reads when it plans.

## BKLG-002 — savvy-flow: a check before a worker's report, and an optional tester

- **Status**: in-progress — design written on 2026-12-28; P1, the check, is proven in a command-line session and shipped in savvy-progress 1.35.0 and savvy-flow 2.6.0; the tester is on by default and the orchestrator decides which tasks get one (owner's call)
- **Priority**: medium
- **Size**: L — a check, a tester and a trial
- **Added**: 2026-12-28
- **Manual**: yes (judge the trial of P4)
- **Architecture**: —
- **Doc**: [spec.md](features/check-before-report/spec.md)
- **Summary**: a report is sent back to the worker until the task's test command has passed after its last change, so a red
  test no longer wakes the orchestrator. A tester worker, sent where the orchestrator judges it worth it, tries the change before the final review.

## BKLG-001 — savvy-progress: a Circuit view beside the list

- **Status**: in-progress — design approved on 2026-12-28; P1 (history) shipped in savvy-progress 1.32.0. P2 (the Circuit view) shipped in 1.33.0, P3 (movement) in 1.34.0; P3b (smooth movement, the egg) and P6 (worker card and Gantt) are shipped in 1.35.0; none yet checked in the real panel; P4 is next here
- **Priority**: medium
- **Size**: XL — split in phases; P4 and P5 are still to be understood
- **Added**: 2026-12-28
- **Manual**: yes (look at the view in the real panel, in the desktop app, during a real flow)
- **Architecture**: —
- **Doc**: [spec.md](features/circuit-view/spec.md)
- **Summary**: the agents panel gains a second view that draws tasks, dependencies and workers as a circuit. The list
  stays. The first phase also fixes the list: a finished task whose worker is reused goes back to "Planned" and its
  cost leaves the total.
