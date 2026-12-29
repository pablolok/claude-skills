import { expect, test } from 'claude-code/testing'

import { boardOf } from './circuit'
import type { CircuitRun, CircuitTask, CircuitWords } from './circuit'
import { linksOf } from './crew'
import { forecast } from './forecast'

const MIN = 60_000
const AT = 100 * MIN
const FACE = { tag: 'careful', color: '#BA7517', model: 'Opus 5.5 · high', figure: 'careful' }
const task = (title: string, after: number[] = [], figure = 'careful'): CircuitTask => ({ ...FACE, figure, key: title.toLowerCase(), title, after })
const run = (title: string, over: Partial<CircuitRun> = {}): CircuitRun => ({
  ...FACE, key: title.toLowerCase(), title, worker: title, isLive: true, state: 'running', startedAt: AT - 4 * MIN, round: 1, note: '', count: '', progress: null, ...over })
const TIMES = { careful: [30 * MIN, 10 * MIN, 11 * MIN], light: [2 * MIN, 4 * MIN] }

const minutes = (tasks: CircuitTask[], runs: CircuitRun[], durations: Record<string, number[]> = TIMES) => {
  const { slots, chain, end } = forecast(tasks, runs, durations, AT)
  return { slots: slots.map(s => s && [(s.from - AT) / MIN, (s.to - AT) / MIN, s.isEstimate]), chain, end: end === null ? null : (end - AT) / MIN }
}

test('a task not started takes the median of its tier from now: the middle one, or between the middle two', () => {
  expect(minutes([task('A'), task('B', [], 'light')], []).slots).toEqual([[0, 11, true], [0, 3, true]])
})

test('a tier with no past takes the median of every tier', () => {
  // 2, 4, 10, 11, 30
  expect(minutes([task('A', [], 'heavy')], []).slots).toEqual([[0, 10, true]])
  expect(minutes([task('A', [], 'light')], [], { careful: [8 * MIN], light: [] }).slots).toEqual([[0, 8, true]])
})

test('with no past at all only what is delivered has a time, and there is no end and no chain', () => {
  const plan = [task('A'), task('B', [1]), task('C'), task('D', [2])]
  const runs = [run('A', { state: 'done', startedAt: AT - 9 * MIN, endedAt: AT - 5 * MIN }), run('C', { count: '3/4' })]
  expect(minutes(plan, runs, {})).toEqual({ slots: [[-9, -5, false], null, null, null], chain: [], end: null })
  expect(minutes(plan, runs, { careful: [0, NaN] }).end).toBeNull()
})

test('a waiting task starts when the last task it waits for ends', () => {
  const { slots } = minutes([task('A'), task('B', [], 'light'), task('C', [1, 2], 'light')], [])
  expect(slots[2]).toEqual([11, 14, true])
})

test('a task whose tasks are all delivered starts now, not when they ended', () => {
  const { slots } = minutes([task('A'), task('B', [1])], [run('A', { state: 'done', startedAt: AT - 9 * MIN, endedAt: AT - 5 * MIN })])
  expect(slots[1]).toEqual([0, 11, true])
})

test('what is left of a running task is the median less the time spent, with fewer than two steps closed', () => {
  for (const count of ['', '1/8', '0/0', 'a note']) expect(minutes([task('A')], [run('A', { count })]).slots).toEqual([[-4, 7, true]])
})

test('with two steps closed the pace of the steps tells what is left', () => {
  // 4 minutes for 2 steps, 3 to go.
  expect(minutes([task('A')], [run('A', { count: '2/5' })]).slots).toEqual([[-4, 6, true]])
})

test('dashed bars keep at least a tenth of the median, late or with every step closed', () => {
  expect(minutes([task('A')], [run('A', { startedAt: AT - 50 * MIN })]).slots).toEqual([[-50, 1.1, true]])
  expect(minutes([task('A')], [run('A', { count: '5/5' })]).slots).toEqual([[-4, 1.1, true]])
})

test('overdue work without a usable pace names the blocker through successive waits and withholds the plan end', () => {
  const plan = [task('On time'), task('Waiting for both', [1, 3]), task('Overdue'), task('Waiting for the wait', [2])]
  const runs = [run('On time'), run('Overdue', { startedAt: AT - 12 * MIN, count: '1/8' })]
  const { slots, end, chain } = forecast(plan, runs, TIMES, AT)

  expect(slots.map(s => s?.lateTask)).toEqual([undefined, 3, 3, 3])
  // The on-time sibling ends later than the overdue task's dashed bar, so it still sets the start.
  expect(slots[1]?.from).toBe(AT + 7 * MIN)
  // The end has no time, and what decides it is known all the same.
  expect([end, chain]).toEqual([null, [1, 2, 4]])
})

test('the usual duration is still on time and a usable pace can forecast beyond it', () => {
  const plan = [task('A')]
  expect(forecast(plan, [run('A', { startedAt: AT - 11 * MIN })], TIMES, AT).end).toBe(AT + 1.1 * MIN)
  expect(forecast(plan, [run('A', { startedAt: AT - 20 * MIN, count: '2/5' })], TIMES, AT).end).toBe(AT + 30 * MIN)
})

test('a worker parked on background work is still at it', () => {
  expect(minutes([task('A')], [run('A', { state: 'waiting' })]).slots).toEqual([[-4, 7, true]])
})

test('a failed task is estimated as done again from now', () => {
  const failed = run('A', { state: 'failed', endedAt: AT - 2 * MIN })
  expect(minutes([task('A'), task('B', [1], 'light')], [failed])).toEqual({ slots: [[0, 11, true], [11, 14, true]], chain: [1, 2], end: 14 })
})

test('of several rounds the one at work counts, and the tier that is doing it', () => {
  const rounds = [run('A', { state: 'failed', startedAt: AT - 20 * MIN, endedAt: AT - 9 * MIN }), run('A', { startedAt: AT - MIN, round: 2, figure: 'light' })]
  expect(minutes([task('A')], rounds).slots).toEqual([[-1, 2, true]])
})

test('two tasks with one title share its run', () => {
  expect(minutes([task('A'), task('A')], [run('A')]).slots).toEqual([[-4, 7, true], [-4, 7, true]])
})

test('the chain is the one with no slack, back to a task that is at work', () => {
  const plan = [task('A'), task('B', [], 'light'), task('C', [1, 2]), task('D', [2], 'light')]
  expect(minutes(plan, [run('A')])).toEqual({ slots: [[-4, 7, true], [0, 3, true], [7, 18, true], [3, 6, true]], chain: [1, 3], end: 18 })
})

test('of two chains that end together the lower number is named', () => {
  expect(minutes([task('A'), task('B'), task('C', [2, 1])], []).chain).toEqual([1, 3])
  expect(minutes([task('A'), task('B')], []).chain).toEqual([1])
})

test('a delivered plan has its real end and nothing that decides it', () => {
  const runs = [run('A', { state: 'done', endedAt: AT - 2 * MIN }), run('B', { state: 'done', endedAt: AT - 3 * MIN })]
  expect(minutes([task('A'), task('B', [1])], runs)).toEqual({ slots: [[-4, -2, false], [-4, -3, false]], chain: [], end: -2 })
})

test('an empty plan has no end', () => {
  expect(minutes([], [run('A')])).toEqual({ slots: [], chain: [], end: null })
})

test('a loop, a task that waits for itself and unknown tasks are dropped as the circuit drops them', () => {
  const words: CircuitWords = { lead: '', messages: '', outside: '', ready: '', attempt: '', waitsFor: String, folded: String, tally: String, task: '', again: '', delivered: '', failed: '' }
  const plan = [task('A', [2, 9, 1, 0]), task('B', [1]), task('C', [2, 2, -1])]
  expect(linksOf(plan)).toEqual([[2], [], [2]])
  expect(boardOf(plan, [], words).chips.map(c => c.after)).toEqual([['task:2'], [], ['task:2']])
  expect(minutes(plan, []).slots).toEqual([[11, 22, true], [0, 11, true], [11, 22, true]])
})

test('a long plan is no trouble', () => {
  const plan = Array.from({ length: 400 }, (_, i) => task(`T${i}`, i ? [i] : [], 'light'))
  const { chain, end } = minutes(plan, [])
  expect([chain.length, end]).toEqual([400, 1200])
})
