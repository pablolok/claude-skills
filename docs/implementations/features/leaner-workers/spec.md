# savvy-flow: the same work for fewer tokens

[[BKLG-009]]. The limit set by the owner: **workers must not work worse**. Model, effort, quality skills, checks and
review stay as they are; what goes is context nobody uses, read again at every turn.

## Where the money goes

Measured on 2026-12-29 from the transcripts of the last 14 days on one machine, at list prices.

| what | measure |
|---|---|
| start of a Careful, session with many connected tools | 78k tokens: 827 names of connected tools and their servers' instructions, 182 skills |
| start of a relay or a Medium, same session | 15k to 18k tokens |
| Careful and Heavy runs | 285, median 66 turns for a Careful and 164 for a Heavy; each turn reads the start again |
| runs that used a connected tool | 25 of 285 |
| the advisor, a second model some setups let every agent consult | 22% of the Careful runs' cost, 13% of the Heavy runs'; nearly every run calls it |

The advisor is a setting of the person's own (`advisorModel`). The owner decided on 2026-12-29 that the workers do without
it: every worker's file says not to call it unless the brief asks. Denying the tool in the definition (`disallowedTools`)
does not take it away: a worker denied that way still had it. With the rule, two small trial tasks made no call; before,
238 of 263 Careful runs made at least one.

### Measured before P2

The same 14 days, 290 Careful and Heavy runs and the sessions that led them, at list prices.

| what | measure |
|---|---|
| output of tests and builds over 3,000 characters | 0.4% of what those workers read again |
| files read, through the shell or `Read` | about five sixths of what tool results weigh; a fifth to a quarter of it is text the worker had already seen, part of it after an edit or a compaction |
| workers whose context was compacted | 189 of 290; the median reaches 365k tokens |
| cutting the tasks so that a worker stops at 200k, simulated on the lean start | 4% to 15% less, by how much the next worker must read again |
| the orchestrator's own turns | about $14,100, against $6,200 for the Careful and Heavy workers |
| of it, the context above 150k tokens | about $6,000, 42%; the median turn reads 319k |
| of it, `SKILL.md` in the context | about $620, 4% |

So P2 as designed saves next to nothing, and the largest cost is the orchestrator's long context.

### Measured before P4

A shorter context is not one that starts from zero: after a summary (a compaction) the median turn still reads 193k tokens,
since the tools, the skills in use and the summary come back. Simulated on the 28 sessions that closed a flow (247 flows):

| what | saves |
|---|---|
| a summary at the end of each flow whose context is over 150k or 200k | 2% |
| a summary whenever the context reaches 300k, today about 367k | 14%, with many more summaries, each of which can lose a detail |
| the same at 250k | 1%: the summaries cost what they save |
| the connected tools a project never uses, switched off there (about 30k tokens a turn: names and instructions) | about 6%, nothing lost |

A new session for each entry starts at 108k and has not read what the next entry needs: it was not simulated, and the owner
prefers one session. So P4 is not worth its cost to the way they work; the unused connected tools are.

## The lean twins

`savvy-careful-lean` and `savvy-heavy-lean`: the full worker's file with a `tools` allowlist (files, both shells, skills,
web, the savvy-progress tools) and one line that says to stop and report when a connected tool is needed. A test holds
the rest equal: model, effort, every rule. The orchestrator launches them unless the brief needs a connected tool; in
doubt, the full one. In the plan, the gates, the costs and the panel's drawing they are `careful` and `heavy`.

**Rejected**: taking the connected tools out of the full workers (25 runs used them); leaving out the skills' listing too
(7k to 8k tokens) and naming each `SKILL.md` by path, as for Codex: a worker could no longer load one it finds it needs.

## The trial

The same brief, a real task ([[BKLG-008]]), in two separate copies of the repository, launched together.

| | full | lean |
|---|---|---|
| start, in a command-line session with fewer connected tools | 56.8k | 26.1k |
| tokens read again | 1.82M | 1.38M |
| the worker's own cost | $1.91 | $1.64 |
| the advisor | $1.62, one call | $2.74, two calls |
| tests of the scripts | 322 pass, 19 new | 324 pass, 21 new |
| skills loaded, of six asked | 6 | 6 |
| failed commands | 0 | 0 |
| the board of this repository | the same | the same |

Same design and same decisions; one differed (a folder two entries share), and the full one's was kept. One pair proves
no trend: the returns and defects of the next lean runs are watched, and the twins go if those rise. On the 260 runs with
no connected tool, 52k tokens less at the start would have been about $2.85 a run, 12% of what those tiers cost.

## Connected tools a project does not use

Every session lists the names and instructions of all the tools connected to it, used or not. At the start of a flow a script
reads the project's own transcripts and says which connected servers it has not called; the orchestrator asks once, with the
other start questions, whether to block them **in this project only**: deny rules in `.claude/settings.local.json`, a file
of that folder that stays out of git. Tried on this repository on 2026-12-29: the tools leave the session at once; what an
open conversation already lists goes at its next summary.

| # | decision | why |
|---|---|---|
| 1 | proposed, never done alone; the person may keep some | a tool unused so far may be needed tomorrow |
| 2 | asked once: what is kept is remembered, and only a server not seen before brings the question back | a question at every start is noise |
| 3 | only servers the person connected (claude.ai connectors, plugins, their own configuration) | the host's own tools drive the app, the browser, the panel |
| 4 | nothing said with little history or little to gain | no evidence, no question |
| 5 | a server called at most 10 times in 30 days, with 10 tools or more, is shown too, with its count | a call by Claude is not proof the person uses it: they say |
| 6 | the account's switch is never used | it turns a connector off in every project |

## Phases

| phase | state | what it delivers |
|---|---|---|
| **P1** Lean twins | ✅ — published on 2026-12-29, in use in three projects; on 2026-12-30, 95% of the last 20 Careful tasks, lean and not, were done at the first round | Heavy and Careful start with a third of the context, same work |
| **P2** Command output | 📋 — measured on 2026-12-29: worth 0.4%, to drop if the owner agrees | long output goes to a file, totals and failures read first; code read as now |
| **P3** The skill's rare parts | 📋 | what few flows use moves to `references/`, no rule lost |
| **P4** One entry per session | 📋 — measured on 2026-12-29: a summary at a flow's end is worth 2%, to drop if the owner agrees | proposed at an entry's close: the orchestrator's own context starts small |
| **P5** Unused connected tools (M) | ⏳ — written, tested and published on 2026-12-29, to see in a real flow | at the start of a flow, a proposal to block in this project the ones it never uses |

## Acceptance

Each phase is tried alone, on the same tasks before and after, and kept only if the checks pass, returns and defects found
in review do not rise, and the cost falls. One that makes the work worse is taken back.
