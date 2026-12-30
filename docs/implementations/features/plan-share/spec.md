# The cost as a share of the plan

[[BKLG-014]]. Asked by the owner on 2026-12-30: beside the dollars, how much of the plan a flow used.

## What was measured

On 2026-12-30, on one machine's own records of the last days, percent of a window for each estimated dollar:

| Plan | 5 hours | Week | How steady |
|---|---|---|---|
| Claude, all sessions together, 23 to 30 December | 0.33 to 0.43 | 0.033 | the same in 29 windows; the windows before it, from 5 to 21 December, went from 0.4 to 29 and are not explained |
| Codex, 22 to 30 December | 12 to 17, mostly 13 | 2.0 to 2.5 | the same in 12 windows |

**The panel's own figure is too high today.** It divides what the window moved by what its own session spent, but every session moves the
window: on the same day it gave 2.1 for each dollar, against 0.38. The `estimates` line given to the orchestrator carries that error.

**One session can still find the true value.** The spend of others only raises the figure, so the lowest one seen is the nearest. Counting only stretches where
the window moved 5 points or more, 8 sessions gave a lowest of 0.36 and a first quarter of 0.41 over 37 windows. The week is less sure: 0.041 from 7 sessions.

**The new measure, replayed** on 615 real readings of 14 sessions, 23 to 30 December: 0.37 to 0.43 for the 5 hours (true: 0.33 to 0.43) and
0.028 to 0.036 for the week (true: 0.033), from the first window it could measure on.

## The design

- **How the value is found.** A stretch starts at a reading where the percent has just risen and ends at a later rise of the same window; its value is the
  points moved for each dollar spent in between. It counts from 5 points for the 5 hours, 2 for the week. For Claude the dollars are the session's own; for
  Codex, those of one status file, whose cost is known at its end. Each window keeps its lowest value, the last 20 windows are kept, 14 days
  at most, and the lowest of them is used, the second lowest from four windows on, so that one wrong low
  measure does not rule for two weeks. A stretch counts from $0.50 spent.
- The share is the dollars of a family times the lowest percent for each dollar seen lately for that family and window, kept between sessions. It is told apart
  by family, as two plans do not add up, and marked as an estimate.
- Shown beside the dollars, nothing to choose: in the header's cost, under "Where the money went" (5 hours and week for each family), beside
  the costliest tasks and on the worker's card (5 hours).
- Where there is no room, or no value yet, the dollars stay alone as now. Over 100% of the 5 hours the week is said instead, and the label over the figures names
  the window.
- Figures are whole from 2% up, to a tenth under it. A task paid from both plans shows the greater share, and none while one of the two is not known.
- Codex is measured once for each relay, from the status written after its last reading of the plan: before it, the cost stands beside an old percent.
- The `estimates` line uses the same value, with no word more.

## Phases

| Phase | State | What it gives |
|---|---|---|
| **P1** The true value (M) | 🔎 — published on 2026-12-30, to see in the real panel | the lowest percent for each dollar, kept between sessions, for Claude and Codex; the `estimates` line corrected |
| **P2** The share in the panel (M) | 🔎 — published on 2026-12-30, to see in the real panel | the share beside the dollars in the four places |

## Acceptance

- With several sessions at work, the 5-hour percent for each dollar is within a fifth of the one measured from all of them.
- The dollars are as now everywhere; with no value there is no share and no empty room.
- The answers to the orchestrator are no longer than now.
