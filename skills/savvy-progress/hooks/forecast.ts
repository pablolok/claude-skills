// When each task of the plan ends, and which ones decide when it is all over. Pure: the durations of past tasks and
// the time come from the panel. A task waits for the ones before it and for a place: a flow runs only so many at once.
import type { Size } from '../types'
import { currentOf, inOrder, isOpen, linksOf, stepsOf } from './crew'
import type { CircuitRun, CircuitTask } from './circuit'
import { MINUTE_MS } from './sketch'
import { workTime } from './spent'

/** How long past tasks took, in milliseconds, by tier: the `figure` of a task or a run. */
export type Durations = Readonly<Record<string, readonly number[]>>

/** How long the past tasks that had a size took, in milliseconds. */
export type SizeDurations = Readonly<Partial<Record<Size, readonly number[]>>>

/** An estimated slot still has work left. `isLate`: its worker is past the usual time, with no steps that tell its pace.
 * `isInLine`: all it waits for is done before a place is free for it. `yesAt`: it also waits for the user's yes, which
 * nobody can foresee: its times are as if that came as soon as it can, which is then. */
export type Slot = { from: number; to: number; isEstimate: boolean; isLate?: boolean; isInLine?: boolean; yesAt?: number }

export type Forecast = {
  /** One per task; null when nothing tells how long it takes. */
  slots: (Slot | null)[]
  /** The 1-based tasks with no slack, in order: a delay of one delays the end. One holds the next because the next waits
   * for it or takes its place. Empty once all is delivered. */
  chain: number[]
  /** The end of the last task, null while some task has no time. */
  end: number | null
  /** The 1-based tasks whose result needs a yes the user has not said: it was said once a task that waits for one has a run. */
  asking: number[]
}

// ---------------------------------------------------------------------------
// How long a task takes.

// The flow's last tasks of a tier tell more than those of other work: each counts as three.
const OWN_RECENT = 8
const OWN_WEIGHT = 3
// Fewer closed steps than this say nothing about the pace.
const STEPS_FOR_PACE = 2
// Fewer past tasks than this that took longer say nothing about a late one: it has half of its time again to go.
const LONGER_FOR_LATE = 2
const LATE_SHARE = 0.5
// However late a task is, this share of its tier's usual time is still to come.
const LEAST_LEFT = 0.1

type PastTask = { ms: number; weight: number }
type Past = { tasks: readonly PastTask[]; usual: number }

const medianOf = (times: readonly number[]): number | null => {
  const sorted = [...times].sort((a, b) => a - b)
  const [low, high] = [sorted[Math.floor((sorted.length - 1) / 2)], sorted[Math.floor(sorted.length / 2)]]
  return low === undefined || high === undefined ? null : (low + high) / 2
}

/** The times of a plan are added up, and a few long tasks weigh on a sum: 1162 past tasks added up to 97% of what they took
 * by the mean of their tiers, to 80% by the median, with the same error on one task. */
const meanOf = (tasks: readonly PastTask[]): number | null => {
  const weight = tasks.reduce((sum, t) => sum + t.weight, 0)
  return weight ? tasks.reduce((sum, t) => sum + t.ms * t.weight, 0) / weight : null
}

const isTime = (ms: number): boolean => Number.isFinite(ms) && ms > 0

/** What the past says of a tier, or of all of them when it has none; null with no past at all. */
const pastBy = (others: Durations, own: Durations): ((tier: string) => Past | null) => {
  const tasksOf = (tier: string): PastTask[] => {
    const ours = (own[tier] ?? []).filter(isTime)
    return [...(others[tier] ?? []).filter(isTime).map(ms => ({ ms, weight: 1 })),
      ...ours.map((ms, i) => ({ ms, weight: i >= ours.length - OWN_RECENT ? OWN_WEIGHT : 1 }))]
  }
  const pastOf = (tasks: PastTask[]): Past | null => {
    const usual = meanOf(tasks)
    return usual === null ? null : { tasks, usual }
  }
  const ofAll = pastOf([...new Set([...Object.keys(others), ...Object.keys(own)])].flatMap(tasksOf))
  const known = new Map<string, Past | null>()
  return tier => {
    const found = known.get(tier)
    if (found !== undefined) return found
    const past = pastOf(tasksOf(tier)) ?? ofAll
    known.set(tier, past)
    return past
  }
}

// Fewer finished tasks than these, of the size and with any size, do not tell the sizes apart.
const TASKS_OF_SIZE = 5
const TASKS_SIZED = 15
// On 44 past tasks sized by hand the whole weight foresaw worse than no size, half of it as well.
const SIZE_WEIGHT = 0.5
// A few odd tasks of a size move an estimate no further than this.
const LEAST_BY_SIZE = 0.5
const MOST_BY_SIZE = 2

/** How much longer, or shorter, than the usual a task of a size takes. */
const factorBy = (sized: SizeDurations): ((size: Size | undefined) => number) => {
  const all = Object.values(sized).flat().filter(isTime)
  const middle = all.length < TASKS_SIZED ? null : medianOf(all)
  return size => {
    const own = size ? (sized[size] ?? []).filter(isTime) : []
    const median = own.length < TASKS_OF_SIZE ? null : medianOf(own)
    return middle === null || median === null ? 1 : Math.min(MOST_BY_SIZE, Math.max(LEAST_BY_SIZE, (median / middle) ** SIZE_WEIGHT))
  }
}

/** The past as it would be had each task been longer by `factor`. */
const stretched = ({ tasks, usual }: Past, factor: number): Past => ({ tasks: tasks.map(t => ({ ...t, ms: t.ms * factor })), usual: usual * factor })

/** What is left of a task after `spent`, as the past ones that took longer had it. */
const leftAfter = (spent: number, { tasks, usual }: Past): number => {
  const longer = tasks.filter(t => t.ms > spent)
  const whole = longer.length < LONGER_FOR_LATE ? null : meanOf(longer)
  // One not late yet has its usual time, even when the past is a single task.
  return whole === null ? Math.max(usual - spent, spent * LATE_SHARE) : whole - spent
}

const runningSlot = (run: CircuitRun, past: Past, at: number): Slot => {
  const now = Math.max(at, run.startedAt)
  const spent = now - run.startedAt
  const steps = stepsOf(run)
  const pace = steps && steps.closed >= STEPS_FOR_PACE ? (spent / steps.closed) * (steps.total - steps.closed) : null
  const left = Math.max(pace ?? leftAfter(spent, past), past.usual * LEAST_LEFT)
  return { from: run.startedAt, to: now + left, isEstimate: true, ...(pace === null && spent > past.usual ? { isLate: true } : {}) }
}

// ---------------------------------------------------------------------------
// How the flow runs: how many tasks at once, and how long between two.

const RUNS_MEASURED = 12
const ENDS_MEASURED = 13
// Two ends further apart are a night or a usage cap, not the flow's pause.
const LONGEST_APART = 90 * MINUTE_MS
// With fewer distances than this the pause is the plain one: a review and a launch.
const APART_FOR_PAUSE = 3
const PLAIN_PAUSE = 5 * MINUTE_MS

/** How many tasks run at once: the average while somebody is at work, never fewer than are open now. With no runs yet it is
 * one, as it will be when the first starts alone: more than one is not promised before it is seen. */
const placesOf = (rows: readonly CircuitRun[], at: number): number => {
  const last = rows.slice(-RUNS_MEASURED)
  const busy = workTime(last, at)
  const worked = last.reduce((sum, run) => sum + workTime([run], at), 0)
  return Math.max(1, rows.filter(isOpen).length, busy > 0 ? Math.round(worked / busy) : 0)
}

/** How long between the end of a task and the start of the next one in its place, by the usual time of the next. */
const pauseBy = (rows: readonly CircuitRun[], places: number): ((usual: number) => number) => {
  const ends = rows.flatMap(r => (r.state === 'done' && r.endedAt !== undefined ? [r.endedAt] : [])).sort((a, b) => a - b).slice(-ENDS_MEASURED)
  const apart = ends.map((end, i) => end - (ends[i - 1] ?? -Infinity)).filter(ms => ms <= LONGEST_APART)
  if (apart.length < APART_FOR_PAUSE) return () => PLAIN_PAUSE
  const average = apart.reduce((sum, ms) => sum + ms, 0) / apart.length
  return usual => Math.min(usual, Math.max(0, average * places - usual))
}

// ---------------------------------------------------------------------------
// The plan over time.

/** Where one task at a time runs; `holder` is the last one in it, none when that is no task of the plan. */
type Place = { freeAt: number; holder?: number }
/** From when a task can start, but for a place, and the last yes of the user it has to have by then. */
type Ready = { at: number; yesAt?: number }

export const forecast = (tasks: CircuitTask[], runs: CircuitRun[], durations: Durations, at: number, ownDurations: Durations = {}, sizeDurations: SizeDurations = {}): Forecast => {
  // A tester works while its developer waits: it takes no place of the flow's, and says nothing of how many tasks run at once.
  const rows = inOrder(runs.filter(r => r.testOf === undefined))
  const current = tasks.map(t => currentOf(rows.filter(r => r.key === t.key)))
  const links = linksOf(tasks).map(own => [...own].sort((a, b) => a - b))
  const asking = tasks.flatMap((t, i) => (t.asks && !links.some((own, k) => current[k] && own.includes(i + 1)) ? [i + 1] : []))
  const pastOfTier = pastBy(durations, ownDurations)
  const factorOf = factorBy(sizeDurations)
  const pastOf = (tier: string, size: Size | undefined): Past | null => {
    const past = pastOfTier(tier)
    return past && stretched(past, factorOf(size))
  }

  const openSlots = new Map(rows.filter(isOpen).map((run): [CircuitRun, Slot | null] => {
    const past = pastOf(run.figure, tasks.find(t => t.key === run.key)?.size)
    return [run, past && runningSlot(run, past, at)]
  }))
  const slots = current.map((run): Slot | null => run?.state === 'done'
    ? { from: run.startedAt, to: Math.max(run.startedAt, run.endedAt ?? run.startedAt), isEstimate: false }
    : (run && openSlots.get(run)) ?? null)

  const places = placesOf(rows, at)
  const pauseOf = pauseBy(rows, places)
  const crew: Place[] = [...openSlots].map(([run, slot]) => {
    const holder = current.indexOf(run) + 1
    return { freeAt: slot?.to ?? at, ...(holder ? { holder } : {}) }
  })
  while (crew.length < places) crew.push({ freeAt: at })

  // Not started, or failed and to be done again.
  const waiting = new Set(tasks.flatMap((_, i) => {
    const run = current[i]
    return run && (isOpen(run) || run.state === 'done') ? [] : [i + 1]
  }))
  const heldBy = new Map<number, number>()
  // When all that a task waits for has ended, and when the last yes among it can come, once that is known.
  const readyWhen = new Map<number, Ready>()
  const readyOf = (n: number): Ready | undefined => {
    const found = readyWhen.get(n)
    if (found !== undefined) return found
    const ready: Ready = { at }
    for (const link of links[n - 1] ?? []) {
      const before = slots[link - 1]
      if (!before) return undefined
      ready.at = Math.max(ready.at, before.to)
      const yesAt = asking.includes(link) ? before.to : before.yesAt
      if (yesAt !== undefined) ready.yesAt = Math.max(ready.yesAt ?? at, yesAt)
    }
    readyWhen.set(n, ready)
    return ready
  }

  while (waiting.size) {
    const place = crew.reduce((first, p) => (p.freeAt < first.freeAt ? p : first))
    let next: { n: number; opensAt: number; isInLine: boolean; yesAt?: number } | undefined
    for (const n of waiting) {
      const ready = readyOf(n)
      if (ready === undefined) continue
      const opensAt = Math.max(ready.at, place.freeAt)
      // What needs no yes never waits behind what does: nobody knows when one comes.
      const needsYes = ready.yesAt !== undefined
      const isFirst = !next || (needsYes === (next.yesAt !== undefined) ? opensAt < next.opensAt : !needsYes)
      if (isFirst) next = { n, opensAt, isInLine: place.freeAt > ready.at, yesAt: ready.yesAt }
    }
    const past = next && pastOf(current[next.n - 1]?.figure ?? tasks[next.n - 1]?.figure ?? '', tasks[next.n - 1]?.size)
    if (!next || !past) break
    const { n, opensAt, isInLine, yesAt } = next
    const from = opensAt + pauseOf(past.usual)
    const holder = (links[n - 1] ?? []).find(k => slots[k - 1]?.isEstimate && slots[k - 1]?.to === opensAt) ?? (place.freeAt === opensAt ? place.holder : undefined)
    if (holder !== undefined) heldBy.set(n, holder)
    slots[n - 1] = { from, to: from + past.usual, isEstimate: true, ...(isInLine ? { isInLine } : {}), ...(yesAt === undefined ? {} : { yesAt }) }
    place.freeAt = from + past.usual
    place.holder = n
    waiting.delete(n)
  }

  const times = slots.filter(s => s !== null)
  if (!times.length || times.length < slots.length) return { slots, chain: [], end: null, asking }
  const end = times.reduce((last, s) => Math.max(last, s.to), -Infinity)
  // Back from the task that ends last, each time to the one that held it.
  const chain: number[] = []
  let last: number | undefined = slots.findIndex(s => s?.isEstimate && s.to === end) + 1 || undefined
  while (last !== undefined) {
    chain.unshift(last)
    last = heldBy.get(last)
  }
  return { slots, chain, end, asking }
}

// ---------------------------------------------------------------------------
// The end as a range.

// Of 91 past plans that were carried through, half ended between these shares of the time the forecast gave.
const SOONEST = 0.7
const LATEST = 1.8
// Finer than this would promise more than the numbers hold.
const NEAR = 3 * 60 * MINUTE_MS
const NEAR_STEP = 5 * MINUTE_MS
const FAR_STEP = 30 * MINUTE_MS

const stepOf = (left: number): number => (left < NEAR ? NEAR_STEP : FAR_STEP)
const roundedTo = (step: number, time: number): number => Math.round(time / step) * step

/** How long something takes from a moment nobody knows, as round as the times of a range. */
export const roundLeft = (left: number): number => Math.max(stepOf(left), roundedTo(stepOf(left), left))

/** When the end foreseen at `at` is likely to come, in round times: never before now, never a single one. */
export const endRange = (end: number, at: number): { from: number; to: number } => {
  const left = Math.max(0, end - at)
  const step = stepOf(left)
  const from = Math.max(roundedTo(step, at + left * SOONEST), Math.ceil(at / step) * step)
  return { from, to: Math.max(roundedTo(step, at + left * LATEST), from + step) }
}
