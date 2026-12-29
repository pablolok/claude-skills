import { expect, test } from 'claude-code/testing'

import { CARD_WORDS, workerCard } from './card'
import { AT, CIRCUIT_WORDS, dashedOf, done, face, isNear, labelsOf, longPlan, MIN, PLAIN, run, strangers, task, textsOf, trail, troubles, WIDTHS } from './drawings.fixture'
import { gantt, GANTT_WORDS } from './gantt'
import type { GanttInput, GanttLook } from './gantt'
import { figureCss, figureSvg } from './register'
import { SOURCE_LIMIT } from './sketch'
import { DRESSES } from './themes'

const LOOK: GanttLook = { ...PLAIN, words: { ...CIRCUIT_WORDS.en, ...GANTT_WORDS.en } }
const LOOKS = { en: LOOK, it: { ...PLAIN, words: { ...CIRCUIT_WORDS.it, ...GANTT_WORDS.it } } }
const TIMES = { careful: [10 * MIN] }

// Orders is delivered, Prices failed, Check is at work after Orders, Export waits for Prices, End for both.
const PLAN = [task('Orders'), task('Prices'), task('Check', [1]), task('Export', [2]), task('End', [3, 4])]
const RUNS = [run('a', 'Orders', { ...done(-20, -10), isLive: false }), run('b', 'Prices', { ...done(-6, -3), state: 'failed' }), run('a', 'Check')]
const input = (over: Partial<GanttInput> = {}): GanttInput => ({ tasks: PLAN, runs: RUNS, durations: TIMES, lead: 'Opus 5.6 · high', cost: '9.40 $', ...over })
const sourceOf = (over: Partial<GanttInput> = {}, W = 430, look = LOOK, at = AT) => gantt(input(over), W, look, at).source
/** What moves over it, put on the screen `gone` milliseconds after the opening. */
const actorsOf = (over: Partial<GanttInput> = {}, gone = 0, look = LOOK, at = AT) => gantt(input(over), 430, look, at).actorsAt(gone).source

const solidOf = (source: string) => [...source.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="16" fill="(#\w+)" rx="3"\/>/g)].map(([, x, , w, fill]) => ({ x: Number(x), r: Number(x) + Number(w), fill }))
const nowOf = (source: string) => Number(/class="gt-now" d="M([\d.]+) /.exec(source)?.[1] ?? NaN)

test('the header says how much is delivered, when the plan ends and the cost', () => {
  const texts = textsOf(sourceOf())
  // Prices again from now, then Export, then End: 30 minutes.
  for (const said of ['Orchestrator', 'Opus 5.6 · high', '1 of 5', 'Plan ends', '08:30', '9.40 $']) expect(texts).toContain(said)
})

test('each task has a row with its number, its worker and its state', () => {
  const texts = textsOf(sourceOf())
  for (const said of ['Orders', '1 · A · delivered', '2 · B · to do again · ends ~08:10', '3 · A · at work · ends ~08:06', '4 · waits for 2 · ends ~08:20', '5 · waits for 3, 4 · ends ~08:30']) expect(texts).toContain(said)
})

for (const [lang, words] of Object.entries({ en: ['ends', 'longer than usual', 'after 3', 'Plan ends'], it: ['fine', 'più lungo del solito', 'dopo il 3', 'Fine del piano'] } as const)) {
  const locale = lang === 'it' ? 'it' : 'en'
  const [ends, late, after, planEnds] = words

  test(`${lang}: a recent trail cannot change the paced ends on the worker card`, () => {
    const tasks = [task('Count orders'), task('Export', [1]), task('Report', [1])]
    const runs = [run('a', 'Count orders', { startedAt: AT - 60 * MIN, count: '2/5' })]
    const at = AT + 4 * MIN + 55_000
    const did = trail({ spans: [{ kind: 'edit', from: at - MIN, to: at - 2000 }] })
    const board = sourceOf({ tasks, runs }, 430, LOOKS[locale], at)
    const card = workerCard({ tasks, runs, durations: TIMES, worker: 'a', numbers: {}, trailOf: () => did }, 430,
      { ...PLAIN, words: { ...CIRCUIT_WORDS[locale], ...CARD_WORDS[locale] } }, at)

    // At 08:00, two steps took 60 minutes. Three more take 90, then both dependents take 10 each.
    expect(textsOf(board).filter(t => t.includes(`${ends} ~`)).map(t => t.slice(-5))).toEqual(['09:30', '09:40', '09:40'])
    // The time left is counted from the card's own present, 08:04:53, which its bars follow.
    expect(textsOf(card?.source ?? '').filter(t => t.includes(`${ends} ~`) || t.endsWith(' estimate') || t.endsWith(' stima'))).toEqual([
      locale === 'it' ? 'fine ~09:30 · tra 1 h 25 min' : 'ends ~09:30 · in 1 h 25 min', `${ends} ~09:40`, `${ends} ~09:40`,
    ])
    expect(card?.source).toContain('height="14" fill="#4fd69c" class="wc-now"')
  })

  for (const W of WIDTHS) test(`${lang} at ${W} px: Gantt rows keep their whole end or blocker`, () => {
    const tasks = [task('Orders'), task('Export', [1]), task('Overdue'), task('Publish', [2, 3]), task('Report', [4]), task('Delivered')]
    const runs = [run('b', 'Orders'), run('a', 'Overdue', { startedAt: AT - 20 * MIN }), run('c', 'Delivered', done(-18, -12))]
    const source = sourceOf({ tasks, runs }, W, LOOKS[locale])
    const rows = textsOf(source).filter(t => /^[1-6] ·/.test(t))

    expect(rows.map(t => t.split(' · ')[0])).toEqual(['1', '2', '3', '4', '5', '6'])
    expect(rows.slice(0, 5).map((t, i) => t.endsWith([`${ends} ~08:06`, `${ends} ~08:16`, late, after, after][i] ?? ''))).toEqual([true, true, true, true, true])
    expect(rows[5]).not.toContain(`${ends} ~`)
    expect(textsOf(source)).not.toContain(planEnds)
    expect(dashedOf(source)).toHaveLength(5)
    expect(troubles(source, W)).toEqual([])
    expect(source.length).toBeLessThanOrEqual(SOURCE_LIMIT)
  })
}

test('what happened is solid up to now, what is to come is dashed from now on', () => {
  const source = sourceOf()
  const [now, solid, dashed] = [nowOf(source), solidOf(source), dashedOf(source)]
  expect(solid).toHaveLength(3)
  expect(solid.every(b => b.r <= now + .2)).toBe(true)
  expect(dashed).toHaveLength(4)
  expect(dashed.every(b => b.x >= now - .2)).toBe(true)
  // 20 minutes behind, 30 ahead: a bar is as long as its time.
  const tenMinutes = solid[0]!.r - solid[0]!.x
  expect(isNear(tenMinutes, dashed[0]!.w)).toBe(true)
  expect(isNear(now - solid[0]!.x, tenMinutes * 2)).toBe(true)
})

test('the line of the chain names the tasks a delay of which delays the end', () => {
  expect(textsOf(sourceOf())).toContain('If 2 is late, so is the end: 2 → 4 → 5')
  expect(sourceOf().match(/height="2.5" fill="#f0b849" rx="1"/g)).toHaveLength(3)
  expect(sourceOf().match(/marker-end="url\(#gt-arrow-key\)"/g)).toHaveLength(2)
  expect(sourceOf().match(/marker-end="url\(#gt-arrow\)"/g)).toHaveLength(2)
})

test('the now line stays beside the titles', () => {
  for (const W of WIDTHS) for (const runs of [RUNS, []]) {
    const source = sourceOf({ runs }, W)
    const titles = labelsOf(source).filter(l => [...PLAN.map(t => t.title)].includes(l.text) || /^\d ·/.test(l.text))
    expect(titles).toHaveLength(10)
    expect(Math.max(...titles.map(t => t.r))).toBeLessThan(nowOf(source))
  }
})

test('with no past durations only the order is drawn, with no times and no now, and it says so', () => {
  const source = sourceOf({ durations: {} })
  const texts = textsOf(source)
  expect(texts.join(' ')).toContain('No times yet, only the order')
  expect(texts.filter(t => /\d\d:\d\d|\bmin\b/.test(t))).toEqual([])
  expect(texts).not.toContain('now')
  expect(texts).not.toContain('estimate')
  expect(source).not.toContain('gt-now" d')
  // Two columns of the plan are done or at work; Export stands with Check, End after both.
  const [exported, end] = dashedOf(source)
  expect(exported!.x).toBe(solidOf(source)[2]!.x)
  expect(end!.x).toBeGreaterThan(exported!.x + exported!.w)
})

test('in the order alone the wires of two tasks never run down the same line', () => {
  const tasks = [task('A'), task('B'), task('C'), task('D', [1]), task('E', [2]), task('F', [3, 1])]
  const downs = [...sourceOf({ tasks, runs: [], durations: {} }).matchAll(/<path d="M[\d.]+ ([\d.]+)H([\d.]+)V/g)].map(([, y, x]) => ({ y, x }))
  expect(downs).toHaveLength(4)
  expect(new Set(downs.map(d => d.x)).size).toBe(new Set(downs.map(d => d.y)).size)
})

test('a delivered plan shows its real end, with nothing foreseen and no now', () => {
  const source = sourceOf({ tasks: PLAN.slice(0, 1), runs: RUNS.slice(0, 1), durations: {} })
  expect(textsOf(source)).toContain('Ended')
  expect(textsOf(source)).toContain('07:50')
  expect(dashedOf(source)).toEqual([])
  expect(source).not.toContain('gt-now" d')
})

test('a row that has a worker opens its card, one nobody has taken does not', () => {
  const { zones, height } = gantt(input(), 430, LOOK, AT)
  expect(zones.map(z => [z.opens === 'worker' ? z.worker : z.opens, z.label])).toEqual([['a', 'A: Orders'], ['b', 'B: Prices'], ['a', 'A: Check']])
  expect(new Set(zones.map(z => z.key)).size).toBe(3)
  for (const [i, r] of zones.entries()) {
    const title = labelsOf(sourceOf()).find(l => l.text === ['Orders', 'Prices', 'Check'][i])!
    expect(title.top >= r.y && title.bottom <= r.y + r.h && r.x >= 0 && r.x + r.w <= 430 && r.y + r.h <= height).toBe(true)
  }
})

test('work outside the plan has its row, with no number and nothing foreseen; it is all there is without a plan', () => {
  const source = sourceOf({ tasks: [], runs: [run('x', 'Look around'), run('y', 'Try it', { ...done(-9, -5), state: 'failed' })] })
  expect(textsOf(source)).toContain('A · error')
  expect(textsOf(source)).toContain('B · at work')
  expect(dashedOf(source)).toEqual([])
  expect(textsOf(source)).not.toContain('Plan ends')
  expect(textsOf(sourceOf({ tasks: [], runs: [] }))).toContain('Nothing to show yet')
})

test('past sixteen rows the delivered ones fold in one, and at sixteen they do not', () => {
  const plan = (n: number) => Array.from({ length: n }, (_, i) => task(`Task ${i + 1}`))
  const runs = plan(5).map((t, i) => run(`w${i}`, t.title, done(-9, -5)))
  const [open, folded] = [gantt(input({ tasks: plan(16), runs }), 430, LOOK, AT), gantt(input({ tasks: plan(17), runs }), 430, LOOK, AT)]
  expect(open.zones).toHaveLength(5)
  expect(textsOf(open.source)).toContain('Task 1')
  expect(textsOf(folded.source)).toContain('5 finished')
  expect(textsOf(folded.source)).not.toContain('Task 1')
  expect(textsOf(folded.source)).toContain('Task 6')
  expect(folded.zones).toEqual([])
  expect(textsOf(folded.source)).toContain('5 of 17')
})

for (const lang of ['en', 'it'] as const) for (const W of WIDTHS) test(`${lang} at ${W} px: every text inside, none over another`, () => {
  const plan = longPlan(48)
  const crew = plan.slice(0, 24).map((t, i) => run(`w${i}`, t.title, { ...face(t.figure), startedAt: AT - (60 - i) * MIN, ...(i < 16 ? done(i - 60, i - 40) : {}) }))
  for (const over of [{}, { runs: [] }, { durations: {} }, { tasks: PLAN.slice(0, 1), runs: RUNS.slice(0, 1) }, { tasks: plan, runs: crew }, { tasks: plan, runs: crew, durations: {} },
    { tasks: plan.slice(0, 12), runs: crew }, { tasks: [], runs: crew }, { tasks: [], runs: [] }, { cost: '1.234,56 $', lead: 'Sonnet 5.6 · medium' }, { runs: [run('a', 'Orders', { startedAt: AT - 5000 })] }]) {
    const source = sourceOf(over, W, LOOKS[lang])
    expect(labelsOf(source).length).toBeGreaterThan(1)
    expect(troubles(source, W)).toEqual([])
  }
})

const FIGURES = ['fable', 'heavy', 'careful', 'medium', 'light', 'tools', 'explore', 'other', 'codex-luna', 'codex-terra', 'codex-sol', 'codex-astra']
for (const dress of [null, ...Object.values(DRESSES)]) test(`48 tasks with every figure fit in ${dress?.prefix ?? 'classic'}`, () => {
  const tasks = Array.from({ length: 48 }, (_, i) => ({ ...task(`Task number ${i}`, i < 4 ? [] : [i - 3, i - 2]), figure: FIGURES[i % 12]! }))
  const runs = tasks.map((t, i) => run(`w${i}`, t.title, { figure: t.figure, ...(i % 24 < 12 ? { ...done(-9, -5), state: 'failed' } : {}) }))
  const look = { ...LOOK, css: figureCss(dress), figure: (name: string, isWalking: boolean) => figureSvg(name, dress, isWalking, 1) }
  const { source, actorsAt, zones } = gantt(input({ tasks, runs }), 430, look, AT)
  expect(Math.max(source.length, actorsAt(0).source.length)).toBeLessThanOrEqual(SOURCE_LIMIT)
  expect(actorsAt(0).source).toContain('<use href="#gt-heavy')
  expect(zones).toHaveLength(48)
})

test('a plan of any length is still drawn: first without figures, in the end with its last rows counted', () => {
  const heavy = { ...LOOK, figure: () => `<path d="M0 0${'h1'.repeat(70_000)}"/>` }
  const bare = gantt(input(), 430, heavy, AT)
  expect(bare.actorsAt(0).source.length).toBeLessThanOrEqual(SOURCE_LIMIT)
  expect(bare.zones).toHaveLength(3)
  const long = gantt(input({ tasks: longPlan(900), runs: [] }), 430, LOOK, AT)
  expect(long.source.length).toBeLessThanOrEqual(SOURCE_LIMIT)
  expect(textsOf(long.source)).toContain('and 860 more')
})

test('the source is the same within a minute, and the next minute moves it', () => {
  expect(sourceOf({}, 430, LOOK, AT + 59_999)).toBe(sourceOf())
  expect(sourceOf({}, 430, LOOK, AT + MIN)).not.toBe(sourceOf())
})

test('what moves follows neither the clock nor a count, and lies over the bar of what is at work alone', () => {
  const counted = RUNS.map(r => ({ ...r, note: 'half way', count: '2/3' }))
  const later = AT + 5 * MIN
  expect(actorsOf({}, 0, LOOK, later)).toBe(actorsOf())
  expect(actorsOf({ runs: counted })).toBe(actorsOf())
  expect(actorsOf().match(/class="gt-live"/g)).toHaveLength(1)
  expect(sourceOf()).not.toContain('gt-live')
})

test('the entrance goes on where it was, and is gone after two seconds', () => {
  expect(actorsOf()).toContain('class="gt-wipe" style="animation-delay:0.1s"')
  expect(actorsOf({}, 1000)).toContain('class="gt-wipe" style="animation-delay:-0.9s"')
  expect(actorsOf({}, 2000)).not.toContain('gt-wipe')
  expect(actorsOf({}, 5000)).toBe(actorsOf({}, 2000))
})

for (const W of WIDTHS) test(`at ${W} px the times of the start and of the end are both there, and never under the present`, () => {
  const plans: Record<string, Partial<GanttInput>> = {
    'just started': { tasks: PLAN.slice(0, 3), runs: [run('a', 'Orders', { startedAt: AT - 5000 })] },
    'in the middle': {},
    'near the end': { tasks: PLAN.slice(0, 1), runs: [run('a', 'Orders', { startedAt: AT - 9 * MIN })] },
    'a long one near the end': { tasks: PLAN.slice(0, 2), durations: { careful: [401 * MIN] }, runs: [run('a', 'Orders', { startedAt: AT - 400 * MIN }), run('b', 'Prices', { startedAt: AT - 9 * MIN })] },
  }
  for (const [name, over] of Object.entries(plans)) {
    const source = sourceOf(over, W)
    const start = Math.min(...(over.runs ?? RUNS).map(r => r.startedAt))
    const line = labelsOf(source).find(l => l.text === 'now')?.y
    const above = labelsOf(source).filter(l => l.y === line).map(l => l.text)
    expect([name, above.includes(PLAIN.clock(start))]).toEqual([name, true])
    // The header says it too.
    const end = textsOf(source)[textsOf(source).indexOf('Plan ends') + 1]!
    expect([name, textsOf(source).filter(t => t === end).length]).toEqual([name, 2])
    expect(troubles(source, W)).toEqual([])
  }
})

test('its names are its own, and reduced motion stops everything', () => {
  for (const source of [sourceOf(), actorsOf()]) {
    expect(strangers(source, 'gt-')).toEqual([])
    expect(source).toContain('@media (prefers-reduced-motion:reduce){*{animation:none!important}}')
  }
})

test('what a plan writes cannot open a tag', () => {
  const bad = '"><script>&'
  const source = sourceOf({ tasks: [{ ...task(bad), color: bad, figure: bad, model: bad }], runs: [run('a', bad, { color: bad, figure: bad })], lead: bad, cost: bad })
  expect(source).not.toContain('<script>')
  expect(source).toContain('&lt;script&gt;')
})
