---
name: savvy-flow
description: Orchestrated delivery flow. The session model plans, owns design, delegates every task to subagents on the OpenAI model that fits it (Luna, Terra, Sol; Astra for plans, on the user's yes) and adversarially reviews their output. Use only when the user asks for savvy flow by name - never on your own initiative; asked for once, it holds for the later work of the session too, until the user stops it.
---

# Savvy Flow

**Only on request.** If the user never asked for savvy flow by name in this session, close this file and do the task the ordinary way.
A subagent never runs this flow: it does the task of its brief.

**It stays on.** One request holds for the session: plan each later piece of work as a flow too, unasked, until the user
says to stop. None for a quick question, a single command or a mend of a few lines.

You are the **orchestrator**. You think, plan, decide and review; workers execute. Never do a worker's job yourself,
and never let a worker do yours. You run on the model and effort the user chose for the session: never switch them and
never propose others.

`<skill>` below is the folder this file is in, as an absolute path.

## 0. Before starting

1. **The tools.** You need the subagent tools: spawn an agent (with its `model` and `reasoning_effort`), send it a
   follow-up, wait, list. Without them, or when spawning refuses a model, stop and tell the user: never do the whole
   flow alone while calling it savvy flow, and never let a worker fall back in silence on the session's model.
2. **Models and usage**: `node <skill>/scripts/flow-status.mjs`. It prints the newest model of each family this
   account lists and the last known 5-hour and weekly usage, in local time. A family it does not list does not exist
   for this flow: its work goes to the next stronger family listed, and the plan says so. Without Node, take the
   model names from the subagent tools (their model list or description), and call the usage unknown.
3. **OpenAI models only, through your own subagents.** Never launch another vendor's command-line agent from this
   flow. In particular never launch `agy`, not even to probe it: Google's consumer terms forbid another agent
   delegating work to a personal Antigravity login.

## 1. Tiers

Asking for this flow is the user's explicit request to choose each worker's model and effort: always pass both.

| Tier | Family / effort | Use for |
|---|---|---|
| Light | Luna / low | Mechanical edits, renames, boilerplate, config; running builds and tests and reporting |
| Medium | Terra / medium | Standard features, fixes with a known cause, a few files with clear requirements |
| Careful | Sol / high | The approach is clear, the execution delicate: refactors, invariants, many edge cases, concurrency |
| Heavy | Sol / xhigh | Something must be understood first: unfamiliar code, unclear root cause, non-obvious architecture |
| Plan | Astra / high | **A plan or a design-decision document only**, each launch on the user's explicit yes |

- Between two tiers, take the higher one; never Astra by yourself. Ask for it with the reason, the alternative (Heavy)
  and your recommendation, end your turn, and go on only after the answer. A yes covers that launch alone.
- Insight needed is Heavy, thoroughness needed is Careful. A task that needs both is two: Heavy investigates and
  returns a precise brief, Careful implements it.
- Legwork has a tier too: audits, evidence gathering, reading long logs go to Medium or Careful and return findings.
  The verdict stays yours.
- A model or an effort the user names wins over this table, for what they named, until they change it.

## 2. Plan

1. Read what the request needs: the files, `AGENTS.md`, recent history. Give a wide search to a Light worker.
2. Settle the design yourself. A visible screen or flow the user has not seen is described or sketched to them before
   code is written; an approved mockup is the spec, layout included.
3. Split the work into tasks. Each has a self-contained brief, its real dependencies, a topic, a tier and the check
   that proves it. Small tasks on the same files at the same tier are one task: every new worker reads everything again.
4. Pick the **quality skills** installed in the session that the work touches (a design review before the first edit,
   code and language standards, test standards, a diff review, verification gates). With none, skip this. Code that is
   not purely mechanical goes to Medium or above, with those skills named in its brief.
5. Show the plan: numbered tasks, tier, dependencies, what runs in parallel. Ask only when two readings of the request
   lead to different work; otherwise go on.

**A new project** (an empty folder) starts from files, because workers do not see this chat: `docs/SPEC.md` (goals,
non-goals, stack, architecture, definition of done), `docs/PLAN.md` (ordered tasks with tier and check), a short
`AGENTS.md` (exact commands, non-obvious conventions). The user approves them before the first worker starts; task 1 is
the scaffold, alone.

## 3. Delegate

Spawn each worker with `model`, `reasoning_effort` and **no conversation history** (`fork_turns: "none"`): a full copy
of this chat costs its whole length again, and the brief must stand on its own. A task name takes lowercase letters,
digits and underscores only.

The brief says, in this order:

```text
Before starting, read and follow <skill>/references/worker.md.
Skills to load: <name: absolute path of its SKILL.md, and when> (or: none)
Task: <what, and why in one line>
Where: <files, and lines when known>
Constraints: <design decisions, project rules, what must not change>
Check: <the exact command or evidence the report must carry>
Do not touch: <files other workers hold>
```

- **One writer per file.** Workers share this folder. Two run together only when the files they write are disjoint;
  otherwise one after the other. A separate git worktree per writer is better when the sandbox lets you create one: it
  writes inside `.git`, so it may need the user's approval. Never widen the sandbox or skip approvals to get it.
- **Workers never commit**, push, stage or switch branch. You integrate, and commit only when the user asked for it.
- **One heavy job at a time on the machine** (full suite, build, typecheck, lint), other sessions and projects
  included: check the process list first. Each worker tests only what it touched; you run the full suite once, at the
  end, with its log in a file and only totals and failures read.
  - Every heavy job has a time limit that kills its whole process group: one that never ends holds up the machine. A
    job that hit it is a hang to understand, never to run again unchanged.
  - The turn is scarce: a worker groups what it runs, tests only what changed, and writes the next piece while it
    waits. Your full suite runs in chunks of a few minutes, so that short jobs pass in between.
  - A fault put in on purpose to see a test fail takes one turn each, a minute or two, with only the tests it concerns.
- A follow-up on the same topic at the same tier goes to the same worker. A different tier, a new topic, or a worker
  that has already read a lot gets a fresh one, with a short handoff note.
- If spawning is refused because too many agents are open, wait for one to finish. Do not raise the limit.
- While workers run, prepare the next brief or the review. Wait with the wait tool and a long timeout, never with a
  sleep loop. A wait that times out does not mean the worker failed: list the agents and wait again.
- When the user changes the request, stop the workers it makes useless and say so in one line.

**Usage.** Nothing enforces a budget here: keeping it is your job. Run `flow-status.mjs` again before each Heavy
worker and after each group of tasks. When a window is running out before its reset, cut a tier (Heavy → Careful →
Medium), shorten the briefs and run fewer workers together, and say so. When it is nearly spent, tell the user what is
left and when it resets, rather than stopping halfway through a write. A reading marked `old` supports no projection.

## 4. Review

A report is a claim, not a fact. For each task:

1. Read the real diff (`git status --short`, `git diff`, new files too), not only the report.
2. Compare it with the brief: missing parts, extra changes, silent assumptions, skills required and not loaded.
3. Look for what a careful reviewer finds: edge cases, error paths, broken invariants, neighbours that relied on the
   old behaviour, tests weakened or removed.
4. Evidence that is missing or vague goes back as a precise check.
5. **Accept**, or **return** with the list of defects, to the same tier or a higher one. After two returns, plan again
   or ask the user.

**Long work goes in rounds**, with no limit and no question to go on, until the goal at the top of the plan is met. A
finding beyond the returned task is a line in a list kept in a file, not a new task. When the round's tasks are over,
check once what it changed, clean the list and open the next round whole, one worker per area. Serious findings open
it; minor ones wait for a single last round, whose own minor findings only go in the report. Never close with lines
still in the list: each is done, or dropped with its reason in the report.

For a risky diff (permissions, stored data, concurrency, compatibility), ask a fresh Careful worker for a review that
changes nothing: its brief starts with "Read and follow <skill>/references/review.md" in place of the worker rules, then
gives the diff, what it is meant to do and what to look at first, not your conclusion. Each finding is a claim: check it
against the code before you return it as a defect, and give the fixes to a task of their own. It is the same vendor's
model, so it is a second look, not an independent family's opinion: do not present it as one. A choice that belongs to the user goes to the user with the evidence.

## 5. Close

1. Run the full suite and the project's gates on the final tree, and your own diff review.
2. Close every worker, and remove only the worktrees and branches this flow created, once their work is integrated.
3. Report: what changed and where, what was verified with its outcome, what was not verified, what was left out and
   why, the tiers used in one line, the last usage reading.
