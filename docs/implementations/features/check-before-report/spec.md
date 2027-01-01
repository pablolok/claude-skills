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

Workers that talk to each other: the developer hands its work in, a fresh pair of eyes tries it, the defects go back to the developer, and the orchestrator
is woken once, by work that was tried.

### Who starts it: the panel

The panel already holds a report whose check has not passed. In the same place, when the task has a tester, it starts one, waits for its answer, and:

| The answer | What happens |
|---|---|
| passes | the report is delivered, with one line added: passed, at which round, and under it the medium and low defects, ten lines at most; first of all, as they are, the lines that call high a piece that passed: the pieces decide, and the orchestrator reads |
| finds defects, rounds left | the report is sent back **with the defects**: mend what is real, say in the report what is not, hand in again |
| finds defects at the third round | the report is delivered with the defects still open added to it: the orchestrator changes the method or asks |
| none (stopped, failed, over 15 minutes, no verdict line) | the report is delivered, saying so |

The developer that writes a line starting with `DISPUTED:` in its report, having edited nothing, disputes the defects: no new tester, its reasons and the defects go to the orchestrator
together. So does one that hands in again after doing nothing but read. **Anything else counts as a change**, and a new tester starts: a script, a build, a call to a connected tool. The first
version looked for commands known to write and missed all of those, which are how pictures and poses are mended (found by the review, 2026-12-30): work mended by a script read as "changed nothing", and
work changed after a pass kept it. In doubt it is a change, for one tester too many costs about ten cents and a false pass costs the trust in all of them.

Why the panel and not the developer, as first designed. Measured on 2026-12-30: the `Agent` tool costs every worker 5,900 tokens of context, read again at every
step (a lean Careful starts at 33,000, the full one at 65,600), and only the full types have it. Started by the panel it costs the developer nothing, works for every
tier and for the Codex relays, cannot be forgotten, and the developer does not choose what is tried. Proven with a probe: a hook on a worker's tool call started an
agent under that worker, waited 53 seconds and answered the call with its report, which woke nobody else. A hook has 40 seconds of its own time and up to 20 minutes of waiting inside
the engine's calls, so the wait must be one of those.

**Only work of the worker's own is a pause.** The host lists the whole session's background work, so a command of another worker once let a report through untried. A worker that
reports while its own command runs is told as not tried yet, and is tried when it reports again; a pass beside a server left running stays one, and names it.

Where the panel is missing or too old (its schema offers no `tester`), the orchestrator starts the tester itself before it accepts.

### What the orchestrator gives

A task of `progress` carries `tester`: the path of a **test brief**, a file the orchestrator writes from the request. A path and not the text, for the tasks are sent
again at every call. A task without it has no tester. The plan shown to the user names the tasks that get one, each with its reason in a few words.

**Which tasks: the orchestrator decides while it plans.** The question is: *if this were wrong and the check were green, who would notice, and what would it cost?*
What usually says yes: permissions, money, personal data, stored data deleted or migrated, an interface other parts use, a behaviour no automated test shows, a result
judged by eye. A purely mechanical task never.

An option of the panel, `tester`, also set by `/savvy-tester`: **auto** (default, as above), **off** (the field is ignored), **always** (every task that changes something gets one). The
answer to a `progress` call that sets tasks says the value when it is not `auto`.

### The tester itself

A type of its own, `savvy-tester`: Sonnet, medium effort, files to read and a shell, nothing else. Its rules live in its definition, so a test brief holds only the case.

- It has not seen the work and is not told what changed, by whom, or what the developer thinks. It does not read reports, plans or other rounds.
- It **tries**: runs the thing, writes a failing test in a folder of its own, opens each picture at full size and enlarges each part. It does not comment on style.
- It changes nothing in the project and leaves the tree as it found it.
- Each defect carries where, what it did, what it saw, what should have been, and a grade: **high**, it is wrong or cannot be so, even when all the rest is good; **medium**, right in substance,
  something slight is off; **low**, a matter of finish. Only high fails the work; the others are listed under the line that says it passed.
  First written by how soon one notices, and with medium failing too: an arm that no body could have came out as medium in two rounds, was argued away and shown, and the owner
  refused it at sight; while slight things sent work back. A known fault passed as medium now sets the tester aside, so the key tests the grade too.
- Its answer opens with `VERDICT: PASS` or `VERDICT: FAIL`. In doubt it says what makes it doubt, and does not fail the work for it.

A new one every round: a tester that has seen the first version is no longer fresh, and an answer to a second message goes to the main session.

### Work judged by eye

The case: ten poses of a character passed every number and the orchestrator's look at a reduced sheet; the owner saw in one glance that an arm was wrung. Then three rounds by hand, told by the session that ran them (2026-12-30):

| | Round 1 | Round 2 | Round 3, grades and givens told |
|---|---|---|---|
| known faults caught | 4 of 4 | 3 of 3 | 3 of 3 |
| known good passed | 1 of 1 | 0 of 1 | 2 of 2 |
| new pictures failed | 8 of 16: 7 real, 1 false | 19 of 24; of the 5 marked high, none was | 10 of 25; the 2 marked high were real, but medium |
| time, tokens | 84 s, 96k | 95 s, 140k | 144 s, 147k |

The first two had the same prompt and model and a very different harshness; in the third the pictures were partly others too, so how much the prompt did is not known. A blind comparison
of 8 pairs, before against after (53 s, 78k), found the new better in 4, equal in 3, and one small loss, true, that no round had said. So for this kind of work the test brief also holds:

- **known faults and known goods, mixed in with the new work** and not told: two faults the owner once caught and two results the owner accepted. The key stays out of the folder. A tester that passes a fault or
  fails a good **is set aside**: its verdict is worth nothing, and "until it passes" would never end;
- what the grades mean for this subject, and **what is given** and no fault (a character's build, the camera, an unfinished floor);
- from the second round on, **before against after, blind**, when something that existed was mended: it says what got worse, which pass or fail does not.

**The panel compares with the key.** Beside the test brief may stand a file of the same name ending in `.key`, one line a piece (`p04 fault`, `p13 good`), written by whoever
mixes the pieces, and never named to the tester. With such a key the tester's answer lists every piece (`p04 FAIL`). A verdict that misses a fault or fails a good is set aside: the
developer never sees it and a new tester starts, once for each hand-in and without using up a round. With a key the overall line decides nothing, for the known faults make every right tester answer `FAIL`: the
round passes when every piece the key does not name passes, and the developer is told which pieces are known, to leave out what is said of them. Set aside twice, the report is delivered saying that no tester could be trusted, which means
that the test brief is not clear.

The orchestrator still looks last, at the same enlarged pictures, and shows the owner the result only with what is still wrong said.

Seen in a third run by hand, 14 pictures and five rounds (84 to 122 s, 105k to 145k tokens each): every round was trusted by its
known pieces, and two trusted testers still gave opposite answers on one unchanged picture. Such a piece is the orchestrator's to
judge. A tester asked only what the pictures show (21 s, 60k tokens) found two that told another action.

## 4. In the circuit

Chosen by the owner on 2026-12-30, on a drawing made with the panel's own graphics. A tester shown as a chip under "outside
the plan" said nothing of whom it was testing, and one that had found defects read "delivered", in green.

- **The tester hangs from its developer**: a tile of its own under the chip, joined by a cord, with its figure, one word and the
  round. `trying` (violet, the only one that moves), `2 defects` (red; how many fail the work, or just `defects` when its answer
  does not let them be counted), `passed` (green), `disputed` (red), `no verdict` (grey). One tile a task, that of the last round.
  The layout makes the room: a row with a tester is taller, and the wires of its chip go down beside the tile. Under a delivered chip
  the tile is lower and on one line. A press on the tile or the cord opens the tester, on the chip its developer.
  Two shapes were tried before: a tag that looked for room among the wires (in a real flow it lost its word, answered a press in seven
  pixels only, and its amber read as a worker at work: no tester is amber since) and a strip inside the chip (savvy-progress 1.48.0; the
  owner did not understand it). The tile is the owner's choice of 2026-12-31.
- **One sees them talk**: a letter goes down the cord with the work to try and up with the answer, slow enough to be read, with its
  words beside it; while the tester is at work the cord runs.
- **The conversation is in both cards**: a bubble each, round by round, the last three: the developer hands in, the tester answers with
  its word, how long it took and what it found, or why there is no verdict; the developer may dispute it. It is what was said: a pass
  stays a pass there when the work changed later. A bubble of a tester opens its card. Back returns the way one came. Only facts the
  panel already keeps, nothing for a model to read or write.
- **Their letters are in the messages**: `A → Tester: to try, round 1`, `Tester → A: 2 defects, round 1`, `Tester → A:
  passed, round 2`, in the tile's colours, by time among the orchestrator's; the list stays four long.
- **It has a look of its own**: violet, a visor and a lens, in the list, in the tile and on its card, whatever the theme.
- **In the list** its row follows its developer's.
- With no tester in the flow every drawing stays as it was, byte for byte.

### What is decided after the tester

Asked by the owner on 2027-01-01, before a circuit with four testers left red after their third round: nothing there told that two had been
done again by another method, that one was kept with a proof, and that one had been let through with none.

- **A task its tester did not pass is closed only by a ruling.** Not passed, not trusted or with no verdict, the `progress` call that closes it
  is refused whole until the orchestrator says one of four things: `redone` by another method, in the task it names; `kept`, with the proof that
  the tester is wrong; `waits` for the owner, while the other work goes on; `approved`, with the owner's words. A ruling is of the attempt
  it was given on: work begun again on the task needs its own.
- **The tile says it first**: `redone in 15` (grey), `kept` (blue), `waits for you` (violet), `approved by you` (green), and the tester's word after
  it in its own colour. Red alone is left where nobody has decided.
- **The cards end with it**: under the conversation, in the developer's card and in the tester's, what was decided, why, and what is left.
- **The pictures open from there**, in a view of their own with what each shows: up to four PNG, 2 MiB together, the limits of the
  panel. The ruling names the files; they are read when the view opens and kept nowhere else, so a picture moved or changed since is told.
- A pass can carry a ruling too, so that the owner sees what was accepted of work judged by eye.

## 5. Phases

| Phase | State | What it delivers |
|---|---|---|
| **P1** Check | ✅ — shipped in savvy-progress 1.35.0 and savvy-flow 2.6.0; proven in a command-line session, proven on 2026-12-30 | section 2, and the defect of section 1 |
| **P2** Tester | ✅ — built and reviewed on 2026-12-30, proven in real flows of the desktop app; the slight defects graded on the pieces' rows are seen under a real report on 2026-12-31 | section 3 |
| **P3** The tester beside its developer, and their letters | 🔎 — built and looked at in pictures on 2026-12-30; seen by the owner in a real flow on 2026-12-31, who could hardly read or press it; made again the same day, as a strip and then, on their choice, as a tile that hangs from the chip, with letters and a conversation; the tile, the cord and the outcomes seen in a real flow on 2027-01-01, the moving letters still to see | section 4 |
| **P4** Trial | ⏳ — the first real job, on 2026-12-30 ([[BKLG-016]]): two real defects with every test green, both mended before the hand-in, none false; an independent review after it still found eight points, five worth a mend. The second, on 2026-12-31, by another session on work judged by eye: 95 s and about 100k tokens, passed at round 1, the five known pieces right, no false alarm that cost a round, by that session's account. Its slight defects never reached the orchestrator: the answer gave each grade in the last cell of its piece's row (`p01 PASS \| what is seen \| defect \| medium`), and the panel read a grade only at the start of a line. Mended the same day: grades are read on the rows too, and a line whose grade cannot be read, or a high beside a piece that passed, is quoted . Fourteen jobs by 2027-01-01, below | one real job done with the tester, measured against the previous one |

### The trial so far (2027-01-01)

Fourteen real jobs: the first one here, and thirteen of one long flow on work judged by eye, with 31 testers, one to three
minutes each, about $0.60-0.85 a tester.

| Outcome of the thirteen | Jobs |
|---|---|
| passed, at round 1, 1, 2, 2 and 3 | 5 |
| not passed after three rounds | 3: in two every high defect was true, by that flow's account; in one the last was false (a chain hid the shoulder) |
| set aside, two testers in a row wrong on the known pieces | 5 |

- **In all five set aside, the two testers were wrong on the very same known pieces.** Four times they failed goods, once
  only a fault passed. By that flow's account two times the goods were at fault: old pictures with real defects, then
  pictures drawn in another way than the new ones. So the cause is in the pieces chosen before it is in the brief, while the report says
  "the test brief is not clear".
- **What a tester set aside saw is lost to the report**, and much of it was true: in one job three of four defects that both
  testers repeated, in another both read the main action as a man who weeps. The orchestrator had to open their transcripts.
- **A tester set aside was also overruled in silence.** In one job both gave the same defect as high; the orchestrator called it
  slight to the user by itself, and it was grave. The owner found it by asking.
- One pass was too kind: the tester graded medium a cloth painted on the skin, which the orchestrator's look found grave.
- Not measured: the cost per accepted task against the same work without a tester; there is no such pair.

Mended on 2027-01-01 (savvy-progress 1.50.0, savvy-flow 2.15.2): a report set aside names the known pieces that both missed and how (a good
failed, a fault passed), says to look at them first, and carries the new pieces that both failed with the words of each; the tile says `not trusted`.
A tester's high is mended or told to the user with its grade, never lowered in silence. Tried on the answers of the five real jobs: each
report names the right pieces, and the defect that had been called slight is in it.

**The trial decides.** The tester stays only if, together: the Claude cost per accepted task is not higher; it found at
least one real defect that had passed the check; fewer than a third of its findings were false; the time grew by at most
a quarter. Otherwise the default becomes off, or the tester goes.

**Token budget of the change itself**: `savvy-flow/SKILL.md` is read again at every orchestrator step, so it may not
grow: what is added is cut elsewhere.
