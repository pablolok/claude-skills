# savvy-flow, savvy-progress and backlog: times that hold, and a size for each task

[[BKLG-010]]. The Gantt promises an end too soon, and nothing says how big a task is before it starts. Asked by the owner
on 2026-12-29, with a plan whose end was given at 22:23 and that had some nine hours of work left.

## How it is built today

`savvy-progress/hooks/forecast.ts` gives each task a start and an end; the Gantt and the worker's card both read it.

| # | defect | what it does |
|---|---|---|
| D1 | every task with nothing to wait for starts now | nine ready tasks end together, in a flow that runs one worker at a time |
| D2 | the usual time is the middle of the tier's last 20 tasks, whatever the project | 25 minutes for each task, in a flow whose tasks took 50 to 75 |
| D3 | a worker past the usual time always has a tenth of it left | its end moves on at every look, and so does all that waits for it |
| D4 | the next task starts the moment the one before ends | the review and the launch between two tasks are never counted |
| D5 | the end is a time to the minute | a precision the numbers do not have |

331 plans of the last 21 days on one machine, replayed as they stood when they were sent (2026-12-29):

| the plan's end, where it came within 5 hours | real over predicted | typical error |
|---|---|---|
| today | 1.94 | x1.96 |
| as many at once as the flow runs, its own tasks first (D1, D2, D3) | 1.55 | x1.68 |
| and the pause between tasks (D4) | 1.36 | x1.63 |

The code as built, on the same plans: the real end is 1.29 times the predicted one within 5 hours, typical error x1.65 (before,
replayed the same way: 1.99 and x1.99); a single task's end 1.21 against 2.15.

What is left is mostly tasks added on the way, which no calculation sees. Half of the real ends fell between 0.9 and 2
times the prediction: that is the range to show (D5).

## Sizes

A tier says how hard a task is; a size says how much work it holds.

| size | when |
|---|---|
| **S** | one place, a known cause, one check |
| **M** | a few files, a clear way, tests |
| **L** | several parts together, or several rounds of proof (pictures, a running app, a release) |
| **XL** | something still to be understood: propose to split it |

`?` when it is not known, never a guess. A size is never written as a time: minutes come from what tasks of
that size really took.

**savvy-flow stands alone.** Backlog is a separate plugin, and a project may have neither the plugin nor a register:

| | who gives the size |
|---|---|
| no backlog, or work with no entry | the orchestrator, to each task as it plans |
| an entry with sizes | the same, starting from the size of the entry or of the phase under way: tasks that do not add up to it are a sign that one of the two is wrong |
| an entry with none | as with no backlog; nothing is asked and nothing is written back |

The other way round, backlog keeps its sizes with no flow installed. Neither reads the other's code or needs its version.

**What sizes are worth, measured.** 44 past tasks sized from the title and the first lines of the brief, the durations
unseen: M took 25 minutes in the middle (2 to 132), L 44 (19 to 147); rank correlation 0.31, by chance 2 times in 100. On
a single task the size did worse than the past durations alone (typical error x1.9 against x1.6), and at half weight
the same (x1.6). So a size starts with little weight in the times, and gains it only as the finished tasks of the machine
show that sizes tell them apart. Its first use is the idea of the work before it starts.

## Decisions

| # | decision | why |
|---|---|---|
| 1 | D1 to D4 are corrected first, without sizes | they are measured to help, and a flow with no size must be right too |
| 2 | the end is a range; a single task keeps "about" and its time | the range is the honest answer; one on every row would not be read |
| 3 | `size` is an optional field of a task in the `progress` tool, its criteria in the field's own description | one word a task, and the skill's text does not grow |
| 4 | the minutes of a size are learned from finished tasks: this flow's first, then the others' | no table of minutes to keep, and it follows the models as they change |
| 5 | in the register, a `Size` field of the entry, asked for by the gate, and `(M)` after a phase's name, optional | the entry's is enough to plan with; the dashboard shows both where they are |
| 6 | the size is proposed by who writes the entry, and the person corrects it | they see it when the work is still a line of text |
| 7 | `backlog-coherence` asks for the missing sizes: an entry in progress with none fails, one not started is listed; `?` counts as given | asked by the owner: each project's own session reads the message and fills them in. It is the gate run after every `add` and `done`, so no project has to call a new script; the split is the one `phase-tables` has |

**Rejected**: sizes in place of the past durations (the trial above); a time asked of the orchestrator for each task (a
guess to the minute, wrong for the reason of D5); sizes only in the register (a flow without backlog would have none).

## Phases

| phase | state | what it delivers |
|---|---|---|
| **P1** Times that hold (M) | 🔎 — built and published on 2026-12-29, to see in the real panel | D1 to D5 corrected, in the Gantt and in the worker's card |
| **P2** Sizes in the flow (M) | 🔎 — built and published on 2026-12-29, to see in a real flow | a size for each task, seen in the Gantt and in the card, its minutes learned; works with no backlog |
| **P3** Sizes in the backlog (M) | 🔎 — built and published on 2026-12-29, to see in the dashboard | a size for an entry and for its phases, on the dashboard, asked for by the gate where missing, taken as the start by a flow when there is one |

## Acceptance

- P1: on the plan above no more tasks run at once than the flow really runs, and a task past its usual time keeps an end
  that does not move at every look; on past plans the error is no worse than in the table. The card and the Gantt agree.
- P2: a flow with no backlog, and one with sizes on some tasks only, both work; a session recorded before still opens.
- P3: a register with no size gives the dashboard it gave before; the gate names each entry with none, says the field and the four
  values to write, and fails only for those in progress. A project keeps its version of backlog until it is updated there.
- Tokens: one word a task.
