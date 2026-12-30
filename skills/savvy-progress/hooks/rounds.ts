// A flow's rounds: groups of tasks, one after the other. Pure: what a `progress` call does to them, and what the
// drawings read of them. A round here is always the flow's (`FlowRound`, a task's `flowRound`); the `round` of a run and
// of a chip is another thing, the attempt at one task, which the panel calls "attempt 2".
import type { FlowCourse, FlowRound, FlowSpend } from '../types'
import { startResumed } from './ledger'
import { currentOf, inOrder, isOpen } from './run-order'
import type { OrderedRun } from './run-order'
import { workTime } from './spent'

export const NO_COURSE: FlowCourse = { rounds: [] }

const roundName = (value: unknown): string | undefined =>
  (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '') || undefined

const isNamed = (round: FlowRound | undefined, name: string): boolean => round?.name?.toLowerCase() === name.toLowerCase()

// Folding ten accepted tasks at a time keeps long plans readable.
const MIN_ACCEPTED_TO_FOLD = 10
// One or two open tasks can stay in the current round without crowding the drawing.
const MIN_OPEN_TO_CONTINUE = 3

/** A `progress` call, as far as the rounds go. `isNewFlow`: it starts with a clean board.
 * `spent`: where the money stands at it, kept by the calls that start the flow and end it. */
export type CourseCall = {
  round: unknown; at: number; isNewFlow: boolean; isFinished: boolean; spent?: FlowSpend
  board: readonly RoundTask[]; open: readonly Keyed[]; started: ReadonlySet<string>
}

type FullRound = { number: number; accepted: number }
type CourseStep = { course: FlowCourse; opensRound: boolean; isAfresh: boolean; fullRound?: FullRound }

const fullRoundOf = (count: number, { board, open, started }: CourseCall): FullRound | undefined => {
  if (open.length < MIN_OPEN_TO_CONTINUE) return undefined
  const number = Math.max(1, count)
  const openKeys = new Set(open.map(t => t.key))
  const accepted = board.filter(t => roundOfTask(t, count) === number && started.has(t.key) && !openKeys.has(t.key)).length
  return accepted >= MIN_ACCEPTED_TO_FOLD ? { number, accepted } : undefined
}

/** The course after `call`. `isAfresh`: the rounds before are gone, and what the kept tasks say of them with them. */
export const courseAfter = (course: FlowCourse, call: CourseCall): CourseStep => {
  const name = roundName(call.round)
  // Over, a flow is taken up again only by a call that brings work: one that closes it once more, or clears the list, is not.
  const isResumed = course.finishedAt !== undefined && !call.isFinished && (call.open.length > 0 || name !== undefined)
  const isAfresh = call.isNewFlow || isResumed
  const { rounds, finishedAt } = isAfresh ? NO_COURSE : course

  const current = rounds.at(-1)
  const opensNamedRound = name !== undefined && finishedAt === undefined && !isNamed(current, name)
  const fullRound = !opensNamedRound && !isAfresh && !call.isFinished && finishedAt === undefined ? fullRoundOf(rounds.length, call) : undefined
  const opensRound = opensNamedRound || fullRound !== undefined
  const nextName = fullRound ? current?.name : name
  // The tasks from before the first opening are a round of their own, open since the flow began.
  const before: FlowRound[] = !rounds.length && call.board.length && !call.isNewFlow ? [{ openedAt: 0 }] : rounds
  const closedAt = finishedAt ?? (call.isFinished ? call.at : undefined)
  const spentBefore = call.isNewFlow ? call.spent : isResumed ? startResumed(course.spentBefore, course.spentAtEnd, call.spent) : course.spentBefore
  const spentAtEnd = closedAt === undefined ? undefined : finishedAt === undefined ? call.spent : course.spentAtEnd
  return { opensRound, isAfresh, ...(fullRound ? { fullRound } : {}), course: {
    rounds: opensRound ? [...before, { ...(nextName === undefined ? {} : { name: nextName }), openedAt: call.at }] : rounds,
    ...(closedAt === undefined ? {} : { finishedAt: closedAt }),
    ...(spentBefore ? { spentBefore } : {}),
    ...(spentAtEnd ? { spentAtEnd } : {}),
  } }
}

/** `key` is the title a run and its task are matched by. */
type Keyed = { key: string }
/** `testOf`: a tester's run, on no task itself, with the key of the task it tries. */
type RunKey = Keyed & { testOf?: string }

/** The key of the task a run is counted with. */
export const taskKeyOf = ({ key, testOf }: RunKey): string => testOf ?? key

/** A run started once the flow was over, on no task of its plan: a look-up of the session, not the flow's work. */
export const isOutsideFlow = (run: RunKey & Pick<OrderedRun, 'startedAt'>, planKeys: ReadonlySet<string>, finishedAt: number | undefined): boolean =>
  finishedAt !== undefined && run.startedAt > finishedAt && !planKeys.has(taskKeyOf(run))

/** The number of the round a task is in, of a flow with `count`: one from before the first name is in the first. */
export const roundOfTask = ({ flowRound = 1 }: { flowRound?: number }, count: number): number => Math.max(1, Math.min(flowRound, count))

type RoundTask = Keyed & { flowRound?: number }
type RoundRun = RunKey & OrderedRun & { endedAt?: number }

export type RoundState = 'delivered' | 'failed' | 'underWay'

/** A round as the drawings read it: the tasks and the runs are the ones handed in. */
export type Round<Task, Run> = {
  /** From 1, in the order they opened. */
  number: number
  /** None if the round started without a name. */
  name?: string
  /** The one open now: the last, until the flow is finished. */
  isUnderWay: boolean
  /** Failed when a task's current run failed, also in the round under way; under way too while a closed round's task is still at work. */
  state: RoundState
  tasks: Task[]
  tasksDone: number
  /** Oldest first: those of its tasks, and those that are no task and started while it was open. */
  runs: Run[]
  /** The time with at least one of its runs at work. */
  ms: number
}

export type RoundsView<Task, Run> = {
  /** Empty until the flow opens a round. */
  rounds: Round<Task, Run>[]
  /** What ran outside the flow, oldest first. */
  outside: Run[]
}

export const roundsOf = <Task extends RoundTask, Run extends RoundRun>(
  course: FlowCourse, tasks: readonly Task[], runs: readonly Run[], at: number): RoundsView<Task, Run> => {
  const planKeys = new Set(tasks.map(t => t.key))
  const rows = inOrder(runs)
  const isOutside = (run: Run): boolean => isOutsideFlow(run, planKeys, course.finishedAt)
  const inside = rows.filter(run => !isOutside(run))

  const count = course.rounds.length
  const roundOfKey = new Map<string, number>()
  for (const task of tasks) if (!roundOfKey.has(task.key)) roundOfKey.set(task.key, roundOfTask(task, count))
  // One that started before any round, its worker still going from the flow before, is the first round's.
  const openedBy = (time: number): number => Math.max(1, course.rounds.findLastIndex(r => r.openedAt <= time) + 1)

  const rounds = course.rounds.map(({ name }, i): Round<Task, Run> => {
    const number = i + 1
    const isUnderWay = number === count && course.finishedAt === undefined
    const ownTasks = tasks.filter(t => roundOfTask(t, count) === number)
    const ownRuns = inside.filter(r => (roundOfKey.get(taskKeyOf(r)) ?? openedBy(r.startedAt)) === number)
    const current = ownTasks.map(t => currentOf(ownRuns.filter(r => r.key === t.key)))
    const isAtWork = current.some(run => run !== undefined && isOpen(run))
    return {
      number, ...(name === undefined ? {} : { name }), isUnderWay,
      state: current.some(run => run?.state === 'failed') ? 'failed' : isUnderWay || isAtWork ? 'underWay' : 'delivered',
      tasks: ownTasks, tasksDone: current.filter(run => run?.state === 'done').length,
      runs: ownRuns, ms: workTime(ownRuns, at),
    }
  })
  return { rounds, outside: rows.filter(isOutside) }
}
