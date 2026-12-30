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

## What to change

| Part | What it delivers |
|---|---|
| **P1** The rule | The description and the skill say that one request holds for the session: "never on your own initiative" is about the first time only. Section 6 says that the next piece of work opens a new flow by itself. The first `progress` call carries title, entry and tasks together, and "it is on" is said only after its answer |
| **P2** The reminder | savvy-progress remembers that the session asked for the flow, also after a compaction, and tells the orchestrator once when work goes on for a while with no flow open |

Left out of a flow, as today: a quick question, a single command, steps in the owner's browser, a release already prepared.

## Open points

- What counts as work with no flow for P2. A first idea: a number of commands or edits by the main session since the last flow closed. The number is to be
  measured on real sessions, so that a short answer never triggers it.
- Whether the owner may also want it on in every new chat of a project. Not asked for: today's request is for the chat where it was said.

## Acceptance

- In one chat, the flow is asked for once. A second and a third unrelated piece of work each open a flow in the panel, with their entry, before their
  first command, and with no new request.
- The same after a compaction between two pieces of work.
- A quick question between two flows opens none, and gets no reminder.
- After "stop using savvy flow", new work opens none.
- A chat where it was never asked for never opens one.
