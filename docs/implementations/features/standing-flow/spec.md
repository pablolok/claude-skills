# savvy-flow stays on for the session's next work

Entry: [[BKLG-016]]. Asked by the owner on 2026-12-30.

## The goal

Once the owner says "use savvy flow" in a chat, every later piece of work in that chat runs in it too, without being asked again: a new title, the
right backlog entry and phase in the panel, and workers doing the work. It holds until the owner says to stop.

## What happened

A real project, 2026-12-30, savvy-flow 2.13.0 and savvy-progress 1.45.0, times local:

- 13:35: the flow on the backups was closed with `finished: true`.
- 13:35 to 18:43: the session went on with new work (a release, a study of Quartz) with no flow. The panel kept showing the closed one.
- The owner noticed and had to ask again. They had already asked for the flow several times in that chat.
- The orchestrator then wrote "savvy flow is on" before its first `progress` call, while the panel still showed the old work.

## Why

- The skill's description says "Use when the user asks for savvy flow by name or runs /savvy-flow, never on your own initiative". Read strictly, each new
  piece of work needs a new request.
- Section 6 closes a flow and says nothing about the work that comes after it.
- Nothing in the panel notices work done with no flow open. A rule kept only in the text is lost most easily after a long pause or a compaction.

## Measured

On 2026-12-30, over 99 past sessions that used the panel (counts only, copies of a session taken once). After a flow was closed the owner wrote 1306
messages:

| What the message led to | Messages |
|---|---|
| a new flow | 204 |
| an answer, or up to 3 commands | 501 |
| 4 commands or more, no edit | 314 |
| 1 to 3 edits, no worker | 167 |
| **4 edits or more, or a worker launched, and no flow** | **120**, in 18 of the 30 sessions that had closed one |

The last row is the work that should have had a flow. So the sign is the edits and the workers, not the commands: a study, a release or a question runs
many commands too.

## The design

Approved by the owner on 2026-12-30.

| Part | State | What it delivers |
|---|---|---|
| **P1** The rule | 🔎 — published on 2026-12-30 (savvy-progress 1.47.0, savvy-flow 2.15.0), to see in a real session | One request holds for the session, until the owner says to stop. "Never on your own initiative" is about the first time only. Each later piece of work opens a flow by itself: the first `progress` call carries title and entry, before the first command, and the tasks follow once they are planned (they cannot be known before a look at the code); "it is on" is said only after its answer |
| **P2** The memory and the reminder | 🔎 — built on 2026-12-30 (2400 tests) and tried in a live conversation, published on 2026-12-30 (savvy-progress 1.47.0, savvy-flow 2.15.0), to see in a real session | The panel remembers that the session uses savvy flow, from its first plan, also after a compaction or a resume, and reminds the orchestrator as below |
| **P3** What the owner sees | 🔎 — built on 2026-12-30, seen in pictures, published on 2026-12-30 (savvy-progress 1.47.0, savvy-flow 2.15.0), to see in the real panel | With no flow open the panel says that savvy flow is still on and shows the last one as closed, not as the work under way |

**The reminder**, one line of about 60 tokens, with no flow open and savvy flow on:
- with the first message of the owner after a flow is closed, and after a compaction or a resume: before the work starts;
- at the fourth edit, or at the first worker launched, that one message leads to: once for a message. On the sessions measured, 120 times in all, and never
  for an answer or a few commands.

It refuses nothing and stops nothing. Given between two messages, it counts for the next one, so that two never come for one message.

**Tried live** on 2026-12-30, one conversation of nine messages: the reminder came with the first message after a close, at the fourth file of a message, after
a resume in a new process and after a compaction; it did not come with the second message, with three files, or after the stop.

**Known limits.** After a resume in a new process the panel no longer knows whether a flow was open: the words cover work still under way too. ✕ on the bar of an
open flow does not close it: no reminder comes until it is closed or another opens.

**Stopping.** The owner says it in words; the orchestrator tells the panel with `progress({ standing: false })`, and the reminders end. Asking for savvy flow again, or a new
plan, turns it on again.

**Left out of a flow**, as today: a quick question, a single command, a mend of a few lines, steps in the owner's browser, a release already prepared.

**Only the chat where it was asked for.** A new chat starts without it, as today. For a project that always wants it, its own instructions can say so.

## Acceptance

- In one chat, the flow is asked for once. A second and a third unrelated piece of work each open a flow in the panel, with their entry, before their
  first command, and with no new request.
- The same after a compaction between two pieces of work.
- A quick question between two flows opens none, and gets no reminder.
- After "stop using savvy flow", new work opens none.
- A chat where it was never asked for never opens one.
