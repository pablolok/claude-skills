import { expect, test } from 'claude-code/testing'

import type { RunSample } from '../types'
import { LINE_MAX, estimatesLine, tierRecord, windowShare } from './tier-record'

const MINUTE = 60_000
const sample = (over: Partial<RunSample> = {}): RunSample => ({ at: 1, ms: 10 * MINUTE, usd: 4, model: 'claude-opus-5-6', rounds: 1, sentBack: 0, isPriced: true, ...over })
const stopped = (over: Partial<RunSample> = {}): RunSample => {
  const { isPriced: _, ...rest } = sample({ ms: 0, usd: 0, rounds: 0, stopped: 1, ...over })
  return rest
}
const ALL = ['fable', 'heavy', 'careful', 'medium', 'light', 'tools', 'codex-astra', 'codex-sol', 'codex-terra', 'codex-luna']

test('a tier with no samples has no record', () => {
  expect(tierRecord('careful', [])).toBeUndefined()
})

test('one sample is the record', () => {
  expect(tierRecord('careful', [sample({ usd: 4.2, ms: 14 * MINUTE })])).toEqual({ tasks: 1, firstRound: 1, ms: 14 * MINUTE, usd: 4.2, stopped: 0 })
})

test('the cost and the time are medians: one long and costly run moves neither', () => {
  const samples = [sample({ usd: 3, ms: 5 * MINUTE }), sample({ usd: 100, ms: 300 * MINUTE }), sample({ usd: 4, ms: 7 * MINUTE })]
  expect(tierRecord('careful', samples)).toMatchObject({ usd: 4, ms: 7 * MINUTE })
})

test('with an even number of samples the median is halfway between the middle two', () => {
  const samples = [8, 2, 4, 100].map(usd => sample({ usd, ms: usd * MINUTE }))
  expect(tierRecord('careful', samples)).toMatchObject({ tasks: 4, usd: 6, ms: 6 * MINUTE })
})

test('a task given back was not finished in one round, one sent back by its check was', () => {
  expect(tierRecord('careful', [sample({ sentBack: 2 }), sample({ rounds: 2 }), sample(), sample({ rounds: 3 })])?.firstRound).toBe(0.5)
})

test("a tier's record is of the model it used last alone", () => {
  const before = { model: 'claude-opus-5-5', usd: 50, ms: 90 * MINUTE, rounds: 4, stopped: 3 }
  expect(tierRecord('careful', [sample(before), sample({ usd: 2 }), sample(before), sample({ usd: 4 })])).toEqual({ tasks: 2, firstRound: 1, ms: 10 * MINUTE, usd: 3, stopped: 0 })
})

test('a cost an earlier version recorded is not used, its time and rounds are', () => {
  const { isPriced: _, ...old } = sample({ usd: 90, ms: 20 * MINUTE, rounds: 2 })
  expect(tierRecord('careful', [old, sample({ usd: 4 })])).toEqual({ tasks: 2, firstRound: 0.5, ms: 15 * MINUTE, usd: 4, stopped: 0 })
  expect(tierRecord('careful', [old])).toEqual({ tasks: 1, firstRound: 0, ms: 20 * MINUTE, stopped: 0 })
})

test('a stopped run is counted, of a finished task and of one that was only stopped, which adds nothing else', () => {
  expect(tierRecord('careful', [sample({ stopped: 1 }), stopped({ stopped: 2 })])).toEqual({ tasks: 1, firstRound: 1, ms: 10 * MINUTE, usd: 4, stopped: 3 })
  expect(tierRecord('careful', [stopped()])).toBeUndefined()
})

test("a relay's sample under Claude's model is no record of Codex, however late it came", () => {
  const relays = sample({ model: 'claude-sonnet-5-6', usd: 0.4, ms: 3 * MINUTE })
  expect(tierRecord('codex-sol', [relays])).toBeUndefined()
  expect(tierRecord('codex-sol', [relays, sample({ model: 'gpt-6.2-sol', usd: 6 }), relays])).toMatchObject({ tasks: 1, usd: 6 })
})

test("the share of a window is the cost times its rate, for Claude's tiers and where both are known", () => {
  expect(windowShare('careful', 5, 0.5)).toBe(2.5)
  expect([windowShare('codex-sol', 5, 0.5), windowShare('careful', undefined, 0.5), windowShare('careful', 5, undefined)]).toEqual([undefined, undefined, undefined])
})

test('the line gives the tiers that have finished a task, in their order, Claude and Codex alike', () => {
  const careful = [...Array.from({ length: 10 }, () => sample({ usd: 4.2, ms: 14 * MINUTE })), sample({ rounds: 2, usd: 4.2, ms: 14 * MINUTE }), sample({ rounds: 2, usd: 4.2, ms: 14 * MINUTE })]
  const sol = [5, 3].flatMap((count, i) => Array.from({ length: count }, () => sample({ model: 'gpt-6.2-sol', rounds: i + 1, usd: 6.1, ms: 13 * MINUTE })))
  const runs = { 'codex-sol': [...sol, stopped({ model: 'gpt-6.2-sol', stopped: 2 })], light: [stopped()], other: [sample()], careful }
  expect(estimatesLine(ALL, runs, { fiveHour: 0.36, week: 0.07 }))
    .toBe('estimates: careful 12 tasks 83% first $4.2 14m 5h 1.5% week 0.3%; codex-sol 8 tasks 63% first $6.1 13m 2 stopped')
})

for (const [name, over, rates, line] of [
  ['one task', {}, {}, 'careful 1 task 100% first $4 10m'],
  ['no cost, whatever the rates', { isPriced: undefined }, { fiveHour: 1, week: 1 }, 'careful 1 task 100% first 10m'],
  ['the rate of one window', {}, { week: 0.1 }, 'careful 1 task 100% first $4 10m week 0.4%'],
  ['a cost of cents and less than a minute', { usd: 0.114, ms: 20_000 }, {}, 'careful 1 task 100% first $0.11 <1m'],
  ['a cost of many dollars', { usd: 18.6 }, {}, 'careful 1 task 100% first $19 10m'],
] as const) test(`the line with ${name}`, () => {
  expect(estimatesLine(ALL, { careful: [sample(over)] }, rates)).toBe(`estimates: ${line}`)
})

test('there is no line before a tier has finished a task', () => {
  expect(estimatesLine(ALL, {}, { fiveHour: 1 })).toBeUndefined()
  expect(estimatesLine(ALL, { careful: [stopped()] }, { fiveHour: 1 })).toBeUndefined()
})

const crowded = (tiers: readonly string[], over: Partial<RunSample> = {}) => Object.fromEntries(tiers.map((tier, i) =>
  [tier, Array.from({ length: 12 }, (_, n) => sample({ model: tier.startsWith('codex-') ? 'gpt-6.2' : 'claude-opus-5-6', usd: 9.2 - i, ms: 14 * MINUTE, rounds: n < 10 ? 1 : 2, ...over }))]))

test('all nine tiers fit in the line: the ones that cost least give up their shares of the windows, and nothing else', () => {
  const line = estimatesLine(ALL, crowded(ALL.filter(tier => tier !== 'tools')), { fiveHour: 0.36, week: 0.07 }) ?? ''
  expect(line.length).toBeLessThanOrEqual(420)
  expect(line).toContain('fable 12 tasks 83% first $9.2 14m 5h 3.3% week 0.6%; heavy')
  expect(line).toContain('light 12 tasks 83% first $5.2 14m; codex-astra')
  expect(line.split('; ')).toHaveLength(9)
})

test('the line never passes its length: at the widest figures the tiers with the fewest tasks go', () => {
  const runs = { ...crowded(ALL, { usd: 1234, ms: 9999 * MINUTE, stopped: 9 }), tools: [sample({ usd: 1234, ms: 9999 * MINUTE })] }
  const line = estimatesLine(ALL, runs, { fiveHour: 0.05, week: 0.01 }) ?? ''
  expect(line.length).toBeLessThanOrEqual(LINE_MAX)
  expect(line).not.toContain('tools')
  expect(line).toContain('fable 12 tasks 83% first $1234 9999m 108 stopped')
})
