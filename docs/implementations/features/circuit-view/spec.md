# Circuit view for the savvy-progress panel

Entry: [[BKLG-001]]. The mock-up the owner has seen is in [mockup/index.html](mockup/index.html): open it in a
browser. Its data is invented. It fixes the look (chips, wires, letters, crabs, colours, spacing); its tool stations,
queues and board are not part of this work.

## Intent

The list says what each worker is doing. It does not show who depends on whom, what passes between the orchestrator
and the workers, or that a worker moved from one task to the next. The Circuit view shows those three things with the
same crabs, beside the list and never in its place.

**Goals**

- One press switches between List and Circuit. The header (cost, tokens, time, plan usage) is the same in both.
- A task is a chip, a worker is a crab. A reused worker walks to its next task; a new one comes from the orchestrator.
- Every chip names its model, and its effort where the list knows it, in the words the list uses (a planned Codex task
  has no effort until it runs).
- No extra model tokens to draw it.

**Not in this work**

- Who holds a shared tool and who queues for it, and the notes board. Nothing records either today: savvy-flow has to
  write them first. The view leaves them out rather than guess from command names.
- Any change to how savvy-flow plans, routes or reuses workers.

**Anti-goals**: roles or drawings that limit which workers can be created; a panel that costs more to redraw than the
list does now.

## 1. How it is built today

Line numbers are those of `skills/savvy-progress/hooks/register.tsx` at 1.31.2.

```mermaid
flowchart TD
  subgraph events[Session events]
    A[Agent, agent.spawn]
    S[SendMessage, turn.step]
    P[progress and step tools]
  end
  subgraph state[Plugin state]
    F[flow: plan]
    G[agents: one row per worker]
    V[shown: copy, once a second]
  end
  subgraph draw[Panel]
    H[header]
    L[list]
  end
  A --> G
  S -->|replaces the row| G
  P --> F
  P --> G
  F --> V
  G --> V
  V --> H
  V --> L
```

- **D1 — A reused worker erases the task it had finished.** A row belongs to a worker, not to a task. A resume writes a
  new row over the old one (`agent.spawn`, 2553-2588; `beginQueuedTask`, 2004-2017). `plannedOf` (1375) then finds no
  row with the finished task's title and lists it as planned again. Reproduced by calling `plannedOf`: with worker 1
  done on "API ordini", the planned list is `["Esporta"]`; once the same worker is resumed on "Esporta" it is
  `["API ordini"]`.
- **D2 — The same resume removes money from the total.** The new row starts at `costUsd: 0` (2017, 2583) and `totals`
  (1388) adds up only the rows that exist. Reproduced with the panel's own header: $2.40 before the resume, $0.05 after
  the worker's next step.

The Circuit cannot be drawn over D1: it needs to know which tasks a worker has already done.

Measured on this machine's own sessions (last 25 days, counts only):

| What | Value |
|---|---|
| Tasks in a plan: median / 90th percentile / largest | 2 / 11 / 48 |
| Dependency levels: median / 90th percentile / deepest | 2 / 5 / 23 |
| Resumes whose `summary` is a task title of the plan | 271 of 1,156 |
| Launches whose `description` is no task title of the plan | 427 of 1,813 |

So most resumes are a further round on the same work, and a quarter of the launches are outside the plan. Both must
have a place in the drawing. (Plan sizes count every `progress` call that carries tasks, so a plan sent again counts
again.)

## 2. The founding decision: where the history comes from

| Option | What it takes | Cost |
|---|---|---|
| **A. Keep the replaced row** (chosen) | a second list, `past`, that receives the row a resume is about to replace | two write points; every reader decides whether it wants the past |
| B. One row per task instead of per worker | `agents` changes meaning | the reconcile, the running count, the tier estimates and the tests that seed rows all read a row as a live worker |
| C. Rebuild it from the transcript when drawing | nothing stored | reads the whole session on each redraw, and a compaction can lose it |

A repairs D1 and D2 for the list as well, and leaves every gate reading exactly what it reads now.

## 3. Target

```mermaid
flowchart TD
  subgraph state[Plugin state]
    F[flow: plan]
    G[agents: live rows]
    O[past: replaced rows]
    K[board plan: tasks so far]
    M[panel.view]
  end
  subgraph pure[circuit.ts, pure]
    B[board: tasks, workers, messages]
    Y[layout: levels, chips, wires]
    D[draw: SVG text]
  end
  G -->|on resume| O
  F --> K --> B
  G --> B
  O --> B
  B --> Y --> D
  M --> R{view}
  R -->|list| L[list as today]
  R -->|circuit| D
```

1. **`past`** is an atom of `AgentRun[]`, newest last, at most 200 rows like `agents`.
   - Both write points append the old row before replacing it, when it had any usage (`hasClaudeUsage`, 1236, not
     `steps > 0`: a row can get its cost at the end of the turn, 2701).
   - A row replaced while it still reads `running` is stored as `done`, ended now: a new turn starts only after the one
     before has ended. A failed row stays failed. `past` therefore never holds a running row.
   - It is emptied where a new flow drops the finished rows (2394), under the same condition: the new flow counts from
     zero, as today.
   - `refreshCodexUsage` (1177) also keeps the status files named by `past` rows, or a Codex task would still lose its
     cost.
   - **The board plan** is a second atom: the flow's tasks so far. The orchestrator drops each accepted task from its
     next `progress` call and numbers the rest from 1 again, so the last call alone would lose the finished chips and
     their wires. Each call that sends tasks is merged into the stored ones, matched by title: a task it leaves out stays
     if it was started (it has a row) and goes if it never was; `after` holds positions in the stored plan. It outlives
     the flow, so the Circuit keeps its wires after the bar is dismissed (3017) or the flow is closed and the plugin
     reloads (2330). A new flow empties it.
2. **`circuit.ts`** is a new module with no `$` and no clock: `(plan, agents, past, at, width) → { svg, height }`. The
   same input always gives the same drawing, so tests need no engine.
3. **The board** turns rows into chips:
   - a plan task is a chip, with the rows whose title matches it (`norm`, 1332);
   - a resume whose summary is no task title, of a worker whose current row is a plan task, is a further round of that
     task: the row keeps the task's title and takes the summary as its note. This is written in the row itself, so the
     list shows it too. With no plan, or on a row outside it, the summary becomes the title as today;
   - a chip's round is counted from its rows, because `round` restarts at 1 whenever the title changes (2016, 2568);
   - a launch outside the plan is a chip of its own with no dependency wires, in a last group, "Outside the plan";
   - with no plan at all, every chip is in that group.
4. **Chip states** use only what is known: planned (names the tasks it waits for), running, waiting on its own
   background work (`isWaiting`), delivered, failed. "Delivered" is the worker's report, not the orchestrator's
   acceptance: `progress` sends how many tasks are accepted, not which.
5. **Messages** are derived, not stored: a row's start is a letter from the orchestrator (a new task, or a further
   round), its end is a letter back (delivered or failed). The last four are written under the circuit. A worker woken with no
   new row (its background work ended, a message without a summary) shows as running again and sends no letter.
6. **Movement** is a function of `at`: a letter or a walk lasts two seconds from its event, and the one-second
   tick keeps `now` moving until it lands, even when nothing runs any more (today it stops, 2345). Endless motion is CSS with
   periods that divide one second, as the figures already do. `prefers-reduced-motion` shows the end positions.

### What the owner sees

```
┌ Nuovi ordini ───────────────────────────┐
│ Costo      Token       Tempo            │  unchanged header
│ Claude 5h ▓▓▓░ 7g ▓▓░   Codex 5h ▓░ …   │
│ [Comprimi] [Lista | Circuito] [tema] …  │
│ ┌ Direttore   Opus · high     2/8 ────┐ │
│ └──┬──────────────────────────────────┘ │
│  ┌─┴ 1 ──────────┐   ┌ 2 ─────────────┐ │
│  │ 🦀A API ordini ├──▶│    Esporta     │ │
│  │ ▓▓▓░  Opus·high│   │ aspetta 1      │ │
│  └────────────────┘   └────────────────┘ │
│ Messaggi: Direttore → A nuovo compito   │
└─────────────────────────────────────────┘
```

## 4. Design decisions

| # | Decision | Choice | Why |
|---|---|---|---|
| 1 | Default view | List; the pick is kept across sessions in a `view` option, like `theme` | nothing changes for who does not ask |
| 2 | Terminal, editor, phone | List only; the switch shows only where the surface is `desktop` and has `Svg` | the view is a drawing |
| 3 | Collapsed panel | as today, whichever view is picked | it already answers "how many" |
| 4 | Worker letters | A, B, C… by first launch in the flow, then AA | short, and stable through a reuse |
| 5 | Long plans | when more than 9 chips are shown, a level with nothing running is drawn as slim one-line chips | the drawing stays short where work is |
| 6 | Limit of the drawing | each costume is defined once in the SVG and reused; past 120,000 characters, finished levels fold into one "N finished" line; if that is still too long, the list is shown with one line saying why | the host refuses a source over 131,072 characters |
| 7 | Finished list, compact panel, the bar's `×N` | count a task held in `past` as finished, through one shared helper | with D1 fixed it would otherwise be nowhere; the three must agree |
| 8 | Rounds on one task | the replaced row counts for the cost, never as a second line | one task, one line |
| 9 | Tier estimates and gates | keep reading `agents` alone | the estimate appears in the budget gate's refusal; a view must not change it |
| 10 | Orchestrator's model | the last main-session `turn.step`'s model and effort; no name until one is seen | already passing through the plugin |
| 11 | CPU and memory | one long-lived `node` child printing a line every 2 seconds, alive only while the Circuit is on screen and a worker runs; no `node`, no strip. Measured alone: 51 MB of memory, 30 ms of CPU in 8 seconds | a new process per sample would cost more than the figure is worth |
| 12 | Role | an optional `role` on a `progress` task, free text, at most 16 characters; without it the chip shows the tier | a label only: no gate or route reads it |
| 13 | "Clear finished" | belongs to the List; the Circuit keeps every chip until the next flow | removing a chip would cut the wires of the tasks after it |
| 14 | Long titles | a chip's title takes two lines when one is not enough; every open chip of the drawing then grows by the same amount | real task titles run to 50 characters, and a cut title hides what the task is |

Decisions 1 to 14 are the designer's proposals; approving this document approves them.

**What does NOT change**: the look of the list, the bar and the compact panel (after a reuse their counts become right),
the gates, `step`, the savvy-flow rules on reuse and rotation.

**The main risk**: `past` read by mistake as live work. A row in `past` must never count as running, reach
the `$.agent.list` reconcile, or enter a tier estimate. The tests hold a costly past row and expect the same running
count, the same estimates and the same gate answers, wording included.

**Weight.** In the mock-up at 430 px, 16 tasks average 74,000 characters a second and peak at 100,000, against about
148,000 for sixteen worker rows of today's list; producing the text takes 0.3 ms. The host's own cost of drawing it is
not measured yet: phase 2 closes only with that number.

## 5. Phases

| Phase | State | What it delivers |
|---|---|---|
| **P1** History | ✅ — shipped in 1.32.0 ([plan.md](plan.md)); in use in real flows since, no fault seen by 2026-12-30 | the list is right after a reuse: finished tasks stay finished and the total keeps their cost (D1, D2) |
| **P2** Circuit | ✅ — shipped in 1.33.0 ([plan.md](plan.md)); in use in real flows since, no fault seen by 2026-12-30 | the switch and the still drawing: chips, wires, models, states, message lines. First phase that gives the owner what was asked |
| **P3** Movement | ✅ — shipped in 1.34.0 ([plan.md](plan.md)); in use in real flows since, no fault seen by 2026-12-30 | letters travel, reused workers walk, new ones come out of the orchestrator |
| **P3b** Smooth movement and the egg | ✅ — shipped in 1.35.0 ([plan.md](plan.md)); in use in real flows since, no fault seen by 2026-12-30 | movements no longer jump at each redraw; a new worker arrives in an egg that hatches at its chip |
| **P6** Worker card and Gantt | ✅ — shipped in 1.35.0 ([plan.md](plan.md)); in use in real flows since, no fault seen by 2026-12-30 | press a worker: what it is doing, its past and its future, the files it worked on; press the orchestrator: the whole plan over time |
| **P6b** When each task ends | ✅ — goes out with P1 of [[BKLG-004]]; in use in real flows since, no fault seen by 2026-12-30 | the estimated end of every task under way or waiting, in the Gantt's rows and on the worker card's timeline; a task past its usual time says so instead of giving a time that keeps moving, and the tasks after it say "after 3". One time per task in every drawing: before, the card and the Gantt rounded the present differently (12 minutes apart in a trial), and the card's only written time was the end of the task after the worker's, which read as the worker's own |
| **P4** PC strip | 📋 | CPU and memory under the orchestrator, with the last 30 seconds. First step: prove that `$.process` answers in a desktop session (its types say "CLI only", and this plugin has never used it); if it does not, the phase is dropped |
| **P5** Roles | 📋 | the optional label, and one line in the savvy-flow skill telling the orchestrator it may set it |

Each phase is a release of its own and can be the last one. P5 touches two plugins; the others only savvy-progress.

## Acceptance

- Worker finishes task 1 and is resumed on task 2: task 1 is in Finished, only task 3 is Planned, and the header's cost
  is the sum of both. The test fails on 1.31.2.
- A resume of a plan task with a summary that is no task title: the list row keeps its title, with the summary as its
  note; the chip gains a round; no new chip appears.
- The same for a Codex task: its cost is still in the total after its relay takes another task.
- Dismissing the bar leaves the Circuit's chips and wires as they were.
- Plans of 0, 1, 16 and 48 tasks, at 240, 340, 430 and 900 px: no source over 131,072 characters, no chip over another,
  no text outside its chip.
- List view: with no reuse in the session, its drawings are identical, character for character, to 1.31.2.
- Gates, tier estimates and running count are the same with and without rows in `past`, wording included.
- During a real flow in the desktop app, the CPU time of the app over five minutes with the Circuit open is not above
  that with the List open. The owner looks at the view in that same flow.
- With reduced motion on, nothing moves and every state is still readable.
- P4: closing the panel, going back to the List or the last worker ending leaves no `node` child behind.
