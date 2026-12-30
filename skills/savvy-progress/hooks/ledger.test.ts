import { expect, test } from 'claude-code/testing'

import type { AgentRun, UsageReadings } from '../types'
import { billed, flowSpendFrom, orchestratorCost, readingOf, spentAfter, startAfter, startResumed, steppedCost } from './ledger'

const row = (over: Partial<AgentRun> = {}): AgentRun => ({ id: 'w', agentId: 'w', type: 'savvy-flow:savvy-careful', description: 'Orders',
  model: 'claude-opus-5-6', status: 'running', startedAt: 0, contextTokens: 0, contextMax: 1_000_000, tokens: 0, costUsd: 0, steps: 0, round: 1, ...over })
const at = (moment: number, usd: number) => ({ usd, at: moment })
const usage = (over: Partial<UsageReadings> = {}): UsageReadings => ({ statuses: {}, ...over })

test('only a finite amount of dollars is a reading', () => {
  expect(readingOf({ usd: 0 }, 5)).toEqual({ usd: 0, at: 5 })
  expect(readingOf(undefined, 5)).toBeUndefined()
  expect(readingOf({ usd: Number.NaN }, 5)).toBeUndefined()
  expect(readingOf({ usd: -1 }, 5)).toBeUndefined()
})

test("a row's cost is what the agent's total gained since the row began", () => {
  const first = billed(row({ ledger: at(1, 4) }), at(2, 4.5))
  expect(first).toMatchObject({ costUsd: 0.5, ledger: at(2, 4.5), isBilled: true })
  expect(billed(first, at(3, 6)).costUsd).toBe(2)
})

test('a ledger that began again goes on from the cost the row had', () => {
  const before = row({ costUsd: 2, isBilled: true, ledger: at(1, 6) })
  const restarted = billed(before, at(2, 0.5))
  expect(restarted.costUsd).toBe(2.5)
  expect(billed(restarted, at(3, 0.75)).costUsd).toBe(2.75)
})

test('a reading asked before the last one written is not a ledger that began again', () => {
  const now = row({ costUsd: 6, isBilled: true, ledger: at(10, 6) })
  expect(billed(now, at(9, 5))).toBe(now)
  const session = usage({ spentUsd: { claude: 60 }, ledger: at(10, 60) })
  expect(spentAfter(session, at(9, 50), 0)).toBe(session)
})

test('a total that did not move leaves the row as it is, so that nothing is drawn again', () => {
  const now = row({ costUsd: 6, isBilled: true, ledger: at(10, 6) })
  expect(billed(now, at(20, 6))).toBe(now)
  expect(billed(now, undefined)).toBe(now)
})

test("the ledger's first answer takes the place of what the list priced", () => {
  const listed = row(steppedCost(row(), undefined, 3))
  expect(listed.costUsd).toBe(3)
  expect(billed(listed, at(1, 2)).costUsd).toBe(2)
})

test('a step the ledger did not answer for adds no price of the list to a row it has answered for', () => {
  expect(steppedCost(row({ costUsd: 2, isBilled: true, ledger: at(1, 2) }), undefined, 3)).toEqual({ costUsd: 2, isBilled: true, ledger: at(1, 2) })
})

test("the next row starts from the last total, or from what the list says the agent's rows cost", () => {
  expect(startAfter(row({ costUsd: 2, isBilled: true, ledger: at(1, 7) }))).toEqual(at(1, 7))
  expect(startAfter(row({ costUsd: 2, ledger: at(1, 7) }))).toEqual(at(1, 9))
  expect(startAfter(row({ costUsd: 2 }))).toEqual(at(0, 2))
  expect(startAfter(row())).toBeUndefined()
})

test("the session's first reading is where the count starts, its own step priced by the list", () => {
  const first = spentAfter(usage(), at(1, 192.91), 0.25)
  expect(first).toMatchObject({ spentUsd: { claude: 0.25 }, ledger: at(1, 192.91) })
  expect(spentAfter(first, at(2, 193.41), 9).spentUsd?.claude).toBe(0.75)
})

test('a session ledger that began again adds what it holds since', () => {
  expect(spentAfter(usage({ spentUsd: { claude: 10 }, ledger: at(1, 50) }), at(2, 0.5), 0)).toMatchObject({ spentUsd: { claude: 10.5 }, ledger: at(2, 0.5) })
})

test("with no ledger the session's spend is the list's, and a ledger that misses an answer leaves the step to the next", () => {
  expect(spentAfter(usage({ spentUsd: { claude: 1 } }), undefined, 0.5).spentUsd?.claude).toBe(1.5)
  const measured = usage({ spentUsd: { claude: 1 }, ledger: at(1, 5) })
  expect(spentAfter(measured, undefined, 0.5)).toBe(measured)
})

test("the orchestrator's part is the session's spend since the flow started, less that of every Claude row", () => {
  const start = flowSpendFrom(usage({ spentUsd: { claude: 10 }, ledger: at(1, 100) }), [])
  const now = usage({ spentUsd: { claude: 19 }, ledger: at(9, 109) })
  const rows = [row({ costUsd: 3 }), row({ id: 'w@0', costUsd: 1.5 }), row({ id: 'x', type: 'Explore', description: 'Where is it', costUsd: 0.5 })]
  expect(orchestratorCost(start, flowSpendFrom(now, rows))).toBe(4)
})

test('what a worker still going had cost before the flow is not taken from the orchestrator', () => {
  const start = flowSpendFrom(usage({ spentUsd: { claude: 10 }, ledger: at(1, 100) }), [row({ costUsd: 6 })])
  expect(orchestratorCost(start, { sessionUsd: 15, workersUsd: 8 })).toBe(3)
})

test('a flow taken up again keeps what its orchestrator had cost, without what was spent in between', () => {
  // $4 of its own until the end, then $20 on something else.
  const resumed = startResumed({ sessionUsd: 10, workersUsd: 0 }, { sessionUsd: 17, workersUsd: 3 }, { sessionUsd: 37, workersUsd: 3 })
  expect(orchestratorCost(resumed, { sessionUsd: 37, workersUsd: 3 })).toBe(4)
  expect(orchestratorCost(resumed, { sessionUsd: 40, workersUsd: 5 })).toBe(5)
  expect(startResumed({ sessionUsd: 10, workersUsd: 0 }, undefined, { sessionUsd: 37, workersUsd: 3 })).toEqual({ sessionUsd: 37, workersUsd: 3 })
  expect(startResumed({ sessionUsd: 10, workersUsd: 0 }, { sessionUsd: 17, workersUsd: 3 }, undefined)).toBeUndefined()
})

test("the orchestrator's part is never below zero, and is not known with no ledger", () => {
  const start = { sessionUsd: 10, workersUsd: 0 }
  expect(orchestratorCost(start, { sessionUsd: 11, workersUsd: 5 })).toBe(0)
  expect(orchestratorCost(start, undefined)).toBeUndefined()
  expect(orchestratorCost(undefined, { sessionUsd: 11, workersUsd: 0 })).toBeUndefined()
  expect(flowSpendFrom(usage({ spentUsd: { claude: 11 } }), [])).toBeUndefined()
})
