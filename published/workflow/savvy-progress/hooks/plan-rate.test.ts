import { expect, test } from 'claude-code/testing'

import type { CodexStretches, KeptRates, PlanUsage, WindowStretches } from '../types'
import type { FoundRate } from './plan-rate'
import { followedClaude, followedCodex, keptRatesFrom, ratesOf, withFound } from './plan-rate'

const AT = Date.parse('2026-11-12T12:00:00Z')
const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR
const after = (ms: number): string => new Date(AT + ms).toISOString()
const RESET = after(3 * HOUR)

const fiveHour = (percentUsed: number, resetsAt = RESET): PlanUsage => ({ fiveHour: { percentUsed, resetsAt } })
const week = (percentUsed: number): PlanUsage => ({ week: { percentUsed, resetsAt: after(3 * DAY) } })

// The session's readings one after another, [plan, dollars spent by then]: the values of each.
const measured = (...readings: [PlanUsage, number][]): number[][] => {
  let stretches: WindowStretches | undefined
  return readings.map(([plan, usd]) => {
    const followed = followedClaude(stretches, plan, usd)
    stretches = followed.stretches
    return followed.found.map(({ rate }) => rate)
  })
}

test('a stretch starts where the percent has just risen, not at the first reading', () => {
  // From the first reading, 9 points for $90; from the rise to 11, 8 points for $20.
  expect(measured([fiveHour(10), 0], [fiveHour(11), 70], [fiveHour(19), 90])).toEqual([[], [], [0.4]])
})

test('each later rise gives a value, measured from the same start', () => {
  expect(measured([fiveHour(10), 0], [fiveHour(11), 10], [fiveHour(16), 20], [fiveHour(21), 35])).toEqual([[], [], [0.5], [0.4]])
})

test('a percent that stands still while the spend grows gives no value', () => {
  expect(measured([fiveHour(10), 0], [fiveHour(11), 10], [fiveHour(16), 20], [fiveHour(16), 100])).toEqual([[], [], [0.5], []])
})

test('five points are the least for the 5 hours', () => {
  expect(measured([fiveHour(10), 0], [fiveHour(11), 10], [fiveHour(15), 20])).toEqual([[], [], []])
  expect(measured([fiveHour(10), 0], [fiveHour(11), 10], [fiveHour(16), 20])).toEqual([[], [], [0.5]])
})

test('two points are the least for the week', () => {
  expect(measured([week(10), 0], [week(11), 10], [week(12), 20])).toEqual([[], [], []])
  expect(measured([week(10), 0], [week(11), 10], [week(13), 50])).toEqual([[], [], [0.05]])
})

test('fifty cents are the least for a value, which a nearly idle session would give far too high', () => {
  expect(measured([fiveHour(10), 0], [fiveHour(11), 1], [fiveHour(30), 1.4])).toEqual([[], [], []])
  expect(measured([fiveHour(10), 0], [fiveHour(11), 1], [fiveHour(30), 1.5])).toEqual([[], [], [38]])
})

test('a stretch with too little spent goes on, and gives its value once enough is', () => {
  expect(measured([fiveHour(10), 0], [fiveHour(11), 1], [fiveHour(17), 1.2], [fiveHour(21), 21])).toEqual([[], [], [], [0.5]])
})

test('a window that only others moved gives no value', () => {
  expect(measured([fiveHour(10), 5], [fiveHour(11), 5], [fiveHour(30), 5])).toEqual([[], [], []])
})

test('another reset drops the stretch', () => {
  const next = after(8 * HOUR)
  expect(measured([fiveHour(10), 0], [fiveHour(11), 10], [fiveHour(20, next), 20], [fiveHour(21, next), 30], [fiveHour(26, next), 40]))
    .toEqual([[], [], [], [], [0.5]])
})

test('a percent that fell drops the stretch, though the reset is the same', () => {
  expect(measured([fiveHour(50), 0], [fiveHour(51), 10], [fiveHour(2), 20], [fiveHour(60), 30], [fiveHour(65), 40])).toEqual([[], [], [], [], [0.5]])
})

test('a reset given some seconds apart is the same window', () => {
  const [, , , last] = measured([fiveHour(10), 0], [fiveHour(11), 10], [fiveHour(12, after(3 * HOUR + 1000)), 12], [fiveHour(16), 20])
  expect(last).toEqual([0.5])
})

test('a window read without its reset is not measured, and leaves its stretch as it was', () => {
  const [, , , last] = measured([fiveHour(10), 0], [fiveHour(11), 10], [{ fiveHour: { percentUsed: 0 } }, 15], [fiveHour(16), 20])
  expect(last).toEqual([0.5])
})

const RELAYS = new Set(['one', 'two'])
const status = (name: string, plan: PlanUsage, usd: number) => ({ name, plan, usd, isLast: false })
const last = (name: string, plan: PlanUsage, usd: number) => ({ ...status(name, plan, usd), isLast: true })

test("a relay is measured from its first status to its last one", () => {
  const first = followedCodex(undefined, RELAYS, [status('one', fiveHour(20), 0)])
  const working = followedCodex(first.stretches, RELAYS, [status('one', fiveHour(30), 0)])
  const ended = followedCodex(working.stretches, RELAYS, [last('one', fiveHour(33), 1)])
  expect([first.found, working.found]).toEqual([[], []])
  expect(ended.found).toEqual([{ family: 'codex', key: 'fiveHour', resetsAt: RESET, rate: 13 }])
})

test("the cost comes with a percent read before it: nothing is measured until the relay's last status, and that one once", () => {
  let stretches: CodexStretches | undefined
  const found = [status('one', fiveHour(20), 0), status('one', fiveHour(25), 0), status('one', fiveHour(25), 1), last('one', fiveHour(33), 1), last('one', fiveHour(33), 1)]
    .map(reading => {
      const followed = followedCodex(stretches, RELAYS, [reading])
      stretches = followed.stretches
      return followed.found.map(({ rate }) => rate)
    })
  expect(found).toEqual([[], [], [], [13], []])
})

test('a last status whose content was already read while the relay was at work still gives its value', () => {
  const first = followedCodex(undefined, RELAYS, [status('one', fiveHour(20), 0)])
  const early = followedCodex(first.stretches, RELAYS, [status('one', fiveHour(33), 1)])
  expect(followedCodex(early.stretches, RELAYS, [last('one', fiveHour(33), 1)]).found.map(({ rate }) => rate)).toEqual([13])
})

test('a Codex session taken up again is measured from what it had cost before', () => {
  const first = followedCodex(undefined, RELAYS, [status('two', fiveHour(40), 3)])
  const ended = followedCodex(first.stretches, RELAYS, [last('two', fiveHour(52), 4)])
  expect(ended.found.map(({ rate }) => rate)).toEqual([12])
})

test('fifty cents are the least for a relay too', () => {
  const first = followedCodex(undefined, RELAYS, [status('one', fiveHour(20), 0)])
  expect(followedCodex(first.stretches, RELAYS, [last('one', fiveHour(33), 0.4)]).found).toEqual([])
  expect(followedCodex(first.stretches, RELAYS, [last('one', fiveHour(33), 0.5)]).found.map(({ rate }) => rate)).toEqual([26])
})

test('two relays are measured apart, and one whose status could not be read goes on from where it was', () => {
  const first = followedCodex(undefined, RELAYS, [status('one', fiveHour(20), 0), status('two', fiveHour(20), 5)])
  const gap = followedCodex(first.stretches, RELAYS, [status('two', fiveHour(26), 5)])
  const ended = followedCodex(gap.stretches, RELAYS, [last('one', fiveHour(30), 1), last('two', fiveHour(30), 7)])
  expect(ended.found.map(({ rate }) => rate)).toEqual([10, 5])
})

test('a relay the session no longer has leaves no stretch', () => {
  const first = followedCodex(undefined, RELAYS, [status('one', fiveHour(20), 0), status('two', fiveHour(20), 0)])
  expect(Object.keys(followedCodex(first.stretches, new Set(['two']), []).stretches)).toEqual(['two'])
})

const found = (rate: number, resetsAt = RESET): FoundRate => ({ family: 'claude', key: 'fiveHour', resetsAt, rate })
const claudeFiveHour = (kept: KeptRates) => kept.claude?.fiveHour

test('of two sessions that measured one window, the lowest value stays, whichever came first', () => {
  expect(claudeFiveHour(withFound(withFound({}, [found(2.1)], AT), [found(0.4)], AT))).toEqual([{ resetsAt: RESET, rate: 0.4 }])
  expect(claudeFiveHour(withFound(withFound({}, [found(0.4)], AT), [found(2.1)], AT))).toEqual([{ resetsAt: RESET, rate: 0.4 }])
})

test('two sessions given the reset a second apart share the window', () => {
  const kept = withFound(withFound({}, [found(2.1)], AT), [found(0.4, after(3 * HOUR + 1000))], AT)
  expect(claudeFiveHour(kept)?.map(({ rate }) => rate)).toEqual([0.4])
})

test('a value no lower than the kept one changes nothing', () => {
  const kept = withFound({}, [found(0.4)], AT)
  expect(withFound(kept, [found(0.4), found(0.5)], AT)).toBe(kept)
})

test('the twenty-first window takes the place of the oldest', () => {
  const windows = Array.from({ length: 21 }, (_, i) => found(i + 1, after((i - 20) * 5 * HOUR)))
  const rates = claudeFiveHour(withFound({}, windows, AT))?.map(({ rate }) => rate)
  expect(rates).toHaveLength(20)
  expect([rates?.[0], rates?.at(-1)]).toEqual([2, 21])
})

test('a window that reset more than fourteen days ago is not used, and leaves at the next write', () => {
  const kept: KeptRates = { claude: { fiveHour: [{ resetsAt: after(-15 * DAY), rate: 0.1 }, { resetsAt: after(-13 * DAY), rate: 0.6 }] } }
  expect(ratesOf(kept, AT)).toEqual({ claude: { fiveHour: 0.6 } })
  expect(claudeFiveHour(withFound(kept, [found(0.8)], AT))?.map(({ rate }) => rate)).toEqual([0.6, 0.8])
})

test('the rate of each family and window is its lowest kept, and none where nothing is', () => {
  const kept: KeptRates = {
    claude: { fiveHour: [{ resetsAt: after(-5 * HOUR), rate: 0.4 }, { resetsAt: RESET, rate: 2.1 }] },
    codex: { week: [{ resetsAt: after(3 * DAY), rate: 2.2 }] },
  }
  expect(ratesOf(kept, AT)).toEqual({ claude: { fiveHour: 0.4 }, codex: { week: 2.2 } })
  expect(ratesOf({}, AT)).toEqual({})
})

/** A value for each window, the newest first. */
const keptFor = (rates: number[]): KeptRates => ({ claude: { fiveHour: rates.map((rate, i) => ({ resetsAt: after(-i * 5 * HOUR), rate })) } })

test('from four windows on the second lowest is used, so that one wrong low value does not rule', () => {
  expect(ratesOf(keptFor([0.4, 0.01, 0.5]), AT)).toEqual({ claude: { fiveHour: 0.01 } })
  expect(ratesOf(keptFor([0.4, 0.01, 0.5, 2.1]), AT)).toEqual({ claude: { fiveHour: 0.4 } })
  expect(ratesOf(keptFor([0.4, 0.4, 0.5, 2.1]), AT)).toEqual({ claude: { fiveHour: 0.4 } })
})

test('a window too old to be used does not count among the four', () => {
  const kept = keptFor([0.4, 0.01, 0.5])
  const old = { resetsAt: after(-15 * DAY), rate: 0.2 }
  expect(ratesOf({ claude: { fiveHour: [old, ...(kept.claude?.fiveHour ?? [])] } }, AT)).toEqual({ claude: { fiveHour: 0.01 } })
})

test('a value over what can be measured, a hundred points for fifty cents, is no kept value', () => {
  const kept = (rate: number) => ({ claude: { fiveHour: [{ resetsAt: RESET, rate }] } })
  expect(keptRatesFrom(kept(200))).toEqual(kept(200))
  expect(keptRatesFrom(kept(200.1))).toEqual({})
})

test('what the store holds that is no kept value is left out, and the rest is read', () => {
  for (const broken of [undefined, null, 'x', 7, [], { claude: null }, { claude: { fiveHour: 'x' } }, { other: { fiveHour: [{ resetsAt: RESET, rate: 1 }] } }]) {
    expect(keptRatesFrom(broken)).toEqual({})
  }
  const wrong = [null, 3, {}, { resetsAt: 'soon', rate: 1 }, { resetsAt: RESET }, { resetsAt: RESET, rate: '1' }, { resetsAt: RESET, rate: 0 }, { resetsAt: RESET, rate: -1 }]
  expect(keptRatesFrom({ claude: { fiveHour: [...wrong, { resetsAt: RESET, rate: 0.4 }], week: wrong } })).toEqual({ claude: { fiveHour: [{ resetsAt: RESET, rate: 0.4 }] } })
})
