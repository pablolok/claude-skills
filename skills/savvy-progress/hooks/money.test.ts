import { expect, test } from 'claude-code/testing'

import { moneyOf } from './money'
import type { Money, MoneyRow } from './money'

const PLAN = [{ key: 'orders', title: 'Orders' }, { key: 'export', title: 'Export' }]
const row = (title: string, over: Partial<MoneyRow> = {}): MoneyRow =>
  ({ key: title.toLowerCase(), title, startedAt: 0, isLive: true, round: 1, isStopped: false, claudeUsd: 1, ...over })
const NOTHING = { orchestrator: 0, firstRound: 0, furtherRounds: 0, stopped: 0, outside: 0 }
const partsOf = (rows: MoneyRow[], orchestratorUsd = 0) => moneyOf({ rows, plan: PLAN, orchestratorUsd }).parts
const sumOf = ({ parts }: Money): number => Object.values(parts).reduce((sum, usd) => sum + usd, 0)

test("the orchestrator's cost is a part, also with no worker yet", () => {
  expect(moneyOf({ rows: [], plan: PLAN, orchestratorUsd: 2.5 })).toEqual({ parts: { ...NOTHING, orchestrator: 2.5 }, families: { claude: 2.5, codex: 0 }, tasks: [], isOrchestratorKnown: true })
})

test("with no ledger the orchestrator's cost is said unknown, not zero, and the workers' stay", () => {
  expect(moneyOf({ rows: [row('Orders')], plan: PLAN })).toMatchObject({ parts: { ...NOTHING, firstRound: 1 }, isOrchestratorKnown: false })
  expect(moneyOf({ rows: [], plan: PLAN, orchestratorUsd: 0 }).isOrchestratorKnown).toBe(true)
})

for (const [name, over, part] of [
  ['a task at its first round', {}, 'firstRound'],
  ['a task given back', { round: 2 }, 'furtherRounds'],
  ['a task given back twice', { round: 3 }, 'furtherRounds'],
  ['a run stopped at its first round', { isStopped: true }, 'stopped'],
  ['a run stopped at its second round', { isStopped: true, round: 2 }, 'stopped'],
  ['work on no task of the plan', { key: 'look around', title: 'Look around' }, 'outside'],
  ['a further attempt at such work', { key: 'look around', title: 'Look around', round: 2 }, 'outside'],
  ['such work stopped before its end', { key: 'look around', title: 'Look around', isStopped: true }, 'stopped'],
] as const) test(`${name} is in one part: ${part}`, () => {
  expect(partsOf([row('Orders', over)])).toEqual({ ...NOTHING, [part]: 1 })
})

test('a task that left the plan because it was accepted is still a task, in all its rows', () => {
  const rows = [row('Prices', { isTask: true, isLive: false }), row('Prices', { startedAt: 5, round: 2, claudeUsd: 3 })]
  const { parts, tasks } = moneyOf({ rows, plan: PLAN, orchestratorUsd: 0 })
  expect(parts).toEqual({ ...NOTHING, firstRound: 1, furtherRounds: 3 })
  expect(tasks).toEqual([{ title: 'Prices', families: { claude: 4, codex: 0 }, firstRound: 1, furtherRounds: 3, stopped: 0 }])
})

test('a new worker on a task that another handed in makes a further round, and on one that was only stopped the first', () => {
  const again = [row('Orders', { isLive: false }), row('Orders', { startedAt: 5, claudeUsd: 3 })]
  expect(partsOf(again)).toEqual({ ...NOTHING, firstRound: 1, furtherRounds: 3 })
  const afterStop = [row('Orders', { isLive: false, isStopped: true }), row('Orders', { startedAt: 5, claudeUsd: 3 })]
  expect(partsOf(afterStop)).toEqual({ ...NOTHING, stopped: 1, firstRound: 3 })
})

test('a worker reused for another task leaves each task its own cost', () => {
  const { tasks } = moneyOf({ rows: [row('Orders', { isLive: false, isTask: true, claudeUsd: 2 }), row('Export', { startedAt: 5, claudeUsd: 4 })], plan: PLAN })
  expect(tasks).toEqual([{ title: 'Export', families: { claude: 4, codex: 0 }, firstRound: 4, furtherRounds: 0, stopped: 0 }, { title: 'Orders', families: { claude: 2, codex: 0 }, firstRound: 2, furtherRounds: 0, stopped: 0 }])
})

test("a task's cost holds its stopped runs, and work outside the plan is no task", () => {
  const { tasks } = moneyOf({ plan: PLAN, rows: [row('orders', { isStopped: true, claudeUsd: 5 }), row('Orders', { startedAt: 1 }), row('Orders', { startedAt: 2, round: 2, claudeUsd: 2 }),
    row('Look around', { claudeUsd: 9 }), row('Export', { claudeUsd: 0 })] })
  expect(tasks).toEqual([{ title: 'Orders', families: { claude: 8, codex: 0 }, firstRound: 1, furtherRounds: 2, stopped: 5 }])
})

test("a Codex session over several rows gives each what it gained there, in order of time, beside its relay's cost", () => {
  const met = (tokens: number, usd: number) => ({ codex: [{ session: 's1', tokens, usd }], claudeUsd: 0.5 })
  // Handed in the other way round: the second row's status holds the first one's use too.
  const rows = [row('Orders', { startedAt: 20, round: 2, ...met(300, 9) }), row('Orders', { startedAt: 10, ...met(100, 4) })]
  expect(partsOf(rows)).toEqual({ ...NOTHING, firstRound: 4.5, furtherRounds: 5.5 })
})

test("the cost is told apart by plan, of the flow and of each task: a relay's own is Claude's", () => {
  const met = (tokens: number, usd: number) => ({ codex: [{ session: 's1', tokens, usd }], claudeUsd: 0.5 })
  const { families, tasks } = moneyOf({ plan: PLAN, orchestratorUsd: 10, rows: [row('Orders', met(100, 4)), row('Export', { startedAt: 1, isStopped: true, ...met(300, 9) }),
    row('Look around', { startedAt: 2, claudeUsd: 3 })] })
  expect(families).toEqual({ claude: 14, codex: 9 })
  expect(tasks.map(task => [task.title, task.families])).toEqual([['Export', { claude: 0.5, codex: 5 }], ['Orders', { claude: 0.5, codex: 4 }]])
})

test('two Codex sessions are counted apart', () => {
  const met = (session: string, usd: number) => ({ codex: [{ session, tokens: 100, usd }], claudeUsd: 0 })
  expect(partsOf([row('Orders', met('s1', 4)), row('Orders', { startedAt: 1, round: 2, ...met('s2', 3) })])).toEqual({ ...NOTHING, firstRound: 4, furtherRounds: 3 })
})

test('a row with two Codex sessions has the cost of both', () => {
  const codex = [{ session: 's1', tokens: 100, usd: 4 }, { session: 's2', tokens: 50, usd: 3 }]
  expect(partsOf([row('Orders', { claudeUsd: 0.5, codex })])).toEqual({ ...NOTHING, firstRound: 7.5 })
})

test('a Codex row whose status says less than the one before adds nothing, and none ever takes money away', () => {
  const met = (startedAt: number, tokens: number, usd: number) => row('Orders', { startedAt, round: startedAt, claudeUsd: 0, codex: [{ session: 's1', tokens, usd }] })
  expect(partsOf([met(1, 300, 9), met(2, 100, 4)])).toEqual({ ...NOTHING, firstRound: 9 })
  // Resumed on a cheaper model, which its whole use is then priced at: $6 in the end, not $9.
  expect(partsOf([met(1, 100, 9), met(2, 300, 6)])).toEqual({ ...NOTHING, firstRound: 6 })
})

// Numbers that look random and are the same at every run.
const made = (seed: number) => {
  let state = seed
  return (under: number): number => (state = (state * 48_271) % 2_147_483_647) % under
}

test('the parts add up to the total in every flow', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const next = made(seed)
    const fullest = new Map<string, { tokens: number; usd: number }>()
    const rows = Array.from({ length: next(14) }, (_, startedAt): MoneyRow => {
      const codex = next(3) ? undefined : { session: `s${next(3)}`, tokens: next(1000) * 100 + startedAt, usd: next(5000) / 100 }
      if (codex && codex.tokens >= (fullest.get(codex.session)?.tokens ?? 0)) fullest.set(codex.session, codex)
      return row(['Orders', 'Export', 'Look around'][next(3)]!, { startedAt, round: 1 + next(3), isStopped: !next(4), claudeUsd: next(9000) / 1000, ...(codex ? { codex: [codex] } : {}) })
    })
    const orchestratorUsd = next(4000) / 100
    const total = orchestratorUsd + rows.reduce((sum, r) => sum + r.claudeUsd, 0) + [...fullest.values()].reduce((sum, s) => sum + s.usd, 0)
    const money = moneyOf({ rows, plan: PLAN, orchestratorUsd })
    expect(Math.abs(sumOf(money) - total)).toBeLessThan(1e-9)
    expect(Math.min(...Object.values(money.parts))).toBeGreaterThanOrEqual(0)
    expect(Math.abs(money.families.claude + money.families.codex - total)).toBeLessThan(1e-9)
  }
})

test("a tester's cost goes with the attempt it tried, and makes no attempt of its own", () => {
  const tester = (startedAt: number, claudeUsd: number, over: Partial<MoneyRow> = {}) => row('Orders', { title: 'Tester · Orders', isTester: true, startedAt, claudeUsd, ...over })
  const first = [row('Orders', { claudeUsd: 4 }), tester(2, 0.25), tester(3, 0.5)]
  expect(partsOf(first)).toEqual({ ...NOTHING, firstRound: 4.75 })
  expect(partsOf([...first, row('Orders', { startedAt: 5, round: 2, claudeUsd: 3 }), tester(6, 1)])).toEqual({ ...NOTHING, firstRound: 4.75, furtherRounds: 4 })
  expect(moneyOf({ rows: first, plan: PLAN }).tasks.map(t => [t.title, t.families.claude])).toEqual([['Orders', 4.75]])
})

test('a tester that was stopped is money that bought nothing', () => {
  expect(partsOf([row('Orders'), row('Orders', { isTester: true, isStopped: true, startedAt: 2 })])).toEqual({ ...NOTHING, firstRound: 1, stopped: 1 })
})
