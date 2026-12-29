// When each task of the plan ends, and which ones decide when it is all over. Pure: the durations of past tasks and
// the time come from the panel.
import { currentOf, inOrder, isOpen, linksOf, stepsOf } from './crew'
import type { CircuitRun, CircuitTask } from './circuit'

/** How long past tasks took, in milliseconds, by tier: the `figure` of a task or a run. */
export type Durations = Readonly<Record<string, readonly number[]>>

/** `isEstimate`: the end has not come yet. The start is an estimate too, unless the task is at work. */
export type Slot = { from: number; to: number; isEstimate: boolean }

export type Forecast = {
  /** One per task; null when nothing tells how long it takes. */
  slots: (Slot | null)[]
  /** The 1-based tasks with no slack, in order: a delay of one delays the end. Empty once all is delivered. */
  chain: number[]
  /** The end of the last task, null while some task has no time. */
  end: number | null
}

// Fewer closed steps than this say nothing about the pace.
const STEPS_FOR_PACE = 2
// However late a task is, this share of its tier's usual time is still to come.
const LEAST_LEFT = 0.1

const medianOf = (values: readonly number[]): number | null => {
  const sorted = values.filter(v => Number.isFinite(v) && v > 0).sort((a, b) => a - b)
  const [low, high] = [sorted[Math.floor((sorted.length - 1) / 2)], sorted[Math.floor(sorted.length / 2)]]
  return low === undefined || high === undefined ? null : (low + high) / 2
}

const leftOf = (run: CircuitRun, usual: number, at: number): number => {
  const spent = Math.max(0, at - run.startedAt)
  const steps = stepsOf(run)
  const left = steps && steps.closed >= STEPS_FOR_PACE ? (spent / steps.closed) * (steps.total - steps.closed) : usual - spent
  return Math.max(left, usual * LEAST_LEFT)
}

export const forecast = (tasks: CircuitTask[], runs: CircuitRun[], durations: Durations, at: number): Forecast => {
  const rows = inOrder(runs)
  const current = tasks.map(t => currentOf(rows.filter(r => r.key === t.key)))
  const links = linksOf(tasks)
  const ofAll = medianOf(Object.values(durations).flat())
  const usualOf = (tier: string): number | null => medianOf(durations[tier] ?? []) ?? ofAll

  const known = new Map<number, Slot | null>()
  const slotOf = (n: number): Slot | null => {
    const found = known.get(n)
    if (found !== undefined) return found
    const slot = timed(n)
    known.set(n, slot)
    return slot
  }
  const timed = (n: number): Slot | null => {
    const [task, run] = [tasks[n - 1], current[n - 1]]
    if (!task) return null
    if (run?.state === 'done') return { from: run.startedAt, to: Math.max(run.startedAt, run.endedAt ?? run.startedAt), isEstimate: false }
    const usual = usualOf(run?.figure ?? task.figure)
    if (usual === null) return null
    if (run && isOpen(run)) return { from: run.startedAt, to: Math.max(at, run.startedAt) + leftOf(run, usual, at), isEstimate: true }
    // Not started, or failed and to be done again: from now, or from the end of the last task it waits for.
    let from = at
    for (const link of links[n - 1] ?? []) {
      const before = slotOf(link)
      if (!before) return null
      from = Math.max(from, before.to)
    }
    return { from, to: from + usual, isEstimate: true }
  }
  const slots = tasks.map((_, i) => slotOf(i + 1))
  const times = slots.filter(s => s !== null)
  if (!times.length || times.length < slots.length) return { slots, chain: [], end: null }

  const end = times.reduce((last, s) => Math.max(last, s.to), -Infinity)
  // Back from the task that ends last, each time to the one whose end let it start.
  const endsAt = (numbers: number[], time: number): number | undefined => numbers.find(n => slots[n - 1]?.isEstimate && slots[n - 1]?.to === time)
  const chain: number[] = []
  let last = endsAt(tasks.map((_, i) => i + 1), end)
  while (last !== undefined) {
    chain.unshift(last)
    const run = current[last - 1]
    const start = slots[last - 1]?.from
    last = start === undefined || (run && isOpen(run)) ? undefined : endsAt([...(links[last - 1] ?? [])].sort((a, b) => a - b), start)
  }
  return { slots, chain, end }
}
