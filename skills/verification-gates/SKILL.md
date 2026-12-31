---
name: verification-gates
description: Use before declaring code work done / handing it back — verify that the required automated gates are green across any stack (tests, builds, compilers, bundlers, linters, static analysis) and that nothing was silently removed. Applies to changed code in any language. Confirms green evidence rather than assuming it; who RUNS the gates depends on the project (some environments have the user run them). This is the "verify clean" back-half of clean-code-standards.
---

# Verification Gates

Use this before sending code work to the user as "done". The goal is to never hand back work while
required verification is still red, noisy, or unrun — and to catch accidental regressions. It's the
back-half of the `clean-code-standards` skill's cycle: plan clean →
write clean → **verify clean**.

## Who runs the gates

Confirming a gate is green is not the same as running it yourself. **Respect the project's rules on
who runs builds/tests.** In some environments (e.g. a code-only machine with no local stack, or a
repo whose instructions say not to run builds on your own initiative) the *user* runs the gates on
their side and pastes results back. In that case:

- Do not force-run a build/test the project says you shouldn't.
- State exactly which gates must be green and ask the user to run them, or point to the evidence.
- Only treat a gate as passed when there is real evidence — never assume.

Where you *are* expected to run gates, run them and read the output before declaring done.

Before running the gates, check that no other heavy job (gates, suite, typecheck, lint, build) runs
on the machine, from any session or worktree; if one does, wait for it to finish. Never run two at
once: parallel full runs can exhaust the machine's memory.

## Evidence reuse

A recorded green result can satisfy the same gate without a duplicate run only when its provenance
identifies the command, exit status, totals and the final relevant files (including untracked files),
inputs, dependencies and environment. A commit id alone is insufficient for a dirty working tree.
After any relevant change, rerun the affected checks and any full gate the project requires. Never
weaken a required full gate into covering tests. Reuse is not permission to skip the full gate.

After a review correction, one reviewer checks the changed points; repeat the whole review only when
the scope or risk changes. A specialist security audit remains separate where the project requires it.
After compaction, recover the evidence and pending checks from the ledger; unknown provenance means
unverified, not a fresh green. One reviewer per diff is the default unless the project asks for more.

## What to verify (changed code paths)

1. The required automated gates were **identified from the repository** (docs, scripts, CI config,
   explicit instructions) — not guessed.
2. Each required gate was actually run (by you or the user), or its absence is called out. A runner that cannot
   load the project's config ("cannot find package" for the test framework itself) is not a result: the dependencies
   are not installed, and a package runner (`npx`, `bunx`) fetched a loose copy. Run the project's install command
   first, then the gate.
3. Required **tests** passed.
4. Required **linting / type-checking / static analysis** passed.
   Check that the type check covers test files; if the project's config includes only sources, new tests are never
   type-checked — compile them once with a temporary config that includes them, then delete it.
5. Any required **build / compile / bundle / package** step succeeded.
6. Build/compile/bundle/lint/static-analysis output is **warning-free**, unless the repo or user
   documents an allowed warning exception.
7. Warning-free status came from **fixing the underlying issue**, not from suppressing diagnostics
   (pragmas, blanket ignore settings, `.editorconfig` severity downgrades, suppression attributes,
   or equivalents) — unless the repo documents a justified, locally-scoped exception. (Generated EF
   migration files under `Migrations/` are an allowed exception when the suppression stays confined
   to that migration code.)
8. Removals, disabled behaviors, deleted branches, or stripped configuration introduced by the change
   are **justified by the request** — not accidental regressions.

## Rules

- Determine the changed areas and their stacks from the modified files and repo structure.
- Derive the expected commands from project docs, scripts, CI conventions, or explicit instructions.
- Treat **missing evidence as a violation** — don't assume a check passed because no failure was
  mentioned.
- **A change to shared data or configuration is verified on every view that reads it** (each list, period, version
  or report), each against an independent count taken from the store itself — never on a sample, and never as
  "shows a value": a fix checked on one view and on "not empty" was declared done while other views still counted
  the same records twice.
- **A change to a shared function's contract (what it throws, retries or returns) runs its callers' tests before the
  full gate**: list its importers and run their tests with its own, because a caller's test may pin the old contract.
  The "before" of a check is read with `git show HEAD:<file>` or in a separate worktree, never with `git stash` in a
  working tree others share: the stash takes their edits too, and its pop can turn a staged move into an add and a
  delete.
- **Evidence is the runner's totals, read whole**: the count of tests run, passed, failed and skipped, compared with
  the suite's known size. A count far off means the runner ran something else (a folder taken as a single file, a
  filter, a skipped module) — a false red or a false green. Never through `| tail`/`| head`: they cut the totals off
  and report their own exit status. Each skip is named and justified, or it is a gap. The same for a build or compile
  gate: it shows what it compiled (files, targets) — a variant whose inputs were missing printed "compiles" having
  compiled nothing, and was reported green.
- Treat warnings in required build/compile/bundle/lint/static-analysis output as violations unless
  explicitly allowed.
- Treat suppressions that hide required diagnostics as violations (except the EF `Migrations/` case
  above).
- For compiled/bundled codebases, require a successful, warning-free build before "done".
- For mixed-stack changes, require the relevant gates for **each** affected stack.
- Inspect the diff for removals or behavior-reducing edits. If code, markup, styling, config,
  conditionals, or data mappings were removed, confirm the request actually asked for that. Treat
  **unexplained removals as regressions** — blocking even when tests and builds are green.
- If the correct verification command is genuinely unclear, report that as a **blocking gap** instead
  of inventing a command.
- **A gate that fails and names no error, or passes only with other flags than the project's, is a red with an unknown
  cause**, never "the environment": the project's own command must pass before the commit. Look first for a build server or
  worker process left by an earlier or sandboxed run (compare start times and parents), and stop only the ones this work
  started. A worker's report that swapped the command is asked for the cause.
- To learn whether a failing gate predates the change, run it on a separate checkout (a worktree, or the gate
  pointed at the base commit) — never by stashing the working tree: a plain stash and pop drops what was staged,
  and the next commit silently leaves files out (reading the staged diff before the commit is `diff-self-review`'s).
- A red called **"expected"** (a published copy not yet regenerated, a known flaky test) is read before it is
  dismissed: its assertion names what it checks. A test that asserts content the change rewrote is a real failure
  hiding among the expected ones.
- A red that is a **timeout in a file the change does not touch** is re-run alone and with a longer timeout, the
  machine's load noted: passing that way, it is load and is reported as such — never called pre-existing, nor caused
  by the change, without that run.
- **Before raising a timeout in the code, read the state at the failure**: print the rendered output, or the object the wait
  polls, untruncated — it names the cause. A failure that moves to the new timeout means the awaited condition never
  arrives, and no longer wait will fix it.
- Changes prepared in parallel and applied together are not compatible just because they apply without a textual
  conflict. First check each started from the integration branch's head (an isolated copy can start from the remote's
  default branch instead) and take its diff against its own starting commit; then, for every piece of data a change
  reads or interprets, list what else writes it after that base (the other changes included) and re-read the change
  against those writers. Applied as patches with `git apply --3way --index`, they land **staged** (read them as
  `diff-self-review` does); a second apply reported clean is checked for a hunk that landed twice.
- **A change aimed at one platform is verified on that platform**: a fix for a phone browser, touch input, the
  on-screen keyboard or an installed web app is proven on a simulator or device with that input — an emulated
  viewport, a desktop browser or a layout-only probe cannot show it. With none available, the change ships with the
  platform check named as pending, never as verified; a fix that passed every desktop gate shipped with the defect.
  The same for a file that only a hosted service reads (a deploy, CI or infrastructure config): running or parsing it
  locally proves its values, not that the service accepts it, since the service can apply rules its docs omit. It is
  verified by the service's own validator or a test deployment read to its result; otherwise that check is pending.
- **A layout change is looked at rendered, at the narrowest width it must fit, before it ships**: tests and a fit
  computed from font metrics are a prediction. A tile computed to fit with 2 px to spare wrapped its label once a
  small glyph was added; another, measured nowhere, cut its value short.
- **A feature built to run over long real input** (a simulation, a batch, a migration, a replay) gets one run on the
  real full-length input before "done", its result read — not only "it finished". Fixtures sized for unit tests end
  before the behaviour that appears after a while: a one-time stop meant for live use froze a long replay early, and
  every gate was green. Without the real input, that run is named as pending.
- **A test proves only what it compares against.** Where a value the code writes crosses a constraint enforced
  elsewhere (a database trigger or CHECK, a range bound inclusive or exclusive), the expected value comes from that
  constraint or its twin in the code, never from a literal the test's author chose; a double of that boundary that
  does not model the guard cannot see the mismatch.
- **A change judged by a threshold does not move that threshold.** When the work also loosens the rule its result is
  measured by (what counts as "still", "close enough", "passing"), report the result under the old rule beside the new
  one and name the loosening as a decision for the owner — a settle count read 11/16 under a rule loosened in the same
  change, and fewer under the one the target was set with.

### Expected gates by stack (examples)

- **C# / .NET:** solution/project build, tests, analyzers, warning-free compiler output.
- **Frontend (Angular/React/Vue/…):** project-standard build, tests, lint, framework diagnostics.
- **Scripts (PowerShell/Python/shell):** relevant tests plus lint/static analysis where defined.
- **Library/package changes:** packaging or import-validation steps when treated as release gates.

## Design-constraint gates (not just automated tools)

Green tests/build/lint do NOT clear the work by themselves — a change can be fully green and still
have landed a design violation the tools don't check. Before "done", also verify the design
constraints the project treats as binding, and treat a violation as **blocking**, same as a red test:

- **No concrete member-name branch in shared/multi-member code.** For any shared/strategy/registry/
  component file the change touched, scan the diff (and grep the touched shared modules) for a concrete
  family-member name used as a branch or flag — a member literal (provider/source-type/channel/tenant/
  plan…) in an `if`/`switch`/`?:`, or a per-member boolean (`xIsMember`). Finding one is a **blocking
  violation**: the behaviour belongs to the member (strategy/metadata) with a generic seam + registry
  dispatch in the shared code (and a generic default member when none is specified), per
  `pre-implementation-review`'s Hard-fails. Do not hand back green work that added one. (A quick grep
  for the family's known member names across the shared files the diff touched confirms each hit is
  data/registration, not a branch.)
- More generally, re-check the standing design constraints for the touched layer (layering — no direct
  data access in presentation/handler code; model constants for domain literals; injected collaborators
  for time/randomness/config; no `any`/warning-suppression). These are verified by reading the diff, not
  by a tool — the tool being green is necessary, not sufficient.

## File-placement gate — where the new files LANDED, and what each folder now contains

**No automated gate can see this one.** Lint, type-checkers, and tests are all indifferent to which
folder a file sits in, so a misplaced file passes every check and is found only by a human reading the
tree — by which time moving it is expensive and the folder's name has stopped describing its contents.
That makes placement a verification step, not a matter of taste, and it is the counterpart to
`pre-implementation-review`'s `File Placement` section: the review decided where each file should go,
and this gate checks where it actually went and what the surrounding folders now hold.

Before "done", for every file the change **created, moved, or renamed**:

1. **One responsibility per file, and the filename states it.** A name needing "and", or a `utils`/
   `helpers`/`misc` name, means the responsibility was never decided.
2. **Its folder's name still describes every file in it.** List the folder's contents and ask what the
   name claims. Then classify each entry as *an instance of that concept* or *merely related to it*.
   Related-but-not-an-instance is the accretion smell — a folder named for one concept collecting
   vocabularies, orchestrators, adapters, and constants that merely touch it. This is the exact defect
   that reached 11 files in a 4-file folder before a human noticed.
3. **Shared contracts sit ABOVE the layers that share them**, never inside one of them — otherwise the
   other layer imports an implementation folder to learn an interface.
4. **Nothing outside an implementation folder reaches INTO it for data.** If a non-implementation
   imports a constant from an implementations folder, that constant belongs in its own module. (Real
   instance: a presentation adapter importing a MIME constant from an implementation's private helper.)
5. **The dependency direction is still acyclic.** Where files import upward out of their folder, verify
   each upward target is a leaf. State the check, don't assume it.

Treat a violation as **blocking, but proportionate**: the fix is a move plus an import rewrite, which
is cheap right now and only gets dearer. A pure move must not change behaviour — so prove it did not
by showing the test count is **identical** before and after, which is the signal that distinguishes a
move from an accidental edit.

If a folder was already accreted before this change, say so explicitly and propose the split rather
than adding to it silently.

## Remediation

1. If all gates are green (with real evidence) **and the design-constraint gates pass**, the work may
   be handed to the user.
2. If any gate is red, noisy, unrun, or shows an unexplained removal, **resolve or clearly surface it
   first**. Do not downgrade a blocking violation into a soft suggestion.
