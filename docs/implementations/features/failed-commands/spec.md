# Failed commands told right ([[BKLG-005]])

A worker's card marks a command by its exit code alone. A test run piped into `grep` or `tail` ends with the pipe's code, so
red tests show a green tick; Codex hands on the code of the run, so the same red tests show a cross. The two families cannot be
compared, and a green row can hide failing tests.

## Measured on 2026-12-29

Workers of the last 14 days, read from the transcripts (Claude: 524 runs, 33,089 commands; Codex: 53 sessions, 2,097 commands).

| | Claude | Codex |
|---|---|---|
| test runs whose output holds a red summary | 429 | 75 |
| of these, shown as passed | **422 (98%)** | 1 |
| commands that end in an error, red tests and empty searches left out | 2.3% | 13–17% a day until 12-28, 10% on 12-29 |
| of these, refused by Codex's sandbox | — | 5% of all commands until 12-28, 1% on 12-29 |
| the same failed command run again at once | 16 times | 5 times |

- The marks are wrong far more often than the commands fail.
- What failed commands print is 1.4% of all a Claude worker's command output, and most of it was useful: a chain of reads whose last
  search found nothing.
- On 12-29 the relays' brief began to tell Codex how its shell and its sandbox answer: that cut the refusals.

## Decisions

| # | decision | why |
|---|---|---|
| 1 | three marks, the same for both families: passed, ran with red tests, error | red tests are a result, often wanted; an error is a command that gave none |
| 2 | red tests are read from the runner's own summary line, at the start of a line, with their number | the exit code is the pipe's; words like "failed" anywhere in the output are not proof |
| 3 | red tests win over the exit code | both a pipe's 0 and a runner's 1 say the same thing |
| 4 | a command that only reads (`cat`, `tail`, `grep` of a log) never gets the red mark | it shows an old run, it is not a run |
| 5 | a search that finds nothing is passed, for Claude too | it is an answer; the relay already reads it so |
| 6 | an output with no summary known keeps the mark of its exit code | in doubt nothing changes |
| 7 | the hook reads the output it already receives; nothing is said to a worker or to the orchestrator | no tokens |
| 8 | the `check` of a task is judged as today, by its exit code | it runs with no pipe, so its code is the run's |
| 9 | the five generic rules for the workers are dropped, agreed on 2026-12-29 | nothing to gain: a rule is read at every turn, repeats are 16 in 33,089 |

## The marks

- On the commands' rows: a green tick, an orange ring with the number of red tests (`9+` above nine), a red cross; the one under way as now.
- On the worker's screen: `$ npm test · 3 red tests` in orange; an error as now, with its cross.
- Under the rows one line says what the ring and the cross mean, only when one is there; in a narrow panel it wraps.

## Phases

| phase | state | what it delivers |
|---|---|---|
| **P1** Three marks (M) | 🔎 — shipped in savvy-progress 1.42.0 and savvy-flow 2.11.0 on 2026-12-29, on the approved drawing; to see in the real panel | the card tells passed, red tests and error apart, for Claude and for Codex |
| **P2** Generic rules (S) | ⛔ **dropped** on 2026-12-29 — measured: nothing to gain, a rule is read at every turn | at most five rules in the workers' definitions |

## Seen while building P1: steps closed on a worker still at work

A relay that ends its turn to wait for Codex, still running in the background, was asked at that stop to close its step count: it wrote
4 of 4 with 3 skipped seconds after Codex had started, and the card then showed finished steps for the whole run. The question about the
`check` already leaves such a stop alone; the one about the count did not.

- A stop with a command still running in the background is a pause: the count is not asked for. Other workers running beside it are not
  its own work and change nothing.
- A step skipped is never drawn as done (the owner, 2026-12-29: only what was completed is closed). A worker that closes with 4 of 4 and 3
  skipped reads `1 of 4`: one green step, and one row `3 steps skipped` with no tick. The workers' instructions stay as they are.
- For a Codex relay the open step says what Codex is doing now, from its status, not the note the relay wrote at the launch.

## Acceptance

- P1: on the 429 red Claude runs measured, the reader finds the red summary; on a sample of green runs and of commands that only read, it
  finds none. The card with no red run draws as it did, byte for byte. A relay whose status has no number yet draws as today.
- Steps: a worker that waits on a background command keeps its count; one that stops with nothing running is still asked to close it.

## Checked on 2026-12-29

- Replay of 42,630 real commands of the last 14 days through both readers: they agree on every one. Of 551 test runs with a red summary 549 are
  read as red; the two left are a run whose quotes do not parse and one that only searched an old log. No green run is read as red.
- The replay found two gaps that the invented cases had missed: a line that writes a file before the run (its quotes hid the run), and a test
  file that does not load while the others pass. Both are now cases of the shared table.
- 192 cards with no red run and no error draw byte for byte as before.
- An empty search was already no error for a Claude worker: the host itself does not flag it. The rule stays, for the few that arrive.
