# A long flow works in rounds

Read once, when a second round is in sight: a check or a review found work beyond the plan, the plan has more tasks
than one round can hold at a glance, or the user gave a goal to reach rather than a list. A small plan is one round
and needs nothing from here. The sections named below are those of `SKILL.md`.

A round is a named group of tasks, opened together and checked together. Read in the middle of a flow, this holds from
now on: write the goal if the plan has none, and count the tasks already sent as the first round.

## The goal ends the flow

- Write it at the top of the plan: what must be true at the end, in words a check can answer.
- It ends the flow, not a count. There is no limit on tasks, workers or rounds, no question to the user to go on, and
  no gate between rounds. The user's questions stay the ones `SKILL.md` already has.

## Gather, then fix

- What a check or a review finds is **a line in a list, not a task**.
- Write the list down where it survives a compaction: in the entry's doc when there is one (never in the register),
  else in a file beside the worker registry.
- When the round's tasks are over, its check included: remove the repeats, drop what is not true (section 5: a
  finding is a claim), split the rest by area.
- **Exception**: a defect that blocks a task under way, and the defects of a returned task (section 5), are dealt with
  inside the round.

## Open the round whole

- All its tasks go in one `progress` call, none added one at a time.
- One worker takes all of an area's tasks in the round. The worker who already knows the area is resumed, or rotated,
  by the rules of section 4.

## One check per round

- It comes at the round's end, planned with it, on what changed in the round: never one per group of fixes. A reviewer
  who has already run is resumed for it (section 4).
- Each task's own `check` command stays. The single full suite and the final gates stay where sections 4 to 6 put them.

## What opens the next round

- **Serious findings** do: the goal is not met, or something is broken, lost or unsafe.
- **Minor ones wait** in the list for a single last round, opened when nothing serious is left.
- The check of that last round looks only at its own changes. What it finds that is minor goes in the report, not
  in the list, and is not worked on: otherwise the flow never ends. Something serious still opens a round.

## Tell the panel

Only when the `progress` tool's schema offers `round`; without it, or without the panel, all the rest holds just the
same.

- `round` goes in the call that opens the round, with its `tasks`: two to four words that say what the round is for, with
  no number (the panel adds it). A later call in the same round may leave it out or repeat it.
- With ten tasks accepted in a round and three or more open, the panel opens the next one by itself, under the same name,
  and its answer says so. Go on as you were: a new name still opens a round of its own.
- Keep the flow's `title` for every round: a new one starts a new flow and loses the rounds.
- `total` and `done` stay the whole flow's: opening a round, `total` is the tasks accepted so far plus the new ones.
- A task's title is never used twice in a flow, since runs and checks are matched by it: "Check the forms again" needs
  words of its own. Only a returned or relaunched task keeps its title.

## The end

- The goal is met and the list is empty, each line done, or dropped with its reason in the report → `finished: true`,
  once. **Never finish with lines still in the list.**
- A later request on something else is a new flow, with a new title.
- A look-up after the end needs no task, and the panel sets it apart. Its worker still follows section "Models".
