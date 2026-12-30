import { expect, test } from 'claude-code/testing'

import { costWithPercent, costWithShare, greatestShare, namedShare, planShare, planShares, saidWithShare, SHARE_WORDS, sharesInOneWindow, windowLabels } from './plan-share'
import { fmtShare } from './text'

for (const [percent, said] of [
  [0, '<0.1%'], [0.099, '<0.1%'], [0.1, '0.1%'], [0.94, '0.9%'], [0.96, '1%'], [1, '1%'], [1.34, '1.3%'], [1.94, '1.9%'], [1.99, '2%'],
  [2, '2%'], [2.4, '2%'], [2.6, '3%'], [14.9, '15%'], [99.6, '100%'], [250, '250%'],
] as const) test(`${percent} percent of a plan is written ${said}`, () => {
  expect(fmtShare(percent)).toBe(said)
})

test('each window whose rate is known has its share, the dollars times the rate', () => {
  expect(planShares(10, { fiveHour: 0.5, week: 0.05 })).toEqual([{ window: 'fiveHour', percent: 5 }, { window: 'week', percent: 0.5 }])
  expect(planShares(10, { week: 0.05 })).toEqual([{ window: 'week', percent: 0.5 }])
  expect(planShares(10, {})).toEqual([])
  expect(planShares(10, undefined)).toEqual([])
})

test('a cost too small to be written has no share', () => {
  expect(planShares(0.004, { fiveHour: 13, week: 2 })).toEqual([])
  expect(planShare(0.004, { fiveHour: 13, week: 2 })).toBeUndefined()
})

test('the whole of the 5 hours is still said of them, and what is over it of the week alone', () => {
  const rates = { fiveHour: 10, week: 2 }
  expect(planShare(10, rates)).toEqual({ window: 'fiveHour', percent: 100 })
  expect(planShare(10.5, rates)).toEqual({ window: 'week', percent: 21 })
  expect(planShares(10.5, rates)).toEqual([{ window: 'week', percent: 21 }])
})

test('over the 5 hours with the week unknown, nothing is said', () => {
  expect(planShare(11, { fiveHour: 10 })).toBeUndefined()
})

test("the share beside a cost is of the 5 hours: the week's rate alone gives none", () => {
  expect(planShare(10, { week: 2 })).toBeUndefined()
  expect(planShare(undefined, { fiveHour: 10 })).toBeUndefined()
})

const RATES = { claude: { fiveHour: 0.4, week: 0.04 }, codex: { fiveHour: 13, week: 2 } }

test('costs drawn together are all shares of the 5 hours while none is over the whole of them, and of the week once one is', () => {
  const together = (claude: number | undefined, codex: number | undefined) =>
    sharesInOneWindow([{ usd: claude, rates: RATES.claude }, { usd: codex, rates: RATES.codex }])
  expect(together(250, 1)).toEqual([{ window: 'fiveHour', percent: 100 }, { window: 'fiveHour', percent: 13 }])
  expect(together(300, 1)).toEqual([{ window: 'week', percent: 12 }, { window: 'week', percent: 2 }])
  expect(together(300, undefined)).toEqual([{ window: 'week', percent: 12 }, undefined])
})

test('a cost whose rate for the window of the others is unknown has no share', () => {
  const together = (claude: number, codex: number) =>
    sharesInOneWindow([{ usd: claude, rates: { week: 0.04 } }, { usd: codex, rates: RATES.codex }])
  expect(together(50, 1)).toEqual([undefined, { window: 'fiveHour', percent: 13 }])
  expect(together(50, 10)).toEqual([{ window: 'week', percent: 2 }, { window: 'week', percent: 20 }])
  expect(sharesInOneWindow([{ usd: 5, rates: RATES.claude }, { usd: 10, rates: { fiveHour: 13 } }])).toEqual([{ window: 'week', percent: 0.2 }, undefined])
  expect(sharesInOneWindow([{ usd: 5, rates: undefined }, { usd: 0.004, rates: RATES.codex }])).toEqual([undefined, undefined])
})

test("of a task paid from both plans the greater share counts, never their sum", () => {
  expect(greatestShare({ claude: 5, codex: 2 }, RATES)).toEqual({ family: 'codex', window: 'fiveHour', percent: 26 })
  expect(greatestShare({ claude: 50, codex: 1 }, RATES)).toEqual({ family: 'claude', window: 'fiveHour', percent: 20 })
})

test('the greater share is told by the 5 hours also where it is then said of the week', () => {
  expect(greatestShare({ claude: 200, codex: 10 }, RATES)).toEqual({ family: 'codex', window: 'week', percent: 20 })
})

test('with the rate of one of its plans unknown, which share is the greater is not known either', () => {
  expect(greatestShare({ claude: 0.1, codex: 2 }, { claude: RATES.claude })).toBeUndefined()
  expect(greatestShare({ claude: 0.1, codex: 2 }, { codex: RATES.codex })).toBeUndefined()
})

test('a plan that gave nothing worth writing is not asked for its rate', () => {
  expect(greatestShare({ claude: 5, codex: 0 }, { claude: RATES.claude })).toEqual({ family: 'claude', window: 'fiveHour', percent: 2 })
  expect(greatestShare({ claude: 0, codex: 0 }, RATES)).toBeUndefined()
})

const HOURS = { window: 'fiveHour', percent: 15 } as const
const WEEK = { window: 'week', percent: 4.9 } as const
for (const [lang, said] of Object.entries({
  en: ['$148 · 5% week', '5h 15%', 'week 5%', '$148 (Codex week 5%)'], it: ['$148 · 5% sett.', '5 ore 15%', 'settimana 5%', '$148 (Codex settimana 5%)'],
})) test(`${lang}: a share that stands alone is said with its window, and the figure of a list names the week alone`, () => {
  const words = SHARE_WORDS[lang === 'it' ? 'it' : 'en']
  expect(costWithShare('$38.2', HOURS, words)).toBe('$38.2 · 15%')
  expect(costWithShare('$38.2', undefined, words)).toBe('$38.2')
  expect([costWithShare('$148', WEEK, words), namedShare(HOURS, words), namedShare(WEEK, words), saidWithShare('$148', { ...WEEK, family: 'codex' }, words)]).toEqual(said)
})

test('a figure under a label that names its window is bare, whatever the window', () => {
  expect([costWithPercent('$38.2', HOURS), costWithPercent('$148', WEEK), costWithPercent('$148', undefined)]).toEqual(['$38.2 · 15%', '$148 · 5%', '$148'])
})

test('a label names its window, the week also by its short word', () => {
  expect([windowLabels('Cost', 'fiveHour', SHARE_WORDS.en), windowLabels('Cost', 'week', SHARE_WORDS.en)]).toEqual([['Cost · 5h'], ['Cost · week']])
  expect([windowLabels('Costo', 'fiveHour', SHARE_WORDS.it), windowLabels('Costo', 'week', SHARE_WORDS.it)]).toEqual([['Costo · 5 ore'], ['Costo · settimana', 'Costo · sett.']])
})
