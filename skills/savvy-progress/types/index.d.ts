// What a worker did, as its card and the Gantt read it. Times are epoch milliseconds.

export type ActionKind = 'read' | 'edit' | 'cmd'

/** A stretch of actions of one kind; no `to` while it is still going. */
export type TrailSpan = { kind: ActionKind; from: number; to?: number; items?: TrailItem[]; otherItems?: number }

/** A shortened path or a command name, with the outcome of the calls in this span. */
export type TrailItem = { name: string; count: number; outcome?: Exclude<CommandOutcome, 'open'> }

export type TrailFile = { path: string; reads: number; edits: number }

/** An open command, an exit-code mark, or the positive number of red tests. */
export type CommandOutcome = 'ok' | 'fail' | 'open' | number

/** `name` is the program and its subcommand, never its arguments: they can hold a secret. */
export type TrailCommand = { name: string; outcomes: CommandOutcome[] }

export type TrailAction = { kind: ActionKind; what: string; failed?: boolean; red?: number }

export type Trail = {
  spans: TrailSpan[]
  files: TrailFile[]
  /** How many more files were touched than the ones listed. */
  otherFiles?: number
  commands: TrailCommand[]
  /** The last actions, oldest first. */
  last: TrailAction[]
  /** For a relay, how far each of its Codex sessions is read, by status file: an action is counted once. */
  relayed?: Record<string, RelayMark>
}

/** An action still going, as its end finds it in the trail. */
export type OpenAction = { span: Pick<TrailSpan, 'kind' | 'from'>; kind: ActionKind; what: string; outcomeIndex?: number }

export type RelayMark = { seq: number; open: { seq: number; action: OpenAction }[] }

/** An action Codex reports; `seq` counts them within a session. */
export type RelayAction = { seq: number; kind: 'cmd' | 'edit'; what: string; paths: string[]; from: number; to?: number; failed?: boolean; red?: number }

/** How much work a task holds, not how hard it is (its tier). */
export type Size = 'S' | 'M' | 'L' | 'XL'
/** The size of a backlog entry or of a phase, where `?` says that it is not known. */
export type EntrySize = Size | '?'

/** How long a task took over all its attempts (`rounds` counts them), and what it cost. No title, path or project name is in it. */
export type RunSample = {
  at: number
  ms: number
  usd: number
  model: string
  /** 0 for a task that was only ever stopped: it says nothing but that. */
  rounds: number
  sentBack: number
  size?: Size
  /** `usd` is the whole of what the task cost. Earlier versions recorded a cost too, with an old price list and no such mark. */
  isPriced?: true
  /** Its runs that failed or were stopped; none of their time or cost is in the sample. */
  stopped?: number
}
export type Runs = Record<string, RunSample[]>
/** A task already in the store: its sample there, to find it again, and the runs counted in it. */
export type RecordedTask = {
  tier: string
  sample: RunSample
  runs: string[]
  /** Those of `runs` counted as stopped, with what Codex had cost in each: one that goes on after all is counted as finished. */
  stops?: Record<string, number>
}
/** What the session has recorded, by task title; `codexUsd` is what was counted of each Codex session, whose total only grows. */
export type Recorded = { tasks: Record<string, RecordedTask>; codexUsd: Record<string, number> }

export type Phase = 'plan' | 'design' | 'delegate' | 'review' | 'close'

export type PlannedTask = {
  title: string
  /** A savvy tier, or `other` for an agent of the project that is no savvy worker. */
  tier: string
  after: number[]
  /** The effort the task's Agent call passes, when it is not its tier's. */
  effort?: string
  /** The model the task's Agent call passes, when it is not its tier's. */
  model?: string
  /** For tier `other`: the agent type the task runs as. */
  agent?: string
  check?: string
  /** The absolute path of its test brief: a tester that knows that file alone tries the work when it is handed in. */
  tester?: string
  size?: Size
  /** Its result goes to the user, and what waits for it waits for their yes. */
  asks?: true
  /** The number of the flow's round it is in: the last whose call held it. None in a flow with no rounds, or from before its first. */
  flowRound?: number
}

/** One of a flow's rounds: a named group of tasks. A run's `round` is not this, but the attempt at its task. */
export type FlowRound = { name?: string; openedAt: number }
/** Where the money stood at a moment: the session's Claude spend, and the cost of the rows on the board. */
export type FlowSpend = { sessionUsd: number; workersUsd: number }
/** The flow's rounds in order, none until a call names one, and when it was finished. The last is under way until then.
 * `spentBefore` is the money as it started and `spentAtEnd` as it was finished, absent where Claude Code keeps no ledger. */
export type FlowCourse = { rounds: FlowRound[]; finishedAt?: number; spentBefore?: FlowSpend; spentAtEnd?: FlowSpend }

/** A line of the circuit as a press left it: a round's (`round:2`) or the one of what ran outside the flow (`outside`). */
export type LinePress = { line: string; isOpen: boolean; at: number }

export type Flow = {
  title: string
  total: number
  done: number
  running: number
  phase: Phase
  isFinished: boolean
  tasks: PlannedTask[]
}

/** What the reminder to open a flow goes by, with savvy flow on and no flow open. */
export type Reminders = {
  /** The project's files edited since the user's last message, counted while no flow is open. */
  edits: number
  /** Given with the message under way: there is one for a message at most. */
  isTold: boolean
  /** Given between two messages: it counts for the next. */
  isToldAhead: boolean
  /** A flow was closed, and no message of the user has come since. */
  isCloseUntold: boolean
}

/** Time with at least one worker running, and estimated dollars. */
export type Spent = { ms: number; usd: number }
/** Where the counters stood; `codexUsd` is by Codex session. */
export type EntryPoint = { at: number; claudeUsd: number; codexUsd: Record<string, number> }
/** The work on a backlog entry since a flow first named it. */
export type EntryWork = {
  id: string
  /** The root of the project whose register holds it. */
  project: string
  phase?: string
  /** What the register said then, or why it is not known. */
  before: Spent | { unread: string }
  /** What the work had cost by `since`; what came after is read from the rows and the counters. */
  added: Spent
  since: EntryPoint
}
/** The entry worked on, and those left for another before the flow finished: named again, one goes on from where it was. */
export type EntryLog = { current?: EntryWork; left: EntryWork[] }

/** A phase's state, by the mark its row's state cell opens with in the backlog. */
export type PhaseState = 'done' | 'verify' | 'active' | 'planned' | 'dropped'
export type EntryPhase = {
  name: string
  label: string
  state: PhaseState
  size?: EntrySize
  /** What it delivers: the other cells of its row, as plain text. */
  about?: string
  /** What its state cell says after the mark, as plain text. */
  note?: string
}
/** What was pressed on the Gantt's line of phases: one of them, or what is folded at an end of it. */
export type PhasePress = { phase: string } | { fold: 'before' | 'after' }
export type BacklogRow = { id: string; title: string; priority?: 'high' | 'medium' | 'low' }
export type BacklogOverview = {
  active: (BacklogRow & { phases: EntryPhase[] })[]
  moreActive: number
  next: BacklogRow[]
}
/** What the Gantt shows of the entry worked on, as last read from its project's register. */
export type EntryBoard =
  | { id: string; isFound: false }
  | {
    id: string
    isFound: true
    title: string
    size?: EntrySize
    /** The phase the flow named, as it named it; the table may not have it. */
    current?: string
    /** What the entry has cost so far, ready to print. */
    cost?: string
    /** In the table's order, the dropped ones too; empty when the entry has no table. */
    phases: EntryPhase[]
    /** What comes next in the backlog, at most three. */
    next: BacklogRow[]
  }

/** The last reading for the Gantt, kept after the spending log is cleared on finish. */
export type EntryPanel = {
  project: string
  snapshot: Omit<Extract<EntryBoard, { isFound: true }>, 'current' | 'cost'> | Extract<EntryBoard, { isFound: false }>
  paths: string[]
  phase?: string
  cost?: string
}

export type OverviewPanel = { project: string; snapshot: BacklogOverview | null; paths: string[] }

export type AgentStatus = 'running' | 'done' | 'failed'

/** A total of Claude Code's cost ledger, and when it was asked for: readings are ordered by it. */
export type LedgerReading = { usd: number; at: number }

/** An observed step. Its zero-based index is the worker's done count while it was under way. */
export type RunStep = Readonly<{
  index: number
  name?: string
  startedAt: number
  endedAt?: number
  note?: string
}>

/** How a tester's run ended, and what it wrote. */
export type TesterAnswer = { status: 'completed' | 'failed' | 'stopped'; text: string }
/** A tester's answer after its round is over, with only what the circuit can still show. */
export type TesterResult = { kind: 'passed' | 'noVerdict' | 'untrusted' } | { kind: 'defects'; highCount?: number }
/** A defect of a tester's answer, or a line of it that names a grade, as its card lists it: cut short. */
export type TestFinding = { grade: QuotedLine['grade']; text: string }
/** How much the worker had changed when its work was tried: `changesAt` its `possibleChanges`, `sureAt` its `checkChanges`. */
export type TriedAt = { changesAt?: number; sureAt?: number }
/** A known piece that a tester was wrong on: it passed a fault or failed a good one, or else left it out. */
export type KnownMiss = { piece: string; known: 'fault' | 'good'; isLeftOut?: true }
/** What is kept of a tester set aside. `failed`: the new pieces it failed, and what it said of each, cut short. */
export type SetAside = { missed: KnownMiss[]; failed: { piece: string; said?: string }[] }
/** The tester at a worker's report now. `isSecond`: it took the place of one set aside, whose part is in `first`. */
export type TesterRun = TriedAt & { round: number; startedAt: number; testerId?: string; isSecond?: true; first?: SetAside; answer?: TesterAnswer }
/** A defect that does not fail the work. */
export type SlightDefect = { grade: 'medium' | 'low'; text: string }
/** A line of a tester's answer that names a grade and counts as no defect: a person has to read it. */
export type QuotedLine = { grade: 'high' | SlightDefect['grade']; text: string }
/** What came of a hand-in. `lostKeyLines`: how many lines of the key were not understood. */
export type TrialOutcome = { lostKeyLines?: number } & (
  | { kind: 'passed'; round: number; slight?: SlightDefect[]; quoted?: QuotedLine[] }
  /** The worker has the defects; with the other two the orchestrator does. The defects are the tester's whole answer, `known` the
   * pieces mixed in to try it. `isClaimed`: disputed by the worker's word, and not because nothing had changed. */
  | { kind: 'sentBack' | 'notPassed' | 'disputed'; round: number; defects: string; known?: string[]; isClaimed?: true }
  /** `missed` are the last tester's. `wrongOn`: how the first and the last were wrong; `bothFailed`: the new pieces that both failed,
   * with the words of each. Both are absent in an outcome an earlier version saved. */
  | { kind: 'untrusted'; missed: string[]; wrongOn?: [first: KnownMiss[], last: KnownMiss[]]; bothFailed?: { piece: string; said?: string[] }[] }
  | { kind: 'noVerdict'; why: 'stopped' | 'failed' | 'late' | 'lost' | 'noLine' | 'noPieces' | 'noRounds' | 'notStarted' | 'changedSince' | 'keyUnreadable' | 'keyNotUnderstood'; said?: string
    /** No tester started for it: one of the same round was set aside before. */
    isUnstarted?: true })
/** A PNG file that shows a task's result. `modifiedAt`: when the file had last changed as the ruling was given. */
export type RulingPicture = { file: string; says?: string; modifiedAt?: number }
/** What the orchestrator decided of a task that had a tester. `redone`: another task does it with another method, whose title is
 * `by`. `waits`: left to the user. `left`: what is still wrong. `lapsedFrom`: the task has changed since, and the ruling counts no
 * more; it is the start of the run that changed it, and those before it still have the ruling. */
export type Ruling = { outcome: 'redone' | 'kept' | 'waits' | 'approved'; why: string; left?: string; by?: string; pictures?: RulingPicture[]; at: number; lapsedFrom?: number }
export type TaskRuling = Ruling & { title: string }
/** Work that a worker left running in the background. `command`: the shell command it is, cut short; another agent has none.
 * `isHarmless`: it surely changes nothing, as the task's check. */
export type OpenWork = { id: string; command?: string; isHarmless?: true }
/** A worker's task and its testers. `rounds` are those whose verdict counted. */
export type Trial = TriedAt & { rounds: number; run?: TesterRun; outcome?: TrialOutcome }

export type AgentRun = {
  id: string
  agentId?: string
  name?: string
  /** SendMessage's local summary, held until the engine actually resumes this agent. */
  nextTitle?: string
  /** Last model turn seen; a queued message must not rename a step in that same turn. */
  turnId?: string
  /** The engine's agent roster reports waiting on work owned by this worker. */
  isWaiting?: boolean
  /** When the roster first said `waiting`: the row tells how long the worker has been parked. */
  waitingSince?: number
  /** Hidden from the panel's Finished list by the user or the flow; still counted in the totals. */
  isCleared?: boolean
  /** An answered turn still needs the roster to confirm that the worker finished. */
  pendingCompletion?: boolean
  /** The worker delivered its report (SubagentHandback): its run is over, whatever it left in the background. */
  isHandedBack?: boolean
  /** The testers of its task, for a task that has a test brief. */
  trial?: Trial
  /** For a tester, the worker whose report it tries, and that one's task. */
  testOf?: { agentId: string; title: string; round?: number }
  testResult?: TesterResult
  /** What the tester found, a few lines for its card. Absent where no verdict was read, and in a row an earlier version saved. */
  testFound?: TestFinding[]
  /** A developer's final decision after the live trial was retired. */
  testDecision?: 'disputed' | 'noVerdict' | 'untrusted'
  /** What the tag of that decision says beside its word, and why there was no verdict, in words. Absent in a row an earlier version saved. */
  testStanding?: { round?: number; testerId?: string; isUnstarted?: true; why?: string }
  /** Observed check state for this task; changes advance at both ends of a write. They are counted for a tester too. */
  checkPassedAt?: number
  checkOutOfSight?: boolean
  /** The check whose command itself could not start at its last run, and why, in one line; it is not owed while the task still names it. */
  checkNotStarted?: { check: string; reason: string }
  checkChanges?: number
  /** What the tester goes by instead: whatever may have changed something, counted at both ends (`changes.ts`). */
  possibleChanges?: number
  /** Its background work that is not over, followed for a task with a tester. */
  openWork?: OpenWork[]
  checkRefusals?: number
  /** At its report the roster still held background work the worker owns: the row says it was left running. */
  leftBackground?: boolean
  /** The tool call the worker is in now, the call's id and when it began; cleared when the call returns. */
  activity?: string
  activityId?: string
  activityAt?: number
  type: string
  description: string
  model: string
  effort?: string
  /** Codex's model, effort and status filename stem, declared by its Claude relay. */
  codexModel?: string
  codexEffort?: string
  codexStatus?: string
  /** The status names the relay declared before that one, in this same run. */
  codexBefore?: string[]
  codexState?: AgentStatus
  /** The relay's own state, while an independently running Codex keeps the row live. */
  relayStatus?: AgentStatus
  relayEndedAt?: number
  status: AgentStatus
  startedAt: number
  endedAt?: number
  contextTokens: number
  contextMax: number
  tokens: number
  /** What this row's work cost: by Claude Code's ledger once it answers (`isBilled`), by the price list until then. */
  costUsd: number
  isBilled?: boolean
  /** The agent's total as last read, over all its rows; before the row's first reading, as the row began. */
  ledger?: LedgerReading
  steps: number
  /** The attempt at its task, from 1: a task given back is at its second. The flow's rounds are `FlowRound`. */
  round: number
  /** Started by a workflow script's `agent()`: `$.agent.list()` never lists it. */
  isWorkflow?: boolean
  /** Self-reported by the worker through the `step` tool. */
  stepDone?: number
  stepTotal?: number
  stepNote?: string
  /** Steps observed during this run. A jump in the count leaves the intervening indices unknown. */
  stepLog?: readonly RunStep[]
  /** Planned steps the worker left undone, as it reports them. */
  stepSkipped?: number
  /** The worker that started it; a sign of life of this one is also a sign of that one. */
  parentId?: string
  /** When the worker, or one it started, last gave a sign of life; absent in a row from before it was kept. */
  signAt?: number
  /** The sign after which the main session was told of the silence. */
  toldSignAt?: number
  /** For a relay, what its Codex status last said that is work, to tell a change from the writer's heartbeat. */
  codexMark?: string
  /** At its stop with its count still open, the worker was asked once to close it (SubagentStop). */
  isCountNudged?: boolean
}

/** A row as it was when its worker was resumed: ended, under an id of its own (`agentId` still names the worker). */
export type PastRun = AgentRun & {
  /** Its title was a task of the plan: the panel still lists it as finished. */
  isTask?: boolean
}

export type Panel = {
  isCompact: boolean
  isDoneCollapsed: boolean
  autoOpenedFor: string
}

/** How the agents panel draws the flow: a row per agent, or the plan as a board. */
export type PanelView = 'list' | 'circuit'

/** The main session's model and effort, as its last model step ran. */
export type Lead = { model: string; effort?: string }

export type ModelHints = {
  codex: Record<string, string>
  /** First resolved model label seen for each Claude alias. */
  claude: Record<string, string>
  cacheReadAt?: number
}

export type PlanWindow = { percentUsed: number; resetsAt?: string }
export type PlanUsage = { fiveHour?: PlanWindow; week?: PlanWindow }
export type PlanFamily = 'claude' | 'codex'
export type PlanWindowKey = keyof PlanUsage
export type BudgetPolicy = 'within' | 'full' | 'pace'
/** How the user wants a family's 5-hour cap handled: resume stopped workers after the reset, or hold costly work until it. */
export type FiveHourCap = 'resume' | 'hold'
export type UsageSample = { at: number; percentUsed: number }
export type WindowHistory = { resetsAt?: string; samples: UsageSample[] }
export type PlanHistory = Partial<Record<PlanWindowKey, WindowHistory>>
export type PlanProjection = {
  projectedAtReset: number
  exhaustsAt?: string
  pace: 'recent' | 'average'
  fits: boolean
}
export type WindowBudget = {
  used: number
  resetsAt: string | null
  projectedAtReset: number | null
  exhaustsAt: string | null
  pace: PlanProjection['pace'] | null
  policy: BudgetPolicy
  /** ok includes windows with no projection yet; consult the nullable fields. */
  verdict: 'ok' | 'over' | 'ask' | 'retier' | 'spend'
  /** Under pace, with retier or spend: what to do about it. */
  advice?: string
  /** fiveHour only: the user's recorded way to handle the 5-hour cap, null when not recorded; absent on week. */
  cap?: FiveHourCap | null
  /** When the provider reported this reading (ISO), null when unknown. */
  readAt: string | null
  /** Older than half an hour: shown with its age and no projection (so verdict ok) until a fresh reading, unless already at 100 %. */
  stale: boolean
}
export type BudgetSummary = Record<PlanFamily, Partial<Record<PlanWindowKey, WindowBudget>>>
/** The user's yes to costly work despite an ask verdict, until the family's soonest reset. */
/** The user's recorded yes to a top tier (fable, codex-astra), which is for plans only: launches and resumes left, or the session. */
export type TopTierPermit = { at: number; words: string; uses: number | 'session' }
/** The gate's latest refusal: when, and how many user messages the transcript held, so a yes must come after them. */
export type GateRefusal = { at: number; userMessages: number }
export type BudgetDecision = { until: string; at: number; by: 'user' | 'orchestrator'; words?: string }
/** How much of each window a dollar moves, in percent, where it was observed. */
export type WindowRates = Partial<Record<PlanWindowKey, number>>
/** Claude and Codex are two plans: a share of one is never added to a share of the other. */
export type PlanRates = Partial<Record<PlanFamily, WindowRates>>
/** One plan window's rate, the lowest any session measured in it; the reset tells the windows apart. */
export type KeptRate = { resetsAt: string; rate: number }
export type KeptRates = Partial<Record<PlanFamily, Partial<Record<PlanWindowKey, KeptRate[]>>>>
/** A window's percent, and what had been spent when it was read. */
export type SpendPoint = { percentUsed: number; usd: number }
/** A plan window as last read, and where its measure starts: absent until a reading can start it. */
export type PlanStretch = SpendPoint & { resetsAt: string; start?: SpendPoint }
export type WindowStretches = Partial<Record<PlanWindowKey, PlanStretch>>
/** By the relay's status name. */
export type CodexStretches = Record<string, WindowStretches>
export type CodexTokens = {
  input_tokens: number
  cached_input_tokens: number
  output_tokens: number
  reasoning_output_tokens: number | null
}
export type CodexStatus = {
  version: 1
  sessionId: string | null
  model: string | null
  state: AgentStatus
  action: string
  totalTokenUsage: CodexTokens
  rateLimits?: PlanUsage
  /** The last actions Codex reported, oldest first. */
  actions?: RelayAction[]
  updatedAt: number
}
export type UsageReadings = {
  /** Bounded observations and user-owned policies persist with the usage atom. */
  history?: Partial<Record<PlanFamily, PlanHistory>>
  /** The measures of a dollar's share under way in this session. */
  stretches?: { claude?: WindowStretches; codex?: CodexStretches }
  policies?: Partial<Record<PlanFamily, BudgetPolicy>>
  /** The user's standing word on the 5-hour cap, kept like a policy until they change it. */
  caps?: Partial<Record<PlanFamily, FiveHourCap>>
  decisions?: Partial<Record<PlanFamily, BudgetDecision>>
  topTiers?: Record<string, TopTierPermit>
  /** The most recent refusal per family (budget gate) and per top tier (top-tier gate). */
  refusals?: { families?: Partial<Record<PlanFamily, GateRefusal>>; tiers?: Record<string, GateRefusal> }
  /** Cumulative estimated spend per family, every model step of the session included. */
  spentUsd?: Partial<Record<PlanFamily, number>>
  /** The session's total as last read, which Claude's spend follows; absent where Claude Code keeps no ledger. */
  ledger?: LedgerReading
  claude?: PlanUsage
  claudeReadAt?: number
  claudeCacheReadAt?: number
  codex?: PlanUsage
  /** When the last valid Codex plan observation was made (its status file's updatedAt), retained when status files disappear. */
  codexReadAt?: number
  codexUpdatedAt?: number
  codexSource?: { name: string; mtimeMs: number }
  statuses: Record<string, CodexStatus>
  statusMtimes?: Record<string, number>
  cacheReadAt?: number
}

/**
 * What the panel shows in place of its list or circuit. `at` is when it was opened, 0 for one that was gone back to, which
 * does not come in again. `origin` is the middle of the pressed chip on its drawing. `via` are the cards that led to
 * this one, the last the nearest; absent for none, and in what an earlier version saved. `pictures` are those of the ruling on the
 * task of `card`, which they were opened from.
 */
/** A worker's run, by its start; with none, the one the worker is at, or its last. */
export type CardRun = { worker: string; startedAt?: number }
export type OpenedCard = CardRun & { kind: 'worker'; from: null | 'gantt'; via?: CardRun[]; at: number; origin?: { x: number; y: number } }
export type Opened =
  | { kind: 'gantt'; at: number }
  | OpenedCard
  | { kind: 'pictures'; card: OpenedCard; at: number }

/** The card's worker trail, the last backlog reading, and how long each tier's tasks took: this flow's apart from the others'.
 * `sizeDurations` are the same tasks by size, those that had one. */
export type OpenedData = { trail?: Trail; durations: Record<string, number[]>; ownDurations?: Record<string, number[]>; sizeDurations?: Partial<Record<Size, number[]>>; entry?: EntryBoard; overview?: BacklogOverview }

// What the agents panel shows, copied from the live values once a second: the
// panel redraws on this alone, so the copy can wait while its theme picker is open.
export type PaneView = {
  flow: Flow | null
  agents: AgentRun[]
  /** Absent in a copy an earlier version saved. */
  past?: PastRun[]
  /** Absent as above. */
  plan?: PlannedTask[]
  /** Absent as above. */
  course?: FlowCourse
  /** Absent as above. */
  rulings?: TaskRuling[]
  /** Absent as above. */
  lead?: Lead | null
  now: number
  models?: ModelHints
  usage?: UsageReadings
  /** How much of each plan a dollar takes; absent until it is measured, and in a copy an earlier version saved. */
  rates?: PlanRates
  /** Savvy flow is on and no flow is open; absent otherwise. */
  isStanding?: true
  /** Only while something is open. */
  opened?: { what: Opened; data: OpenedData }
}

declare module 'claude-code' {
  interface PluginState {
    'savvy-progress': {
      trails: Record<string, Trail>
      runs: Runs
      /** The runs of this session already in `runs`: a further attempt replaces its task's sample, also after a reload. */
      recorded: Recorded
      /** The store's rates of all sessions, as this one last read or wrote them. */
      planRates: KeptRates
      flow: Flow | null
      /** Whether the session uses savvy flow; null until something says so. Kept with the conversation, so that a resume finds it. */
      standing: boolean | null
      reminders: Reminders
      /** The user put away the bar with no flow open. */
      isBarHidden: boolean
      /** The flow whose bar the user put away while it was open: it is, until it is closed or another opens. */
      putAway: Flow | null
      agents: AgentRun[]
      /** What resumed workers did before, oldest first; no gate, estimate or running count reads it. */
      past: PastRun[]
      /**
       * The flow's tasks so far: those of the last `progress` call that sent any, and the started ones it left out, as the
       * orchestrator does once it accepts them. `after` counts in this list, not in the call. It outlives a dismissed or
       * finished flow, until a new one.
       */
      plan: PlannedTask[]
      /** The flow's rounds and its end. It outlives the flow as `plan` does: what runs after the end is told apart by it. */
      course: FlowCourse
      /** What was decided of the tasks with a tester, one for each, the last given last. It goes with the flow's tasks, when another
       * flow clears the board, and not with a row or with a place in the plan, which a task can lose before. */
      rulings: TaskRuling[]
      /** The circuit's lines the user opened or closed, the last pressed last; the others are open or not by themselves. Gone with the flow's rounds. */
      linePresses: LinePress[]
      /** The phase whose popup is open in the Gantt; null for none. */
      phasePress: PhasePress | null
      /** The backlog entry the flow works on; null until one is named, and once the flow is finished. */
      entry: EntryLog | null
      entryPanel: EntryPanel | null
      overviewPanel: OverviewPanel | null
      /** The main session's model and effort; null until one of its model steps is seen. */
      lead: Lead | null
      /** The `view` option's value as last picked. */
      view: PanelView
      /** The card or the Gantt that is open; null for the list or the circuit. */
      opened: Opened | null
      /** When the circuit was last put on the screen again, or in another theme: the trips from before are over. */
      remountedAt: number
      panel: Panel
      now: number
      models: ModelHints
      usage: UsageReadings
      /** The `theme` option's value as last picked: `auto` or a theme's name. */
      theme: string
      /** What the agents panel shows; null until the first copy. */
      shown: PaneView | null
      /** The ids of every run the live list holds as running, sorted: the panel never draws a copy that lacks one. */
      runningIds: string[]
      /** When the theme picker took the panel's focus, in ms; 0 while it has not. No drawing reads it. */
      picking: number
    }
  }
}
