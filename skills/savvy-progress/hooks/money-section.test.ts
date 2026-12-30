import { expect, test } from 'claude-code/testing'

import { CIRCUIT_WORDS, labelsOf, textsOf, troubles, WIDTHS } from './drawings.fixture'
import type { Money, TaskMoney } from './money'
import { MONEY_WORDS, moneySection } from './money-section'

const WORDS = { en: { ...CIRCUIT_WORDS.en, ...MONEY_WORDS.en }, it: { ...CIRCUIT_WORDS.it, ...MONEY_WORDS.it } }
const NOTHING = { orchestrator: 0, firstRound: 0, furtherRounds: 0, stopped: 0, outside: 0 }
const moneyWith = (parts: Partial<Money['parts']>, tasks: TaskMoney[] = [], isOrchestratorKnown = true): Money => ({ parts: { ...NOTHING, ...parts }, tasks, isOrchestratorKnown })
const taskWith = (title: string, over: Partial<TaskMoney> = {}): TaskMoney => ({ title, firstRound: 0, furtherRounds: 0, stopped: 0, ...over })
const FLOW = moneyWith({ orchestrator: 18.2, firstRound: 14.6, furtherRounds: 6.1, stopped: 1.3, outside: .4 }, [
  taskWith('Double lines in the load', { firstRound: 4.1, furtherRounds: 4.9 }), taskWith('Export the movements', { firstRound: 5.2, stopped: 1.3 }), taskWith('Orders', { firstRound: 3.1, furtherRounds: 1.2 }),
  taskWith('Month totals', { firstRound: 2.2 }), taskWith('Labels', { firstRound: 1.1 }),
])

const drawn = (money: Money, W = 430, words = WORDS.en, total = '$40.6') => {
  const section = moneySection(money, total, W, 0, words)
  if (!section) throw new Error('nothing drawn')
  return section
}
type Piece = { x: number; r: number; fill: string }
/** The pieces of the bars so many pixels high, line by line. */
const barsOf = (markup: string, height: number): Piece[][] => {
  const lines = new Map<string, Piece[]>()
  for (const [, x, y = '', w, fill = ''] of markup.matchAll(new RegExp(`<rect x="([\\d.]+)" y="([\\d.]+)" width="([\\d.]+)" height="${height}" fill="(#\\w+)"`, 'g')))
    lines.set(y, [...(lines.get(y) ?? []), { x: Number(x), r: Number(x) + Number(w), fill }])
  return [...lines.values()]
}
const sharesOf = (markup: string): string[] => textsOf(markup).filter(t => t.endsWith('%'))

for (const [lang, said] of Object.entries({
  en: ['Where the money went', '$40.6', 'Orchestrator', '$18.2', '45%', 'Tasks, first round', '$14.6', '36%', 'Further rounds', '$6.10', '15%', 'Stopped before the end', '$1.30', '3%', 'Outside the plan', '$0.40', '1%', 'The costliest tasks'],
  it: ['Dove sono andati i soldi', '$40.6', 'Direttore', '$18.2', '45%', 'Compiti, primo giro', '$14.6', '36%', 'Giri in più', '$6.10', '15%', 'Fermati prima della fine', '$1.30', '3%', 'Fuori dal piano', '$0.40', '1%', 'I compiti più costosi'],
})) test(`${lang}: the total, then each part with its cost and share, then the costliest tasks`, () => {
  const texts = textsOf(drawn(FLOW, 430, WORDS[lang === 'it' ? 'it' : 'en']).markup)
  expect(texts.slice(0, said.length)).toEqual(said)
  // Four at most, each with its cost.
  expect(texts.slice(said.length)).toEqual(['Double lines in the load', '$9.00', 'Export the movements', '$6.50', 'Orders', '$4.30', 'Month totals', '$2.20'])
})

test('the bar is split as the cost is, in the colors of the lines under it', () => {
  const { markup } = drawn(FLOW)
  const [bar = []] = barsOf(markup, 14)
  const marks = barsOf(markup, 9).flat()
  expect(bar).toHaveLength(5)
  expect(bar.map(p => p.fill)).toEqual(marks.map(m => m.fill))
  expect(new Set(bar.map(p => p.fill)).size).toBe(5)
  const [lead, first] = bar.map(p => p.r - p.x + 2)
  expect(Math.abs(lead! / first! - 18.2 / 14.6)).toBeLessThan(.01)
})

test("a task's bar has its first round, its further ones and what was stopped, as long as their cost", () => {
  const { markup } = drawn(FLOW)
  const [, firstFill, furtherFill, stoppedFill] = barsOf(markup, 9).flat().map(m => m.fill)
  const bars = barsOf(markup, 10)
  expect(bars.map(line => line.map(p => p.fill))).toEqual([[firstFill, furtherFill], [firstFill, stoppedFill], [firstFill, furtherFill], [firstFill]])
  const lengths = bars.map(line => line.at(-1)!.r - line[0]!.x + 1)
  expect(Math.abs(lengths[3]! / lengths[0]! - 2.2 / 9)).toBeLessThan(.01)
})

test('a part at zero has no line and no piece, nor has one too small to be told from it', () => {
  const { markup, alt } = drawn(moneyWith({ firstRound: 3, outside: 1, orchestrator: 4e-16 }, [taskWith('Orders', { firstRound: 3, stopped: 1e-9 })]))
  expect(sharesOf(markup)).toEqual(['75%', '25%'])
  expect(textsOf(markup)).not.toContain('Orchestrator')
  expect(alt).not.toContain('Orchestrator')
  expect(barsOf(markup, 14)[0]).toHaveLength(2)
  expect(barsOf(markup, 10)[0]).toHaveLength(1)
})

test('with no cost there is no section', () => {
  expect(moneySection(moneyWith({}), '$0.00', 430, 0, WORDS.en)).toBeUndefined()
  expect(moneySection(moneyWith({ orchestrator: .004 }), '$0.00', 430, 0, WORDS.en)).toBeUndefined()
})

test('with no task that has a cost the costliest ones are not announced', () => {
  expect(textsOf(drawn(moneyWith({ orchestrator: 2 })).markup)).toEqual(['Where the money went', '$40.6', 'Orchestrator', '$2.00', '100%'])
})

for (const [name, parts, shares] of [
  ['thirds', { firstRound: 1, furtherRounds: 1, stopped: 1 }, ['34%', '33%', '33%']],
  ['halves of a percent', { orchestrator: 1, firstRound: 1, furtherRounds: 1, stopped: 197 }, ['1%', '1%', '0%', '98%']],
  ['one far under a percent', { orchestrator: 99.9, outside: .1 }, ['100%', '<1%']],
  ['five alike', { orchestrator: 1, firstRound: 1, furtherRounds: 1, stopped: 1, outside: 1 }, ['20%', '20%', '20%', '20%', '20%']],
] as const) test(`the shares add up to 100, and one that comes to none says so: ${name}`, () => {
  expect(sharesOf(drawn(moneyWith(parts)).markup)).toEqual(shares.map(s => (s === '0%' ? '<1%' : s)))
  expect(shares.reduce((sum, s) => sum + (Number.parseInt(s) || 0), 0)).toBe(100)
})

for (const lang of ['en', 'it'] as const) test(`${lang}: with no ledger one line says the orchestrator's cost is not known, whole at every width`, () => {
  for (const W of WIDTHS) {
    const { markup, alt } = drawn(moneyWith({ firstRound: 3 }, [], false), W, WORDS[lang])
    expect(textsOf(markup)).toContain(WORDS[lang].leadUnknown)
    expect(troubles(markup, W)).toEqual([])
    expect(alt).toContain(WORDS[lang].leadUnknown)
  }
  expect(textsOf(drawn(FLOW, 430, WORDS[lang]).markup)).not.toContain(WORDS[lang].leadUnknown)
})

for (const lang of ['en', 'it'] as const) test(`${lang}: the parts are named in full from 340 px up, and at 240 the longest name gives way to its cost`, () => {
  const { lead, firstRound, furtherRounds, stoppedEarly, outside } = WORDS[lang]
  for (const W of WIDTHS.filter(width => width >= 340)) expect(textsOf(drawn(FLOW, W, WORDS[lang]).markup)).toEqual(expect.arrayContaining([lead, firstRound, furtherRounds, stoppedEarly, outside]))
  const narrow = textsOf(drawn(FLOW, 240, WORDS[lang]).markup)
  expect(narrow).toEqual(expect.arrayContaining([lead, firstRound, furtherRounds, outside, '$1.30']))
  expect(narrow.find(t => t.endsWith('…') && stoppedEarly.startsWith(t.slice(0, -1)))?.length).toBeGreaterThan(15)
})

const LONG = 'MIGRATE THE WHOLE WAREHOUSE MODEL AND ITS WIDGETS, THEN CHECK THEM ALL AGAIN AND AGAIN'
const CASES: Record<string, { money: Money; total: string; figures: string[] }> = {
  'the usual': { money: FLOW, total: '$40.6', figures: ['$40.6', '$18.2', '$9.00'] },
  'a dear one': { money: moneyWith({ orchestrator: 1888.8, firstRound: 24_444.4, furtherRounds: .01, stopped: 100, outside: .01 },
    [taskWith(LONG, { firstRound: 24_000.4, furtherRounds: .01, stopped: .01 }), taskWith('Orders', { firstRound: .01, furtherRounds: .01, stopped: .01 })]), total: '$26433.2', figures: ['$26433.2', '$24444.4', '$24000.4', '$0.03'] },
}
for (const lang of ['en', 'it'] as const) for (const W of WIDTHS) for (const [name, { money, total, figures }] of Object.entries(CASES)) {
  test(`${lang} at ${W} px, ${name}: figures whole, names cut, nothing over anything or out`, () => {
    const { markup, bottom } = drawn(money, W, WORDS[lang], total)
    expect(troubles(markup, W)).toEqual([])
    expect(textsOf(markup)).toEqual(expect.arrayContaining(figures))
    expect(Math.max(...labelsOf(markup).map(l => l.y))).toBe(bottom)
    const costs = labelsOf(markup).filter(l => l.text.startsWith('$'))
    for (const line of [...barsOf(markup, 14), ...barsOf(markup, 10)]) {
      line.forEach((piece, i) => {
        expect(piece.r - piece.x).toBeGreaterThanOrEqual(1.9)
        if (i) expect(piece.x).toBeGreaterThan(line[i - 1]!.r)
      })
      expect(line.at(-1)!.r).toBeLessThanOrEqual(W - 16)
    }
    const taskCosts = costs.slice(-Math.min(4, money.tasks.length))
    expect(Math.max(...barsOf(markup, 10).flat().map(p => p.r))).toBeLessThan(Math.min(...taskCosts.map(l => l.x)))
  })
}

test('the alternative text gives the total and the parts, and a title cannot open a tag', () => {
  expect(drawn(FLOW).alt).toBe('Where the money went $40.6: Orchestrator $18.2 (45%), Tasks, first round $14.6 (36%), Further rounds $6.10 (15%), Stopped before the end $1.30 (3%), Outside the plan $0.40 (1%)')
  const { markup } = drawn(moneyWith({ firstRound: 1 }, [taskWith('"><script>&', { firstRound: 1 })]))
  expect(markup).not.toContain('<script>')
  expect(markup).toContain('&lt;script&gt;')
})
