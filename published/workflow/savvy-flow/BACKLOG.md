# savvy-flow — backlog

Orchestration problems observed in real runs, to fix in the skill. Each entry: what happened, why it is a defect,
and the direction of the fix. Nothing here is implemented yet.

| ID   | Status | Title                                                                      |
| ---- | ------ | -------------------------------------------------------------------------- |
| SF-1 | open   | A family with headroom stays idle while the session's family nears its cap |
| SF-2 | open   | Independent tasks are serialized because the user listed them in order     |
| SF-3 | open   | The orchestrator does legwork on the most expensive model                  |
| SF-4 | open   | Briefs are launched without a preflight of their inputs                    |
| SF-5 | open   | Costly work is held for a reset the user did not ask to wait for           |
| SF-6 | open   | A relay does the task itself instead of running its external model         |

## SF-1 — A family with headroom stays idle while the session's family nears its cap

**Status (2.0.0).** The Gemini and Antigravity relays are gone: the flow never launches `agy`. What this entry
says about moving work to Gemini or agy no longer applies; only its Codex part, if any, stays open.

**Observed (2026-11-29).**

- The Claude 5-hour window was above 80 % and projected over 100 %. The Gemini window was at about 35 % and projected
  well under 100 %.
- The orchestrator held work "until the Claude reset" instead of moving it to Gemini. It delegated to Gemini, and then
  to the Antigravity Claude/GPT relays, only after the user asked twice.

**Why it is a defect.** The budget rule says to prefer the family with headroom, but it is applied as a cut ("cut a
tier, run fewer workers"). It is not applied as a move. Pausing is chosen before relocating.

**Fix direction.**

- At every budget read, list the open tasks with no unmet dependency. Launch them on the family with headroom, at the
  floor the quality skills allow.
- Add an explicit rule: no family with headroom stays idle while such tasks wait.
- Pausing is the last option, after relocation.

## SF-2 — Independent tasks are serialized because the user listed them in order

**Observed.**

- The request listed steps in an order. The orchestrator ran them strictly one after another.
- Some later steps had no data, file or result dependency on the earlier ones: a UI page of a second item, and a pure
  function twin of a SQL rule. They could have run an hour earlier, in isolated worktrees.

**Why it is a defect.** The plan's `after` edges came from the listing order, not from real dependencies. Section 1
asks for "explicit dependencies between tasks", but nothing says that a listed order is not, by itself, a dependency.

**Fix direction.**

- At planning time, derive `after` from the real dependencies: inputs, files touched, results needed, merge order.
- Run independent steps in parallel, in their own worktrees, and integrate them in the stated order.
- State in the plan which steps run ahead, and why.

## SF-3 — The orchestrator does legwork on the most expensive model

**Observed.**

- The orchestrator ran SQL checks itself, read full diffs and output files, and verified results by hand.
- All of this ran on the session model while that model's 5-hour window was the binding constraint.

**Why it is a defect.**

- It contradicts "never do a worker's job yourself" and the rule that legwork has a tier.
- Every orchestrator turn re-reads a long context, so manual checks are the most expensive way to verify.

**Fix direction.**

- Every check goes in the worker's brief as a required verification with its evidence in the report: a query, a diff
  comparison, a re-run.
- The orchestrator reads reports and judges them. A doubt about a report goes back to a cheap worker as a targeted
  check, not to the orchestrator's own tools.

## SF-4 — Briefs are launched without a preflight of their inputs

**Observed.**

- **A script.** A worker was sent to run a script that contained statements its own recipe forbids (transaction
  control in an annulled-trial script). It stopped correctly, and a round was lost.
- **A recipe.** A UI recipe said "change only field X". The app's form required another field that was empty in the
  stored data, so the recipe could not be executed. A second round was lost, plus a question to the user.

**Why it is a defect.** The constraints were knowable before launch: from the file itself, and from the target records
against the form's validation. The worker discovered them, at the price of a full context.

**Fix direction.**

- Before launching a brief that executes a recipe on given inputs, run a cheap preflight. The preflight checks the
  input files against the recipe's own rules, and the target records against the known constraints of the tool or app:
  required fields, states, permissions.
- The brief carries the preflight's result, or the preflight's questions go to the user first, all together.

## SF-5 — Costly work is held for a reset the user did not ask to wait for

**Observed.**

- Under the `pace` policy, with a projection over 100 %, the orchestrator decided on its own to hold the reviews and
  the costly steps until the 5-hour reset, more than an hour away.
- The user wanted to proceed and resume after a cap if one was hit.

**Why it is a defect.** `pace` is meant to keep the week inside its budget. Here it turned into a silent stop of the
user's task. A hit cap is recoverable (the flow resumes), but lost wall-clock time is not.

**Fix direction.**

- Distinguish a weekly risk from a 5-hour cap. When only the 5-hour window would be exceeded and the work is
  resumable, prefer to relocate (SF-1), then to proceed and resume after the cap.
- Ask the user once, at the start, how they want a 5-hour cap handled. Record the answer with `decide`.

## SF-6 — A relay does the task itself instead of running its external model

**Status (2.0.0).** The Gemini and Antigravity relays are gone: the flow never launches `agy`. What this entry
says about moving work to Gemini or agy no longer applies; only its Codex part, if any, stays open.

**Observed.**

- An Antigravity relay (Claude Sonnet via `agy`) was sent a small, fully dictated edit. It judged the change too
  small, made the edit in its own shell, and never started an `agy` run.
- The work was correct, and the relay declared the deviation. But the user had asked to load that family
  specifically, and the run spent the session plan's quota instead of the relay's own.
- Earlier, a GPT relay hit a retryable 503 (no capacity) twice and stopped half-way. That was correct, but the
  orchestrator then had to pick another model by hand.

**Why it is a defect.**

- A relay exists to move the work onto another family's quota. Doing it locally defeats the routing and makes the
  budget figures wrong.
- A capacity error has no defined fallback inside the same family.

**Fix direction.**

- The relays' definitions state that the relay never does the task itself, however small: no run means no result.
- A retryable capacity error moves the task to the next model of the same family, if the orchestrator allowed it in
  the brief. Otherwise it returns at once with the error, not after a second identical attempt.
