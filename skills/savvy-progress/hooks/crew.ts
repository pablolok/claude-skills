// What the forecast, the worker's card and the Gantt ask of the circuit's board: which task waits for which, which
// letter is whose, which run a task shows. The rules stay the board's own, so that no two drawings disagree.
import { boardOf } from './circuit'
import type { CircuitRun, CircuitTask, CircuitWords } from './circuit'

// The board also writes notes and messages, which nobody reads here.
const none = (): string => ''
const NO_WORDS: CircuitWords = {
  lead: '', messages: '', outside: '', ready: '', round: '', waitsFor: none, folded: none, tally: none, task: '', again: '', delivered: '', failed: '',
}
const TASK_ID = 'task:'
const WORKER_ID = 'worker:'

/** The 1-based tasks each task really waits for: no unknown ones, no loops. */
export const linksOf = (tasks: CircuitTask[]): number[][] =>
  boardOf(tasks, [], NO_WORDS).chips.map(c => c.after.map(id => Number(id.slice(TASK_ID.length))))

/** Every worker's letter. With no plan the board has a chip per worker. */
export const lettersOf = (runs: CircuitRun[]): ReadonlyMap<string, string> =>
  new Map(boardOf([], runs, NO_WORDS).chips.filter(c => c.id.startsWith(WORKER_ID)).map(c => [c.id.slice(WORKER_ID.length), c.worker ?? '']))

export const isOpen = (run: CircuitRun): boolean => run.state === 'running' || run.state === 'waiting'

/** Oldest first; of two that start together the live one is the later. */
export const inOrder = (runs: readonly CircuitRun[]): CircuitRun[] =>
  [...runs].sort((a, b) => a.startedAt - b.startedAt || Number(a.isLive) - Number(b.isLive))

/** The run a task shows, of its runs in order: the one still at work, else the last. */
export const currentOf = (own: readonly CircuitRun[]): CircuitRun | undefined => own.findLast(isOpen) ?? own.at(-1)

/** A run's `3/5`, null when it reports no steps. */
export const stepsOf = (run: CircuitRun): { closed: number; total: number } | null => {
  const [, closed, total] = /^(\d+)\/(\d+)$/.exec(run.count) ?? []
  return total && Number(total) > 0 ? { closed: Math.min(Number(closed), Number(total)), total: Number(total) } : null
}
