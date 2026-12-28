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
