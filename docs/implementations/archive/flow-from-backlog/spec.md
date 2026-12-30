# savvy-flow works from the project's backlog

Entry: [[BKLG-004]].

## Intent

`savvy-flow` and `backlog` do not know about each other. The backlog holds what to do and in which phases; the flow
plans again from the chat, and at the end nobody tells the backlog what was done, in how long and at what cost.

**Goals**

- Where both are in use, a flow starts from an entry, follows its phases and leaves the entry up to date.
- The panel shows the entry: its phases, the one under way opened into the workers' tasks, what comes next.
- Fewer tokens than today, not more: the plan starts from the phase already written, and a brief links the entry's doc
  instead of telling it again.

**Not in this work**: a Gantt inside the backlog's own dashboard; writing from the panel; closing an entry whose checks
are still open; durations for phases not started (no register records them).

**When it is on.** Both must be true: the session lists the `backlog` skill, and the project the flow works on has a
register. Otherwise nothing is read, asked or shown, and the flow is today's.

## 1. How it is built today

```mermaid
flowchart LR
  subgraph B[backlog]
    R[BACKLOG.md and docs]
    BD[dashboard]
  end
  subgraph F[savvy-flow]
    O[orchestrator]
    W[workers]
  end
  subgraph P[savvy-progress]
    T[progress tool]
    G[panel, Gantt]
  end
  R --> BD
  O --> W
  O --> T --> G
```

No arrow joins the first group to the other two. Measured over nine registers on one machine (counts only):

| What | Value |
|---|---|
| Entries in progress, and those with a phase table | 71, 47 |
| With more than one phase marked `⏳` | 9 of 47 |
| With more than 7 phases; the longest table found | 11 of 47; 47 rows |
| Registers read as empty because their "Open" section has another name, not declared | 1 of 9 |
| Largest register: size, time to parse it | 290,000 characters, 14 ms |

Three things follow. The phase under way cannot be read from the table. A third of the entries have no table. A line of
phases needs a rule for the long ones.

## 2. The founding decision: who joins them

| Option | What it costs |
|---|---|
| **A. The orchestrator names the entry; the panel reads the file** (chosen) | one optional field in a call it already makes |
| B. The panel looks for a register by itself | it reads the wrong project when the session is open in another folder, and must guess among several `⏳` |
| C. The orchestrator sends phases and next entries to the panel | tokens at every change, and a second copy that ages |

## 3. Target

```mermaid
sequenceDiagram
  participant O as Orchestrator
  participant R as Register
  participant P as Panel
  O->>R: find or open the entry
  O->>P: progress, with the entry and its phase
  P->>R: read, only when it changed
  Note over O: workers do the phase
  O->>P: progress, phase over or flow finished
  P-->>O: spent, ready to write
  O->>R: phase row, Status, Spent, in one edit
```

### The flow

1. **Start.** The entry is the one the user names (`/savvy-flow BKLG-012`), or the open one the request is about. With
   none, the backlog's own rule decides: work that deserves a design doc gets an entry first, small work gets none. If the
   user only says "the next one", it is the first of "Next, in the backlog".
2. **Plan.** The phase under way becomes the workers' tasks. An entry with more than two steps and no table gets its table
   first, as the backlog skill already asks. Tasks are not written in the register: they live in the panel.
3. **Briefs** name the entry's doc and phase instead of repeating them.
4. **A phase ends** when its last task is accepted: one edit moves its row, the Status and the time and cost. Not once
   per task. The commits name the entry in their subject: the backlog's dashboard finds the work under way there.
5. **Close.** Everything done and verified: the entry is closed the way the backlog skill says. Otherwise it stays open,
   its Status says what is missing, and what could not be checked goes in the pending ledger.

The format of entries, tables and marks stays the backlog skill's: savvy-flow says *when* to write, never *how*.

### The call

`progress` takes an optional `entry: { id, phase?, project? }`. `project` is the root of the project worked on, absolute;
left out, it is the session's. It is sent once, and again when the phase changes; a new flow forgets it.

**Which backlog, when the session is open elsewhere**: the one in `project`. The panel never searches for one.

### Time and cost

When the phase changes, and at `finished: true`, the answer carries one more line, for example
`spent: "5 h 40 min · $148"`: the entry's total so far plus what this flow has added. The
orchestrator copies it into the entry's `Spent` field. What was spent before is read once, when the flow names the entry, so
a line not copied, or given twice, never makes the sum wrong.

- **Time** is the time with at least one worker at work, not from first to last.
- **Cost** is the estimate the panel already makes, orchestrator included, Claude and Codex together. (The panel's header
  counts the workers only; the label says so.)
- A flow that is never finished leaves its last stretch out. Without savvy-progress the field is not written.

### The panel

The approved look is proposal B: the phases as stops on a line, the Gantt of the phase under way below them.

```
┌ Circuit view for the panel    BKLG-001 ┐
│ Phases 3 of 6 · 2 to verify   $148     │
│ (✓)──(✓)──(✓)──(?)──(●)╌╌( )╌╌( )      │
│                      ▲                 │
│ ┌ P6 Worker card and Gantt ──────────┐ │
│ │ today's Gantt, unchanged           │ │
│ └────────────────────────────────────┘ │
│ Next, in the backlog                   │
│ • BKLG-003  Where the money went       │
└────────────────────────────────────────┘
```

- **Stops**: closed, to verify, under way, not started. A dropped phase has no stop and is not counted.
- **Long tables**: as many stops as fit with 46 px each. The phase under way always stays; the others nearest to it
  follow; the rest become one stop at each end, "+9".
- **No table**: the entry's name above today's Gantt, with no line and no phase count.
- **No phase named, or one not in the table**: the line, with no stop under way.
- **Entry not found**: today's Gantt and one line saying so.
- **Next, in the backlog**: at most three open entries, never the current one nor a blocked one; by priority, then those in
  progress before those not started, then the register's order. Hidden when there are none or the section is not found.
- **Reading**: `BACKLOG.md`, `.claude/backlog.json` and the docs the entry links inside the backlog folder. Read when the
  flow names an entry; then, only while the Gantt is open, looked at every 5 seconds and read again if changed. Nothing is
  written. An unreadable file keeps the last good reading.

**With no entry named** (added on 2026-12-29: the owner opened the panel, found nothing of the backlog and nothing
saying why), the Gantt shows the backlog of the session's project, under today's Gantt or alone when nothing is planned:

```
│ (today's Gantt, or "No flow under way")│
│ This flow is not linked to an entry    │
│ Under way, in the backlog              │
│ • BKLG-004  Work from the backlog  med │
│   ▪▪▫  Phases 0 of 3 · 2 to verify     │
│ • BKLG-002  A check before a report    │
│ Next, in the backlog                   │
│ • BKLG-005  Failed commands told right │
```

- **Under way**: at most three entries in progress, by priority, then the register's order; the rest as a count. Each has
  a small strip, one block per phase in its state's colour, and the count; an entry with no table has its title alone.
- **Next**: at most three entries not started, in the same order. Blocked ones are in neither list.
- **Titles** take two lines where one is not enough, in both lists: entries of one backlog often start alike.
- **It never guesses**: a flow that named no entry is said to have none, whatever its title looks like.
- **Reading**: only while the Gantt is open, by the same look every 5 seconds. A project with no register, or one that
  cannot be read, shows today's Gantt and nothing else. An entry named later takes the place of all this.
- The Gantt can be opened with nothing planned from the circuit too, where today only a worker's board leads to it.

### A phase in detail, and a worker's steps

Asked by the owner on 2026-12-29, approved on drawings made with the panel's own code.

- **Popup**: a press on a stop opens a box over the Gantt, its pointer at the stop, moving nothing: the phase's name and
  state, what it delivers and, for the phase under way, how many workers are at work and tasks delivered; for the others the words
  beside their mark. A press on the same stop or on the box closes it, one on another stop takes its place. The "+9" at an end lists
  the phases it holds.
- **Its words** are the phase table's own cells, in the language they are written in, without Markdown. Nothing is written for it.
- **On a worker's card**: the phase its flow works on, as small stops, its name and what it delivers, under the screen.
- **Steps**: a column in place of the bar: the closed ones with how long each took, the one under way with what the worker
  is doing now, then how many are left. The names are the notes workers already send with `step`; the panel kept only the
  last one. The steps to come have no name: a worker declares their number only. A run with no notes kept shows today's bar.
- **Cost**: no tokens; no instruction to workers changes.

### Phases shipped but still to verify

The backlog's phase table gains a fifth mark: **`🔎` built, still to verify**. Today such a phase is `⏳`, the same as one
being built, so an entry can read "0 of 7" with five phases shipped. The skill's dashboards draw it and count it apart: it
is not done.

The panel does not try to guess it from a `⏳`: the pending ledger names the phase in 7 lines of 7 in one register and in 0
of 21 in another, and the words beside the mark are in each project's language. A table nobody updates shows as today.

## 4. Design decisions

| # | Decision | Choice | Why |
|---|---|---|---|
| 1 | Small work with no entry | no entry is opened | the backlog's own rule; a register full of trifles is not read |
| 2 | "To verify" | a new mark, `🔎`, in the backlog skill | the only sign that does not depend on language or habit |
| 3 | Where time and cost live | a `Spent` field of the entry; the history line carries it at the close | survives the session, and the panel can add to it |
| 4 | When the register is written | at the end of a phase and of the flow, in the work's last commit or right after it; at the start only when the entry still reads as not started | each write is an orchestrator step |
| 5 | Two readers of one format | the panel has its own small reader, because a plugin cannot load another's files; both run the same file of cases, and a test fails if the copies differ | two readers that drift have already read an empty register as a good one |
| 6 | Where the rules are written | `references/backlog.md` of savvy-flow, read only when it is on; `SKILL.md` does not grow | `SKILL.md` is paid at every step |
| 7 | The user's yes | not asked for updating the entry; asked before closing one that has a Manual step | the entry is a record of what happened |

**What does NOT change**: a flow with no entry, in the list and the circuit, and in a project with no register; the Gantt's rows, times and forecast; the gates; the
backlog's use without savvy-flow; the register's existing entries, with no mass edit.

**The main risk**: an entry that says more than is true. Therefore a phase moves only when its tasks are accepted, `🔎` is
never counted as done, and only the backlog's own closing rule closes an entry.

## 5. Phases

| Phase | State | What it delivers |
|---|---|---|
| **P1** The link | ✅ — proven in a command-line session on 2026-12-29, with a register and without; proven on 2026-12-30 | savvy-flow starts from an entry and leaves it up to date, with time and cost; the `🔎` mark and `Spent` in the backlog skill. First phase that gives the owner what was asked |
| **P2** The panel | ✅ — shipped in savvy-progress 1.37.0 on 2026-12-29, the Gantt with no entry named in 1.38.0; proven on 2026-12-30 | the line of phases, the Gantt under it, "Next, in the backlog"; with no entry named, what is under way and next |
| **P2b** Phase detail and steps | ✅ — shipped in savvy-progress 1.40.0 on 2026-12-29, proven on 2026-12-30 | a press on a phase says what it delivers; the worker's card shows its phase and its steps, one by one |
| **P3** Trial | ✅ — [[BKLG-005]] P1 done from its entry on 2026-12-29: 18 min and $10.5, beside 25 min and $10.5 for [[BKLG-007]], of the same size; `Spent` came out by itself, phase and status were written by the orchestrator. A session open in another folder did a phase of a trial project on 2026-12-29: phase, `Spent` and commit subject right | one real phase done from its entry, with the session open in another folder, measured against a similar one before |

P1 touches the three plugins, P2 and P2b savvy-progress alone.

## Acceptance

- With no `backlog` skill or no register: the `progress` answers and all the drawings are identical, character for
  character, to 1.35.0, but for the end times of P6b of [[BKLG-001]], which go out with P1.
- Session open in one folder, `project` in another: the panel shows the second one's entry.
- An entry with a table, one without, one with 47 phases, one not in the register, at 240, 340, 430 and 900 px: no text
  outside the panel, no source over 120,000 characters.
- The two readers give the same phases on every shared case, linked docs and renamed fields included.
- Two flows on one entry: `Spent` holds the sum of both, and never counts a stretch twice.
- `savvy-flow/SKILL.md` is not longer than in 2.6.0 (57,210 bytes).
- With the Gantt closed, the register is not read again.
- P2b: with no stop pressed, no entry and no step notes, every drawing is identical to before; the popup and the steps stay inside the
  panel at 240, 340, 430 and 900 px; no button lies over another.
- P3: the orchestrator's tokens for the phase are not above those of the similar one; the entry is right without a hand
  edit; the owner sees the panel in the desktop app.
