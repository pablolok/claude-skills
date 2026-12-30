# Where the money went, and each tier's record ([[BKLG-003]])

The panel gives one cost for a flow, and it is wrong: it leaves out the orchestrator and the advisor, and prices the workers with an old
list. Nothing says which tasks cost more than they should, nor how a tier has done before, when the orchestrator picks one.

## Measured on 2026-12-29

26 sessions and 526 worker runs of the last 14 days, from the transcripts, at the official list prices of that day.

| part | cost | in the panel today |
|---|---|---|
| orchestrators | $2,962 (35%) | no |
| workers | $3,694 (44%) | yes, as $5,544 |
| advisor, called by both | $1,708 (20%) | no |

Codex's own cost is not in these figures.

| # | defect | what it does |
|---|---|---|
| D1 | the price list has no Opus 5.6: it is priced as Opus 5. Sonnet 5.5 and 5.6 cache reads are at twice their price, Fable 5.2 at that of 5.1, long Haiku 5.5 prompts at that of short ones | workers shown 50% above their cost |
| D2 | the advisor's tokens come apart from the step's, and are not read | a fifth of the spend is nowhere |
| D3 | the orchestrator's cost is in no figure of the flow | a third of the spend is nowhere |
| D4 | a one-hour cache write costs 2x the input, and is priced at 1.25x | orchestrators only: no worker used one |
| D5 | the record of a Codex relay holds the relay's model and cost, and often a time shorter than the job's: the host wakes the relay when Codex is done, and the panel took that for a new attempt | Sol reads as a Sonnet at $0.42 and 3 minutes |
| D6 | a stopped or failed run is not in the record | a tier looks better than it is |

What a second message to a worker cost cannot be told from the transcripts alone: a new task for a reused worker looks the same as a
return. The panel can tell, as it knows the plan. A report sent back for its check is cheap: 29 times, $0.33 each.

## Tried on 2026-12-29

A small mod in a command-line session read `$.agent.list()` and `$.session.usage()` after every model step. An agent's `cost` is there from its
first step, grows at each one, and goes on over its resumes: one resumed at $0.0073 went on from there. The session's cost holds the agents'. An agent
that has ended can leave the list, so its last reading has to be kept.

## Decisions

| # | decision | why |
|---|---|---|
| 1 | the cost of a Claude worker and of the session is read from Claude Code's own ledger (the agent's `cost` and `usage`, `$.session.usage().cost`) | it counts the advisor, retries and cache writes, and needs no price list; closes D1 to D4 |
| 2 | the price list is corrected and stays for a host with no ledger | the figure is then a floor, without the advisor |
| 3 | the orchestrator's part is what the session cost from the flow's start to its end, less its workers' | the ledger counts the session as a whole; what is done after the end is not the flow's |
| 4 | the money is told in five parts: orchestrator, tasks at the first round, further rounds, stopped before the end, outside the plan | each asks for a different remedy; the parts add up to the total |
| 5 | failed checks are a count, not a part | $0.33 each: a slice nobody would see |
| 6 | it stands under the Gantt, with the costliest tasks below, first round and further rounds apart | it is read at the end of a flow, where the plan already is |
| 7 | the record keeps, per tier and model: tasks, how many were accepted at the first round, median cost and time, stopped runs | medians: one run of $100 would move a mean |
| 8 | the orchestrator reads it on the `estimates:` line it already gets, in place of the mean cost of this session | no new call; the line must not grow past today's length |
| 9 | a Codex sample holds Codex's model, cost and time, relay included | closes D5 |
| 10 | the costs already recorded are dropped, times and rounds stay | they were taken with the old list |

Rejected: a cost for each command or step (no figure of the ledger is that fine), and a cap that stops a costly task (the owner wants flows
that go on by themselves).

## Phases

| phase | state | what it delivers |
|---|---|---|
| **P1** Costs that are true (M) | 🔎 — built on 2026-12-30, on the approved drawing; to see in the real panel | the ledger read for workers and session, the list corrected, the advisor counted |
| **P2** Where the money went (M) | 🔎 — built on 2026-12-30, on the approved drawing; to see in the real panel | the five parts and the costliest tasks under the Gantt |
| **P3** Each tier's record (S) | 🔎 — built on 2026-12-30, to see in real flows | first-round share, median cost and time per tier and model, over sessions, on the line the orchestrator already reads |

## Acceptance

- The parts add up to the total, and with no Codex in the flow the total is what `/cost` gained since the flow began.
- A flow with an advisor call shows a cost that holds it.
- The answers of `progress` and `budget` are no longer than today's.
- With no ledger the panel says what it can price and nothing breaks.
