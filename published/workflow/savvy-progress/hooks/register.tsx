import { atom, read, update } from 'claude-code'
import type { AgentInfo, CommandRunInput, EngineInterface, Register, SessionMessage, SessionRateLimit, ToolCallResult } from 'claude-code'

import type { AgentRun, BudgetPolicy, FiveHourCap, GateRefusal, BudgetSummary, CardRun, CodexStatus, CodexTokens, EntryLog, EntryPanel, Flow, FlowCourse, KeptRates, Lead, LedgerReading, LinePress, ModelHints, Opened, OpenedData, PaneView, Panel, PanelView, PastRun, Phase, PhasePress, PlannedTask, PlanFamily, PlanHistory, PlanProjection, PlanRates, PlanUsage, PlanWindow, PlanWindowKey, Recorded, RecordedTask, Reminders, Runs, Size, TaskRuling, TesterAnswer, TesterRun, Trail, TrialOutcome, UsageReadings, WindowHistory, RunStep } from '../types'
import { boardOf, circuit, isDrawable } from './circuit'
import { CARD_WORDS, workerCard } from './card'
import type { WorkerCard } from './card'
import { changesOf, endedIn, mayChange, openedWork, withEnded, withOpen, withPossible } from './changes'
import { isChange, isCheckRun, startFailure } from './check'
import { backFrom, cardFrom, picturesFrom } from './opened'
import { observedShellOutcome } from './outcome'
import { EMPTY_TRAIL, began, ended, flowDurations, isCounted, recordedAfter, relayActionFrom, relayed, runsFrom, withSample } from './record'
import type { EndedRun, Token } from './record'
import type { CircuitDrawing, CircuitLook, CircuitRun, CircuitTask, CircuitWords } from './circuit'
import { backlogWatcher, boardOfEntry, namedEntry, panelFor, readEntry, rootPath } from './entry-board'
import type { BacklogWatcher } from './entry-board'
import { readsAsRecipe, saysWhyNotTools } from './fit'
import { gantt, GANTT_WORDS } from './gantt'
import type { GanttDrawing } from './gantt'
import { ENTRANCE_MS, joinPixels, lasted } from './sketch'
import type { Actors, Layers } from './sketch'
import { pathOf } from './phases'
import { hasPressed } from './phase-popup'
import { billed, flowSpendFrom, isOlder, orchestratorCost, readingOf, spentAfter, startAfter, steppedCost } from './ledger'
import { moneyOf } from './money'
import type { CodexMeter, Money } from './money'
import { costWithPercent, FAMILY_NAME, namedShare, planShare, SHARE_WORDS, sharesInOneWindow, windowLabels } from './plan-share'
import { followedClaude, followedCodex, keptRatesFrom, ratesOf, withFound } from './plan-rate'
import type { CodexReading, FoundRate } from './plan-rate'
import { costOf, turnCostOf } from './prices'
import { estimatesLine, tierRecord, windowShare } from './tier-record'
import { heldHover } from './timeline-popup'
import type { HeldHover } from './timeline-popup'
import { LINE_H, LINE_WORDS, lineMarkup, linesOf, withPress } from './round-lines'
import type { FlowLine, FlowLines } from './round-lines'
import { NO_COURSE, courseAfter, isOutsideFlow, roundOfTask, roundsOf } from './rounds'
import type { CourseCall } from './rounds'
import { leftOutLine, picturesSeen, picturesShown } from './ruling-pictures'
import { lapsedBy, overtakenLine, ruledBy, rulingOf, RULINGS_SCHEMA, waitsLine, withRulings } from './ruling'
import type { RulingCall } from './ruling'
import { openingOf, pictureShelf, ruledTaskOf, rulingView } from './ruling-view'
import { RULED_WORDS } from './ruling-words'
import { entriesOf, entryCost, followed, isSameEntry, settled, workTime } from './spent'
import type { EntryReading } from './spent'
import { isSilent, isTold, noticeOf, silenceOf, STILL_AFTER_MS, withCodexSigns, withoutNotices, withSign, workersLine } from './silence'
import type { StillWorker } from './silence'
import { sizeFrom } from './size'
import { afterMessage, afterProgress, afterRefusal, afterReturn, afterWork, barLine, closedFlowOf, flowAfterUntitled, headerLines, isInFolder, isStanding, isUserMessage, isWorkOpen, NOTHING_TOLD, STANDING_WORDS, standingSaid, staysClosed, UNNAMED_FLOW } from './standing'
import type { ReminderStep } from './standing'
import { recordStep } from './step-log'
import { CLAY, INK, codexBadge, codexBody, crabBody, pixels, stamp, testerCostume, TESTER_FIGURE, withBody } from './sprite'
import type { Costume, Fill } from './sprite'
import { isDisputing, isOwnLaunch, orphanTesters, outcomeToTell, refusalOf, reportLine, roundUnderRepair, roundUnderWay, runKeyOf, TESTER_TYPE, TESTER_WORDS, testerFindings, testerModeOf, testerResultAfter, TEST_TAG_COLORS, TEST_TAG_WORDS, trialKept, trialTagOf, whyNoVerdict } from './tester'
import type { HandIn, TesterMode } from './tester'
import { sharedStarts, triedReport } from './tester-run'
import type { DuringHandIn, TesterPort } from './tester-run'
import { FONT, fitText, fmtCost, norm, textWidth, xml } from './text'
import { DRESSES, THEMES, THEME_CSS, THEME_LABEL, THEME_LABEL_IT, costumeIn, themeOf, themeOn } from './themes'
import type { Dress, Theme } from './themes'
import { blank as blankSvg, GANTT_LABEL, gridOf } from './zones'
import type { Zone } from './zones'

export { textWidth } from './text'

const flow = atom({ plugin: 'savvy-progress', key: 'flow' } as const, null)
const standing = atom({ plugin: 'savvy-progress', key: 'standing' } as const, null)
const reminders = atom({ plugin: 'savvy-progress', key: 'reminders' } as const, NOTHING_TOLD)
const isBarHidden = atom({ plugin: 'savvy-progress', key: 'isBarHidden' } as const, false)
const putAway = atom({ plugin: 'savvy-progress', key: 'putAway' } as const, null)
const agents = atom({ plugin: 'savvy-progress', key: 'agents' } as const, [])
const trails = atom({ plugin: 'savvy-progress', key: 'trails' } as const, {})
const runs = atom({ plugin: 'savvy-progress', key: 'runs' } as const, {})
const recordedRuns = atom({ plugin: 'savvy-progress', key: 'recorded' } as const, { tasks: {}, codexUsd: {} })
const planRates = atom({ plugin: 'savvy-progress', key: 'planRates' } as const, {})
const past = atom({ plugin: 'savvy-progress', key: 'past' } as const, [])
const lastPlan = atom({ plugin: 'savvy-progress', key: 'plan' } as const, [])
const COURSE_STATE = { plugin: 'savvy-progress', key: 'course' } as const
const course = atom(COURSE_STATE, NO_COURSE)
const rulings = atom({ plugin: 'savvy-progress', key: 'rulings' } as const, [])
const linePresses = atom({ plugin: 'savvy-progress', key: 'linePresses' } as const, [])
const phasePress = atom({ plugin: 'savvy-progress', key: 'phasePress' } as const, null)
const entryLog = atom({ plugin: 'savvy-progress', key: 'entry' } as const, null)
const entryPanel = atom({ plugin: 'savvy-progress', key: 'entryPanel' } as const, null)
const overviewPanel = atom({ plugin: 'savvy-progress', key: 'overviewPanel' } as const, null)
const leadModel = atom({ plugin: 'savvy-progress', key: 'lead' } as const, null)
const pickedView = atom({ plugin: 'savvy-progress', key: 'view' } as const, 'list')
const opened = atom({ plugin: 'savvy-progress', key: 'opened' } as const, null)
const remountedAt = atom({ plugin: 'savvy-progress', key: 'remountedAt' } as const, 0)
const panel = atom({ plugin: 'savvy-progress', key: 'panel' } as const, {
  isCompact: false,
  isDoneCollapsed: false,
  autoOpenedFor: '',
})
const now = atom({ plugin: 'savvy-progress', key: 'now' } as const, 0)
const picked = atom({ plugin: 'savvy-progress', key: 'theme' } as const, 'auto')
const shown = atom({ plugin: 'savvy-progress', key: 'shown' } as const, null)
const runningIds = atom({ plugin: 'savvy-progress', key: 'runningIds' } as const, [])
const picking = atom({ plugin: 'savvy-progress', key: 'picking' } as const, 0)
const EMPTY_MODELS: ModelHints = { codex: {}, claude: {} }
const models = atom({ plugin: 'savvy-progress', key: 'models' } as const, EMPTY_MODELS)
const EMPTY_USAGE: UsageReadings = { statuses: {} }
const usageReadings = atom({ plugin: 'savvy-progress', key: 'usage' } as const, EMPTY_USAGE)

const TOOL = 'mcp__savvy-progress__progress'
const STEP_TOOL = 'mcp__savvy-progress__step'
const BUDGET_TOOL = 'mcp__savvy-progress__budget'
const DECIDE_TOOL = 'mcp__savvy-progress__decide'
// The panel's own, offered to no model: a hook has 40 seconds of its own at most, and none of them passes while it waits for a tool.
const WAIT_TOOL = 'mcp__savvy-progress__wait'
// The host's tool a subagent delivers its final report with; the call ends its run.
const HANDBACK_TOOL = 'SubagentHandback'
const PANE = 'savvy-agents'
const PHASES: readonly Phase[] = ['plan', 'design', 'delegate', 'review', 'close']
const ACCENT = '#8f8cf4'
const DONE = '#5fbf8f'
// What the Agent tool takes as `effort` and as `model`: a task or a call naming anything else names none.
const EFFORTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max']
const MODELS: readonly string[] = ['fable', 'opus', 'sonnet', 'haiku']

type ProgressInput = {
  title?: string
  total?: number
  done?: number
  phase?: Phase
  finished?: boolean
  tasks?: { title?: string; tier?: string; after?: number[]; effort?: string; model?: string; agent?: string; check?: string; tester?: string; size?: string; asks?: unknown }[]
  clearFinished?: boolean
  round?: unknown
  entry?: unknown
  standing?: unknown
  rulings?: unknown
}

// ---------------------------------------------------------------------------
// Language: the `language` option (also picked in the panel), else Claude Code's
// `language` setting, else the process locale; Italian when they say Italian, English
// otherwise. Everything the plugin writes in words follows it: the bar, the panel, the
// commands' answers and descriptions, dates, and its messages to the model. Only the
// tools' JSON lines and descriptions stay English, as the contract the flow parses.

const LANGS = ['en', 'it'] as const
type Lang = (typeof LANGS)[number]
// Each language under its own name, whatever the panel speaks.
const LANG_NAME: Record<Lang, string> = { en: 'English', it: 'Italiano' }
// Dates and times written in the panel's language, whatever the system locale.
const LOCALE: Record<Lang, string> = { en: 'en-GB', it: 'it-IT' }
const LANG_OPTION = 'savvy-progress.language'
const clockTime = (time: number): string => new Date(time).toLocaleTimeString(LOCALE[lang], { hour: '2-digit', minute: '2-digit', hour12: false })

// The 5-hour cap as the user chose it: written out, or as a symbol where the full words do not fit.
type CapLabels = Readonly<Record<FiveHourCap, { readonly full: string; readonly short: string }>>

// The circuit's words of its own; the attempt and the failure are the list's. `parked` and `workLeft` are the notes of a
// chip, too narrow for the list's words for the same.
type BoardWords = Omit<CircuitWords, 'attempt' | 'failed'> & { parked: string; workLeft: string }

const STRINGS = {
  en: {
    pane: 'Agents',
    cost: 'Cost',
    tokens: 'Tokens',
    time: 'Time',
    collapse: 'Collapse',
    expand: 'Expand',
    running: 'Running',
    finished: 'Finished',
    planned: 'Planned',
    empty: 'No subagents yet.',
    attempt: 'attempt',
    failed: 'error',
    after: 'after',
    skippedOne: 'skipped',
    skipped: 'skipped',
    leftBackground: 'background work left running',
    waitingBackground: 'waiting on background work',
    noSign: (time: string) => `no sign for ${time}`,
    countOpen: 'counter not closed',
    tokensWord: 'tokens',
    agentsCount: 'agents',
    isRunning: 'running',
    isFinished: 'finished',
    isPlanned: 'planned',
    opened: 'Agents panel opened.',
    closed: 'Agents panel closed.',
    done: 'Done',
    plan: 'Plan',
    design: 'Design',
    tasks: 'Tasks',
    review: 'Review',
    busy: 'running',
    theme: 'Theme',
    auto: 'Auto, by the calendar',
    language: 'Language',
    langAuto: 'Auto, by the settings',
    themeIs: 'Theme',
    noTheme: (name: string) => `No theme named "${name}". /savvy-theme with no name lists them.`,
    notKept: 'Not kept for the next sessions',
    ctx: 'ctx',
    clearFinished: 'Clear finished',
    showCircuit: 'Circuit view',
    showList: 'List view',
    back: 'Back',
    noCircuit: 'The circuit cannot be drawn here: showing the list.',
    board: {
      lead: 'Orchestrator',
      messages: 'Messages',
      outside: 'Outside the plan',
      ready: 'ready to start',
      waitsFor: tasks => `waits for ${tasks}`,
      folded: count => `${count} finished`,
      tally: (delivered, all, workers, reuses) => [`${delivered}/${all} delivered`, `${workers} ${workers === 1 ? 'worker' : 'workers'}`,
        reuses ? `${reuses} ${reuses === 1 ? 'reuse' : 'reuses'}` : ''].filter(Boolean).join(' · '),
      task: 'new task',
      again: 'another attempt',
      delivered: 'delivered',
      parked: 'in background',
      workLeft: 'left work running',
    } satisfies BoardWords,
    planWord: 'plan',
    policy: { within: 'within', full: 'full', pace: 'pace' } as Record<BudgetPolicy, string>,
    cap: { resume: { full: '5h resume', short: '5h ⏵' }, hold: { full: '5h hold', short: '5h ⏸' } } satisfies CapLabels,
    fiveHour: '5h',
    week: '7d',
    windowReset: 'reset',
    ago: (minutes: number) => minutes < 60 ? `${minutes}m ago` : minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`,
    budget: 'Budget',
    budgetUsage: 'Usage: /savvy-budget <claude|codex> <within|full|pace|once>',
    goUntil: (family: string, time: string) => `${family}: go until ${time}.`,
    decided: (family: string, until: string) => `ok: ${family} go until ${until}`,
    pacing: (family: string) => `ok: ${family} pace`,
    badPolicy: 'policy must be pace',
    capped: (family: string, cap: string) => `ok: ${family} 5h cap ${cap}`,
    badCap: 'cap must be resume or hold',
    mixedCap: 'cap is recorded alone, never with tier or policy',
    agentsInfo: 'Show or hide the panel of subagents: running, finished and planned, with model, context, cost and time',
    savvyTheme: "Pick the figures' theme (a holiday, a period, a season, classic) or auto for the calendar; no name lists them",
    themeHint: '[theme|auto]',
    savvyBudget: 'Set a family budget policy: within the rolling windows, full when you accept using a reset, pace to keep working by re-tiering without asking, once for costly work until the next reset; no arguments lists policies',
    budgetHint: '[claude|codex] [within|full|pace|once]',
    savvyTester: 'Say when a task gets a tester: auto as the plan names them, off never, always on every task that changes something; no word tells which it is now',
    testerHint: '[auto|off|always]',
    testerIs: {
      auto: 'Tester: auto. The tasks that the plan names get one.',
      off: 'Tester: off. No task gets one.',
      always: 'Tester: always. The plan is asked for one on every task that changes something.',
    } satisfies Record<TesterMode, string>,
    testerUsage: 'Usage: /savvy-tester <auto|off|always>',
    themeNote: (theme: string, id: string) => `savvy-progress: the theme is now ${theme} (\`${id}\`); savvy-flow's chat follows it from the next message.`,
    ignoredFlow: 'ignored: only the main session reports the flow',
    ignoredEntry: 'entry ignored: its id must be like BKLG-012',
    movedTasks: (tasks: MovedTask[]) => `moved to this round with their runs: ${tasks.map(t => `"${t.title}" (from round ${t.number}${t.name ? `, ${t.name}` : ''})`).join(', ')}`,
    roundFull: (number: number, accepted: number) => `Round ${number} was full (${accepted} accepted). Round ${number + 1} now holds the open tasks.`,
    ignoredSteps: 'ignored: only subagents report steps',
    noRow: (agentId: string) => `ignored: no panel row for agent ${agentId}`,
    closeCount: (done: number, total: number) =>
      `Your step counter on the agents panel still reads ${done}/${total}. Before you stop, call mcp__savvy-progress__step once with done: ${total} and skipped set to the planned steps you left undone (leave skipped out when there are none). ` +
      'Then end with your final report again, in full and unchanged: your last message is what the orchestrator receives.',
    checkRefusal: (check: string) => `Run exactly \`${check}\` in the foreground after your last change, then call SubagentHandback again. If it cannot pass, say why in the report; after two refusals it is delivered as not verified.`,
    checkOwed: (check: string) => `Run exactly \`${check}\` in the foreground after your last change, then end with your final report again, in full. If it cannot pass, say why in the report.`,
    checkPassed: (check: string, time: string) => `Check passed at ${time}: ${check}`,
    checkUnseen: 'Check outcome not seen (ran in the background)',
    checkMissing: 'Check NOT verified',
    checkNotStarted: (check: string, reason: string) => `Check could not start: \`${check}\` (${reason}). The command is the orchestrator's to correct`,
    checkReturns: (count: number) => `sent back ${count} time(s)`,
    ignoredDecision: "ignored: only the main session records the user's decision",
    badFamily: 'family must be claude or codex',
    badAnswer: "answer must quote the user's own words",
    staleAnswer: "Not recorded: those words are not a reply to this gate's refusal (the user said them earlier, or never). Ask the user now, and quote their reply.",
    badModel: 'model and effort must be strings',
    badStatus: 'codexStatus must be a safe filename stem',
    badTier: 'tier must be fable or astra, and match the family when one is given',
    badUses: 'uses must be 1, a positive whole number or "session"',
    topDecided: (tier: string, uses: string) => `ok: ${tier} allowed for ${uses}`,
    topUsesOne: '1 launch', topUsesMany: (n: number) => `${n} launches`, topUsesSession: 'the session',
    topGate: (t: TopGateText) =>
      `Top-tier gate: savvy-${t.tier} (${t.name}) is for PLANS only (writing a plan or a design-decision document), and each ${t.action} needs the user's explicit yes, whatever the budget says. ` +
      `${t.spent ? 'The yes recorded for it is used up. ' : ''}Ask the user in chat; on their yes, record their words with the decide tool (tier ${t.key}, uses 1, or "session" if they said so for more). ` +
      `For anything that is not a plan, offer ${t.alternative} instead.`,
    planGate: (description: string, title: string) =>
      `Plan gate: '${description}' is not a task of the current plan '${title}'. Update the plan first: call progress with the new title, tasks and total (the new plan replaces the old one), then launch with description = the task's title.`,
    fitGate: (description: string, tier: string) =>
      `Fit gate: '${description}' reads as a ready procedure run through a connected tool, which is savvy-tools' work (savvy-flow, "Connected tools"), not savvy-${tier}'s. No worker was started. ` +
      `Relaunch it as savvy-tools with the same description and its recipe (tier tools in the plan); judging what it returns stays with you. ` +
      `If it needs savvy-${tier} after all (a diagnosis, a new or broken recipe, delicate code), relaunch it with a line of its own in the prompt: why-not-tools: <reason>`,
    routingCard: [
      'routing: re-tier each open task against this card before its launch, above all after a compaction or a resume.',
      '- Tools (or Codex Luna/Terra, if Codex has the tool): a ready capture, export or check run through a connected tool.',
      '- Light: mechanical edits, builds, tests. Medium: standard work in a few files.',
      '- Careful: a clear approach, delicate to carry out. Heavy: unfamiliar or messy work, an unclear cause, a new or broken recipe.',
      "- Fable: plans only, on the user's yes.",
      '- Codex: Luna = Light, Terra = Medium, Sol = Careful-Heavy; if the user asked to balance, share by headroom.',
      '- You: design, judging images, the final review.',
    ].join('\n'),
    gate: (g: GateText) =>
      `Budget gate: ${g.family} verdict ask under the within policy — ${g.facts.map(f => `${f.window} ${f.used}% → ${f.projected}% at reset ${f.resetsAt}${f.exhaustsAt ? `, runs out ${f.exhaustsAt}` : ''}`).join('; ')}. ` +
      `Ask the user before starting savvy-${g.tier}${g.share.length ? ` (a ${g.tier} run so far ≈ ${g.share.map(x => `${x.percent}% of ${x.window === 'fiveHour' ? '5h' : 'week'}`).join(', ')})` : ''}. ` +
      `On their yes, record it with the decide tool (family ${g.key}, their words), or they type /savvy-budget ${g.key} once; ` +
      `it holds until the next reset. Otherwise take a cheaper tier or the other family, or wait for the reset.`,
  },
  it: {
    pane: 'Agenti',
    cost: 'Costo',
    tokens: 'Token',
    time: 'Tempo',
    collapse: 'Comprimi',
    expand: 'Espandi',
    running: 'In corso',
    finished: 'Finiti',
    planned: 'Pianificati',
    empty: 'Ancora nessun agente.',
    attempt: 'tentativo',
    failed: 'errore',
    after: 'dopo',
    skippedOne: 'saltato',
    skipped: 'saltati',
    leftBackground: 'lavoro in background lasciato attivo',
    waitingBackground: 'in attesa del lavoro in background',
    noSign: (time: string) => `nessun segno da ${time}`,
    countOpen: 'contatore non chiuso',
    tokensWord: 'token',
    agentsCount: 'agenti',
    isRunning: 'in corso',
    isFinished: 'finito',
    isPlanned: 'pianificato',
    opened: 'Pannello degli agenti aperto.',
    closed: 'Pannello degli agenti chiuso.',
    done: 'Fatto',
    plan: 'Piano',
    design: 'Design',
    tasks: 'Compiti',
    review: 'Revisione',
    busy: 'in corso',
    theme: 'Tema',
    auto: 'Automatico, secondo il calendario',
    language: 'Lingua',
    langAuto: 'Automatica, secondo le impostazioni',
    themeIs: 'Tema',
    noTheme: (name: string) => `Nessun tema chiamato "${name}". /savvy-theme senza nome li elenca.`,
    notKept: 'Non salvato per le prossime sessioni',
    ctx: 'cont',
    clearFinished: 'Svuota finiti',
    showCircuit: 'Vista circuito',
    showList: 'Vista lista',
    back: 'Indietro',
    noCircuit: 'Il circuito non si può disegnare: mostro la lista.',
    board: {
      lead: 'Direttore',
      messages: 'Messaggi',
      outside: 'Fuori dal piano',
      ready: 'pronto a partire',
      waitsFor: tasks => `aspetta ${tasks}`,
      folded: count => `${count} ${count === 1 ? 'finito' : 'finiti'}`,
      tally: (delivered, all, workers, reuses) => [`${delivered}/${all} ${delivered === 1 ? 'consegnato' : 'consegnati'}`, `${workers} worker`,
        reuses ? `${reuses} ${reuses === 1 ? 'riuso' : 'riusi'}` : ''].filter(Boolean).join(' · '),
      task: 'nuovo compito',
      again: 'altro tentativo',
      delivered: 'consegnato',
      parked: 'in background',
      workLeft: 'resta lavoro attivo',
    } satisfies BoardWords,
    planWord: 'piano',
    policy: { within: 'entro', full: 'pieno', pace: 'ritmo' } as Record<BudgetPolicy, string>,
    cap: { resume: { full: '5h riprendi', short: '5h ⏵' }, hold: { full: '5h attendi', short: '5h ⏸' } } satisfies CapLabels,
    fiveHour: '5h',
    week: '7g',
    windowReset: 'azzerata',
    ago: (minutes: number) => minutes < 60 ? `${minutes} min fa` : minutes < 1440 ? `${Math.floor(minutes / 60)} h fa` : `${Math.floor(minutes / 1440)} g fa`,
    budget: 'Budget',
    budgetUsage: 'Uso: /savvy-budget <claude|codex> <entro|pieno|ritmo|una-volta>',
    goUntil: (family: string, time: string) => `${family}: via libera fino a ${time}.`,
    decided: (family: string, until: string) => `ok: ${family} via libera fino a ${until}`,
    pacing: (family: string) => `ok: ${family} ritmo`,
    badPolicy: 'policy deve essere pace',
    capped: (family: string, cap: string) => `ok: ${family} limite 5h ${cap}`,
    badCap: 'cap deve essere resume o hold',
    mixedCap: 'cap si registra da solo, mai con tier o policy',
    agentsInfo: 'Mostra o nasconde il pannello dei sottoagenti: in corso, finiti e pianificati, con modello, contesto, costo e tempo',
    savvyTheme: 'Sceglie il tema delle figure (una festa, un periodo, una stagione, classico) o auto per il calendario; senza nome li elenca',
    themeHint: '[tema|auto]',
    savvyBudget: 'Imposta il budget di una famiglia: entro le finestre, pieno se accetti di usare un azzeramento, una-volta per il lavoro costoso fino al prossimo azzeramento; senza argomenti li elenca',
    budgetHint: '[claude|codex] [entro|pieno|una-volta]',
    savvyTester: 'Dice quando un compito ha un tester: auto dove il piano lo indica, off mai, always su ogni compito che cambia qualcosa; senza parola dice com\'è ora',
    testerHint: '[auto|off|always]',
    testerIs: {
      auto: 'Tester: auto. Lo hanno i compiti indicati dal piano.',
      off: 'Tester: off. Nessun compito ne ha uno.',
      always: 'Tester: always. Al piano se ne chiede uno per ogni compito che cambia qualcosa.',
    } satisfies Record<TesterMode, string>,
    testerUsage: 'Uso: /savvy-tester <auto|off|always>',
    themeNote: (theme: string, id: string) => `savvy-progress: il tema ora è ${theme} (\`${id}\`); la chat di savvy-flow lo segue dal prossimo messaggio.`,
    ignoredFlow: 'ignorato: solo la sessione principale riporta il flusso',
    ignoredEntry: 'entry ignorata: il suo id deve essere come BKLG-012',
    movedTasks: (tasks: MovedTask[]) => `spostati in questo giro con le loro esecuzioni: ${tasks.map(t => `"${t.title}" (dal giro ${t.number}${t.name ? `, ${t.name}` : ''})`).join(', ')}`,
    roundFull: (number: number, accepted: number) => `Il giro ${number} era pieno (${accepted} accettati). Il giro ${number + 1} ora contiene i compiti aperti.`,
    ignoredSteps: 'ignorato: solo i sottoagenti riportano i passi',
    noRow: (agentId: string) => `ignorato: nessuna riga del pannello per l'agente ${agentId}`,
    closeCount: (done: number, total: number) =>
      `Il tuo contatore dei passi nel pannello agenti segna ancora ${done}/${total}. Prima di fermarti, chiama una volta mcp__savvy-progress__step con done: ${total} e skipped uguale ai passi pianificati che non hai fatto (omettilo se non ce ne sono). ` +
      "Poi chiudi ripetendo il tuo resoconto finale, completo e invariato: l'orchestratore riceve il tuo ultimo messaggio.",
    checkRefusal: (check: string) => `Esegui esattamente \`${check}\` in primo piano dopo la tua ultima modifica, poi chiama di nuovo SubagentHandback. Se non riesce, spiega perché nel resoconto; dopo due rifiuti viene consegnato come non verificato.`,
    checkOwed: (check: string) => `Esegui esattamente \`${check}\` in primo piano dopo la tua ultima modifica, poi chiudi ripetendo il resoconto finale, completo. Se non riesce, spiega perché nel resoconto.`,
    checkPassed: (check: string, time: string) => `Controllo superato alle ${time}: ${check}`,
    checkUnseen: 'Esito del controllo non visto (eseguito in background)',
    checkMissing: 'Controllo NON verificato',
    checkNotStarted: (check: string, reason: string) => `Controllo non partito: \`${check}\` (${reason}). Il comando va corretto dall'orchestratore`,
    checkReturns: (count: number) => `rimandato ${count} volte`,
    ignoredDecision: "ignorato: solo la sessione principale registra la decisione dell'utente",
    badFamily: 'family deve essere claude o codex',
    badAnswer: "answer deve riportare le parole dell'utente",
    staleAnswer: "Non registrato: quelle parole non sono una risposta al blocco appena avvenuto (l'utente le ha dette prima, o mai). Chiedi ora all'utente, e riporta la sua risposta.",
    badModel: 'model ed effort devono essere stringhe',
    badStatus: 'codexStatus deve essere un nome di file sicuro',
    badTier: 'tier deve essere fable o astra, coerente con la famiglia se indicata',
    badUses: 'uses deve essere 1, un intero positivo o "session"',
    topDecided: (tier: string, uses: string) => `ok: ${tier} consentito per ${uses}`,
    topUsesOne: '1 avvio', topUsesMany: (n: number) => `${n} avvii`, topUsesSession: 'la sessione',
    topGate: (t: TopGateText) =>
      `Blocco del livello massimo: savvy-${t.tier} (${t.name}) è solo per i PIANI (scrivere un piano o un documento di decisioni di progetto), e ogni ${t.action} vuole il sì esplicito dell'utente, qualunque cosa dica il budget. ` +
      `${t.spent ? 'Il sì registrato per lui è esaurito. ' : ''}Chiedi all'utente in chat; se dice sì, registra le sue parole con lo strumento decide (tier ${t.key}, uses 1, o "session" se ne ha autorizzati di più). ` +
      `Per tutto ciò che non è un piano, proponi ${t.alternative}.`,
    planGate: (description: string, title: string) =>
      `Blocco del piano: '${description}' non è un compito del piano attuale '${title}'. Aggiorna prima il piano: chiama progress con il nuovo titolo, i compiti e il totale (il nuovo piano sostituisce il vecchio), poi avvia con description = il titolo del compito.`,
    fitGate: (description: string, tier: string) =>
      `Blocco di idoneità: '${description}' è una procedura pronta da eseguire con uno strumento collegato, lavoro di savvy-tools (savvy-flow, "Connected tools"), non di savvy-${tier}. Nessun worker avviato. ` +
      `Rilancialo come savvy-tools con la stessa description e la sua ricetta (tier tools nel piano); giudicare ciò che riporta resta a te. ` +
      `Se serve davvero savvy-${tier} (una diagnosi, una ricetta nuova o rotta, codice delicato), rilancialo con una riga a sé nel prompt: why-not-tools: <motivo>`,
    routingCard: [
      'instradamento: prima di ogni avvio rivedi con questa scheda il livello del compito, soprattutto dopo una compattazione o una ripresa.',
      '- Tools (o Codex Luna/Terra, se Codex ha lo strumento): una cattura, un export o un controllo pronti, con uno strumento collegato.',
      '- Light: modifiche meccaniche, build, test. Medium: lavoro ordinario in pochi file.',
      '- Careful: approccio chiaro, esecuzione delicata. Heavy: lavoro sconosciuto o confuso, causa non chiara, ricetta nuova o rotta.',
      "- Fable: solo piani, col sì dell'utente.",
      "- Codex: Luna = Light, Terra = Medium, Sol = Careful-Heavy; in equilibrio: per margine.",
      '- Tu: il design, il giudizio sulle immagini, la revisione finale.',
    ].join('\n'),
    gate: (g: GateText) =>
      `Blocco del budget: ${g.family} chiede una decisione con la politica entro — ${g.facts.map(f => `${f.window === '5h' ? '5h' : 'settimana'} ${f.used}% → ${f.projected}% all'azzeramento ${f.resetsAt}${f.exhaustsAt ? `, si esaurisce ${f.exhaustsAt}` : ''}`).join('; ')}. ` +
      `Chiedi all'utente prima di avviare savvy-${g.tier}${g.share.length ? ` (finora un'esecuzione ${g.tier} ≈ ${g.share.map(x => `${x.percent}% di ${x.window === 'fiveHour' ? '5h' : 'settimana'}`).join(', ')})` : ''}. ` +
      `Se dice sì, registralo con lo strumento decide (famiglia ${g.key}, con le sue parole), oppure scrive /savvy-budget ${g.key} una-volta; ` +
      `vale fino al prossimo azzeramento. Altrimenti usa un livello più economico o l'altra famiglia, o attendi l'azzeramento.`,
  },
} as const

// A task with runs, and the round it left.
type MovedTask = { title: string; number: number; name?: string }

// What the gate's refusal says, before it is put in words.
type TopGateText = { tier: string; key: string; name: string; action: string; spent: boolean; alternative: string }
type GateText = {
  family: string
  key: PlanFamily
  tier: string
  facts: { window: string; used: number; projected: number; resetsAt: string; exhaustsAt: string | null }[]
  share: { window: PlanWindowKey; percent: number }[]
}

// Module scope is fine here: session.start sets it again on every (re)load.
let lang: Lang = 'en'
const tr = () => STRINGS[lang]
// The option as last set or picked: `auto` or a language. Module scope as above.
let langOption = 'auto'

const isLang = (v: unknown): v is Lang => LANGS.some(l => l === v)

const isItalian = (v: unknown): boolean => typeof v === 'string' && /^(it\b|it[_-]|italian|italiano)/i.test(v.trim())

async function detectLang($: EngineInterface, option: unknown): Promise<Lang> {
  if (isLang(option)) return option
  try {
    const settings = (await $.settings.read()) as Record<string, unknown>
    if (typeof settings.language === 'string' && settings.language.trim()) return isItalian(settings.language) ? 'it' : 'en'
  } catch {
    // No settings: fall through to the locale.
  }
  const locale = (await $.env.get('LC_ALL')) || (await $.env.get('LC_MESSAGES')) || (await $.env.get('LANG'))
  return isItalian(locale) ? 'it' : 'en'
}

// ---------------------------------------------------------------------------
// Theme: the `theme` option, or the calendar's (`themes.ts`). The option is
// picked in `/config`, with `/savvy-theme` or in the panel's picker; its value
// lives in the `theme` atom too, so a pick redraws the bar and the panel at once.

const OPTION = 'savvy-progress.theme'

// Module scope is fine here: every drawing sets it from the atom first.
let theme: Theme = 'classic'

async function applyTheme($: EngineInterface): Promise<void> {
  theme = themeOf(await read($, picked), await $.clock.now())
}

// The command's names: a theme's own, `auto`, or its Italian name (the calendar's
// holidays are Italian), with any case, spaces or accents.
const ALIASES: Record<string, string> = {
  classico: 'classic',
  capodanno: 'new-year',
  epifania: 'befana',
  'saldi-invernali': 'winter-sales',
  'san-valentino': 'valentine',
  carnevale: 'carnival',
  'festa-della-donna': 'womens-day',
  'festa-del-papa': 'fathers-day',
  'vacanze-pasquali': 'easter-holidays',
  pasqua: 'easter',
  pasquetta: 'easter',
  liberazione: 'liberation',
  'festa-dei-lavoratori': 'labour-day',
  'primo-maggio': 'labour-day',
  'festa-della-mamma': 'mothers-day',
  'festa-della-repubblica': 'republic-day',
  'vacanze-estive': 'summer-holidays',
  'saldi-estivi': 'summer-sales',
  'rientro-a-scuola': 'back-to-school',
  ognissanti: 'all-saints',
  defunti: 'all-souls',
  'commemorazione-dei-defunti': 'all-souls',
  immacolata: 'immaculate',
  'periodo-natalizio': 'christmas',
  vigilia: 'christmas-eve',
  'vigilia-di-natale': 'christmas-eve',
  natale: 'christmas-day',
  'santo-stefano': 'st-stephen',
  'san-silvestro': 'new-years-eve',
  primavera: 'spring',
  estate: 'summer',
  autunno: 'autumn',
  inverno: 'winter',
}

export const themeNamed = (name: string): string | undefined => {
  const key = name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f']/g, '')
    .replace(/[\s_]+/g, '-')
  if (key === 'auto') return 'auto'
  return THEMES.find(t => t === key) ?? ALIASES[key]
}

// A theme as the picker and `/savvy-theme` name it, in the panel's language.
const themeLabel = (t: Theme): string => (lang === 'it' ? THEME_LABEL_IT[t] : THEME_LABEL[t])

const describeTheme = (value: string, ms: number, labelOf: (t: Theme) => string = themeLabel): string =>
  value === 'auto' ? `auto (${labelOf(themeOn(ms))})` : labelOf(themeOf(value, ms))

// A language picked in the panel: it speaks it from the next drawing, and the option
// keeps it across sessions (its change reloads the plugin, which reads it again).
async function pickLanguage($: EngineInterface, value: string): Promise<void> {
  langOption = value === 'auto' || isLang(value) ? value : 'auto'
  lang = await detectLang($, langOption)
  $.ui.invalidate('ui.render')
}

async function saveLanguage($: EngineInterface, value: string): Promise<void> {
  // Not kept: the pick still holds until the next load.
  await $.config.set({ key: LANG_OPTION, value }).catch(() => undefined)
}

// One pick, from wherever it came: the atom redraws the bar and the panel; the
// option keeps it across sessions (savvy-flow's chat reads it there). A pick
// the model did not see happen (the picker, `/config`) is told to it in one line.
async function pickTheme($: EngineInterface, value: string, isSeen: boolean): Promise<void> {
  await remounted($)
  await update($, picked, () => value)
  // The atom's readers redraw on the write; the bar and the panel also read the
  // calendar, so ask for both again rather than lean on what they read.
  $.ui.invalidate('ui.render')
  if (isSeen) return
  // Told to the model in the panel's language, with the theme named as that language names it.
  const text = tr().themeNote(describeTheme(value, await $.clock.now()), value)
  await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } }).catch(() => undefined)
}

// The options this plugin is saving a pick of its own for: the `config.set` hook of each leaves that save alone.
const saving = new Set<string>()

async function savePick($: EngineInterface, key: string, value: string): Promise<string | undefined> {
  saving.add(key)
  try {
    const { deny } = await $.config.set({ key, value })
    return deny
  } catch (err) {
    return err instanceof Error ? err.message : String(err)
  } finally {
    saving.delete(key)
  }
}

// Which tasks get a tester: the `tester` option as last set or picked. Module scope is fine: session.start reads it on every (re)load.
const TESTER_OPTION = 'savvy-progress.tester'
let testerMode: TesterMode = 'auto'

// The panel's view: the `view` option, whose value lives in its atom too, as the theme's does.
const VIEW_OPTION = 'savvy-progress.view'

const viewOf = (value: unknown): PanelView => (value === 'circuit' ? 'circuit' : 'list')

// The circuit comes back on the screen, or in another theme: the trips it already showed do not start again. Kept in the
// state, since the save of a pick reloads the plugin.
async function remounted($: EngineInterface): Promise<void> {
  const at = await $.clock.now()
  await update($, remountedAt, () => at)
}

async function openInPane($: EngineInterface, what: Opened, watcher: BacklogWatcher): Promise<void> {
  watcher.cancel()
  await update($, opened, () => what)
  await showPanel($, true)
  if (what.kind === 'gantt') lookBacklog($, watcher, true)
}

// Back to where the press was. `inPlace`: what the panel shows instead of what is open, whose run is gone.
async function goBack($: EngineInterface, watcher: BacklogWatcher, inPlace?: Opened): Promise<void> {
  const back = backFrom(inPlace ?? await read($, opened))
  if (back) return openInPane($, back, watcher)
  watcher.cancel()
  await remounted($)
  await update($, opened, () => null)
  await showPanel($, true)
}

async function openedData($: EngineInterface, what: Opened, rows: AgentRun[]): Promise<OpenedData> {
  const tasks = await readTasks($)
  const finished = rows.flatMap(a => (!a.testOf && a.status === 'done' && a.endedAt !== undefined
    ? [{ title: norm(a.description), tier: tierOf(a.type), ms: Math.max(0, a.endedAt - a.startedAt), endedAt: a.endedAt, size: sizeOf(tasks, a.description) }] : []))
  const trail = what.kind === 'worker' ? (await read($, trails))[what.worker] : undefined
  // The last reading, also for a card: only the Gantt has the register looked at again.
  const backlog = await read($, entryPanel)
  const overview = what.kind === 'gantt' && !backlog && !(await read($, entryLog))?.current ? (await read($, overviewPanel))?.snapshot : null
  return { ...(trail ? { trail } : {}), ...(backlog ? { entry: boardOfEntry(backlog) } : {}), ...(overview ? { overview } : {}),
    ...flowDurations(await read($, runs), (await read($, recordedRuns)).tasks, finished) }
}

// The agents panel draws `shown`, a copy of the live values the tick refreshes once
// a second, never the live values themselves: every redraw sent the theme picker's
// open list back to where it started, so while the picker has the focus the copy
// waits, and nothing the panel reads changes.
// The hold lasts as long as the focus, which stays on the picker however often its
// list is opened again, and is gone only when the focus moves on (Esc, a click
// elsewhere): PICK_HOLD_MS only guards against a focus that never comes back. It
// lives in `picking`, which no drawing reads, so writing it redraws nothing, and
// it outlives the reload a pick causes (the option's change restarts the plugin).
const PICK_HOLD_MS = 5 * 60_000

// What a dollar takes of each plan, for the panel; no field while nothing is measured.
const ratesShown = (kept: KeptRates, at: number): Pick<PaneView, 'rates'> => {
  const rates = ratesOf(kept, at)
  return Object.keys(rates).length ? { rates } : {}
}

// Savvy flow is on and no flow is open; ✕ on the bar of an open one does not close it.
async function isBetweenFlows($: EngineInterface): Promise<boolean> {
  const f = await read($, flow)
  return !isWorkOpen(f) && !(await read($, putAway)) && isStanding(await read($, standing), f)
}
const standingShown = async ($: EngineInterface): Promise<Pick<PaneView, 'isStanding'>> => (await isBetweenFlows($) ? { isStanding: true } : {})

async function showPanel($: EngineInterface, isForced = false, isCurrent: () => boolean = () => true): Promise<void> {
  const since = await read($, picking)
  if (!isForced && since && (await $.clock.now()) - since < PICK_HOLD_MS) return
  const { cacheReadAt: _, statusMtimes: __, claudeCacheReadAt: ___, ...usage } = await read($, usageReadings)
  const rows = { agents: await read($, agents), past: await read($, past) }
  const what = await read($, opened)
  const view: PaneView = { flow: await read($, flow), ...await standingShown($), ...rows, plan: await read($, lastPlan), course: await read($, course), rulings: await read($, rulings), lead: await read($, leadModel), now: hasPlans(usage) ? await $.clock.now() : await read($, now), models: shownModels(await read($, models)), usage,
    ...ratesShown(await read($, planRates), await $.clock.now()),
    ...(what ? { opened: { what, data: await openedData($, what, [...rows.past, ...rows.agents]) } } : {}) }
  const last = await read($, shown)
  if (JSON.stringify(last) !== JSON.stringify(view)) await update($, shown, current => isCurrent() ? view : current)
}

const dressOf = (): Dress | undefined => (theme === 'classic' ? undefined : DRESSES[theme])

const accent = (): string => dressOf()?.accent ?? ACCENT

const blank = (): Flow => ({
  title: UNNAMED_FLOW,
  total: 0,
  done: 0,
  running: 0,
  phase: 'plan',
  isFinished: false,
  tasks: [],
})

const isNewFlow = (prev: Flow | null, input: ProgressInput): boolean =>
  !prev || prev.isFinished || (input.title !== undefined && input.title.trim() !== prev.title)

const oneOf = (allowed: readonly string[], value: unknown): string | undefined => {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return allowed.includes(v) ? v : undefined
}

const cleanTasks = (tasks: ProgressInput['tasks']): PlannedTask[] | undefined =>
  tasks
    ?.filter(t => t.title?.trim())
    .map(t => {
      const effort = oneOf(EFFORTS, t.effort)
      const model = oneOf(MODELS, t.model)
      const agent = typeof t.agent === 'string' ? t.agent.trim() : ''
      const check = typeof t.check === 'string' ? t.check.trim() : ''
      const tester = typeof t.tester === 'string' ? t.tester.trim() : ''
      const size = sizeFrom(t.size)
      return {
        title: (t.title ?? '').trim(),
        tier: (t.tier ?? '').replace(/^savvy-/, '').trim().toLowerCase(),
        after: (t.after ?? []).filter(n => Number.isInteger(n) && n > 0),
        // A task that declares none keeps the shape it always had.
        ...(effort ? { effort } : {}),
        ...(model ? { model } : {}),
        ...(agent ? { agent } : {}),
        ...(check ? { check } : {}),
        ...(tester ? { tester } : {}),
        ...(size ? { size } : {}),
        ...(t.asks === true ? { asks: true } : {}),
      }
    })

const merge = (prev: Flow | null, input: ProgressInput, opensRound: boolean): Flow => {
  // A new title means a new flow: never carry counters over from an earlier one.
  const base = isNewFlow(prev, input) || !prev ? blank() : { ...blank(), ...prev }
  const tasks = cleanTasks(input.tasks) ?? base.tasks
  const accepted = Math.max(0, Math.round(input.done ?? base.done))
  // A round's call holds its own tasks alone: the ones accepted before it are still in the flow's count.
  const planned = input.tasks ? tasks.length + (opensRound && tasks.length ? accepted : 0) : base.total
  const total = Math.max(0, Math.round(input.total ?? planned))
  const done = Math.min(total || Infinity, accepted)
  const phase = input.phase && PHASES.includes(input.phase) ? input.phase : base.phase
  return {
    ...base,
    title: input.title?.trim() || base.title,
    total,
    done,
    phase: input.finished ? 'close' : phase,
    isFinished: input.finished === true,
    tasks,
  }
}

// The bar says what the agents panel says: `active` is every run the panel lists
// as running, of any type (a reviewer, a verifier, Explore), not only the plan's
// workers that `f.running` counts for the faint layer. The accepted tasks stay
// `done/total`, the orchestrator's own count; what runs is told beside them.
const runningOf = (list: AgentRun[]): number => list.filter(a => a.status === 'running').length

const label = (f: Flow, active = 0): string => {
  const s = tr()
  if (f.isFinished) return s.done
  if (f.phase === 'plan') return s.plan
  if (f.phase === 'design') return s.design
  const busy = Math.max(active, f.running)
  const count = f.total ? `${f.done}/${f.total}${busy ? ` · ${busy} ${s.busy}` : ''}` : `${busy} ${s.busy}`
  return `${f.phase === 'review' ? s.review : s.tasks} ${count}`
}

// Every task accepted is 100% only once nothing runs: a review still under way
// keeps the bar, and its percent, short of the end.
const RUNNING_CAP = 0.99

const ratio = (f: Flow, active = 0): number => {
  if (f.isFinished) return 1
  const accepted = f.total ? f.done / f.total : 0
  return Math.max(active, f.running) ? Math.min(accepted, RUNNING_CAP) : accepted
}

// Deterministic noise so the dither does not shimmer between redraws.
const noise = (x: number, y: number): number => {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
  return s - Math.floor(s)
}

// The whole row is one SVG: the desktop wraps sibling elements onto new lines,
// so title, bar, percent and the crab live in one drawing; only the count and
// the dismiss are Buttons beside it.
const H = 22
const BAR_H = 16
const CRAB_W = 26
const CELL = 3

const clip = (s: string, max: number): string => (s.length > max ? s.slice(0, Math.max(1, max - 1)) + '…' : s)

// About 8 CSS px per reported column: the width the row is drawn at. The
// guess can run wider than the slot, so the Svg takes no size of its own:
// its box shrinks to what the count and the dismiss leave, and the drawing
// scales down to it by its viewBox.
const barWidth = (columns: number): number => Math.max(180, Math.min(1600, (columns || 100) * 8 - 96))

const rowSvg = (f: Flow, W: number, active: number): string => {
  // The title takes what it needs, up to 40% of the row; the bar takes the rest.
  const title = fitText(f.title, 13, Math.max(60, W * 0.4))
  const BAR_X = Math.round(16 + textWidth(title, 13) + 12)
  const BAR_W = Math.max(60, W - BAR_X - 46 - CRAB_W)
  const color = f.isFinished ? DONE : accent()
  const sparkle = f.isFinished ? undefined : dressOf()?.sparkle
  const y0 = (H - BAR_H) / 2
  const fillW = Math.round(BAR_W * ratio(f, active))
  const runW = f.total ? Math.round((BAR_W * Math.min(f.total, f.done + f.running)) / f.total) : 0
  const dots: string[] = []

  // Dithered fill: sparse at the start, dense toward the head.
  const cols = Math.floor(fillW / CELL)
  const rows = Math.floor(BAR_H / CELL)
  for (let c = 0; c < cols; c++) {
    const density = 0.35 + 0.6 * Math.pow(c / Math.max(1, cols), 1.2)
    for (let r = 0; r < rows; r++) {
      if (noise(c, r) < density) dots.push(`<rect class="t${Math.floor(noise(r, c) * 4)}" x="${c * CELL + 1}" y="${r * CELL + 1}" width="2" height="2"/>`)
    }
  }
  // Handed to workers, not yet accepted: a faint second layer.
  const faint: string[] = []
  for (let c = cols; c < Math.floor(runW / CELL); c++) {
    for (let r = 0; r < rows; r++) {
      if (noise(c + 7, r + 3) < 0.2) faint.push(`<rect class="t${Math.floor(noise(r + 5, c) * 4)}" x="${c * CELL + 1}" y="${r * CELL + 1}" width="1.7" height="1.7"/>`)
    }
  }

  const ticks: string[] = []
  for (let i = 1; i < f.total; i++) {
    const x = Math.round((BAR_W * i) / f.total)
    if (x > fillW + 4) ticks.push(`<rect x="${x}" y="${BAR_H / 2 - 4}" width="1.5" height="8" rx="0.75"/>`)
  }

  const text = label(f, active)
  const pillW = Math.round(18 + text.length * 6.6)
  const pillX = Math.max(0, Math.min(BAR_W - pillW, fillW - pillW))
  const percent = `${Math.round(ratio(f, active) * 100)}%`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<style>
.t{fill:#1f1f1f}.m{fill:#8a8a8a}.k{fill:#e4e4e2}.tk{fill:#b4b4b0}
@media (prefers-color-scheme: dark){.t{fill:#ececec}.m{fill:#9a9a9a}.k{fill:#2c2c2c}.tk{fill:#5a5a5a}}
/* Pixels twinkle in four out-of-phase groups; a finished bar settles to a slow glow. */
.t0,.t1,.t2,.t3{animation:tw ${f.isFinished ? 3.2 : 2.2}s ease-in-out infinite}
.t1{animation-duration:${f.isFinished ? 3.8 : 2.8}s;animation-delay:-.7s}.t2{animation-duration:${f.isFinished ? 4.4 : 1.9}s;animation-delay:-1.3s}.t3{animation-duration:${f.isFinished ? 3.5 : 3.3}s;animation-delay:-.4s}
@keyframes tw{0%,100%{opacity:1}50%{opacity:${f.isFinished ? 0.8 : 0.3}}}
@media (prefers-reduced-motion: reduce){.t0,.t1,.t2,.t3{animation:none}}
${sparkle ? `.dusk .t1{fill:${sparkle[0]}}.dusk .t3{fill:${sparkle[1]}}` : ''}
</style>
<defs><clipPath id="c"><rect x="0" y="0" width="${BAR_W}" height="${BAR_H}" rx="${BAR_H / 2}"/></clipPath></defs>
<circle cx="5" cy="${H / 2}" r="4" fill="${color}"/>
<text class="t" x="16" y="${H / 2 + 4.5}" font-family="${FONT}" font-size="13" font-weight="500">${xml(title)}</text>
<g transform="translate(${BAR_X},${y0})">
<rect class="k" width="${BAR_W}" height="${BAR_H}" rx="${BAR_H / 2}"/>
<g clip-path="url(#c)">
<g fill="${color}"${sparkle ? ' class="dusk"' : ''}>${dots.join('')}</g>
<g fill="${color}" opacity="0.45">${faint.join('')}</g>
<g class="tk">${ticks.join('')}</g>
</g>
<rect x="${pillX}" width="${pillW}" height="${BAR_H}" rx="${BAR_H / 2}" fill="${color}"/>
<text x="${pillX + pillW / 2}" y="${BAR_H / 2 + 4}" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="600" fill="#ffffff">${xml(text)}</text>
</g>
<text class="m" x="${W - CRAB_W - 6}" y="${H / 2 + 4.5}" text-anchor="end" font-family="${FONT}" font-size="12.5" font-variant-numeric="tabular-nums">${percent}</text>
${crabCss()}${crab(W - CRAB_W + 1, 0, 'other', false, active > 0, 0.8)}
</svg>`
}

// Savvy flow on with no flow open: a line of words, as quiet as the percent of the bar it takes the place of.
const STANDING_SIZE = 12.5
const standingRowSvg = (line: string, W: number): string => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<style>.m{fill:#8a8a8a}@media (prefers-color-scheme: dark){.m{fill:#9a9a9a}}</style>
<text class="m" x="0" y="${H / 2 + 4.5}" font-family="${FONT}" font-size="${STANDING_SIZE}">${xml(fitText(line, STANDING_SIZE, W))}</text>
</svg>`

const barText = (f: Flow, width: number, active: number): string => {
  const filled = Math.round(width * ratio(f, active))
  return '█'.repeat(filled) + '░'.repeat(Math.max(0, width - filled))
}

// ---------------------------------------------------------------------------
// Agents panel: every subagent of the session, plus the tasks the flow planned.

const TIER_COLOR: Record<string, string> = {
  fable: '#7F77DD',
  heavy: '#D85A30',
  careful: '#BA7517',
  medium: '#378ADD',
  light: '#1D9E75',
  tools: '#C46686',
  // The panel's own, on Medium's model and effort: a run of it is never a task of the plan.
  [TESTER_FIGURE]: TEST_TAG_COLORS.trying,
  // The Codex relays, one per intensity: moon, earth, sun, star.
  'codex-luna': '#8FA3BF',
  'codex-terra': '#6E9B4A',
  'codex-sol': '#E0A526',
  'codex-astra': '#9B7BE0',
  other: '#888780',
}

// What each savvy tier runs on, for planned tasks that have no run yet.
const colorOf = (tier: string): string => TIER_COLOR[tier] ?? '#888780'

const TIER_MODEL: Record<string, string> = {
  fable: 'Fable · high',
  heavy: 'Opus · xhigh',
  careful: 'Opus · high',
  medium: 'Sonnet · medium',
  light: 'Sonnet · low',
  tools: 'Sonnet · medium',
  'codex-luna': 'Codex · Luna',
  'codex-terra': 'Codex · Terra',
  'codex-sol': 'Codex · Sol',
  'codex-astra': 'Codex · Astra',
}

// A Claude tier with no costume of its own wears that of the tier on its model and effort, in its own color.
const CLAUDE_WEARS: Record<string, string> = { tools: 'medium' }

// A Codex figure wears the costume of a Claude tier, on its own body, with its badge.
const CODEX_WEARS: Record<string, string> = {
  'codex-astra': 'fable',
  'codex-sol': 'careful',
  'codex-terra': 'medium',
  'codex-luna': 'light',
}

const CODEX_EFFORT: Record<string, string> = { luna: 'low', terra: 'medium', sol: 'high', astra: 'high' }

export const codexModelName = (slug: string): string => {
  const m = /^gpt-(\d+(?:\.\d+)*?)-(luna|terra|sol|astra)$/.exec(slug)
  return m?.[2] ? `${m[2].charAt(0).toUpperCase()}${m[2].slice(1)} ${m[1]}` : slug
}

// The Claude tier whose costume a tier's figure wears (one of CLAUDE_WEARS, or a relay of either family), or undefined.
const wornBy = (tier: string): string | undefined => CLAUDE_WEARS[tier] ?? CODEX_WEARS[tier]

// Same rule as the relays: the lowest priority among visible models of the family.
export const codexModelsFrom = (cache: unknown): Record<string, string> => {
  const entries = (cache as { models?: unknown } | null)?.models
  if (!Array.isArray(entries)) return {}
  const best: Record<string, { slug: string; priority: number }> = {}
  for (const entry of entries) {
    if (!entry || typeof entry.slug !== 'string' || entry.visibility !== 'list' || typeof entry.priority !== 'number') continue
    const family = Object.keys(CODEX_EFFORT).find(f => entry.slug.endsWith(`-${f}`))
    if (family && (!best[family] || entry.priority < best[family].priority)) best[family] = entry
  }
  return Object.fromEntries(Object.entries(best).map(([family, entry]) => [family, entry.slug]))
}

// The hints as the panel draws them: when the cache was last read is no change to show, so it stays out of the copy
// and a re-read that finds the same models redraws nothing.
const shownModels = ({ cacheReadAt: _, ...hints }: ModelHints): ModelHints => hints

const codexModel = (tier: string, hints: ModelHints, declared?: string, effort?: string, withEffort = true): string => {
  const family = tier.replace(/^codex-/, '')
  const slug = declared || hints.codex[family]
  // With no cache and no declaration, keep today's bare intensity label.
  const label = slug ? codexModelName(slug) : family.charAt(0).toUpperCase() + family.slice(1)
  return `${label}${withEffort && (slug || effort) ? ` · ${effort || CODEX_EFFORT[family]}` : ''}`
}

// Cache attempts, including failures, are limited across ticks and module reloads.
async function refreshCodexModels($: EngineInterface): Promise<void> {
  const at = await $.clock.now()
  const hints = await read($, models)
  if (hints.cacheReadAt !== undefined && at - hints.cacheReadAt < 60_000) return
  await update($, models, prev => ({ ...prev, cacheReadAt: at }))
  let codex: Record<string, string> = {}
  try {
    const home = (await $.env.get('HOME')) || (await $.env.get('USERPROFILE'))
    if (home) codex = codexModelsFrom(JSON.parse(await $.fs.read(`${home.replace(/[\\/]+$/, '')}/.codex/models_cache.json`)))
  } catch {
    // An absent, unreadable or invalid cache leaves the bare intensity label.
  }
  await update($, models, prev => ({ ...prev, codex }))
}

// USD per million: input, output, cached input. Standard short-context estimates,
// verified 2026-11-12 against https://developers.openai.com/api/docs/models and
// https://developers.openai.com/api/docs/pricing (current family versions).
// Older/future versions use their family's current rates; unknown families have no price.
const GPT_PRICES: Record<string, [number, number, number]> = {
  luna: [0.1, 0.5, 0.01],
  terra: [1, 5, 0.05],
  sol: [2, 10, 0.1],
  astra: [10, 50, 1],
}

export const codexCostOf = (model: string, u: CodexTokens): number | undefined => {
  const price = GPT_PRICES[model.toLowerCase().split('-').pop() ?? '']
  if (!price) return undefined
  const [i, o, r] = price
  // Cached input is part of input; reasoning is already part of output.
  return ((u.input_tokens - u.cached_input_tokens) * i + u.cached_input_tokens * r + u.output_tokens * o) / 1e6
}

const nonnegative = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0

// The providers' rolling window lengths determine the start from the reset.
const PLAN_WINDOW_MINUTES: Readonly<Record<PlanWindowKey, number>> = { fiveHour: 300, week: 10080 }
const MINUTE_MS = 60_000
// Recent slopes smooth the short window over 30 minutes and the week over a whole day: people sleep, so a slope
// of working hours alone, run on through the nights to the weekly reset, projected a busy session at many times the limit.
const RECENT_SPAN_MS: Readonly<Record<PlanWindowKey, number>> = { fiveHour: 30 * MINUTE_MS, week: 24 * 60 * MINUTE_MS }
// Half a span is enough evidence for the short window; the week's slope needs nearly the whole day.
const RECENT_MIN_COVERAGE: Readonly<Record<PlanWindowKey, number>> = { fiveHour: 0.5, week: 0.9 }
const PROJECTION_MIN_ELAPSED_MS = 5 * MINUTE_MS
// The average pace never divides by less than an hour (short window) or a day (week): a window minutes old,
// as a window that starts at first use is, projected 3% of a week at 50 times the limit.
const PROJECTION_FLOOR_MS: Readonly<Record<PlanWindowKey, number>> = { fiveHour: 60 * MINUTE_MS, week: 24 * 60 * MINUTE_MS }
// One sample per minute for the short window, one per five minutes for the week: at most 31 and 289 samples.
const HISTORY_BUCKET_MS: Readonly<Record<PlanWindowKey, number>> = { fiveHour: MINUTE_MS, week: 5 * MINUTE_MS }
const historyMaxSamples = (key: PlanWindowKey): number => RECENT_SPAN_MS[key] / HISTORY_BUCKET_MS[key] + 1
// A reading older than this says what the provider said then, not now: it can be wrong both ways (other
// processes spent more, or the provider reset the window early), so it shows its age and decides no verdict.
export const READING_STALE_MS = 30 * MINUTE_MS
const PLAN_WINDOWS: readonly PlanWindowKey[] = ['fiveHour', 'week']
const PLAN_FAMILIES: readonly PlanFamily[] = ['claude', 'codex']
const BUDGET_RED = '#D0453F'
const BUDGET_AMBER = '#E0A526'
const PLAN_TEXT_SIZE = 11
// Same nine-pixel inset as the existing plan tiles, on both sides.
const PLAN_TEXT_INSET = 9

// A family the user never set is on pace; within is what a user stores to be asked.
const DEFAULT_POLICY: BudgetPolicy = 'pace'
const budgetPolicy = (usage: UsageReadings, family: PlanFamily): BudgetPolicy => usage.policies?.[family] ?? DEFAULT_POLICY

const recordWindow = (previous: WindowHistory | undefined, value: PlanWindow, key: PlanWindowKey, at: number): WindowHistory => {
  const last = previous?.samples.at(-1)
  const reset = previous?.resetsAt !== value.resetsAt || Boolean(last && value.percentUsed < last.percentUsed)
  const samples = (reset ? [] : previous?.samples ?? []).filter(sample => sample.at >= at - RECENT_SPAN_MS[key] && sample.at <= at)
  const sample = { at, percentUsed: value.percentUsed }
  const bucket = HISTORY_BUCKET_MS[key]
  const sameBucket = samples.length && Math.floor(samples[samples.length - 1]!.at / bucket) === Math.floor(at / bucket)
  return { resetsAt: value.resetsAt, samples: [...(sameBucket ? samples.slice(0, -1) : samples), sample].slice(-historyMaxSamples(key)) }
}

const READ_AT: Readonly<Record<PlanFamily, 'claudeReadAt' | 'codexReadAt'>> = {
  claude: 'claudeReadAt', codex: 'codexReadAt',
}

// Pure: all histories live in the existing usage atom, never module-level mutable state.
export const recordPlanUsage = (usage: UsageReadings, family: PlanFamily, plan: PlanUsage, at: number): UsageReadings => {
  const history: PlanHistory = {}
  for (const key of PLAN_WINDOWS) {
    const value = plan[key]
    if (value) history[key] = recordWindow(usage.history?.[family]?.[key], value, key, at)
  }
  return { ...usage, [family]: plan, [READ_AT[family]]: at,
    history: { ...usage.history, [family]: history } }
}

const recentPace = (history: WindowHistory | undefined, value: PlanWindow, key: PlanWindowKey, at: number): number | undefined => {
  if (history?.resetsAt !== value.resetsAt) return undefined
  const samples = history?.samples.filter(sample => sample.at >= at - RECENT_SPAN_MS[key] && sample.at <= at) ?? []
  const first = samples[0], last = samples.at(-1)
  if (!first || !last || last.at - first.at < RECENT_SPAN_MS[key] * RECENT_MIN_COVERAGE[key]) return undefined
  const slope = (last.percentUsed - first.percentUsed) / (last.at - first.at)
  return nonnegative(slope) ? slope : undefined
}

export const projectPlanWindow = (value: PlanWindow | undefined, key: PlanWindowKey, at: number, history?: WindowHistory): PlanProjection | undefined => {
  if (!value || !nonnegative(value.percentUsed) || value.percentUsed === 0 || !value.resetsAt) return undefined
  const resetAt = Date.parse(value.resetsAt)
  const elapsed = at - (resetAt - PLAN_WINDOW_MINUTES[key] * MINUTE_MS)
  if (!Number.isFinite(resetAt) || !Number.isFinite(at) || resetAt <= at || elapsed < PROJECTION_MIN_ELAPSED_MS) return undefined
  const recent = recentPace(history, value, key, at)
  const rate = recent ?? value.percentUsed / Math.max(elapsed, PROJECTION_FLOOR_MS[key])
  const projectedAtReset = value.percentUsed + rate * (resetAt - at)
  const fits = projectedAtReset <= 100
  // A window already exhausted reports now, including a recent plateau above 100%.
  const exhaustAt = value.percentUsed >= 100 ? at : rate > 0 ? at + (100 - value.percentUsed) / rate : undefined
  return { projectedAtReset, ...(exhaustAt !== undefined && exhaustAt < resetAt ? { exhaustsAt: new Date(exhaustAt).toISOString() } : {}),
    pace: recent === undefined ? 'average' : 'recent', fits }
}

// Under pace the orchestrator re-tiers by itself: over 100% it moves work first, a week under 90% near its reset has room.
const PACE_SPEND_BELOW = 90
const PACE_SPEND_WITHIN_MS = 2 * 1440 * MINUTE_MS
// The week is the scarce budget; a 5-hour cap is recoverable, since the flow resumes a stopped worker after the reset.
const PACE_ADVICE = {
  weekRetier: 'Weekly projection over 100%: first move ready tasks (no unmet dependency) to a family with headroom whose own windows stay at or under 100%; then cut a tier, shrink briefs, run fewer workers in parallel.',
  fiveHourResume: '5-hour projection over 100%: first move ready tasks (no unmet dependency) to a family with headroom whose own windows stay at or under 100%; otherwise proceed, and resume the stopped workers after the 5-hour reset (cap: resume).',
  fiveHourHold: '5-hour projection over 100%: first move ready tasks (no unmet dependency) to a family with headroom whose own windows stay at or under 100%; otherwise hold costly work until the 5-hour reset (cap: hold).',
  fiveHourUnset: '5-hour projection over 100%: first move ready tasks (no unmet dependency) to a family with headroom whose own windows stay at or under 100%; otherwise ask the user once how a 5-hour cap is handled (resume stopped workers after the reset, or hold costly work until it) and record their words with decide cap.',
  spend: 'Weekly projection under 90% with the reset under two days away: room to use more.',
} as const
const FIVE_HOUR_CAPS: readonly FiveHourCap[] = ['resume', 'hold']
const FIVE_HOUR_RETIER: Readonly<Record<FiveHourCap, string>> = { resume: PACE_ADVICE.fiveHourResume, hold: PACE_ADVICE.fiveHourHold }
// Each window's retier advice; only the 5-hour window reads the user's cap, and only it carries the cap.
const RETIER_ADVICE: Readonly<Record<PlanWindowKey, (cap: FiveHourCap | null) => string>> = {
  fiveHour: cap => cap ? FIVE_HOUR_RETIER[cap] : PACE_ADVICE.fiveHourUnset,
  week: () => PACE_ADVICE.weekRetier,
}
const CAPPED_WINDOWS: ReadonlySet<PlanWindowKey> = new Set<PlanWindowKey>(['fiveHour'])
const budgetCap = (usage: UsageReadings, family: PlanFamily): FiveHourCap | null => usage.caps?.[family] ?? null

const paceAdvice = (key: PlanWindowKey, verdict: WindowBudget['verdict'], cap: FiveHourCap | null): string | undefined =>
  verdict === 'retier' ? RETIER_ADVICE[key](cap) : verdict === 'spend' ? PACE_ADVICE.spend : undefined

const windowVerdict = (policy: BudgetPolicy, key: PlanWindowKey, value: PlanWindow, projection: PlanProjection | undefined, at: number): WindowBudget['verdict'] => {
  if (!projection) return 'ok'
  if (policy === 'pace') {
    if (!projection.fits) return 'retier'
    const left = Date.parse(value.resetsAt ?? '') - at
    return key === 'week' && projection.projectedAtReset < PACE_SPEND_BELOW && left > 0 && left < PACE_SPEND_WITHIN_MS ? 'spend' : 'ok'
  }
  return projection.fits ? 'ok' : policy === 'within' ? 'ask' : 'over'
}

// When the family's reading was observed: for Codex the source's own timestamp, never when this session read the file.
export const isStale = (readAt: number | undefined, at: number): boolean => readAt !== undefined && at - readAt > READING_STALE_MS

export const budgetSummary = (usage: UsageReadings, at: number): BudgetSummary => {
  const summary: BudgetSummary = { claude: {}, codex: {} }
  for (const family of PLAN_FAMILIES) {
    const policy = budgetPolicy(usage, family)
    const cap = budgetCap(usage, family)
    const readAt = usage[READ_AT[family]]
    const stale = isStale(readAt, at)
    for (const key of PLAN_WINDOWS) {
      const value = usage[family]?.[key]
      if (!value) continue
      // A stale reading projects nothing and so decides no verdict, unless it is already at its limit (within a window
      // usage only grows); a passed reset is a new window whose reset is unknown.
      const projection = stale && value.percentUsed < 100 ? undefined : projectPlanWindow(value, key, at, usage.history?.[family]?.[key])
      const verdict = windowVerdict(policy, key, value, projection, at)
      const advice = paceAdvice(key, verdict, cap)
      const reset = isReset(value, at)
      summary[family][key] = { used: reset ? 0 : value.percentUsed, resetsAt: reset ? null : value.resetsAt ?? null,
        projectedAtReset: projection?.projectedAtReset ?? null, exhaustsAt: projection?.exhaustsAt ?? null,
        pace: projection?.pace ?? null, policy, verdict,
        readAt: readAt === undefined || !Number.isFinite(readAt) ? null : new Date(readAt).toISOString(), stale,
        ...(advice ? { advice } : {}), ...(CAPPED_WINDOWS.has(key) ? { cap } : {}) }
    }
  }
  return summary
}

const CLAUDE_TIERS: readonly string[] = ['fable', 'heavy', 'careful', 'medium', 'light', 'tools']
const ALL_TIERS: readonly string[] = [...CLAUDE_TIERS, ...Object.keys(CODEX_WEARS)]
// The costly tiers each family's ask verdict holds back until the user decides.
const GATED_TIERS: Readonly<Record<string, PlanFamily>> = {
  fable: 'claude', heavy: 'claude', careful: 'claude', 'codex-sol': 'codex', 'codex-astra': 'codex',
}
const WINDOW_NAME: Readonly<Record<PlanWindowKey, string>> = { fiveHour: '5h', week: 'week' }

const soonestReset = (usage: UsageReadings, family: PlanFamily, at: number): string => {
  const resets = PLAN_WINDOWS.map(key => usage[family]?.[key]?.resetsAt)
    .filter((reset): reset is string => Boolean(reset) && Date.parse(reset!) > at)
    .sort((a, b) => Date.parse(a) - Date.parse(b))
  // One yes covers one short window at most, even when only the week's reset is known.
  const cap = at + PLAN_WINDOW_MINUTES.fiveHour * MINUTE_MS
  return resets[0] && Date.parse(resets[0]) <= cap ? resets[0] : new Date(cap).toISOString()
}

// The user's yes to costly work on a family despite its ask verdict, until the family's soonest reset.
export const decideBudget = (usage: UsageReadings, family: PlanFamily, at: number, by: 'user' | 'orchestrator', words?: string): UsageReadings => {
  const said = words?.trim()
  return { ...usage, decisions: { ...usage.decisions,
    [family]: { until: soonestReset(usage, family, at), at, by, ...(said ? { words: said } : {}) } } }
}

// Fable and Codex Astra are for plans only: each launch, and each resume, needs the user's recorded yes.
// `key` is the decide tool's name for the tier.
const TOP_TIERS: Readonly<Record<string, { family: PlanFamily; name: string; alternative: string; key: string }>> = {
  fable: { family: 'claude', name: 'Claude Fable', alternative: 'Heavy (Claude)', key: 'fable' },
  'codex-astra': { family: 'codex', name: 'Codex Astra', alternative: 'Sol (Codex)', key: 'astra' },
}
const TOP_TIER_NAMES: Readonly<Record<string, string>> = {
  fable: 'fable', astra: 'codex-astra', 'codex-astra': 'codex-astra',
}

// An Agent launch or a SendMessage resume of a top tier, refused unless a recorded yes still has uses left.
// The top tier a call or a worker is: its savvy type, or any type run on a Fable model (`model: "FABLE"`, a model id).
const topTierKey = (subagentType: string, model?: unknown): string | undefined => {
  if (isSavvy(subagentType) && tierOf(subagentType) in TOP_TIERS) return tierOf(subagentType)
  return typeof model === 'string' && /fable/i.test(model) ? 'fable' : undefined
}

export const topTierGate = (subagentType: string, usage: UsageReadings, resume = false, language: Lang = 'en', model?: unknown): string | undefined => {
  const tier = topTierKey(subagentType, model), top = tier ? TOP_TIERS[tier] : undefined
  if (!tier || !top) return undefined
  const permit = usage.topTiers?.[tier]
  if (permit && (permit.uses === 'session' || permit.uses > 0)) return undefined
  const it = language === 'it'
  return STRINGS[language].topGate({ tier, key: top.key, name: top.name,
    action: resume ? (it ? 'ripresa (SendMessage)' : 'resume (SendMessage)') : (it ? 'avvio' : 'launch'),
    spent: Boolean(permit), alternative: top.alternative })
}

// One launch or resume of a top tier used; a session permit stays, a counted one is left with one use fewer.
export const spendTopTier = (usage: UsageReadings, subagentType: string, model?: unknown): UsageReadings => {
  const tier = topTierKey(subagentType, model)
  const permit = tier ? usage.topTiers?.[tier] : undefined
  if (!tier) return usage
  if (!permit || permit.uses === 'session') return usage
  return { ...usage, topTiers: { ...usage.topTiers, [tier]: { ...permit, uses: permit.uses - 1 } } }
}

// The user's yes to a top tier: one launch by default, a number, or the whole session.
export const allowTopTier = (usage: UsageReadings, tier: string, at: number, words: string, uses: number | 'session' = 1): UsageReadings =>
  ({ ...usage, topTiers: { ...usage.topTiers, [tier]: { at, words: words.trim(), uses } } })

const decisionHolds = (usage: UsageReadings, family: PlanFamily, at: number): boolean => {
  const until = usage.decisions?.[family]?.until
  return Boolean(until && Date.parse(until) > at)
}

// An Agent call of a costly tier, refused while its family asks and the user has not decided; open otherwise.
export const budgetGate = (subagentType: string, usage: UsageReadings, past: Runs, at: number, language: Lang = 'en', kept: KeptRates = {}): string | undefined => {
  if (!isSavvy(subagentType)) return undefined
  const tier = tierOf(subagentType)
  const family = GATED_TIERS[tier]
  if (!family || decisionHolds(usage, family, at)) return undefined
  const windows = budgetSummary(usage, at)[family]
  const asking = PLAN_WINDOWS.filter(key => windows[key]?.verdict === 'ask')
  if (!asking.length) return undefined
  const facts = asking.map(key => {
    const w = windows[key]!
    return { window: WINDOW_NAME[key], used: Math.round(w.used), projected: Math.round(w.projectedAtReset ?? w.used),
      resetsAt: w.resetsAt ?? '', exhaustsAt: w.exhaustsAt }
  })
  const usd = tierRecord(tier, past[tier] ?? [])?.usd
  const rates = ratesOf(kept, at)[family]
  const share = PLAN_WINDOWS.flatMap(window => {
    const percent = windowShare(tier, usd, rates?.[window])
    return percent === undefined ? [] : [{ window, percent }]
  })
  return STRINGS[language].gate({ family: FAMILY_NAME[family], key: family, tier, facts, share })
}

// An Agent call of a savvy worker outside the current plan, refused: the panel matches runs to planned
// tasks by description = title, so a launch the plan does not name would leave the bar stale. Open when no
// plan is active (no tasks, or the flow finished), and for any non-savvy type (Explore, claude-code-guide).
export const planGate = (subagentType: string, description: unknown, plan: Flow | null | undefined, language: Lang = 'en'): string | undefined => {
  if (!isSavvy(subagentType) || !plan || plan.isFinished || !plan.tasks?.length) return undefined
  const asked = typeof description === 'string' ? description.trim() : ''
  if (plan.tasks.some(t => t.title === asked)) return undefined
  return STRINGS[language].planGate(asked, plan.title)
}

// The tiers a mechanical run through a connected tool is wasted on.
const FIT_TIERS: readonly string[] = ['fable', 'heavy', 'careful']

// An Agent call of a costly Claude tier whose brief reads as a ready procedure run through a connected tool, refused
// unless the prompt says why in a `why-not-tools:` line: that work is savvy-tools'. It holds no state: the line is
// what lets a brief through. Open on any missing text or error.
export const fitGate = (subagentType: unknown, description: unknown, prompt: unknown, language: Lang = 'en'): string | undefined => {
  try {
    if (typeof subagentType !== 'string' || typeof description !== 'string' || typeof prompt !== 'string') return undefined
    const tier = tierOf(subagentType)
    if (!FIT_TIERS.includes(tier) || !readsAsRecipe(description, prompt) || saysWhyNotTools(prompt)) return undefined
    return STRINGS[language].fitGate(description.trim(), tier)
  } catch {
    // A guard that cannot judge never holds work back.
    return undefined
  }
}

// The routing rules in short, for the orchestrator: a plan outlives a compaction or a resume with its tiers, while the
// skill that set them is gone from the context. None while no plan is open.
const routingCard = (plan: Flow | null | undefined): string | undefined =>
  plan && !plan.isFinished && plan.tasks?.length ? tr().routingCard : undefined

export const claudePlanUsage = (limits: SessionRateLimit[]): PlanUsage | undefined => {
  const window = (kind: string) => {
    const value = limits.find(l => l.kind === kind && nonnegative(l.percentUsed))
    return value ? { percentUsed: value.percentUsed, ...(value.resetsAt ? { resetsAt: value.resetsAt } : {}) } : undefined
  }
  const fiveHour = window('five_hour'), week = window('seven_day')
  return fiveHour || week ? { fiveHour, week } : undefined
}

const STATUS_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/
const STATUS_MAX_BYTES = 16 * 1024
// Bound session usage reads even during busy worker events.
const CLAUDE_USAGE_POLL_MS = 60_000
const STATUS_POLL_MS = 3000
const STATUS_STALE_MS = 15_000

// The writer publishes only bounded fields. The panel never opens a Codex rollout.
const codexLimitsFrom = (limits: { primary?: unknown; secondary?: unknown } | undefined): PlanUsage | undefined => {
  const window = (value: unknown, minutes: number) => {
    const w = value as { used_percent?: unknown; window_minutes?: unknown; resets_at?: unknown } | undefined
    return w?.window_minutes === minutes && nonnegative(w.used_percent) && nonnegative(w.resets_at) && Number.isFinite(new Date(w.resets_at * 1000).getTime())
      ? { percentUsed: w.used_percent, resetsAt: new Date(w.resets_at * 1000).toISOString() } : undefined
  }
  const fiveHour = window(limits?.primary, PLAN_WINDOW_MINUTES.fiveHour), week = window(limits?.secondary, PLAN_WINDOW_MINUTES.week)
  return fiveHour || week ? { fiveHour, week } : undefined
}

export const codexStatusFrom = (text: string): CodexStatus | undefined => {
  try {
    if (text.length > STATUS_MAX_BYTES) return undefined
    const value = JSON.parse(text)
    const u = value?.totalTokenUsage
    if (value?.version !== 1 || !['running', 'done', 'failed'].includes(value.state) ||
        !(value.sessionId === null || typeof value.sessionId === 'string' && value.sessionId.length <= 120) ||
        !(value.model === null || typeof value.model === 'string' && value.model.length <= 120) ||
        typeof value.action !== 'string' || [...value.action].length > 60 || !nonnegative(value.updatedAt) ||
        !u || ![u.input_tokens, u.cached_input_tokens, u.output_tokens].every(nonnegative) ||
        !(u.reasoning_output_tokens === null || nonnegative(u.reasoning_output_tokens)) ||
        u.cached_input_tokens > u.input_tokens) return undefined
    return { version: 1, sessionId: value.sessionId, model: value.model, state: value.state, action: value.action,
      totalTokenUsage: { input_tokens: u.input_tokens, cached_input_tokens: u.cached_input_tokens,
        output_tokens: u.output_tokens, reasoning_output_tokens: u.reasoning_output_tokens },
      rateLimits: codexLimitsFrom(value.rateLimits), updatedAt: value.updatedAt,
      ...(Array.isArray(value.actions) ? { actions: value.actions.flatMap((action: unknown) => relayActionFrom(action) ?? []) } : {}) }
  } catch { return undefined }
}

// A manual snapshot has no run state, session id or token counters.
export const codexPlanFrom = (text: string): { rateLimits: PlanUsage; updatedAt: number } | undefined => {
  try {
    if (text.length > STATUS_MAX_BYTES) return undefined
    const value = JSON.parse(text)
    if (!value || !nonnegative(value.updatedAt) ||
        !(value.model === null || typeof value.model === 'string' && value.model.length <= 120)) return undefined
    if ('version' in value) {
      const status = codexStatusFrom(text)
      return status?.rateLimits ? { rateLimits: status.rateLimits, updatedAt: status.updatedAt } : undefined
    }
    const rateLimits = codexLimitsFrom(value.rateLimits)
    return rateLimits ? { rateLimits, updatedAt: value.updatedAt } : undefined
  } catch { return undefined }
}

export const codexRun = (a: AgentRun, usage: UsageReadings, at: number): AgentRun => {
  if (!a.codexStatus) return a
  const status = usage.statuses[a.codexStatus]
  const relayStatus = a.relayStatus ?? a.status
  const relayEndedAt = a.relayEndedAt ?? a.endedAt
  const codexState = status?.state === 'running' && at - status.updatedAt > STATUS_STALE_MS ? undefined : status?.state
  const state = codexState === 'running' ? 'running' : relayStatus === 'running' ? 'running'
    : codexState === 'failed' ? 'failed' : relayStatus
  return { ...a, relayStatus, relayEndedAt, status: state, codexState,
    endedAt: state === 'running' ? undefined : relayEndedAt ?? at,
    ...(status?.action ? { stepNote: status.action } : {}) }
}

// A row relayed to Codex: its own state is the relay's, merged with the other model's.
const isRelayed = (a: AgentRun): boolean => Boolean(a.codexStatus)
const relayRun = (a: AgentRun, usage: UsageReadings, at: number): AgentRun =>
  a.codexStatus ? codexRun(a, usage, at) : a

async function syncRelayRuns($: EngineInterface): Promise<void> {
  const usage = await read($, usageReadings)
  const at = await $.clock.now()
  await update($, agents, list => withCodexSigns(list.map(a => relayRun(a, usage, at)), usage.statuses, at))
  await syncRunning($)
}

const STORE_TRIES = 4

async function showRates($: EngineInterface, kept: KeptRates): Promise<void> {
  // Read in one form, whatever the order the values were found in: only a value that changed is written, and redraws.
  const rates = keptRatesFrom(kept)
  if (JSON.stringify(await read($, planRates)) !== JSON.stringify(rates)) await update($, planRates, () => rates)
}

// The store read again, with the values just measured kept for every session where one is lower than what its window had.
async function syncStoredRates($: EngineInterface, found: readonly FoundRate[]): Promise<void> {
  try {
    const at = await $.clock.now()
    for (let attempt = 0; attempt < STORE_TRIES; attempt++) {
      const held = await $.store.get('planRates', { isVersioned: true })
      const stored = keptRatesFrom(held.value)
      const next = withFound(stored, found, at)
      if (next !== stored && !(await $.store.set('planRates', next, { ifVersion: held.version })).isSet) continue
      await showRates($, next)
      return
    }
  } catch { /* No store, or one that fails: a reading is worth more than what is kept of it. */ }
}

// One at a time, so that a slow read of the store never puts its older values over those of a later one.
// Module scope is fine: a reload reads the store afresh.
let ratesSynced: Promise<void> = Promise.resolve()
const syncRates = ($: EngineInterface, found: readonly FoundRate[] = []): Promise<void> =>
  (ratesSynced = ratesSynced.then(() => syncStoredRates($, found)))

async function refreshClaudeUsage($: EngineInterface, force = false): Promise<void> {
  const at = await $.clock.now()
  const previous = await read($, usageReadings)
  if (!force && previous.claudeCacheReadAt !== undefined && at - previous.claudeCacheReadAt < CLAUDE_USAGE_POLL_MS) return
  let claimed = false
  await update($, usageReadings, prev => {
    claimed = force || prev.claudeCacheReadAt === undefined || at - prev.claudeCacheReadAt >= CLAUDE_USAGE_POLL_MS
    return claimed ? { ...prev, claudeCacheReadAt: at } : prev
  })
  if (!claimed) return
  // Set on every run of the updater, which may run again on a conflict.
  let found: FoundRate[] = []
  try {
    const askedAt = await nextReadingAt($)
    const { rateLimits, cost } = await $.session.usage()
    const claude = claudePlanUsage(rateLimits)
    const reading = readingOf(cost, askedAt)
    if (claude || reading) await update($, usageReadings, prev => {
      found = []
      const spent = spentAfter(prev, reading, 0)
      if (!claude) return spent
      // A later total was counted while this one was read: beside this percent it would give too low a value.
      if (isOlder({ at: askedAt }, prev.ledger)) return recordPlanUsage(spent, 'claude', claude, at)
      const followed = followedClaude(prev.stretches?.claude, claude, spent.spentUsd?.claude ?? 0)
      found = followed.found
      return { ...recordPlanUsage(spent, 'claude', claude, at), stretches: { ...prev.stretches, claude: followed.stretches } }
    })
  } catch { /* Keep the last valid observation and its age. */ }
  // Whatever this session found, the others may have kept something since the last minute.
  await syncRates($, found)
}

// Ledger readings are told apart by when they were asked for, and two asked in one millisecond still have an order.
// Module scope is fine: after a reload the clock alone is ahead of every earlier reading.
let lastReadingAt = 0
async function nextReadingAt($: EngineInterface): Promise<number> {
  const at = await $.clock.now()
  return (lastReadingAt = Math.max(at, lastReadingAt + 1))
}

// An agent's total in the ledger, or undefined where there is none to read: its row then goes by the price list.
async function agentReading($: EngineInterface, agentId: string): Promise<LedgerReading | undefined> {
  try {
    const askedAt = await nextReadingAt($)
    return readingOf((await $.agent.list()).find(a => a.id === agentId)?.cost, askedAt)
  } catch { return undefined }
}

// The session's Claude spend brought up to now. `listed` is the list's price of the step just made, for a host with no ledger.
async function followSpend($: EngineInterface, listed: number): Promise<void> {
  let reading: LedgerReading | undefined
  try {
    const askedAt = await nextReadingAt($)
    reading = readingOf((await $.session.usage()).cost, askedAt)
  } catch { /* No ledger to read. */ }
  if (reading || listed > 0) await update($, usageReadings, prev => spentAfter(prev, reading, listed))
}

// What Codex did goes in its relay's trail; written only when a status file tells something new.
async function followRelays($: EngineInterface, statuses: UsageReadings['statuses']): Promise<void> {
  const rows = [...await read($, past), ...await read($, agents)].filter(a => a.codexStatus && !a.isCleared)
  const follow = (all: Record<string, Trail>): Record<string, Trail> => rows.reduce((seen, row) => {
    const worker = row.agentId ?? row.id
    const before = seen[worker] ?? EMPTY_TRAIL
    const names = new Set([...Object.keys(before.relayed ?? {}), row.codexStatus ?? ''])
    const after = [...names].reduce((trail, name) => (statuses[name] ? relayed(trail, name, statuses[name]) : trail), before)
    return after === before ? seen : { ...seen, [worker]: after }
  }, all)
  const current = await read($, trails)
  if (follow(current) !== current) await update($, trails, follow)
}

// The writer holds this lock beside its status file from before the first write until after the last, for which it reads the plan
// again. The state does not tell the last one: `done` can be written before that reading.
const STATUS_LOCK = '.json.lock'

// The relays' statuses that tell both the plan and a cost. `atWork`: those whose writer had not finished when they were read.
const codexReadings = (statuses: UsageReadings['statuses'], relays: ReadonlySet<string>, atWork: ReadonlySet<string>): CodexReading[] =>
  Object.entries(statuses).flatMap(([name, { model, rateLimits, totalTokenUsage }]) => {
    const usd = codexCostOf(model ?? '', totalTokenUsage)
    return relays.has(name) && rateLimits && usd !== undefined ? [{ name, plan: rateLimits, usd, isLast: !atWork.has(name) }] : []
  })

async function refreshCodexUsage($: EngineInterface, force = false): Promise<void> {
  const at = await $.clock.now()
  const previous = await read($, usageReadings)
  if (!force && previous.cacheReadAt !== undefined && at - previous.cacheReadAt < STATUS_POLL_MS) return
  await update($, usageReadings, prev => ({ ...prev, cacheReadAt: at }))
  const statuses: UsageReadings['statuses'] = {}, statusMtimes: Record<string, number> = {}
  let latest: { rateLimits: PlanUsage; updatedAt: number; source: { name: string; mtimeMs: number } } | undefined
  // Unknown while the directory cannot be read: the stretches then stay as they are.
  let relays: ReadonlySet<string> | undefined
  let atWork: ReadonlySet<string> = new Set()
  try {
    const home = (await $.env.get('HOME')) || (await $.env.get('USERPROFILE'))
    if (home) {
      const directory = `${home.replace(/[\\/]+$/, '')}/.codex/savvy-status`
      const listed = await $.fs.list(directory)
      // Looked for before the files are read: with no lock here, what is read below is the last status.
      atWork = new Set(listed.filter(f => f.name.endsWith(STATUS_LOCK)).map(f => f.name.slice(0, -STATUS_LOCK.length)))
      const files = listed.filter(f => f.kind === 'file' && !f.isLink &&
        f.name.endsWith('.json') && STATUS_NAME.test(f.name.slice(0, -5)) && f.size <= STATUS_MAX_BYTES)
        .sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name))
      const wanted = new Set([...(await read($, past)), ...(await read($, agents))].flatMap(a => [a.codexStatus, ...(a.codexBefore ?? [])]).filter((name): name is string => Boolean(name)))
      // The end of a relay's earlier session too, once the relay has declared the next one.
      for (const trail of Object.values(await read($, trails))) for (const name of Object.keys(trail.relayed ?? {})) wanted.add(name)
      relays = new Set(wanted)
      wanted.add('snapshot')
      for (const file of files) {
        const name = file.name.slice(0, -5)
        // Find the newest valid plan, even if newer files contain only run state.
        if (!wanted.has(name) && latest && file.mtimeMs <= latest.updatedAt) continue
        const cached = previous.statuses[name]
        let status = cached
        let plan = cached?.rateLimits ? { rateLimits: cached.rateLimits, updatedAt: cached.updatedAt } : undefined
        const savedSnapshot = name === 'snapshot' && previous.codex && previous.codexUpdatedAt !== undefined &&
          previous.codexSource?.name === name && previous.codexSource.mtimeMs === file.mtimeMs
        if (savedSnapshot) plan = { rateLimits: previous.codex!, updatedAt: previous.codexUpdatedAt! }
        // Running files refresh every three seconds; finished files only on a changed mtime.
        else if (!cached || cached.state === 'running' || previous.statusMtimes?.[name] !== file.mtimeMs) {
          try {
            const text = await $.fs.read(`${directory}/${file.name}`)
            status = codexStatusFrom(text)
            plan = codexPlanFrom(text)
          } catch { status = undefined; plan = undefined }
        }
        if (status) { statuses[name] = status; statusMtimes[name] = file.mtimeMs }
        if (plan && (!latest || plan.updatedAt > latest.updatedAt)) latest = { ...plan, source: { name, mtimeMs: file.mtimeMs } }
      }
    }
  } catch { /* Keep the panel's last plan reading across filesystem gaps. */ }
  // Set on every run of the updater, which may run again on a conflict.
  let found: FoundRate[] = []
  await update($, usageReadings, prev => {
    const followed = relays?.size ? followedCodex(prev.stretches?.codex, relays, codexReadings(statuses, relays, atWork)) : undefined
    found = followed?.found ?? []
    const refreshed = { ...prev, statuses, statusMtimes, ...(followed ? { stretches: { ...prev.stretches, codex: followed.stretches } } : {}) }
    return latest && (prev.codexUpdatedAt === undefined || latest.updatedAt > prev.codexUpdatedAt)
      ? { ...recordPlanUsage(refreshed, 'codex', latest.rateLimits, latest.updatedAt),
          codexReadAt: latest.updatedAt, codexUpdatedAt: latest.updatedAt, codexSource: latest.source } : refreshed
  })
  if (found.length) await syncRates($, found)
  try { await followRelays($, statuses) } catch { /* The relay's status remains usable if recording fails. */ }
  await syncRelayRuns($)
}

const hasPlan = (plan?: PlanUsage): boolean => Boolean(plan?.fiveHour || plan?.week)
const hasPlans = (usage: Pick<UsageReadings, 'claude' | 'codex'>): boolean =>
  hasPlan(usage.claude) || hasPlan(usage.codex)

// Keep the observed usage at the reset instant; it becomes expired strictly after it.
const isReset = (value: PlanUsage['fiveHour'], at: number): boolean => Boolean(value?.resetsAt && at > Date.parse(value.resetsAt))
const planAt = (plan: PlanUsage | undefined, at: number): PlanUsage | undefined => plan && Object.fromEntries(
  Object.entries(plan).map(([key, value]) => [key, isReset(value, at) ? { ...value, percentUsed: 0 } : value]))

export const planUsageText = (usage: Pick<UsageReadings, 'claude' | 'codex' | 'policies' | 'history'>, at = 0): string => {
  if (!hasPlans(usage)) return ''
  const budget = budgetSummary({ ...usage, statuses: {} }, at)
  // A family with no reading is left out, as its plan tile is.
  const family = (name: string, key: PlanFamily, plan?: PlanUsage) => hasPlan(plan)
    ? `${name}${Object.values(budget[key]).some(window => window.verdict === 'ask') ? '!' : ''} ${plan?.fiveHour?.percentUsed ?? '—'}/${plan?.week?.percentUsed ?? '—'}%` : ''
  return [family('Claude', 'claude', planAt(usage.claude, at)), family('Codex', 'codex', planAt(usage.codex, at))].filter(Boolean).join('  ')
}

type CodexUse = { session: string | null; tokens: number; cost: number | undefined }

// What a relay's row says of its Codex sessions, one after another: all that each has used so far. A session taken up
// again under a new status name is there once, as its fullest status has it.
const codexUses = (a: AgentRun, usage: UsageReadings): CodexUse[] => {
  const uses = new Map<string, CodexUse>()
  for (const name of [...(a.codexBefore ?? []), ...(a.codexStatus ? [a.codexStatus] : [])]) {
    const status = usage.statuses[name]
    if (!status) continue
    const tokens = status.totalTokenUsage.input_tokens + status.totalTokenUsage.output_tokens
    const key = status.sessionId ?? name
    if (tokens >= (uses.get(key)?.tokens ?? 0)) uses.set(key, { session: status.sessionId, tokens,
      cost: codexCostOf(status.model || a.codexModel || tierOf(a.type), status.totalTokenUsage) })
  }
  return [...uses.values()]
}

// The cost is unknown when that of one session is.
const codexAccount = (a: AgentRun, usage: UsageReadings): { tokens: number | undefined; cost: number | undefined } => {
  const uses = codexUses(a, usage)
  if (!uses.length) return { tokens: undefined, cost: undefined }
  return { tokens: uses.reduce((sum, use) => sum + use.tokens, 0),
    cost: uses.reduce<number | undefined>((sum, { cost }) => (sum === undefined || cost === undefined ? undefined : sum + cost), 0) }
}

// None where there is no session to count.
const codexSessions = (a: AgentRun, usage: UsageReadings): (CodexUse & { session: string })[] =>
  tierOf(a.type) in CODEX_WEARS ? codexUses(a, usage).flatMap(use => (use.session ? [{ ...use, session: use.session }] : [])) : []

const hasClaudeUsage = (a: AgentRun): boolean => a.steps > 0 || a.tokens > 0 || a.contextTokens > 0 || a.costUsd > 0

const rowAccount = (a: AgentRun, usage: UsageReadings) => tierOf(a.type) in CODEX_WEARS ? codexAccount(a, usage)
  : { tokens: hasClaudeUsage(a) ? a.contextTokens : undefined, cost: hasClaudeUsage(a) ? a.costUsd : undefined }

const accountText = (a: AgentRun, usage: UsageReadings): string => {
  const value = rowAccount(a, usage)
  return [value.tokens === undefined ? '' : fmtTokens(value.tokens), value.cost === undefined ? '' : `≈${fmtCost(value.cost)}`].filter(Boolean).join(' ')
}

const hasContext = (a: AgentRun): boolean => Boolean(a.contextMax) && (a.steps > 0 || a.contextTokens > 0)

const rowStats = (a: AgentRun, usage: UsageReadings, at: number): string => {
  const ctx = hasContext(a) ? `${tr().ctx} ${ctxOf(a)}%` : ''
  return [[ctx, accountText(a, usage)].filter(Boolean).join(' · '), fmtTime(elapsed(a, at))].filter(Boolean).join(' ')
}

// Haiku 4.5 and older have a 200k window; Haiku 5.5 and every other current model, 1M.
export const windowOf = (model: string): number => (/haiku/i.test(model) && !/haiku-5-5/i.test(model) ? 200_000 : 1_000_000)

// `savvy-careful`, or `savvy-flow:savvy-careful` when the agents ship in a plugin.
const bareType = (type: string): string => type.replace(/^[^:]*:/, '')

const isSavvy = (type: string): boolean => bareType(type).startsWith('savvy-')

// A `-lean` worker is its tier with fewer tools: the same costume, gates and costs.
const tierOf = (type: string): string => {
  const t = bareType(type).toLowerCase().replace(/^savvy-/, '').replace(/-lean$/, '')
  return t in TIER_COLOR && isSavvy(type) ? t : 'other'
}

const modelName = (id: string): string => {
  const m = /(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2})(?!\d))?/i.exec(id)
  const [, family = '', major = '', minor] = m ?? []
  if (!family) return id.replace(/^claude-/, '').replace(/\[.*\]$/, '') || '—'
  return `${family.charAt(0).toUpperCase()}${family.slice(1).toLowerCase()} ${major}${minor ? '.' + minor : ''}`
}

// A learned label's version as numbers (`Opus 5.5` → [5, 5]), to tell the newer of two apart.
const versionOf = (label: string): [number, number] => {
  const m = /(\d+)(?:\.(\d+))?$/.exec(label)
  return [Number(m?.[1] ?? 0), Number(m?.[2] ?? 0)]
}
const isNewer = (a: string, b: string): boolean => {
  const [x, y] = [versionOf(a), versionOf(b)]
  return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1]
}

// The engine exposes resolved run ids, but no API to resolve an arbitrary alias.
// An alias resolves to its family's newest model, so the newest id seen for a family
// names its planned label: a run pinned to an older one never relabels the alias.
export const learnClaudeModels = (known: Record<string, string>, ids: string[]): Record<string, string> => {
  const learned = { ...known }
  for (const id of ids) {
    const family = /(?:^|\b)(fable|mythos|opus|sonnet|haiku)-\d+/i.exec(id)?.[1]?.toLowerCase()
    const alias = family === 'mythos' ? 'fable' : family
    const label = alias ? modelName(id).replace(/^Mythos /, 'Fable ') : ''
    if (alias && (!learned[alias] || isNewer(label, learned[alias]))) learned[alias] = label
  }
  return learned
}

async function rememberClaudeModels($: EngineInterface, ids: string[]): Promise<void> {
  const prev = await read($, models)
  const claude = learnClaudeModels(prev.claude, ids)
  if (JSON.stringify(claude) !== JSON.stringify(prev.claude)) {
    await update($, models, hints => ({ ...hints, claude: learnClaudeModels(hints.claude, ids) }))
  }
}

// The model the main session last ran on, for the circuit's orchestrator.
async function rememberLead($: EngineInterface, model: string, effort: string | undefined): Promise<void> {
  const last = await read($, leadModel)
  if (last?.model !== model || last.effort !== effort) await update($, leadModel, () => ({ model, ...(effort ? { effort } : {}) }))
}

// What a run shows as its model: a Codex relay names its intensity, not the
// Claude model relaying it (its cost and tokens stay the relay's own).
export const runModel = (a: AgentRun, withEffort = true, hints: ModelHints = EMPTY_MODELS): string => {
  const tier = tierOf(a.type)
  if (tier in CODEX_WEARS) return codexModel(tier, hints, a.codexModel, a.codexEffort, withEffort)
  return withEffort && a.effort ? `${modelName(a.model)} · ${a.effort}` : modelName(a.model)
}

// The unit is the one the value rounds to: 999_500 is 1.0M, not 1000k; 999.6 is 1k, not 1000.
export const fmtTokens = (n: number): string => {
  if (Math.round(n) < 1e3) return `${Math.round(n)}`
  return Math.round(n / 1e3) < 1e3 ? `${Math.round(n / 1e3)}k` : `${(n / 1e6).toFixed(1)}M`
}

const fmtTime = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

const elapsed = (a: AgentRun, at: number): number => (a.endedAt ?? Math.max(at, a.startedAt)) - a.startedAt

type Planned = PlannedTask & { n: number }

const plannedTier = (p: PlannedTask): string => (p.tier in TIER_COLOR ? p.tier : 'other')

// A planned task of no tier waits under its agent type's name, as its run will show.
const plannedName = (p: PlannedTask): string => {
  const tier = plannedTier(p)
  return tier === 'other' ? p.agent || tier : tier
}

// What a planned task will run on: the model and the effort its plan declares (the
// user's choice), its tier's otherwise. A Codex task names the predicted model but
// no effort: the user's effort for Codex is in its brief, which the bar never sees,
// and the plan's effort moves only the relay. Its run declares the effort it uses.
export const plannedModel = (p: PlannedTask, hints: ModelHints = EMPTY_MODELS): string => {
  const tier = plannedTier(p)
  const ofTier = TIER_MODEL[tier] ?? ''
  if (tier in CODEX_WEARS) return codexModel(tier, hints, undefined, undefined, false)
  const [model = '', effort = ''] = ofTier.split(' · ')
  const declared = p.model ? `${p.model.charAt(0).toUpperCase()}${p.model.slice(1)}` : model
  return [hints.claude[declared.toLowerCase()] || declared, p.effort ?? effort].filter(Boolean).join(' · ')
}

const plannedOf = (f: Flow | null, list: AgentRun[]): Planned[] => {
  if (!f || f.isFinished) return []
  const started = new Set(list.map(a => norm(a.description)))
  return (f.tasks ?? []).map((t, i) => ({ ...t, n: i + 1 })).filter(t => !started.has(norm(t.title)))
}

// The finished runs leave the panel's Finished list; the rows stay, so the totals, the
// estimates and the planned tasks' matching still count them. A run that runs again returns.
export const clearFinished = <Row extends AgentRun>(list: Row[]): Row[] =>
  list.map(a => (a.status !== 'running' && !a.isCleared ? { ...a, isCleared: true } : a))

const isShown = (a: AgentRun): boolean => a.status === 'running' || !a.isCleared

// The plan's tasks whose worker moved on to another one, the last row of each: a task
// with a live row is that row's, and an attempt before it only counts in the totals.
const movedOn = (history: PastRun[], list: AgentRun[]): PastRun[] => {
  const last = new Map(history.filter(a => a.isTask).map(a => [norm(a.description), a]))
  for (const a of list) last.delete(norm(a.description))
  return history.filter(a => last.get(norm(a.description)) === a)
}

export const totals = (list: AgentRun[], at: number, usage: UsageReadings = EMPTY_USAGE) => {
  // Every engine request is Claude's, including the relay around Codex.
  const knownClaude = list.some(hasClaudeUsage)
  const claude = { cost: knownClaude ? list.reduce((s, a) => s + a.costUsd, 0) : undefined,
    tokens: knownClaude ? list.reduce((s, a) => s + a.tokens, 0) : undefined }
  const codex: { cost: number | undefined; tokens: number | undefined } = { cost: undefined, tokens: undefined }
  const sessions = new Map<string, { tokens: number; cost?: number }>()
  for (const own of list.flatMap(a => codexSessions(a, usage))) {
    const previous = sessions.get(own.session)
    if (!previous || own.tokens >= previous.tokens) sessions.set(own.session, own)
  }
  for (const own of sessions.values()) {
    codex.tokens = (codex.tokens ?? 0) + own.tokens
    if (own.cost !== undefined) codex.cost = (codex.cost ?? 0) + own.cost
  }
  // Codex shows only where it is used: a Codex worker in the list or a Codex plan reading.
  const showsCodex = list.some(a => tierOf(a.type) in CODEX_WEARS) || hasPlan(usage.codex)
  return { claude, codex, showsCodex, time: workTime(list, at) }
}

// The task a row is counted with: a tester's is the one it tries.
const taskKey = (a: AgentRun): string => norm(a.testOf?.title ?? a.description)

// The rows that ran outside the flow.
const outsideOf = (view: PaneView, rows: AgentRun[]): AgentRun[] => {
  const finishedAt = view.course?.finishedAt
  if (finishedAt === undefined) return []
  const planKeys = new Set(boardTasks(view.plan, view.flow).map(t => norm(t.title)))
  return rows.filter(a => isOutsideFlow({ key: taskKey(a), startedAt: a.startedAt }, planKeys, finishedAt))
}

// The rows the flow's figures count: what ran outside it is left out, unless it is all there is.
const countedRows = <Row extends AgentRun>(view: PaneView, rows: Row[]): Row[] => {
  const outside = new Set<AgentRun>(outsideOf(view, rows))
  const own = rows.filter(a => !outside.has(a))
  return own.length ? own : rows
}

// The orchestrator's own cost from the flow's start to its end, or to now; undefined with no flow, or no ledger to tell it.
const leadCost = (view: PaneView): number | undefined =>
  orchestratorCost(view.course?.spentBefore, view.course?.spentAtEnd ?? flowSpendFrom(view.usage ?? EMPTY_USAGE, [...(view.past ?? []), ...view.agents]))

// The flow's figures, in every view. The orchestrator is in the cost where it is known; the tokens and the time are the workers'.
export const flowTotals = (view: PaneView, rows: AgentRun[], at: number): ReturnType<typeof totals> => {
  const workers = totals(countedRows(view, rows), at, view.usage ?? EMPTY_USAGE)
  const lead = leadCost(view)
  return lead === undefined ? workers : { ...workers, claude: { ...workers.claude, cost: lead + (workers.claude.cost ?? 0) } }
}

// Where that cost went; undefined with no flow. The plan outlives the flow's bar, which a reload or the user puts away.
export const flowMoney = (view: PaneView): Money | undefined => {
  const usage = view.usage ?? EMPTY_USAGE
  const plan = boardTasks(view.plan, view.flow)
  const orchestratorUsd = leadCost(view)
  if (!view.flow && !plan.length && orchestratorUsd === undefined) return undefined
  const live = new Set<AgentRun>(view.agents)
  const rows: PastRun[] = countedRows(view, [...(view.past ?? []), ...view.agents])
  return moneyOf({
    plan: plan.map(t => ({ key: norm(t.title), title: t.title })),
    rows: rows.map(a => {
      const codex = codexSessions(a, usage).map(({ session, tokens, cost }): CodexMeter => ({ session, tokens, usd: cost ?? 0 }))
      return { key: taskKey(a), title: a.description || a.type, startedAt: a.startedAt, isLive: live.has(a), round: a.round, isStopped: a.status === 'failed',
        ...(a.isTask ? { isTask: true } : {}), ...(a.testOf ? { isTester: true } : {}), claudeUsd: a.costUsd, ...(codex.length ? { codex } : {}) }
    }),
    ...(orchestratorUsd === undefined ? {} : { orchestratorUsd }),
  })
}

// What both families cost together; none when neither is known.
const wholeCost = ({ claude, codex }: ReturnType<typeof totals>): string | undefined =>
  claude.cost === undefined && codex.cost === undefined ? undefined : fmtCost((claude.cost ?? 0) + (codex.cost ?? 0))

const knownCost = (cost?: number): string => cost === undefined ? '—' : fmtCost(cost)
const knownTokens = (tokens?: number): string => tokens === undefined ? '—' : fmtTokens(tokens)
const codexCost = (t: ReturnType<typeof totals>): string => t.showsCodex ? `Codex ${knownCost(t.codex.cost)}` : ''
const codexTokens = (t: ReturnType<typeof totals>): string => t.showsCodex ? `Codex ${knownTokens(t.codex.tokens)}` : ''
// The relays' families, on the line beneath Claude's.
const relayCosts = (t: ReturnType<typeof totals>): string => [codexCost(t)].filter(Boolean).join(' · ')
const relayTokens = (t: ReturnType<typeof totals>): string => [codexTokens(t)].filter(Boolean).join(' · ')
const familyCosts = (t: ReturnType<typeof totals>) => [`Claude ${knownCost(t.claude.cost)}`, relayCosts(t)].filter(Boolean).join(' · ')
const familyTokens = (t: ReturnType<typeof totals>) => [`Claude ${knownTokens(t.claude.tokens)}`, relayTokens(t)].filter(Boolean).join(' · ')

// --- desktop drawings: each row is one SVG, as the band above the prompt is.

const PANE_CSS = `<style>
.t{fill:#1f1f1f}.s{fill:#6b6b68}.m{fill:#9a9a96}.k{fill:#ecebe8}.ln{stroke:#e4e4e1}.tile{fill:#f4f3f0}
@media (prefers-color-scheme: dark){.t{fill:#ececec}.s{fill:#a8a8a4}.m{fill:#7d7d79}.k{fill:#2c2c2b}.ln{stroke:#333331}.tile{fill:#262625}}
.live{animation:p 1.6s ease-in-out infinite}@keyframes p{50%{opacity:.3}}
@media (prefers-reduced-motion: reduce){.live{animation:none}}
</style>`

// Pure CSS, run by the compositor: no redraws. Periods divide one second, so the
// once-a-second redraw of a running row restarts them in phase. Every crab walks;
// each costume adds its prop's own motion on top.
const CRAB_CSS = `<style>
.run .la{animation:st .5s steps(1) infinite}.run .lb{animation:st .5s steps(1) infinite -.25s}
.run .bd{animation:bob .5s steps(1) infinite -.125s}
.run g{transform-box:fill-box}
@keyframes st{50%{transform:translateY(-1px)}}@keyframes bob{50%{transform:translateY(1px)}}
.c-fable.run{animation:float 1s ease-in-out infinite}
.c-fable.run .la,.c-fable.run .lb,.c-fable.run .bd{animation:none}
.c-fable.run .ant{animation:blink 1s steps(1) infinite}
.c-fable.run .star{animation:blink .5s steps(1) infinite -.25s}
@keyframes float{50%{transform:translateY(-2px)}}@keyframes blink{50%{opacity:.15}}
.c-heavy.run .it{animation:scan 1s steps(1) infinite}
.c-heavy.run .gl{animation:blink 1s steps(1) infinite -.5s}
@keyframes scan{25%{transform:translate(-1px,1px)}50%{transform:translate(-2px,2px)}75%{transform:translate(-1px,1px)}}
.c-careful.run .it{transform-origin:100% 100%;animation:twist .5s ease-in-out infinite}
@keyframes twist{50%{transform:rotate(-35deg)}}
.c-medium.run .pan{transform-origin:0 50%;animation:tilt 1s ease-in-out infinite}
.c-medium.run .egg{animation:flip 1s ease-in-out infinite}
@keyframes tilt{20%,40%{transform:rotate(-12deg)}}@keyframes flip{30%{transform:translateY(-5px) scaleY(-1)}60%{transform:translateY(0)}}
.c-light.run .la{animation-duration:.25s}.c-light.run .lb{animation-duration:.25s;animation-delay:-.125s}
.c-light.run .flag{transform-origin:0 50%;animation:wave .25s steps(1) infinite}
@keyframes wave{50%{transform:skewY(-12deg) scaleX(.85)}}
.c-explore.run .it{transform-origin:50% 100%;animation:fence .5s ease-in-out infinite}
@keyframes fence{50%{transform:rotate(25deg)}}
@media (prefers-reduced-motion: reduce){.run,.run g{animation:none!important}}
</style>`

// The classic costumes, one per tier (the sprite itself is in `sprite.ts`).
const COSTUMES: Record<string, (f: Fill, t: string) => void> = {
  // Fable: astronaut in a glass dome; floats instead of walking, the antenna and the star blink.
  fable: (f, t) => {
    crabBody(f)
    f(6, 7, 18, 1, '#E6E8EE'); f(5, 8, 1, 14, '#E6E8EE'); f(24, 8, 1, 14, '#E6E8EE'); f(6, 22, 18, 1, '#C9CCD2')
    f(6, 8, 18, 14, 'rgba(169,214,245,.32)'); f(8, 9, 2, 1, '#fff'); f(8, 10, 1, 2, '#fff')
    f(14, 4, 2, 3, '#C9CCD2'); f(14, 2, 2, 2, t, 'ant'); f(13, 18, 4, 2, t)
    f(27, 3, 1, 3, '#F5C542', 'star'); f(26, 4, 3, 1, '#F5C542', 'star')
  },
  // Heavy: detective with a deerstalker; the magnifier sweeps and glints.
  heavy: (f, t) => {
    crabBody(f, -4, 'it')
    stamp(f, 6, 3, ['......bbbbbb......', '....bbcbbcbbbb....', '...bbbbbbbbbbbb...', '..bcbbcbbcbbcbbb..', '.bbbbbbbbbbbbbbbb.', 'dddddddddddddddddd'], { b: '#7A4A26', c: '#A0703F', d: '#5A3519' })
    f(6, 9, 18, 1, t)
    stamp(f, 23, 1, ['.kkk.', 'k...k', 'k...k', 'k...k', '.kkk.'], { k: '#3A3A3C' }, 'it')
    f(24, 2, 3, 3, 'rgba(169,214,245,.7)', 'it'); f(25, 6, 1, 4, '#7A4A26', 'it'); f(24, 2, 1, 1, '#fff', 'gl')
  },
  // Careful: engineer in a hard hat; the wrench turns a bolt.
  careful: (f, t) => {
    crabBody(f)
    stamp(f, 6, 4, ['.....yyyyyyyy.....', '...yyyyyhhyyyyy...', '..yyyyyyhhyyyyyy..', '..yyyyyyhhyyyyyy..', '.yyyyyyyhhyyyyyyy.', 'dddddddddddddddddd'], { y: '#F5C542', h: '#FBE08A', d: '#C99A1E' })
    f(13, 5, 4, 2, t)
    stamp(f, 0, 10, ['.s.s', 'sss.', '.s..', '.s..'], { s: '#8E929A' }, 'it')
  },
  // Medium: chef, the toque traced from DockCrab's Sprites.chefHat; tosses the omelette.
  medium: (f, t) => {
    crabBody(f, -4, 'pan')
    stamp(f, 6, 0, ['........lll.......', '.......lllll......', '.wwwwgwwwwwwgwwwww', 'wwwwwwwwwwwwwwwwww', 'wwwwwwwwwwwwwwwwww', 'wwwwwgwwwwwggwwwww', '.wwwwgwwwwwggwwwww', '.dddbbbbbbbbbbbbb.', '.dddbbbbbbbbbbbbb.', '.dddbbbbbbbbbbbbb.'], { w: '#F4F3EE', l: '#F7F6F2', g: '#D2D1C8', b: t, d: '#B45F43' })
    f(22, 8, 7, 2, '#4A4A48', 'pan'); f(26, 10, 1, 1, '#4A4A48', 'pan'); f(24, 7, 3, 1, '#F5B731', 'egg')
  },
  // Light: racer in a helmet; runs at double pace, the checkered flag flutters.
  light: (f, t) => {
    crabBody(f, -4)
    stamp(f, 6, 5, ['....rrrrrrrrrr....', '..rrrrrrwwrrrrrr..', '.rrrrrrrwwrrrrrrr.', '.rrrrrrrwwrrrrrrr.', '.rrrrrrrwwrrrrrrr.', '.kkkkkkkkkkkkkkkkr'], { r: t, w: '#F8F6F1', k: INK })
    f(25, 1, 1, 9, '#8E929A')
    stamp(f, 26, 1, ['wkwk', 'kwkw', 'wkwk'], { w: '#F8F6F1', k: INK }, 'flag')
  },
  // Explore: pirate scouting the code; the cutlass fences.
  explore: f => {
    crabBody(f)
    stamp(f, 5, 3, ['.kk..............kk.', '.kkk....kkkk....kkk.', '..kkkkkkkwwkkkkkkk..', '..kkkkkkkkkkkkkkkk..', '.gggggggggggggggggg.'], { k: '#55514C', w: '#F8F6F1', g: '#F5C542' })
    f(7, 11, 11, 1, INK); f(18, 11, 4, 3, INK)
    f(27, 6, 1, 9, '#C9CCD2', 'it'); f(26, 15, 3, 1, '#7A4A26', 'it')
  },
  other: f => crabBody(f),
}

// These figures keep the same role markers when the rest of the crew changes dress.
const FIXED_COSTUMES: Readonly<Partial<Record<string, Costume>>> = { [TESTER_FIGURE]: testerCostume }

// A theme's CSS rides on the classic crab's.
export const figureCss = (dress: Dress | null = dressOf() ?? null): string => (dress ? CRAB_CSS + THEME_CSS + dress.css : CRAB_CSS)

const crabCss = (): string => figureCss()

const costumeOf = (type: string): string => (type === 'Explore' ? 'explore' : tierOf(type))

const CRAB_SCALE = 1.1

// Body and props nest inside `bd` so a prop rides the bob and adds its own motion;
// legs stay outside it and step on their own.
// In a theme every figure moves: a running one at full pace, any other idles.
// A Codex figure wears its tier's costume and moves as that tier does.
const crab = (x: number, y: number, costume: string, dim = false, isWalking = false, scale = CRAB_SCALE, dress: Dress | null = dressOf() ?? null): string => {
  const { f, groups } = pixels()
  const wears = wornBy(costume)
  const figure = wears ?? costume
  const fixed = FIXED_COSTUMES[figure]
  const themed = fixed || !dress ? undefined : costumeIn(dress, figure)
  const draw = fixed ?? themed ?? COSTUMES[figure] ?? ((g: Fill) => crabBody(g))
  if (costume in CODEX_WEARS) {
    withBody(codexBody, () => draw(f, colorOf(costume)))
    codexBadge(f, costume.replace(/^codex-/, ''), colorOf(costume))
  } else draw(f, colorOf(costume))
  const group = (cls: string) => `<g class="${cls}">${(groups.get(cls) ?? []).join('')}</g>`
  const props = [...groups.keys()].filter(k => k !== 'bd' && k !== 'la' && k !== 'lb')
  const body = `<g class="bd">${(groups.get('bd') ?? []).join('')}${props.map(group).join('')}</g>`
  const motion = isWalking ? ' run' : themed ? ' idle' : ''
  const cls = themed && dress ? `${dress.prefix}-${figure}` : figure
  return `<g transform="translate(${x},${y}) scale(${scale})" opacity="${dim ? 0.45 : 1}" shape-rendering="crispEdges"><g class="c-${cls}${motion}">${body}${group('la')}${group('lb')}</g></g>`
}

// One figure at the origin in a theme's dress (null: classic); its CSS is `figureCss`.
export const figureSvg = (figure: string, dress: Dress | null, isWalking = false, scale = CRAB_SCALE): string =>
  crab(0, 0, figure, false, isWalking, scale, dress)

const statusMark = (x: number, y: number, status: string, color: string): string => {
  if (status === 'running') return `<circle class="live" cx="${x}" cy="${y}" r="3.5" fill="${color}"/>`
  if (status === 'done') return `<path d="M${x - 5} ${y}l3.5 3.5 6.5-7" fill="none" stroke="#3B9C5F" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
  if (status === 'failed') return `<path d="M${x - 4} ${y - 4}l8 8M${x + 4} ${y - 4}l-8 8" stroke="#D0453F" stroke-width="1.8" stroke-linecap="round"/>`
  return `<circle cx="${x}" cy="${y}" r="5" fill="none" stroke="#9a9a96" stroke-width="1.4"/><path d="M${x} ${y - 2.5}v2.8l1.8 1.2" fill="none" stroke="#9a9a96" stroke-width="1.4" stroke-linecap="round"/>`
}

const svg = (W: number, H: number, body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${PANE_CSS}${crabCss()}${body}</svg>`

const TILE_LABEL_SIZE = 11
const TILE_LABEL_INSET = 9
// The pane's own title already says "Agents": the header names the flow, if any.
const tile = (x: number, y: number, width: number, height: number, label: string, body: string): string =>
  `<rect class="tile" x="${x}" y="${y}" width="${width}" height="${height}" rx="8"/>
<text class="s" x="${x + TILE_LABEL_INSET}" y="${y + 16}" font-family="${FONT}" font-size="${TILE_LABEL_SIZE}">${xml(label)}</text>${body}`

type PlanMarker = { text: string; color?: string }

type TextWeight = 'regular' | 'bold'
type GlyphAdvance = Readonly<Record<TextWeight, number>>
type TextRun = { readonly text: string; readonly weight: TextWeight }
type TextMeasure = (runs: readonly TextRun[]) => number

// charEm is a rough guess, good enough for a title's slot, and it falls short of a plan row: bold, digits, '%' and
// '↻' are wider than it says. A plan row must end within its meter, so it is measured as the pane draws it: SF Pro
// Text at PLAN_TEXT_SIZE, read with getComputedTextLength, in em, each advance rounded up. The digits are
// proportional (tabular-nums does not take on SVG text), so each has its own advance.
const PLAN_GLYPH_EM: Readonly<Record<string, GlyphAdvance>> = {
  ' ': { regular: 0.29, bold: 0.28 },
  '0': { regular: 0.62, bold: 0.66 }, '1': { regular: 0.47, bold: 0.51 }, '2': { regular: 0.61, bold: 0.64 },
  '3': { regular: 0.64, bold: 0.67 }, '4': { regular: 0.63, bold: 0.67 }, '5': { regular: 0.63, bold: 0.66 },
  '6': { regular: 0.64, bold: 0.67 }, '7': { regular: 0.55, bold: 0.58 }, '8': { regular: 0.65, bold: 0.69 },
  '9': { regular: 0.64, bold: 0.67 },
  '%': { regular: 0.94, bold: 1.01 }, '↻': { regular: 0.83, bold: 0.84 }, '→': { regular: 0.92, bold: 0.94 },
  '↯': { regular: 0.61, bold: 0.61 }, '—': { regular: 0.88, bold: 0.91 }, '…': { regular: 0.82, bold: 0.91 },
  '·': { regular: 0.28, bold: 0.3 }, ':': { regular: 0.31, bold: 0.34 }, '.': { regular: 0.31, bold: 0.34 },
  ',': { regular: 0.31, bold: 0.34 },
}
// Letters by class, each at its widest member: the reset's weekday and month are whatever the locale writes.
const PLAN_LETTER_CLASS_EM: readonly (readonly [RegExp, GlyphAdvance])[] = [
  [/[ilì]/, { regular: 0.26, bold: 0.29 }],
  [/[fjrt]/, { regular: 0.39, bold: 0.43 }],
  [/[mwMW]/, { regular: 0.95, bold: 0.98 }],
  [/[A-Z]/, { regular: 0.76, bold: 0.78 }],
]
const PLAN_LETTER_EM: GlyphAdvance = { regular: 0.6, bold: 0.63 }
const WHITESPACE = /\s/

const planGlyphEm = (glyph: string, weight: TextWeight): number =>
  (PLAN_GLYPH_EM[WHITESPACE.test(glyph) ? ' ' : glyph] ?? PLAN_LETTER_CLASS_EM.find(([letters]) => letters.test(glyph))?.[1] ?? PLAN_LETTER_EM)[weight]

// SVG draws a run of spaces as one space, across tspans too, so the measure counts it once.
const planTextWidth: TextMeasure = runs => {
  let em = 0
  let afterSpace = false
  for (const run of runs) {
    for (const glyph of run.text) {
      const isSpace = WHITESPACE.test(glyph)
      if (!(isSpace && afterSpace)) em += planGlyphEm(glyph, run.weight)
      afterSpace = isSpace
    }
  }
  return em * PLAN_TEXT_SIZE
}

// The metric tiles keep charEm's measure.
const charEmWidth: TextMeasure = runs => textWidth(runs.map(run => run.text).join(''), PLAN_TEXT_SIZE)

// The value and its marker are drawn in the value's weight; the suffix is always regular.
const tileValue = (x: number, y: number, width: number, value: string, bold = true, suffix = '', marker?: PlanMarker, measure = charEmWidth): string => {
  const weight: TextWeight = bold ? 'bold' : 'regular'
  const trailing = measure([{ text: marker?.text ?? '', weight }, { text: suffix, weight: 'regular' }])
  const fitted = fitText(value, PLAN_TEXT_SIZE, width - PLAN_TEXT_INSET * 2 - trailing, text => measure([{ text, weight }]))
  return `<text class="t" x="${x + PLAN_TEXT_INSET}" y="${y}" font-family="${FONT}" font-size="${PLAN_TEXT_SIZE}"${bold ? ' font-weight="600"' : ''} font-variant-numeric="tabular-nums">${xml(fitted)}${marker ? `<tspan${marker.color ? ` fill="${marker.color}"` : ''}>${xml(marker.text)}</tspan>` : ''}${suffix ? `<tspan class="s" font-weight="400">${xml(suffix)}</tspan>` : ''}</text>`
}

// A plan row as tileValue draws it there: the value (with any marker) bold, the reading age regular.
const planRowWidth = (value: string, suffix: string): number =>
  planTextWidth([{ text: value, weight: 'bold' }, { text: suffix, weight: 'regular' }])

const readingAge = (readAt: number, at: number, language: Lang): string =>
  STRINGS[language].ago(Math.max(0, Math.floor((at - readAt) / 60_000)))

type PlanFormat = { locale?: string; timeZone?: string; lang?: Lang }
type PlanTileOptions = PlanFormat & { policy?: BudgetPolicy; history?: PlanHistory; cap?: FiveHourCap | null }

// The family's 5-hour cap joins the title written out, else as its symbol, else not at all: the rest never changes.
const planTileTitle = (title: string, width: number, cap: FiveHourCap | null | undefined, labels: CapLabels): string => {
  if (!cap) return title
  const available = width - TILE_LABEL_INSET * 2
  return [labels[cap].full, labels[cap].short].map(label => `${title} · ${label}`)
    .find(withCap => textWidth(withCap, TILE_LABEL_SIZE) <= available) ?? title
}

// Six days avoids an ambiguous repeated weekday, including across DST changes.
const PLAN_WEEKDAY_HORIZON_MS = 6 * 24 * 60 * MINUTE_MS
const formatPlanTimestamp = (timestamp: string, weekly: boolean, at: number, options?: PlanFormat): string => {
  const reset = new Date(timestamp)
  if (!Number.isFinite(reset.getTime())) return ''
  const timeZone = options?.timeZone
  const time = reset.toLocaleTimeString(options?.locale, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone })
  const day = weekly ? reset.toLocaleDateString(options?.locale, reset.getTime() - at > PLAN_WEEKDAY_HORIZON_MS
    ? { day: 'numeric', month: 'short', timeZone } : { weekday: 'short', timeZone }) + ' ' : ''
  return `${day}${time}`
}

export const formatPlanReset = (value: PlanUsage['fiveHour'], weekly: boolean, at: number, options?: PlanFormat): string => {
  if (!value?.resetsAt || isReset(value, at)) return ''
  const time = formatPlanTimestamp(value.resetsAt, weekly, at, options)
  return time ? `↻ ${time}` : ''
}

const projectionMarker = (projection: PlanProjection | undefined, policy: BudgetPolicy, at: number, options?: PlanFormat): PlanMarker | undefined => {
  if (!projection) return undefined
  if (projection.fits) return { text: `  → ${Math.round(projection.projectedAtReset)}%` }
  return projection.exhaustsAt ? { text: `  100% ↯ ${formatPlanTimestamp(projection.exhaustsAt, true, at, options)}`,
    color: policy === 'full' ? BUDGET_AMBER : BUDGET_RED } : undefined
}

export const planTile = (x: number, y: number, width: number, name: string, plan: PlanUsage | undefined, color: string, at: number, readAt?: number, options?: PlanTileOptions): string => {
  const s = STRINGS[options?.lang ?? 'en']
  const age = readAt === undefined ? '' : ` · ${readingAge(readAt, at, options?.lang ?? 'en')}`
  const policy = options?.policy ?? DEFAULT_POLICY
  const window = (label: string, key: PlanWindowKey, value: PlanUsage['fiveHour'], offset: number): string => {
    const resetWindow = isReset(value, at)
    const percentUsed = resetWindow ? 0 : value?.percentUsed
    const percent = value ? `${label}  ${percentUsed}%${resetWindow ? ` ${s.windowReset}` : ''}` : `${label}  —`
    const formattedReset = formatPlanReset(value, key === 'week', at, options)
    const time = formattedReset ? `  ${formattedReset}` : ''
    const suffix = value ? age : ''
    const available = width - PLAN_TEXT_INSET * 2
    const candidate = isStale(readAt, at) ? undefined : projectionMarker(projectPlanWindow(value, key, at, options?.history?.[key]), policy, at, options)
    // Drop the projection first; keep the existing reset and reading age whenever they fit.
    const marker = candidate && planRowWidth(percent + time + candidate.text, suffix) <= available ? candidate : undefined
    const text = planRowWidth(percent + time, suffix) <= available ? percent + time : percent
    // The meter spans the same inset as the text, so a row that fits `available` ends within it.
    const meterX = x + PLAN_TEXT_INSET
    return tileValue(x, y + offset, width, text, true, suffix, marker, planTextWidth) + (value
      ? `<rect class="k" x="${meterX}" y="${y + offset + 6}" width="${available}" height="4" rx="2"/><rect x="${meterX}" y="${y + offset + 6}" width="${available * Math.min(100, Math.max(0, percentUsed!)) / 100}" height="4" rx="2" fill="${percentUsed! >= 90 ? '#D0453F' : color}"/>` : '')
  }
  return tile(x, y, width, 82, planTileTitle(`${name} · ${s.planWord} · ${s.policy[policy]}`, width, options?.cap, s.cap), hasPlan(plan)
    ? window(s.fiveHour, 'fiveHour', plan?.fiveHour, 33) + window(s.week, 'week', plan?.week, 62)
    : tileValue(x, y + 33, width, '—'))
}

const METRIC_GAP = 6
const metricWidth = (W: number): number => (W - METRIC_GAP * 2) / 3

/** The header's costs, a line for each family. `measure` is how their room is told, `said` what the alternative text says of them. */
type HeaderCosts = { label: string; first: string; second: string; measure?: TextMeasure; said: string }

// Each family's cost with the share of its own plan, where every line has the room for it; the costs alone where one has not.
const headerCosts = (W: number, t: ReturnType<typeof totals>, rates: PlanRates = {}): HeaderCosts => {
  const alone: HeaderCosts = { label: `${tr().cost} ≈`, first: `Claude ${knownCost(t.claude.cost)}`, second: relayCosts(t), said: familyCosts(t) }
  const [claude, codex] = sharesInOneWindow([{ usd: t.claude.cost, rates: rates.claude }, { usd: t.showsCodex ? t.codex.cost : undefined, rates: rates.codex }])
  const window = (claude ?? codex)?.window
  if (!window) return alone
  const words = SHARE_WORDS[lang]
  const saidOf = (cost: string, share: typeof claude): string => share ? `${cost} (${namedShare(share, words)})` : cost
  const [label] = windowLabels(alone.label, window, words)
  const shared = { label, first: costWithPercent(alone.first, claude), second: costWithPercent(alone.second, codex), measure: planTextWidth,
    said: [saidOf(alone.first, claude), saidOf(alone.second, codex)].filter(Boolean).join(' · ') }
  const widest = Math.max(textWidth(shared.label, TILE_LABEL_SIZE), planTextWidth([{ text: shared.first, weight: 'bold' }]), planTextWidth([{ text: shared.second, weight: 'regular' }]))
  return widest <= metricWidth(W) - PLAN_TEXT_INSET * 2 ? shared : alone
}

const STANDING_LINE_H = 18
const STANDING_HEADER_SIZE = 12
const NO_LINES_SAID: readonly string[] = []

// With savvy flow on and no flow open the header has no title: `said` stands there, a line or two.
const standingText = (W: number, said: readonly string[]): string => said.map((line, i) =>
  `<text class="${i ? 'm' : 's'}" x="0" y="${14 + i * STANDING_LINE_H}" font-family="${FONT}" font-size="${STANDING_HEADER_SIZE}">${xml(fitText(line, STANDING_HEADER_SIZE, W))}</text>`).join('')

const headerTop = (title: string, said: readonly string[]): number =>
  title ? 28 : said.length ? said.length * STANDING_LINE_H + 8 : 0

const headerSvg = (W: number, title: string, t: ReturnType<typeof totals>, costs: HeaderCosts, at: number, usage: UsageReadings, said = NO_LINES_SAID): string => {
  const s = tr()
  const dress = dressOf()
  const fitted = fitText(title, 14, dress ? W - 64 : W)
  // The theme's weather falls right of the title, short of the ornament.
  const weather = title ? (dress?.weather?.(Math.ceil(textWidth(fitted, 14)) + 12, W - 30, at) ?? '') : ''
  const gap = METRIC_GAP
  const tw = metricWidth(W)
  const top = headerTop(title, said)
  const metricTile = (i: number, k: string, v: string, second = '', measure?: TextMeasure) => {
    const x = i * (tw + gap)
    return tile(x, top, tw, 56, k, tileValue(x, top + 33, tw, v, true, '', undefined, measure) + (second ? tileValue(x, top + 48, tw, second, false, '', undefined, measure) : ''))
  }
  // Only a family with a reading gets a tile: a lone family (no Codex) spans the row. Tiles go two to a row;
  // a third family starts a row of its own, which it spans.
  const families = planFamilies(usage)
  const stacked = W < 360 || families.length < 2
  const planW = stacked ? W : (W - gap) / 2
  const plans = families.map(([name, plan, color, readAt, family], i) => {
    const row = stacked ? i : Math.floor(i / 2), column = stacked ? 0 : i % 2
    const spans = !stacked && column === 0 && i === families.length - 1
    return planTile(column * (planW + gap), top + 62 + 88 * row, spans ? W : planW, name, plan, color, at, readAt,
      { policy: budgetPolicy(usage, family), cap: budgetCap(usage, family), history: usage.history?.[family], lang, locale: LOCALE[lang] })
  }).join('')
  return svg(
    W,
    headerHeight(title, W, usage, said),
    `${weather}${standingText(W, said)}${title ? `<text class="t" x="0" y="15" font-family="${FONT}" font-size="14" font-weight="600">${xml(fitted)}</text>` : ''}
${title ? (dress?.ornament(W) ?? '') : ''}
${metricTile(0, costs.label, costs.first, costs.second, costs.measure)}${metricTile(1, s.tokens, `Claude ${knownTokens(t.claude.tokens)}`, relayTokens(t))}${metricTile(2, s.time, fmtTime(t.time))}${plans}`,
  )
}

type PlanRow = [string, PlanUsage | undefined, string, number | undefined, PlanFamily]

const planFamilies = (usage: UsageReadings): PlanRow[] =>
  ([['Claude', usage.claude, CLAY, usage.claudeReadAt, 'claude'], ['Codex', usage.codex, colorOf('codex-sol'), usage.codexReadAt, 'codex']] as PlanRow[])
    .filter(([, plan]) => hasPlan(plan))

const headerHeight = (title: string, W: number, usage: UsageReadings, said = NO_LINES_SAID): number => {
  const tiles = planFamilies(usage).length
  return 60 + headerTop(title, said) + (tiles === 0 ? 0 : 88 * (W < 360 ? tiles : Math.ceil(tiles / 2)))
}

const skippedSteps = (count: number): string => `${count} ${count === 1 ? tr().skippedOne : tr().skipped}`

// The task's own progress when the worker reports steps; a finished run is full.
// The steps a worker completed: one that closes its count with some left undone may count them in `done`.
const completedSteps = (a: AgentRun): number =>
  Math.min(a.stepDone ?? 0, Math.max(0, (a.stepTotal ?? 0) - (a.stepSkipped ?? 0)))

// A worker's own count as its row reads it: the steps it left undone stand beside
// the count and never in it, so 6 closed with one skipped reads 5/6.
const stepCount = (a: AgentRun): string =>
  a.stepTotal ? `${stepShare(a)}${a.stepSkipped ? ` · ${skippedSteps(a.stepSkipped)}` : ''}` : ''

// Its share alone, where the steps left undone have no room.
const stepShare = (a: AgentRun): string => (a.stepTotal ? `${completedSteps(a)}/${a.stepTotal}` : '')

// A worker whose own count is still open: it declared steps, and some are neither completed nor said to be skipped.
const isCountOpen = (a: AgentRun): boolean => !!a.stepTotal && completedSteps(a) + (a.stepSkipped ?? 0) < a.stepTotal

// A finished run whose worker never closed its count: neither work under way nor work missing, so the row
// says the count was left open, in a neutral colour, instead of a stale note of a step in progress.
export const isCountLeftOpen = (a: AgentRun): boolean => a.status === 'done' && !a.pendingCompletion && isCountOpen(a)

// A tool call shows on its worker's row once it has lasted this long: a long command reads
// as work under way, with its time, between the worker's own step calls.
const ACTIVITY_AFTER_MS = 30_000
const ACTIVITY_MAX = 60

// What a tool call is doing, in a few words: its own description, a file by its name (a
// Windows path too), a pattern, or a command's program; an MCP tool by its own name.
export const activityOf = (e: Record<string, unknown>): string => {
  const tool = typeof e.tool === 'string' ? e.tool : ''
  const text = (value: unknown): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')
  const name = tool.startsWith('mcp__') ? tool.split('__').slice(2).join('__') || tool : tool
  const file = text(e.file_path) || text(e.notebook_path)
  const what = text(e.description) || (file ? file.split(/[\\/]/).filter(Boolean).pop() ?? file : '') ||
    text(e.pattern) || text(e.command).split(' ')[0]
  return (what ? `${name}: ${what}` : name).slice(0, ACTIVITY_MAX)
}

// A running row in one tool call for a while now.
const isInLongCall = (a: AgentRun, at: number): boolean =>
  a.status === 'running' && !!a.activity && a.activityAt !== undefined && at - a.activityAt >= ACTIVITY_AFTER_MS

// A running row parked on background work it owns.
const isParked = (a: AgentRun): boolean =>
  a.status === 'running' && a.isWaiting === true && !a.isHandedBack && a.waitingSince !== undefined

// A savvy worker at work that has given no sign of life for a while: a long command under way and a wait on background work
// are silence as any other.
const isStill = (a: AgentRun, at: number): boolean => isSavvy(a.type) && isSilent(a, at)
// From an hour on only the hours are said: a chip has no room for more.
const stillNote = (a: AgentRun, at: number): string | undefined => {
  if (!isStill(a, at)) return undefined
  const silent = silenceOf(a, at) ?? 0
  return tr().noSign(lasted(silent < 60 * MINUTE_MS ? silent : silent - silent % (60 * MINUTE_MS)))
}

// A worker that reported with work of its own still in the background.
const isWorkLeft = (a: AgentRun): boolean => a.isHandedBack === true && a.leftBackground === true

// The round of the tester that has the worker's report now, or whose defects it is mending.
const trialNote = (a: AgentRun, at: number): string | undefined => {
  const words = TESTER_WORDS[lang]
  const [underWay, underRepair] = [roundUnderWay(a, at), roundUnderRepair(a)]
  return underWay !== undefined ? words.withTester(underWay) : underRepair !== undefined ? words.underRepair(underRepair) : undefined
}

// The row's step line: the worker's count and its note, or the tool call it has been in
// for a while with its time, or how long it has been parked on its own background work, or
// silent; a worker that reported with work still in the background says so.
const stepLine = (a: AgentRun, at: number): string => {
  const isWithTester = roundUnderWay(a, at) !== undefined
  const note = stillNote(a, at) ?? (isWithTester ? undefined : isInLongCall(a, at) ? `${a.activity} · ${fmtTime(at - a.activityAt!)}`
    : isParked(a) ? `${tr().waitingBackground} · ${fmtTime(at - a.waitingSince!)}`
    : isCountLeftOpen(a) ? tr().countOpen : a.stepNote)
  return [a.stepTotal ? stepCount(a) : '', trialNote(a, at), note, isWorkLeft(a) ? tr().leftBackground : '']
    .filter(Boolean).join(' · ')
}

export const progressOf = (a: AgentRun): number | null => {
  const waiting = a.codexState === 'running' || a.isWaiting || a.pendingCompletion
  if (a.stepTotal) return Math.min(waiting ? RUNNING_CAP : 1, isCountOpen(a) ? (a.stepDone ?? 0) / a.stepTotal : 1)
  if (waiting) return 0
  return a.status === 'done' ? 1 : null
}

const ctxOf = (a: AgentRun): number => (a.contextMax ? Math.min(100, Math.round((a.contextTokens / a.contextMax) * 100)) : 0)

const agentSvg = (W: number, a: AgentRun, at: number, hints: ModelHints, usage: UsageReadings): string => {
  const s = tr()
  const tier = tierOf(a.type)
  const color = colorOf(tier)
  const ctx = ctxOf(a)
  const textW = W - 42 - 22
  const meta = [runModel(a, true, hints)]
  if (a.round > 1) meta.push(`${s.attempt} ${a.round}`)
  if (a.status === 'failed') meta.push(s.failed)
  const barW = textW
  const progress = progressOf(a)
  const stats = rowStats(a, usage, at)
  const steps = stepLine(a, at)
  const isAmber = isStill(a, at)
  // That a worker is still, or which round its tester is at, is said whole: the figures beside it give way where there is
  // no room for both.
  const trial = trialNote(a, at)
  const saidWhole = isAmber ? steps : trial ? [a.stepTotal ? stepCount(a) : '', trial].filter(Boolean).join(' · ') : ''
  const isAlone = saidWhole !== '' && textWidth(saidWhole, 11) > barW - textWidth(stats, 11) - 12
  const stepsW = isAlone ? barW : Math.max(0, barW - textWidth(stats, 11) - 12)
  // Without reported steps the bar falls back to the context, drawn grey.
  const fillW = Math.round(barW * (progress ?? ctx / 100))
  const isNeutral = progress === null || isCountLeftOpen(a)
  return svg(
    W,
    66,
    `${crab(0, 14, costumeOf(a.type), false, a.status === 'running')}
<text class="t" x="42" y="18" font-family="${FONT}" font-size="13" font-weight="600">${xml(fitText(a.description || a.type, 13, textW))}</text>
<text x="42" y="34" font-family="${FONT}" font-size="11"><tspan fill="${color}">${xml(tier === 'other' ? a.type : tier)}</tspan><tspan class="s">  ${xml(meta.join('  ·  '))}</tspan></text>
${steps && stepsW > 30 ? `<text ${isAmber ? `fill="${BUDGET_AMBER}"` : `class="${isCountLeftOpen(a) ? 's' : 't'}"`} x="42" y="49" font-family="${FONT}" font-size="11" font-variant-numeric="tabular-nums">${xml(fitText(steps, 11, stepsW))}</text>` : ''}
${isAlone ? '' : `<text class="s" x="${42 + barW}" y="49" text-anchor="end" font-family="${FONT}" font-size="11" font-variant-numeric="tabular-nums">${stats}</text>`}
<rect class="k" x="42" y="55" width="${barW}" height="4" rx="2"/><rect${isNeutral ? ' class="m"' : ''} x="42" y="55" width="${fillW}" height="4" rx="2"${isNeutral ? '' : ` fill="${color}"`}/>
${statusMark(W - 8, 16, a.status, isAmber ? BUDGET_AMBER : color)}
<line class="ln" x1="0" y1="65.5" x2="${W}" y2="65.5"/>`,
  )
}

const plannedSvg = (W: number, p: Planned, hints: ModelHints): string => {
  const tier = plannedTier(p)
  const color = colorOf(tier)
  const textW = W - 42 - 22
  const meta = [plannedModel(p, hints)]
  if (p.after.length) meta.push(`${tr().after} ${p.after.join(', ')}`)
  return svg(
    W,
    46,
    `${crab(0, 6, tier, true)}
<text class="s" x="42" y="18" font-family="${FONT}" font-size="13" font-weight="600">${xml(fitText(`${p.n}. ${p.title}`, 13, textW))}</text>
<text x="42" y="34" font-family="${FONT}" font-size="11"><tspan fill="${color}">${xml(plannedName(p))}</tspan><tspan class="m">  ${xml(meta.filter(Boolean).join('  ·  '))}</tspan></text>
${statusMark(W - 8, 16, 'planned', color)}
<line class="ln" x1="0" y1="45.5" x2="${W}" y2="45.5"/>`,
  )
}

// A line of the list, its own height and the space around it.
const LIST_LINE_H = 32
const listLineSvg = (W: number, line: FlowLine): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${LIST_LINE_H}" viewBox="0 0 ${W} ${LIST_LINE_H}" font-family="${FONT}"><g transform="translate(1,${(LIST_LINE_H - LINE_H) / 2})">${lineMarkup(line, line.isOpen, W - 2)}</g></svg>`

const LINE_GLYPH: Record<NonNullable<FlowLine['mark']>, string> = { delivered: '✓', failed: '✗', underWay: '○' }
const lineText = ({ isOpen, mark, title, figures }: FlowLine): string =>
  [`${isOpen ? '▾' : '▸'}${mark ? ` ${LINE_GLYPH[mark]}` : ''} ${title}`, figures.join(' · ')].filter(Boolean).join('   ')

const compactSvg = (W: number, list: AgentRun[], planned: Planned[], t: ReturnType<typeof totals>, usage: UsageReadings, at: number): string => {
  const icons = [
    ...list.filter(a => a.status === 'running').map(a => ({ k: costumeOf(a.type), c: colorOf(tierOf(a.type)), s: 'running', dim: false })),
    ...list.filter(a => a.status !== 'running').map(a => ({ k: costumeOf(a.type), c: colorOf(tierOf(a.type)), s: a.status, dim: false })),
    ...planned.map(p => ({ k: plannedTier(p), c: colorOf(p.tier), s: 'planned', dim: true })),
  ]
  const fit = Math.max(1, Math.floor((W - 150) / 36))
  const shown = icons.slice(0, fit)
  const more = icons.length - shown.length
  const body = shown
    .map((ic, i) => crab(i * 36, 0, ic.k, ic.dim, ic.s === 'running') + (ic.s === 'running' ? `<circle class="live" cx="${i * 36 + 32}" cy="4" r="3" fill="${ic.c}"/>` : ''))
    .join('')
  const x = shown.length * 36 + (more ? 4 : 0)
  return svg(
    W,
    compactHeight(usage),
    `${joinPixels(body)}${more ? `<text class="s" x="${x}" y="21" font-family="${FONT}" font-size="12">+${more}</text>` : ''}
<text class="s" x="0" y="48" font-family="${FONT}" font-size="11">≈ ${xml(familyCosts(t))}</text>
<text class="s" x="0" y="64" font-family="${FONT}" font-size="11">${xml(familyTokens(t))} · ${fmtTime(t.time)}</text>
${hasPlans(usage) ? `<text class="s" x="0" y="80" font-family="${FONT}" font-size="11">${xml(fitText(planUsageText(usage, at), 11, W))}</text>` : ''}`,
  )
}

const compactHeight = (usage: UsageReadings): number => hasPlans(usage) ? 84 : 68

// --- the circuit: the same rows as `circuit.ts` takes them, in words, colors and figures.

// What a row is doing, with no time in it but for a still worker's: the circuit is drawn again only when something happens.
const chipNote = (a: AgentRun, at: number): string => {
  const s = tr()
  if (a.status === 'failed') return s.failed
  if (a.status === 'done') return isWorkLeft(a) ? s.board.workLeft : isCountLeftOpen(a) ? s.countOpen : s.board.delivered
  const still = stillNote(a, at)
  if (still) return still
  const trial = trialNote(a, at)
  if (trial) return trial
  if (isParked(a)) return s.board.parked
  return (isInLongCall(a, at) ? a.activity : a.stepNote) ?? ''
}

// While Codex works, its relay's open step says what Codex is doing, not what the relay wrote at the launch.
const liveSteps = (a: PastRun): readonly RunStep[] | undefined =>
  a.codexState === 'running' && a.stepNote ? a.stepLog?.map(step => step.endedAt === undefined ? { ...step, note: a.stepNote } : step) : a.stepLog

const circuitTask = (p: PlannedTask, hints: ModelHints): CircuitTask => ({
  key: norm(p.title), title: p.title, after: p.after,
  tag: plannedName(p), color: colorOf(plannedTier(p)), model: plannedModel(p, hints), figure: plannedTier(p),
  ...(p.size ? { size: p.size } : {}),
  ...(p.asks ? { asks: p.asks } : {}),
  ...(p.flowRound === undefined ? {} : { flowRound: p.flowRound }),
})

const circuitRun = (a: PastRun, isLive: boolean, at: number, hints: ModelHints): CircuitRun => {
  const tier = tierOf(a.type)
  const trialTag = trialTagOf(a)
  const previousTest = a.trial?.run && trialTagOf({ ...a, trial: { ...a.trial, run: undefined } })
  const testWhy = whyNoVerdict(a, testerWords())
  return {
    key: norm(a.description), title: a.description || a.type, worker: a.agentId ?? a.id, isLive, isTask: a.isTask,
    ...(a.testOf ? { testOf: taskKey(a), testWorker: a.testOf.agentId, testRound: a.testOf.round, testResult: a.testResult, testFound: a.testFound } : {}),
    ...(trialTag ? { trialTag } : {}), ...(previousTest ? { previousTest } : {}), ...(testWhy ? { testWhy } : {}),
    state: isParked(a) ? 'waiting' : a.status, startedAt: a.startedAt, endedAt: a.endedAt, round: a.round,
    tag: tier === 'other' ? a.type : tier, color: colorOf(tier), model: runModel(a, true, hints), figure: costumeOf(a.type),
    note: chipNote(a, at), count: stepShare(a), progress: progressOf(a),
    ...(isStill(a, at) ? { isStill: true } : {}),
    ...(a.stepLog ? { stepLog: liveSteps(a), ...(a.stepSkipped ? { stepSkipped: a.stepSkipped } : {}) } : {}),
  }
}

const circuitWords = (): CircuitWords => {
  const s = tr()
  const { parked: _, workLeft: _w, ...words } = s.board
  return { ...words, attempt: s.attempt, failed: s.failed, tester: TEST_TAG_WORDS[lang], ruling: RULED_WORDS[lang] }
}

const leadName = (lead: Lead | null | undefined): string => (lead ? [modelName(lead.model), lead.effort].filter(Boolean).join(' · ') : '')

// How every drawing of the workers looks.
const figures = (): Pick<CircuitLook, 'css' | 'figure'> => ({ css: crabCss(), figure: (name, isWalking) => figureSvg(name, dressOf() ?? null, isWalking, 1) })

const circuitTasks = (view: PaneView): CircuitTask[] => boardTasks(view.plan, view.flow).map(p => circuitTask(p, view.models ?? EMPTY_MODELS))

const circuitRuns = (view: PaneView, at: number): CircuitRun[] => {
  const hints = view.models ?? EMPTY_MODELS
  const { rulings: kept = [] } = view
  const tasks = kept.length ? circuitTasks(view) : []
  return [...(view.past ?? []).map(a => circuitRun(a, false, at, hints)), ...view.agents.map(a => circuitRun(a, true, at, hints))].map(run => {
    const ruled = rulingOf(run, tasks, kept)
    return ruled ? { ...run, ruled } : run
  })
}

// The lines of every view: the flow's rounds, and what ran outside it.
const linesIn = (view: PaneView, tasks: CircuitTask[], runs: CircuitRun[], at: number, presses: LinePress[],
  rows = [...(view.past ?? []), ...view.agents]): FlowLines => {
  const course = view.course ?? NO_COURSE
  const outside = outsideOf(view, rows)
  const outsideCost = outside.length ? wholeCost(totals(outside, at, view.usage ?? EMPTY_USAGE)) : undefined
  return linesOf(roundsOf(course, tasks, runs, at), { course, presses, ...(outsideCost === undefined ? {} : { outsideCost }) }, LINE_WORDS[lang])
}

// The list's rows, each group newest first but the planned ones, which are in the plan's order.
type ListRows = { running: AgentRun[]; finished: AgentRun[]; planned: Planned[] }

const developerOf = (tester: AgentRun, rows: readonly AgentRun[]): AgentRun | undefined => {
  const of = tester.testOf
  if (!of) return undefined
  const title = norm(of.title)
  return rows.filter(a => !a.testOf && a.agentId === of.agentId && norm(a.description) === title && a.startedAt <= tester.startedAt
    && (a.endedAt === undefined || a.endedAt >= tester.startedAt))
    .reduce<AgentRun | undefined>((latest, a) => !latest || a.startedAt > latest.startedAt ||
      (a.startedAt === latest.startedAt && a.status === 'running') ? a : latest, undefined)
}

// Put visible testers after their developer, even across status groups and when the worker has been reused.
const withTesters = ({ running, finished }: ListRows, showFinished = true): Pick<ListRows, 'running' | 'finished'> => {
  const visible = showFinished ? [...running, ...finished] : running
  const after = new Map<AgentRun, AgentRun[]>()
  const docked = new Set<AgentRun>()
  for (const tester of visible) {
    const developer = developerOf(tester, visible)
    if (!developer) continue
    after.set(developer, [...(after.get(developer) ?? []), tester])
    docked.add(tester)
  }
  const insert = (rows: AgentRun[]): AgentRun[] => rows.flatMap(a => docked.has(a) ? [] : [a, ...(after.get(a) ?? [])])
  return { running: insert(running), finished: showFinished ? insert(finished) : [] }
}

// The list's rows under the flow's lines: every one under a single line in a flow with rounds; with none, `own` holds
// those that did not run outside the flow. As with a drawing, an error leaves the panel its rows.
const listOf = (view: PaneView, rows: ListRows, at: number, presses: LinePress[]): { own: ListRows; under: { line: FlowLine; rows: ListRows }[] } => {
  try {
    return underLines(view, rows, at, presses)
  } catch {
    return { own: rows, under: [] }
  }
}

const underLines = (view: PaneView, rows: ListRows, at: number, presses: LinePress[]): ReturnType<typeof listOf> => {
  const [tasks, runs] = [circuitTasks(view), circuitRuns(view, at)]
  const { lines } = linesIn(view, tasks, runs, at, presses)
  // The runs are the panel's rows in their order, so a row is told by what it is, not by its title.
  const lineOfRun = new Map(lines.flatMap(l => l.runs.map((r): [CircuitRun, string] => [r, l.key])))
  const all = [...(view.past ?? []), ...view.agents]
  const lineOfRow = new Map(all.flatMap((a, i): [AgentRun, string | undefined][] => (runs[i] ? [[a, lineOfRun.get(runs[i])]] : [])))
  const lineOfTask = new Map(lines.flatMap(l => l.tasks.map((t): [string, string] => [t.key, l.key])))
  const lastRound = lines.findLast(l => !l.isOutside)?.key
  const visible = [...rows.running, ...rows.finished]
  const openLines = new Set(lines.filter(l => l.isOpen).map(l => l.key))
  for (const tester of visible) {
    const developer = developerOf(tester, visible)
    const line = developer && lineOfRow.get(developer)
    if (developer && (line === undefined || openLines.has(line))) lineOfRow.set(tester, line)
  }
  const rowsOf = (line?: string): ListRows => {
    const isHere = (a: AgentRun): boolean => lineOfRow.get(a) === line
    return { running: rows.running.filter(isHere), finished: rows.finished.filter(isHere), planned: rows.planned.filter(p => (lineOfTask.get(norm(p.title)) ?? lastRound) === line) }
  }
  return { own: rowsOf(), under: lines.map(line => ({ line, rows: rowsOf(line.key) })).filter(({ line, rows }) =>
    !line.isOutside || rows.running.length > 0 || rows.finished.length > 0 || line.runs.some(run => run.testOf === undefined)) }
}

// The circuit of what the panel shows, `W` wide: 'empty' with nothing to put on the board, null when it cannot be
// drawn. A broken drawing must never leave the user without a panel, so an error is a null too: the list is drawn.
const circuitOf = (view: PaneView, W: number, at: number, moveAt: number, since: number, presses: LinePress[]): (CircuitDrawing & { alt: string }) | 'empty' | null => {
  try {
    const s = tr()
    const look: CircuitLook = { ...figures(), lead: leadName(view.lead), words: circuitWords(), shell: theme.startsWith('christmas') ? 'ball' : 'egg' }
    const tasks = circuitTasks(view)
    if (!isDrawable(tasks, view.course?.rounds.length)) return null
    const runs = circuitRuns(view, at)
    const board = boardOf(tasks, runs, look.words, linesIn(view, tasks, runs.filter(r => r.testOf === undefined), at, presses,
      [...(view.past ?? []), ...view.agents].filter(a => !a.testOf)))
    if (!board.chips.length && !board.lines.length) return 'empty'
    const drawn = circuit(board, W, look, moveAt, since)
    const count = (...states: string[]): number => board.chips.filter(c => states.includes(c.state)).length
    return drawn && { ...drawn,
      alt: `${s.running} · ${count('running', 'waiting')}, ${s.finished} · ${count('done', 'failed')}, ${s.planned} · ${count('planned')}` }
  } catch {
    return null
  }
}

const isOpenedRun = ({ worker, startedAt }: CardRun, a: AgentRun): boolean => (a.agentId ?? a.id) === worker && (startedAt === undefined || a.startedAt === startedAt)

// The card or the Gantt that is open, `W` wide; null when it cannot be drawn, and the view under it is.
const openedOf = (what: Exclude<Opened, { kind: 'pictures' }>, data: OpenedData, view: PaneView, W: number, at: number, moveAt: number, pressed: { lines: LinePress[]; phase: PhasePress | null }): (GanttDrawing & Pick<WorkerCard, 'hover'> & Partial<Pick<WorkerCard, 'startedAt'>>) | null => {
  try {
    const usage = view.usage ?? EMPTY_USAGE
    const tasks = circuitTasks(view)
    if (!isDrawable(tasks)) return null
    const shared = { tasks, runs: circuitRuns(view, at), durations: data.durations, ...(data.ownDurations ? { ownDurations: data.ownDurations } : {}),
      ...(data.sizeDurations ? { sizeDurations: data.sizeDurations } : {}) }
    const look = { ...figures(), clock: clockTime,
      day: (time: number) => new Date(time).toLocaleDateString(LOCALE[lang], { weekday: 'short' }) }
    const rows = [...(view.past ?? []), ...view.agents]
    if (what.kind === 'gantt') {
      const cost = wholeCost(flowTotals(view, rows, at))
      const money = flowMoney(view)
      return gantt({ ...shared, lines: linesIn(view, tasks, shared.runs, at, pressed.lines).lines, lead: leadName(view.lead), ...(cost === undefined ? {} : { cost }), ...(money ? { money } : {}), ...(view.rates ? { rates: view.rates } : {}),
        ...(pressed.phase ? { phasePress: pressed.phase } : {}),
        ...(data.entry ? { entry: data.entry } : {}), ...(data.overview ? { overview: data.overview } : {}) }, W, { ...look, words: { ...circuitWords(), ...GANTT_WORDS[lang] } }, moveAt)
    }
    // The run the card is about: the one it was opened on, or the last its worker started.
    const row = rows.filter(a => isOpenedRun(what, a)).reduce<AgentRun | undefined>((last, a) => (last && last.startedAt > a.startedAt ? last : a), undefined)
    const { tokens, cost } = row ? rowAccount(row, usage) : {}
    const numbers = { ...(tokens === undefined ? {} : { tokens: fmtTokens(tokens) }), ...(cost === undefined ? {} : { cost: fmtCost(cost) }), ...(row && hasContext(row) ? { context: `${ctxOf(row)}%` } : {}) }
    const family = row && tierOf(row.type) in CODEX_WEARS ? 'codex' : 'claude'
    const share = planShare(cost, view.rates?.[family])
    const path = data.entry?.isFound ? pathOf(data.entry) : undefined
    const outside = new Set(roundsOf(view.course ?? NO_COURSE, tasks, shared.runs, at).outside)
    const card = workerCard({ ...shared, outside, worker: what.worker, ...(what.startedAt === undefined ? {} : { startedAt: what.startedAt }), phasesOf: run => (outside.has(run) ? undefined : path), trailOf: run => (run.worker === what.worker ? data.trail : undefined), numbers, ...(share ? { share: { ...share, family } } : {}), ...(what.origin ? { openedFrom: what.origin } : {}) },
      W, { ...look, words: { ...circuitWords(), ...CARD_WORDS[lang] } }, moveAt)
    return card
  } catch {
    return null
  }
}

// --- terminal drawing: the same rows in text.

const ctxBar = (pct: number, width: number): string => {
  const filled = Math.round((width * pct) / 100)
  return '█'.repeat(filled) + '░'.repeat(Math.max(0, width - filled))
}

const STATUS_GLYPH: Record<string, string> = { running: '●', done: '✓', failed: '✗', planned: '◷' }

// Opens the agents pane, or closes it when it is up; true when it ends up open.
async function togglePane($: EngineInterface, watcher: BacklogWatcher): Promise<boolean> {
  const isOpen = (await $.ui.panes()).some(p => p.id === PANE)
  if (isOpen) {
    await remounted($)
    await $.ui.close({ id: PANE })
    return false
  }
  const at = await $.clock.now()
  await update($, now, () => at)
  // A panel opened afresh has no picker with the focus.
  await update($, picking, () => 0)
  await showPanel($)
  await $.ui.open({ id: PANE, title: tr().pane })
  lookBacklog($, watcher, true)
  return true
}

async function autoOpen($: EngineInterface, key: string): Promise<void> {
  const p = await read($, panel)
  if (p.autoOpenedFor === key) return
  await update($, panel, prev => ({ ...prev, autoOpenedFor: key }))
  if (!(await $.ui.panes()).some(p => p.id === PANE)) await update($, picking, () => 0)
  void $.ui.open({ id: PANE, title: tr().pane })
}

// ---------------------------------------------------------------------------
// Reconcile: an answered turn can leave its worker waiting on background work.
// The roster confirms its finish and settles ghosts lost to a kill or reload.

const LIST_EVERY_MS = 5000

const ENDED: Partial<Record<AgentInfo['status'], AgentRun['status']>> = {
  completed: 'done',
  idle: 'done', // between turns: its turn ended; a later step marks it running again.
  failed: 'failed',
  killed: 'failed',
}

// `listedAt` is when the list was asked for: a run started since may not be in it yet.
const reconciled = (list: AgentRun[], infos: AgentInfo[], listedAt: number, usage: UsageReadings): AgentRun[] => {
  const statusOf = new Map(infos.map((i): [string, AgentInfo['status']] => [i.id, i.status]))
  const unique = new Map<string, AgentRun>()
  for (const a of list) {
    const key = a.agentId || a.id
    const previous = unique.get(key)
    if (!previous || a.startedAt >= previous.startedAt) unique.set(key, a)
  }
  return [...unique.values()].map((a): AgentRun => {
    let relay = isRelayed(a) ? { ...a, status: a.relayStatus ?? a.status, endedAt: a.relayEndedAt ?? a.endedAt } : a
    const listed = relay.agentId && statusOf.get(relay.agentId)
    // A worker that handed back its report is done, whatever the roster still holds
    // for it: a command it left in the background keeps it `waiting` for as long as
    // that command lives. The row says so instead of running on as a ghost.
    if (relay.isHandedBack && relay.status !== 'failed') {
      relay = { ...relay, status: 'done', endedAt: relay.endedAt ?? listedAt, isWaiting: undefined, waitingSince: undefined,
        pendingCompletion: undefined, leftBackground: listed === 'waiting' || undefined }
    } else if (listed === 'waiting' && relay.status !== 'failed') {
      relay = { ...relay, status: 'running', endedAt: undefined, isWaiting: true, waitingSince: relay.waitingSince ?? listedAt,
        pendingCompletion: undefined }
    } else if (relay.status === 'running') {
      const settled = (status: AgentRun['status']): AgentRun => ({ ...relay, status, endedAt: listedAt,
        isWaiting: undefined, waitingSince: undefined, pendingCompletion: undefined })
      // A just-ended turn may have been evicted already, or be a workflow agent
      // absent from this roster. Its answer still settles it in that case.
      if (listed === undefined && relay.pendingCompletion) relay = settled('done')
      else if (!relay.agentId || (listed === undefined && !relay.isWorkflow && relay.startedAt < listedAt)) relay = settled('failed')
      else if (listed && ENDED[listed]) relay = settled(ENDED[listed]!)
    }
    return isRelayed(a) ? relayRun({ ...relay, relayStatus: relay.status, relayEndedAt: relay.endedAt }, usage, listedAt) : relay
  })
}

// The bar's faint layer: the plan's workers running now, as the agents list says. A
// savvy worker is one; so is an agent of any other type running a task of the plan.
// Beside it, the ids of every run the list holds as running, of any type, written only
// when that set changes: the panel reads them to never draw a copy that lacks one.
async function syncRunning($: EngineInterface): Promise<void> {
  const f = await read($, flow)
  const tasks = new Set((f?.tasks ?? []).map(t => norm(t.title)))
  const list = await read($, agents)
  const running = list.filter(a => a.status === 'running' && !a.testOf && (isSavvy(a.type) || tasks.has(norm(a.description)))).length
  if (f && f.running !== running) await update($, flow, prev => (prev ? { ...prev, running } : prev))
  const ids = list.filter(a => a.status === 'running').map(a => a.id).sort()
  if (JSON.stringify(await read($, runningIds)) !== JSON.stringify(ids)) await update($, runningIds, () => ids)
}

// A run whose spawn answered no agentId is keyed on its Agent call's tool_use_id,
// and its loop's events, matched by agentId, would never reach it. The Agent
// call's own record names the agent (`agentId`, or `agent_id` in its older
// spelling): the row takes it, and a record of a run already over settles it.
async function adoptAgentId($: EngineInterface, toolUseId: string | undefined, result: unknown): Promise<void> {
  if (!toolUseId || typeof result !== 'object' || result === null) return
  const record = result as { agentId?: unknown; agent_id?: unknown; status?: unknown }
  const agentId = typeof record.agentId === 'string' && record.agentId ? record.agentId : typeof record.agent_id === 'string' ? record.agent_id : ''
  if (!agentId) return
  const list = await read($, agents)
  if (!list.some(a => a.id === toolUseId && !a.agentId) || list.some(a => a.agentId === agentId)) return
  const at = await $.clock.now()
  await update($, agents, rows =>
    rows.map(a =>
      a.id !== toolUseId || a.agentId
        ? a
        : { ...a, agentId, ...(record.status === 'completed' ? { status: 'done' as const, endedAt: at } : {}) },
    ),
  )
  await syncRunning($)
}

// Module scope is fine: a reload only makes the next tick reconcile at once.
let lastListAt = 0

// The effort an Agent call asks for, by its tool_use_id, while the call is under way:
// the spawn inside it does not carry it, and the engine names a run's effort only at
// its first model request. Module scope is fine: a reload in between leaves the row
// without an effort until that request.
const askedEffort = new Map<string, string>()

// Off by default. Preserve event keys/nesting and routing fields, not message bodies.
const resumeDebugShape = (value: unknown, key = '', depth = 0): unknown => {
  if (typeof value === 'string') return /^(tool|to|summary|description|agentId|parentAgentId|parentId|tool_use_id|turnId|name|model|subagentType|resumedAgentId|teammateId|plugin|tier|kind|hook_event_name|agent_id|agent_type|id|type|status|reason)$/.test(key)
    ? value.slice(0, 500) : { type: 'string', length: value.length }
  if (!value || typeof value !== 'object') return value
  if (depth >= 4) return { keys: Object.keys(value).slice(0, 40) }
  if (Array.isArray(value)) return value.slice(0, 8).map(v => resumeDebugShape(v, key, depth + 1))
  return Object.fromEntries(Object.entries(value).slice(0, 40).map(([k, v]) => [k, resumeDebugShape(v, k, depth + 1)]))
}

async function debugResume($: EngineInterface, event: string, received: unknown, decision: unknown = {}): Promise<void> {
  try {
    if (await $.env.get('SAVVY_PROGRESS_DEBUG_RESUME') !== '1') return
    $.ui.log(`[savvy-progress:resume-debug] ${JSON.stringify({ at: await $.clock.now(), event,
      received: resumeDebugShape(received), decision: resumeDebugShape(decision) })}`, { to: 'debug' })
  } catch { /* Diagnostics must never prevent a send or a resume. */ }
}

const PAST_MAX = 200

// The tasks work is matched to: the board plan, which outlives the flow, as a follow-up often comes after the last
// delivery; the flow's own in state an earlier version saved, which holds no others.
const boardTasks = (kept: PlannedTask[] | undefined, f: Flow | null): PlannedTask[] => (kept?.length ? kept : f?.tasks ?? [])

// A task the call leaves out was accepted: what it asked the user has its yes.
const accepted = ({ asks: _, ...task }: PlannedTask): PlannedTask => task

// Match the atom updater's retry bound while rereading the board and runs on each conflict.
const COURSE_WRITE_ATTEMPTS = 64

const roundTask = ({ title, flowRound }: PlannedTask) => ({ key: norm(title), flowRound })

async function advanceCourse($: EngineInterface, call: Pick<CourseCall, 'round' | 'at' | 'isNewFlow' | 'isFinished'>, sent: PlannedTask[]) {
  const open = sent.map(roundTask)
  const usage = await read($, usageReadings)
  for (let attempt = 0; attempt < COURSE_WRITE_ATTEMPTS; attempt++) {
    const held = await $.state.get(COURSE_STATE)
    const plan = await read($, lastPlan)
    const previous = await read($, flow)
    const board = boardTasks(plan, previous).map(roundTask)
    const rows = [...await read($, agents), ...await read($, past)]
    const started = new Set(rows.map(a => norm(a.description)))
    const step = courseAfter(held.value ?? NO_COURSE, { ...call, board, open, started, spent: flowSpendFrom(usage, rows) })
    const wrote = await $.state.set(COURSE_STATE, step.course, { ifVersion: held.version })
    if (wrote.isSet) return { step, previous, started }
  }
  throw new Error('The flow course changed on every write attempt.')
}

// The board plan once `sent` arrives. The orchestrator leaves out the tasks it has accepted and numbers the others from
// 1 again, so a stored task missing from the call stays if it was `started` (the normalised titles that have a row), and
// goes if it never was: that one was planned away. Stored tasks keep their place, new ones follow.
const mergedPlan = (stored: PlannedTask[], sent: PlannedTask[], started: ReadonlySet<string>): PlannedTask[] => {
  const titles = stored.map(t => norm(t.title))
  // Where a stored task is in the call, by index: the first one left when a title repeats.
  const again = new Map<number, number>()
  const added: number[] = []
  sent.forEach((t, now) => {
    const title = norm(t.title)
    const was = titles.findIndex((other, i) => other === title && !again.has(i))
    if (was < 0) added.push(now)
    else again.set(was, now)
  })
  const rows: { was?: number; now?: number }[] = [
    ...titles.flatMap((title, was) => (again.has(was) || started.has(title) ? [{ was, now: again.get(was) }] : [])),
    ...added.map(now => ({ now })),
  ]

  // Each numbering read into the new one; a link to a task that went, or that never was, reads as none.
  const placeOfStored = new Map(rows.map((r, i) => [r.was, i + 1]))
  const placeOfSent = new Map(rows.map((r, i) => [r.now, i + 1]))
  const links = (after: number[], placeOf: Map<number | undefined, number>): number[] => after.flatMap(n => placeOf.get(n - 1) ?? [])
  return rows.flatMap(({ was, now }, i) => {
    const old = was === undefined ? undefined : stored[was]
    const latest = now === undefined ? undefined : sent[now]
    const task = latest ?? (old && accepted(old))
    if (!task) return []
    // The call speaks for the links between the tasks it holds; those to a task it left out are the stored ones.
    const oldLinks = (old?.after ?? []).filter(n => !latest || !again.has(n - 1))
    const after = [...links(oldLinks, placeOfStored), ...links(latest?.after ?? [], placeOfSent)]
    return [{ ...task, after: after.filter(n => n !== i + 1) }]
  })
}

// The tasks with runs that a call sends again from a later round than theirs: they go there, and leave the one named here.
const movedTasks = (stored: PlannedTask[], sent: PlannedTask[], started: ReadonlySet<string>, rounds: FlowCourse['rounds']): MovedTask[] =>
  stored.filter(t => started.has(norm(t.title)) && isTaskOf(sent, t.title)).flatMap(t => {
    const number = roundOfTask(t, rounds.length)
    const name = rounds[number - 1]?.name
    return number < rounds.length ? [{ title: t.title, number, ...(name === undefined ? {} : { name }) }] : []
  })

const readTasks = async ($: EngineInterface): Promise<PlannedTask[]> => boardTasks(await read($, lastPlan), await read($, flow))

const isTaskOf = (tasks: PlannedTask[], title: string): boolean => tasks.some(t => norm(t.title) === norm(title))

const sizeOf = (tasks: PlannedTask[], title: string): Size | undefined => tasks.find(t => norm(t.title) === norm(title))?.size

// What a further attempt at the same task keeps of its check and of its testers.
const keptProof = (a: AgentRun, title: string): Pick<AgentRun, 'checkPassedAt' | 'checkOutOfSight' | 'checkNotStarted' | 'checkChanges' | 'possibleChanges' | 'openWork' | 'trial'> => {
  if (norm(a.description) !== norm(title)) return {}
  const trial = a.trial && trialKept(a.trial)
  // What it had in the background ends with its run, and nobody tells of it, unless the roster still holds it.
  const { possibleChanges, openWork } = a.leftBackground || a.isWaiting ? a : withEnded(a, (a.openWork ?? []).map(({ id }) => id))
  return { ...(a.checkPassedAt !== undefined ? { checkPassedAt: a.checkPassedAt } : {}),
      ...(a.checkOutOfSight ? { checkOutOfSight: true } : {}),
      ...(a.checkNotStarted ? { checkNotStarted: a.checkNotStarted } : {}),
      ...(a.checkChanges !== undefined ? { checkChanges: a.checkChanges } : {}),
      ...(possibleChanges !== undefined ? { possibleChanges } : {}), ...(openWork ? { openWork } : {}), ...(trial ? { trial } : {}) }
}

// ---------------------------------------------------------------------------
// The tester of a task: what the wait in `tester-run.ts` needs of the session.

const testerWords = () => TESTER_WORDS[lang]

const taskOf = (tasks: PlannedTask[], title: string): PlannedTask | undefined => tasks.find(t => norm(t.title) === norm(title))

const briefOf = (task: PlannedTask | undefined): string | undefined => (testerMode === 'off' ? undefined : task?.tester)

const isHeldAt = (window: BudgetSummary[PlanFamily][PlanWindowKey]): boolean => window !== undefined && window.used >= 100

// Nothing of Claude's starts now: a window is used up, or the user asked to wait for the 5-hour reset. A verdict that only
// asks about the costly tiers holds no tester.
const isClaudeHeld = (usage: UsageReadings, at: number): boolean => {
  if (decisionHolds(usage, 'claude', at)) return false
  const { fiveHour, week } = budgetSummary(usage, at).claude
  return isHeldAt(fiveHour) || isHeldAt(week) || (fiveHour?.cap === 'hold' && (fiveHour.verdict === 'retier' || fiveHour.verdict === 'ask'))
}

// One wait of the panel's own tool. What the tool's hook can last is less in some builds, and it cuts the wait to it.
const WAIT_MS = 20_000
const REFUSAL_LENGTH = 200
const inShort = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, REFUSAL_LENGTH)

const answerIn = (list: AgentRun[], testerId: string): TesterAnswer | undefined => list.find(a => a.trial?.run?.testerId === testerId)?.trial?.run?.answer

const isAnswer = (value: unknown): value is TesterAnswer => typeof value === 'object' && value !== null && 'status' in value && 'text' in value && typeof value.text === 'string'

async function callWait($: EngineInterface, testerId: string, ms: number): Promise<TesterAnswer | undefined> {
  // Its schema is the panel's own, which the engine's types cannot know.
  const { result, deny, isError } = await $.tool.call({ tool: WAIT_TOOL, tester: testerId, ms } as Parameters<EngineInterface['tool']['call']>[0])
  if (deny !== undefined || isError || typeof result !== 'string') throw new Error(deny ?? 'the wait did not answer')
  const answer: unknown = JSON.parse(result)
  return isAnswer(answer) ? answer : undefined
}

/** Whether it was stopped. */
async function stopAgent($: EngineInterface, agentId: string): Promise<boolean> {
  try {
    const { deny, isError } = await $.tool.call({ tool: 'TaskStop', task_id: agentId })
    return deny === undefined && !isError
  } catch { return false }
}

// After so many stops that failed, a tester nobody waits for is left to its own end.
const STOP_TRIES = 5

const testerPort = ($: EngineInterface, worker: AgentRun & { agentId: string }, brief: string, once: Parameters<Parameters<DuringHandIn>[1]>[0]): TesterPort => {
  const isWorker = (a: AgentRun): boolean => a.agentId === worker.agentId && a.startedAt === worker.startedAt
  const spawnTester = async (prompt: string): ReturnType<TesterPort['start']> => {
    try {
      // The `agent.spawn` hook gives the tester its row, and its worker's the tester's id.
      const { deny, agentId } = await $.agent.spawn({ subagentType: TESTER_TYPE, description: `${testerWords().tester} · ${worker.description}`, prompt, parentAgentId: worker.agentId })
      return deny === undefined && agentId ? { id: agentId } : { refused: inShort(deny ?? '') }
    } catch (error) {
      return { refused: inShort(error instanceof Error ? error.message : String(error)) }
    }
  }
  return {
    now: () => $.clock.now(),
    move: async change => {
      const at = await $.clock.now()
      // Set on every run of the updater, which may run again on a conflict.
      let next: HandIn | undefined
      await update($, agents, list => {
        const developer = list.find(isWorker)
        const step = developer && change(developer.trial, changesOf(developer))
        next = step
        if (!step) return withSign(list, worker.agentId, at)
        const trying = developer?.trial?.run
        const endedTester = trying?.testerId && (!step.trial.run || runKeyOf(step.trial.run) !== runKeyOf(trying)) ? trying.testerId : undefined
        const result = testerResultAfter(step)
        const found = step.kind === 'settled' ? testerFindings(step.outcome) : undefined
        return withSign(list.map(a => a === developer ? { ...a, trial: step.trial }
          : endedTester !== undefined && a.agentId === endedTester ? { ...a, testResult: result, ...(found ? { testFound: found } : {}) } : a), worker.agentId, at)
      })
      return next
    },
    readKey: path => $.fs.read(path).catch(async error => {
      if (await $.fs.exists(path)) throw error
      return undefined
    }),
    obstacle: async () => {
      if (!(await $.fs.read(brief).catch(() => '')).trim()) return testerWords().noBrief(brief)
      if (isClaudeHeld(await read($, usageReadings), await $.clock.now())) return testerWords().budgetHeld
      try {
        await callWait($, '', 0)
      } catch { return testerWords().noWait }
      // One of an attempt before this may still be at the old work.
      for (const a of await read($, agents)) if (a.agentId && a.testOf?.agentId === worker.agentId && a.status === 'running' && !a.isHandedBack) await stopAgent($, a.agentId)
      return undefined
    },
    start: (prompt, run) => once(run, () => spawnTester(prompt)),
    wait: (testerId, most) => callWait($, testerId, Math.min(WAIT_MS, most)),
    isAtWork: async testerId => {
      try {
        const listed = (await $.agent.list()).find(i => i.id === testerId)
        return listed !== undefined && !ENDED[listed.status]
      } catch { return true }
    },
    stop: async testerId => { await stopAgent($, testerId) },
  }
}

// What a worker that hands in is told instead, when its tester has found defects; a tester that cannot be had, or an error
// here, holds no report.
async function defectsFor($: EngineInterface, agentId: string, during: DuringHandIn, report: unknown, again: string): Promise<string | undefined> {
  try {
    const worker = (await read($, agents)).find(a => a.agentId === agentId)
    const brief = worker && briefOf(taskOf(await readTasks($), worker.description))
    if (!worker || !brief) return undefined
    const outcome = await during(agentId, once => triedReport(testerPort($, { ...worker, agentId }, brief, once), brief, typeof report === 'string' && isDisputing(report)))
    return outcome && refusalOf(outcome, testerWords(), again)
  } catch { return undefined }
}

// How many times a report is sent back for its check: after that it is delivered as not verified.
const CHECK_RETURNS_MAX = 2

// Why the task's check could not start at its last run. A check corrected since is another command: nothing is known of it.
const whyNotStarted = (a: AgentRun, check: string): string | undefined =>
  a.checkNotStarted?.check === check ? a.checkNotStarted.reason : undefined

// The row's task has a check and nothing says it passed, that it ran where its outcome is not seen, or that it cannot start.
const isCheckOwed = (a: AgentRun, title: string, check: string): boolean => norm(a.description) === norm(title) &&
  a.checkPassedAt === undefined && !a.checkOutOfSight && whyNotStarted(a, check) === undefined && (a.checkRefusals ?? 0) < CHECK_RETURNS_MAX

// What a resumed worker's row becomes under the title it was resumed with. A worker on a
// task of the plan, sent a title that is no task, does a further attempt at its task: the row
// keeps the task's title and the one sent is its note.
const nextTask = (a: AgentRun, title: string, tasks: PlannedTask[]): Pick<AgentRun, 'description' | 'round' | 'stepNote'> => {
  if (norm(title) === norm(a.description)) return { description: title, round: a.round + 1 }
  return isTaskOf(tasks, a.description) && !isTaskOf(tasks, title)
    ? { description: a.description, round: a.round + 1, stepNote: title } : { description: title, round: 1 }
}

// The host wakes a worker whose background work is over with a resume, as SendMessage does with a next task: here no title
// waits for it, and it was between two turns or had left that work behind at its report. Its run goes on.
const isWoken = (a: AgentRun): boolean => !a.nextTitle && (isWorkLeft(a) ||
  (a.status === 'running' && (a.isWaiting === true || a.pendingCompletion === true || (a.relayStatus !== undefined && a.relayStatus !== 'running'))))

const awake = (a: AgentRun, model: string): AgentRun =>
  ({ ...a, model, status: 'running', endedAt: undefined, isWaiting: undefined, waitingSince: undefined, pendingCompletion: undefined,
    isHandedBack: undefined, leftBackground: undefined, ...(isRelayed(a) ? { relayStatus: 'running', relayEndedAt: undefined } : {}) })

// The relay's Codex job goes by a new name at each of its runs, also within one of the relay's.
const withStatusName = ({ codexStatus, codexBefore = [] }: AgentRun, name: string): Pick<AgentRun, 'codexStatus' | 'codexBefore'> =>
  !codexStatus || codexStatus === name ? { codexStatus: name } : { codexStatus: name, codexBefore: [...codexBefore.filter(n => n !== name), codexStatus] }

// A resume starts the row over: the row as it was goes to `past`, ended, without what only
// a live run has. Its id gains its start, as the live row keeps the old one.
const retired = (a: AgentRun, at: number, tasks: PlannedTask[]): PastRun => {
  const { nextTitle: _, isWaiting: _w, waitingSince: _s, pendingCompletion: _p, activity: _a, activityId: _i, activityAt: _t,
    signAt: _g, toldSignAt: _o, codexMark: _m, codexState: _c, relayStatus: _r, relayEndedAt: _e, ledger: _l, isBilled: _b, trial: _n, ...row } = a
  // A tester still at it will tell nobody now.
  const { tag, ...standing } = trialTagOf({ ...a, isHandedBack: true }) ?? {}
  const why = whyNoVerdict(a, testerWords())
  return { ...row, id: `${a.id}@${a.startedAt}`, status: a.status === 'failed' ? 'failed' : 'done', endedAt: a.endedAt ?? at,
    ...(tag?.kind === 'disputed' || tag?.kind === 'noVerdict' || tag?.kind === 'untrusted' ? { testDecision: tag.kind, testStanding: { ...standing, ...(why ? { why: inShort(why) } : {}) } } : {}),
    ...(isTaskOf(tasks, a.description) ? { isTask: true } : {}) }
}

async function keepPast($: EngineInterface, replaced: AgentRun | undefined, at: number, tasks: PlannedTask[]): Promise<void> {
  if (replaced && hasClaudeUsage(replaced)) await update($, past, rows => [...rows, retired(replaced, at, tasks)].slice(-PAST_MAX))
}

// A resumed worker's queued title starts a row at its next model turn, not at a further step of the one under way.
const isQueuedTaskDue = (a: AgentRun, turnId: string, index: number): boolean =>
  Boolean(a.nextTitle) && ((a.relayStatus ?? a.status) !== 'running' || (index === 0 && a.turnId !== turnId))

// SendMessage can reuse an agent directly, without an agent.spawn event.
// Consume its title on a new model turn, before requesting the model or usage. `reading` is the agent's total at that
// moment: what was billed until then is the replaced row's.
async function beginQueuedTask($: EngineInterface, agentId: string, turnId: string, index: number, recorder: Recorder, reading: LedgerReading | undefined): Promise<void> {
  const at = await $.clock.now()
  const tasks = await readTasks($)
  // Set on every run of the updater, which may run again on a conflict.
  let replaced: AgentRun | undefined
  await update($, agents, list => {
    replaced = undefined
    return withSign(list.map(a => {
      if (a.agentId !== agentId) return a
      if (!a.nextTitle || !isQueuedTaskDue(a, turnId, index)) return a.turnId === turnId ? a : { ...a, turnId }
      replaced = billed(a, reading)
      const ledger = startAfter(replaced)
      const task = nextTask(a, a.nextTitle, tasks)
      return { id: a.id, agentId: a.agentId, type: a.type, ...task, ...keptProof(a, task.description),
        ...(a.name ? { name: a.name } : {}), model: a.model, ...(a.effort ? { effort: a.effort } : {}),
        turnId, status: 'running', startedAt: at, contextMax: a.contextMax, contextTokens: 0, tokens: 0, costUsd: 0, steps: 0,
        ...(ledger ? { ledger } : {}), ...(a.isWorkflow ? { isWorkflow: true } : {}), ...(a.parentId ? { parentId: a.parentId } : {}) }
    }), agentId, at)
  })
  if (replaced) {
    await recordFinished($, recorder, replaced)
    await keepPast($, replaced, at, tasks)
    await update($, now, () => at)
    await syncRunning($)
    await showPanel($)
  }
}

async function clearDone($: EngineInterface): Promise<void> {
  await update($, agents, list => clearFinished(list))
  await update($, past, rows => clearFinished(rows))
  await pruneTrails($)
  const shownNow = await read($, opened)
  const what = shownNow?.kind === 'pictures' ? shownNow.card : shownNow
  if (what?.kind !== 'worker') return
  const isKept = [...await read($, agents), ...await read($, past)].some(a => !a.isCleared && isOpenedRun(what, a))
  if (!isKept) await update($, opened, () => null)
}

async function pruneTrails($: EngineInterface): Promise<void> {
  try {
    const kept = new Set([...await read($, agents), ...await read($, past)].filter(a => !a.isCleared).map(a => a.agentId ?? a.id))
    await update($, trails, all => Object.fromEntries(Object.entries(all).filter(([worker]) => kept.has(worker))))
  } catch { /* Recording must never affect the flow. */ }
}

async function reconcile($: EngineInterface, stoppingAgentId?: string): Promise<void> {
  const listedAt = await $.clock.now()
  lastListAt = listedAt
  const askedAt = await nextReadingAt($)
  const infos = await $.agent.list()
  if (stoppingAgentId) await debugResume($, 'agent.list:stop', infos.filter(a => a.id === stoppingAgentId || a.parentId === stoppingAgentId),
    { agentId: stoppingAgentId })
  const usage = await read($, usageReadings)
  const totals = new Map(infos.map(i => [i.id, readingOf(i.cost, askedAt)]))
  await update($, agents, list => reconciled(list.map(a => billed(a, a.agentId ? totals.get(a.agentId) : undefined)), infos, listedAt, usage))
  await syncRunning($)
}

const describeBudgetPolicies = (usage: UsageReadings, at: number): string => {
  const s = tr()
  const capText = (family: PlanFamily): string => {
    const cap = budgetCap(usage, family)
    return cap ? `, ${s.cap[cap].full}` : ''
  }
  return [`${s.budget}: ${PLAN_FAMILIES.map(family => `${FAMILY_NAME[family]} ${s.policy[budgetPolicy(usage, family)]}${capText(family)}`).join(' · ')}.`,
    ...PLAN_FAMILIES.filter(family => decisionHolds(usage, family, at)).map(family =>
      s.goUntil(FAMILY_NAME[family], formatPlanTimestamp(usage.decisions![family]!.until, true, at, { locale: LOCALE[lang] })))].join(' ')
}

// The command takes each argument in either language.
const BUDGET_ARGS: Readonly<Record<string, BudgetPolicy | 'once'>> = {
  within: 'within', full: 'full', pace: 'pace', once: 'once', entro: 'within', pieno: 'full', ritmo: 'pace', 'una-volta': 'once', unavolta: 'once',
}

async function runBudgetCommand($: EngineInterface, e: CommandRunInput): Promise<{ text: string }> {
  const args = e.args.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const at = await $.clock.now()
  if (!args.length) return { text: describeBudgetPolicies(await read($, usageReadings), at) }
  const [family, asked] = args
  const known = PLAN_FAMILIES.find(value => value === family)
  const policy = Object.hasOwn(BUDGET_ARGS, asked ?? '') ? BUDGET_ARGS[asked!] : undefined
  if (args.length !== 2 || !known || !policy) return { text: tr().budgetUsage }
  // once is the user's yes until the next reset; the policy stays. Observations and the other family survive.
  await update($, usageReadings, prev => policy === 'once' ? decideBudget(prev, known, at, 'user')
    : { ...prev, policies: { ...prev.policies, [known]: policy } })
  await showPanel($, true)
  $.ui.invalidate('ui.render')
  return { text: describeBudgetPolicies(await read($, usageReadings), at) }
}

// The host accepts text results; both tools expose the same compact JSON line, and the tiers'
// record on a line of its own once a tier has a finished task.
const formatBudgetText = (budget: BudgetSummary): string => `budget: ${JSON.stringify(budget)}`

async function recordLine($: EngineInterface, at: number): Promise<string | undefined> {
  // The answer is worth more than its record: it goes without where that cannot be told.
  try { return estimatesLine(ALL_TIERS, await read($, runs), ratesOf(await read($, planRates), at).claude ?? {}) } catch { return undefined }
}

async function budgetLines($: EngineInterface): Promise<string> {
  const usage = await read($, usageReadings), at = await $.clock.now()
  const estimates = await recordLine($, at)
  const workers = workersLine((await read($, agents)).filter(a => a.status === 'running' && !a.testOf && isSavvy(a.type))
    .map(a => ({ title: a.description || a.type, steps: stepShare(a), note: a.stepNote, silentMs: silenceOf(a, at) })))
  return [formatBudgetText(budgetSummary(usage, at)), ...(estimates ? [estimates] : []), ...(workers ? [workers] : [])].join('\n')
}

// ---------------------------------------------------------------------------
// The main session, which reads no panel, is told of a worker that has gone still.

// A flow followed by the panel, and a worker of it that nobody was told of. A workflow's agent is in no roster and takes
// neither a message nor a stop.
const isToTell = (a: AgentRun, at: number): boolean => Boolean(a.agentId) && !a.isWorkflow && isStill(a, at) && !isTold(a)

// Those the engine still has at work: a row restored from an earlier session is not one, whatever it says.
async function listedAtWork($: EngineInterface): Promise<ReadonlySet<string>> {
  try {
    return new Set((await $.agent.list()).filter(i => !ENDED[i.status]).map(i => i.id))
  } catch { return new Set() }
}

const stillWorker = (a: AgentRun, trail: Trail | undefined, at: number): StillWorker => ({
  title: a.description || a.type, tier: bareType(a.type), agentId: a.agentId ?? a.id, silentMs: silenceOf(a, at) ?? 0,
  call: a.activity, command: trail?.last.findLast(action => action.kind === 'cmd')?.what, note: a.stepNote,
})

async function isSubmitted($: EngineInterface, text: string): Promise<boolean> {
  try {
    // Into the running turn at its next step, or in a turn of its own when the session is idle; it interrupts nothing.
    return (await $.prompt.submit({ text, wait: false })).drop === undefined
  } catch { return false }
}

/** One notice for all the workers found still together; whether it was refused. Marked in the state before it goes, so that
 * neither the next tick nor a reload tells of the same silence again; what it says is put together before the mark, as an
 * error after it would lose the notice. */
async function tellStill($: EngineInterface): Promise<'refused' | undefined> {
  const at = await $.clock.now()
  const followed = await read($, flow)
  const due = followed && !followed.isFinished ? (await read($, agents)).filter(a => isToTell(a, at)) : []
  if (!due.length) return undefined
  const live = await listedAtWork($)
  const listed = due.filter(a => live.has(a.agentId ?? ''))
  if (!listed.length) return undefined
  const did = await read($, trails)
  const told = new Map(listed.map(a => [a.agentId, stillWorker(a, did[a.agentId ?? a.id], at)]))
  const isTelling = (a: AgentRun): boolean => isToTell(a, at) && told.has(a.agentId)
  // Set on every run of the updater, which may run again on a conflict.
  let still: AgentRun[] = []
  await update($, agents, list => {
    still = list.filter(isTelling)
    return list.map(a => (isTelling(a) ? { ...a, toldSignAt: a.signAt } : a))
  })
  if (!still.length) return undefined
  if (await isSubmitted($, noticeOf(still.flatMap(a => told.get(a.agentId) ?? [])))) return undefined
  const untold = new Map(still.map(a => [a.agentId, a.signAt]))
  await update($, agents, list => list.map(a => (a.toldSignAt !== undefined && untold.get(a.agentId) === a.toldSignAt ? { ...a, toldSignAt: undefined } : a)))
  return 'refused'
}

// ---------------------------------------------------------------------------
// The backlog entry a flow works on: measured from when a flow first names it until the flow finishes, whatever
// titles the plan takes meanwhile (`spent.ts`). Naming an entry starts the register reads.

async function entryReading($: EngineInterface, rows: AgentRun[]): Promise<EntryReading> {
  const usage = await read($, usageReadings)
  // As the runs already recorded left each session, and as its status says now: the more of the two.
  const codexUsd = { ...(await read($, recordedRuns)).codexUsd }
  for (const row of rows) {
    for (const { session, cost } of codexSessions(row, usage)) codexUsd[session] = Math.max(codexUsd[session] ?? 0, cost ?? 0)
  }
  return { at: await $.clock.now(), claudeUsd: usage.spentUsd?.claude ?? 0, codexUsd, runs: rows }
}

function lookBacklog($: EngineInterface, watcher: BacklogWatcher, immediate = false): void {
  watcher.look({
    clock: () => $.clock.now(),
    target: async () => {
      const entry = await read($, entryPanel)
      if (entry) return { ...entry, kind: 'entry' }
      if ((await read($, entryLog))?.current) return undefined
      const project = rootPath(await $.session.root())
      const held = await read($, overviewPanel)
      return { ...(held?.project === project ? held : { project, snapshot: null, paths: [] }), kind: 'overview' }
    },
    isOpen: async () => (await read($, opened))?.kind === 'gantt' && (await $.ui.panes()).some(p => p.id === PANE && p.isPlaced),
    fs: { stat: path => $.fs.stat(path), read: path => $.fs.read(path) },
    apply: async (target, files, isCurrent) => {
      if (target.kind === 'overview') {
        if (!files || 'before' in files) return
        await update($, overviewPanel, current => {
          if (!isCurrent()) return current
          const next = { project: target.project, snapshot: files.snapshot === undefined ? target.snapshot : files.snapshot, paths: files.paths }
          return JSON.stringify(current) === JSON.stringify(next) ? current : next
        })
        if (isCurrent()) await showPanel($, false, isCurrent)
        return
      }
      const work = (await read($, entryLog))?.current
      const cost = work && entryCost(settled(work, await entryReading($, [...await read($, agents), ...await read($, past)])))
      await update($, entryPanel, current => {
        if (!isCurrent() || !current) return current
        const next = { ...current, ...(files && 'before' in files ? { snapshot: files.snapshot ?? current.snapshot, paths: files.paths } : {}), cost: work ? cost : current.cost }
        return JSON.stringify(current) === JSON.stringify(next) ? current : next
      })
      await settlePhasePress($, target)
      if (isCurrent()) await showPanel($, false, isCurrent)
    },
  }, immediate)
}

// The popup of a phase closes once its entry, or its stop, is no longer there. `before` is the entry it was opened on.
async function settlePhasePress($: EngineInterface, before: EntryPanel | null): Promise<void> {
  if (!(await read($, phasePress))) return
  const held = await read($, entryPanel)
  const isSame = held && before && isSameEntry({ project: held.project, id: held.snapshot.id }, { project: before.project, id: before.snapshot.id })
  const phases = isSame && held.snapshot.isFound ? held.snapshot.phases : []
  await update($, phasePress, press => (press && hasPressed(phases, press) ? press : null))
}

// The entry after a `progress` call, and the lines the call's answer gains. `reading` is taken before a new flow clears
// the rows.
async function followEntry($: EngineInterface, input: ProgressInput, prev: Flow | null, log: EntryLog | null,
  reading: EntryReading, resetLook: () => void): Promise<string[]> {
  const previous = await read($, entryPanel)
  const named = namedEntry(input.entry)
  const notice = input.entry !== undefined && !named ? [tr().ignoredEntry] : []
  const isFinished = input.finished === true
  const isNew = isNewFlow(prev, input)
  if (!log && !previous && !named) return notice
  if (isFinished && !log && previous && input.title === undefined &&
    (!named || isSameEntry({ id: named.id, project: named.project ?? previous.project }, { id: previous.snapshot.id, project: previous.project }))) return notice
  // The project is named once: an entry named again without it is the one already known.
  const project = named && (named.project ?? entriesOf(log).find(work => work.id === named.id)?.project ?? rootPath(await $.session.root()))
  const entry = named && project !== undefined ? { ...named, project } : undefined
  const kept = previous && (!entry || isSameEntry(entry, { project: previous.project, id: previous.snapshot.id })) ? previous : undefined
  const needsBefore = entry && !entriesOf(log).some(work => isSameEntry(work, entry))
  const files = entry && (needsBefore || !kept) ? await readEntry(entry, kept, { exists: path => $.fs.exists(path), read: path => $.fs.read(path) }) : undefined
  const { log: next, lines, display } = followed(log, { entry, before: files?.before, isNew, isFinished }, reading)
  if ((log || entry) && (named || isNew || isFinished)) await update($, entryLog, () => next)
  const nextPanel = entry ? { ...panelFor(entry, kept, files), ...display }
    : isNew ? null : kept && display ? { ...kept, ...display } : kept ?? null
  if (files || (previous && !nextPanel)) resetLook()
  if (JSON.stringify(previous) !== JSON.stringify(nextPanel)) {
    await update($, entryPanel, () => nextPanel)
    await settlePhasePress($, previous)
    if ((await read($, opened))?.kind === 'gantt') {
      const hadOverview = !previous && Boolean((await read($, overviewPanel))?.snapshot)
      await showPanel($, named !== undefined && (hadOverview || previous?.phase !== nextPanel?.phase))
    }
  }
  return [...lines, ...notice]
}

async function readBudgetResult($: EngineInterface): Promise<{ result: string }> {
  return { result: await budgetLines($) }
}

// What the user picked or typed in an AskUserQuestion dialog: the values of its stored `answers` (and any notes in
// `annotations`), never the result's text, which carries the question the model wrote.
const askedAnswers = (record: unknown): string[] => {
  const { answers, annotations } = (record && typeof record === 'object' ? record : {}) as { answers?: unknown; annotations?: unknown }
  const values = (value: unknown): unknown[] => value && typeof value === 'object' ? Object.values(value) : []
  return [...values(answers), ...values(annotations).map(note => (note as { notes?: unknown } | null)?.notes)]
    .filter((text): text is string => typeof text === 'string' && Boolean(text.trim()))
}

// What the user has written this session, one entry per user message: their own text, or what they answered in an
// AskUserQuestion dialog. Every other tool result is no words of theirs, and neither are the panel's own notices.
export const userWordsOf = (messages: readonly SessionMessage[]): string[] => {
  const asked = new Map<string, unknown>()
  const said: string[] = []
  for (const m of messages) {
    if (m.role === 'assistant') {
      for (const use of m.toolUses ?? []) if (use.tool === 'AskUserQuestion') asked.set(use.tool_use_id, use.result)
      continue
    }
    if (!m.toolResults?.length) {
      const text = withoutNotices(m.text)
      if (text.trim()) said.push(text)
      continue
    }
    const answers = m.toolResults.filter(r => asked.has(r.tool_use_id) && !r.isError)
      .flatMap(r => askedAnswers(r.result ?? asked.get(r.tool_use_id)))
    if (answers.length) said.push(answers.join('\n'))
  }
  return said
}

async function userWords($: EngineInterface): Promise<string[]> {
  try {
    return userWordsOf(await $.session.messages())
  } catch {
    return []
  }
}

const normalized = (text: string): string => text.toLowerCase().replace(/[\s"'“”‘’«»]+/g, ' ').trim()

// The gate said ask just now: remember when, and how many user messages came before, so only a later one can answer it.
async function noteRefusal($: EngineInterface, scope: { family: PlanFamily } | { tier: string }): Promise<void> {
  const refusal: GateRefusal = { at: await $.clock.now(), userMessages: (await userWords($)).length }
  await update($, usageReadings, prev => ({ ...prev, refusals: 'family' in scope
    ? { ...prev.refusals, families: { ...prev.refusals?.families, [scope.family]: refusal } }
    : { ...prev.refusals, tiers: { ...prev.refusals?.tiers, [scope.tier]: refusal } } }))
}

// The words a yes quotes must come from a user message submitted after the gate's latest refusal for that scope;
// with no refusal yet, from any user message. Undefined when they do, else the message to refuse with.
async function quoteFault($: EngineInterface, answer: string, since: GateRefusal | undefined): Promise<string | undefined> {
  const said = await userWords($)
  const quote = normalized(answer)
  const found = (messages: string[]): boolean => messages.some(text => normalized(text).includes(quote))
  if (!quote || !found(said)) return tr().badAnswer
  return !since || found(said.slice(since.userMessages)) ? undefined : tr().staleAnswer
}

async function recordTopTier($: EngineInterface, e: Record<string, unknown>): Promise<{ result: string } | { deny: string }> {
  const tier = typeof e.tier === 'string' ? TOP_TIER_NAMES[e.tier] : undefined
  if (!tier || (e.family !== undefined && e.family !== TOP_TIERS[tier]!.family)) return { deny: tr().badTier }
  if (typeof e.answer !== 'string' || !e.answer.trim()) return { deny: tr().badAnswer }
  const uses = e.uses === undefined ? 1 : e.uses
  if (uses !== 'session' && !(typeof uses === 'number' && Number.isInteger(uses) && uses >= 1)) return { deny: tr().badUses }
  const fault = await quoteFault($, e.answer, (await read($, usageReadings)).refusals?.tiers?.[tier])
  if (fault) return { deny: fault }
  const at = await $.clock.now()
  await update($, usageReadings, prev => allowTopTier(prev, tier, at, e.answer as string, uses as number | 'session'))
  const s = tr()
  return { result: s.topDecided(TOP_TIERS[tier]!.name, uses === 'session' ? s.topUsesSession : uses === 1 ? s.topUsesOne : s.topUsesMany(uses as number)) }
}

async function recordDecision($: EngineInterface, e: Record<string, unknown>): Promise<{ result: string } | { deny: string }> {
  // A worker cannot open the gate it is held by: only the main session records the user's answer.
  if (e.agentId) return { result: tr().ignoredDecision }
  if (e.cap !== undefined && (e.tier !== undefined || e.policy !== undefined)) return { deny: tr().mixedCap }
  if (e.tier !== undefined) return recordTopTier($, e)
  const family = PLAN_FAMILIES.find(value => value === e.family)
  if (!family) return { deny: tr().badFamily }
  if (e.policy !== undefined && e.policy !== 'pace') return { deny: tr().badPolicy }
  const cap = FIVE_HOUR_CAPS.find(value => value === e.cap)
  if (e.cap !== undefined && !cap) return { deny: tr().badCap }
  if (typeof e.answer !== 'string' || !e.answer.trim()) return { deny: tr().badAnswer }
  const fault = await quoteFault($, e.answer, (await read($, usageReadings)).refusals?.families?.[family])
  if (fault) return { deny: fault }
  const at = await $.clock.now()
  if (e.policy !== undefined) {
    // The user's standing word: the policy persists until they change it, unlike a yes that ends at a reset.
    await update($, usageReadings, prev => ({ ...prev, policies: { ...prev.policies, [family]: 'pace' } }))
    return { result: tr().pacing(FAMILY_NAME[family]) }
  }
  if (cap) {
    // Like a policy, the user's word on the 5-hour cap persists until they change it.
    await update($, usageReadings, prev => ({ ...prev, caps: { ...prev.caps, [family]: cap } }))
    return { result: tr().capped(FAMILY_NAME[family], cap) }
  }
  await update($, usageReadings, prev => decideBudget(prev, family, at, 'orchestrator', e.answer as string))
  return { result: tr().decided(FAMILY_NAME[family], (await read($, usageReadings)).decisions![family]!.until) }
}

// Only the order of the writes, one after the other: what is recorded is in the state, which a reload keeps.
type Recorder = { writing: Promise<void> }

// Its run is over: it failed or was stopped, or no answer waits for the roster and no background work of its own holds it.
const isSettled = (a: AgentRun): a is AgentRun & { endedAt: number } =>
  a.endedAt !== undefined && (a.status === 'failed' || (a.status === 'done' && !a.pendingCompletion && !a.isWaiting))

// A relay's model and cost are its Codex's, the relay's own cost with it. A round that ran no Codex keeps the model of the
// task's earlier ones, and the relay's own where Codex was never seen.
// `testersUsd` is what its testers cost, which is the task's too.
function endedRun({ id, isStopped }: Pick<EndedRun, 'id' | 'isStopped'>, row: AgentRun & { endedAt: number }, known: RecordedTask | undefined, countedUsd: Recorded['codexUsd'], usage: UsageReadings, size: Size | undefined, testersUsd: number): EndedRun {
  const tier = tierOf(row.type), isRelay = tier in CODEX_WEARS
  const uses = isRelay ? codexUses(row, usage) : []
  const codexModel = isRelay ? (row.codexStatus && usage.statuses[row.codexStatus]?.model) || row.codexModel || (known?.tier === tier ? known.sample.model : '') : ''
  return { id, isStopped, tier, endedAt: row.endedAt, ms: Math.max(0, row.endedAt - row.startedAt),
    model: codexModel || row.model, sentBack: row.checkRefusals ?? 0, usd: row.costUsd + testersUsd,
    codexUsd: uses.reduce((sum, { session, cost }) => sum + Math.max(0, (cost ?? 0) - (session ? countedUsd[session] ?? 0 : 0)), 0),
    isPriced: row.costUsd > 0 && (!isRelay || (uses.length > 0 && uses.every(use => use.cost !== undefined))), ...(size ? { size } : {}) }
}

async function recordRun($: EngineInterface, row: AgentRun & { endedAt: number }): Promise<void> {
  const { tasks, codexUsd } = await read($, recordedRuns)
  const end = { id: `${row.agentId ?? row.id}@${row.startedAt}`, isStopped: row.status === 'failed' }
  if (Object.values(tasks).some(task => isCounted(task, end))) return
  const title = norm(row.description)
  const known = Object.hasOwn(tasks, title) ? tasks[title] : undefined
  const usage = await read($, usageReadings)
  const testersUsd = [...await read($, agents), ...await read($, past)].filter(a => a.testOf?.agentId === row.agentId && a.startedAt >= row.startedAt && a.startedAt <= row.endedAt)
    .reduce((sum, a) => sum + a.costUsd, 0)
  const { task, tier, sample, earlier } = recordedAfter(known, endedRun(end, row, known, codexUsd, usage, sizeOf(await readTasks($), row.description), testersUsd))
  for (let attempt = 0; attempt < STORE_TRIES; attempt++) {
    const held = await $.store.get('runs', { isVersioned: true })
    const next = withSample(runsFrom(held.value), tier, sample, earlier)
    if (!(await $.store.set('runs', next, { ifVersion: held.version })).isSet) continue
    await update($, recordedRuns, (prev): Recorded => ({
      tasks: { ...prev.tasks, [title]: task },
      codexUsd: codexSessions(row, usage).reduce((all, { session, cost }) => ({ ...all, [session]: Math.max(all[session] ?? 0, cost ?? 0) }), prev.codexUsd),
    }))
    await update($, runs, () => next)
    return
  }
}

// `replaced`: a row about to be retired, which the list no longer holds.
async function recordFinished($: EngineInterface, recorder: Recorder, replaced?: AgentRun): Promise<void> {
  recorder.writing = recorder.writing.then(async () => {
    for (const row of [...(replaced ? [replaced] : []), ...await read($, agents)]) if (!row.testOf && isSettled(row)) await recordRun($, row)
  }).catch(() => undefined)
  return recorder.writing
}

// ---------------------------------------------------------------------------
// The reminder to open a flow for the next work, while savvy flow is on. It is worth less than what it comes with: a fault
// here leaves that as it was.

async function reminderAt($: EngineInterface, stepOf: (held: Reminders, isIdle: boolean) => ReminderStep): Promise<string | undefined> {
  try {
    const isIdle = await isBetweenFlows($)
    const held = await read($, reminders)
    if (stepOf(held, isIdle).reminders === held) return undefined
    // Set on every run of the updater, which may run again on a conflict.
    let isDue = false
    await update($, reminders, current => {
      const step = stepOf(current, isIdle)
      isDue = step.isDue
      return step.reminders
    })
    return isDue ? STANDING_WORDS[lang].reminder : undefined
  } catch {
    return undefined
  }
}

// The answer of a call that was work, with the reminder beside it when it is due.
async function withReminder<Answer extends ToolCallResult>($: EngineInterface, answer: Answer, work: 'edit' | 'worker'): Promise<Answer> {
  const reminder = await reminderAt($, (held, isIdle) => afterWork(held, isIdle, work))
  return reminder === undefined ? answer : { ...answer, context: [...(answer.context ?? []), reminder] }
}

// `stepOf` decides from what is kept as it writes: a stop may have landed meanwhile.
async function setStanding($: EngineInterface, stepOf: (kept: boolean | null) => boolean): Promise<void> {
  const kept = await read($, standing)
  if (stepOf(kept) !== kept) await update($, standing, stepOf, { lasts: 'transcript' })
}

// What a `progress` call says of the session's savvy flow, by itself or by the flow it opens and closes.
async function followStanding($: EngineInterface, asked: unknown, change: Parameters<typeof standingSaid>[1]): Promise<void> {
  const said = standingSaid(asked, change)
  if (said !== undefined) await setStanding($, () => said)
  if (asked === true || (change.isNew && isWorkOpen(change.after))) await update($, isBarHidden, () => false)
  if (change.after?.isFinished || isWorkOpen(change.after)) await update($, putAway, () => null)
  await update($, reminders, held => afterProgress(held, change))
}

// A call that says only whether savvy flow is on, or only gives rulings: no flow opens or changes.
const PROGRESS_FIELDS: readonly (keyof ProgressInput)[] = ['title', 'total', 'done', 'phase', 'finished', 'tasks', 'clearFinished', 'round', 'entry', 'standing', 'rulings']
const isAlone = (input: ProgressInput, field: keyof ProgressInput): boolean => PROGRESS_FIELDS.every(name => name === field || input[name] === undefined)

const pictureFiles = ($: EngineInterface) => ({
  stat: (path: string) => $.fs.stat(path),
  head: async (path: string, length: number) => (await $.fs.read(path, { as: 'bytes', offset: 0, length })).base64,
  whole: async (path: string) => (await $.fs.read(path, { as: 'bytes' })).base64,
})

// The rulings of a `progress` call with what its answer says of them, before anything of the call is applied; or why it is not.
async function rulingsOf($: EngineInterface, call: RulingCall, open: Flow | null): Promise<{ deny: string } | { given: TaskRuling[]; lines: string[] }> {
  const view: PaneView = { flow: open, now: 0, past: await read($, past),
    // A report handed in ends the run, though its row may not say so yet.
    agents: (await read($, agents)).map(a => (a.isHandedBack && a.status === 'running' ? { ...a, status: 'done' } : a)) }
  const runs = circuitRuns(view, 0)
  const ruled = ruledBy(call, { flow: open, board: await readTasks($), runs, kept: await read($, rulings) }, lang)
  if ('refused' in ruled) return { deny: ruled.refused }
  const at = await $.clock.now()
  const files = pictureFiles($)
  const given: TaskRuling[] = []
  const lines: string[] = []
  for (const { pictures: asked, ...ruling } of ruled.asked) {
    const { pictures, leftOut } = asked === undefined ? { leftOut: [] } : await picturesShown(asked, files)
    given.push({ ...ruling, ...(pictures ? { pictures } : {}), at })
    lines.push(...leftOutLine(ruling.title, leftOut, lang))
  }
  return { given, lines }
}

export const register: Register = (on, options) => {
  // An observer failure must not turn a later hand-back into a refusal.
  const checkErrors = new Map<string, number>()
  const recorder: Recorder = { writing: Promise.resolve() }
  // The testers started, and what ends the waits under way for each: two hand-ins at once have one each. A copy of the module
  // that takes over has neither: it makes the same call again, and finds an answer in the state at the next wait.
  const duringHandIn = sharedStarts()
  const waiting = new Map<string, Set<() => void>>()
  // How many times each tester nobody waited for was told to stop; one that stopped, or that a tick is at, has used them all.
  const stopTries = new Map<string, number>()
  // What the panel has on the screen: its width, and since when; what comes in with the card or the Gantt just opened.
  let width = { W: 0, since: 0 }
  let entering: { openedAt: number; whole: string; drawn: Actors } | undefined
  let hovering: HeldHover | undefined
  const shelf = pictureShelf()
  // A call that reads pictures meanwhile tells by it that its flow is no longer the one open.
  let flowsOpened = 0
  const watcher = backlogWatcher()
  // A notice the session refused (a Stop stands) is tried again, but not at every tick.
  let tellFrom = 0
  // Lost at a reload, after which a compaction in the middle of a turn counts for the next message.
  let isMessageUnderWay = false
  let hearsReturns = false
  on('ui.close', async ($, e, next) => {
    if (e.id === PANE) watcher.cancel()
    return next(e)
  })
  on('session.start', async ($, e, next) => {
    // The main session read again after a compaction or a resume: the skill's routing rules may be gone from it, the open
    // plan is not; with none open, neither is what the user asked for. Not beside the other hooks: a session resumed in a
    // new process has its kept state only from here on, and a hook that starts now still hears that resume.
    if (!hearsReturns) {
      hearsReturns = true
      on('classic.SessionStart', async ($, e, next) => {
        const result = await next(e)
        if (e.agent_id || (e.source !== 'compact' && e.source !== 'resume')) return result
        const said = routingCard(await read($, flow))
          ?? await reminderAt($, (held, isIdle) => afterReturn(held, isIdle, e.source === 'compact' && isMessageUnderWay))
        return said ? { ...result, additionalContext: [...(result.additionalContext ?? []), said] } : result
      })
    }
    const started = await next(e)
    try {
      const stored = runsFrom((await $.store.get('runs', { isVersioned: true })).value)
      await update($, runs, () => stored)
    } catch { /* A host without a store still runs the panel. */ }
    await syncRates($)
    langOption = options.language === 'auto' || isLang(options.language) ? options.language : 'auto'
    lang = await detectLang($, langOption)
    await update($, picked, () => (typeof options.theme === 'string' ? options.theme : 'auto'))
    await update($, pickedView, () => viewOf(options.view))
    testerMode = testerModeOf(options.tester) ?? 'auto'
    await applyTheme($)
    await $.tool.register({
      name: 'progress',
      description:
        'Report /savvy-flow progress to the progress bar above the prompt and the agents panel. ' +
        'Call it after presenting the plan (title, total, tasks, phase "delegate"), each time a task is accepted (done), ' +
        'when switching phase or re-planning (tasks), and once at the end with finished: true. Fields left out keep their previous value. ' +
        'A call that closes a task its tester did not pass is refused whole without its ruling (rulings). ' +
        'Returns a string: an ok: acknowledgement first, then a budget: line with compact JSON per family/window ' +
        '(used, resetsAt, projectedAtReset, exhaustsAt, pace, policy, verdict). ' +
        'A verdict of ask needs the user\'s decision before long work (the Agent tool refuses a costly tier of that family until it is recorded); over is accepted by full policy; ' +
        'under pace the verdict is retier (projection over 100%, with an advice string per window: move ready work to a family with headroom first) or spend (weekly under 90% with the reset under two days away); fiveHour also carries cap (resume, hold, or null when not recorded). ' +
        "A third line, estimates:, gives each tier's record: tasks, first-round share, median cost, time. " +
        'While savvy workers run, a workers: line gives the title, steps and note of each, and the time since its last sign of life from 2 minutes up. ' +
        'A call that sets tasks ends with the routing card, which tier takes what: re-tier each open task against it before its launch. ' +
        'For the main session only: a call from a subagent is ignored (workers report with `step`).',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short name of the overall task, a few words.' },
          total: { type: 'integer', minimum: 0, description: 'Number of planned worker tasks.' },
          done: { type: 'integer', minimum: 0, description: 'Number of tasks accepted after review.' },
          phase: { type: 'string', enum: [...PHASES] },
          finished: { type: 'boolean', description: 'True once the flow is closed.' },
          standing: { type: 'boolean', description: 'False when the user says to stop using savvy flow in this session.' },
          entry: {
            type: 'object',
            description: 'The backlog entry worked on; the answer gives its `Spent` (a spent: line) when the phase changes, when it is left and at the end.',
            properties: {
              id: { type: 'string', description: 'Always given, like BKLG-012.' },
              phase: { type: 'string', description: 'Its phase, as in its table: P2.' },
              project: { type: 'string', description: "Absolute root of its project; the session's when left out." },
            },
            // Not `required`: a call without the id still has its counts to report, and its answer says what is missing.
          },
          clearFinished: {
            type: 'boolean',
            description: "True to clear the finished runs from the panel's Finished list (the user asked, or the list grew long); the totals, the running runs and the planned tasks stay as they are.",
          },
          round: {
            type: 'string',
            description: 'Name, with no number, of the round of `tasks`: a new one closes the round before; left out, the one under way. Once that is full the panel opens the next.',
          },
          tasks: {
            type: 'array',
            description:
              'The planned worker tasks in order, numbered from 1. Each title must equal the Agent tool `description` the task will be delegated with, so the panel can match runs to tasks.',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string', description: 'A few words; reused verbatim as the Agent description.' },
                tier: {
                  type: 'string',
                  enum: [...ALL_TIERS, 'other'],
                  description: 'The savvy tier; `other` for an agent of the project that is no savvy worker, named in `agent`.',
                },
                after: { type: 'array', items: { type: 'integer' }, description: 'Numbers of the tasks this one waits for.' },
                effort: {
                  type: 'string',
                  enum: [...EFFORTS],
                  description: "Only when the task's Agent call passes an `effort` (the user chose it): that effort, shown in place of the tier's.",
                },
                model: {
                  type: 'string',
                  enum: [...MODELS],
                  description: "Only when the task's Agent call passes a `model`: that model, shown in place of the tier's.",
                },
                agent: { type: 'string', description: "For tier `other`: the Agent call's `subagent_type`, shown as the task's tier." },
                check: { type: 'string', description: "Exact command from the brief proving the task; the report is sent back until it passes after the last change. Omit if none or it takes more than a few minutes." },
                tester: { type: 'string', description: 'Absolute path of the test brief, for a task worth a tester: at the hand-in a fresh savvy-tester tries the work by that file alone, and its defects go back to the worker, three rounds at most. The report ends with what came of it.' },
                size: {
                  type: 'string',
                  description: "S, M, L or XL: how much work, not how hard (the tier), never a time. S: one place, known cause, one check. M: a few files, clear way, tests. L: several parts or rounds of proof. XL: still to be understood, split it. Start from its backlog entry's or phase's size, if any.",
                },
                asks: { type: 'boolean', description: 'True when its result goes to the user and what waits for it waits for their yes.' },
              },
              required: ['title', 'tier'],
            },
          },
          rulings: RULINGS_SCHEMA,
        },
      },
    })
    await $.tool.register({
      name: 'budget',
      description: 'Read the current budget summary per family (claude, codex) and window (fiveHour, week), without changing the progress bar. ' +
        'Returns a string: a budget: line with compact JSON containing used, resetsAt, projectedAtReset, exhaustsAt, pace, policy and verdict (ok, over, ask, retier, spend), for retier and spend an advice string, and on fiveHour cap (resume, hold or null). ' +
        'Null projection fields mean no estimate yet; ask needs the user\'s decision before long work. Policies are set by /savvy-budget, or by decide with policy pace. ' +
        'A second line, estimates:, gives the record of each tier: tasks, share done in one round, median cost, time, share of each Claude window, stopped runs. ' +
        'While savvy workers run, a workers: line gives the title, steps and note of each, and the time since its last sign of life from 2 minutes up.',
      inputSchema: { type: 'object', properties: {}, required: [] },
    })
    await $.tool.register({
      name: 'decide',
      description: 'Record the user\'s yes to costly work on a family whose budget verdict is ask: it opens the budget gate on that family\'s ' +
        'costly tiers (Fable, Heavy, Careful; Codex Sol, Astra) until the family\'s next reset. Call it only after the user said yes in chat, ' +
        'quoting their words in answer (an option they picked or wrote in AskUserQuestion counts, quoted as they chose it); never on your own judgment. Main session only. ' +
        "With tier (fable or astra) it instead records the user's yes to launching that top tier, which is for PLANS only: it holds for one launch " +
        'or resume by default, uses sets a number or "session" when the user\'s words allow more; it does not open the budget gate. ' +
        'With policy "pace" (and family) it instead records the user\'s standing word to keep working inside the budget by re-tiering, ' +
        'without asking: the family\'s policy becomes pace and stays until the user changes it with /savvy-budget; answer quotes their words. ' +
        'With cap "resume" or "hold" (and family; never with tier or policy) it instead records how the user wants that family\'s 5-hour cap handled: ' +
        'resume stopped workers after the reset, or hold costly work until it; it persists like policy, and answer quotes their words.',
      inputSchema: {
        type: 'object',
        properties: {
          family: { type: 'string', enum: [...PLAN_FAMILIES] },
          answer: { type: 'string', description: "The user's own words that said yes." },
          policy: { type: 'string', enum: ['pace'], description: 'Record the pace policy for the family, from the user\'s own words; it persists.' },
          cap: { type: 'string', enum: [...FIVE_HOUR_CAPS], description: 'How the family\'s 5-hour cap is handled, from the user\'s own words; it persists. Not with tier or policy.' },
          tier: { type: 'string', enum: ['fable', 'astra'], description: 'Top tier the yes is for; Fable and Astra are for plans only.' },
          uses: { description: 'With tier: launches or resumes the yes covers; 1 by default, or "session".', oneOf: [{ type: 'integer', minimum: 1 }, { type: 'string', enum: ['session'] }] },
        },
        required: ['answer'],
      },
    })
    await $.tool.register({
      name: 'step',
      description:
        'For savvy-flow workers: report progress on your own task to the agents panel. ' +
        'Right after reading the brief, call it with `total` (your plan in 3-8 steps) and `done: 0`; ' +
        'call it again at the start of each step, and before any command expected to run longer than a minute, with a note naming the actual action (reading CreatureProbe.cs, running EditMode tests), never working; close with `done` equal to `total` and `skipped` for the steps left undone. ' +
        'Codex relays also declare their exact `model` slug, `effort`, and a unique `codexStatus` filename stem before piping Codex JSON through the status writer (declarations need no done). ' +
                'Cheap and silent: it only draws a bar.',
      inputSchema: {
        type: 'object',
        properties: {
          done: { type: 'integer', minimum: 0, description: 'Steps finished so far.' },
          total: { type: 'integer', minimum: 1, description: 'Steps planned; may change if the plan changes.' },
          note: { type: 'string', description: 'The concrete action: reading CreatureProbe.cs or running EditMode tests; never working.' },
          model: { type: 'string', description: 'Codex relays: the exact model slug passed to codex exec (for example gpt-6.1-sol).' },
          effort: { type: 'string', description: 'Codex relays: the reasoning effort passed to codex exec.' },
          codexStatus: { type: 'string', pattern: '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$', description: 'Codex relays: the unique name of this invocation in ~/.codex/savvy-status/<name>.json.' },
          skipped: {
            type: 'integer',
            minimum: 0,
            description: 'Planned steps left undone (a step merged into another is done), shown beside the count. Leave it out when there are none.',
          },
        },
        required: [],
      },
    })
    await $.command.register({
      name: 'agents-info',
      description: tr().agentsInfo,
    })
    await $.command.register({
      name: 'savvy-theme',
      description: tr().savvyTheme,
      argumentHint: tr().themeHint,
      immediate: true,
    })
    await $.command.register({
      name: 'savvy-budget',
      description: tr().savvyBudget,
      argumentHint: tr().budgetHint,
      immediate: true,
    })

    await $.command.register({
      name: 'savvy-tester',
      description: tr().savvyTester,
      argumentHint: tr().testerHint,
      immediate: true,
    })
    await $.tool.register({
      name: 'wait',
      description: "The panel's own wait for a tester's answer; no model is offered it.",
      inputSchema: { type: 'object', properties: { tester: { type: 'string' }, ms: { type: 'integer', minimum: 0 } }, required: [] },
    })

    // A flow that closed before this (re)load leaves no bar, but with savvy flow on; its runs stay in the panel.
    await refreshCodexModels($)
    await refreshClaudeUsage($, true)
    await refreshCodexUsage($, true)
    await rememberClaudeModels($, (await read($, agents)).map(a => a.model))
    // An earlier version kept the tasks in the flow alone: the board takes them before the flow goes, here or dismissed.
    const saved = await read($, flow)
    if (saved && !(await read($, lastPlan)).length) await update($, lastPlan, kept => boardTasks(kept, saved))
    const isOn = isStanding(await read($, standing), saved)
    // An earlier version kept no word of it: its flow says it for later.
    if (isOn) await setStanding($, kept => kept ?? true)
    // With savvy flow on, it stays as the last one closed.
    await update($, flow, f => (f?.isFinished && !isOn ? null : f))
    try {
      await reconcile($)
    } catch {
      // No agents list here (a -p run, the SDK): the tick tries again.
    }

    // Ticks the running agents' clocks and, now and then, checks them against the
    // engine's list.
    $.clock.every(1000, () => {
      void (async () => {
        await refreshCodexModels($)
        await refreshClaudeUsage($)
        await refreshCodexUsage($)
        lookBacklog($, watcher)
        const list = await read($, agents)
        if (list.some(a => a.status === 'running')) {
          const at = await $.clock.now()
          await update($, now, () => at)
          if (at - lastListAt >= LIST_EVERY_MS) await reconcile($)
        }
        await recordFinished($, recorder)
        await showPanel($)
        const at = await $.clock.now()
        for (const id of orphanTesters(await read($, agents), at)) {
          const tries = stopTries.get(id) ?? 0
          if (tries >= STOP_TRIES) continue
          stopTries.set(id, STOP_TRIES)
          if (!await stopAgent($, id)) stopTries.set(id, tries + 1)
        }
        if (at >= tellFrom && await tellStill($) === 'refused') tellFrom = at + STILL_AFTER_MS
      })().catch(() => undefined)
    })
    return started
  })

  on('command.run', { command: 'savvy-budget' }, runBudgetCommand)
  on('tool.call', { tool: BUDGET_TOOL }, readBudgetResult)
  on('tool.call', { tool: DECIDE_TOOL }, async ($, e) => recordDecision($, e as unknown as Record<string, unknown>))

  on('command.run', { command: 'savvy-theme' }, async ($, e) => {
    const at = await $.clock.now()
    const asked = e.args.trim()
    if (!asked) {
      const rows = [`  auto — ${tr().auto}`, ...THEMES.map(t => `  ${t} — ${themeLabel(t)}`)]
      return { text: `${tr().themeIs}: ${describeTheme(await read($, picked), at)}.\n${rows.join('\n')}` }
    }
    const value = themeNamed(asked)
    if (!value) return { text: tr().noTheme(asked) }
    await pickTheme($, value, true)
    const deny = await savePick($, OPTION, value)
    return { text: `${tr().themeIs}: ${describeTheme(value, at)}.${deny ? ` ${tr().notKept}: ${deny}` : ''}` }
  })

  // A pick in `/config`: the panel follows it at once (this plugin's own save is not one).
  on('config.set', { key: OPTION }, async ($, e, next) => {
    const result = await next(e)
    if (!saving.has(OPTION) && typeof result.value === 'string') await pickTheme($, result.value, false)
    return result
  })

  on('command.run', { command: 'savvy-tester' }, async ($, e) => {
    if (!e.args.trim()) return { text: tr().testerIs[testerMode] }
    const mode = testerModeOf(e.args)
    if (!mode) return { text: tr().testerUsage }
    testerMode = mode
    const deny = await savePick($, TESTER_OPTION, mode)
    return { text: `${tr().testerIs[mode]}${deny ? ` ${tr().notKept}: ${deny}` : ''}` }
  })

  on('config.set', { key: TESTER_OPTION }, async ($, e, next) => {
    const result = await next(e)
    if (result.deny === undefined) testerMode = testerModeOf(result.value) ?? 'auto'
    return result
  })

  on('config.set', { key: VIEW_OPTION }, async ($, e, next) => {
    const result = await next(e)
    if (!saving.has(VIEW_OPTION) && result.deny === undefined) {
      await remounted($)
      await update($, pickedView, () => viewOf(result.value))
    }
    return result
  })

  on('command.run', { command: 'agents-info' }, async $ => {
    const isOpen = await togglePane($, watcher)
    return { text: isOpen ? tr().opened : tr().closed }
  })

  on('tool.call', { tool: TOOL }, async ($, e) => {
    // The flow is the main session's: a call from a worker's loop carries its
    // agentId and changes nothing, or a worker could rename, finish or reset it.
    if (e.agentId) return { result: tr().ignoredFlow }
    const input = e as unknown as ProgressInput
    const prev = await read($, flow)
    const away = await read($, putAway)
    if (typeof input.standing === 'boolean' && isAlone(input, 'standing')) {
      await followStanding($, input.standing, { before: prev, after: prev, isNew: false })
      await showPanel($)
      return { result: [`ok: ${label(prev ?? blank(), runningOf(await read($, agents)))}`, await budgetLines($)].join('\n') }
    }
    const isOn = isStanding(await read($, standing), prev)
    // With savvy flow on the last flow stays under the bar, its course with it, until a call opens another.
    const isLeftClosed = isOn && staysClosed(prev, merge(prev, input, false), input)
    const isAnotherFlow = isNewFlow(prev, input) && input.title !== undefined && !isLeftClosed
    const planned = cleanTasks(input.tasks)
    const sent = planned ?? []
    // The flow whose bar was put away goes on under its title, as far as the rulings go.
    const opensFlow = isAnotherFlow && isNewFlow(prev ?? away, input)
    const flowsBefore = flowsOpened
    const ruled = await rulingsOf($, { rulings: input.rulings, sent: planned, isFinished: input.finished === true, opensFlow }, prev ?? away)
    if ('deny' in ruled) return ruled
    const keepRulings = async (): Promise<string[]> => {
      if (opensFlow) flowsOpened += 1
      else if (flowsOpened !== flowsBefore) return overtakenLine(ruled.given, lang)
      if (opensFlow || ruled.given.length) await update($, rulings, kept => withRulings(opensFlow ? [] : kept, ruled.given))
      return [...ruled.lines, ...(input.rulings !== undefined || input.finished === true ? waitsLine(await read($, rulings), lang) : [])]
    }
    if (input.rulings !== undefined && isAlone(input, 'rulings')) {
      const rulingLines = await keepRulings()
      await showPanel($)
      return { result: [`ok: ${label(prev ?? blank(), runningOf(await read($, agents)))}`, await budgetLines($), ...rulingLines].join('\n') }
    }
    const rows = [...await read($, agents), ...await read($, past)]
    const log = await read($, entryLog)
    await followSpend($, 0)
    const reading = log || input.entry !== undefined || await read($, entryPanel) ? await entryReading($, rows) : undefined
    if (isAnotherFlow) {
      await recordFinished($, recorder)
      // A new flow starts with a clean list; agents still running stay.
      await update($, agents, list => list.filter(a => a.status === 'running'))
      await update($, past, () => [])
      watcher.cancel()
      await update($, opened, () => null)
      await pruneTrails($)
      await update($, recordedRuns, prev => ({ ...prev, tasks: {} }))
    }
    const { step, previous, started } = await advanceCourse($, {
      round: isLeftClosed ? undefined : input.round, at: await $.clock.now(), isNewFlow: isAnotherFlow, isFinished: input.finished === true,
    }, sent)
    const rulingLines = await keepRulings()
    let moved: MovedTask[] = []
    // Keep the writes together so overlapping calls apply the course to the flow and the board plan.
    if (step.isAfresh) {
      await update($, linePresses, () => [])
      await update($, phasePress, () => null)
    }
    await update($, flow, p => {
      if (isLeftClosed) return p
      const merged = merge(p, input, step.opensRound)
      return isOn && input.title === undefined ? flowAfterUntitled(p, merged, away) : merged
    })
    // With the flow over, or an empty list sent, every task was accepted: nothing waits for the user any more.
    const isAllAccepted = input.finished === true || input.tasks?.length === 0
    if (step.isAfresh || sent.length || isAllAccepted) await update($, lastPlan, stored => {
      const { rounds } = step.course
      const board = isAnotherFlow ? [] : boardTasks(stored, previous)
      const kept = step.isAfresh ? board.map(({ flowRound: _, ...t }) => t) : board
      if (!step.fullRound) moved = movedTasks(kept, sent, started, rounds)
      const latest = sent.length || isAnotherFlow ? mergedPlan(kept, rounds.length ? sent.map(t => ({ ...t, flowRound: rounds.length })) : sent, started) : kept
      return isAllAccepted ? latest.map(accepted) : latest
    })
    if (input.clearFinished === true) await clearDone($)
    await syncRunning($)
    const next = await read($, flow)
    const before = prev ?? away
    await followStanding($, input.standing, { before, after: next, isNew: isNewFlow(before, input) })
    if (next && input.tasks?.length) await autoOpen($, next.title)
    let spent: string[] = []
    if (reading) {
      const ended = watcher.beginCall()
      try {
        spent = await followEntry($, input, prev, log, reading, watcher.reset)
      } finally {
        ended()
      }
    }
    const card = input.tasks ? routingCard(next) : undefined
    const roundLine = step.fullRound ? tr().roundFull(step.fullRound.number, step.fullRound.accepted) : moved.length ? tr().movedTasks(moved) : undefined
    const testerLine = input.tasks && testerMode !== 'auto' ? [`tester: ${testerMode}`] : []
    return { result: [`ok: ${label(next ?? merge(prev, input, step.opensRound), runningOf(await read($, agents)))}`, await budgetLines($), ...spent, ...rulingLines, ...testerLine, ...(roundLine ? [roundLine] : []), ...(card ? [card] : [])].join('\n') }
  })

  // A worker's own progress: the call runs in the worker's loop, so agentId names it.
  on('tool.call', { tool: STEP_TOOL }, async ($, e) => {
    const input = e as unknown as { done?: number; total?: number; note?: string; skipped?: number; model?: string; effort?: string; codexStatus?: string }
    if ((input.model !== undefined && typeof input.model !== 'string') || (input.effort !== undefined && typeof input.effort !== 'string')) {
      return { deny: tr().badModel }
    }
    if (input.codexStatus !== undefined && (typeof input.codexStatus !== 'string' || !STATUS_NAME.test(input.codexStatus))) return { deny: tr().badStatus }
    const agentId = e.agentId
    if (!agentId) return { result: tr().ignoredSteps }
    const at = await $.clock.now()
    // Set on every run of the updater, which may run again on a conflict.
    let isMatched = false
    await update($, agents, list => {
      isMatched = list.some(a => a.agentId === agentId)
      return withSign(list.map(a => {
        if (a.agentId !== agentId) return a
        const total = Math.max(0, Math.round(input.total ?? a.stepTotal ?? 0))
        const done = Math.max(0, Math.round(input.done ?? a.stepDone ?? 0))
        const skipped = Math.min(total || Infinity, Math.max(0, Math.round(input.skipped ?? a.stepSkipped ?? 0)))
        const stepLog = recordStep(a, { done, total, note: input.note }, at)
        const { stepSkipped: _, ...row } = a
        return {
          ...row,
          stepTotal: total,
          stepDone: total ? Math.min(total, done) : done,
          stepNote: input.note === undefined ? a.stepNote : input.note.trim() || undefined,
          ...(stepLog ? { stepLog } : {}),
          ...(tierOf(a.type) in CODEX_WEARS ? {
            ...(input.model?.trim() ? { codexModel: input.model.trim() } : {}),
            ...(input.effort?.trim() ? { codexEffort: input.effort.trim() } : {}),
            ...(input.codexStatus?.trim() ? withStatusName(a, input.codexStatus.trim()) : {}),
          } : {}),
          // A worker that skipped nothing keeps the row it always had.
          ...(skipped ? { stepSkipped: skipped } : {}),
        }
      }), agentId, at)
    })
    return { result: isMatched ? 'ok' : tr().noRow(agentId) }
  })

  on('prompt.submit', async ($, e, next) => {
    if (!isUserMessage(e)) return next(e)
    isMessageUnderWay = true
    let before = NOTHING_TOLD
    const reminder = await reminderAt($, (held, isIdle) => {
      before = held
      return afterMessage(held, isIdle)
    })
    const entered = await next(reminder === undefined ? e : { ...e, context: [...(e.context ?? []), reminder] })
    if (entered.drop !== undefined) await update($, reminders, held => afterRefusal(held, before)).catch(() => undefined)
    return entered
  })

  // The main session's own work: a file of the project it edited, a worker it launched. A call of a plugin's is none of it,
  // and its answer takes no context.
  on('tool.call', { tool: ['Edit', 'Write', 'NotebookEdit'] }, async ($, e, next) => {
    const result = await next(e)
    if (e.agentId || next.origin.plugin !== 'engine' || result.deny !== undefined || result.isError) return result
    const file: unknown = e.tool === 'NotebookEdit' ? e.notebook_path : e.file_path
    if (typeof file !== 'string') return result
    const isProjects = await $.session.root().then(root => isInFolder(root, file), () => false)
    return isProjects ? withReminder($, result, 'edit') : result
  })
  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    const result = await next(e)
    if (e.agentId || next.origin.plugin !== 'engine' || result.deny !== undefined || result.isError) return result
    return withReminder($, result, 'worker')
  })

  on('tool.offer', { tool: WAIT_TOOL }, () => ({ isOffered: false }))

  // Its body answers with the tester's answer, or null: at once when it is there, else when it comes or the wait is over.
  on('tool.call', { tool: WAIT_TOOL }, async ($, e, next) => {
    const input = e as unknown as { tester?: unknown; ms?: unknown }
    const testerId = typeof input.tester === 'string' ? input.tester : ''
    const asked = typeof input.ms === 'number' ? input.ms : 0
    // A hook that nothing bounds reads 0 here.
    const ms = next.budget.ms > 0 ? Math.min(asked, next.budget.ms / 2) : asked
    // Only an updater sees what was written since this call began.
    const latest = async (): Promise<TesterAnswer | null> => {
      let answer: TesterAnswer | null = null
      await update($, agents, list => {
        answer = answerIn(list, testerId) ?? null
        return list
      })
      return answer
    }
    let timer: { cancel: () => void } | undefined
    let end: () => void = () => undefined
    const isOver = new Promise<void>(resolve => { end = resolve })
    const ends = waiting.get(testerId) ?? new Set()
    if (ms > 0) {
      waiting.set(testerId, ends.add(end))
      timer = $.clock.after(ms, end)
    } else end()
    try {
      const early = ms > 0 ? await latest() : null
      if (early) return { result: JSON.stringify(early) }
      await isOver
      return { result: JSON.stringify(await latest()) }
    } finally {
      timer?.cancel()
      ends.delete(end)
      if (!ends.size) waiting.delete(testerId)
    }
  })

  // A worker's tool calls feed its row: the call it is in now and since when, so a long
  // command reads as work under way; SubagentHandback delivers its report. For a checked
  // task, observe checks and writes and refuse the hand-back until the check permits it; for one with a tester, hold it
  // until that has tried the work.
  on('tool.call', async ($, e, next) => {
    const agentId = e.agentId
    if (!agentId || e.tool === STEP_TOOL) return next(e)
    const worker = (await read($, agents)).find(a => a.agentId === agentId && a.status === 'running')
    if (!worker) return next(e)
    let taskCheck: string | undefined
    let hasTester = false
    // Also while the option is off: a tester may be asked for later, on the same work.
    let isTried = worker.trial !== undefined
    const taskTitle = worker.description
    const taskStartedAt = worker.startedAt
    const observationFailed = () => { checkErrors.set(agentId, taskStartedAt) }
    try {
      const task = taskOf(await readTasks($), taskTitle)
      taskCheck = task?.check
      hasTester = briefOf(task) !== undefined
      isTried ||= task?.tester !== undefined
    } catch { observationFailed() }
    if ((e.tool as string) === HANDBACK_TOOL) {
      const check = taskCheck
      if (check && checkErrors.get(agentId) !== taskStartedAt) {
        try {
          let refused = false
          await update($, agents, list => {
            refused = false
            return list.map(a => {
              if (a.agentId !== agentId || !isCheckOwed(a, taskTitle, check)) return a
              refused = true
              return { ...a, checkRefusals: (a.checkRefusals ?? 0) + 1 }
            })
          })
          if (refused) return { deny: tr().checkRefusal(check) }
        } catch { observationFailed() }
      }
      const defects = hasTester ? await defectsFor($, agentId, duringHandIn, (e as { message?: unknown }).message, testerWords().handBackAgain) : undefined
      if (defects !== undefined) return { deny: defects }
      const result = await next(e)
      const delivery = result.result
      const blocked = typeof delivery === 'object' && delivery !== null && 'success' in delivery && delivery.success === false
      if (!result.deny && !blocked) await update($, agents, list => list.map(a => (a.agentId === agentId
        ? { ...a, isHandedBack: true, activity: undefined, activityId: undefined, activityAt: undefined } : a)))
      return result
    }
    let token: Token
    const workerKey = worker.agentId ?? worker.id
    try {
      const at = await $.clock.now()
      const input = e as unknown as Record<string, unknown>
      if (began(EMPTY_TRAIL, e.tool, input, at).token) await update($, trails, all => {
        const result = began(all[workerKey] ?? EMPTY_TRAIL, e.tool, input, at)
        token = result.token
        return { ...all, [workerKey]: result.trail }
      })
    } catch { /* Recording must never affect the tool. */ }
    let recordingOutcome: boolean | number = true
    const activityId = e.tool_use_id || `${agentId}:${await $.clock.now()}`
    const activityAt = await $.clock.now()
    const activity = activityOf(e as unknown as Record<string, unknown>)
    await update($, agents, list => withSign(list.map(a => (a.agentId === agentId ? { ...a, activity, activityId, activityAt } : a)), agentId, activityAt))
    let checkRun = false
    let change = false
    const isFollowed = isTried && next.origin.plugin !== 'savvy-progress'
    const isPossible = isFollowed && mayChange(e.tool, e, taskCheck)
    const onTask = async (then: (a: AgentRun) => AgentRun): Promise<void> => {
      try {
        await update($, agents, list => list.map(a => (a.agentId === agentId && norm(a.description) === norm(taskTitle) ? then(a) : a)))
      } catch { /* Recording must never affect the tool. */ }
    }
    const lapse = async (hasChanged: boolean): Promise<void> => {
      try {
        const kept = await read($, rulings)
        if (lapsedBy(kept, { title: taskTitle, startedAt: taskStartedAt }, hasChanged) === kept) return
        await update($, rulings, now => lapsedBy(now, { title: taskTitle, startedAt: taskStartedAt }, hasChanged))
      } catch { /* Recording must never affect the tool. */ }
    }
    if (isPossible) await onTask(withPossible)
    // Nobody tells what one without a tester changes: a later run of its task is enough.
    if (isPossible || !isTried) await lapse(isPossible)
    let changesAtStart: number | undefined
    try {
      const input = e as unknown as Record<string, unknown>
      checkRun = !!taskCheck && (e.tool === 'Bash' || e.tool === 'PowerShell') && typeof input.command === 'string' && isCheckRun(input.command, taskCheck)
      change = (!!taskCheck || hasTester) && !checkRun && isChange(e.tool, input)
      if (checkRun || change) await update($, agents, list => {
        changesAtStart = undefined
        return list.map(a => {
          if (a.agentId !== agentId || norm(a.description) !== norm(taskTitle)) return a
          changesAtStart = a.checkChanges ?? 0
          return { ...a, ...(change ? { checkChanges: changesAtStart + 1 } : {}), checkPassedAt: undefined, checkOutOfSight: undefined }
        })
      })
    } catch { observationFailed(); checkRun = false; change = false }
    try {
      const result = await next(e)
      recordingOutcome = !!result.deny || !!result.isError
      const opened = isFollowed ? openedWork(e, result.result, isPossible) : undefined
      if (opened !== undefined) await onTask(a => withOpen(a, opened))
      const stopped = e.tool === 'TaskStop' && !recordingOutcome && typeof e.task_id === 'string' ? e.task_id : undefined
      if (stopped !== undefined) await onTask(a => withEnded(a, [stopped]))
      try {
        if (token?.kind === 'cmd' && 'command' in e && typeof e.command === 'string') {
          recordingOutcome = observedShellOutcome(e.command, result, recordingOutcome)
        }
      } catch { /* Recording must never affect the tool. */ }
      if (checkRun && changesAtStart !== undefined) {
        try {
          const at = await $.clock.now()
          const output = result.result
          const background = typeof output === 'object' && output !== null && 'backgroundTaskId' in output && !!output.backgroundTaskId
          const reason = taskCheck && result.isError ? startFailure(taskCheck, result.text ?? (typeof output === 'string' ? output : '')) : undefined
          const notStarted = taskCheck && reason !== undefined ? { check: taskCheck, reason } : undefined
          await update($, agents, list => list.map(a => a.agentId !== agentId || norm(a.description) !== norm(taskTitle) ? a : {
            ...a,
            checkPassedAt: !result.deny && !result.isError && !background && (a.checkChanges ?? 0) === changesAtStart ? at : undefined,
            checkOutOfSight: !result.deny && !result.isError && background && (a.checkChanges ?? 0) === changesAtStart ? true : undefined,
            // A change of files meanwhile, or later, does not make the command start: only another run of the check says so.
            checkNotStarted: notStarted,
          }))
        } catch { observationFailed() }
      }
      return result
    } finally {
      if (isPossible) {
        await onTask(withPossible)
        await lapse(true)
      }
      if (token) {
        try {
          const at = await $.clock.now()
          await update($, trails, all => all[workerKey] ? { ...all, [workerKey]: ended(all[workerKey], token, at, recordingOutcome) } : all)
        } catch { /* Recording must never affect the tool. */ }
      }
      if (change) {
        try { await update($, agents, list => list.map(a => a.agentId === agentId && norm(a.description) === norm(taskTitle)
          ? { ...a, checkChanges: (a.checkChanges ?? 0) + 1, checkPassedAt: undefined, checkOutOfSight: undefined } : a))
        } catch { observationFailed() }
      }
      try {
        const at = await $.clock.now()
        await update($, agents, list => withSign(list.map(a => (a.agentId === agentId && a.activityId === activityId
          ? { ...a, activity: undefined, activityId: undefined, activityAt: undefined } : a)), agentId, at))
      } catch (error) {
        if (!taskCheck) throw error
        observationFailed()
      }
    }
  })

  // A worker is told of the end of its background work by a message, between two steps or as what wakes it.
  on('session.append', async ($, e, next) => {
    const { agentId, door, message: { content } } = e
    if (agentId && door !== 'response' && door !== 'tool-result') {
      const over = endedIn(typeof content === 'string' ? content : content.flatMap(block => (block.type === 'text' ? [block.text] : [])).join('\n'))
      if (over.length) await update($, agents, list => list.map(a => (a.agentId === agentId ? withEnded(a, over) : a)))
    }
    return next(e)
  })

  on('agent.report', async ($, e, next) => {
    const result = await next(e)
    if ((await read($, agents)).some(a => a.agentId === e.agentId && a.testOf)) {
      const answer: TesterAnswer = { status: e.status, text: e.text }
      await update($, agents, list => list.map(a => a.agentId === e.agentId ? { ...a, isHandedBack: true }
        : a.trial?.run?.testerId === e.agentId ? { ...a, trial: { ...a.trial, run: { ...a.trial.run, answer } } } : a))
      for (const end of waiting.get(e.agentId) ?? []) end()
      return { consumed: 'the panel gives it to the worker whose work it tried' }
    }
    if (e.status !== 'completed' || result.consumed !== undefined) return result
    try {
      const row = (await read($, agents)).find(a => a.agentId === e.agentId)
      const task = row && taskOf(await readTasks($), row.description)
      const check = task?.check
      const tried = row && briefOf(task) ? `\n${reportLine(outcomeToTell(row), testerWords(), row.openWork)}` : ''
      if (!row || !check) return tried ? { ...result, text: `${result.text}${tried}` } : result
      const words = tr()
      const notStarted = whyNotStarted(row, check)
      const status = checkErrors.get(e.agentId) === row.startedAt ? words.checkMissing : row.checkPassedAt !== undefined
        ? words.checkPassed(check, new Date(row.checkPassedAt).toLocaleTimeString(LOCALE[lang]))
        : row.checkOutOfSight ? words.checkUnseen
          : notStarted !== undefined ? words.checkNotStarted(check, notStarted) : words.checkMissing
      const returns = row.checkRefusals ? `; ${words.checkReturns(row.checkRefusals)}` : ''
      return { ...result, text: `${result.text}\n${status}${returns}${tried}` }
    } catch { return result }
  })

  on('session.measure', async ($, e, next) => {
    const result = await next(e)
    const claude = claudePlanUsage(e.rateLimits)
    if (claude) {
      const at = await $.clock.now()
      await update($, usageReadings, prev => recordPlanUsage(prev, 'claude', claude, at))
    }
    return result
  })

  // summary is local to SendMessage's tool.call: session.send does not carry it.
  // A resume may use agent.spawn, or reuse the loop and go straight to turn.step.
  on('tool.call', { tool: 'SendMessage' }, async ($, e, next) => {
    const summary = typeof e.summary === 'string' ? e.summary.trim() : ''
    const to = typeof e.to === 'string' ? e.to : ''
    const rows = await read($, agents)
    let target = rows.find(a => a.agentId === to || a.name === to || a.id === to)
    if (summary && !target && to) {
      try {
        const id = (await $.agent.list()).find(a => a.name === to || a.id === to || a.teammateId === to)?.id
        target = rows.find(a => a.agentId === id)
      } catch { /* A host without a roster can still address a stored id/name. */ }
    }
    const id = target?.id
    // A resume of a top-tier worker is a launch for the gate: it needs a recorded yes with a use left.
    if (target) {
      const held = topTierGate(target.type, await read($, usageReadings), true, lang, target.model)
      if (held) {
        await noteRefusal($, { tier: topTierKey(target.type, target.model)! })
        return { deny: held }
      }
      await update($, usageReadings, prev => spendTopTier(prev, target.type, target.model))
    }
    await debugResume($, 'tool.call:SendMessage', e, { id, agentId: target?.agentId, description: target?.description })
    if (summary && id) await update($, agents, list => list.map(a => a.id === id ? { ...a, nextTitle: summary } : a))
    try {
      const result = await next(e)
      await debugResume($, 'tool.call:SendMessage:result', result, { id })
      const delivery = result.result as { success?: boolean } | undefined
      if (!result.deny && !result.isError && delivery?.success !== false) return result
      if (id) await update($, agents, list => list.map(a => a.id === id && a.nextTitle === summary ? { ...a, nextTitle: undefined } : a))
      return result
    } catch (error) {
      if (id) await update($, agents, list => list.map(a => a.id === id && a.nextTitle === summary ? { ...a, nextTitle: undefined } : a))
      throw error
    }
  })

  // Safety net: worker launches move the faint layer even if the orchestrator forgets to report.
  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    // The budget gate comes first: a refused call neither starts a worker nor moves the bar.
    const subagent = String(e.subagent_type ?? '')
    // The panel's own tester is no task of the plan and moves nothing of the flow's: what holds it back was looked at before.
    if (isOwnLaunch(next.origin.plugin, subagent)) return next(e)
    const topRefusal = topTierGate(subagent, await read($, usageReadings), false, lang, e.model)
    if (topRefusal) {
      await noteRefusal($, { tier: topTierKey(subagent, e.model)! })
      return { deny: topRefusal }
    }
    const budgetRefusal = budgetGate(subagent, await read($, usageReadings), await read($, runs), await $.clock.now(), lang, await read($, planRates))
    if (budgetRefusal) {
      await noteRefusal($, { family: GATED_TIERS[tierOf(subagent)]! })
      return { deny: budgetRefusal }
    }
    const refusal = planGate(subagent, e.description, await read($, flow), lang)
    if (refusal) return { deny: refusal }
    const misfit = fitGate(subagent, e.description, e.prompt, lang)
    if (misfit) return { deny: misfit }
    await update($, usageReadings, prev => spendTopTier(prev, subagent, e.model))
    if (isSavvy(String(e.subagent_type ?? ''))) {
      // `running` is not counted here: agent.spawn and the reconcile derive it from the runs.
      const isBetween = await isBetweenFlows($)
      await update($, flow, prev => {
        // With savvy flow on, a worker launched with no plan does not take the place of the last flow.
        if (isBetween && prev?.isFinished) return prev
        const base = prev && !prev.isFinished ? { ...blank(), ...prev } : blank()
        return { ...base, phase: base.phase === 'plan' ? 'delegate' : base.phase }
      })
      await syncRunning($)
    }
    const effort = oneOf(EFFORTS, e.effort)
    if (effort && e.tool_use_id) askedEffort.set(e.tool_use_id, effort)
    try {
      const answered = await next(e)
      await adoptAgentId($, e.tool_use_id, answered.result)
      return answered
    } finally {
      if (e.tool_use_id) askedEffort.delete(e.tool_use_id)
    }
  })

  on('agent.spawn', async ($, e, next) => {
    // The engine always names the type. The kit that runs the tests raises a plugin's own spawn first in the Agent tool's
    // words, which are the start of nothing.
    if (!e.subagentType) return next(e)
    await refreshClaudeUsage($)
    await debugResume($, 'agent.spawn', e)
    const started = await next(e)
    await debugResume($, 'agent.spawn:result', started)
    if (started.deny !== undefined) return started
    if (started.agentId) checkErrors.delete(started.agentId)

    const at = await $.clock.now()
    await rememberClaudeModels($, [started.model])
    // Until the first model request names the run's own, the effort its Agent call asked for.
    const effort = askedEffort.get(e.tool_use_id)
    const tasks = await readTasks($)
    // An agent that had a row before goes on with its total in the ledger: the new row starts from it.
    const resumedId = e.resume?.agentId ?? started.agentId
    const isKnown = resumedId !== undefined && (await read($, agents)).some(a => a.agentId === resumedId)
    const reading = isKnown ? await agentReading($, resumedId) : undefined
    // Set on every run of the updater, which may run again on a conflict.
    let replaced: AgentRun | undefined
    await update($, agents, all => {
      // A tester's run, under the worker whose report waits for it. Only the panel starts one so.
      const tried = e.subagentType === TESTER_TYPE && e.parentAgentId ? all.find(a => a.agentId === e.parentAgentId && a.trial?.run) : undefined
      const list = all.map(a => (a === tried && a.trial?.run ? { ...a, trial: { ...a.trial, run: { ...a.trial.run, testerId: started.agentId } } } : a))
      const before = e.resume && list.find(a => a.agentId === e.resume?.agentId)
      const previous = before && billed(before, reading)
      replaced = undefined
      if (previous && isWoken(previous)) return withSign(list.map(a => (a === before ? awake(previous, started.model) : a)), previous.agentId, at)
      replaced = previous || undefined
      const existing = list.find(a => started.agentId && a.agentId === started.agentId)
      const task = previous ? nextTask(previous, previous.nextTitle || e.description, tasks)
        : { description: e.description, round: existing && norm(e.description) === norm(existing.description) ? existing.round : 1 }
      const ledger = previous ? startAfter(previous) : existing && startAfter(billed(existing, reading))
      // Who started it first: the one that resumes it may be another, even a worker of its own.
      const parentId = previous || existing ? (previous ?? existing)?.parentId : e.parentAgentId
      const run: AgentRun = {
        id: started.agentId ?? e.tool_use_id,
        agentId: started.agentId,
        ...(parentId ? { parentId } : {}),
        ...(tried?.agentId && tried.trial?.run ? { testOf: { agentId: tried.agentId, title: tried.description, round: tried.trial.run.round } } : {}),
        signAt: at,
        type: e.subagentType,
        ...task,
        ...(previous ? keptProof(previous, task.description) : {}),
        ...(e.name ? { name: e.name } : previous?.name ? { name: previous.name } : {}),
        model: started.model,
        ...(effort ? { effort } : {}),
        status: 'running',
        startedAt: at,
        contextTokens: 0,
        contextMax: windowOf(started.model),
        tokens: 0,
        costUsd: 0,
        ...(ledger ? { ledger } : {}),
        steps: 0,
        ...(e.workflow ? { isWorkflow: true } : {}),
      }
      return [...list.filter(a => a.id !== run.id && (!run.agentId || a.agentId !== run.agentId)), run].slice(-200)
    })
    await recordFinished($, recorder, replaced)
    await keepPast($, replaced, at, tasks)
    await update($, now, () => at)
    await syncRunning($)
    if (isSavvy(e.subagentType)) {
      const f = await read($, flow)
      await autoOpen($, f && !f.isFinished ? f.title : 'savvy-flow')
    }
    return started
  })

  // Each model request of a subagent: live context, tokens and cost.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId) await refreshClaudeUsage($)
    let isListRead = false
    if (e.agentId) {
      const row = (await read($, agents)).find(a => a.agentId === e.agentId)
      const isDue = row !== undefined && isQueuedTaskDue(row, e.turnId, e.index)
      if (isDue) checkErrors.delete(e.agentId)
      if (e.index === 0 || row?.nextTitle) await debugResume($, 'turn.step', e,
        { agentId: row?.agentId, description: row?.description, summary: row?.nextTitle, turnId: row?.turnId })
      const reading = isDue ? await agentReading($, e.agentId) : undefined
      isListRead = isDue
      await beginQueuedTask($, e.agentId, e.turnId, e.index, recorder, reading)
    }
    const result = yield* next(e)
    const agentId = e.agentId
    const usage = result.usage
    // Every model step, the main session's too, is Claude spend: the window moves with all of it.
    const listed = usage ? costOf(usage.model || e.model, usage) : 0
    await followSpend($, listed)
    if (!agentId) await rememberLead($, usage?.model || e.model, typeof e.effort === 'string' ? e.effort : undefined)
    if (!agentId || !usage) return result

    const model = usage.model || e.model
    await rememberClaudeModels($, [model])
    // A run that had ended (an idle teammate, a resumed agent) runs again.
    const isRevived = (await read($, agents)).some(a => a.agentId === agentId && a.status !== 'running')
    // One roster a step: where a queued title took it to start its row, this step goes by the list until the tick reads the next.
    const reading = isListRead ? undefined : await agentReading($, agentId)
    const at = await $.clock.now()
    await update($, agents, list =>
      withSign(list.map(a =>
        a.agentId !== agentId
          ? a
          : {
              ...a,
              model,
              effort: typeof e.effort === 'string' ? e.effort : a.effort,
              status: 'running',
              isCleared: undefined,
              // Woken again after its report (a SendMessage, its background work ending):
              // a run that has not reported yet.
              ...(a.status !== 'running' ? { isHandedBack: undefined, leftBackground: undefined } : {}),
              // A model step is work again, not a wait on background work.
              waitingSince: undefined,
              ...(isRelayed(a) ? { relayStatus: 'running' as const, relayEndedAt: undefined } : {}),
              endedAt: undefined,
              contextTokens:
                (usage.input_tokens || 0) +
                (usage.cache_read_input_tokens || 0) +
                (usage.cache_creation_input_tokens || 0) +
                (usage.output_tokens || 0),
              contextMax: windowOf(model),
              // Cache reads are the same context read again on every step: summed,
              // they would count it once per step. They stay in the context and the cost.
              tokens:
                a.tokens +
                (usage.input_tokens || 0) +
                (usage.output_tokens || 0) +
                (usage.cache_creation_input_tokens || 0),
              ...steppedCost(a, reading, listed),
              steps: a.steps + 1,
            },
      ), agentId, at),
    )
    if (isRevived) await syncRunning($)
    return result
  })

  // This event's background_tasks is session-wide; it is diagnostic evidence,
  // not proof that every stopping worker owns the listed background tasks.
  // A worker stopping with its own count still open is asked, once per task, to close it and give its report
  // again. Never when the host is already continuing it from a stop hook (stop_hook_active), so it cannot loop;
  // never after SubagentHandback, whose report is already delivered (the panel says the count was left open).
  // Where the host gives workers no SubagentHandback (a session run from the command line), the last message is the
  // report, so a check still owed is asked for here, under the same limit. A stop with other work still in the background may be
  // a pause and not a report: it is left alone, and the report then says that the check is not verified. The count is
  // not asked for either while a command runs in the background: a relay waiting for Codex would close steps still to do.
  // Other workers running beside it are no reason to skip that question. With nothing left to ask, the tester tries the work.
  on('classic.SubagentStop', async ($, e, next) => {
    await debugResume($, 'classic.SubagentStop', e)
    const result = await next(e)
    const agentId = e.agent_id
    if (!agentId || result.block !== undefined) return result
    const row = (await read($, agents)).find(a => a.agentId === agentId)
    const others = (e.background_tasks ?? []).filter(t => t.id !== agentId)
    const mayAwaitCommand = others.some(t => t.type !== 'subagent')
    // Only work of its own may be a pause: the list is the whole session's, and a command that it was not seen to start is another's.
    const isOwnBehind = (rows: AgentRun[]): boolean => {
      const own = rows.find(a => a.agentId === agentId)?.openWork ?? []
      return others.some(t => own.some(work => work.id === t.id) || rows.some(a => a.agentId === t.id && a.parentId === agentId))
    }
    const task = row && (await readTasks($)).find(t => norm(t.title) === norm(row.description))
    // Whose a command is gets followed for a task with a tester alone. There the check comes first: what still owes it is not tried.
    const mayBePause = briefOf(task) === undefined ? others.length > 0 : isOwnBehind(await read($, agents))
    const check = row && !mayBePause && checkErrors.get(agentId) !== row.startedAt ? task?.check : undefined
    // Set on every run of the updater, which may run again on a conflict.
    let asked: string[] = []
    await update($, agents, list => {
      asked = []
      return list.map(a => {
        if (a.agentId !== agentId || a.isHandedBack) return a
        const isCheckAsked = check !== undefined && row !== undefined && isCheckOwed(a, row.description, check)
        const isCountAsked = !mayAwaitCommand && !e.stop_hook_active && !a.isCountNudged && isCountOpen(a)
        asked = [...(isCheckAsked ? [tr().checkOwed(check)] : []), ...(isCountAsked ? [tr().closeCount(a.stepDone ?? 0, a.stepTotal ?? 0)] : [])]
        return asked.length === 0 ? a : { ...a, ...(isCountAsked ? { isCountNudged: true } : {}),
          ...(isCheckAsked ? { checkRefusals: (a.checkRefusals ?? 0) + 1 } : {}) }
      })
    })
    if (asked.length) return { ...result, block: asked.join('\n') }
    const isReport = row && !row.isHandedBack && !isOwnBehind(await read($, agents))
    const defects = isReport ? await defectsFor($, agentId, duringHandIn, e.last_assistant_message, testerWords().reportAgain) : undefined
    return defects === undefined ? result : { ...result, block: defects }
  })

  on('turn.complete', async ($, e, next) => {
    const agentId = e.agentId
    if (!agentId) isMessageUnderWay = false
    if (agentId) {
      await debugResume($, 'turn.complete', e)
      const at = await $.clock.now()
      if (e.usage?.model) await rememberClaudeModels($, [e.usage.model])
      await update($, agents, list =>
        withSign(list.map(a => {
          if (a.agentId !== agentId) return a
          // A run whose steps went unseen still gets the turn's own sum.
          const fallback = a.steps === 0 && e.usage
          // An answer ends a model turn, while the worker can still own live
          // background work. Keep it live until the roster confirms a finish,
          // unless the worker handed back its report: then its run is over.
          const isAnswer = e.reason === 'answer'
          const isOver = !isAnswer || a.isHandedBack === true
          const status: AgentRun['status'] = !isAnswer ? 'failed' : isOver ? 'done' : 'running'
          return {
            ...a,
            status,
            pendingCompletion: isOver ? undefined : true,
            isWaiting: isOver ? undefined : a.isWaiting,
            endedAt: isOver ? at : undefined,
            activity: undefined,
            activityId: undefined,
            activityAt: undefined,
            ...(isRelayed(a) ? { relayStatus: status, relayEndedAt: isOver ? at : undefined } : {}),
            ...(fallback && e.usage
              ? {
                  model: e.usage.model || a.model,
                  tokens: e.usage.input_tokens + e.usage.output_tokens + e.usage.cache_creation_input_tokens,
                  ...(a.isBilled ? {} : { costUsd: turnCostOf(e.usage.model || a.model, e.usage) }),
                }
              : {}),
          }
        }), agentId, at),
      )
      await update($, now, () => at)
      await syncRelayRuns($)
    }
    const result = await next(e)
    if (agentId && e.reason === 'answer') {
      try { await reconcile($, agentId) } catch { /* Keep the answer pending; the next tick retries. */ }
      await recordFinished($, recorder)
      await showPanel($)
    }
    return result
  })

  // The theme picker taking the panel's focus holds the panel still; the focus
  // moving on lets it catch up.
  on('ui.focus', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    const result = await next(e)
    if (result.deny) return result
    if ((e.element === 'theme' || e.element === 'language') && (e.plugin ?? 'savvy-progress') === 'savvy-progress') {
      const at = await $.clock.now()
      await update($, picking, () => at)
    } else if (await read($, picking)) {
      await update($, picking, () => 0)
      await showPanel($)
    }
    return result
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const s = tr()
    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui
    await applyTheme($)
    // The theme picker, on every surface that draws one.
    const Select = 'Select' in ui ? ui.Select : undefined
    const clockAt = await $.clock.now()
    const calendar = themeLabel(themeOn(clockAt))
    const themePicker = Select && (
      <Select
        key="theme"
        label={s.theme}
        value={await read($, picked)}
        options={[{ value: 'auto', label: `${s.auto}: ${calendar}` }, ...THEMES.map(t => ({ value: t, label: themeLabel(t) }))]}
        onSelect={value => {
          // The list is closed: the panel catches up and redraws in the new theme,
          // then holds still again, the focus staying on the picker. The hold is
          // renewed before the option is saved, which reloads the plugin.
          void (async () => {
            await showPanel($, true)
            await pickTheme($, value, false)
            const at = await $.clock.now()
            await update($, picking, () => at)
            await savePick($, OPTION, value)
          })()
        }}
      />
    )
    // The language picker beside it: a pick speaks at once and is kept in the option.
    const languagePicker = Select && (
      <Select
        key="language"
        label={s.language}
        value={langOption}
        options={[{ value: 'auto', label: s.langAuto }, ...LANGS.map(l => ({ value: l, label: LANG_NAME[l] }))]}
        onSelect={value => {
          // As for a theme: the panel catches up in the new language, then holds
          // still again; the hold is renewed before the save, which reloads the plugin.
          void (async () => {
            await pickLanguage($, value)
            await showPanel($, true)
            const at = await $.clock.now()
            await update($, picking, () => at)
            await saveLanguage($, value)
          })()
        }}
      />
    )
    // The copy once there is one, so the live values' changes do not redraw it. Never a
    // copy that lacks a run the live list holds as running (one taken before the run
    // started and not refreshed since, or held by the picker): the live values then.
    const copy = await read($, shown)
    const isBehind = copy !== null && (await read($, runningIds)).some(id => !copy.agents.some(a => a.id === id && a.status === 'running'))
    const view: PaneView = copy && !isBehind ? copy : { flow: await read($, flow), ...await standingShown($), agents: await read($, agents), past: await read($, past), plan: await read($, lastPlan), course: await read($, course), rulings: await read($, rulings), lead: await read($, leadModel), now: await $.clock.now(), models: await read($, models), usage: await read($, usageReadings), ...ratesShown(await read($, planRates), await $.clock.now()) }
    const hints = view.models ?? EMPTY_MODELS
    const usage = view.usage ?? EMPTY_USAGE
    const history = view.past ?? []
    // Every row the panel lists: the tasks reused workers finished before, then the live rows.
    const list = [...movedOn(history, view.agents), ...view.agents]
    const everyRun = [...history, ...view.agents]
    const f = view.flow
    const p: Panel = await read($, panel)
    const at = Math.max(view.now, ...list.map(a => a.startedAt), 0)

    const running = list.filter(a => a.status === 'running').reverse()
    const finished = list.filter(a => a.status !== 'running' && isShown(a)).reverse()
    const planned = plannedOf(f, everyRun)
    const presses = await read($, linePresses)
    const { own, under } = listOf(view, { running, finished, planned }, at, presses)
    const ownRows = withTesters(own, !p.isDoneCollapsed)
    const roundRows = under.map(({ line, rows }) => {
      const { running, finished } = withTesters(rows)
      return { line, agents: [...running, ...finished], planned: rows.planned }
    })
    const t = flowTotals(view, everyRun, at)
    // The pane's title says "Agents"; inside, only the flow's own name.
    const title = f && !f.isFinished && !view.isStanding ? f.title : ''
    const standingLines = (cut?: (title: string, rest: string) => string): string[] =>
      view.isStanding ? headerLines(STANDING_WORDS[lang], closedFlowOf(f, view.course), clockTime, cut) : []

    const toggleCompact = (
      <Button
        key="compact"
        label={p.isCompact ? s.expand : s.collapse}
        plain
        onPress={async () => {
          await remounted($)
          await update($, panel, prev => ({ ...prev, isCompact: !prev.isCompact }))
        }}
      />
    )
    const toggleDone = (
      <Button
        key="done"
        label={`${p.isDoneCollapsed ? '▸' : '▾'} ${s.finished} · ${own.finished.length}`}
        plain
        onPress={() => update($, panel, prev => ({ ...prev, isDoneCollapsed: !prev.isDoneCollapsed }))}
      />
    )
    const clearButton = (
      <Button
        key="clear-done"
        label={s.clearFinished}
        plain
        onPress={async () => {
          await clearDone($)
          await showPanel($, true)
        }}
      />
    )
    const doneHeader = (
      <Box key="done-header" flexDirection="row" flexWrap="wrap" alignItems="center" gap={1}>
        {toggleDone}
        {clearButton}
      </Box>
    )
    // Under a line there is no Finished heading to stand beside.
    const isClearOnTop = finished.length > 0 && !own.finished.length
    const isEmpty = list.filter(isShown).length === 0 && planned.length === 0 && !under.length
    const controls = ({ first, more = [] }: { first?: typeof toggleCompact; more?: (typeof toggleCompact)[] } = {}) => (
      <Box flexDirection="row" flexWrap="wrap" alignItems="center" gap={1}>
        {first}
        {toggleCompact}
        {more}
        {themePicker}
        {languagePicker}
      </Box>
    )
    // The chips move: the trips already under way do not start again there.
    const pressLine = async (line: string, isOpen: boolean) => {
      await remounted($)
      const pressedAt = await $.clock.now()
      await update($, linePresses, held => withPress(held, { line, isOpen, at: pressedAt }))
    }
    const summaryOf = (costs: string): string => `≈ ${costs}, ${familyTokens(t)} ${s.tokensWord}, ${fmtTime(t.time)}`
    const summary = summaryOf(familyCosts(t))

    if (e.surface === 'desktop' && 'Svg' in ui) {
      const { Svg } = ui
      const W = Math.max(240, Math.min(900, (e.props.bodyColumns || 40) * 8 - 8))
      const section = (key: string, text: string) => (
        <Text key={key} dimColor>
          {text}
        </Text>
      )

      if (p.isCompact) {
        return (
          <Box flexDirection="column" gap={1}>
            <Svg source={compactSvg(W, list.filter(isShown), planned, t, usage, at)} alt={`${list.filter(isShown).length} ${s.agentsCount}, ${summary}`} width={W} height={compactHeight(usage)} />
            {controls()}
          </Box>
        )
      }
      const costs = headerCosts(W, t, view.rates)
      const drawnLines = standingLines((name, rest) => fitText(name, STANDING_HEADER_SIZE, W - textWidth(rest, STANDING_HEADER_SIZE)))
      const alt = [title ? `${title}: ${summaryOf(costs.said)}` : '', ...standingLines(), title ? '' : summaryOf(costs.said)].filter(Boolean).join('. ')
      const header = <Svg source={headerSvg(W, title, t, costs, at, usage, drawnLines)} alt={alt} width={W} height={headerHeight(title, W, usage, drawnLines)} />
      const openGantt = async () => openInPane($, { kind: 'gantt', at: await $.clock.now() }, watcher)
      const held = await read($, opened)
      const ruledTask = held?.kind === 'pictures' ? ruledTaskOf(held.card, circuitTasks(view), circuitRuns(view, at)) : undefined
      // Pictures with no ruling any more give way to the card they were opened from.
      const inPlace = held?.kind === 'pictures' && !ruledTask ? held.card : undefined
      const backButton = <Button key="back" label={s.back} plain onPress={() => goBack($, watcher, inPlace)} />
      const ganttButton = <Button key="gantt" label={GANTT_LABEL} plain onPress={openGantt} />
      const openWorker = async (run: CardRun, here: Opened | null, origin?: { x: number; y: number }) =>
        openInPane($, { ...cardFrom(here, run), at: await $.clock.now(), ...(origin ? { origin } : {}) }, watcher)
      const press = (zone: Zone, here: Opened | null) => {
        switch (zone.opens) {
          case 'gantt': return openGantt()
          case 'worker': return openWorker(zone, here, { x: zone.x + zone.w / 2, y: zone.y + zone.h / 2 })
          case 'pictures': return here?.kind === 'worker' ? $.clock.now().then(now => openInPane($, { ...picturesFrom(here), at: now }, watcher)) : undefined
          case 'line': return pressLine(zone.line, zone.isOpen)
          case 'phase': return update($, phasePress, () => (zone.isOpen ? zone.press : null))
          default: return zone satisfies never
        }
      }
      const spacer = (key: string, across: number, down: number) => <Svg key={key} source={blankSvg(across, down)} alt="" width={across} height={down} />
      // The board is replaced whenever a word on it changes; what moves lies over it, and is replaced only when the flow
      // does. The popup of a phase over both, then a grid of transparent buttons.
      const layers = (board: Pick<GanttDrawing, 'source' | 'alt' | 'height' | 'zones' | 'popup'> & Pick<WorkerCard, 'hover'>, actors: Actors, here: Opened | null) => (
        <Box position="relative" flexDirection={board.hover ? 'column' : undefined}>
          <Svg key="board" source={board.source} alt={board.alt} width={W} height={board.height} />
          {board.hover && board.hover.top + board.hover.height > board.height && spacer('below-card', W, board.hover.top + board.hover.height - board.height)}
          <Box position="absolute" top={0} left={0}>
            <Svg key="actors" source={actors.source} alt={s.agentsCount} width={W} height={actors.height} />
          </Box>
          {board.popup && (
            <Box key="popup" position="absolute" top={0} left={0}>
              <Svg key="popup" source={board.popup.source} alt={board.popup.alt} width={W} height={board.popup.height} />
            </Box>
          )}
          {board.hover && (
            <Box key="timeline-hover" position="absolute" top={0} left={0} flexDirection="column" gap={0}>
              {spacer('above-timeline', W, board.hover.top)}
              <Svg key="timeline-details" source={board.hover.source} alt={board.hover.alt} width={W} height={board.hover.height} isInteractive />
            </Box>
          )}
          {board.zones.length > 0 && (
            <Box position="absolute" top={0} left={0} flexDirection="column" gap={0}>
              {gridOf(board.zones).flatMap((row, i) => [
                ...(row.before ? [spacer(`above-${i}`, 1, row.before)] : []),
                <Box key={`row-${i}`} flexDirection="row" alignItems="flex-start" gap={0} flexShrink={0}>
                  {row.cells.flatMap(({ zone, ...cell }) => [
                    ...(cell.before ? [spacer(`before-${zone.key}`, cell.before, 1)] : []),
                    <Box key={`cell-${zone.key}`} flexDirection="column" gap={0} flexShrink={0}>
                      {cell.above > 0 && spacer(`over-${zone.key}`, cell.w, cell.above)}
                      <Button key={`open-${zone.key}`} plain label={zone.label} onPress={() => press(zone, here)}>
                        {spacer(`zone-${zone.key}`, cell.w, cell.h)}
                      </Button>
                    </Box>,
                  ])}
                </Box>,
              ])}
            </Box>
          )}
        </Box>
      )
      if (held && ruledTask) {
        const { pictures = [] } = ruledTask.facts.ruling
        const seen = await shelf.seenIn(openingOf(held.at, pictures), () => picturesSeen(pictures, pictureFiles($)))
        const shownView = rulingView(ruledTask, seen, W, RULED_WORDS[lang], lang)
        const Image = 'Image' in ui ? ui.Image : undefined
        return (
          <Box flexDirection="column" gap={1}>
            {header}
            {controls({ first: backButton })}
            <Svg key="ruling" source={shownView.head.source} alt={shownView.head.alt} width={W} height={shownView.head.height} />
            {shownView.pictures.map(({ png, alt: says, columns, rows, caption }, i) => (
              <Box key={`picture-${i}`} flexDirection="column">
                {png !== undefined && (Image ? <Image key={`picture-${i}`} source={{ png }} columns={columns} rows={rows} alt={says} /> : <Text dimColor>{says}</Text>)}
                <Svg key={`says-${i}`} source={caption.source} alt={caption.alt} width={W} height={caption.height} />
              </Box>
            ))}
          </Box>
        )
      }
      shelf.clear()
      const what = inPlace ?? held
      const copied = view.opened
      const inside = what && what.kind !== 'pictures' && openedOf(what, copied && JSON.stringify(copied.what) === JSON.stringify(what) ? copied.data : await openedData($, what, everyRun), view, W, at, clockAt, { lines: presses, phase: await read($, phasePress) })
      if (what && inside) {
        // Replaced during the entrance, what moves goes on from there. Past it the entrance leaves the source, so that a
        // panel the host puts on the screen again does not play it again.
        const gone = Math.max(0, clockAt - what.at)
        const { source: whole } = inside.actorsAt(0)
        if (!entering || entering.openedAt !== what.at || entering.whole !== whole) entering = { openedAt: what.at, whole, drawn: inside.actorsAt(gone) }
        hovering = inside.hover && heldHover(hovering, inside.hover, `${what.kind === 'worker' ? what.worker : ''}/${inside.startedAt}/${what.at}/${W}/${lang}`, clockAt)
        return (
          <Box flexDirection="column">
            {header}
            {controls({ first: backButton })}
            {layers({ ...inside, hover: hovering?.hover }, gone < ENTRANCE_MS ? entering.drawn : inside.actorsAt(gone), { ...what, ...(inside.startedAt === undefined ? {} : { startedAt: inside.startedAt }) })}
          </Box>
        )
      }
      // Read as it is, never from the copy: a press shows the other view at once.
      const isCircuit = (await read($, pickedView)) === 'circuit'
      const toggleView = (
        <Button
          key="view"
          label={isCircuit ? s.showList : s.showCircuit}
          plain
          onPress={async () => {
            const next = isCircuit ? 'list' : 'circuit'
            await remounted($)
            await update($, pickedView, () => next)
            // Not kept: the pick still holds until the next load.
            await savePick($, VIEW_OPTION, next)
          }}
        />
      )
      if (width.W !== W) width = { W, since: width.W ? clockAt : 0 }
      // The panel's copy can lag behind, so a redraw uses the current time for trips.
      const drawn = isCircuit ? circuitOf(view, W, at, clockAt, Math.max(width.since, await read($, remountedAt)), presses) : null
      if (drawn) {
        return (
          <Box flexDirection="column">
            {header}
            {controls({ more: drawn === 'empty' ? [toggleView, ganttButton] : [toggleView] })}
            {drawn === 'empty' ? <Text dimColor>{s.empty}</Text> : layers(drawn, { source: drawn.actors, height: drawn.height }, null)}
          </Box>
        )
      }
      const agentRow = (a: AgentRun) => {
        const state = a.status === 'running' ? s.isRunning : s.isFinished
        const said = `${a.description}: ${runModel(a, false, hints)}, ${stillNote(a, at) ?? state}`
        return (
          // A worker's earlier task is in the list too, under the same id.
          <Button key={`open-${a.id}@${a.startedAt}`} plain label={said} onPress={() => openWorker({ worker: a.agentId ?? a.id }, null)}>
            <Svg key={a.id} source={agentSvg(W, a, at, hints, usage)} alt={said} width={W} height={66} />
          </Button>
        )
      }
      const plannedRow = (pl: Planned) => (
        <Svg key={`plan-${pl.n}`} source={plannedSvg(W, pl, hints)} alt={`${pl.n}. ${pl.title}: ${s.isPlanned}`} width={W} height={46} />
      )
      const lineButton = (line: FlowLine) => {
        const said = line.isOpen ? line.labels.close : line.labels.open
        return (
          <Button key={`open-line:${line.key}`} plain label={said} onPress={() => pressLine(line.key, !line.isOpen)}>
            <Svg key={line.key} source={listLineSvg(W, line)} alt={said} width={W} height={LIST_LINE_H} />
          </Button>
        )
      }
      return (
        <Box flexDirection="column">
          {header}
          {controls({ more: [toggleView, ganttButton, ...(isClearOnTop ? [clearButton] : [])] })}
          {isCircuit && <Text dimColor>{s.noCircuit}</Text>}
          {isEmpty && <Text dimColor>{s.empty}</Text>}
          {ownRows.running.length > 0 && section('h-run', `${s.running} · ${own.running.length}`)}
          {ownRows.running.map(agentRow)}
          {own.finished.length > 0 && doneHeader}
          {ownRows.finished.map(agentRow)}
          {own.planned.length > 0 && section('h-plan', `${s.planned} · ${own.planned.length}`)}
          {own.planned.map(plannedRow)}
          {roundRows.flatMap(({ line, agents, planned }) => [
            lineButton(line),
            ...(line.isOpen ? [...agents.map(agentRow), ...planned.map(plannedRow)] : []),
          ])}
        </Box>
      )
    }

    // Terminal: the same content in text rows.
    const cols = Math.max(24, e.props.bodyColumns || 40)
    const barW = Math.max(6, Math.min(20, cols - 34))
    const row = (a: AgentRun) => {
      const tier = tierOf(a.type)
      const color = colorOf(tier)
      const ctx = ctxOf(a)
      const progress = progressOf(a)
      const model = runModel(a, true, hints)
      const note = stepLine(a, at)
      const isAmber = isStill(a, at)
      const steps = note && !isAmber ? `${note} · ` : ''
      return (
        <Box key={a.id} flexDirection="column" marginBottom={1}>
          <Box flexDirection="row" gap={1}>
            <Text color={color}>▣</Text>
            <Text bold wrap="truncate-end">
              {a.description || a.type}
            </Text>
            <Text color={a.status === 'failed' ? 'red' : a.status === 'done' ? 'green' : isAmber ? BUDGET_AMBER : color}>{STATUS_GLYPH[a.status]}</Text>
          </Box>
          <Text dimColor wrap="truncate-end">
            {'  '}
            {[tier === 'other' ? a.type : tier, model, a.round > 1 ? `${s.attempt} ${a.round}` : ''].filter(Boolean).join(' · ')}
          </Text>
          <Text wrap="truncate-end">
            {'  '}
            {progress === null ? <Text dimColor>{ctxBar(ctx, barW)}</Text>
              : isCountLeftOpen(a) ? <Text dimColor>{ctxBar(progress * 100, barW)}</Text>
              : <Text color={color}>{ctxBar(progress * 100, barW)}</Text>}
            {isAmber && <Text color={BUDGET_AMBER}>{` ${note} ·`}</Text>}
            <Text dimColor>
              {' '}
              {steps}{rowStats(a, usage, at)}
            </Text>
          </Text>
        </Box>
      )
    }

    const plannedRow = (pl: Planned) => {
      const waits = pl.after.length ? `${s.after} ${pl.after.join(', ')}` : ''
      return (
        <Box key={`plan-${pl.n}`} flexDirection="column" marginBottom={1}>
          <Text dimColor wrap="truncate-end">
            <Text color={colorOf(plannedTier(pl))}>▢</Text> {pl.n}. {pl.title} ◷
          </Text>
          <Text dimColor wrap="truncate-end">
            {'  '}
            {[plannedName(pl), plannedModel(pl, hints), waits].filter(Boolean).join(' · ')}
          </Text>
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        <Box flexDirection="row" justifyContent="space-between">
          <Text bold wrap="truncate-end">
            {title}
          </Text>
          {toggleCompact}
        </Box>
        {standingLines().map((line, i) => <Text key={`standing-${i}`} dimColor wrap="truncate-end">{line}</Text>)}
        <Text dimColor>
          {summary}
        </Text>
        {themePicker}
        {languagePicker}
        {!p.isCompact && isClearOnTop && clearButton}
        {p.isCompact ? (
          <Text wrap="truncate-end">
            {[...running, ...finished].map(a => (
              <Text key={a.id} color={colorOf(tierOf(a.type))}>
                {STATUS_GLYPH[a.status]}{' '}
              </Text>
            ))}
            {planned.map(pl => (
              <Text key={`plan-${pl.n}`} dimColor>
                ◷{' '}
              </Text>
            ))}
          </Text>
        ) : (
          <Box flexDirection="column" marginTop={1}>
            {isEmpty && <Text dimColor>{s.empty}</Text>}
            {ownRows.running.length > 0 && <Text dimColor>{s.running} · {own.running.length}</Text>}
            {ownRows.running.map(row)}
            {own.finished.length > 0 && doneHeader}
            {ownRows.finished.map(row)}
            {own.planned.length > 0 && <Text dimColor>{s.planned} · {own.planned.length}</Text>}
            {own.planned.map(plannedRow)}
            {roundRows.flatMap(({ line, agents, planned }) => [
              <Button key={`open-line:${line.key}`} plain label={lineText(line)} onPress={() => pressLine(line.key, !line.isOpen)} />,
              ...(line.isOpen ? [...agents.map(row), ...planned.map(plannedRow)] : []),
            ])}
          </Box>
        )}
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const f = await read($, flow)
    const isBetween = await isBetweenFlows($)
    // Put away with savvy flow on, the line of a closed flow does not come back as its bar once savvy flow is off.
    const isPutAway = (isBetween || f?.isFinished) && await read($, isBarHidden)
    if (e.props.hasSurvey || isPutAway || (f === null && !isBetween)) return next(e)
    await applyTheme($)

    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui
    const list = await read($, agents)
    // The panel's rows: running, finished and planned.
    const history = await read($, past)
    const crew = [...movedOn(history, list), ...list].filter(isShown).length + plannedOf(f, [...history, ...list]).length
    const active = runningOf(list)
    const crewButton = (
      <Button key="savvy-agents" label={`×${crew}`} plain onPress={() => void togglePane($, watcher)} />
    )
    const dismiss = (
      <Button
        key="savvy-dismiss"
        label="✕"
        plain
        role="dismiss"
        onPress={async () => {
          // With no flow open the line alone goes: the panel's header still says which was the last.
          if (await isBetweenFlows($)) return update($, isBarHidden, () => true)
          const dismissed = await read($, flow)
          if (isWorkOpen(dismissed)) await update($, putAway, () => dismissed)
          await update($, flow, () => null)
        }}
      />
    )
    if (f === null || isBetween) {
      const line = barLine(STANDING_WORDS[lang], closedFlowOf(f, await read($, course)), clockTime)
      return (
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Box flexGrow={1} flexShrink={1} minWidth={0}>
            {e.surface !== 'terminal' && 'Svg' in ui ? <ui.Svg source={standingRowSvg(line, barWidth(e.props.bodyColumns))} alt={line} /> : <Text dimColor wrap="truncate-end">{line}</Text>}
          </Box>
          {crewButton}
          {dismiss}
        </Box>
      )
    }
    const percent = `${Math.round(ratio(f, active) * 100)}%`

    if ('Svg' in ui) {
      const { Svg } = ui
      const width = barWidth(e.props.bodyColumns)
      return (
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Box flexGrow={1} flexShrink={1} minWidth={0}>
            <Svg source={rowSvg(f, width, active)} alt={`${f.title}: ${label(f, active)}, ${percent}`} />
          </Box>
          {crewButton}
          {dismiss}
        </Box>
      )
    }

    const cols = e.props.bodyColumns
    const titleW = Math.max(8, Math.min(30, f.title.length + 2, Math.floor(cols / 3)))
    const width = Math.max(6, Math.min(40, cols - titleW - 32))
    return (
      <Box flexDirection="row" gap={2}>
        <Box width={titleW} flexShrink={0}>
          <Text color={f.isFinished ? DONE : ACCENT}>● </Text>
          <Text wrap="truncate-end">{f.title}</Text>
        </Box>
        <Text color={f.isFinished ? DONE : ACCENT}>{barText(f, width, active)}</Text>
        <Text bold>{label(f, active)}</Text>
        <Text dimColor>{percent}</Text>
        {dressOf() ? <Text>{dressOf()?.glyph}</Text> : <Text color={CLAY}>▣</Text>}
        {crewButton}
        {dismiss}
      </Box>
    )
  })
}
