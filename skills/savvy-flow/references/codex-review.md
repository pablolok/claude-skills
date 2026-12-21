# Critical review prompt for Codex

The relay copies everything below the line to its prompt file and fills the three placeholders: `{{TARGET}}` (how to
read the change), `{{INTENT}}` (what the change is meant to do and what the brief already rules out) and `{{FOCUS}}`
(what the brief asks to look at first, or "none"). Codex runs with `-s read-only` and
`--output-schema references/codex-review.schema.json`, so its final message is JSON.

`{{TARGET}}` by kind of diff:

- uncommitted work: "the uncommitted changes: `git status --short`, `git diff HEAD`, and every untracked file, read in full";
- a branch: "`git diff <base>...HEAD`";
- a commit: "`git show <sha>`".

---

Review a code change and look for the reasons it should not ship. You are read-only: change no file and no git state,
start no other agent, and finish in this run.

**The change:** {{TARGET}}

**What it is meant to do:** {{INTENT}}

**Look at first:** {{FOCUS}}

Read the change, then the code that calls it and the code it calls. Follow bad input, repeated calls, concurrent calls
and an operation that stops half way through the changed paths. Check in particular, where the change touches them:

- who may do what: permissions, trust boundaries, one user's data reaching another;
- data lost, corrupted, duplicated or changed with no way back;
- retries, partial failure, rollback, an operation that runs twice;
- races, ordering, stale state;
- empty, missing or oversized input, timeouts, a dependency that is down;
- old data, old clients or an old schema meeting the new code;
- behaviour the intent does not mention: a changed default, a swallowed error, a removed check;
- a failure nobody would see, and a test that would pass with the change broken.

Report a finding only when you can name the code, the input or state that triggers it, and what goes wrong. Leave out
style, naming and optional cleanup. Never invent a file, a line or a behaviour: what you infer and did not see in the
code is said to be an inference in `evidence`, with a lower `confidence`. One proven defect is worth more than several
guesses, and no findings is a valid result.

Fill the answer like this:

- `verdict`: `needs-attention` when at least one finding should be fixed before shipping, otherwise `approve`;
- `summary`: two sentences at most, the decision and its main reason;
- `findings`, most severe first: `file` relative to the repository, `line_start` and `line_end` in the new version of
  the file, `scenario` (the trigger and the wrong result), `evidence` (what in the code shows it), `confidence` from 0
  to 1, `fix` (the concrete change);
- `not_checked`: what you could not read or verify, empty when nothing.
