// Where a flow's money went: the parts its cost is made of, and what each task took. Pure: the flow's rows come in with
// their costs, the drawing (`money-section.ts`) reads what goes out.
import type { PlanFamily } from '../types'
import { inOrder } from './run-order'
import type { OrderedRun } from './run-order'

/** What a row's cost can be, each with a remedy of its own; the orchestrator has no row. */
export type RowPart = 'firstRound' | 'furtherRounds' | 'stopped' | 'outside'
export type MoneyPart = 'orchestrator' | RowPart
/** What a task's bar is made of. */
export type TaskPart = Exclude<RowPart, 'outside'>

/** A Codex session as a row's status tells it: all it has used, what the rows before it did included. */
export type CodexMeter = { session: string; tokens: number; usd: number }

/** A row of the flow. `key` is the title it is matched by, `round` the attempt at its task. */
export type MoneyRow = Pick<OrderedRun, 'startedAt' | 'isLive'> & {
  key: string
  title: string
  round: number
  /** It failed, or was stopped, before its work was over. */
  isStopped: boolean
  /** It was a task of the plan when its worker moved on, whether the plan still has it or not. */
  isTask?: boolean
  /** A tester's: it has the key of the task it tries, and its cost goes with the attempt it tried. */
  isTester?: boolean
  claudeUsd: number
  /** One for each Codex session it used. */
  codex?: readonly CodexMeter[]
}

/** The same cost by the plan it was taken from. */
export type FamilyMoney = Record<PlanFamily, number>

export type TaskMoney = { title: string; families: FamilyMoney } & Record<TaskPart, number>

export type Money = {
  parts: Record<MoneyPart, number>
  /** All the parts together. */
  families: FamilyMoney
  /** The tasks with a cost, the costliest first. */
  tasks: TaskMoney[]
  isOrchestratorKnown: boolean
}

export type MoneyInput = {
  rows: readonly MoneyRow[]
  plan: readonly { key: string; title: string }[]
  /** Undefined where Claude Code keeps no ledger. */
  orchestratorUsd?: number
}

/** What each reading of one session, oldest first, adds to those before it: together, what its fullest one says. */
const gainsOf = (meters: readonly CodexMeter[]): number[] => {
  let fullest: CodexMeter | undefined
  const reached = meters.map(meter => {
    if (!fullest || meter.tokens >= fullest.tokens) fullest = meter
    return fullest.usd
  })
  // A session resumed on a cheaper model is priced anew as a whole: a row keeps no more than the session costs in the end.
  const held = reached.map((_, i) => Math.min(...reached.slice(i)))
  return held.map((usd, i) => usd - (held[i - 1] ?? 0))
}

/** Each row, oldest first, with its cost: Claude's, and what its Codex sessions gained in it. */
const costed = (rows: readonly MoneyRow[]): { row: MoneyRow; cost: FamilyMoney }[] => {
  const ordered = inOrder(rows)
  const sessions = new Map<string, { row: MoneyRow; meter: CodexMeter }[]>()
  for (const row of ordered) for (const meter of row.codex ?? []) sessions.set(meter.session, [...(sessions.get(meter.session) ?? []), { row, meter }])
  const gained = new Map<MoneyRow, number>()
  for (const readings of sessions.values()) {
    const gains = gainsOf(readings.map(r => r.meter))
    readings.forEach(({ row }, i) => gained.set(row, (gained.get(row) ?? 0) + (gains[i] ?? 0)))
  }
  return ordered.map(row => ({ row, cost: { claude: row.claudeUsd, codex: gained.get(row) ?? 0 } }))
}

const addTo = (all: FamilyMoney, { claude, codex }: FamilyMoney): void => {
  all.claude += claude
  all.codex += codex
}

/** What a task took in all. */
export const costOfTask = ({ firstRound, furtherRounds, stopped }: TaskMoney): number => firstRound + furtherRounds + stopped

/** The parts add up to what the rows and the orchestrator cost together. */
export const moneyOf = ({ rows, plan, orchestratorUsd }: MoneyInput): Money => {
  const parts: Money['parts'] = { orchestrator: orchestratorUsd ?? 0, firstRound: 0, furtherRounds: 0, stopped: 0, outside: 0 }
  const families: FamilyMoney = { claude: orchestratorUsd ?? 0, codex: 0 }
  const taskOf = ({ title }: { title: string }): TaskMoney => ({ title, families: { claude: 0, codex: 0 }, firstRound: 0, furtherRounds: 0, stopped: 0 })
  const tasks = new Map([...rows.filter(row => row.isTask), ...plan].map(named => [named.key, taskOf(named)]))
  const tried = new Set<string>()
  // The part of the last attempt at each task.
  const attempt = new Map<string, TaskPart>()
  for (const { row, cost } of costed(rows)) {
    const task = tasks.get(row.key)
    const usd = cost.claude + cost.codex
    // A new worker counts its attempts from one, on a task that another has already handed in too.
    const ownPart: TaskPart = row.isTester ? attempt.get(row.key) ?? 'firstRound' : row.round > 1 || tried.has(row.key) ? 'furtherRounds' : 'firstRound'
    const taskPart: TaskPart = row.isStopped ? 'stopped' : ownPart
    if (!row.isTester) attempt.set(row.key, ownPart)
    if (!row.isStopped && !row.isTester) tried.add(row.key)
    // What was stopped is told as such wherever it ran: it is money that bought nothing.
    parts[task || row.isStopped ? taskPart : 'outside'] += usd
    addTo(families, cost)
    if (!task) continue
    task[taskPart] += usd
    addTo(task.families, cost)
  }
  return { parts, families, isOrchestratorKnown: orchestratorUsd !== undefined,
    tasks: [...tasks.values()].filter(task => costOfTask(task) > 0).sort((a, b) => costOfTask(b) - costOfTask(a)) }
}
