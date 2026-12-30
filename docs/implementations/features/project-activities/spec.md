# savvy-progress and savvy-flow: a timeline a project can trust

[[BKLG-013]]. Asked by the owner on 2026-12-30, on a real flow whose Gantt could not be read and whose end was hours too
soon. The plugin stays generic: a project says only what is specific to it.

## What was seen

A flow of 163 tasks, 153 delivered, open since the morning before, with no rounds.

| # | defect | what it did |
|---|---|---|
| D1 | one straight scale from the first run to the foreseen end (`timedChart` in `hooks/gantt.ts`) | 27 hours already over took nearly all the width; the nine tasks drawn as still open were slivers in a corner |
| D2 | the usual time is the tier's, whatever the work and the project (`forecast.ts`, `record.ts`) | 16 minutes for each task, where the kinds of work below take from 25 to 117 |
| D3 | a second attempt is not foreseen | a piece took 97 minutes, was returned, and took 73 more |
| D4 | a task that waits for the person looks like any other | it was given a clock time, though nobody knew when the answer would come |
| D5 | a size moves nothing before 15 finished tasks had one, 5 of them the same | sizes were given to every task, and no time changed |

The same flow's single attempts, on one machine, 2026-12-29 and 30:

| kind of work | minutes of one attempt |
|---|---|
| still poses | 23, 28 |
| a new movement | 55 to 117 |
| a movement corrected | 48, 59, 73 |
| export | 75 |

A new round starts a scale of its own, so it eases D1, but only when the orchestrator opens one.

## What was measured

On 2026-12-30, on past worker tasks (first attempts, Codex relays left out). "Total" is the foreseen times added up, against the true ones.

| how the time of a task is foreseen | all projects, 1,162 tasks | the project of this case, 246 tasks | its last 107 |
|---|---|---|---|
| today: the median of the tier | one task ×1.72, total 80% | ×1.53, total 87% | ×1.76, total 80% |
| the mean of the same tasks | ×1.71, total 97% | ×1.50, total 96% | ×1.72, total 89% |
| the mean of the activity, from 4 tasks on | – | ×1.66, total 98% | ×1.96, total 98% |
| the two mixed, the tier's mean counting as 8 tasks | – | ×1.53, total 97% | ×1.69, total 94% |

- The activities were given to 260 tasks by the session that planned them, from titles and memory, with no times looked up; it had
  seen the times of the last 16.
- **The end comes too soon because of the median**: a few long tasks weigh on a sum and not on a median. The mean mends it in every
  project, with nothing to configure.
- **Times by activity do not pay**: within one activity a task takes from 10 to 212 minutes. Written minutes would guess no better.
- The same change replayed on 343 past plans with the panel's own code: what is left of a task under way was foreseen at 80% of the true time and
  is now at 103%; the end of a plan at 87%, now at 96%, with the same error on one. Half of the 91 plans carried through ended between 0.7 and 1.8
  times the prediction.
- What did change a forecast in that flow: poses shown to the person, with no answer for hours, while the Gantt gave clock times to
  all that came after.

## The design

**What the plugin does by itself, in every project**

1. The usual time of a task is the mean of the past ones, no longer the median, and so is what is left of a task under way. The range given
   for the plan's end goes from 0.7 to 1.8 times the time left.
2. A long flow folds in rounds by itself: with ten tasks accepted in a round and three or more open, the panel opens the next round with the
   open ones, under the same name. The round before folds to one line and no longer stretches the scale; a press opens it, with all it did.
   Nothing is stopped or asked. The row of finished tasks that nobody could open goes.
3. A task whose result goes to the person has a mark, `asks`, in the plan. What comes after it has no clock time: "1 h 30 after your
   yes", in its own color, and so does the plan's end. The answer has come when the task is accepted, or one after it starts. What needs no yes
   is foreseen before what does.

**What a project may say of itself**, in `.claude/savvy-progress.json`, optional and shared through git:

```json
{
  "activities": {
    "poses": { "description": "still poses, to be approved", "asks": true, "uses": ["editor"] },
    "deploy": { "description": "a release to production", "asks": true, "uses": ["production"] }
  },
  "resources": { "editor": 1, "production": 1 }
}
```

- `activities`: the kinds of work of that project. The description lets two planners pick the same name. `asks`: its result always goes to
  the person; a task may say otherwise. `uses`: what it needs.
- `resources`: how many tasks at once each one bears. Two tasks that need the same single one are never foreseen side by side.
- A task names its activity in the plan, one word beside its size. A name the file does not have is told to the orchestrator, never refused.

**Not in the file**: minutes and rounds (measured: no gain, and they go stale), tiers, models and budget (the account's), hours of work, memory
and paths of one machine.

## Decisions

| # | decision | why |
|---|---|---|
| 1 | the mean ships before any configuration | the largest gain, for every project, at no token |
| 2 | no minutes by activity, written or learned | tried with real labels: worse on one task, no better on six |
| 3 | the file says facts, not guesses | "poses need a yes" and "there is one editor" stay true; minutes do not |
| 4 | the past folds in rounds, never cut or hidden | the owner's choice on 2026-12-30, seeing rounds in use; one way to fold, for every flow |
| 5 | activities on tasks, not on phases | a phase mixes kinds of work |
| 6 | no file, or a task with no activity: as without it | the plugin is for any project |

## To settle while building

- `uses`, replayed on 2026-12-30 on 107 past plans of the project of this case. The first labels were too wide (they took every pose and
  movement as work in the editor): 12 tasks moved, the mean miss from ×1.66 to ×1.86. With the project's own correction, only the sessions in the
  editor, **one** task moved, and for the worse. The same plans foreseen one task at a time: 59 tasks moved, 18 closer, the miss from ×1.92 to
  ×2.35 before 25 December and from ×1.79 to ×2.55 after it, when the project did work one task at a time. By the rule set here `uses` and
  `resources` are dropped, as the owner agreed on 2026-12-30.
- Without them the file only says which kinds of work need a yes. A line in the project's own instructions says the same with no new file:
  savvy-flow reads it when it plans and marks those tasks `asks`. Agreed by the owner on 2026-12-30: P3, no file.
- The session that works on that project agrees on both (2026-12-30): it knows of no project rule lost after a compaction, though the rule is young. The line has to be
  narrow, for example "the owner approves the still poses before the motion is made": not every movement waits for a yes.
- What it repeats by hand most is no project matter: one worker at a time, started only while the week's use is at or under an even line. It may
  become a budget policy of its own. Not asked by the owner yet.
- The pauses taken to keep the weekly pace are the longest gaps of that flow. If the end is still too soon after this, look there first.

## Phases

| phase | state | what it delivers |
|---|---|---|
| **P1** Times that add up, a Gantt that can be read (M) | 🔎 — published on 2026-12-30, tests green; to see in a real long flow | the mean, rounds that open by themselves, the tasks that need a yes |
| **P2** The project's file (M) | ⛔ — dropped on 2026-12-30: resources give no gain, and the rest is a line in the project's instructions (P3) | — |
| **P3** The project's own line (S) | 🔎 — published on 2026-12-30, to see in a real flow | savvy-flow marks `asks` on the kinds of work the project's instructions keep for the owner's yes |
| **P3** Times by activity | ⛔ **dropped** on 2026-12-30 — measured: no gain | – |

## Acceptance

- P1: on past flows the foreseen times add up to 90–110% of the true ones, with no more error on one task. In a flow of 160 tasks
  with no named round, each task left can be read and pressed. What comes after a task that needs a yes shows no clock time.
- P3: in a project whose instructions name a kind of work the owner approves, a plan marks its tasks `asks` with nothing said in the request.
- A project with no file, and a session recorded before, work as they do now.
- Tokens: one word a task, and the project's names once.
