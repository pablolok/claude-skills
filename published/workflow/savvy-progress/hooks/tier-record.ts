// How a tier has done: what its past tasks say of the next one, over sessions and projects, and the line that tells it to
// the orchestrator. Pure: the samples come from the store (`record.ts`), the rates from the plan's windows.
import type { PlanWindowKey, Runs, RunSample, WindowRates } from '../types'
import { isFinished } from './record'
import { MINUTE_MS } from './sketch'

export type TierRecord = {
  /** Its finished tasks. */
  tasks: number
  /** The share of them finished in one round, from 0 to 1. A report sent back for its check is still that round. */
  firstRound: number
  /** The median time. */
  ms: number
  /** The median cost, of the tasks whose cost is known. */
  usd?: number
  /** Runs that failed or were stopped, of any task. */
  stopped: number
}

const isCodex = (tier: string): boolean => tier.startsWith('codex-')

/** A relay's sample under Claude's model says how long the relay took, not Codex: earlier versions left many. */
const isOwn = (tier: string, { model }: RunSample): boolean => !isCodex(tier) || !model.startsWith('claude-')

const median = (values: readonly number[]): number | undefined => {
  const sorted = [...values].sort((a, b) => a - b)
  const low = sorted[Math.floor((sorted.length - 1) / 2)], high = sorted[Math.floor(sorted.length / 2)]
  return low === undefined || high === undefined ? undefined : (low + high) / 2
}

/** The record of a tier on the model it used last; undefined until it has finished a task on it. */
export const tierRecord = (tier: string, samples: readonly RunSample[]): TierRecord | undefined => {
  const own = samples.filter(sample => isOwn(tier, sample))
  const model = own.at(-1)?.model
  const last = own.filter(sample => sample.model === model)
  const finished = last.filter(isFinished)
  const ms = median(finished.map(sample => sample.ms))
  if (ms === undefined) return undefined
  const usd = median(finished.flatMap(sample => (sample.isPriced ? [sample.usd] : [])))
  return { tasks: finished.length, firstRound: finished.filter(sample => sample.rounds === 1).length / finished.length, ms,
    ...(usd === undefined ? {} : { usd }), stopped: last.reduce((sum, sample) => sum + (sample.stopped ?? 0), 0) }
}

/** How much of a window a task of a tier takes, in percent to a tenth: Claude's tiers only, as no rate of Codex's is measured. */
export const windowShare = (tier: string, usd: number | undefined, rate: number | undefined): number | undefined =>
  usd === undefined || rate === undefined || isCodex(tier) ? undefined : Math.round(usd * rate * 10) / 10

const WINDOWS: readonly { key: PlanWindowKey; name: string }[] = [{ key: 'fiveHour', name: '5h' }, { key: 'week', name: 'week' }]

const moneyText = (usd: number): string => `$${usd >= 10 ? Math.round(usd) : Number(usd.toFixed(usd >= 1 ? 1 : 2))}`
const timeText = (ms: number): string => (ms < MINUTE_MS ? '<1m' : `${Math.round(ms / MINUTE_MS)}m`)

type Entry = { tasks: number; usd: number; start: string; shares: string; end: string }

const entryOf = (tier: string, record: TierRecord, rates: WindowRates): Entry => {
  const { tasks, firstRound, ms, usd, stopped } = record
  const shares = WINDOWS.flatMap(({ key, name }) => {
    const share = windowShare(tier, usd, rates[key])
    return share === undefined ? [] : [` ${name} ${share}%`]
  })
  return { tasks, usd: usd ?? 0, shares: shares.join(''), end: stopped ? ` ${stopped} stopped` : '',
    start: `${tier} ${tasks} ${tasks === 1 ? 'task' : 'tasks'} ${Math.round(firstRound * 100)}% first${usd === undefined ? '' : ` ${moneyText(usd)}`} ${timeText(ms)}` }
}

const written = (entries: readonly Entry[]): string => `estimates: ${entries.map(({ start, shares, end }) => start + shares + end).join('; ')}`

/** The orchestrator reads the line at every call: it stays short with every tier on it. */
export const LINE_MAX = 420

/** The `estimates:` line, a tier after another; undefined while no tier has finished a task. Where it would be too long, first the
 * shares go, from the tier that costs least, as they follow from its cost; then the tiers with the fewest tasks. */
export const estimatesLine = (tiers: readonly string[], runs: Runs, rates: WindowRates): string | undefined => {
  let entries = tiers.flatMap(tier => {
    const record = tierRecord(tier, runs[tier] ?? [])
    return record ? [entryOf(tier, record, rates)] : []
  })
  while (written(entries).length > LINE_MAX) {
    const shared = entries.filter(entry => entry.shares)
    const cheapest = shared.reduce<Entry | undefined>((least, entry) => (least && least.usd <= entry.usd ? least : entry), undefined)
    const rarest = entries.reduce((least, entry) => (entry.tasks <= least.tasks ? entry : least))
    entries = cheapest ? entries.map(entry => (entry === cheapest ? { ...entry, shares: '' } : entry)) : entries.filter(entry => entry !== rarest)
  }
  return entries.length ? written(entries) : undefined
}
