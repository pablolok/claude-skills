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
- **Real panel**: [[BKLG-006]] P1 — in a flow with rounds a press opens and closes a line, what was opened stays open, the round that ends
  folds into its line once, and a look-up after the end goes under "Outside the flow"
- **Real panel**: [[BKLG-006]] P3 — a round opened in one view is open in the list and in the Gantt too; the Gantt's times cover the open
  rounds alone; a look-up after the end does not move "Ended"
- **Long flow**: [[BKLG-006]] P2 — with a goal to reach, findings are gathered and opened as whole rounds, with one check each and no
  question asked; tasks and checks per round, and cost, beside those in its doc
- **Codex run**: [[BKLG-004]] P1 — a relay's Codex has no computer use, browser or connected apps, and fewer of its commands fail
- **Desktop session**: [[BKLG-002]] P1 — a worker whose check has not passed gets its report back, at most twice, then runs it
- **Codex run**: [[BKLG-001]] P6 — the card of a relay shows what its Codex session did

## Open

## BKLG-009 — savvy-flow: the same work for fewer tokens

- **Status**: open — wanted by the owner on 2026-12-29, next once the work under way is published
- **Priority**: high
- **Added**: 2026-12-29
- **Manual**: no
- **Architecture**: —
- **Doc**: —
- **Summary**: measured on one long session, about $141 at list prices: the orchestrator 57%, eight Careful runs 41%, the relays 3%. Most
  of it is context read again at every turn: 277k tokens on average for the orchestrator, 77k at the start of a Careful against 17k for a
  relay, whose tools are few.
  **Limit set by the owner: workers must not work worse.** Model, effort, quality skills, checks and review stay as they are.
  1. A Careful and a Heavy with the tools for files, shell, skills and web, beside today's full ones, which stay for work through a
     connected tool: of 759 Careful runs on this machine, 94 used a connected editor, so nothing is taken away. In doubt, the full one.
  2. Long command output goes to a file and the worker reads totals and failures first, the rest when it needs it; code is read as now.
  3. The parts of `SKILL.md` that few flows use move to `references/`, read when they apply; no rule is lost. It makes room for [[BKLG-007]].
  4. One backlog entry per session, proposed at an entry's close.
- **Acceptance**: each point is tried alone, on the same tasks before and after, and kept only if the checks pass, returns and defects found
  in review do not rise, and the cost falls. One that makes the work worse is taken back.

## BKLG-008 — backlog: the skill says that a commit names its entry in the subject

- **Status**: open — wanted by the owner on 2026-12-29, to take after the work under way
- **Priority**: medium
- **Added**: 2026-12-29
- **Manual**: no
- **Architecture**: —
- **Doc**: —
- **Summary**: the dashboard picks "Working on now" and "last touched" from the newest commit whose subject names an entry, but only
  the skill's `README.md` and `references/dashboard.md` say so. Seen on 2026-12-29: a day of commits with the id left out, or only in the
  body, kept the previous day's entry on show. In `skills/backlog/SKILL.md`, step 5 of `process` and "Conventions" gain the rule: every
  commit of a tracked change names its entry in the subject, in the form the project's log uses; an id only in the body is a mention.

## BKLG-007 — savvy-flow: a task's check is run once before a worker gets it

- **Status**: open — wanted by the owner on 2026-12-29, to take after the work under way
- **Priority**: medium
- **Added**: 2026-12-29
- **Manual**: no
- **Architecture**: —
- **Doc**: —
- **Summary**: seen in a real flow on 2026-12-29: the orchestrator wrote a `check` with the wrong test runner, which could not pass even
  on the untouched code, and the panel sent a correct report back twice. In `skills/savvy-flow/SKILL.md`, the `check` bullet of
  "Progress bar" and "Preflight a recipe before its brief" (section 4) gain one rule: take the command from the project's own scripts and run
  it once on the unchanged tree before sending it to the bar. It must pass there, or fail only for the behaviour the task adds; a failure
  of the setup (a missing environment, a runner that does not load the config) means the command is wrong. Patch version.

## BKLG-006 — savvy-flow and savvy-progress: a long flow works in rounds

- **Status**: in-progress — design approved by the owner on 2026-12-29; P1, the circuit, and P2, the rule, are shipped in savvy-progress 1.39.0 and savvy-flow 2.8.0, and P3, the list and the Gantt, in savvy-progress 1.40.0; all to see in a real flow
- **Priority**: high
- **Added**: 2026-12-29
- **Manual**: yes (look at the rounds in the real panel, during a long flow)
- **Architecture**: —
- **Doc**: [spec.md](features/work-in-rounds/spec.md)
- **Spent**: 1 h 24 min · $39.1
- **Summary**: a flow that started with 4 tasks reached 36, one or two at a time, and its board 50 workers. With no limit on them
  and no question asked, the work goes by rounds: what is found is gathered, then opened as a named group with its workers and one
  check at the end. The panel folds each finished round to a line that opens and closes, and keeps apart what is not the flow's.

## BKLG-005 — savvy-flow and savvy-progress: failed commands told right, and fewer of them

- **Status**: open — wanted by the owner on 2026-12-29, after P2 of [[BKLG-004]]
- **Priority**: medium
- **Added**: 2026-12-29
- **Manual**: yes (look at the marks on a worker's card)
- **Architecture**: —
- **Doc**: —
- **Summary**: a worker's card marks a command by its exit code alone, so a Claude worker that pipes its test run shows green over red
  tests, while Codex passes the exit code on and shows a cross. Three marks for both families, read from the output with no tokens:
  passed, ran with red tests, did not run. Then at most five generic rules in the workers' definitions, the same for both (check that a
  path exists, never run a failed command unchanged, stop after the same failure twice, do not work around the environment,
  group fixes before a slow run), never one rule per error seen; failures and tokens measured before and after.

## BKLG-004 — savvy-flow and savvy-progress: work from the project's backlog, when it has one

- **Status**: in-progress — design approved on 2026-12-29; P1, the link, is proven in a command-line session; P2, the panel, is shipped in savvy-progress 1.37.0, its Gantt with no entry named in 1.38.0, and P2b, a phase in detail and a worker's steps, in 1.40.0; all to see in the real panel; P3, the trial, comes after [[BKLG-006]]
- **Priority**: medium
- **Added**: 2026-12-28
- **Manual**: yes (look at the panel during the trial of P3)
- **Architecture**: —
- **Doc**: [spec.md](features/flow-from-backlog/spec.md)
- **Spent**: 1 h 47 min · $44.2
- **Summary**: where a project uses both the `backlog` skill and savvy-flow, a flow starts from an entry, follows its phases and leaves it
  up to date, with time and cost. The panel shows the entry's phases, the one under way opened into the workers' tasks, and what comes
  next; it reads the register itself, read-only, so it costs no tokens. Without a register nothing changes.

## BKLG-003 — savvy-progress: where the money went, and each tier's record

- **Status**: open — wanted by the owner on 2026-12-28; its data starts with P6 of [[BKLG-001]]
- **Priority**: medium
- **Added**: 2026-12-28
- **Manual**: no
- **Architecture**: —
- **Doc**: —
- **Summary**: the cost of each task, with what was spent on further rounds, failed checks and stopped runs told apart; and per tier
  and model, over sessions, how many tasks were accepted at the first round, with time and cost. The orchestrator gets that record in the
  short answer it already reads when it plans, so it picks the tier on facts. Seen on 2026-12-29: what an advisor model
  costs is in none of the panel's numbers; in a small trial it was $2.52 of $3.40.

## BKLG-002 — savvy-flow: a check before a worker's report, and an optional tester

- **Status**: in-progress — design written on 2026-12-28; P1, the check, is proven in a command-line session and shipped in savvy-progress 1.35.0 and savvy-flow 2.6.0; the tester is on by default and the orchestrator decides which tasks get one (owner's call)
- **Priority**: medium
- **Added**: 2026-12-28
- **Manual**: yes (judge the trial of P4)
- **Architecture**: —
- **Doc**: [spec.md](features/check-before-report/spec.md)
- **Summary**: a report is sent back to the worker until the task's test command has passed after its last change, so a red
  test no longer wakes the orchestrator. A tester worker, sent where the orchestrator judges it worth it, tries the change before the final review.

## BKLG-001 — savvy-progress: a Circuit view beside the list

- **Status**: in-progress — design approved on 2026-12-28; P1 (history) shipped in savvy-progress 1.32.0. P2 (the Circuit view) shipped in 1.33.0, P3 (movement) in 1.34.0; P3b (smooth movement, the egg) and P6 (worker card and Gantt) are shipped in 1.35.0; none yet checked in the real panel; P4 is next here
- **Priority**: medium
- **Added**: 2026-12-28
- **Manual**: yes (look at the view in the real panel, in the desktop app, during a real flow)
- **Architecture**: —
- **Doc**: [spec.md](features/circuit-view/spec.md)
- **Summary**: the agents panel gains a second view that draws tasks, dependencies and workers as a circuit. The list
  stays. The first phase also fixes the list: a finished task whose worker is reused goes back to "Planned" and its
  cost leaves the total.
