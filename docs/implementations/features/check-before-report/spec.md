# A check before the report, and an optional tester

Entry: [[BKLG-002]].

## Intent

Today a worker's report wakes the orchestrator even when its tests do not pass. The orchestrator then reads the
report, returns the task and reads a second report. In one measured session the orchestrator was 70% of the cost, at
about $0.28 a step, so a return is the most expensive way to learn that a test is red.

**Goals**

- A worker cannot report a task done while the command that proves it has not passed since its last change.
- On the tasks where it is worth it, a second worker tries the change before the orchestrator
  sees it, and its defects go to the developer directly.
- Total cost per accepted task goes down, or the tester goes.

**Not in this work**: a manager worker (it would repeat the orchestrator's work at a second context's price); testers
that stay alive between tasks; running any command from the panel.

## 1. What the host already does

- When a worker calls `SubagentHandback`, the host runs the `SubagentStop` hooks **before** it delivers the report. A
  block comes back as the call's own result ("Your report wasn't delivered because a SubagentStop hook blocked it"),
  and the worker goes on. Found 13 times in 11 past transcripts, with the count nudge: every worker complied and its
  report was delivered later.
- A failed shell command is marked as an error whose text opens with `Exit code N`.
- A worker can launch a worker and receives its first report. After it messages that worker again, the answer does not
  reach it and the notice wakes the main session (one probe, two small agents, 2026-12-28).
- **Defect to fix on the way**: the panel marks a worker as handed back whenever the call returned without a deny, also
  when a hook blocked the report. It must read the call's own `success`.

## 2. The automatic check

A task in the `progress` call may carry `check`: one command, as the brief gives it. With no `check`, nothing changes.

| The worker | The panel |
|---|---|
| runs the command (alone, last in a chain, or with its output sent to a file) and it succeeds | the check is passed |
| changes something afterwards, or the command fails | the pass is dropped |
| reports with the check passed | delivers it, with one line added: when it passed and how many times the report was sent back |
| reports without it | sends it back: which command, and that it runs in the foreground after the last change |
| reports a third time without it | delivers it, marked **not verified** |
| ran it, and it went to the background | delivers it, saying that the outcome was not seen: asking again would only run it twice |
| pauses without reporting (a relay waiting for Codex) | nothing |

**The panel never runs the command.** Running it from a hook would skip the user's permissions, start a second heavy
job beside the worker's own, and hold the report for as long as the tests take. Watching costs nothing.

**What counts as a change**: `Edit`, `Write`, `NotebookEdit`, and a shell command that can write (`>` to a file,
`sed -i`, `tee`, an inline script, `codex exec`, the git commands that rewrite files). `git add`, `git commit`,
`git push` and a `.log` file do not count. A wrong guess costs one more run of the tests, never a lost report.

**A resumed worker** keeps its pass while it stays on the same task and changes nothing: a question put to it does not
cost a run of the tests. Another task starts from nothing.

**Known limits**: a task whose tests outlast a foreground command (a few minutes) names a narrower check. A pipe
(`… | tail`) hides the exit code and does not count. Changes made by a worker's own child are not seen. A worker that weakens the tests
passes: that stays with the orchestrator's review of the diff.

The refusal is a deny of the `SubagentHandback` call itself, in the hook that already watches it, so it never touches a
pause. The count nudge keeps its own hook and runs only once the check lets the report through.

## 3. The tester

An option of the panel, `tester`, also set by `/savvy-tester`: **auto** (default: the user has nothing to turn on) ·
**off** · **always**. The
`progress` answer tells the orchestrator the value; the rules are in one reference file it reads only when not off.

- **The developer launches the tester**, with a test brief the orchestrator wrote from the request, so the developer
  does not choose what is tried. The defects come back to the developer.
- **A new tester every round, two rounds at most.** A second message to the same tester would not come back (section 1).
- It **tries** the change (runs it, writes failing tests); it does not comment on the code. Each defect carries the
  steps, what was expected and what came out.
- It runs on Codex when Codex is allowed for the work, otherwise on Medium.
- It **replaces** the orchestrator's intermediate checks on that task. The orchestrator keeps the diff review and the
  final verdict.

**auto: the orchestrator decides, task by task, while it plans.** It already knows the request and the risk, so the
choice costs no extra step. The plan shown to the user names the tasks that get a tester, each with its reason in a few
words; the user can add or remove one. The question it answers is: *if this were wrong and the tests were green, who
would notice, and what would it cost?* What usually says yes, as examples and not as a rule: permissions, money, personal
data, stored data deleted or migrated, an interface other parts use, a behaviour no automated test can show.

It may also add a tester when a report comes back weaker than expected, in place of its own check.

**The orchestrator decides, the developer launches.** If the orchestrator launched it, every round would wake it twice:
the tester's report, then the developer's fix.

## 4. In the circuit

A letter travels from the developer's chip to the tester's and back: green with no defects, red with some. Only for
messages that were sent.

## 5. Phases

| Phase | State | What it delivers |
|---|---|---|
| **P1** Check | 🔎 — shipped in savvy-progress 1.35.0 and savvy-flow 2.6.0; proven in a command-line session, to see in the desktop app | section 2, and the defect of section 1 |
| **P2** Tester | 📋 | section 3 |
| **P3** Letters | 📋 | section 4 |
| **P4** Trial | 📋 | one real job done with the tester, measured against the previous one |

**The trial decides.** The tester stays only if, together: the Claude cost per accepted task is not higher; it found at
least one real defect that had passed the check; fewer than a third of its findings were false; the time grew by at most
a quarter. Otherwise the default becomes off, or the tester goes.

**Token budget of the change itself**: `savvy-flow/SKILL.md` is read again at every orchestrator step, so it may not
grow: what is added is cut elsewhere.
