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
