import { expect, test } from 'claude-code/testing'

import type { FlowCourse } from '../types'
import { NO_COURSE, courseAfter, isOutsideFlow, roundsOf } from './rounds'
import type { CourseCall } from './rounds'
import type { OrderedRun } from './run-order'
import { workTime } from './spent'

const MIN = 60_000

type Run = OrderedRun & { key: string; endedAt?: number }
/** A run of `key` from minute `from` to minute `to`; still at work with no `to`. */
const run = (key: string, from: number, to?: number, over: Partial<Run> = {}): Run =>
  ({ key, isLive: true, state: to === undefined ? 'running' : 'done', startedAt: from * MIN, ...(to === undefined ? {} : { endedAt: to * MIN }), ...over })
const task = (key: string, flowRound?: number) => ({ key, ...(flowRound === undefined ? {} : { flowRound }) })
const NOW = 100 * MIN

// ---------------------------------------------------------------------------
// What a call does to the rounds.

const call = (over: Partial<CourseCall> = {}): CourseCall => ({ round: undefined, at: 50, isNewFlow: false, isFinished: false, board: [], open: [], started: new Set(), ...over })
const WORK = [task('write it')]
const FORMS: FlowCourse = { rounds: [{ name: 'Forms', openedAt: 10 }] }
const FORMS_THEN_AREAS: FlowCourse = { rounds: [{ name: 'Forms', openedAt: 10 }, { name: 'Areas', openedAt: 20 }] }
const OVER: FlowCourse = { ...FORMS, finishedAt: 30 }

const workCall = (accepted: number, open: number, over: Partial<CourseCall> = {}, flowRound?: number) => {
  const finished = Array.from({ length: accepted }, (_, i) => task(`finished ${i + 1}`, flowRound))
  const sent = Array.from({ length: open }, (_, i) => task(`open ${i + 1}`, flowRound))
  return call({
    board: [...finished, ...sent, task('planned away', flowRound)], open: sent,
    started: new Set([...finished, ...sent.slice(0, 1)].map(t => t.key)),
    ...over,
  })
}

for (const [accepted, open, opensRound] of [[9, 3, false], [10, 2, false], [10, 3, true]] as const) {
  test(`with no rounds, ${accepted} accepted and ${open} open ${opensRound ? 'opens' : 'keeps'} the plan`, () => {
    const step = courseAfter(NO_COURSE, workCall(accepted, open))
    expect(step.opensRound).toBe(opensRound)
    expect(step.course.rounds).toEqual(opensRound ? [{ openedAt: 0 }, { openedAt: 50 }] : [])
  })
}

test('a full named round continues with the same name and a repeated name stays there', () => {
  const full = workCall(10, 3)
  const step = courseAfter(FORMS, full)
  expect(step.course.rounds).toEqual([{ name: 'Forms', openedAt: 10 }, { name: 'Forms', openedAt: 50 }])

  const board = [...full.board.slice(0, 10), ...full.open.map(t => ({ ...t, flowRound: 2 }))]
  const repeat = { ...full, board, round: ' FORMS ', at: 60 }
  expect(courseAfter(step.course, repeat).course).toEqual(step.course)
})

test('a full unnamed round opens another unnamed round, counting only its own accepted tasks', () => {
  const course: FlowCourse = { rounds: [{ openedAt: 0 }, { openedAt: 20 }] }
  expect(courseAfter(course, workCall(10, 3)).course).toEqual(course)
  expect(courseAfter(course, workCall(10, 3, {}, 2)).course.rounds).toEqual([{ openedAt: 0 }, { openedAt: 20 }, { openedAt: 50 }])
})

test('a new name takes precedence over a full round', () => {
  expect(courseAfter(FORMS, workCall(10, 3, { round: 'Areas' })).course.rounds).toEqual([{ name: 'Forms', openedAt: 10 }, { name: 'Areas', openedAt: 50 }])
})

test('finishing a flow with a full round closes the flow', () => {
  expect(courseAfter(FORMS, workCall(10, 3, { isFinished: true })).course).toEqual({ ...FORMS, finishedAt: 50 })
})

test('a resumed flow and a new title start afresh even when the previous round was full', () => {
  expect(courseAfter(OVER, workCall(10, 3))).toEqual({ course: NO_COURSE, opensRound: false, isAfresh: true })
  expect(courseAfter(FORMS, workCall(10, 3, { isNewFlow: true }))).toEqual({ course: NO_COURSE, opensRound: false, isAfresh: true })
})

test('a flow that names no round has none', () => {
  expect(courseAfter(NO_COURSE, call({ open: WORK, board: WORK }))).toEqual({ course: { rounds: [] }, opensRound: false, isAfresh: false })
})

test('the first name in a flow with no tasks yet is round 1', () => {
  expect(courseAfter(NO_COURSE, call({ round: 'Forms', open: WORK }))).toEqual({ course: { rounds: [{ name: 'Forms', openedAt: 50 }] }, opensRound: true, isAfresh: false })
})

test('the first name in a flow that has tasks is round 2, after one with no name', () => {
  expect(courseAfter(NO_COURSE, call({ round: 'Forms', board: WORK })).course.rounds).toEqual([{ openedAt: 0 }, { name: 'Forms', openedAt: 50 }])
})

test('the name under way in another case and spacing is the same round', () => {
  expect(courseAfter({ rounds: [{ name: 'Silent errors', openedAt: 10 }] }, call({ round: '  SILENT   errors ' })))
    .toEqual({ course: { rounds: [{ name: 'Silent errors', openedAt: 10 }] }, opensRound: false, isAfresh: false })
})

test('a new name opens the next round, written with its spaces put right', () => {
  expect(courseAfter(FORMS, call({ round: '  Silent   errors ' }))).toMatchObject({ opensRound: true,
    course: { rounds: [{ name: 'Forms', openedAt: 10 }, { name: 'Silent errors', openedAt: 50 }] } })
})

test('the name of a closed round opens a new one', () => {
  expect(courseAfter(FORMS_THEN_AREAS, call({ round: 'forms' })).course.rounds.map(r => r.name)).toEqual(['Forms', 'Areas', 'forms'])
})

for (const [name, round] of Object.entries({ blank: '   ', empty: '', 'a number': 3, 'a list': ['Forms'], null: null })) test(`a round that is ${name} is ignored`, () => {
  expect(courseAfter(FORMS, call({ round }))).toEqual({ course: FORMS, opensRound: false, isAfresh: false })
})

test('the end is remembered once: closing the flow again does not move it', () => {
  const { course } = courseAfter(FORMS, call({ isFinished: true, at: 30 }))
  expect(course).toEqual(OVER)
  expect(courseAfter(course, call({ isFinished: true, at: 90 })).course).toEqual(OVER)
})

test('a call with no work after the end leaves it where it was', () => {
  expect(courseAfter(OVER, call({ at: 90, board: WORK }))).toEqual({ course: OVER, opensRound: false, isAfresh: false })
})

test('a new flow has no rounds and no end', () => {
  expect(courseAfter(OVER, call({ isNewFlow: true, board: WORK }))).toEqual({ course: { rounds: [] }, opensRound: false, isAfresh: true })
  expect(courseAfter(OVER, call({ isNewFlow: true, board: WORK, round: 'Forms' })).course).toEqual({ rounds: [{ name: 'Forms', openedAt: 50 }] })
})

test('tasks sent after the end, with no title, begin afresh', () => {
  expect(courseAfter(OVER, call({ open: WORK, board: WORK }))).toEqual({ course: { rounds: [] }, opensRound: false, isAfresh: true })
})

test('the money is kept as the flow started and as it was finished, until another starts', () => {
  const [first, later] = [{ sessionUsd: 10, workersUsd: 1 }, { sessionUsd: 40, workersUsd: 5 }]
  const { course } = courseAfter(OVER, call({ isNewFlow: true, spent: first }))
  expect(course.spentBefore).toEqual(first)
  const closed = courseAfter(course, call({ round: 'Forms', isFinished: true, spent: later })).course
  expect(closed).toMatchObject({ spentBefore: first, spentAtEnd: later })
  const last = { sessionUsd: 90, workersUsd: 5 }
  expect(courseAfter(closed, call({ isFinished: true, spent: last })).course.spentAtEnd).toEqual(later)
  // Taken up again: the $26 its orchestrator had cost stay, the $50 spent since do not count.
  const again = courseAfter(closed, call({ open: WORK, spent: last })).course
  expect(again).toEqual({ rounds: [], spentBefore: { sessionUsd: 64, workersUsd: 5 } })
  expect(courseAfter(closed, call({ isNewFlow: true })).course).toEqual({ rounds: [] })
})

// ---------------------------------------------------------------------------
// What the drawings read.

const course = (over: Partial<FlowCourse> = {}): FlowCourse => ({ rounds: [{ name: 'Forms', openedAt: 0 }, { name: 'Areas', openedAt: 40 * MIN }], ...over })

test('with no rounds the list is empty, and what ran outside the flow is told all the same', () => {
  const look = run('look', 70, 71)
  expect(roundsOf({ rounds: [], finishedAt: 60 * MIN }, [task('a')], [run('a', 1, 5), look], NOW)).toEqual({ rounds: [], outside: [look] })
})

test('each round has its number, name, tasks, count, runs and time at work', () => {
  const [a, b, c] = [task('a', 1), task('b', 1), task('c', 2)]
  const [ofA, ofB, ofC] = [run('a', 1, 11), run('b', 6, 16), run('c', 45, 50)]
  expect(roundsOf(course(), [a, b, c], [ofC, ofB, ofA], NOW)).toEqual({ outside: [], rounds: [
    { number: 1, name: 'Forms', isUnderWay: false, state: 'delivered', tasks: [a, b], tasksDone: 2, runs: [ofA, ofB], ms: 15 * MIN },
    { number: 2, name: 'Areas', isUnderWay: true, state: 'underWay', tasks: [c], tasksDone: 1, runs: [ofC], ms: 5 * MIN },
  ] })
})

test('a round with no name says none, and holds the tasks no round was given to', () => {
  const [first] = roundsOf({ rounds: [{ openedAt: 0 }, { name: 'Areas', openedAt: 40 * MIN }] }, [task('a'), task('b', 2)], [], NOW).rounds
  expect(first && 'name' in first).toBe(false)
  expect(first?.tasks.map(t => t.key)).toEqual(['a'])
})

test('a run follows its task, whichever round was open when it started', () => {
  const { rounds } = roundsOf(course(), [task('a', 2)], [run('a', 1, 5)], NOW)
  expect(rounds.map(r => r.runs.length)).toEqual([0, 1])
})

test('a reviewer with no task is of the round open when it started, and is no task of it', () => {
  const { rounds } = roundsOf(course(), [task('a', 1)], [run('a', 1, 5), run('review', 6, 45), run('check', 40, 42)], NOW)
  expect(rounds.map(r => [r.runs.map(x => x.key), r.tasks.length])).toEqual([[['a', 'review'], 1], [['check'], 0]])
})

test('a run from before the first round opened is the first round\'s', () => {
  const { rounds } = roundsOf({ rounds: [{ name: 'Forms', openedAt: 20 * MIN }] }, [], [run('early', 1, 5)], NOW)
  expect(rounds[0]?.runs).toHaveLength(1)
})

test('a round is failed while the current run of a task is, and no more once it is done again', () => {
  const failed = run('a', 1, 5, { state: 'failed', isLive: false })
  const stateOf = (runs: Run[]) => roundsOf(course(), [task('a', 1)], runs, NOW).rounds[0]?.state
  expect(stateOf([failed])).toBe('failed')
  expect(stateOf([failed, run('a', 6, 9)])).toBe('delivered')
})

test('the round under way can be failed, and a failed reviewer fails no round', () => {
  const { rounds } = roundsOf(course(), [task('a', 1), task('b', 2)], [run('review', 2, 3, { state: 'failed' }), run('b', 41, 42, { state: 'failed' })], NOW)
  expect(rounds.map(r => [r.state, r.isUnderWay])).toEqual([['delivered', false], ['failed', true]])
})

test('a closed round whose task is still at work is not delivered', () => {
  expect(roundsOf(course(), [task('a', 1)], [run('a', 39)], NOW).rounds[0]).toMatchObject({ isUnderWay: false, state: 'underWay', tasksDone: 0 })
})

test('once the flow is finished no round is under way', () => {
  const { rounds } = roundsOf(course({ finishedAt: 60 * MIN }), [task('a', 1), task('b', 2)], [run('a', 1, 5), run('b', 41, 50)], NOW)
  expect(rounds.map(r => [r.state, r.isUnderWay])).toEqual([['delivered', false], ['delivered', false]])
})

test('after the end a task taken up again is its round\'s, and a look-up is outside', () => {
  const [again, look] = [run('a', 70, 80), run('look', 70, 80)]
  const { rounds, outside } = roundsOf(course({ finishedAt: 60 * MIN }), [task('a', 1)], [run('a', 1, 5, { isLive: false }), again, look], NOW)
  expect(rounds[0]?.runs).toContain(again)
  expect(outside).toEqual([look])
})

test('outside the flow is what started after its end: not at it, nor before it to end later', () => {
  const isOutside = (startedAt: number, finishedAt: number) => isOutsideFlow({ key: 'look', startedAt }, new Set(['a']), finishedAt)
  expect([isOutside(59, 60), isOutside(60, 60), isOutside(61, 60)]).toEqual([false, false, true])
})

test('with no flow ever finished nothing is outside', () => {
  expect(isOutsideFlow({ key: 'look', startedAt: 61 }, new Set(), undefined)).toBe(false)
})

// ---------------------------------------------------------------------------

test('the time at work leaves out the hours with nobody at work, and counts workers side by side once', () => {
  expect(workTime([run('a', 0, 10), run('b', 5, 15), run('next-day', 900, 905)], NOW)).toBe(20 * MIN)
})

test('a run still going counts up to now, and nothing at all is no time', () => {
  expect(workTime([run('a', 90)], NOW)).toBe(10 * MIN)
  expect(workTime([], NOW)).toBe(0)
})

test('a run that ended after the last reading of the clock counts whole', () => {
  expect(workTime([run('a', 90, 120)], NOW)).toBe(30 * MIN)
})

test('a tester is in the round of the task it tries, and changes nothing of that task', () => {
  const tester: Run & { testOf: string } = { ...run('tester · b', 24, 26), testOf: 'b' }
  const tasks = [task('a', 1), task('b', 2)]
  const runs = [run('a', 11, 15), run('b', 21, 30)]
  // By its time alone it would be the first round's.
  const early = { ...tester, startedAt: 12 }
  const { rounds: [first, second] } = roundsOf(FORMS_THEN_AREAS, tasks, [...runs, early], NOW)
  const { rounds: [, alone] } = roundsOf(FORMS_THEN_AREAS, tasks, runs, NOW)
  expect(first?.runs.map(r => r.key)).toEqual(['a'])
  expect(second?.runs.map(r => r.key).sort()).toEqual(['b', 'tester · b'])
  expect([second?.state, second?.tasksDone]).toEqual([alone?.state, alone?.tasksDone])
})

test('a tester started after the end, on a task of the plan, is no look-up outside the flow', () => {
  expect(isOutsideFlow({ key: 'tester · a', testOf: 'a', startedAt: 40 }, new Set(['a']), 30)).toBe(false)
  expect(isOutsideFlow({ key: 'tester · a', startedAt: 40 }, new Set(['a']), 30)).toBe(true)
})
