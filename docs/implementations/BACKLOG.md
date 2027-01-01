# Backlog

Open work on this repository's plugins. savvy-flow keeps its own register of orchestration rules
(`skills/savvy-flow/BACKLOG.md`). Work is verified with the plugin's own tests (`claude plugin test`), `claude plugin
validate` and the Python suite in `tests/`; it ships through `skills/skill-publisher/SKILL.md`.

## Pending verification

- **Panel**: [[BKLG-013]] P1 (savvy-progress 1.44.0) — in a real flow of more than ten accepted tasks, see a round open by itself, the one before
  fold and open again, and what waits for a yes in violet with no clock time
- **Flow**: [[BKLG-013]] P3 (savvy-flow 2.13.0) — in a project whose instructions name work the owner approves, see a plan mark it `asks` by itself
- **Panel**: [[BKLG-014]] (savvy-progress 1.45.0) — see the share beside the dollars in the header, under the Gantt and on a worker's card, near the true
  value while other sessions are at work
- **Panel**: [[BKLG-015]] (savvy-progress 1.46.0) — with a worker silent for 20 minutes, see it turn amber and the notice wake an idle session, once
- **Panel**: [[BKLG-002]] P2 (savvy-progress 1.47.1) — in a real flow whose tester grades slight defects on the pieces' rows, see them under the report
- **Panel**: [[BKLG-002]] P3 (savvy-progress 1.49.0) — in a real flow of the desktop app, see the letters on the cord between a worker and its tester, press the
  tile and reach the tester's card with their conversation

## Open

## BKLG-015 — savvy-progress and savvy-flow: a stuck worker is seen

- **Status**: in-progress — P1 is published on 2026-12-30 (savvy-progress 1.46.0, savvy-flow 2.14.0); to see live that the notice wakes an idle session
- **Priority**: high
- **Size**: M — the sign of life, the message, a line in the answers
- **Added**: 2026-12-30
- **Manual**: no
- **Architecture**: —
- **Doc**: [spec.md](features/stuck-worker/spec.md)
- **Summary**: a worker waited five hours and a half for a command that would never end, and nobody was told. A worker with no sign of life for
  20 minutes turns amber in the panel and wakes the orchestrator once; the `progress` and `budget` answers say how each running worker stands.
- **Spent**: 29 min · $7.79

## BKLG-014 — savvy-progress: the cost as a share of the plan

- **Status**: in-progress — the picture is approved (2026-12-30); P1, the true value, and P2, the panel, are published on 2026-12-30 (savvy-progress 1.45.0), to see in the real panel
- **Priority**: medium
- **Size**: M — two parts: the true value, then the panel
- **Added**: 2026-12-30
- **Manual**: yes (judge the picture)
- **Architecture**: —
- **Doc**: [spec.md](features/plan-share/spec.md)
- **Summary**: beside the dollars, the panel says how much of the 5 hours and of the week a flow used, for Claude and for Codex. The percent
  for each dollar it works with today is too high when other sessions are at work, also in the `estimates` line, and is corrected first.
- **Spent**: 57 min · $14.3

## BKLG-013 — savvy-progress and savvy-flow: a timeline a project can trust

- **Status**: in-progress — P1 is published on 2026-12-30 (savvy-progress 1.44.0, savvy-flow 2.12.0), to see in a real long flow; P2, the project's file, is dropped by the owner after the measures; P3, a line in the project's own instructions, is published (savvy-flow 2.13.0), to see in a real flow
- **Priority**: medium
- **Size**: L — the times and the Gantt first, then the project's own line
- **Added**: 2026-12-30
- **Manual**: yes (look at the Gantt in the real panel during a long flow)
- **Architecture**: —
- **Doc**: [spec.md](features/project-activities/spec.md)
- **Summary**: in a long flow the Gantt squeezes the work left into a corner and foresees its end hours too soon. The mean of the past
  tasks replaces the median (80% to 97% of the true time, in every project), long flows fold in rounds by themselves, and what comes after a task that
  needs the person's yes has no clock time. The project's own instructions name the kinds of work that need that yes.

## BKLG-009 — savvy-flow: the same work for fewer tokens

- **Status**: in-progress — P1, the lean Careful and Heavy, is published and proven on 2026-12-30; the workers no longer call the advisor, published; P2, the output of commands, measures 0.4% and P4, a summary at a flow's end, 2%: both to drop if the owner agrees; the connected tools a project never uses measure about 6%: P5, a proposal to block them in the project at the start of a flow, is published, to see in a real flow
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

## BKLG-002 — savvy-flow: a check before a worker's report, and an optional tester

- **Status**: in-progress — P1, the check, is shipped (savvy-progress 1.35.0, savvy-flow 2.6.0) and proven in real flows on 2026-12-30; P2, the tester that the panel starts when a worker hands in, and P3, its drawing beside the developer, are published on 2026-12-30 (savvy-progress 1.46.0, savvy-flow 2.14.0); P2 is proven in a real flow of the desktop app the same day, P3 was made again on 2026-12-31, as a strip in the chip (savvy-progress 1.48.0) and then, on the owner's choice, as a tile that hangs from the chip with letters and a conversation (1.49.0), to see in the real panel; P4, the measured trial, has seven real jobs (two real defects found in the first, none false; three passed at round 1 or 2; two were set aside as not trusted, one of them for known goods that had real defects; one did not pass in three rounds, every high defect true, and its count of rounds had started again after a message to the worker, mended in 1.49.0); the medium and low defects that the second one's report lost are mended and published on 2026-12-31 (savvy-progress 1.47.1)
- **Priority**: medium
- **Size**: L — a check, a tester and a trial
- **Added**: 2026-12-28
- **Manual**: yes (judge the trial of P4)
- **Architecture**: —
- **Doc**: [spec.md](features/check-before-report/spec.md)
- **Summary**: a report is sent back to the worker until the task's test command has passed after its last change, so a red
  test no longer wakes the orchestrator. A tester worker, sent where the orchestrator judges it worth it, tries the change before the final review.
- **Spent**: 3 h 53 min · $75.1
