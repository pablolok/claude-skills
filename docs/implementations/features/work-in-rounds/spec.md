# A long flow works in rounds

Entry: [[BKLG-006]].

## Intent

The owner, on 2026-12-29, looking at a flow of 50 workers on one board: something must stop a flow from queueing work
without end and without order. Then, on a first proposal that capped the plan: **no limit on the workers**. A flow
given a goal goes on without asking; what must change is how its work is ordered.

**Goals**

- Work found on the way is gathered, then opened as a round: a named group of tasks, with its workers.
- The panel shows one round at a time, the others folded to a line each, that a press opens and closes.
- No cap, no question, no gate.
- Fewer tokens, not more: fewer workers that start from nothing, fewer checks repeated.

**Not in this work**: a limit on tasks, workers or rounds; a new view; the budget rules, which stay as they are.

## 1. How it is built today

What that flow's log shows:

| What | Value |
|---|---|
| Tasks in the plan at the start, and at the end, about 12 hours later | 4, 36 |
| Times the plan grew on the way, by one to four tasks | 18 |
| Final checks, final fixes and last touches, one after the other | more than ten tasks |
| Look-ups added to the board after the flow was finished, in two days | 14 |
| Time shown by the panel | 51 h, nights included |

- **D1**: a defect becomes a task as soon as it is found, so the plan grows by one or two at a time and never closes.
  The cap of two returns holds for one task, not for the plan.
- **D2**: every group of fixes brings its own check, and a new worker reads the same files again.
- **D3**: the board has one level: 36 tasks are 36 chips of the same weight.
- **D4**: what runs after `finished: true` joins the finished flow's board, count and time.

## 2. The founding decision

| Option | What it costs |
|---|---|
| **A. Rounds, with no limit** (chosen) | a rule in the skill, one optional field in a call already made |
| B. A cap on the plan, past which the owner is asked | rejected by the owner: work given a goal must not stop to ask |
| C. Only fold the board | the picture is tidy, the work and its cost are the same |

## 3. Target

### The flow

1. **A goal first**: the plan opens with what must be true for the work to be done. It is what ends the flow, not a number.
2. **Gather, then fix.** What a check or a review finds is a line in a list, not a task. When the round's tasks are over,
   the list is freed of repeats and split by area.
3. **Open the round whole**, with a name that says what it is for. One worker takes all of an area's tasks; the
   worker who already knows the area is resumed, by the rules the skill has.
4. **One check per round**, at its end, on what changed.
5. **Serious defects make the next round; minor ones wait** for a single last round.
6. The flow ends when the goal is met. A request on something else is a new flow.

A defect that blocks a task under way is fixed in the round, as today. A small plan is one round, and nothing of this shows.

### The call

`progress` takes an optional `round`: the name of the round its `tasks` belong to, without a number, which the panel adds.
A new name closes the round before and opens this one. Without it, the panel is today's.

- A flow that sends its first `round` after it has tasks: those are round 1, with no name.
- The same name again, whatever its case and spaces, is the same round. A name used by a closed round opens a new one.
- `total` and `done` stay the whole flow's. A call that opens a round and gives no `total` gets `done` plus its tasks.
- A title is a task's address, for its runs and its check, so it is not used twice in a flow. A task sent again in a later
  round moves there, with its runs, and the answer says so in one line.

### What is a round's

- **A task**: of the last round whose call held it. Links between tasks of two rounds are kept, and drawn when both are open.
- **A run** follows its task. One that is no task of the plan (a search, a reviewer) is of the round open when it
  started, in that round's group "outside the plan", and counts in the flow as today.
- **Outside the flow**: a run started after `finished: true` that is no task of the plan. A finished task taken up again
  is still the flow's. This holds for a flow with no rounds too.

### The panel

```
┌ Orchestrator ──────────────────────────┐
│ Round 3 · 2 of 5 done · 14 of 17 in all│
└────────────────────────────────────────┘
 ▸ ✓ Round 1 · Forms and layout   4 · 52m
 ▸ ✓ Round 2 · Every area tried   8 · 1h
 ▾ Round 3 · Silent errors
   [chip]──[chip]     chips, figures and
      └──[chip]       wires as they are
 ▸ Outside the flow      6 agents · $1
```

The animated drawing the owner approved: [mockup](mockup/index.html).

- **Folded round**: a line with its mark, name, tasks and time. A press opens it, another closes it; the round under way
  can be folded too. What the user opened stays open while the panel redraws.
- **Movement**: when a round closes, its chips fold into the line. Nothing else is new.
- **A round with a failed task** shows it on its line.
- **List and Gantt** show the same rounds, with the same names, folded the same way.
- **What a line says**: the mark (delivered, failed, under way), "Round 2 · name", then the tasks and the time at work; the
  round under way says "2 of 5" instead. The name keeps its room: the time goes first, then the count.
- **What is open**: the last round, and nothing else, until a press says otherwise; also once the flow is finished, so that
  the board is not empty. A press holds until the next flow.
- **The orchestrator's line**: "Round 3 · 2/5 delivered · 14/17 in all"; the flow finished, "3 rounds · 17/17 delivered".
- **Too much opened by hand to be drawn**: the rounds pressed longest ago are folded again; the board never gives way to the
  list for that.
- **Outside the flow**: one folded line with how many and what they cost, out of the flow's count, cost and time.
- **Time**, in the header too, is the time with at least one worker at work, as `Spent` already counts it.
- **The chip's own "round 2"**, a task given back, becomes "attempt 2", in every view: two meanings of one word cannot
  stand side by side.
- A worker who walks from a chip of a folded round walks from that round's line.
- **Something at work outside the flow** shows the ring on that line, in every view.
- **List**: the same lines in the same order, each with its rows under it: at work, finished, planned. The line takes the
  place of the "Finished" heading; "Clear finished" stays, among the buttons at the top.
- **Gantt**: the same lines between the rows. The time runs over the open rounds only, so that the one under way is not
  squeezed by the hours before it; a folded round says its time in its line. What is outside the flow has its start and how
  long it took in words, with no bar, and does not move "Ended". A press holds in all three views: they share it.

## 4. Design decisions

| # | Decision | Choice | Why |
|---|---|---|---|
| 1 | What ends a flow | its goal | the owner wants it to go on alone |
| 2 | Who says which round a task is in | the orchestrator, by the round's name | the panel cannot guess it from titles |
| 3 | Where the rule is written | `references/rounds.md` of savvy-flow, read when a second round is in sight; `SKILL.md` has the pointer and does not grow | `SKILL.md` is paid at every step |
| 4 | A session's look-ups | kept, but apart | they cost money and must be seen, but are not the flow's work |

**What does NOT change**: a flow of one round, in all three views; how a worker is reused, reviewed or returned; the
gates; the other sessions' saved history, which reads as one round.

**The main risk**: a defect gathered and then forgotten. The list is written down, in the entry's doc when there is one,
and the flow cannot be finished with lines still in it.

## 5. Phases

| Phase | State | What it delivers |
|---|---|---|
| **P1** Rounds in the circuit | 🔎 — shipped in savvy-progress 1.39.0 on 2026-12-29; to see in the real panel | the `round` field, the folded lines, what is outside the flow set apart, the time at work |
| **P2** The rule | 🔎 — shipped in savvy-flow 2.8.0 on 2026-12-29; to see in a long flow | savvy-flow gathers, opens rounds whole, checks once per round |
| **P3** List and Gantt | 🔎 — shipped in savvy-progress 1.40.0 on 2026-12-29, to see in the real panel | the same rounds in the other two views |

P1 and P2 ship together: neither gives the owner the order asked for without the other.

## Acceptance

- With no `round` and nothing run after the end, the three views are identical, character for character, to the version
  before, but for the time in the header and the word "attempt".
- 40 tasks in six rounds, at 240, 340, 430 and 900 px: no text outside the panel, no source over 120,000 characters.
- A round opened by hand is still open after a redraw, and after the next round starts.
- A look-up run after the end changes neither the flow's count nor its cost nor its time.
- `savvy-flow/SKILL.md` is not longer than in 2.7.0.
- On the first long flow after the release: tasks per round, checks per round and cost, beside those of section 1.
