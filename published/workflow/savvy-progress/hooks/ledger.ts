// The money as Claude Code's own ledger has it: a running total for each agent and one for the session, which holds them all.
// Pure: a reading comes in, what the counters become goes out. The price list (`prices.ts`) serves where there is no ledger.
import type { AgentRun, FlowSpend, LedgerReading, UsageReadings } from '../types'

/** A total as a reading, or undefined where the host keeps no ledger. */
export const readingOf = (cost: { usd: number } | undefined, at: number): LedgerReading | undefined =>
  cost && Number.isFinite(cost.usd) && cost.usd >= 0 ? { usd: cost.usd, at } : undefined

// Two readings can be written in the other order than they were taken: the older one says nothing new.
export const isOlder = (reading: Pick<LedgerReading, 'at'>, last: LedgerReading | undefined): boolean => last !== undefined && reading.at <= last.at

/** What was billed between two readings. A lower total is a ledger that began again, from zero: all of it came since. */
const riseFrom = (last: LedgerReading | undefined, { usd }: LedgerReading): number =>
  last === undefined || usd < last.usd ? usd : usd - last.usd

/** The row with its agent's total read: its cost is what the total gained since the row began, in place of any price of the list. */
export const billed = <Row extends AgentRun>(row: Row, reading: LedgerReading | undefined): Row => {
  if (!reading || isOlder(reading, row.ledger) || (row.isBilled && row.ledger?.usd === reading.usd)) return row
  return { ...row, costUsd: (row.isBilled ? row.costUsd : 0) + riseFrom(row.ledger, reading), ledger: reading, isBilled: true }
}

/** The row after a model step that the list prices at `listed`: one the ledger has answered for never goes by the list again. */
export const steppedCost = (row: AgentRun, reading: LedgerReading | undefined, listed: number): Pick<AgentRun, 'costUsd' | 'ledger' | 'isBilled'> => {
  const { costUsd, ledger, isBilled } = billed(row, reading)
  return { costUsd: isBilled ? costUsd : costUsd + listed, ...(ledger ? { ledger } : {}), ...(isBilled ? { isBilled } : {}) }
}

/** Where the ledger stands for the agent's next row. With no reading of it, the list's price is the best guess of what it holds. */
export const startAfter = ({ ledger, isBilled, costUsd }: AgentRun): LedgerReading | undefined =>
  isBilled || !costUsd ? ledger : { usd: (ledger?.usd ?? 0) + costUsd, at: ledger?.at ?? 0 }

/** The session's Claude spend after a reading. `listed` is the list's price of a step just made: it counts with no ledger, and
 * for the step before its first answer, which has no earlier total to be measured from. */
export const spentAfter = (usage: UsageReadings, reading: LedgerReading | undefined, listed: number): UsageReadings => {
  const { ledger, spentUsd } = usage
  const isMeasured = ledger !== undefined
  if (reading ? isOlder(reading, ledger) || reading.usd === ledger?.usd : isMeasured || !listed) return usage
  const gained = reading && isMeasured ? riseFrom(ledger, reading) : listed
  return { ...usage, spentUsd: { ...spentUsd, claude: (spentUsd?.claude ?? 0) + gained }, ...(reading ? { ledger: reading } : {}) }
}

const workersUsd = (rows: readonly AgentRun[]): number => rows.reduce((sum, row) => sum + row.costUsd, 0)

/** Where the money stands, with `rows` on the board; undefined with no ledger. */
export const flowSpendFrom = ({ ledger, spentUsd }: UsageReadings, rows: readonly AgentRun[]): FlowSpend | undefined =>
  ledger && { sessionUsd: spentUsd?.claude ?? 0, workersUsd: workersUsd(rows) }

/** What the orchestrator itself cost between two moments: the session's spend less that of the Claude rows, of the plan or not,
 * the resumed workers' earlier ones included. Undefined with no ledger. */
export const orchestratorCost = (start: FlowSpend | undefined, end: FlowSpend | undefined): number | undefined =>
  start && end ? Math.max(0, end.sessionUsd - start.sessionUsd - (end.workersUsd - start.workersUsd)) : undefined

/** The start of a flow taken up again at `now`: what its orchestrator had cost stays, what was spent since it was over does not count. */
export const startResumed = (start: FlowSpend | undefined, end: FlowSpend | undefined, now: FlowSpend | undefined): FlowSpend | undefined =>
  now && { ...now, sessionUsd: now.sessionUsd - (orchestratorCost(start, end) ?? 0) }
