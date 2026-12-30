import { expect, test } from 'claude-code/testing'

import type { PlanRates } from '../types'
import { CIRCUIT_WORDS, labelsOf, textsOf, troubles, WIDTHS } from './drawings.fixture'
import type { Money, TaskMoney } from './money'
import { MONEY_WORDS, moneySection } from './money-section'

const WORDS = { en: { ...CIRCUIT_WORDS.en, ...MONEY_WORDS.en }, it: { ...CIRCUIT_WORDS.it, ...MONEY_WORDS.it } }
const NOTHING = { orchestrator: 0, firstRound: 0, furtherRounds: 0, stopped: 0, outside: 0 }
const moneyWith = (parts: Partial<Money['parts']>, tasks: TaskMoney[] = [], isOrchestratorKnown = true): Money => ({ parts: { ...NOTHING, ...parts }, families: { claude: 0, codex: 0 }, tasks, isOrchestratorKnown })
const taskWith = (title: string, over: Partial<TaskMoney> = {}): TaskMoney => ({ title, families: { claude: 0, codex: 0 }, firstRound: 0, furtherRounds: 0, stopped: 0, ...over })
const FLOW = moneyWith({ orchestrator: 18.2, firstRound: 14.6, furtherRounds: 6.1, stopped: 1.3, outside: .4 }, [
  taskWith('Double lines in the load', { firstRound: 4.1, furtherRounds: 4.9 }), taskWith('Export the movements', { firstRound: 5.2, stopped: 1.3 }), taskWith('Orders', { firstRound: 3.1, furtherRounds: 1.2 }),
  taskWith('Month totals', { firstRound: 2.2 }), taskWith('Labels', { firstRound: 1.1 }),
])

const drawn = (money: Money, W = 430, words = WORDS.en, total = '$40.6', rates?: PlanRates) => {
  const section = moneySection(money, total, W, 0, words, rates)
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

// ---------------------------------------------------------------------------
// What the dollars took of the plans.

const RATES: PlanRates = { claude: { fiveHour: .4, week: .04 }, codex: { fiveHour: 13, week: 2 } }
/** Claude's $38.2 and Codex's $2.40; the last task is a relay's, paid from both. */
const PAID: Money = { ...FLOW, families: { claude: 38.2, codex: 2.4 }, tasks: [
  taskWith('Double lines in the load', { firstRound: 4.1, furtherRounds: 4.9, families: { claude: 9, codex: 0 } }), taskWith('Export the movements', { firstRound: 5.2, families: { claude: 5.2, codex: 0 } }),
  taskWith('Orders', { firstRound: 3.1, furtherRounds: 1.2, families: { claude: 4.3, codex: 0 } }), taskWith('Month totals', { firstRound: 2.5, families: { claude: .1, codex: 2.4 } })] }
const shared = (money = PAID, rates: PlanRates = RATES, W = 430, words = WORDS.en) => drawn(money, W, words, '$40.6', rates)

for (const [lang, families, list] of [
  ['en', ['Claude', '5h 15% · week 1.5%', 'Codex', '5h 31% · week 5%'], ['The costliest tasks', '% of the 5 hours']],
  ['it', ['Claude', '5 ore 15% · settimana 1.5%', 'Codex', '5 ore 31% · settimana 5%'], ['I compiti più costosi', '% delle 5 ore']],
] as const) test(`${lang}: each family's shares are under the title, and each task's beside its cost`, () => {
  const texts = textsOf(shared(PAID, RATES, 430, WORDS[lang]).markup)
  expect(texts.slice(2, 6)).toEqual([...families])
  // The relay took 31% of Codex's 5 hours and next to nothing of Claude's.
  expect(texts.slice(texts.indexOf(list[0]))).toEqual([...list, 'Double lines in the load', '$9.00 · 4%', 'Export the movements', '$5.20 · 2%', 'Orders', '$4.30 · 1.7%', 'Month totals', '$2.50 · 31%'])
})

test('with no rate the section is the one of the dollars alone, with no room left empty', () => {
  const alone = drawn(PAID)
  expect(shared(PAID, {})).toEqual(alone)
  expect(textsOf(alone.markup).filter(t => /5h|5 hours|week|Claude|Codex/.test(t))).toEqual([])
  expect(shared().bottom - alone.bottom).toBe(40)
})

test('the parts keep their dollars and their share of the total', () => {
  const partsIn = (markup: string) => textsOf(markup).slice(textsOf(markup).indexOf('Orchestrator'), textsOf(markup).indexOf('The costliest tasks'))
  expect(partsIn(shared().markup)).toEqual(partsIn(drawn(PAID).markup))
})

test('a family with no rate, or no cost, has no line', () => {
  const linesOf = (money: Money, rates: PlanRates) => textsOf(shared(money, rates).markup).slice(2, 4)
  expect(linesOf(PAID, { codex: RATES.codex! })).toEqual(['Codex', '5h 31% · week 5%'])
  expect(textsOf(shared(PAID, { codex: RATES.codex! }).markup)).not.toContain('Claude')
  expect(textsOf(shared({ ...PAID, families: { claude: 38.2, codex: 0 } }).markup)).not.toContain('Codex')
})

test('a window with no rate is left out of its line', () => {
  expect(textsOf(shared(PAID, { claude: { fiveHour: .4 }, codex: { week: 2 } }).markup).slice(2, 6)).toEqual(['Claude', '5h 15%', 'Codex', 'week 5%'])
})

test('over the whole 5 hours a family has the week alone, and a task the week in its figure', () => {
  const dear: Money = { ...PAID, families: { claude: 300, codex: 9.4 }, tasks: [taskWith('Orders', { firstRound: 9.5, families: { claude: .1, codex: 9.4 } })] }
  const texts = textsOf(shared(dear).markup)
  expect(texts.slice(2, 6)).toEqual(['Claude', 'week 12%', 'Codex', 'week 19%'])
  expect(texts.slice(-2)).toEqual(['Orders', '$9.50 · 19% week'])
  // No figure of the list is of the 5 hours.
  expect(texts).not.toContain('% of the 5 hours')
  expect(textsOf(shared(dear, RATES, 430, WORDS.it).markup).at(-1)).toBe('$9.50 · 19% sett.')
})

test('a task whose share is not known shows its dollars alone, beside others that have one', () => {
  const texts = textsOf(shared(PAID, { claude: RATES.claude! }).markup)
  expect(texts).toContain('$9.00 · 4%')
  expect(texts.at(-1)).toBe('$2.50')
})

for (const lang of ['en', 'it'] as const) for (const W of WIDTHS) test(`${lang} at ${W} px: with the shares nothing is over anything or out, and titles and bars keep a width`, () => {
  const long = { ...PAID, tasks: PAID.tasks.map(task => ({ ...task, title: LONG })) }
  const weekly = { ...long, families: { claude: 3000, codex: 94 }, tasks: [taskWith(LONG, { firstRound: 9.5, families: { claude: .1, codex: 9.4 } })] }
  for (const money of [long, weekly]) {
    const { markup } = shared(money, RATES, W, WORDS[lang])
    expect(troubles(markup, W)).toEqual([])
    const bars = barsOf(markup, 10).flat()
    const titles = labelsOf(markup).filter(l => l.text.startsWith('MIG'))
    expect(titles).toHaveLength(money.tasks.length)
    for (const title of titles) {
      expect(title.r - title.x).toBeGreaterThan(45)
      expect(title.r).toBeLessThan(Math.min(...bars.map(b => b.x)))
    }
    expect(Math.max(...bars.map(b => b.r)) - Math.min(...bars.map(b => b.x))).toBeGreaterThan(25)
    expect(labelsOf(markup).some(l => /^\$\d.* · \d/.test(l.text))).toBe(true)
  }
})

test('where titles and bars would keep no width, the tasks stay with the dollars alone', () => {
  const dear = { ...PAID, tasks: [taskWith('Orders', { firstRound: 24_000, families: { claude: 24_000, codex: 0 } })] }
  const { markup, alt } = shared(dear, RATES, 240, WORDS.it)
  expect(textsOf(markup).slice(-3)).toEqual(['I compiti più costosi', 'Orders', '$24000.0'])
  expect(alt).not.toContain('Orders')
  expect(textsOf(shared(dear, RATES, 430, WORDS.it).markup).at(-1)).toBe('$24000.0 · 960% sett.')
})

test('the alternative text says the shares that are drawn, each with its family', () => {
  const alone = drawn(PAID).alt
  expect(shared().alt).toBe(`${alone} · Claude 5h 15%, week 1.5% · Codex 5h 31%, week 5% · The costliest tasks: Double lines in the load $9.00 (Claude 5h 4%), Export the movements $5.20 (Claude 5h 2%), Orders $4.30 (Claude 5h 1.7%), Month totals $2.50 (Codex 5h 31%)`)
})
