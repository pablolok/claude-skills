# A stuck worker is seen

Entry: [[BKLG-015]].

## The case

On 2026-12-30 a worker ran a quick command with a stray `cat` in front, which waits for typed input. After two minutes the host moved it to the background,
the worker wrote "it is slow but it will finish" and waited for its notice. It waited five hours and a half, until the owner looked. The panel had the fact
all the time, in the calm words it uses for any wait: `waiting on background work · 5h 10m`. The orchestrator does not read the panel, and nothing woke it.

The owner's words: the orchestrator must be able to see the state of the work too, so that nobody waits for nothing; if a round is stuck, it must be seen.

## Measured

Of 107 waits of workers on their own background command, in 303 workers over six days, 99 ended within 20 minutes. Eight went past it: seven
long jobs that ended well, and this one. No other call of a tool lasted past 11 minutes. So 20 minutes with no sign tells a stuck worker from a slow one at
the price of about one needless word a day.

## The design

**A sign of life** is anything the panel already hears of a worker: a model step, a tool call begun or ended, a step reported, a change in its Codex status
file, the same from a worker it started itself. Nothing new is asked of workers, and nothing is read from disk for it.

1. **In the panel**: a running worker with no sign for 20 minutes is said to be still, in the amber of the panel, with the time since its last sign: on its row,
   on its card, on its chip in the circuit and on its line in the Gantt. The words change (`no sign for 34 min`), not only the colour. It goes back to normal
   with the next sign.
2. **To the orchestrator, once for each silence**: a message in the main session, which wakes it when it is idle: which worker, on which task, since when, the
   last command or note, and what to do: look at the command's output, stop it if it waits for something, tell the worker; to replace the worker, stop its agent first and then the command, or it wakes and writes beside the new one. No second message for the same
   silence, none for a worker that has handed back, none after the flow is closed or for workers that are not savvy's.
3. **In the answers of `progress` and `budget`**, when workers are running, one line `workers:` with each one's title, steps, note and minutes since its last
   sign. The orchestrator sees the state whenever it is awake, at about 30 tokens a worker.
4. **In the workers' rules** (every Claude definition of savvy-flow): a command expected to be quick that the host moved to the background is not waited for:
   read its output; with none, stop it and find what it waits for before running it again.

A minute that costs nothing: with every worker well, no message is sent and nothing is redrawn that was not before.

## Phases

| Phase | State | What it delivers |
|---|---|---|
| **P1** The still worker seen and told (M) | ✅ — built, looked at and reviewed on 2026-12-30; on 2026-12-31 and 2027-01-01 nine notices in a real flow, one for each silence, each waking its session | the four points above |

## Acceptance

- The case replayed in a test: a worker parked on a background command, 19 minutes: nothing; 20: amber and one message; 5 hours: still one message.
- A Codex relay whose status file goes on changing for an hour is never still. A worker waiting for the worker it started is not still while that one works.
- In the real panel: a worker left on purpose on a command that waits for input.
