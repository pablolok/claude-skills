# P1 History: implementation plan

**Goal:** after a worker is reused, its finished task stays finished and its cost stays in the total.
**Spec:** [spec.md](spec.md), sections 2 to 5. **Run by:** the session that wrote it, tests first. Files are under
`skills/savvy-progress/`.

## Constraints

- With no reuse in the session, every drawing is identical to 1.31.2.
- Gates, tier estimates, the running count and the reconcile read `agents` alone.
- State saved by an older version has no `past`, in the store and inside `shown`: both read as an empty list.
- `past` holds at most 200 rows, never one that is running.

## Interfaces

In `types/index.d.ts`: `PastRun = AgentRun & { isTask?: boolean }` (its title was a task of the plan when it was
replaced), `PluginState.past: PastRun[]`, `PaneView.past?: PastRun[]`. In `hooks/register.tsx`:

| Name | What it does |
|---|---|
| `retired(a, at, isTask): PastRun` | the row as it goes to `past`: `running` becomes `done` ended at `at`, live-only fields leave, its id gets `@startedAt` so that it never equals the live row's |
| `nextTask(a, title, plan): { description, round, stepNote? }` | the resume rule: a title of the plan, or a row outside it, renames the row; any other title is a further round that keeps the task and takes the title as its note |
| `keepPast($, rows)` | appends to `past`, cap 200 |
| `movedOn(past, list): PastRun[]` | the plan tasks held in `past` with no live row, the last row of each |

## Tasks

- [x] **Rows are kept.** Both write points (`agent.spawn` with `resume`, `beginQueuedTask`) use `nextTask`, and keep the
      replaced row when `hasClaudeUsage`. A new flow empties `past`. `refreshCodexUsage` wants the status files of `past`.
- [x] **The panel reads them.** `showPanel` copies `past`; `totals` and `plannedOf` get `[...past, ...agents]`; Finished,
      the compact panel, the empty state and the bar's `×N` get `movedOn` in front of the live rows. "Clear finished"
      (button and tool) marks `past` too.
- [x] **Checks.** Mod tests, `claude plugin validate`, type check, `tests/`, the diff read line by line.

## Cases the tests pin

1. Reuse on a plan task, through either write point: Finished, Planned and cost.
2. A follow-up on a plan task keeps the title, adds a round and a note, and never a second line.
3. No plan, or a row outside it: renamed as today, no new line, its cost still counted.
4. A Codex task keeps its cost after its relay moves on.
5. Clearing, a new flow, a dismissed bar, a row replaced while running, a row that had not started, the cap.

# P2 Circuit: implementation plan

**Goal:** one press shows the flow as a circuit: chips, wires, models, states, message lines. Nothing travels yet (P3).
**Spec:** [spec.md](spec.md), sections 3 and 4. **Run by:** the session that wrote it, tests first.

## Constraints

- The List's drawings, the bar and the compact panel do not change.
- `hooks/circuit.ts` has no `$`, no clock, no theme and no language of its own: `register.tsx` hands it resolved rows.
- The source holds no text that changes with the clock (no elapsed time), so an idle second redraws nothing.
- Any failure to draw, an error or a source over the limit, shows the List with one line saying why.
- State saved by an older version has no `plan`, `lead` or `view`: it reads as the flow's own tasks, no model and the List.

## Interfaces

| Where | Name | What it is |
|---|---|---|
| `hooks/text.ts` | `FONT`, `xml`, `textWidth`, `fitText` | moved out of `register.tsx` so that both drawings measure text alike |
| `hooks/circuit.ts` | `boardOf(tasks, runs, words): Board` | rows to chips, worker letters and messages; drops dependencies that dangle, repeat or close a loop |
| | `layoutOf(board, W, isFolded): Layout` | a level per dependency depth, a box per chip, a lane per wire |
| | `isDrawable(tasks): boolean` | false for a plan with too many links to fit, told before the board and the layout |
| | `circuit(board, W, look): { source, height } \| null` | the drawing; folded past `SOURCE_LIMIT`, `null` when still too long |
| `types/index.d.ts` | `PluginState.plan`, `.lead`, `.view`; `PaneView.plan?`, `.lead?` | the flow's tasks so far, the main session's model, the picked view |
| `plugin.json` | option `view`: `list` (default) or `circuit` | keeps the pick across sessions |

## Rules the spec left open

- Tasks that share a title share its rows, as in the List; the worker sits on the first.
- Outside the plan there is one chip per worker, for its latest work there, and one per task a re-plan dropped.
- The orchestrator drops accepted tasks from its calls and renumbers the rest, so `mergedPlan` adds each call to the
  board plan instead of replacing it: a started task stays with its wires, one never started goes when a call leaves it
  out. The bar and the List's Planned section read what the last call sent, so a chip's number can differ from the List's.
- `isTaskOf` reads the board plan, so a follow-up after the bar is dismissed still counts as a round of its task.

## Tasks

- [x] **Text module.** Move, no change in behaviour: the mod's tests stay green.
- [x] **Board, layout, drawing.** `hooks/circuit.test.ts` first.
- [x] **Panel.** Atoms, option, switch, fallback; README, both languages.
- [x] **Look.** Drawings opened as images in a browser: small, large and long-titled plans, four widths, several themes.

---

# P3 Movement: implementation plan

**Goal:** the eye sees who is sent where: a new worker walks out of the orchestrator, a reused one walks from its last task
to the next, letters travel both ways, and dots run along the wires that feed work in progress.
**Spec:** [spec.md](spec.md), section 3 point 6.

## Constraints

- The List, the bar, the compact panel, the gates and the counts do not change.
- `hooks/circuit.ts` stays pure: the time comes in as `at`, and nothing outside a trip follows it. The panel passes the
  clock's own time, not its copy's: the copy can fall back, and a trip already landed would start again. With no trip under way,
  the source a second later is the same.
- A redraw reloads the image, and every CSS animation in it starts over. A trip therefore says how much of it has passed,
  in whole seconds, as a negative `animation-delay`: the picture goes on from where it was at each one-second tick.
- The rest position is the end position: with `prefers-reduced-motion`, or once a trip is over with no redraw, the worker is
  on its chip and the letter is not there.
- No motion is worth losing the drawing: too long with its trips, the board is drawn still before any level is folded.

## Interfaces

| Where | Name | What it is |
|---|---|---|
| `hooks/circuit.ts` | `MOVE_MS = 2000` | how long a trip lasts, from its event |
| | `Trip { kind: 'letter' \| 'walk', worker, from, to, at, state? }`, `Board.trips` | every trip of the flow; `from` and `to` are chip ids, `null` the orchestrator; `state` is the end a reply reports |
| | `lastMoveAt(runs): number` | when the last start or end was, 0 with no run |
| | `circuit(board, W, look, at)` | draws the trips under way at `at` |
| `hooks/register.tsx` | the one-second tick | in the Circuit view, `now` goes on until `lastMoveAt + MOVE_MS`, also when nothing runs |

## Rules the spec left open

- **Which trips.** A worker's first row: it walks from the orchestrator, with no letter. A row on another chip than its last
  one: it walks from there, and a letter goes from the orchestrator to the new chip; both take the same two seconds. A row
  on the same chip (a further round, or new work outside the plan): the letter alone. A row's end: a letter back, green when
  delivered, red when failed. A worker walks only to the chip it sits on now; its chip's seat stays empty meanwhile.
- **Way.** Letters follow the orchestrator's line to the chip. A worker follows the wire between the two chips when there is
  one, otherwise the orchestrator's lines, along the gutter alone when both chips are in one row. A chip folded away counts
  as the orchestrator, and nothing travels to one.
- **How.** One `@keyframes` per trip, `translate` at each corner with its share of the distance. The walker carries its letter.
- **Wires.** The dots run where the source is delivered and the target is being worked on, one period a second.
- Chips do not slide when the layout changes: the drawing does not know the one before it.

## Tasks

- [x] **Trips and dots.** `boardOf`, `circuit`, the tick; tests first.
- [x] **Look.** In a browser: a trip at every quarter of its way, the redraw in the middle of it, reduced motion, CPU
  (15 s a run, with trips and dots: 2.5 s against the list's 2.1 in classic, 3.3 against 6.5 in christmas).

## P3b Smooth movement and the egg

Seen in the real panel on 2026-12-28: letters and walkers jump, and a figure at its chip jumps too. The drawing is one image. Each
second a new source replaces it, so every animation starts again: a trip from the second the clock gives, a figure from its first step.

**Two layers.** The board (chips, texts, bars, wires, messages) keeps changing with the clock and holds nothing that moves. Over it, in an
absolute Box at the same corner, a second drawing of the same size and no background holds all that moves: figures with their letters,
trips, the dots on busy wires. Its source changes only when a run starts, ends or changes its state, never with the clock.

- The newest trip starts from its beginning when the drawing appears. Others still under way at that moment go on from where they were.
- A trip ends in its place and stays there: the figure that arrived is the figure at the chip, with no redraw at the landing.
- A trip leaves the source once it is 30 s old, or at the next event after its end: a pane opened later does not replay it.
- No tick is needed for a trip to land.

**The egg.** A **new** worker comes out of the orchestrator inside an egg in its tier's color. The egg rolls along the line (1.6 s, easing out),
rocks at the chip while a crack grows (0.6 s), then opens: the two halves fall aside and fade, and the figure comes up with a small bounce
(0.6 s). A worker **sent again** to a new task is already born: it walks, as today. In the christmas costume the egg is a tree ball.
With reduced motion the figure is simply at its chip.

- [ ] Two layers, trips from their beginning
- [ ] The egg
- [ ] Frame by frame in a browser: no step backwards, no jump, over ten seconds of redraws

## P6 Worker card and Gantt

Ahead of P4 at the owner's word (2026-12-28). The approved look is [mockup/card.html](mockup/card.html): press the
orchestrator or a worker. Its data is invented; the layout, the colours and the order of the sections are the spec.

**What opens what**

- A press on a worker's chip opens its **card**, a press on the orchestrator opens the **Gantt**, a press on a Gantt row
  opens that worker's card. **Back** returns to where the press was. The list's rows open the same card.
- The press zone is a plain `Button` in a `position: "absolute"` Box over the chip. Its offsets are in character cells, so
  the first step is to prove, in the desktop app, that a cell has a fixed size in pixels. If it does not, a row of
  buttons with the workers' letters goes under the drawing.
- A worker that ended keeps its card. A task nobody has taken has none.

**What the panel has to remember** (`hooks/trail.ts`, pure; one trail per run, in an atom of its own that only an open card
or Gantt reads, so the list and the circuit are not redrawn by it)

- Spans of time by kind: reads, edits, commands. A gap of 3 s or more is drawn as thinking. Neighbours of one kind closer
  than that are one span. At most 120: over that, the shortest gaps close first.
- Files: the last two parts of the path, reads and edits counted. At most 40, the least touched go in one "others".
- Commands: the program and its subcommand only, never its arguments (they can hold a secret), with the last 12 outcomes.
  At most 12 commands.
- The last five actions, for the screen in the card.
- How long a finished task took, by tier: the last 20 of each, kept across sessions.
- For a Codex relay, the files and commands Codex itself reports in its log, through the status file its relay writes.

**The forecast** (`hooks/forecast.ts`, pure)

- A task takes the median of its tier; with none, the median of all; with none at all there are no times: the Gantt draws
  the order alone and says so.
- What is left of a running task: from its steps when at least two are closed, otherwise the median less the time spent,
  and never less than a tenth of the median.
- A waiting task starts when the last task it waits for ends. A failed one is estimated as done again from now.
- The chain that decides the end is the one with no slack; it is drawn in gold, and named in one line.
- Every estimate is dashed and says "estimate". A file a worker will touch is never guessed.

**Drawings**: `hooks/card.ts` and `hooks/gantt.ts`, pure like `circuit.ts`, same limits (131,072 characters, 240 to 900 px,
both languages, reduced motion). Class and keyframe names carry a prefix of their own: the figures already use the short ones.

- [ ] **Remember.** Trails and durations.
- [ ] **Foresee and draw.** Forecast, card, Gantt.
- [ ] **Open.** Presses, Back, the atom of what is open.
- [ ] **Look.** In a browser at 340 and 900 px, then in the real panel.
