import { expect, test } from 'claude-code/testing'

import { CARD_WORDS, mergedTrail, stretchesOf, workerCard } from './card'
import type { CardInput, CardLook } from './card'
import type { CircuitRun } from './circuit'
import { AT, CIRCUIT_WORDS, dashedOf, done, face, isNear, labelsOf, longPlan, MIN, PLAIN, run, strangers, task, textsOf, trail, troubles, WIDTHS } from './drawings.fixture'
import { figureCss, figureSvg } from './register'
import type { EntryPath } from './phases'
import { SOURCE_LIMIT } from './sketch'
import { DRESSES } from './themes'
import type { Trail } from './trail'

const LOOK: CardLook = { ...PLAIN, words: { ...CIRCUIT_WORDS.en, ...CARD_WORDS.en } }
const LOOKS = { en: LOOK, it: { ...PLAIN, words: { ...CIRCUIT_WORDS.it, ...CARD_WORDS.it } } }

const PLAN = [task('Orders'), task('Stock', [], 'medium'), task('Check', [1], 'heavy'), task('End', [2, 3])]
const FIRST = run('a', 'Orders', { ...done(-15, -5), isLive: false })
const NOW = run('a', 'Check', { ...face('heavy'), count: '1/3', note: 'reading the diff' })
const OTHER = run('b', 'Stock', { startedAt: AT - 9 * MIN })
const WORK = trail({
  spans: [{ kind: 'read', from: AT - 4 * MIN, to: AT - 3 * MIN }, { kind: 'edit', from: AT - 2 * MIN, to: AT - MIN }, { kind: 'cmd', from: AT - MIN }],
  files: [{ path: 'orders/model.ts', reads: 5, edits: 7 }, { path: 'docs/orders.md', reads: 4, edits: 0 }],
  commands: [{ name: 'bun test', outcomes: ['fail', 'ok', 'open'] }],
  last: [{ kind: 'read', what: 'orders/model.ts' }, { kind: 'cmd', what: 'git diff', failed: true }, { kind: 'edit', what: 'orders/rows.ts' }, { kind: 'cmd', what: 'bun test' }],
})
const input = (over: Partial<CardInput> = {}): CardInput => ({ worker: 'a', tasks: PLAN, runs: [FIRST, OTHER, NOW], durations: { careful: [10 * MIN] }, trailOf: r => (r === NOW ? WORK : undefined),
  numbers: { tokens: '182k', cost: '2.10 $', context: '31%' }, ...over })
const sourceOf = (over: Partial<CardInput> = {}, W = 430, look = LOOK, at = AT) => workerCard(input(over), W, look, at)!.source
/** What moves over it, put on the screen `gone` milliseconds after the opening. */
const actorsOf = (over: Partial<CardInput> = {}, gone = 0, look = LOOK, at = AT) => workerCard(input(over), 430, look, at)!.actorsAt(gone).source
/** The card of a worker with one run on Orders. */
const only = (over: Partial<CircuitRun>, more: Partial<CardInput> = {}) => sourceOf({ tasks: PLAN.slice(0, 1), runs: [run('a', 'Orders', over)], trailOf: () => undefined, ...more })

test('the tester’s card keeps its violet visor and lens in every theme', () => {
  const tester = run('a', 'Tester · Orders', { tag: 'tester', color: '#b79bff', figure: 'tester', testOf: 'orders' })
  for (const dress of [null, ...Object.values(DRESSES)]) {
    const look = { ...LOOK, css: figureCss(dress), figure: (name: string, walking: boolean) => figureSvg(name, dress, walking, 1) }
    const card = workerCard(input({ runs: [tester] }), 430, look, AT)!
    const drawing = card.source + card.actorsAt(0).source
    expect(drawing).toContain('class="c-tester run"')
    expect(drawing).toMatch(/fill="#b79bff"/)
    expect(drawing).toMatch(/fill="#7fb4d8"/)
    expect(drawing).toContain('shape-rendering="crispEdges"')
    expect(drawing).not.toContain('r="10" fill="#ffffff"')
  }
})

test('the header says who, on what, on which model, what it is doing and for how long', () => {
  const texts = textsOf(sourceOf())
  for (const said of ['3 · heavy', 'Check', 'Opus 5.6 · high', 'A is running a command', 'for 1 min']) expect(texts).toContain(said)
  expect(textsOf(actorsOf())).toEqual(['A'])
})

test('the screen shows the last five actions, each as what it is, a failed one marked', () => {
  const texts = textsOf(sourceOf())
  for (const line of ['reads orders/model.ts', '✗ $ git diff', 'writes orders/rows.ts', '$ bun test']) expect(texts).toContain(line)
  const many = trail({ last: Array.from({ length: 9 }, (_, i) => ({ kind: 'read' as const, what: `f${i}` })) })
  expect(textsOf(sourceOf({ trailOf: () => many })).filter(t => /^reads f/.test(t))).toEqual([4, 5, 6, 7, 8].map(i => `reads f${i}`))
})

const MARK_LEGEND = {
  en: ['red tests, how many', 'error: failed to start or halted'],
  it: ['test rossi, quanti', 'errore: non partito o interrotto'],
} as const

test('a command row has the mock’s orange rings and caps their number labels at 9+', () => {
  const did = trail({ commands: [{ name: 'bun test', outcomes: [3, 12] }] })
  const source = sourceOf({ trailOf: () => did })
  expect(source.match(/r="6" fill="none" stroke="#ff9f5a" stroke-width="1.500"/g)).toHaveLength(3)
  expect(labelsOf(source).filter(l => l.fill === '#ff9f5a').map(l => l.text)).toEqual(['3', '9+', 'n'])
})

for (const [lang, singular, plural] of [['en', '1 red test', '12 red tests'], ['it', '1 test rosso', '12 test rossi']] as const) {
  for (const W of WIDTHS) {
    test(`${lang} at ${W} px: screen commands leave room for their entire red count`, () => {
      const did = trail({ last: [{ kind: 'cmd', what: 'bun test', red: 1 }, { kind: 'cmd', what: 'npm run ' + 'long-script-name'.repeat(10), red: 12 }] })
      const source = sourceOf({ trailOf: () => did }, W, LOOKS[lang])
      const orange = labelsOf(source).filter(l => l.fill === '#ff9f5a')
      expect(orange.map(l => l.text.split(' · ').at(-1))).toEqual([singular, plural])
      expect(orange[0]?.text).toBe(`$ bun test · ${singular}`)
      expect(orange[1]?.text).toContain('…')
      expect(troubles(source, W)).toEqual([])
    })

    test(`${lang} at ${W} px: the command legend fits by wrapping when needed`, () => {
      const did = trail({ commands: [{ name: 'bun test', outcomes: [3, 'fail'] }] })
      const source = sourceOf({ trailOf: () => did }, W, LOOKS[lang])
      const legend = labelsOf(source).filter(l => MARK_LEGEND[lang].some(word => l.text === word))
      expect(legend.map(l => l.text)).toEqual([...MARK_LEGEND[lang]])
      const [red, error] = legend
      expect(red?.y === error?.y).toBe(W > 240)
      expect(legend.every(l => l.r <= W - 16)).toBe(true)
      expect(troubles(source, W)).toEqual([])
    })
  }
}

test('the command legend describes only marks that are visible after cropping the row', () => {
  const did = trail({ commands: [{ name: 'bun test', outcomes: [3, ...Array<'ok'>(10).fill('ok'), 'fail'] }] })
  const source = sourceOf({ trailOf: () => did }, 240)
  expect(textsOf(source).filter(t => MARK_LEGEND.en.some(word => t === word))).toEqual([MARK_LEGEND.en[1]])
})

test('steps, numbers and links are said, and what is missing is left out', () => {
  const texts = textsOf(sourceOf())
  for (const said of ['1/3 · reading the diff', 'Time', '4 min', '182k', '2.10 $', '31%', 'Uses the work of', '1 · Orders', 'Is needed by', '4 · End']) expect(texts).toContain(said)
  const bare = textsOf(only({}, { numbers: {} }))
  for (const title of ['Steps', 'Tokens', 'Cost', 'Context', 'Links', 'What it worked on']) expect(bare).not.toContain(title)
  for (const title of ['Time', 'Timeline', 'Messages']) expect(bare).toContain(title)
})

const NUMBERS = { tokens: '182k', cost: '$5.20', context: '31%' }
const FIVE_HOURS = { family: 'claude', window: 'fiveHour', percent: 2.1 } as const
const cardWith = (share: CardInput['share'], W = 430, look = LOOK, cost = NUMBERS.cost) => workerCard(input({ numbers: { ...NUMBERS, cost }, ...(share ? { share } : {}) }), W, look, AT)!

for (const [lang, label] of [['en', 'Cost · 5h'], ['it', 'Costo · 5 ore']] as const) test(`${lang}: the cost has its share of the 5 hours, which its label names, at 430 and at 240`, () => {
  for (const W of [430, 240]) {
    const { source } = cardWith(FIVE_HOURS, W, LOOKS[lang])
    expect(textsOf(source)).toEqual(expect.arrayContaining([label, '$5.20 · 2%']))
    expect(troubles(source, W)).toEqual([])
  }
})

const WEEK = { family: 'codex', window: 'week', percent: 21 } as const
for (const [lang, W, label] of [['en', 430, 'Cost · week'], ['en', 240, 'Cost · week'], ['it', 900, 'Costo · settimana'], ['it', 430, 'Costo · sett.'], ['it', 240, 'Costo · sett.']] as const)
  test(`${lang}: a share of the week is a bare figure under a label that names the week, in the word that fits at ${W}`, () => {
    const { source } = cardWith(WEEK, W, LOOKS[lang], '$9.40')
    expect(textsOf(source)).toEqual(expect.arrayContaining([label, '$9.40 · 21%']))
    expect(troubles(source, W)).toEqual([])
  })

for (const [name, share, W, lang, cost] of [
  ['the label', FIVE_HOURS, 340, 'it', '$5.20'],
  ['the figure', { family: 'claude', window: 'week', percent: 21 }, 430, 'it', '$114800.0'],
] as const) test(`with no room for ${name} the card is the one with the dollars alone`, () => {
  const [shared, alone] = [cardWith(share, W, LOOKS[lang], cost), cardWith(undefined, W, LOOKS[lang], cost)]
  expect([shared.source, shared.alt]).toEqual([alone.source, alone.alt])
})

test('the alternative text of the card says the cost and the plan its share is of, where they are drawn', () => {
  expect(cardWith({ ...FIVE_HOURS, family: 'codex' }).alt).toBe(`${cardWith(undefined).alt} · Cost $5.20 (Codex 5h 2%)`)
})

const stepAt = (minutesAgo: number) => AT - minutesAgo * MIN
const STEP_ROWS = [
  { index: 0, name: 'Read the orders', startedAt: stepAt(8), endedAt: stepAt(5) },
  { index: 2, name: 'Check the totals', startedAt: stepAt(2), note: 'comparing the export' },
]
const stepsCard = (over: Partial<CircuitRun>, W = 430, look = LOOK) =>
  sourceOf({ runs: [run('a', 'Orders', { startedAt: stepAt(10), count: '2/5', stepLog: STEP_ROWS, ...over })], trailOf: () => undefined }, W, look)
const stepLabels = (source: string) => {
  const texts = textsOf(source)
  return texts.slice(texts.findIndex(t => t === 'Steps' || t === 'Passi'), texts.indexOf('Time') < 0 ? texts.indexOf('Tempo') : texts.indexOf('Time'))
}

test('the steps show the closed, unnamed and current rows, and what is still ahead', () => {
  const source = stepsCard({ stepSkipped: 1 })
  expect(stepLabels(source)).toEqual([
    'Steps', '2 of 5', 'Read the orders', '3 min', 'Step 2', 'Check the totals', 'for 2 min', 'now: comparing the export', '1 more step', '1 step skipped',
  ])
  expect(source).toMatch(/<circle cx="23"[^>]*fill="#3aa97c"\/><path[^>]+l2\.2/)
  expect(source).toMatch(/<path d="M23 \d+V\d+" stroke="#3aa97c"[^>]*\/><path d="M23 \d+V\d+"[^>]*stroke-dasharray="3 3"/)
  expect(source).toContain('<circle class="wc-now" cx="23"')
})

test('a run that only ever reported its last step keeps the bar', () => {
  expect(stepsCard({ count: '5/5', stepLog: [] })).toBe(stepsCard({ count: '5/5', stepLog: undefined }))
})

test('one step left is said in the singular', () => {
  expect(stepLabels(stepsCard({ count: '2/4' })).at(-1)).toBe('1 more step')
})

test('a waiting step keeps its place and uses the Italian singular for one step left', () => {
  const source = stepsCard({ state: 'waiting', count: '2/4', stepSkipped: 1, stepLog: [{ index: 2, name: 'Prova', startedAt: stepAt(2), note: 'Prova' }] }, 340, LOOKS.it)
  expect(stepLabels(source)).toEqual(['Passi', '2 di 4', 'Passo 1', 'Passo 2', 'Prova', 'da 2 min', '1 passo saltato'])
})

test('a failed run marks the interrupted step and freezes its time at the stop', () => {
  const source = stepsCard({ state: 'failed', endedAt: stepAt(1) })
  expect(stepLabels(source)).toEqual(['Steps', '2 of 5', 'Read the orders', '3 min', 'Step 2', 'Check the totals', '1 min', '2 steps not done'])
  expect(source).toMatch(/<circle cx="23"[^>]*fill="#ff7d72"\/><path[^>]+[mM][^>]+[mM]/)
  expect(source).not.toContain('<circle class="wc-now" cx="23"')
})

test('steps left undone get one row with no tick, on a delivered run too', () => {
  const source = stepsCard({ state: 'done', endedAt: stepAt(1), count: '1/4', stepSkipped: 3, stepLog: STEP_ROWS.slice(0, 1) })
  expect(stepLabels(source)).toEqual(['Steps', '1 of 4', 'Read the orders', '3 min', '3 steps skipped'])
  expect(source.match(/<circle cx="23"[^>]*fill="#3aa97c"/g)).toHaveLength(1)
})

test('delivery closes the last step even when the worker left its count open', () => {
  const source = stepsCard({ state: 'done', endedAt: stepAt(1), count: '2/4' }, 430, LOOKS.it)
  expect(stepLabels(source)).toEqual(['Passi', '2 di 4', 'Read the orders', '3 min', 'Passo 2', 'Check the totals', '1 min', '1 passo non fatto'])
  expect(source.match(/<circle cx="23"[^>]*fill="#3aa97c"/g)).toHaveLength(3)
  expect(source).not.toMatch(/<circle cx="23"[^>]*fill="#ff7d72"/)
})

test('eight closed steps stay visible and the ninth folds the oldest into one timed row', () => {
  const stepLog = Array.from({ length: 9 }, (_, index) => ({ index, name: `Check ${index + 1}`, startedAt: stepAt(10 - index), endedAt: stepAt(9 - index) }))
  expect(stepLabels(stepsCard({ count: '8/8', stepLog: stepLog.slice(0, 8) }))).toContain('Check 1')
  const folded = stepLabels(stepsCard({ count: '9/9', stepLog }))
  expect(folded.slice(2, 6)).toEqual(['2 steps before', '2 min', 'Check 3', '1 min'])
  expect(folded.slice(-2)).toEqual(['Check 9', '1 min'])
  expect(folded).not.toContain('Check 2')
  expect(stepLabels(stepsCard({ count: '9/9', stepLog: stepLog.slice(1) })).slice(2, 4)).toEqual(['2 steps before', 'Check 3'])
})

test('step names and notes escape SVG markup', () => {
  const source = stepsCard({ count: '0/1', stepLog: [{ index: 0, name: 'Read <a> & "b"', note: 'Open <b> & "c"', startedAt: stepAt(2) }] })
  expect(source).toContain('Read &lt;a&gt; &amp; &quot;b&quot;')
  expect(source).toContain('now: Open &lt;b&gt; &amp; &quot;c&quot;')
})

for (const lang of ['en', 'it'] as const) for (const W of WIDTHS) test(`${lang} at ${W} px: forty long steps fit the card and the source limit`, () => {
  const name = 'Check all ' + 'W'.repeat(110)
  const stepLog = Array.from({ length: 40 }, (_, index) => ({ index, name, startedAt: stepAt(40 - index),
    ...(index < 39 ? { endedAt: stepAt(39 - index) } : { note: 'Looking again ' + 'W'.repeat(106) }) }))
  const source = stepsCard({ count: '39/41', startedAt: stepAt(40), stepLog }, W, LOOKS[lang])
  const labels = stepLabels(source)
  expect(labels).toContain(lang === 'en' ? '32 steps before' : '32 passi prima')
  expect(labels.some(t => t.startsWith('Check all') && t.endsWith('…'))).toBe(true)
  expect(labels.some(t => t.includes('Looking again') && t.endsWith('…'))).toBe(true)
  expect(labels).toContain(lang === 'en' ? 'for 1 min' : 'da 1 min')
  expect(troubles(source, W)).toEqual([])
  expect(source.length).toBeLessThanOrEqual(SOURCE_LIMIT)
})

test('a run is cut in what it did, with thinking in the gaps of three seconds or more', () => {
  const second = (n: number) => NOW.startedAt + n * 1000
  const did = trail({ spans: [{ kind: 'read', from: second(1), to: second(10) }, { kind: 'edit', from: second(12), to: second(20) }, { kind: 'cmd', from: second(23), to: second(30) }] })
  const cuts = (r: CircuitRun, t: Trail | undefined, until: number) => stretchesOf(r, t, second(until)).map(s => [s.kind, (s.from - NOW.startedAt) / 1000, (s.to - NOW.startedAt) / 1000])
  expect(cuts(NOW, did, 32)).toEqual([['read', 0, 12], ['edit', 12, 20], ['think', 20, 23], ['cmd', 23, 32]])
  expect(cuts(NOW, did, 40).at(-1)).toEqual(['think', 30, 40])
  expect(cuts({ ...NOW, state: 'done', endedAt: second(25) }, did, 99).at(-1)).toEqual(['cmd', 23, 25])
  expect(cuts(NOW, trail({ spans: [{ kind: 'read', from: second(0), to: second(9) }, { kind: 'cmd', from: second(4) }] }), 20)).toEqual([['read', 0, 9], ['cmd', 9, 20]])
  expect(cuts(NOW, undefined, 20)).toEqual([])
})

test('the timeline has a lane per task of the worker, its estimate, and the task that waits for it', () => {
  const source = sourceOf()
  const texts = textsOf(source)
  const labels = labelsOf(source)
  const files = labels.find(l => l.text === LOOK.words.files)?.y ?? 0
  const lanes = labels.filter(l => l.x > 30 && l.x < 34 && l.y > 330 && l.y < files).map(l => l.text)
  expect(lanes).toEqual(['Orders', 'Check', 'after this: End'])
  expect(texts).toContain('also waits for 2')
  // Check ends at +6; End starts five minutes after and takes ten.
  expect(texts).toContain('ends ~08:06 · in 6 min')
  expect(texts).toContain('ends ~08:21')
  expect(texts).not.toContain('08:21 estimate')
  expect(texts).toContain('07:45')
  const [rest, next] = dashedOf(source)
  expect(isNear(next!.x - rest!.x - rest!.w, rest!.w * 5 / 6)).toBe(true)
  expect(isNear(next!.w, rest!.w * 10 / 6)).toBe(true)
})

// From this width on the title of the late task and all that is said of its end fit in one line.
const LATE_FITS = { en: 430, it: 900 }
for (const lang of ['en', 'it'] as const) for (const W of WIDTHS) test(`${lang} at ${W} px: each card lane has its own whole end`, () => {
  const tasks = [task('Count all warehouse orders'), task('Export all warehouse orders', [1, 3]), task('Repair all warehouse orders'), task('Publish all warehouse orders', [3])]
  const runs = [run('a', 'Count all warehouse orders'), run('b', 'Repair all warehouse orders', { startedAt: AT - 20 * MIN })]
  const onTime = sourceOf({ tasks, runs, worker: 'a', trailOf: () => undefined }, W, LOOKS[lang])
  const overdue = sourceOf({ tasks, runs, worker: 'b', trailOf: () => undefined }, W, LOOKS[lang])
  const [end, lateEnd, next, late] = lang === 'it' ? ['fine ~08:06 · tra 6 min', 'fine ~08:10 · tra 10 min', 'fine ~08:25', 'più lungo del solito · ']
    : ['ends ~08:06 · in 6 min', 'ends ~08:10 · in 10 min', 'ends ~08:25', 'longer than usual · ']

  expect(textsOf(onTime).filter(t => t.includes('~'))).toEqual([end, next])
  // Half of its 20 minutes again; that it is late is said where its title keeps its room.
  expect(textsOf(overdue).filter(t => t.includes('~'))).toEqual([W < LATE_FITS[lang] ? lateEnd : `${late}${lateEnd}`, next, next])
  expect(dashedOf(overdue)).toHaveLength(3)
  expect([...troubles(onTime, W), ...troubles(overdue, W)]).toEqual([])
  expect(Math.max(onTime.length, overdue.length)).toBeLessThanOrEqual(SOURCE_LIMIT)
})

test('every kind of the timeline is named, at any width', () => {
  for (const W of WIDTHS) for (const look of Object.values(LOOKS)) {
    const texts = textsOf(sourceOf({}, W, look))
    for (const kind of Object.values(look.words.kinds)) expect(texts).toContain(kind)
  }
})

const present = (source: string) => [...(/class="wc-present" d="([^"]*)"/.exec(source)?.[1] ?? '').matchAll(/M([\d.]+) ([\d.]+)v(\d+)/g)].map(([, x, y, h]) => ({ x: Number(x), top: Number(y), bottom: Number(y) + Number(h) }))

test('the now line crosses each bar and no title', () => {
  for (const W of WIDTHS) {
    const source = sourceOf({}, W)
    expect(present(source)).toHaveLength(3)
    const crossed = labelsOf(source).filter(l => l.text !== 'now' && present(source).some(p => l.x < p.x && l.r > p.x && l.top < p.bottom && l.bottom > p.top))
    expect(crossed).toEqual([])
  }
})

test('letters stand at the start of each run and at its end', () => {
  const xs = [...sourceOf().matchAll(/<g transform="translate\(([\d.]+),[\d.]+\)"><rect x="0" y="0" width="13" height="10" fill="(#\w+)"/g)].map(([, x, fill]) => [Number(x), fill])
  // 15 minutes behind and 21 ahead over 398 px.
  const x = (minute: number) => 16 + (minute + 15) / 36 * 398
  expect(xs.map(([, fill]) => fill)).toEqual(['#f2f4f8', '#4fd69c', '#f2f4f8'])
  for (const [i, minute] of [-15, -5, -4].entries()) expect(isNear(xs[i]![0] as number, x(minute))).toBe(true)
})

test('rounds of one task share a lane, and a failed one is estimated again after now', () => {
  const source = sourceOf({ tasks: PLAN.slice(0, 1), runs: [run('a', 'Orders', { ...done(-15, -9), isLive: false }), run('a', 'Orders', { ...done(-6, -2), state: 'failed', round: 2 })], trailOf: () => undefined })
  expect(textsOf(source).filter(t => t === 'Orders')).toHaveLength(2)
  // It starts in five minutes and takes ten.
  const [again] = dashedOf(source)
  expect(isNear(again!.x - present(source)[0]!.x, again!.w / 2)).toBe(true)
})

test('a worker that runs with nobody waiting for it is free after', () => {
  expect(textsOf(only({}))).toContain('Then it is free to take another task')
  expect(textsOf(sourceOf())).not.toContain('Then it is free to take another task')
})

test('a finished worker reads as such: no now, no estimate, and its end as the time it was', () => {
  const texts = textsOf(only({ ...done(-15, -5), count: '3/3' }))
  for (const said of ['A has delivered', '5 min ago', '10 min', '07:45', '07:55']) expect(texts).toContain(said)
  expect(texts).not.toContain('now')
  expect(texts.join(' ')).not.toContain('estimate')
  const still = actorsOf({ tasks: PLAN.slice(0, 1), runs: [FIRST] })
  for (const moving of ['wc-bob"', 'wc-spark"', 'wc-cursor"']) {
    expect(still).not.toContain(moving)
    expect(actorsOf()).toContain(moving)
  }
})

test('a finished worker shows the task it set free, until somebody takes it', () => {
  const tasks = [task('Orders'), task('Export', [1])]
  const mine = run('a', 'Orders', done(-15, -5))
  expect(textsOf(sourceOf({ tasks, runs: [mine] }))).toContain('after this: Export')
  expect(textsOf(sourceOf({ tasks, runs: [mine, run('b', 'Export')] }))).not.toContain('after this: Export')
})

test('a failed worker reads as such, and what waits for it starts once it succeeds', () => {
  const texts = textsOf(sourceOf({ tasks: [task('Orders'), task('Export', [1])], runs: [run('a', 'Orders', { ...done(-4, -1), state: 'failed', note: 'the file is missing' })], trailOf: () => undefined }))
  for (const said of ['A has stopped', '1 min ago', 'after this: Export', 'starts once 1 succeeds', 'A → Orchestrator', 'error: Orders']) expect(texts).toContain(said)
  expect(texts.some(t => t.startsWith('the file is'))).toBe(true)
})

test('a task another worker took over is no longer foreseen on this card', () => {
  const runs = [run('a', 'Orders', { ...done(-9, -5), state: 'failed' }), run('b', 'Orders')]
  expect(dashedOf(sourceOf({ tasks: PLAN.slice(0, 1), runs, trailOf: () => undefined }))).toEqual([])
})

test('a parked worker reads as such', () => {
  expect(textsOf(only({ state: 'waiting' }))).toContain('A in background')
})

test('a worker with no trail says so, one in Codex says where its work is, and both keep their time', () => {
  expect(textsOf(only({})).join(' ')).toContain('No record of what it did')
  const codex = only({ figure: 'codex-sol', tag: 'codex-sol' })
  expect(textsOf(codex).join(' ')).toContain('It works in Codex')
  expect(textsOf(codex)).toContain('A at work')
  expect(textsOf(codex)).toContain('1 · codex-sol')
  expect(textsOf(codex)).not.toContain('reads')
})

test('with no past durations nothing is foreseen: the task after is named, with no bar', () => {
  const source = sourceOf({ durations: {} })
  expect(textsOf(source)).toContain('after this: End')
  expect(dashedOf(source)).toEqual([])
  expect(textsOf(source).join(' ')).not.toContain('estimate')
})

test('files and commands add up over the runs of a worker, the most touched first', () => {
  const both = mergedTrail([
    trail({ files: [{ path: 'a.ts', reads: 1, edits: 0 }, { path: 'b.ts', reads: 2, edits: 0 }], otherFiles: 3, commands: [{ name: 'bun test', outcomes: Array(10).fill('fail') }] }),
    trail({ files: [{ path: 'a.ts', reads: 1, edits: 4 }], commands: [{ name: 'bun test', outcomes: ['ok', 'ok', 'open'] }] })])
  expect(both.files).toEqual([{ path: 'a.ts', reads: 2, edits: 4 }, { path: 'b.ts', reads: 2, edits: 0 }])
  expect(both.otherFiles).toBe(3)
  expect(both.commands).toEqual([{ name: 'bun test', outcomes: [...Array(9).fill('fail'), 'ok', 'ok', 'open'] }])
})

const tilesOf = (source: string) => [...source.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="(40|50)" fill="#\w+" rx="5"/g)].map(([, x, y, w, h]) => ({ x: Number(x), y: Number(y), w: Number(w), h: Number(h) }))

test('a file is as large as the work on it, with its reads and edits', () => {
  const source = sourceOf({ trailOf: r => (r === NOW ? trail({ files: [{ path: 'big.ts', reads: 1, edits: 9 }, { path: 'mid.ts', reads: 4, edits: 1 }, { path: 'tiny.ts', reads: 1, edits: 0 }] }) : undefined) })
  const [big, mid, tiny] = tilesOf(source)
  expect(big!.w * big!.h).toBeGreaterThan(mid!.w * mid!.h)
  expect(mid!.w * mid!.h).toBeGreaterThan(tiny!.w * tiny!.h)
  expect(textsOf(source)).toContain('9 edits · 1 read')
})

const FILES = Array.from({ length: 40 }, (_, i) => ({ path: `warehouse/component-number-${i}.ts`, reads: 40 - i, edits: i % 3 }))
for (const W of WIDTHS) test(`forty files at ${W} px: no tile over another, and those left out are counted`, () => {
  const source = sourceOf({ trailOf: r => (r === NOW ? trail({ files: FILES, otherFiles: 5 }) : undefined) }, W)
  const tiles = tilesOf(source)
  expect(tiles.length).toBeGreaterThan(3)
  for (const [i, a] of tiles.entries()) {
    expect(a.x >= 0 && a.x + a.w <= W).toBe(true)
    for (const b of tiles.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true)
  }
  const rest = 45 - (tiles.length - 1)
  expect(textsOf(source).some(t => t === `${rest} more files` || t === `+${rest}`)).toBe(true)
})

const SPANS = Array.from({ length: 120 }, (_, i) => ({ kind: (['read', 'edit', 'cmd'] as const)[i % 3]!, from: AT - (240 - i * 2) * 1000, to: AT - (239 - i * 2) * 1000 }))
const FULL = trail({ spans: SPANS, files: FILES, otherFiles: 9, commands: Array.from({ length: 12 }, (_, i) => ({ name: `bun run check:number-${i}`, outcomes: Array(12).fill('ok') })),
  last: Array.from({ length: 5 }, () => ({ kind: 'edit' as const, what: 'warehouse/a-component-with-a-long-name.ts' })) })
const LONG = longPlan(48)
const BUSY = LONG.slice(0, 9).map((t, i) => run('a', t.title, { ...face('heavy'), model: 'Sonnet 5.6 · medium', note: 'READING EVERY MODULE THAT MAKES A MOVEMENT', count: '3/12', ...(i < 8 ? { ...done(i * 9 - 90, i * 9 - 82), isLive: false } : {}) }))

for (const lang of ['en', 'it'] as const) for (const W of WIDTHS) test(`${lang} at ${W} px: every text inside, none over another`, () => {
  const failed: Partial<CircuitRun> = { ...done(-4, -1), state: 'failed', note: 'the file of the prices is missing' }
  for (const over of [{}, { durations: {} }, { tasks: LONG, runs: BUSY, trailOf: () => FULL }, { worker: 'b' }, { runs: [run('a', 'Check', failed)] }, { runs: [run('a', 'Orders', done(-200, -5))] },
    { runs: [run('a', 'Orders', { startedAt: AT - 1000, count: '0/40', figure: 'codex-sol', tag: 'codex-sol' })] }, { tasks: [], runs: [run('a', LONG[0]!.title, { state: 'waiting' })] },
    { numbers: { tokens: '1,234.5k', cost: '1.234,56 $', context: '100%' }, runs: [run('a', 'Orders', { startedAt: AT - 1439 * MIN })] }]) {
    const source = sourceOf(over, W, LOOKS[lang])
    expect(labelsOf(source).length).toBeGreaterThan(8)
    expect(troubles(source, W)).toEqual([])
  }
})

for (const dress of [null, ...Object.values(DRESSES)]) test(`the fullest card fits in ${dress?.prefix ?? 'classic'}, with its figure`, () => {
  const look = { ...LOOK, css: figureCss(dress), figure: (name: string, isWalking: boolean) => figureSvg(name, dress, isWalking, 1) }
  for (const figure of ['fable', 'heavy', 'careful', 'medium', 'light', 'tools', 'explore', 'other', 'codex-astra']) {
    const { source, actorsAt } = workerCard(input({ tasks: LONG, runs: BUSY.map(r => ({ ...r, figure })), trailOf: () => FULL }), 430, look, AT)!
    expect(Math.max(source.length, actorsAt(0).source.length)).toBeLessThanOrEqual(SOURCE_LIMIT)
    expect(actorsAt(0).source).toContain('scale(3)')
  }
})

test('a figure too heavy is left out, and the card is still there', () => {
  const heavy = { ...LOOK, figure: () => `<path d="M0 0${'h1'.repeat(70_000)}"/>` }
  expect(actorsOf({}, 0, heavy).length).toBeLessThanOrEqual(SOURCE_LIMIT)
  expect(textsOf(sourceOf({}, 430, heavy))).toContain('Check')
})

test('two runs of one worker share its trail, which counts once', () => {
  const texts = textsOf(sourceOf({ trailOf: r => (r.worker === 'a' ? WORK : undefined) }))
  expect(texts.filter(t => /\b5 reads|\b7 /.test(t)).length).toBeGreaterThan(0)
  expect(texts.join('|')).toBe(textsOf(sourceOf({ trailOf: r => (r === NOW ? WORK : undefined) })).join('|'))
})

test('a worker that never ran has no card', () => {
  expect(workerCard(input({ worker: 'nobody' }), 430, LOOK, AT)).toBeNull()
})

test('the source is the same within a minute, and the next minute moves it; a finished one moves only its age', () => {
  expect(sourceOf({}, 430, LOOK, AT + 59_999)).toBe(sourceOf())
  expect(sourceOf({}, 430, LOOK, AT + MIN)).not.toBe(sourceOf())
  const ended = (at: number) => sourceOf({ tasks: PLAN.slice(0, 1), runs: [FIRST] }, 430, LOOK, at)
  expect(ended(AT + MIN).replace('6 min ago', '5 min ago')).toBe(ended(AT))
})

test('what moves follows neither the clock nor a note nor a count', () => {
  const noted = [FIRST, OTHER, { ...NOW, note: 'writing the answer', count: '2/3', progress: .6 }]
  const trailOf = (r: CircuitRun) => (r.worker === 'a' ? WORK : undefined)
  for (const gone of [0, 1000, 5000]) {
    expect(actorsOf({ trailOf }, gone, LOOK, AT + 7 * MIN)).toBe(actorsOf({ trailOf }, gone))
    expect(actorsOf({ trailOf, runs: noted }, gone)).toBe(actorsOf({ trailOf }, gone))
  }
  const longer = { ...WORK, files: Array.from({ length: 9 }, (_, i) => ({ path: `a/${i}.ts`, reads: 1, edits: 1 })) }
  expect(actorsOf({ trailOf: () => longer }, 2000)).toBe(actorsOf({ trailOf }, 2000))
  expect(sourceOf()).not.toMatch(/class="wc-(bob|spark|cursor|scan|in)"/)
})

test('the entrance starts at the pressed chip, goes on where it was, and is gone after two seconds', () => {
  const at = (gone: number) => actorsOf({ openedFrom: { x: 200, y: 300 } }, gone)
  expect(at(0)).toContain('--wc-x:140px;--wc-y:280px')
  expect(at(0)).toContain('class="wc-in" style="animation-delay:0s"')
  expect(at(1000)).toContain('class="wc-in" style="animation-delay:-1s"')
  expect(at(2000)).not.toMatch(/wc-(in|wipe|veil)\b|--wc-x/)
  expect(at(5000)).toBe(at(2000))
})

test('its names are its own, and reduced motion stops everything', () => {
  for (const source of [sourceOf(), actorsOf()]) {
    expect(strangers(source, 'wc-')).toEqual([])
    expect(source).toContain('@media (prefers-reduced-motion:reduce){*{animation:none!important}')
  }
})

test('what a worker or a plan writes cannot open a tag', () => {
  const bad = '"><script>&'
  const did = trail({ files: [{ path: bad, reads: 1, edits: 1 }], commands: [{ name: bad, outcomes: ['ok'] }], last: [{ kind: 'cmd', what: bad }] })
  const source = sourceOf({ tasks: [task(bad), task(`${bad}2`, [1])], runs: [run('a', bad, { color: bad, model: bad, tag: bad, figure: bad, note: bad, count: '1/2' })], trailOf: () => did,
    numbers: { tokens: bad, cost: bad, context: bad } })
  expect(source).not.toContain('<script>')
  expect(source).toContain('&lt;script&gt;')
  expect(actorsOf({ tasks: [], runs: [run('a', bad, { color: bad, figure: bad })], trailOf: () => did })).not.toContain('<script>')
})

// ---------------------------------------------------------------------------
// The phase of the backlog entry.

const STATES = ['done', 'verify', 'active', 'planned', 'planned', 'planned', 'planned', 'planned'] as const
/** `n` phases with the one at `current` under way. */
const pathWith = (n: number, current: number | undefined, over: Partial<EntryPath['stops'][number]> = {}): EntryPath =>
  ({ stops: Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, label: `Step ${i + 1}`, state: STATES[i] ?? 'planned', about: 'Each order has a row.', ...over })), done: 1, toVerify: 1, ...(current === undefined ? {} : { current }) })
const withPath = (path: EntryPath | undefined, W = 430, look = LOOK) => sourceOf({ phasesOf: () => path }, W, look)
const yOf = (source: string, said: string) => labelsOf(source).find(l => l.text === said)?.y ?? NaN
/** The small stops on the line of the heading, as their radius and stroke. */
const smallOf = (source: string, heading = 'Phase') => [...source.matchAll(/<circle cx="[\d.]+" cy="([\d.]+)" r="([\d.]+)" fill="([^"]+)"([^/]*)\/>/g)]
  .filter(([, y]) => Math.abs(Number(y) - yOf(source, heading)) < 8).map(([, , r, fill, look = '']) => [Number(r), fill, /stroke="([^"]+)"/.exec(look)?.[1], look.includes('dasharray')])

test('the phase the flow works on stands between the head and the steps, with what it delivers', () => {
  const source = withPath(pathWith(5, 2))
  const heights = ['A is running a command', 'Phase', 'Each order has a row.', 'Steps'].map(said => yOf(source, said))
  expect(heights).toEqual([...heights].sort((a, b) => a - b))
  expect(new Set(heights).size).toBe(4)
  expect(yOf(source, 'P3 Step 3')).toBe(yOf(source, 'Phase'))
})

test('its small stops have the shape and the color of their states, the one under way larger and ringed', () => {
  // Done, to verify, the one of the flow, and two not started.
  expect(smallOf(withPath(pathWith(5, 2)))).toEqual([
    [5, '#3aa97c', undefined, false], [5, '#08201c', '#b79cff', false], [6, '#12304a', '#8fc4ff', false], [5, '#08201c', '#6f7f86', true], [5, '#08201c', '#6f7f86', true]])
})

test('more than seven phases keep their stops where the whole name fits beside them, and are said in words where it does not', () => {
  const long = { label: 'Every order of the shop goes to its warehouse' }
  const wide = withPath(pathWith(8, 2, long), 900)
  expect(smallOf(wide)).toHaveLength(8)
  expect(textsOf(wide)).toContain('P3 Every order of the shop goes to its warehouse')
  const narrow = withPath(pathWith(8, 2, long))
  expect(smallOf(narrow)).toEqual([])
  expect(textsOf(narrow)).toContain('3 of 8')
  expect(textsOf(withPath(pathWith(8, 2, long), 430, LOOKS.it))).toEqual(expect.arrayContaining(['Fase', '3 di 8']))
})

test('where the stops leave the name too little room the place is said in words', () => {
  const long = { label: 'Every order of the shop goes to its warehouse' }
  expect(smallOf(withPath(pathWith(6, 2, long), 430))).toHaveLength(6)
  const narrow = withPath(pathWith(6, 2, long), 240)
  expect(smallOf(narrow)).toEqual([])
  expect(textsOf(narrow)).toContain('3 of 6')
})

test('what the phase delivers takes two lines at most, and none when it is not said', () => {
  const linesOfAbout = (source: string) => labelsOf(source).filter(l => l.y > yOf(source, 'Phase') && l.y < yOf(source, 'Steps')).map(l => l.text)
  const long = linesOfAbout(withPath(pathWith(3, 2, { about: 'Each order has a row. '.repeat(20) })))
  expect(long).toHaveLength(2)
  expect(long[1]).toMatch(/…$/)
  expect(linesOfAbout(withPath(pathWith(3, 2, { about: undefined })))).toEqual([])
})

test('with no entry, no table or no phase under way the card is as it was', () => {
  const plain = sourceOf()
  expect(withPath(undefined)).toBe(plain)
  expect(withPath({ stops: [], done: 0, toVerify: 0 })).toBe(plain)
  expect(withPath(pathWith(3, undefined))).toBe(plain)
})

test('only the runs that have the entry\'s phases show one', () => {
  const phasesOf = (r: CircuitRun) => (r === NOW ? pathWith(3, 1) : undefined)
  expect(textsOf(sourceOf({ phasesOf }))).toContain('Phase')
  expect(textsOf(sourceOf({ phasesOf, worker: 'b' }))).not.toContain('Phase')
})

for (const lang of ['en', 'it'] as const) for (const W of WIDTHS) test(`${lang} at ${W} px: a phase of any length keeps inside the card`, () => {
  const long = { label: 'Every <order> of the shop goes to its warehouse '.repeat(3), about: 'Each order has a row & its own time. '.repeat(20) }
  for (const n of [1, 7, 47]) expect([n, troubles(withPath(pathWith(n, n - 1, long), W, LOOKS[lang]), W)]).toEqual([n, []])
})

// ---------------------------------------------------------------------------
// The size of the task.

const sizedCard = (size: 'M' | undefined, W: number, over: Partial<CircuitRun> = {}, look = LOOK) =>
  workerCard(input({ tasks: PLAN.map(t => ({ ...t, size })), runs: [FIRST, OTHER, { ...NOW, ...over }] }), W, look, AT)!

test('the size of the task stands beside the tier, its name in full in the alternative text', () => {
  for (const W of WIDTHS) expect(textsOf(sizedCard('M', W).source)).toContain('3 · heavy · M')
  expect(sizedCard('M', 430).alt).toBe('A · Check · Size M · at work · 1/3')
  expect(sizedCard('M', 430, {}, LOOKS.it).alt).toContain('Taglia M')
})

test('of a task with no size the card says none', () => {
  const { source, alt } = sizedCard(undefined, 430)
  expect(textsOf(source)).toContain('3 · heavy')
  expect(alt).toBe('A · Check · at work · 1/3')
})

test('where there is no room for all three the model stays as it is and the size goes', () => {
  const wordy = { tag: 'codex-terra', model: 'Codex · Terra 6.1 · medium' }
  expect(sizedCard('M', 240, wordy).source).toBe(sizedCard(undefined, 240, wordy).source)
  expect(textsOf(sizedCard('M', 430, wordy).source)).toEqual(expect.arrayContaining(['3 · codex-terra · M', 'Codex · Terra 6.1 · medium']))
})

// ---------------------------------------------------------------------------
// The user's yes.

const VIOLET = '#b79cff'
// Orders asks for a yes, Export waits for it and Guide for Export.
const ASKING = [{ ...task('Orders'), asks: true as const }, task('Export', [1]), task('Guide', [2])]
const DELIVERED = run('a', 'Orders', done(-20, -10))
const AFTER_YES = { en: { wide: '15 min after your yes', narrow: 'yes + 15 min', redo: '30 min after your yes' }, it: { wide: '15 min dopo il tuo sì', narrow: 'sì + 15 min', redo: '30 min dopo il tuo sì' } }

for (const lang of ['en', 'it'] as const) for (const W of WIDTHS) test(`${lang} at ${W} px: what waits for a yes has no time of the clock, only how long after it`, () => {
  // The yes can come now: Export 08:05-08:15.
  const source = sourceOf({ tasks: ASKING, runs: [DELIVERED], trailOf: () => undefined }, W, LOOKS[lang])
  const said = AFTER_YES[lang][W < 300 ? 'narrow' : 'wide']
  expect(labelsOf(source).filter(l => l.fill === VIOLET).map(l => l.text)).toEqual([said])
  expect(source.match(new RegExp(`fill="${VIOLET}"[^>]*stroke-dasharray`, 'g'))).toHaveLength(1)
  expect(textsOf(source).filter(t => /08:[^0]|08:0[^0]/.test(t))).toEqual([])
  // Also hours long, and beside what else holds the next task back.
  const others = [...ASKING, task('Check', [1, 2, 3])]
  for (const minutes of [10, 125, 700]) expect(troubles(sourceOf({ tasks: others, runs: [DELIVERED], durations: { careful: [minutes * MIN] }, trailOf: () => undefined }, W, LOOKS[lang]), W)).toEqual([])
})

for (const lang of ['en', 'it'] as const) test(`${lang}: a failed task to do again after a yes says so in its own lane`, () => {
  // Export 08:05-08:15, then Guide 08:20-08:30.
  const source = sourceOf({ worker: 'b', tasks: ASKING, runs: [DELIVERED, run('b', 'Guide', { ...done(-9, -5), state: 'failed' })], trailOf: () => undefined }, 430, LOOKS[lang])
  expect(labelsOf(source).filter(l => l.fill === VIOLET).map(l => l.text)).toEqual([AFTER_YES[lang].redo])
  expect(source.match(new RegExp(`fill="${VIOLET}"[^>]*stroke-dasharray`, 'g'))).toHaveLength(1)
  expect(textsOf(source).filter(t => t.includes('08:30'))).toEqual([])
})

test('a plan with no yes keeps its times and has nothing violet', () => {
  const source = sourceOf({ tasks: PLAN.map(t => ({ ...t })), trailOf: () => undefined })
  expect(textsOf(source).some(t => /^ends ~\d\d:\d\d/.test(t))).toBe(true)
  expect(source).not.toContain(VIOLET)
})

for (const W of WIDTHS) {
  test(`the card of a still worker says it whole, in amber, at ${W}`, () => {
    const note = 'nessun segno da 59 min'
    const card = workerCard(input({ runs: [FIRST, OTHER, { ...NOW, note, isStill: true }] }), W, LOOKS.it, AT)!
    expect(labelsOf(card.source).filter(l => l.text === `A ${note}`).map(l => l.fill)).toEqual(['#f0b849'])
    expect(troubles(card.source, W)).toEqual([])
    expect(card.alt).toContain(note)
  })
}
