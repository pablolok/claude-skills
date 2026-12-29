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

The advisor is a setting of the person's own (`advisorModel`), not of this skill: its use in workers is theirs to decide.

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

## Phases

| phase | state | what it delivers |
|---|---|---|
| **P1** Lean twins | ⏳ — written and tried on 2026-12-29, to publish | Heavy and Careful start with a third of the context, same work |
| **P2** Command output | 📋 | long output goes to a file, totals and failures read first; code read as now |
| **P3** The skill's rare parts | 📋 | what few flows use moves to `references/`, no rule lost |
| **P4** One entry per session | 📋 | proposed at an entry's close: the orchestrator's own context starts small |

## Acceptance

Each phase is tried alone, on the same tasks before and after, and kept only if the checks pass, returns and defects found
in review do not rise, and the cost falls. One that makes the work worse is taken back.
