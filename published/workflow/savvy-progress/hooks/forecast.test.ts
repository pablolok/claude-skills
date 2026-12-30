import { expect, test } from 'claude-code/testing'

import { boardOf } from './circuit'
import type { CircuitRun, CircuitTask, CircuitWords } from './circuit'
import { linksOf } from './crew'
import { endRange, forecast, roundLeft } from './forecast'
import type { SizeDurations } from './forecast'

const MIN = 60_000
const AT = 100 * MIN
const FACE = { tag: 'careful', color: '#BA7517', model: 'Opus 5.5 · high', figure: 'careful' }
const task = (title: string, after: number[] = [], figure = 'careful'): CircuitTask => ({ ...FACE, figure, key: title.toLowerCase(), title, after })
const run = (title: string, over: Partial<CircuitRun> = {}): CircuitRun => ({
  ...FACE, key: title.toLowerCase(), title, worker: title, isLive: true, state: 'running', startedAt: AT - 4 * MIN, round: 1, note: '', count: '', progress: null, ...over })
// Eleven and three minutes on average.
const TIMES = { careful: [30 * MIN, 1 * MIN, 2 * MIN], light: [2 * MIN, 4 * MIN] }

/** A run of the flow that is over, on no task of the plans here: it only says how the flow runs. */
const past = (title: string, from: number, to: number) => run(title, { state: 'done', isLive: false, startedAt: AT + from * MIN, endedAt: AT + to * MIN })

const minutes = (tasks: CircuitTask[], runs: CircuitRun[], durations: Record<string, number[]> = TIMES, own: Record<string, number[]> = {}) => {
  const { slots, chain, end } = forecast(tasks, runs, durations, AT, own)
  return { slots: slots.map(s => s && [(s.from - AT) / MIN, (s.to - AT) / MIN, s.isEstimate]), chain, end: end === null ? null : (end - AT) / MIN }
}

test('a task not started takes the mean of its tier, which a long task weighs on', () => {
  expect(minutes([task('A')], []).slots).toEqual([[5, 16, true]])
  expect(minutes([task('B', [], 'light')], []).slots).toEqual([[5, 8, true]])
})

test('a tier with no past takes the mean of every tier', () => {
  expect(minutes([task('A', [], 'heavy')], []).slots).toEqual([[5, 12.8, true]])
  expect(minutes([task('A', [], 'light')], [], { careful: [8 * MIN], light: [] }).slots).toEqual([[5, 13, true]])
})

test('with no past at all only what is delivered has a time, and there is no end and no chain', () => {
  const plan = [task('A'), task('B', [1]), task('C'), task('D', [2])]
  const runs = [run('A', { state: 'done', startedAt: AT - 9 * MIN, endedAt: AT - 5 * MIN }), run('C', { count: '3/4' })]
  expect(minutes(plan, runs, {})).toEqual({ slots: [[-9, -5, false], null, null, null], chain: [], end: null })
  expect(minutes(plan, runs, { careful: [0, NaN] }).end).toBeNull()
})

test('a waiting task starts after the last task it waits for ends, not the first', () => {
  const { slots } = minutes([task('A'), task('B'), task('C', [1, 2], 'light')], [run('A'), run('B', { figure: 'light', startedAt: AT - MIN })])
  // A ends at 7 and B at 2; then the five minutes between two tasks.
  expect(slots[2]).toEqual([12, 15, true])
})

test('a task whose tasks are all delivered starts from now, not from when they ended', () => {
  const { slots } = minutes([task('A'), task('B', [1])], [run('A', { state: 'done', startedAt: AT - 9 * MIN, endedAt: AT - 5 * MIN })])
  expect(slots[1]).toEqual([5, 16, true])
})

test('what is left of a running task is the usual time less the time spent, with fewer than two steps closed', () => {
  for (const count of ['', '1/8', '0/0', 'a note']) expect(minutes([task('A')], [run('A', { count })]).slots).toEqual([[-4, 7, true]])
})

test('with two steps closed the pace of the steps tells what is left', () => {
  // 4 minutes for 2 steps, 3 to go.
  expect(minutes([task('A')], [run('A', { count: '2/5' })]).slots).toEqual([[-4, 6, true]])
})

test('with every step closed a tenth of the usual time is still to come', () => {
  expect(minutes([task('A')], [run('A', { count: '5/5' })]).slots).toEqual([[-4, 1.1, true]])
})

test('the end of a late worker is the mean of the past ones that took longer, and stays there as time goes by', () => {
  const [plan, runs] = [[task('A')], [run('A', { startedAt: AT - 20 * MIN })]]
  const times = { careful: [10 * MIN, 11 * MIN, 30 * MIN, 30 * MIN, 60 * MIN] }
  // Of 30, 30 and 60 minutes, 40 from its start.
  expect([0, 4, 8].map(later => (forecast(plan, runs, times, AT + later * MIN).end! - AT) / MIN)).toEqual([20, 20, 20])
})

test('a worker later than all the past ones but one has half of its time again to go', () => {
  for (const spent of [20, 50]) expect(minutes([task('A')], [run('A', { startedAt: AT - spent * MIN })]).slots).toEqual([[-spent, spent / 2, true]])
})

test('a task of this flow, whatever it counts for, is one past task to a late worker', () => {
  const { slots } = minutes([task('A')], [run('A', { startedAt: AT - 30 * MIN })], { careful: Array.from({ length: 10 }, () => 10 * MIN) }, { careful: [60 * MIN] })
  // The usual is 280 / 13, about 21.5. One past task alone took longer: half of the 30 again. Counted three times it would be 30 more.
  expect(slots).toEqual([[-30, 15, true]])
})

test('a single past task still says when a worker that is not late ends', () => {
  expect(minutes([task('A')], [run('A')], { careful: [50 * MIN] }).slots).toEqual([[-4, 46, true]])
})

test('a late worker alone is marked, and the plan keeps its end', () => {
  const { slots, end } = forecast([task('A'), task('B', [1])], [run('A', { startedAt: AT - 20 * MIN, count: '1/8' })], TIMES, AT)
  expect(slots.map(s => s?.isLate)).toEqual([true, undefined])
  // Ten more minutes, the five between two tasks, eleven for the next.
  expect(end).toBe(AT + 26 * MIN)
})

test('the last tasks of this flow outweigh those of other work', () => {
  const others = { careful: [10, 10, 10, 10, 10, 10].map(m => m * MIN) }
  expect(minutes([task('A')], [], others, { careful: [40 * MIN, 40 * MIN] }).slots).toEqual([[5, 30, true]])
  // Without the weight of the last eight it would be 17.5.
  const long = [...Array.from({ length: 24 }, () => 10 * MIN), ...Array.from({ length: 8 }, () => 40 * MIN)]
  expect(minutes([task('A')], [], {}, { careful: long }).slots).toEqual([[5, 30, true]])
})

test('the usual duration is still on time and a usable pace can forecast beyond it', () => {
  const plan = [task('A')]
  const [onTime, paced] = [run('A', { startedAt: AT - 11 * MIN }), run('A', { startedAt: AT - 20 * MIN, count: '2/5' })].map(r => forecast(plan, [r], TIMES, AT))
  expect([onTime?.end, onTime?.slots[0]?.isLate]).toEqual([AT + 5.5 * MIN, undefined])
  expect([paced?.end, paced?.slots[0]?.isLate]).toEqual([AT + 30 * MIN, undefined])
})

test('a worker parked on background work is still at it', () => {
  expect(minutes([task('A')], [run('A', { state: 'waiting' })]).slots).toEqual([[-4, 7, true]])
})

test('a failed task is estimated as done again from now', () => {
  const failed = run('A', { state: 'failed', endedAt: AT - 2 * MIN })
  expect(minutes([task('A'), task('B', [1], 'light')], [failed])).toEqual({ slots: [[5, 16, true], [21, 24, true]], chain: [1, 2], end: 24 })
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
  // Two at work, so two places: D takes the one B leaves at 2.
  expect(minutes(plan, [run('A'), run('B', { figure: 'light', startedAt: AT - MIN })])).toEqual({ slots: [[-4, 7, true], [-1, 2, true], [12, 23, true], [7, 10, true]], chain: [1, 3], end: 23 })
})

test('of two chains that end together the lower number is named', () => {
  expect(minutes([task('A'), task('B'), task('C', [2, 1])], [run('A'), run('B')]).chain).toEqual([1, 3])
  expect(minutes([task('A'), task('B')], [run('A'), run('B')]).chain).toEqual([1])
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
  expect(minutes(plan, []).slots).toEqual([[21, 32, true], [5, 16, true], [37, 48, true]])
})

test('a long plan is no trouble', () => {
  const plan = Array.from({ length: 400 }, (_, i) => task(`T${i}`, i ? [i] : [], 'light'))
  const { chain, end } = minutes(plan, [])
  expect([chain.length, end]).toEqual([400, 3200])
})

test('with no runs yet the tasks that are ready go one at a time, in the plan\'s order', () => {
  expect(minutes([task('A'), task('B'), task('C')], [])).toEqual({ slots: [[5, 16, true], [21, 32, true], [37, 48, true]], chain: [1, 2, 3], end: 48 })
})

test('a task that can start sooner goes before one that comes first in the plan', () => {
  // A waits for B until 7; the look-up leaves its place at 2.
  const { slots } = minutes([task('A', [2]), task('B'), task('C')], [run('B'), run('Look', { figure: 'light', startedAt: AT - MIN })])
  expect(slots).toEqual([[12, 23, true], [-4, 7, true], [7, 18, true]])
})

test('a flow that ran two at a time has two places', () => {
  const two = [past('X', -20, -10), past('Y', -20, -10)]
  expect(minutes([task('A'), task('B'), task('C')], two)).toEqual({ slots: [[5, 16, true], [5, 16, true], [21, 32, true]], chain: [1, 3], end: 32 })
})

for (const [name, runs, places] of [
  ['one and a half at a time make two', [past('X', -30, -10), past('Y', -20, -10)], 2],
  ['less than that makes one', [past('X', -30, -10), past('Y', -14, -10)], 1],
  ['hours with nobody at work do not count', [past('X', -900, -890), past('Y', -900, -890), past('Z', -9, -8)], 2],
  ['only the last twelve runs count', [...['X', 'Y', 'Z'].map(t => past(t, -900, -600)), ...Array.from({ length: 12 }, (_, i) => past(`T${i}`, -100 - i, -99 - i))], 1],
  ['as many as are at work now, on no task of the plan too', [run('X'), run('Y'), run('Z')], 3],
] as const) test(`the places of a flow: ${name}`, () => {
  const { slots } = minutes(Array.from({ length: 5 }, (_, i) => task(`N${i}`)), [...runs])
  const first = Math.min(...slots.map(s => Number(s?.[0])))
  expect(slots.filter(s => s?.[0] === first)).toHaveLength(places)
})

test('work on no task of the plan holds its place, and is not in the chain', () => {
  expect(minutes([task('A')], [run('Look around')])).toEqual({ slots: [[12, 23, true]], chain: [1], end: 23 })
})

test('a task held by a taken place is in the chain after the one that holds it', () => {
  // Nothing links them: B waits only for A to leave its place.
  expect(minutes([task('A'), task('B')], [run('A')])).toEqual({ slots: [[-4, 7, true], [12, 23, true]], chain: [1, 2], end: 23 })
})

for (const [name, runs, starts] of [
  // The usual time is 11 minutes.
  ['what is left of the distance between two ends after the usual time', [past('W', -60, -46), past('X', -45, -32), past('Y', -31, -18), past('Z', -17, -4)], 3],
  ['a distance over 90 minutes is a night', [past('V', -400, -390), past('W', -60, -46), past('X', -45, -32), past('Y', -31, -18), past('Z', -17, -4)], 3],
  ['never below nothing', [past('W', -20, -16), past('X', -15, -12), past('Y', -11, -8), past('Z', -7, -4)], 0],
  ['never above the usual time', [past('W', -250, -240), past('X', -170, -160), past('Y', -90, -80), past('Z', -10, -2)], 11],
  ['five minutes with fewer than three distances', [past('X', -45, -32), past('Y', -31, -18), past('Z', -17, -4)], 5],
  // Two end together every 25 minutes: 10 apart on average, 20 in each place.
  ['with two places, of twice the distance', [past('V', -60, -50), past('W', -60, -50), past('X', -35, -25), past('Y', -35, -25), past('Z', -10, 0), past('U', -10, 0)], 9],
] as const) test(`the pause before a task: ${name}`, () => {
  expect(minutes([task('A')], [...runs]).slots).toEqual([[starts, starts + 11, true]])
})

for (const [name, left, range] of [
  ['to five minutes when it is near', 62, [45, 110]],
  ['to the half hour from three hours on', 200, [140, 350]],
  ['to five minutes just under three hours', 179, [125, 320]],
] as const) test(`the likely end goes from 0.7 to 1.8 times what is left, rounded ${name}`, () => {
  const { from, to } = endRange(AT + left * MIN, AT)
  expect([(from - AT) / MIN, (to - AT) / MIN]).toEqual([...range])
})

test('the likely end is never in the past, nor a single time', () => {
  const now = AT + MIN
  expect(endRange(now + MIN / 2, now)).toEqual({ from: AT + 5 * MIN, to: AT + 10 * MIN })
  expect(endRange(now - 9 * MIN, now)).toEqual({ from: AT + 5 * MIN, to: AT + 10 * MIN })
})

// ---------------------------------------------------------------------------
// The size.

const times = (count: number, minutesEach: number) => Array.from({ length: count }, () => minutesEach * MIN)
/** How long a task of size L is foreseen to take where the usual is ten minutes. */
const foreseen = (sized: SizeDurations) => {
  const [slot] = forecast([{ ...task('A'), size: 'L' }], [], { careful: [10 * MIN] }, AT, {}, sized).slots
  return slot && (slot.to - slot.from) / MIN
}

for (const [name, sized, minutesForeseen] of [
  // The middle of all is 10.
  ['four times the middle of all doubles the usual time, half the weight', { M: times(10, 10), L: times(5, 40) }, 20],
  ['a quarter of it halves the time', { M: times(10, 40), L: times(5, 10) }, 5],
  ['no more than twice', { M: times(10, 10), L: times(5, 1000) }, 20],
  ['no less than half', { M: times(10, 1000), L: times(5, 10) }, 5],
  ['four of a size say nothing', { M: times(11, 10), L: times(4, 40) }, 10],
  ['fourteen sized in all say nothing', { M: times(9, 10), L: times(5, 40) }, 10],
  ['times that are none do not count', { M: times(10, 10), L: [...times(4, 40), 0, NaN] }, 10],
  ['no task ever had a size', {}, 10],
] as const) test(`the size moves the usual time: ${name}`, () => {
  expect(foreseen(sized)).toBe(minutesForeseen)
})

test('a task with no size takes the usual time of its tier, whatever the sized ones took', () => {
  const sized = { M: times(10, 10), L: times(5, 40) }
  const [plain] = forecast([task('A')], [], { careful: [10 * MIN] }, AT, {}, sized).slots
  expect(plain && (plain.to - plain.from) / MIN).toBe(10)
})

test('a worker on a larger task is late only past the time of its size', () => {
  const large = { ...task('A'), size: 'L' as const }
  const at = (spent: number) => forecast([large], [run('A', { startedAt: AT - spent * MIN })], { careful: [10 * MIN] }, AT, {}, { M: times(10, 10), L: times(5, 40) }).slots[0]
  // The usual is twenty minutes; with a single past task the end is at least half of the time spent away.
  expect(at(15)).toEqual({ from: AT - 15 * MIN, to: AT + 7.5 * MIN, isEstimate: true })
  expect(at(24)).toEqual({ from: AT - 24 * MIN, to: AT + 12 * MIN, isEstimate: true, isLate: true })
})

test('a task is in line when a place, not a task, keeps it from starting', () => {
  // One place: B waits for A to leave it, C for A itself.
  const { slots } = forecast([task('A'), task('B'), task('C', [1])], [run('A')], TIMES, AT)
  expect(slots.map(s => s?.isInLine)).toEqual([undefined, true, true])
  expect(forecast([task('A'), task('B')], [], TIMES, AT).slots.map(s => s?.isInLine)).toEqual([undefined, true])
})

// ---------------------------------------------------------------------------
// The user's yes.

/** A task whose result needs one. */
const asks = (title: string, after: number[] = []): CircuitTask => ({ ...task(title, after), asks: true })
/** Start, end and yes of each task, in minutes from now. */
const yesTimes = (tasks: CircuitTask[], runs: CircuitRun[]) =>
  forecast(tasks, runs, TIMES, AT).slots.map(s => s && [s.from, s.to, s.yesAt].map(time => (time === undefined ? undefined : (time - AT) / MIN)))
const DELIVERED = { state: 'done', startedAt: AT - 9 * MIN, endedAt: AT - 5 * MIN } as const

test('what waits for a task that asks counts from the end of that task, also through others', () => {
  expect(yesTimes([asks('A'), task('B', [1]), task('C', [2])], [run('A')])).toEqual([[-4, 7, undefined], [12, 23, 7], [28, 39, 7]])
})

test('once the task that asks is delivered the yes can come now', () => {
  expect(yesTimes([asks('A'), task('B', [1])], [run('A', DELIVERED)])).toEqual([[-9, -5, undefined], [5, 16, 0]])
})

test('of two that ask in a row the last one counts', () => {
  expect(yesTimes([asks('A'), asks('B', [1]), task('C', [2])], [run('A')])).toEqual([[-4, 7, undefined], [12, 23, 7], [28, 39, 23]])
})

test('of two that ask apart the one that ends last counts', () => {
  // A ends at 7. B began a minute ago: the past ones that took longer, 30 and 2, have 16 on average, so it ends at 15.
  expect(yesTimes([asks('A'), asks('B'), task('C', [1, 2])], [run('A'), run('B', { startedAt: AT - MIN })])[2]).toEqual([20, 31, 15])
})

test('a task that needs no yes takes the free place before one that does, whatever the plan\'s order', () => {
  const plan = (first: CircuitTask) => [first, task('B', [1]), task('C', [1]), task('D'), task('E')]
  const startsOf = (tasks: CircuitTask[]) => yesTimes(tasks, [run('A')]).slice(1).map(s => s?.[0])
  expect(startsOf(plan(asks('A')))).toEqual([44, 60, 12, 28])
  // With no mark the plan's order stands.
  expect(startsOf(plan(task('A')))).toEqual([12, 28, 44, 60])
})

test('one that needs no yes goes first also when it can only start later', () => {
  // A is delivered, so B could start now; D waits for C, in the only place there is.
  expect(yesTimes([asks('A'), task('B', [1]), task('C'), task('D', [3])], [run('A', DELIVERED), run('C')])).toEqual([[-9, -5, undefined], [28, 39, 0], [-4, 7, undefined], [12, 23, undefined]])
})

for (const state of ['running', 'waiting', 'done', 'failed'] as const) test(`the yes was said once a task that waits for it has a run, ${state} too`, () => {
  const { asking, slots } = forecast([asks('A'), task('B', [1]), task('C', [1])], [run('A', DELIVERED), run('B', { state, startedAt: AT - 2 * MIN, ...(state === 'done' || state === 'failed' ? { endedAt: AT - MIN } : {}) })], TIMES, AT)
  expect(asking).toEqual([])
  expect(slots.map(s => s?.yesAt)).toEqual([undefined, undefined, undefined])
})

test('a run of a task that waits for it through another does not answer it, and that one is not held by it any more', () => {
  const { asking, slots } = forecast([asks('A'), task('B', [1]), task('C', [2]), task('D', [3])], [run('A', DELIVERED), run('C')], TIMES, AT)
  expect(asking).toEqual([1])
  expect(slots.map(s => s?.yesAt)).toEqual([undefined, AT, undefined, undefined])
})

test('with no times it is still known who asks', () => {
  expect(forecast([asks('A'), task('B', [1]), task('C')], [], {}, AT)).toMatchObject({ asking: [1], slots: [null, null, null], end: null })
})

for (const [name, left, round] of [['to five minutes', 52, 50], ['never to nothing', 1, 5], ['to the half hour from three hours on', 417, 420]] as const) test(`the time after a yes is rounded as a range is: ${name}`, () => {
  expect(roundLeft(left * MIN) / MIN).toBe(round)
})

test('a tester at work takes no place of the flow, and moves no time', () => {
  const plan = [task('A'), task('B'), task('C', [1])]
  const runs = [past('Before', -60, -40), run('A')]
  const tester = run('Tester · A', { testOf: 'a', startedAt: AT - MIN })
  expect(minutes(plan, [...runs, tester])).toEqual(minutes(plan, runs))
})
