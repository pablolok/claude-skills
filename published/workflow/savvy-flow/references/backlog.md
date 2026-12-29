# Working from the project's backlog

Read once per flow, and only when the link is on: the session lists a `backlog` skill **and** the project worked on has
a register (`docs/implementations/BACKLOG.md`, or `BACKLOG.md` in the `docsDir` of its `.claude/backlog.json`). With
either missing, nothing is read, asked or said, and the flow runs as `SKILL.md` alone says.

This file says *when* the register is read and written. *How* (fields, marks, tables, ledger, close) belongs to the
backlog skill: load it before the first write to the register, not before.

## Find the entry

- **The user names it** → that one. **The request is about an open entry** → that one: search the register's headings,
  then read that entry's block. Never read the whole of a long register.
- **"The next one"** → from the open entries' headings, Status and Priority lines: leave out the blocked ones, then by
  priority, those in progress before those not started, then the register's order. Say which one you took.
- **None fits** → the backlog skill's own rule: work that deserves a design doc gets an entry first, small work gets
  none, and the flow goes on without the rest of this file.

## Plan from it

- The plan is **the phase under way**: its row in the phase table and what the entry's doc says about it. Break it
  into worker tasks as section 1 of `SKILL.md` says; they live in the plan and the panel, never in the register.
- Several phases marked in progress → the one the user or the Status names; if neither does, ask with the start
  questions (section 0).
- More than two steps and no table → write the table first, as the backlog skill asks. If the entry or the phase still
  reads as not started, mark it in progress in that same edit; if it already does, write nothing at the start.
- A brief gives the doc's absolute path and the phase instead of retelling them. What the doc does not say (the
  bounds, the checks, the exact steps a cheaper tier needs) stays in the brief.
- **Workers never edit the register**: a brief that names the entry says so.

## Tell the panel

- Only when the `progress` tool's schema offers `entry`: send `entry: { id, phase, project }` with the flow's `title` and
  `phase: "plan"` as soon as the entry is found, in the same message as the next reads, so that it costs no turn of its
  own: `Spent` counts from that call, and on a small phase the planning is most of the cost. The plan that follows
  keeps that title. Send `entry` again when the phase changes, and leave its `phase` out when the entry has no table.
- `project` is the absolute root of the project worked on. Always give it when the session is open in another folder:
  the panel searches for no register by itself.
- Keep the `title` when the phase changes. A call that does change it (a re-plan) carries `entry` again: without it the
  panel takes the entry as left.

## Write back, once per phase

When the phase's last task is accepted, not once per task, in this order:

1. **Get the `spent:` line first.** It comes in the answer to the `progress` call that names the next phase, or to
   `finished: true` when the flow stops here.
2. **Then one edit of the register**. It goes in the phase's last commit when that is still to be made; when the work
   is already committed, or the register must quote its commit id, in a commit of its own right after:
   - the phase's row: done only when it is also verified. Built but not checked takes the backlog's own mark for that,
     with the missing check in the pending ledger;
   - the Status sentence: where the entry stands now;
   - `Spent`: the value of the `spent:` line as given. A `+` value is all this flow has added so
     far: write what the entry had before the flow plus that. With no panel or no such line, `Spent` is not written:
     never work it out yourself.

Every commit of the flow names the entry in its **subject**, in the form the project's log uses (`fix(BKLG-012): …`): the
backlog's dashboard finds the entry being worked on there.

The request to work from the entry is the yes for updating it. It is not a yes to commit or to push.

## Close

- `finished: true` is sent once, when nothing is left to run: every task accepted, the gates green. A later `progress`
  call would start a new flow. The register's last edit and its commit come right after it, then the report.
- **Everything done and verified** → close the entry the way the backlog skill says. An entry with a Manual step is
  closed only on the user's yes.
- **Anything else** → the entry stays open, and its Status says what is missing.
