// Which of its runs a task shows. A leaf: the board, the rounds and the other drawings all ask here, so none disagree.

export type RunState = 'running' | 'waiting' | 'done' | 'failed'

/** What puts runs in order and picks one: the rest of a row is its reader's. */
export type OrderedRun = {
  state: RunState
  startedAt: number
  /** The worker's row now; a past one is what it did before. */
  isLive: boolean
}

export const isOpen = (run: Pick<OrderedRun, 'state'>): boolean => run.state === 'running' || run.state === 'waiting'

/** Oldest first; of two that start together the live one is the later. */
export const inOrder = <Run extends Omit<OrderedRun, 'state'>>(runs: readonly Run[]): Run[] =>
  [...runs].sort((a, b) => a.startedAt - b.startedAt || Number(a.isLive) - Number(b.isLive))

/** The run a task shows, of its runs in order: the one still at work, else the last. */
export const currentOf = <Run extends Pick<OrderedRun, 'state'>>(own: readonly Run[]): Run | undefined => own.findLast(isOpen) ?? own.at(-1)
