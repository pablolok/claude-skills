# Savvy Progress

A Claude Code mod: a progress bar above the prompt and a live panel of subagents. Made for the savvy-flow plugin, and
useful with any subagents. It holds no skill: the plugin is its hooks module alone.

The panel remembers bounded worker activity, file counts and command outcomes in session state, including Codex relay
activity from its status file. Completed task durations and costs are kept by tier in the plugin store across sessions.
Recorded command names contain only the program and, where applicable, its subcommand; command arguments are never stored there.

Originally by johnnyvizz (github.com/johnnyvizz/claude-kit), MIT; imported from main on 2026-10-11. The licence and
its copyright notice are in `LICENSE` and stay with every copy of this folder.

## Installing

```bash
claude plugin marketplace add pablolok/claude-skills
claude plugin install savvy-progress@pablolok-skills --scope user
```

Restart the session afterwards. The mod is built on function hooks (`hooks/register.tsx`), an early-access Claude Code
API that may change between releases. It works only as a plugin: a managed copy leaves out `.claude-plugin/`, which
the mod needs.

## What it draws

- **Progress bar**: the flow's title, phase, accepted tasks out of planned, and a button with the crew size (the
  panel's rows: running, finished and planned) that opens the panel. It appears once something reports progress
  (savvy-flow does) or a `savvy-*` worker starts. It says what the panel says: every agent the panel lists as running,
  of any type (a reviewer or a verifier outside the plan too), is counted beside the tasks (`Review 1/1 · 1 running`),
  and while one runs the bar stops at 99%, so every task accepted reads 100% only once nothing runs. The faint layer
  past the fill stays the plan's own workers, handed a task and not yet accepted.
- **Agents panel** (`/agents-info` toggles it): running, finished and planned subagents with model and version, effort, task
  progress, context, estimated cost and time. Each savvy tier animates its own figure (Tools wears Medium's
  costume in a color of its own); `prefers-reduced-motion` stops them. **Clear finished** (*Svuota finiti* in Italian), beside the Finished heading, empties that list; the
  orchestrator can do the same with the progress tool's `clearFinished: true`. The cleared runs stay counted in the
  header's cost, tokens and time and in the tiers' records, running runs and planned tasks are untouched, and a
  cleared run that runs again comes back.
  In a flow with rounds the list shows the circuit's lines (see below), in the terminal as plain text buttons, and under
  each open one its rows: at work, finished, planned. The headings go, and Clear finished moves among the buttons at the
  top; it hides rows and leaves the count of a line as it is.
  Claude runs name the resolved model the engine reports (for example `Opus 5.5 · xhigh`); a planned alias learns
  its version from the newest resolved run of that family in the session (an alias resolves to the newest, so a run
  pinned to an older model never relabels it) and keeps the bare alias until then. The
  engine exposes no API to resolve an arbitrary alias. Codex relays declare their exact model slug and reasoning
  effort through `step` (for example `Codex · Sol 6.1 · high`). Planned Codex tasks and runs awaiting that declaration
  predict the relay's choice from `~/.codex/models_cache.json` under the user's home: the visible (`list`) model
  ending in the family's suffix with the lowest priority. The cache is read at most once a minute; an absent or
  unreadable cache leaves the bare intensity (`Codex · Sol`); a re-read that finds the same models redraws nothing.
  A run awaiting its declaration predicts the effort too: Luna low, Terra medium, Sol high and Astra high. A planned
  Codex task names no effort (`Codex · Sol 6.1`): the user's effort for Codex is in its brief, which the bar never
  sees.
  Codex rows show their own session's cumulative tokens and estimated cost once the relay declares its
  `codexStatus` filename stem; an unavailable snapshot or price reads as `—`. The row uses the snapshot's concrete
  action as its step note. A fresh snapshot saying `running` keeps the row running after its Claude relay stops;
  once its heartbeat is older than 15 seconds, the next poll uses the relay's own state instead.
  A finished worker with declared but unfinished steps keeps its steps' ratio, drawn grey; it does not jump to a full
  bar (see `step` below).
  An answered turn whose engine roster still reports `running` or `waiting` stays live, with its bar capped at
  99%, until the roster confirms completion. This applies to every worker, including relays with no `codexStatus`.
  A waiting worker finishes when its roster becomes `idle` or `completed`, and fails if it becomes `failed` or
  `killed`; it need not issue another model request to update the panel.
  A worker that delivered its report through the host's `SubagentHandback` tool is finished at once, whatever its
  roster says: a command it left in the background keeps the roster at `waiting` for as long as that command lives,
  so its row reads `background work left running` instead of running on. A later turn (a SendMessage, its background
  work waking it) makes it a running row that has not reported yet. The host hands that tool to a background
  subagent only in some permission modes (auto among them); a worker without it ends with a plain answer and,
  with background work left, stays `waiting` until the roster settles.
  A resumed worker takes a new task title from SendMessage's `summary` and starts at attempt 1 for that title. On a task
  of the plan, a `summary` that is no task's title is a further attempt at that task: the row keeps the task's title and
  shows the summary as its note, and every view says `attempt 2`. The task a worker finished before it was resumed on another stays in Finished, and what
  it spent stays in the header's cost, tokens and time, until a new flow starts.
  This also works when SendMessage reuses an existing loop without `agent.spawn`: the queued title takes effect
  before that agent's next model turn, without renaming steps of its current turn.
- **Circuit view**: on the desktop app, the button beside Collapse switches the open panel between the list (the
  default) and the circuit: the plan as a board, each task a chip with its worker's figure, tier, model, state and
  steps, each dependency a wire, the orchestrator with its own model on top and the last four messages below. Work
  outside the plan has a group of its own. The board keeps every chip until a new flow starts, also after the bar is
  dismissed, the flow is finished or the finished runs are cleared from the list. Workers walk to their chips, letters
  travel both ways, and dots run along wires feeding work in progress. Only the lines below show times, by the minute, so
  it is drawn again only when something changes. A plan too long to draw shows the list, with a line saying so. The
  terminal, the editor and the collapsed panel have no circuit.
  In a flow with rounds each round is a line with its name, its tasks and its time at work, and a press opens or closes
  what is under it. The last round is open and the others are folded; what a press decides holds until a new flow. When
  the open rounds are too much to draw, the ones pressed longest ago fold again. What ran after the flow was finished
  and is no task of it is under a dashed line of its own, "Outside the flow", closed at first, also in a flow with no
  rounds; it has the ring of what is under way while one of its runs is at work. The list and the Gantt show the same
  lines, and what is opened in one view is open in the others.
- **Card and Gantt**: on the desktop app, a press on a worker, running or finished, opens its card: what it is doing,
  its steps, tokens, cost and context, the tasks it needs and the ones that need it, its times, the files and commands
  it worked on, its messages. Where the tile has the room, the cost has beside it how much of the 5 hours of the worker's
  own plan it took (`$5.20 · 2%`, under `Cost · 5h`), or of the week once it is over the whole of them (`Cost · week`). The command rows show a green tick for a pass, an orange ring with the count for a run
  with red tests, and a red cross for a command error. The screen gives the full red-test count, and the ring says
  `9+` above nine. An empty search counts as a pass. The orchestrator on the circuit, or the Gantt button of the list,
  opens the plan over time: what is delivered, what is under way, an estimate of the rest, and the chain of tasks that decides when the
  plan ends. A press on a Gantt row opens its worker's card, and Back returns to where the press was, through the cards that led there. The Gantt row and
  card lane say the same of when a task ends. On the worker's current lane the card also shows how much time is left.
  Hover over a timeline stretch to see its kind, timing, file counts, or command outcomes, including red tests.
  Estimates use the mean of the past durations of a tier, the last ones of this flow counting more, and, once two steps
  are closed, the worker's pace. Only as many tasks go on at once as the flow has been running, with its usual pause
  between two in the same place, so the chain also holds a task that waits for a place alone. The header gives the likely
  end as a range, from 0.7 to 1.8 times the time left, and the exact time once all is delivered. With no past durations the Gantt shows the
  order alone. A task sent with `asks: true` has a result that goes to the user, and what waits for it waits for their
  yes. Its row says “then your yes”, and “waits for your yes” once it is delivered. The rows after it, in violet, say how
  long after the yes they end (“yes + 2 h” in a narrow panel), not at what time. The worker's card says the same, and so
  does the header when the last task is one of them. The axis has times up to the last end that waits for no yes, or to
  the present; past it only its lines. Work that needs no yes takes the free places first. The yes counts as given once a
  task that waits for it has started, or once the plan is sent without the task that asks (an empty `tasks` means that
  every one left was accepted). Every task has its row, however many there are; when a plan with no rounds is too long to draw, the
  delivered ones are left out first. A task that waits for no other says “ready to start” when it has a place now, “in
  line” when the places are taken. The size of a task, where the plan gives one, stands beside its number in the Gantt and beside its tier in
  the card; a narrow panel leaves it out before a time, and the alternative text has it in full. It moves the usual time
  of the tier with half its weight, from 0.5 to 2 times, once 15 finished tasks had a size and 5 of them that one. A
  running task past its usual duration without enough steps to measure its pace is marked “longer than
  usual” where there is room, and keeps an end, taken from the past tasks that took longer. In a flow with rounds the
  rows are under the rounds' lines, and the times cover the open rounds alone. What ran
  outside the flow has, in place of a bar, the clock it began at and how long it took; it moves neither the times nor the
  plan's end. When the flow works on a backlog entry, a press on one of the entry's phases opens a popup that says what the
  phase delivers, and the worker's card names the phase the flow is on. A new flow closes what is open, and so does
  clearing the worker's finished runs. None of this uses model tokens.
- **Where the money went**: under the Gantt, as soon as the flow has a cost, its total split in up to five parts, each with
  its cost and its share: the orchestrator, the tasks at their first round, the further rounds (a task given back to its worker), the
  runs that failed or were stopped before their end, and the work on no task of the plan. A stopped run is in that part whatever its round, and also
  when it was outside the plan. The parts add up to the flow's cost as the header and the Gantt's card give it, the
  orchestrator included; each row of a Codex session has what the session gained in it. Under them are the costliest
  tasks, at most four, each with its first round, further rounds and stopped runs. With no ledger to read, the
  orchestrator's cost is not known: the total is then the workers', and a line says so. Once it is known how much of a plan
  a dollar takes, a line under the title says what each family took of its own plan (`5h 15% · week 1.3%`), and each of the
  costliest tasks has its share of the 5 hours beside its cost (`$9.00 · 3%`). A task paid from both plans has the greater of
  its two shares, and none while one of them is not known. In a panel too narrow for them the tasks keep the dollars alone.
  On a backlog entry the card gives the entry's own cost, over all its flows, with no share of a plan, and this section the
  flow's.
- **Live tool call**: a running worker's row shows the tool call it has been in for 30 seconds or more, with its
  description (or a file's own name, a pattern, a command's program) and its time, in place of its step note
  (`2/6 · Bash: Run the full test suite · 3:05`); the note comes back when the call returns. A worker parked on its
  own background work (a command it started there, or one the host moved there) reads `waiting on background work`
  with the time it has waited, until a model step shows it at work again.
- **A worker with no sign of life**: a sign is a model step, a tool call begun or ended, a reported step, a change in what
  the status file of a relay's Codex session says (not in its time alone, which the writer renews every second), or any of
  these from an agent the worker started. After 20 minutes without one a running savvy worker turns amber and reads
  `no sign for 34 min` (`5 h`, whole hours, from an hour on) in the list, the circuit, the Gantt and its card, in place of what it was doing: a command in the
  foreground and a wait on background work are silence too. The panel then tells the main session, once for each
  silence and in one message for all the workers it finds still at that moment: which task and tier, the agent id, how long,
  the last command and note, and to read the command's output, stop it if it waits for input or hangs, and leave it if it is a long job.
  The message wakes an idle session, enters a turn under way without interrupting it, says it is the panel's, and never
  counts as the user's words for the gates. One the session refuses is offered again after 20 minutes. No message is sent for a
  worker that has ended or handed back, one of an earlier session, an agent of a workflow or one that is no savvy worker,
  nor with no flow under way. A worker whose report is with its tester is not silent.
- **Panel header**: plan usage appears at the top, with Claude and Codex side by side. Claude comes from the
  engine's `$.session.usage().rateLimits` (`five_hour`, `seven_day`), follows `session.measure`, and is polled
  at most once a minute while the panel runs. The engine reports the last API response, not a fresh server fetch;
  the age is time since the panel last read the figures (the same windows Claude Code's own usage card shows).
  Failed reads retain the last reading and its age. Codex comes only
  from the newest small `~/.codex/savvy-status/<name>.json` file's `rateLimits`; a family or window with no reading
  is omitted, and a family read alone takes the whole row. For Codex the age is the
  time the file says the reading was taken (`updatedAt`), never when this session read it: a file two days old reads
  `2d ago`. A reading older than half an hour is stale:
  its tile shows its age and no projection, and its windows decide no verdict until a fresh one comes, except a window
  already at 100 %, which still asks (within a window usage only grows). Wide tiles show local reset times: 5-hour uses `↻ 02:00`,
  weekly uses a short weekday and time (`↻ Thu 02:00`). Resets more than six days away use a short date instead (`↻ 20 Nov 02:00`),
  avoiding an ambiguous repeated weekday. A reset is omitted when it does not fit. The compact line shows
  percentages, for example `Claude 41/94%  Codex 2/9%`, with one `!` after a family that is projected to exceed
  either window under `within`, and truncates at smaller widths.
- **Usage projection**: each family's 5-hour and weekly windows estimate whether the current pace fits before
  reset. The start is the reset minus 300 or 10080 minutes. Average pace is used percentage divided by the elapsed
  time, never by less than an hour (5h) or a day (7d): a window that starts at first use, at 3 % of a week eight
  minutes old, once projected 5065 %. Recent pace uses the first-to-last observation slope within the last 30 minutes
  (5h), once observations cover at least half of it, or within the last day (7d), once they cover 90 % of it: a
  slope of working hours alone, run on through the nights, projected a busy session at several times the limit.
  Otherwise it falls back to average pace. The usage atom keeps at most one observation per minute (5h) or per five
  minutes (7d), pruned to each span (at most 31 and 289 samples); Codex observations use the
  status file's timestamp, so rereading an unchanged file adds nothing. A changed reset or a percentage drop clears
  that window's history. Zero usage, the first five minutes, missing reset times and expired windows have no
  projection. Tiles show `→ 72%` when usage fits, or `100% ↯ Thu 14:00` when it runs out early. The projection drops
  before the reset when space is tight.
- **Budget policy**: `/savvy-budget <claude|codex> <within|full|pace|once>` sets a family's policy; `/savvy-budget` lists both.
  A family nobody set is on `pace`, so nobody has to type the command: the orchestrator keeps the family inside its
  windows by re-tiering, without asking for each launch. The gate never refuses for the budget, a projection over 100 % has verdict
  `retier` with an `advice`, a weekly one under 90 % with the reset under two days away has verdict `spend`. The
  advice moves ready tasks (no unmet dependency) to a family with headroom first, when that family's own windows stay
  at or under 100 %. Then, for the week (the scarce budget), it cuts a tier, shrinks briefs and runs fewer workers in
  parallel; for the 5-hour window (recoverable after its reset) it follows the family's recorded cap: `resume`
  proceeds and resumes stopped workers after the reset, `hold` holds costly work until the reset, and with none it
  asks the user once and records the answer with `decide` (`cap`). The
  orchestrator may record `pace` with `decide` (`policy: "pace"`, the user's words quoted). `within` is the opt-in to
  be asked: exhausting a window early then needs the user's decision before long work. `full` means the user accepts
  using a reset and running out early; the flow continues, pacing only the short window. A stored policy persists until
  the user changes it. The Fable and Astra gate is unchanged. Only set `within` or `full` when the user says so. Policies persist in the mod's state across reloads, independently per family. The tile
  title includes the policy (`Claude · plan · full`); early exhaustion is red under `within`, amber under `full`.
  A recorded 5-hour cap is shown after the policy, in the listing (`Claude pace, 5h resume`) and in the tile title
  (`Claude · plan · pace · 5h hold`, shortened to `5h ⏵`/`5h ⏸` on a narrow tile, left out when even that does not fit).
- **Budget gate**: while a family's verdict is `ask`, the Agent tool refuses its costly tiers (`savvy-fable`,
  `savvy-heavy`, `savvy-careful` for Claude; `savvy-codex-sol`, `savvy-codex-astra` for Codex) with a message that
  gives the projection, the reset and the way out. Cheaper tiers, other agents and the other family pass, and so
  does a family with no projection yet. The user's yes opens it until the family's soonest reset: they type
  `/savvy-budget <family> once`, or the orchestrator records their answer, quoted, with the `decide` tool (main
  session only; the record is the orchestrator's word for it). The policy stays as it was. A `-lean` worker
  (`savvy-careful-lean`) counts as its tier here, in the fit gate, in the costs and in the drawing.
- **Top-tier gate**: `savvy-fable` and `savvy-codex-astra` (plain or `savvy-flow:`-prefixed) are
  for plans only, and the Agent tool refuses them whatever the budget verdict, until the user's yes is recorded with
  `decide` and `tier` (`fable` or `astra`) plus their words. A yes covers one launch by default; `uses` sets a number or `"session"` when
  the user's words allow more. A SendMessage resume of a worker the panel knows as one of those tiers is gated the
  same way and spends a use; a resume the panel cannot match to a row (an unknown id or name) is not seen. The
  refusal says Fable is for plans and offers Heavy (Sol for Astra). The tier yes does not open the
  budget gate.
- **Fit gate**: a `savvy-fable`, `savvy-heavy` or `savvy-careful` launch whose brief reads as a ready procedure run
  through a connected tool is refused and pointed at `savvy-tools`. The rule (`hooks/fit.ts`) wants three signals
  together: a title that names the run (shoot, capture, export, screenshot) and no making, fixing or diagnosing, a
  prompt that reaches a connected tool, and a prompt that points at a procedure that exists. A line of its own in the
  prompt, `why-not-tools: <reason>`, with a reason in words, lets the launch through. The refusal starts nothing, moves
  no bar and spends no yes; missing text or an error opens the gate; resumes (SendMessage) are not checked. The top-tier,
  budget and plan gates answer first, and the line opens none of them.
- **Tester**: a task whose plan names a test brief (`tester`, the path of a file) has its work tried by a fresh agent before
  the orchestrator reads the report. When the worker hands in, with `SubagentHandback` or, where a session has no such tool,
  with its last message, and once the task's check lets the report through, the panel starts a `savvy-flow:savvy-tester` under
  that worker, gives it the path and nothing else, and holds the report until it answers. The answer wakes nobody: the panel
  takes it and acts on it.

  | The answer | What happens |
  | :--- | :--- |
  | `VERDICT: PASS`, or a `FAIL` with no high defect | the report is delivered with a line added: passed, and at which round; then the slight defects |
  | `VERDICT: FAIL`, or a `PASS` over a high defect, at the first or second round | the report goes back to the worker with the answer: mend what is real, say what is not, hand in again |
  | the same at the third round | the report is delivered with the defects still open under it |
  | none: stopped, failed, no verdict line, over 15 minutes | the report is delivered, saying so |
  | not asked yet: the worker waits on a command of its own in the background | the message is delivered, saying so; the work is tried when the worker reports again |

  **The grades.** `high` is wrong or impossible, and it alone fails the work. `medium` is right in substance with something slight off,
  `low` is finish: both pass. They are listed under the passing line, one each with its grade, and after them the lines that name a
  grade and could not be read as a defect: ten at most in all and cut short, then how many more there are. A `high` beside a piece that
  passed changes no verdict: its line is quoted before all the others, whatever their number. A `FAIL` is taken for such a pass only
  when every defect in it has a grade and no piece failed.

  **What counts as a change.** Each hand-in has one tester, and each round a new one, unless nothing has changed. For the tester every
  call of the worker may have changed something, a script or a connected tool included. Only these surely have not: reading and
  searching files or the web, loading a skill or a tool, the panel's own tools, the task's check, and a command made only of plain readers
  (`cat`, `grep`, `git diff`…) that writes to no file. A command in the background is a change until its end is seen, and that end is one too.

  - A worker that hands in again having changed nothing disputes the defects: no new tester, and the report arrives with them under it.
  - One that ran something only to prove its point writes `DISPUTED:` and the reason on a line of the report: with no edit seen since, that disputes them too.
  - A verdict delivered as passed, not passed or disputed stands while nothing changes: a question to the worker starts no tester.
  - Work that may have changed after it passed, also while the tester was at it, is no longer called passed, and is tried at the next hand-in.
  - A pass beside a command of the worker that is still running, such as a server, stays one until that command ends: its line names the
    command and says to try the work again if the command writes to it.

  A further attempt with something changed has its three rounds again; a message to a worker that is mending does not start them over. The report also goes through, saying why, when the test
  brief cannot be read, when the tester is refused, and when Claude's budget is held (a window used up, or a wait for the
  5-hour reset). A stop with a command or an agent of the worker's own still in the background may be a pause, so no tester starts
  there; what others left running does not count. The panel stops a
  tester that nobody waits for any more, as when its worker was stopped.

  Meanwhile the worker's row reads `with the tester, round 1`, then `mending, round 1`, and the wait is no silence. The tester's
  cost goes to the task it tried and to the entry's `Spent`; it is no task of the plan, and is in no count of tasks or workers and in no tier's record. The plan, budget and
  fit gates do not apply to the panel's own launch of it, and do to one that a model makes.
  In the circuit the tester hangs from its developer's chip by a cord, a small tile with its figure, its latest verdict, which counts only
  high defects, and the round. A press on the tile or the cord opens the tester's card, one on the chip the developer's. The two are seen
  talking: a letter goes down the cord with the work to try and up with the answer, and says beside it which; they are in Messages too.
  While a tester is at work its cord runs and its figure moves; no verdict and a tester not trusted are grey, defects
  and a dispute red, a pass green.
  Both cards have their conversation, the last three rounds of it: the developer hands in, the tester answers with its verdict, how long it
  took and what it found, the high defects first, or why there is no verdict; the developer may dispute it. The developer's card has three
  defects of each round, the tester's own all that is kept of its own, eight at most. A press on what a tester says opens its card. An
  ended tester's card says its verdict in place of a delivery, and whose work it tried, with a press back to that worker.

  **The key.** Beside the test brief may stand a file of the same name ending in `.key`, with a line for each known piece mixed in
  with the new work: `p04 fault`, `p13 good`. The tester is never told of it and is asked to list every piece (`p04 FAIL`, the verdict last, then a remark if any). A
  tester that passes a fault, fails a good piece or leaves one out is set aside, and its tile and cards say `not trusted`: the worker does
  not hear of it and another one starts, once in each hand-in and with no round used up. After two the report is delivered, saying that
  none could be trusted and what both saw. Where both were wrong on the same known pieces it names them and how each was missed, to look
  at first: a good piece may no longer be right, a fault may not be visible. Where they share none it has both lists, for the test brief
  may not be clear. Then come the new pieces that both failed, one line each with the words of both testers, ten at most and cut short,
  then how many more there are and their names: not counted, but each is mended, or told to the user with the testers' grade, never lowered in
  silence. With a key the verdict line decides nothing: the round passes when every piece the key does not name passes, and defects sent back
  say which pieces are known ones. With no such file there is no key. One that cannot be read, or that holds no line in this form, starts no
  tester: the report says that there is no verdict, and why. Where only some lines are not understood the others
  are the key, and the report says how many were left out.

  **The ruling.** A task whose tester did not pass it (defects after the last round or left open, a dispute, a tester not trusted, no
  verdict) closes only with a word of the orchestrator on it. The `progress` call that would leave it out of `tasks`, or end the flow
  with it still there, is refused whole until `rulings` says one of four: `redone`, another task does it with another method; `kept`,
  accepted, with the proof that the tester is wrong; `waits`, left to the user while the rest goes on; `approved`, the user said yes, in
  their words. It says why, what is still wrong and, with up to four PNG files, what the result looks like. A task that passed may have
  one too. The last ruling of a task replaces the one before; they stay until another flow opens, and a flow whose bar was put away
  goes on under its own title. A ruling is of the work it was given on: at the first call of a worker that may change something of the
  task it counts no more, for good, and the task owes another if it does not pass. A worker woken only to answer leaves it. Where the
  task has no tester, a later run that uses any tool ends it.

  The tile under the chip then says what was decided, in its color, with the tester's own word after it: `kept` over `1 defect · round
  3`. The conversation ends with the orchestrator's word, why and what is left, in the worker's card and in its testers'. A press on it
  opens the pictures, large, each with its words under it, or for a task done again the card of the worker that does it. The pictures
  are read from their files when they are opened: one that has changed since says so, one that is gone leaves its path. If the ruling
  ends while they are open, the card is shown in their place. They are seen where the circuit is, on the desktop.

  `/savvy-tester <auto|off|always>` says which tasks get one, and alone it says the value: `auto`, those the plan names; `off`, none;
  `always`, the orchestrator is asked for one on every task that changes something (the panel cannot write a test brief itself).
- **Routing card**: a `progress` call that sets `tasks` on an open flow answers, after the budget and estimates lines,
  with a card of at most eight lines: which tier takes what, and the Codex intensity that matches each
  Claude tier, to share by budget headroom when the user asked to balance the families. The same card is added to the main session's context after
  a compaction or a resume (`classic.SessionStart`), while a plan is open.
- **Savvy flow stays on**: once a flow has been opened, the panel remembers that the session uses savvy flow, also over a
  compaction, a resume and a reload; a `/clear` starts without it. With no flow open, the bar says `Savvy on`
  with the last flow and when it closed, and the panel's header says that the next work opens a new one. The orchestrator is
  reminded of it in one line that the user does not see: with the user's first message after a flow closes, after a
  compaction or a resume, and at the fourth edit of the project's files, or the first worker launched, that one message
  leads to, once for a message. The reminder refuses and delays nothing. `progress` with `standing: false` ends it, when
  the user asks to stop; a new flow, or `standing: true`, turns it on again.
- **Each tier's record**: every task that ends leaves a sample in the plugin's store, one for all the sessions and projects on
  the machine: its tier, model, time, cost, rounds and size, with no title, path or project name. The last twenty of a
  tier are kept. On the model the tier used last they give its finished tasks, the share of them finished in one round (a
  report sent back for its check is still that round), their median cost and median time. A run that failed or was
  stopped is counted too, whatever the reason, a usage limit included; a task that was only ever stopped adds to that count
  and to nothing else. A Codex sample has Codex's model, the cost of its sessions with the relay's, and the whole time of the
  job: a worker the host wakes when its background command is over goes on with the same run. The costs recorded by
  earlier versions are not used, as they came from an old price list; their times and rounds are. A relay's sample under Claude's
  model, which those versions left where they lost its Codex job, is not in the record.
- **Tier estimates**: how much of the 5-hour and weekly windows a dollar takes turns the median cost of a tier's tasks into a
  share of each window, for savvy Claude tiers. The session measures it for both families, Claude and Codex, from where a
  window's percent has just risen to each later rise: the points moved for each dollar the session spent in between, from
  5 points for the 5 hours and 2 for the week, and from half a dollar spent. Claude's dollars follow the session's cost in Claude Code's ledger, the main
  session's steps and the advisor's calls included. Codex gives its tokens when a turn ends, so each relay's status file is
  measured alone, from its first reading of the plan to the last status its writer leaves, known by the writer's lock being gone. Other sessions on the same plan move the windows too and can only make the
  value too high, so the plugin's store keeps the lowest value of each window for all the
  sessions on the machine: the last 20 windows, none that reset more than 14 days ago. The lowest of them is used, and from four
  windows on the second lowest, so that one wrong measure does not hold for two weeks. There is no share until a window has a value.
  An open session reads the store again once a minute, and so takes up what the others have measured.
- **Status snapshots**: savvy-flow ships the zero-dependency Node writer `scripts/codex-status.mjs`. Each relay picks
  a unique status name, declares it through `step` without changing its step count, and pipes `codex exec --json`
  through the writer. The writer atomically replaces a snapshot of at most 16 KiB about once a second, including a
  heartbeat during quiet commands, and flushes the terminal state on EOF. It keeps session id, resolved model,
  running/done/failed state, the last command/file/tool/reasoning action (at most 60 characters), the last 40 commands
  and patches with their times (`actions`: a command cut at 300 characters, or up to 10 paths; the panel keeps only the
  command's name and the end of each path), cumulative token
  usage, optional rate limits and updated time. The Node writer finds the session's rollout by id and reads only its
  last 512 KiB with a positioned read at discovery, every 30 seconds while running, and at completion, to fill the model
  and rate limits. The engine never reads that rollout. Shell command actions show the inner command rather than
  pwsh/powershell, cmd or bash wrappers; pre-turn errors and warnings are ignored as actions. The panel lists only the flat `savvy-status` directory, polls running
  snapshots at most once every three seconds and rereads finished snapshots only when their modification time
  changes. It never reads Codex rollouts: the engine's `$.fs.read` rejects files larger than 4 MiB.
- **Family totals**: cost reads `Claude $x · Codex $y`, and tokens split the same way; the Codex part
  appears only when Codex is in use (a Codex worker in the list or a Codex plan reading), so
  a session without it shows Claude alone. On the desktop app the header has beside each family's cost how much of the 5
  hours of its own plan it took (`Claude $38.2 · 15%`, `Codex $2.40 · 31%`, under `Cost ≈ · 5h`), from the rate the tier
  estimates use. Claude and Codex are two plans, so their shares are never added up. When a line has no room for its share,
  every line keeps the dollars alone. Wherever a share is shown it is an estimate, as the dollars are. Once one of the
  header's is over the whole 5 hours, all of them are of the week (`Claude $300.4 · 10%`, under `Cost ≈ · week`), and a cost
  whose rate for that window is not known stays alone. Each of the costliest tasks says the week by itself
  (`$148 · 5% week`). A share is a whole percent from 2% up, and to a tenth under that.
  Claude's cost includes the orchestrator's own since the flow began, where Claude
  Code's ledger tells it; tokens and time are the workers' alone. Claude totals include all
  engine-reported subagent requests, including Codex's Claude relays and the advisor's calls a worker makes. Claude cache reads contribute to cost and
  context but not to the token total. A writer adds each completed turn's `usage` to prior instrumented snapshots of
  the same session, including resumes under a new status name. The panel counts the largest cumulative snapshot
  once per session id. Work done before any status writer ran is unavailable. Codex tokens are `input_tokens +
  output_tokens`; cached input and reasoning are subsets, so neither is added again. A missing reasoning count is
  `null`, not guessed. Input, cached input and output are priced separately. Context fill remains the Claude relay's
  context. Missing status files contribute no Codex total until they can be read.
  Some CLI JSON streams omit `rate_limits`; the Node writer also reads them from the rollout tail. If neither source
  supplies them, `rateLimits` stays null and no Codex plan line appears. No usage or reset is inferred from tokens.
  Counts become available when the CLI emits turn usage.
- **Themes**: the figures dress up for the calendar, and every one of them moves, running or not (a running one at
  full pace, the others idling slowly); the bar takes the theme's colors and the panel's header an ornament of its
  own. The crab stays the crab, and each tier keeps its role in every theme: Fable is the rare one that floats or
  glides, Heavy digs and finds, Careful does the delicate work, Medium the everyday work, Light runs, Explore scouts;
  any other agent (and the bar) wears the theme's plain outfit.
  The calendar is Italian. A holiday wins over a period, a period over the season it falls in:
  - Holidays: New Year's Day (Jan 1: a wish on a shooting star, the new calendar, resolutions, lentils, the New Year's
    dip), the Befana (Jan 6: the patched kerchief, the broom, the sack of coal, the stocking of sweets), Valentine's
    Day (Feb 14: Cupid, chocolates, the love letter, roses, a heart balloon), Women's Day (Mar 8: mimosa), Father's
    Day (Mar 19: St Joseph the carpenter, a zeppola), Easter and Easter Monday (bunny ears, the egg hunt, a painted
    egg, a chocolate egg, a chick), Liberation Day (Apr 25: the flag flying, the partisan's red carnation, the
    laurel wreath), Labour Day (May 1: the concert, hard hat and pickaxe, the tailor, the picnic), Mother's Day (the
    second Sunday of May: the locket, breakfast in bed, the hand-made card, tulips), Republic Day (Jun 2: every figure
    waves the tricolour; the Frecce Tricolori, the bersagliere, the flag hoisted, a tricolour gelato, the band's
    drum), Ferragosto (Aug 15: the inflatable flamingo, the beach umbrella, skewers on the grill, pasta al forno, the
    beach ball, the fireworks), Halloween (Oct 31: vampire, skeleton, spider, bat, ghost, witch), All Saints' Day
    (Nov 1: halos, the procession candle, stained glass, the bell, the pilgrim), All Souls' Day (Nov 2, sober: muted
    tones and slow, gentle motion; a lantern, chrysanthemums, votive candles, white flowers), Black Friday (the day
    after the fourth Thursday of November: black and gold, the giant box, the card at the till, the laden cart), the
    Immaculate Conception (Dec 8: the tree and the nativity scene go up), Christmas Eve, Christmas Day, St Stephen's
    Day and New Year's Eve (Dec 24, 25, 26 and 31).
  - Periods: Carnival (the twelve days up to Shrove Tuesday: Venetian mask, Arlecchino, Pulcinella; confetti), the
    Easter holidays (Holy Thursday to Easter Tuesday: the trip out of town), the winter sales (Jan 7–20) and the
    summer sales (two weeks from the first Saturday of July: bags, tags and bargains), the summer holidays (Jul 1 –
    Aug 31: a hot-air balloon, the tent, sunscreen, the scooter), back to school (Sep 1–14: the mortarboard, the
    backpack, the pencil, the apple, a paper plane), the Christmas season (Dec 8 – Jan 6: angel, Santa, elf, baker,
    reindeer; snow falls).
  - Seasons, from the 1st of the month: spring (March: butterfly, digging the bed, a seedling, a kite; petals fall),
    summer (June: swim ring, snorkel, a sandcastle, watermelon, surfing), autumn (September: the wise owl, mushrooms,
    chestnuts, the grape harvest, raking leaves; leaves fall), winter (December: skating, ice fishing, knitting, hot
    cocoa, sledding; snow falls). Now and then in winter (a few seconds every half minute) a light flurry drifts down
    the panel's header too, in the band right of the flow's title, and settles on the tiles: drawn beneath the title,
    the ornament and the tiles, it never covers text or bars, and with `prefers-reduced-motion` it does not show.
- **Choosing the theme**: `/savvy-theme <theme>` (an id such as `republic-day`, or its Italian name such as
  `Festa della Repubblica` or `natale`) or the theme picker in the panel redraws the panel at once and keeps the pick
  in the `theme` option until `auto` is chosen; `/savvy-theme` alone lists every theme. A pick from the picker or from
  `/config` also leaves the session a note, so savvy-flow's chat follows it from its next message. The panel draws a
  copy of its values refreshed once a second, and while the picker has the focus the copy waits, so running agents do
  not redraw the open list back to its start, however often it is opened again and across the reload a pick causes; a
  pick, or the focus moving on (Esc, a click elsewhere), lets it catch up, and five minutes at most. A copy never hides
  a live run: when it lacks a run the live list holds as running (taken before the run started and not refreshed
  since, or held by the picker), the panel draws the live values instead, and a run starting or ending redraws it.
- **Housekeeping**: every few seconds while a run is shown as running, the mod checks it against the engine's own list
  of agent loops, so a worker that was killed, or lost to a reload or a resume, ends as failed instead of running
  forever. A flow already finished when a session starts or the mod reloads leaves no bar, unless savvy flow is on; ✕ dismisses one by hand.

## Tools it adds

- `mcp__savvy-progress__progress`: the orchestrator reports the plan, the phase and the accepted tasks. A planned
  task waits at its tier's model and effort, or at the `effort` and `model` the plan declares for it (what its Agent
  call will pass); an agent that is no savvy worker is planned with `tier: "other"` and `agent`, its type.
  A task may have a `size`, how much work it holds and not how hard it is: `S`, `M`, `L` or `XL`, in any case; another
  word counts as none. It gives an idea of the work before it starts and, recorded with the finished task, teaches the
  estimates what each size takes. It needs no backlog.
  A task may name `check`, the exact short command from its brief that proves it. The panel observes the worker's
  foreground run after its last change and sends its report back twice if needed; a third report is delivered as not
  verified, and a background run is reported as an unseen outcome. A check whose command itself cannot start (no such
  command, no such package script) is not asked for again: the report arrives at once with the reason, for the
  orchestrator to correct the command. The panel never runs the command itself.
  A task may name `tester`, the absolute path of its test brief: a fresh agent tries the work by that file alone at the hand-in
  (see Tester above). The answer to a call that sets tasks has the line `tester: off` or `tester: always` when the option is
  not `auto`.
  `rulings` says what was decided of tasks that had a tester (see The ruling above): a list of
  `{ title, outcome, why, left?, by?, pictures?: [{ file, says? }] }`, where `outcome` is `redone` (`by` is the title of the task that
  does it), `kept`, `waits` or `approved`. It comes with the call that closes the task, or alone at any time. A ruling that lacks
  something refuses the call; a picture that cannot be shown (not a PNG, a side over 4096 pixels, over 2 MiB in all for the ruling, a
  relative path) is only left out, and the answer says which and why. A new ruling that names no `pictures` keeps those of the one
  before, while that one still counts; `[]` takes them off. If another flow is opened while the files are read, the rulings are not
  kept and the answer says so. A call with `rulings` or `finished: true` answers also with the
  tasks that still wait for the user.
  A long flow works in rounds: `round` names the one its `tasks` belong to, without a number. A new name closes the round
  before and opens this one; the name under way, in any case and spacing, is the same round, and the name of a closed one
  opens another. The tasks a flow had before its first opening are round 1, with no name. A call that opens a round with
  its tasks and gives no `total` gets `done` plus those tasks. A task sent again in a later round moves there with its runs,
  and the answer lists those moves. A call that keeps the flow open and names no new round
  opens the next one when the current round has at least 10 accepted tasks and the call sends at least 3 open tasks.
  The new round keeps the current name, if any, and takes the open tasks. The progress answer says when this happens.
  After `finished: true`, a run that starts on no task of the plan is **outside the flow**: its cost, tokens and time are
  not in the panel's figures, unless nothing else ran. The orchestrator's own cost stops there too. A finished task taken up again is still the flow's. The time shown
  is the time with at least one worker at work, so a night between two days is not in it.
  A run shows the effort its Agent call asked for, then the one the engine reports for each request. Its result is a
  string: `ok: <label>` first, then `budget: <compact JSON>` on the next line. The JSON groups `claude` and `codex`,
  each with observed `fiveHour` and `week` windows. Each window returns `used`, `resetsAt`, `projectedAtReset`, `exhaustsAt`,
  `pace` (`recent` or `average`), `policy`, and `verdict`: `ok` when it fits or has no projection yet, `over` when it
  does not fit under `full`, `ask` when it does not fit under `within`; under `pace`, `retier` (with an `advice`
  string) when it does not fit and `spend` for a weekly window projected under 90 % with its reset under two days
  away. Missing estimates are `null`, unavailable
  windows are omitted, and times are ISO timestamps. Each `fiveHour` window also gives `cap`, how the user wants
  that family's 5-hour cap handled (`resume`, `hold`, or `null` when not recorded); `week` has none. Each window also gives `readAt`, when the provider reported the
  reading (`null` when unknown), and `stale`, true when it is older than half an hour: a stale window has no
  projection, so its verdict is `ok`, unless it is already at 100 %. A window whose reset has passed is a new one: zero used, `resetsAt: null`, no
  projection.
  A flow that works on an entry of a project's backlog (the `backlog` skill's `BACKLOG.md`) names it with
  `entry: { id, phase, project }`: `id` like `BKLG-012`, `phase` as the entry's table calls it, `project` the absolute
  root of the project worked on, the session's when left out. It is sent once, and again when the phase changes. The
  answer then has one more line, ready for the entry's `Spent` field, when the phase changes, when the flow leaves the
  entry (for another one, or for a new title that names none) and at `finished: true`:
  `spent: BKLG-012 "5 h 40 min · $148"`.
  It is what the entry had already spent, read once from its register when the flow names it, plus everything since: a
  line given twice, or never copied, does not make the next one wrong. The time is the time with at least one
  worker running, overlapping ones counted once. The cost is the estimate of Claude and Codex together, and it counts
  the orchestrator and its advisor too, as the panel's header does for the flow.
  Both start when the flow names the entry, not before, and go on through a re-plan under a new title that names the
  entry again, until the flow is finished.
  Where the register cannot be read, the entry is not in it, or its `Spent` is no time and cost, the line has only what
  the work added, and says why:
  `spent: BKLG-012 "+1 h 10 min · +$12.4" (not in the register, total since the entry was named: add it to the entry's own)`.
  That is a total as well: the next one takes the place of the one before. The
  folder and the field's name come from the project's `.claude/backlog.json`. An `entry` whose `id` has another form is
  ignored, and the answer says so. With no named entry, the progress call has no register read or `spent:` line.

  In the Gantt, an entry has its title, its `Size` beside the id where the register gives one, a line of phase stops,
  the Gantt for the phase the flow named, and up to three
  entries that come next in the backlog. The entry's cost follows the `spent:` line and appears when the previous cost is
  known. The same first read supplies both the `Spent` field and the board from `BACKLOG.md`, `.claude/backlog.json`, and
  the entry's linked docs in the backlog folder. The panel skips linked docs it cannot read. When the Gantt opens and
  every five seconds while the pane is up and showing it, the panel checks file times and sizes, including docs that
  appear or disappear. It refreshes the board when the files change and the cost at every check and progress call.
  The Gantt says when the entry is missing. An unreadable register or config, or an entry moved to
  `BACKLOG-HISTORY.md`, leaves the last good board in place.
  The finished flow keeps its board until a new flow starts. A re-plan that names the same entry keeps it.

  A press on a phase stop opens a popup over the drawing: the phase's name, size and state, the other cells of its row
  in the phase table, and the text after the state's mark. For the phase under way it says how many workers are at work and
  how many tasks are delivered instead of that text. A `+N` at an end of the line lists the phases it holds. A second
  press, on the stop or on the popup, closes it; a new flow or another entry closes it too. A worker's card has a
  "Phase" line with small stops, or the phase's place in words where they leave its name too little room, and two lines
  of what the phase delivers. It uses the panel's last reading: opening a card reads no file.
  Its "Steps" column shows how long each reported step took, the worker's latest activity on the current step, and
  how many steps are left. Runs saved without a step history show the progress bar.

  With no entry named, the Gantt shows the session project's backlog. Up to three entries under way have their phase
  counts and a strip of phase colors, with a count for any further entries. Up to three entries come next. Each list
  follows priority, then register order, and leaves out blocked entries. The overview says when the flow is unlinked
  or when there is no flow under way. Open the Gantt from the list or from an empty circuit to see it with no plan.
  The overview uses the same five-second check while the Gantt is open and reads linked docs for the entries shown
  under way. A temporary read failure keeps the last good overview. A missing register or open section leaves the
  usual Gantt.
- `mcp__savvy-progress__budget`: returns the string `budget: <compact JSON>` with the same summary, without changing
  the bar or state. Once a savvy tier, Claude's or Codex's, has a finished task in the store, both tools add a line with each
  tier's record, 420 characters at most:
  `estimates: careful 12 tasks 83% first $4.2 14m 5h 1.5% week 0.3%; codex-sol 8 tasks 63% first $6.1 13m 2 stopped`.
  That is the finished tasks, the share finished in one round, the median cost and time, and for Claude's tiers the share
  of each window that cost takes. What is not known is left out, and `stopped` is there only when a run was. Where the line would be longer,
  the tiers that cost least give up their shares first, then the tiers with the fewest tasks go.
  While savvy workers run, both also add a line that says where each one is, the still ones first, six at most and then `+N`:
  `workers: Fix the import · 4/7 · running the suite · no sign for 34 min | Totals · 1/3 · reading the model`.
  A note is cut to 60 characters, and the silence is said from 2 minutes on.
- `mcp__savvy-progress__decide`: records the user's yes (`family`, `answer` quoting their words) to costly work on a
  family whose verdict is `ask`, opening the budget gate until that family's next reset. Ignored from a worker.
  The words must come from a user message after the gate's refusal: their own text, or an option they picked or wrote
  in an AskUserQuestion dialog (the dialog's stored answers and notes only, never the question the model wrote, nor
  any other tool's result).
  With `tier` (`fable` or `astra`) and optional `uses` (`1` by default, a number, or `"session"`) it records the yes
  to a launch of that plans-only top tier instead.
  With `cap` (`resume` or `hold`) and `family` it records, from the user's quoted words, how that family's 5-hour cap
  is handled; like `policy: "pace"`, it persists until the user changes it. `cap` goes alone: a call that also passes
  `tier` or `policy` is refused.
  Both tools use the latest observations already taken by the panel. The flow reads this summary on progress
  updates and before long work; an `ask` calls for the user's decision with the projection and reset, or moving
  work to another family, a cheaper tier, or a slower pace. The tools never change the user's policy.
- `mcp__savvy-progress__step`: a worker reports its own steps (`done`, `total`, `note`), and `skipped` for the planned
  steps it left undone, shown beside its count (`6/6 · 1 skipped`). A worker that does not report shows its context
  fill in grey instead. A Codex relay may also send optional string fields `model` (the exact Codex slug),
  `effort` (the reasoning effort it passes to Codex), and `codexStatus` (the unique filename stem for this Codex
  invocation, also unique on a resume). Declarations need no `done` and preserve the prior count and note. A worker
  calls it at the start of each step and before any command it expects to run longer than a minute. A note names the
  actual action, such as "reading CreatureProbe.cs" or "running EditMode tests", never "working".
  A worker that stops (`classic.SubagentStop`) with its count still open (`done` below `total`) is asked once per
  task, through the hook's block, to close it with `done` equal to `total` and `skipped`, then to give its final report
  again unchanged, since its last message is what the orchestrator receives. There is no ask while the host is already
  continuing it from a stop hook (`stop_hook_active`), after it handed back its report, or when another hook blocked
  the stop. A finished run whose count stayed open reads `3/5 · counter not closed` in grey, its bar grey at its
  partial length and without the stale note, so it reads neither as work under way nor as work left undone.

Both costs are estimates. Claude's is read from Claude Code's own ledger, the one `/cost` totals: a worker's is what its
agent's total gained since the row began, read after each of its steps and every five seconds while anything runs, so
retries, compactions and an advisor's calls are in it. Where there is no ledger to read (a workflow's agents, a
teammate in a pane of its own) the row is priced from its token counts by the list in `hooks/prices.ts`, read on
2026-12-29 at [Anthropic's pricing page](https://platform.claude.com/docs/en/about-claude/pricing): a floor, without
the advisor. A row goes by one or the other, never by both, and a version the list does not have takes the prices of the
newest one of its family.

Codex's is priced from token counts by `GPT_PRICES` in `hooks/register.tsx`. GPT family rates use current Standard short-context API prices, verified on 2026-11-12 in
[OpenAI's model catalog](https://developers.openai.com/api/docs/models) and
[pricing page](https://developers.openai.com/api/docs/pricing): input/output/cached input per million tokens are
Luna $0.10/$0.50/$0.01, Terra $1/$5/$0.05, Sol $2/$10/$0.10, Astra $10/$50/$1. Older or future model versions use
these current family rates; unknown families have no price. Processing modes, long-context rates, mixed-model
sessions (priced with their last model) and other billing differences can change the actual amount. A Codex plan's
work is covered by its subscription; the displayed API-equivalent estimate is not an extra charge or a bill.

## Settings

- `language`: `auto` (default), `en` or `it`. `auto` follows Claude Code's `language` setting, then the system
  locale: Italian when they say Italian, English otherwise. Everything the plugin writes in words follows it — the
  bar, the panel and its plan tiles (dates and times included), the commands' answers and descriptions, the budget
  gate's refusal and the theme note told to the model — while the tools' JSON lines and descriptions stay English, as
  the contract the flow parses. `/savvy-budget` takes its arguments in either language (`within`/`entro`,
  `full`/`pieno`, `pace`/`ritmo`, `once`/`una-volta`). The panel's language picker, beside the theme picker, sets it as well: the
  panel speaks the language at once and the option keeps it.
- `theme`: `auto` (default), `classic`, or one theme pinned until `auto` is chosen again (every id `/savvy-theme`
  lists, from `new-year` to `winter`). `auto` follows the calendar above by the local date, and moves on when the date
  does; `classic` keeps the tiers' everyday costumes (astronaut, detective, engineer, chef, racer, pirate).
- `view`: `list` (default) or `circuit`, what the open panel shows on the desktop app. The panel's button sets it as
  well, and the option keeps the pick across sessions.
- `tester`: `auto` (default), `off` or `always`, which tasks have their work tried at the hand-in. `/savvy-tester` sets it as well, and
  a change holds from the next hand-in.

Set them with `/plugin configure savvy-progress@pablolok-skills`, or
`claude plugin install savvy-progress@pablolok-skills --config language=en --config theme=classic`.

## Diagnosing worker resumes and stops

Worker lifecycle tracing is off by default. To capture the next SendMessage and agent's events in a CLI session,
start Claude with the environment flag and a debug log:

```powershell
$env:SAVVY_PROGRESS_DEBUG_RESUME = '1'
claude --debug-file savvy-progress-resume.log
```

Reproduce the resume and look for `[savvy-progress:resume-debug]`. The entries record the received SendMessage
`tool.call`, its result, `agent.spawn` and its result when present, and the agent's first `turn.step` (or a step
with a queued title). It also records `classic.SubagentStop`, `turn.complete`, and the stopping worker's
`agent.list` entry and child-agent entries as `agent.list:stop`. They retain event keys and nesting, routing ids,
titles, turn ids, stop reasons, roster status and the matched row.
Message bodies, prompts and other string content are represented by their type and length; records are bounded.
Unset `SAVVY_PROGRESS_DEBUG_RESUME` to disable the trace. The flag does not send messages or enable model calls.

Evidence for the regression: inspection of the installed Claude Code 2.1.295 engine adapter confirms flattened
`tool.call` arguments (`to`, `summary`, `message`, `tool_use_id`, with no sender `agentId` for a main-session call).
Its direct-agent SendMessage resume reuses the loop without dispatching `agent.spawn`. The tests use these
contract-shaped calls and `turn.step` with `agentId`, `turnId`, `index`, `model` and `messageCount`; they reproduce
reuse without a spawn. These are contract/harness fixtures, not a capture of the reported live session. That
session's actual route and event ordering remain unconfirmed until a trace is captured.

Confirmed stop contracts in the same installed engine:

- `turn.complete` carries `agentId`, `turnId`, `answer`, `durationMs`, `isAborted`, `reason` and optional `usage`.
  An ordinary answered stop uses `reason: "answer"`; there is no background-work flag on this event.
- `classic.SubagentStop` carries `agent_id`, `agent_type`, `stop_hook_active` and optional `background_tasks`.
  Each background task has `id`, `type`, `status`, `description` and optional type-specific fields. This array is
  session-wide, not a list of work owned only by the stopping worker; the panel logs it but does not infer ownership.
- `$.agent.list()` carries `id` and `status`. The engine maps a completed worker with live keepalives, or an idle
  worker with its own running background shell or monitor, to `status: "waiting"`. An answer is therefore held
  pending while the roster is still `running`, and `waiting` keeps it live until a terminal roster observation,
  unless the worker handed back its report: a polling loop it left in the background, moved there by the host's
  cap on an async subagent's foreground commands, kept a delivered worker `waiting` for over an hour.

The tests pair these contract-shaped stop and roster observations, including the possible asynchronous transition
from `running` to `waiting`. No live session was observable from the sandbox: the reported worker's actual stop
payload and timing are unconfirmed, and that transition order is a tested race scenario rather than a live capture.

## What it holds

| File | Role |
| :--- | :--- |
| `.claude-plugin/plugin.json` | The mod's own manifest: name, version (the publish keeps it equal to `metadata.json`), the `language`, `theme`, `view` and `tester` options, the types. |
| `.claude-plugin/icon.png` | The mod's icon: the crab over a progress bar, a 512 px square. |
| `hooks/hooks.json` | Names the hooks module. |
| `hooks/register.tsx` | The module: the four tools the models have and the panel's own wait, which no model is offered, the gates on Agent calls, the hand-in, `/agents-info`, `/savvy-theme`, `/savvy-budget`, `/savvy-tester`, usage projections, the bar and the panel with its theme picker. |
| `hooks/circuit.ts` | The circuit view: rows to chips, wires and messages, their layout, the drawing; its tests are in `circuit.test.ts`. |
| `hooks/tester-tile.ts` | The tile of a tester under its developer's chip, the cord and the letters on it; its tests are in `tester-tile.test.ts`. |
| `hooks/test-rounds.ts` | Who tried whose work and what came of each round, for the circuit and the cards. |
| `hooks/card.ts`, `gantt.ts` | A worker's card and the plan over time, each with its tests beside it. |
| `hooks/tester-section.ts` | The conversation of a worker and its testers in both their cards, and in a tester's own whose work it tries; its tests are in `tester-section.test.ts`. |
| `hooks/opened.ts` | The way through the cards and the pictures: what a press opens and what Back returns to; its tests are in `opened.test.ts`. |
| `hooks/backlog.ts` | The pure reader for an entry, its linked phases, and what comes next in the register. |
| `hooks/entry-board.ts` | The shared entry and `Spent` reading, and the Gantt's file checks. |
| `hooks/phases.ts` | The phase stops and entry details drawn around the Gantt, with tests beside it. |
| `hooks/phase-popup.ts` | The popup of a phase stop, and the buttons on the stops; its tests are in `phase-popup.test.ts`. |
| `hooks/spent.ts` | The time at work, and the entry's time and cost calculation for the Gantt and the tool's answer. |
| `hooks/ledger.ts` | What Claude Code's cost ledger says of a row, of the session and of the orchestrator's part of a flow; its tests are in `ledger.test.ts`. |
| `hooks/money.ts` | The parts a flow's cost is made of, and what each task took; its tests are in `money.test.ts`. |
| `hooks/money-section.ts` | Those parts and the costliest tasks as drawn under the Gantt, and their words; its tests are in `money-section.test.ts`. |
| `hooks/tier-record.ts` | How a tier has done, from its samples in the store, and the `estimates:` line; its tests are in `tier-record.test.ts`. |
| `hooks/plan-rate.ts` | How much of a plan's window a dollar takes: how it is measured, and the values kept between sessions; its tests are in `plan-rate.test.ts`. |
| `hooks/plan-share.ts` | What some dollars took of a plan, and how the drawings say it; its tests are in `plan-share.test.ts`. |
| `hooks/prices.ts` | The price list of the Claude models, for where there is no ledger; its tests are in `prices.test.ts`. |
| `hooks/rounds.ts` | The flow's rounds: what a call does to them, what each one holds, and what ran outside the flow; its tests are in `rounds.test.ts`. |
| `hooks/round-lines.ts` | The lines the circuit, the list and the Gantt share, one for each round and one for what ran outside the flow: which are open, what they say, their drawing; its tests are in `round-lines.test.ts`. |
| `hooks/run-order.ts` | The order of runs, and which one a task shows. |
| `hooks/zones.ts` | The pressable parts of a drawing, and the grid that lays a button over each. |
| `hooks/sketch.ts` | What the drawings share: shapes, measured text, the two layers, the entrance. |
| `hooks/size.ts` | The sizes: how a planned task, an entry's field and a phase's name give one. |
| `hooks/silence.ts` | What a sign of life is, when a worker is still, the message to the main session and the `workers:` line; its tests are in `silence.test.ts`. |
| `hooks/standing.ts` | Whether the session uses savvy flow, when the orchestrator is reminded to open a flow, and the words of both; its tests are in `standing.test.ts`. |
| `hooks/changes.ts` | Whether a worker may have changed something, which the tester goes by; its tests are in `changes.test.ts`. |
| `hooks/tester.ts` | The tester's rules: how its answer and the key are read, what a hand-in does, and the words; its tests are in `tester.test.ts`. |
| `hooks/tester-run.ts` | The wait for a tester, from the hand-in to what comes of it; its tests are in `tester-run.test.ts`. |
| `hooks/ruling.ts` | What was decided of a task that had a tester: which calls are refused without it, how it is read and kept, the words; its tests, with the panel's own calls, are in `ruling.test.ts`. |
| `hooks/ruling-words.ts` | The word and the color of each ruling in the drawings. |
| `hooks/ruling-section.ts` | The orchestrator's word, last in the conversation of both cards; its tests are in `ruling-section.test.ts`. |
| `hooks/ruling-view.ts` | The pictures of a ruling opened from a card: how large each is, what is written with them, the bytes of the open view; its tests are in `ruling-view.test.ts`. |
| `hooks/ruling-pictures.ts` | Which pictures of a ruling can be shown, from the first bytes of their files, and those files looked at again; its tests are in `ruling-pictures.test.ts`. |
| `hooks/crew.ts`, `forecast.ts` | Who worked on what, and when the rest should end. |
| `hooks/egg.ts` | The shell a new worker arrives in on the circuit: an egg, or a tree ball at Christmas; its tests are in `egg.test.ts`. |
| `hooks/text.ts` | Text in the drawings: the font, its rough measure, cutting to a width, escaping, and how costs and shares are written. |
| `hooks/fit.ts` | The fit gate's rule: does a brief read as a ready run through a connected tool. |
| `hooks/sprite.ts` | The pixel crab every figure is drawn on. |
| `hooks/themes.ts` | The calendar, the theme list and the seasons' and first holidays' costumes. |
| `hooks/wardrobe.ts` | What every theme draws from: the palette, shared props, particles, header ornaments and weather. |
| `hooks/dress-winter.ts`, `dress-spring.ts`, `dress-summer.ts`, `dress-autumn.ts` | The holidays' and periods' costumes, by season. |
| `hooks/register.test.ts` | The module's own tests, run by `claude plugin test`. |
| `types/index.d.ts` | Its `$.state` contract. |
| `plugin-entry.json` | `{"strict": true}`: the marketplace entry lets Claude Code read the mod's own manifest. |
| `LICENSE` | The upstream MIT licence. |

## Tests

```bash
python -m unittest tests.test_savvy_progress_skill
claude plugin test skills/savvy-progress
```
