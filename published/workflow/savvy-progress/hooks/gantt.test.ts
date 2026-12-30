import { expect, test } from 'claude-code/testing'

import { CARD_WORDS, workerCard } from './card'
import { AT, CIRCUIT_WORDS, dashedOf, done, face, isNear, labelsOf, longPlan, MIN, PLAIN, run, strangers, task, textsOf, trail, troubles, WIDTHS } from './drawings.fixture'
import { gantt, GANTT_WORDS } from './gantt'
import type { GanttInput, GanttLook } from './gantt'
import type { Money } from './money'
import { figureCss, figureSvg } from './register'
import { LINE_WORDS, linesOf } from './round-lines'
import { roundsOf } from './rounds'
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
  // One at a time, five minutes between two: Check to 08:06, then Prices again, Export and End to 08:51. From 36 to 92 minutes away.
  for (const said of ['Orchestrator', 'Opus 5.6 · high', '1 of 5', 'Plan ends', '08:35–09:30', '9.40 $']) expect(texts).toContain(said)
})

test('each task has a row with its number, its worker and its state', () => {
  const texts = textsOf(sourceOf())
  for (const said of ['Orders', '1 · A · delivered', '2 · B · to do again · ends ~08:21', '3 · A · at work · ends ~08:06', '4 · waits for 2 · ends ~08:36', '5 · waits for 3, 4 · ends ~08:51']) expect(texts).toContain(said)
})

test('the likely end names its days where they are not today, and leaves them out where the panel is narrow', () => {
  // AT is a Friday, at 08:00.
  const endsIn = (hours: number, W: number) => textsOf(sourceOf({ tasks: PLAN.slice(0, 1), runs: [run('a', 'Orders', { startedAt: AT })], durations: { careful: [hours * 60 * MIN] } }, W))
  // From 7 to 18 hours away, then from 28 to 72.
  expect(endsIn(10, 430)).toContain('15:00–Sat 02:00')
  expect(endsIn(40, 430)).toContain('Sat 12:00–Mon 08:00')
  expect(endsIn(40, 240)).toContain('12:00–08:00')
  for (const W of WIDTHS) for (const look of Object.values(LOOKS)) {
    expect(troubles(sourceOf({ durations: { careful: [2000 * MIN] } }, W, look), W)).toEqual([])
  }
})

test('the figures of the header keep their places as the digits of the end change', () => {
  const costOf = (hours: number) => labelsOf(sourceOf({ tasks: PLAN.slice(0, 1), runs: [run('a', 'Orders', { startedAt: AT })], durations: { careful: [hours * 60 * MIN] } }, 340)).find(l => l.text === '9.40 $')
  // 11:00–15:30, whose digits are thin in the rough measure, then 08:40–09:50.
  const [thin, wide] = [costOf(4.3), costOf(1)]
  expect(thin).toBeDefined()
  expect([thin?.x, thin?.y]).toEqual([wide?.x, wide?.y])
})

test('the card and the Gantt give a task the same end: with a late worker, this flow\'s own times, and a look-up after the flow was over', () => {
  const tasks = [task('Orders'), task('Prices'), task('Check', [2]), task('Export', [2])]
  const runs = [run('a', 'Orders', { ...done(-40, -20), isLive: false }), run('b', 'Prices', { startedAt: AT - 24 * MIN }), run('x', 'Where is it', { startedAt: AT - 2 * MIN })]
  const course = { rounds: [], finishedAt: AT - 3 * MIN }
  const rounds = roundsOf(course, tasks, runs, AT)
  const shared = { tasks, runs, durations: TIMES, ownDurations: { careful: [20 * MIN] } }
  const board = gantt({ ...shared, lead: '', lines: linesOf(rounds, { course, presses: [] }, LINE_WORDS.en).lines }, 430, LOOK, AT)
  const card = workerCard({ ...shared, outside: new Set(rounds.outside), worker: 'b', numbers: {}, trailOf: () => undefined }, 430, { ...PLAIN, words: { ...CIRCUIT_WORDS.en, ...CARD_WORDS.en } }, AT)

  // The usual is 17.5 minutes: 10 once, and this flow's 20 three times. 24 are gone: twelve more. Then the two others in the
  // one place there is, five minutes between two, the look-up having none.
  const ends = ['ends ~08:12', 'ends ~08:34', 'ends ~08:57']
  for (const source of [board.source, card?.source ?? '']) expect(textsOf(source).flatMap(t => /ends ~\d\d:\d\d/.exec(t) ?? [])).toEqual(ends)
})

for (const [lang, words] of Object.entries({ en: ['ends', 'longer than usual'], it: ['fine', 'più lungo del solito'] } as const)) {
  const locale = lang === 'it' ? 'it' : 'en'
  const [ends, late] = words

  test(`${lang}: a recent trail cannot change the paced ends on the worker card`, () => {
    const tasks = [task('Count orders'), task('Export', [1]), task('Report', [1])]
    const runs = [run('a', 'Count orders', { startedAt: AT - 60 * MIN, count: '2/5' })]
    const at = AT + 4 * MIN + 55_000
    const did = trail({ spans: [{ kind: 'edit', from: at - MIN, to: at - 2000 }] })
    const board = sourceOf({ tasks, runs }, 430, LOOKS[locale], at)
    const card = workerCard({ tasks, runs, durations: TIMES, worker: 'a', numbers: {}, trailOf: () => did }, 430,
      { ...PLAIN, words: { ...CIRCUIT_WORDS[locale], ...CARD_WORDS[locale] } }, at)

    // At 08:00, two steps took 60 minutes. Three more take 90, then the dependents 10 each, one after the other, five between two.
    expect(textsOf(board).filter(t => t.includes(`${ends} ~`)).map(t => t.slice(-5))).toEqual(['09:30', '09:45', '10:00'])
    // The time left is counted from the card's own present, 08:04:53, which its bars follow.
    expect(textsOf(card?.source ?? '').filter(t => t.includes(`${ends} ~`) || t.endsWith(' estimate') || t.endsWith(' stima'))).toEqual([
      locale === 'it' ? 'fine ~09:30 · tra 1 h 25 min' : 'ends ~09:30 · in 1 h 25 min', `${ends} ~09:45`, `${ends} ~10:00`,
    ])
    expect(card?.source).toContain('height="14" fill="#4fd69c" class="wc-now"')
  })

  for (const W of WIDTHS) test(`${lang} at ${W} px: Gantt rows keep their whole end, those after a late task too`, () => {
    const tasks = [task('Orders'), task('Export', [1]), task('Overdue'), task('Publish', [2, 3]), task('Report', [4]), task('Delivered')]
    const runs = [run('b', 'Orders'), run('a', 'Overdue', { startedAt: AT - 20 * MIN }), run('c', 'Delivered', done(-18, -12))]
    const source = sourceOf({ tasks, runs }, W, LOOKS[locale])
    const rows = textsOf(source).filter(t => /^[1-6] ·/.test(t))

    expect(rows.map(t => t.split(' · ')[0])).toEqual(['1', '2', '3', '4', '5', '6'])
    // The late one has half of its 20 minutes again.
    expect(rows.slice(0, 5).map(t => t.slice(t.indexOf(ends)))).toEqual(['08:06', '08:21', '08:10', '08:36', '08:51'].map(time => `${ends} ~${time}`))
    if (W === 900) expect(rows[2]).toBe(`3 · A · ${late} · ${ends} ~08:10`)
    expect(rows[5]).not.toContain(`${ends} ~`)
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
  expect(textsOf(sourceOf())).toContain('If 3 is late, so is the end: 3 → 2 → 4 → 5')
  expect(sourceOf().match(/height="2.5" fill="#f0b849" rx="1"/g)).toHaveLength(4)
  // Prices waits for the place of Check, which is no wire of the plan.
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

test('however long the plan, each delivered task has a row that opens its worker', () => {
  const plan = Array.from({ length: 30 }, (_, i) => task(`Task ${i + 1}`))
  const { source, zones } = gantt(input({ tasks: plan, runs: plan.slice(0, 20).map((t, i) => run(`w${i}`, t.title, done(-9, -5))) }), 430, LOOK, AT)
  expect(textsOf(source)).toEqual(expect.arrayContaining([...plan.map(t => t.title), '20 of 30']))
  expect(zones).toHaveLength(20)
})

test('when only some rows can be drawn the delivered ones give way to those at work and to do, in the plan\'s order', () => {
  const tasks = longPlan(900)
  // The first 870 are delivered but for the fifth, at work; then thirty to do.
  const runs = tasks.slice(0, 870).map((t, i) => run(`w${i}`, t.title, i === 4 ? {} : done(-9, -5)))
  const { source } = gantt(input({ tasks, runs }), 430, LOOK, AT)
  const numbers = textsOf(source).flatMap(t => /^(\d+) ·/.exec(t)?.[1] ?? []).map(Number)
  expect(source.length).toBeLessThanOrEqual(SOURCE_LIMIT)
  expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, ...Array.from({ length: 30 }, (_, i) => 871 + i)])
  expect(textsOf(source)).toContain('and 860 more')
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
    // The end of the row that ends last.
    const end = textsOf(source).flatMap(t => / ends ~(\d\d:\d\d)$/.exec(t)?.[1] ?? []).sort().at(-1)!
    expect([name, above.includes(end)]).toEqual([name, true])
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

// ---------------------------------------------------------------------------
// The size of a task.

const SIZED = PLAN.map((t, i) => ({ ...t, size: (['S', 'M', 'L', 'XL', undefined] as const)[i] }))
const rowsOf = (source: string) => textsOf(source).filter(t => /^[1-5] .*·/.test(t))

test('a row says the size of its task beside its number, and nothing when it has none', () => {
  expect(rowsOf(sourceOf({ tasks: SIZED }, 900))).toEqual(['1 S · A · delivered', '2 M · B · to do again · ends ~08:21', '3 L · A · at work · ends ~08:06',
    '4 XL · waits for 2 · ends ~08:36', '5 · waits for 3, 4 · ends ~08:51'])
})

for (const [lang, sizes] of [['en', 'Size S: 1 · Size M: 2 · Size L: 3 · Size XL: 4'], ['it', 'Taglia S: 1 · Taglia M: 2 · Taglia L: 3 · Taglia XL: 4']] as const) {
  test(`${lang}: the alternative text says the sizes in full, with the numbers of their tasks`, () => {
    const altOf = (tasks: GanttInput['tasks']) => gantt(input({ tasks }), 430, LOOKS[lang], AT).alt
    expect(altOf(SIZED)).toBe(`${altOf(PLAN)} · ${sizes}`)
  })
}

for (const lang of ['en', 'it'] as const) for (const W of [240, 340, 430]) test(`${lang} at ${W} px: the sizes take no time from the rows or from the axis, and no room from anything`, () => {
  const tasks = longPlan(12)
  const runs = tasks.slice(0, 4).map((t, i) => run(`w${i}`, t.title, { startedAt: AT - (60 - i * 9) * MIN, ...(i < 2 ? done(i * 8 - 60, i * 8 - 40) : {}) }))
  const clocksOf = (source: string) => textsOf(source).flatMap(t => t.match(/\d\d:\d\d/g) ?? [])
  for (const over of [{ tasks: PLAN }, { tasks, runs }, { tasks, runs: [] }]) {
    const sized = over.tasks.map((t, i) => ({ ...t, size: (['XL', 'M'] as const)[i % 2] }))
    const [plain, drawn] = [gantt(input(over), W, LOOKS[lang], AT), gantt(input({ ...over, tasks: sized }), W, LOOKS[lang], AT)]
    expect(clocksOf(drawn.source)).toEqual(clocksOf(plain.source))
    expect(drawn.height).toBe(plain.height)
    expect(troubles(drawn.source, W)).toEqual([])
    expect(textsOf(drawn.source).some(t => /^\d+ (XL|M) · /.test(t))).toBe(W > 240 || over.runs?.length !== 0)
  }
})

for (const [lang, ready, inLine] of [['en', 'ready to start', 'in line'], ['it', 'pronto a partire', 'in coda']] as const) {
  test(`${lang}: of the tasks that wait for none only the one that has a place now is ready, the others are in line`, () => {
    const rows = rowsOf(sourceOf({ tasks: [task('Orders'), task('Prices'), task('Check', [1])], runs: [] }, 900, LOOKS[lang])).map(t => t.split(' · ')[1])
    expect(rows).toEqual([ready, inLine, lang === 'en' ? 'waits for 1' : 'aspetta 1'])
  })
}

test('the card and the Gantt give a sized task the same end, by the times of its size', () => {
  const tasks = [{ ...task('Orders'), size: 'L' as const }, { ...task('Prices', [1]), size: 'L' as const }]
  const shared = { tasks, runs: [run('a', 'Orders')], durations: TIMES, sizeDurations: { M: Array.from({ length: 10 }, () => 10 * MIN), L: Array.from({ length: 5 }, () => 40 * MIN) } }
  const board = sourceOf(shared)
  const card = workerCard({ ...shared, worker: 'a', numbers: {}, trailOf: () => undefined }, 430, { ...PLAIN, words: { ...CIRCUIT_WORDS.en, ...CARD_WORDS.en } }, AT)
  // Twenty minutes each instead of ten: four are gone, and five go between the two.
  for (const source of [board, card?.source ?? '']) expect(textsOf(source).flatMap(t => /ends ~\d\d:\d\d/.exec(t) ?? [])).toEqual(['ends ~08:16', 'ends ~08:41'])
})

// ---------------------------------------------------------------------------
// The money, under the plan.

const MONEY: Money = { parts: { orchestrator: 4, firstRound: 3, furtherRounds: 1.5, stopped: .6, outside: .3 }, families: { claude: 7.4, codex: 2 }, isOrchestratorKnown: true,
  tasks: [{ title: 'Orders', families: { claude: 3.5, codex: 0 }, firstRound: 2, furtherRounds: 1.5, stopped: 0 }, { title: 'Prices', families: { claude: .1, codex: 1.5 }, firstRound: 1, furtherRounds: 0, stopped: .6 }] }
/** Where a text stands. */
const lineOf = (source: string, said: string): number => labelsOf(source).find(l => l.text === said)?.y ?? NaN

test('the money goes under the plan and its closing line, which it leaves as they are', () => {
  const [plain, drawn] = [gantt(input(), 430, LOOK, AT), gantt(input({ money: MONEY }), 430, LOOK, AT)]
  const closing = lineOf(drawn.source, 'If 3 is late, so is the end: 3 → 2 → 4 → 5')
  expect(lineOf(drawn.source, 'Where the money went')).toBeGreaterThan(closing + 20)
  expect(textsOf(drawn.source).slice(0, textsOf(plain.source).length)).toEqual(textsOf(plain.source))
  expect(drawn.zones).toEqual(plain.zones)
  expect(drawn.alt).toBe(`${plain.alt} · Where the money went 9.40 $: Orchestrator $4.00 (43%), Tasks, first round $3.00 (32%), Further rounds $1.50 (16%), Stopped before the end $0.60 (6%), Outside the plan $0.30 (3%)`)
  expect(Math.max(...labelsOf(drawn.source).map(l => l.bottom))).toBeLessThan(drawn.height)
  expect(drawn.actorsAt(0).height).toBeLessThanOrEqual(drawn.height)
})

test('its total is the figure of the card, and the entry\'s own cost stays on the card of an entry', () => {
  expect(textsOf(sourceOf({ money: MONEY })).filter(t => t === '9.40 $')).toHaveLength(2)
  const entry = { id: 'BKLG-012', title: 'Orders', isFound: true, cost: '$148', phases: [], next: [{ id: 'BKLG-013', title: 'Export' }] } as unknown as NonNullable<GanttInput['entry']>
  const source = sourceOf({ money: MONEY, entry })
  expect(textsOf(source).filter(t => t === '9.40 $')).toHaveLength(1)
  expect(textsOf(source)).toContain('$148')
  // What comes next in the backlog follows it.
  expect(lineOf(source, 'BKLG-013')).toBeGreaterThan(lineOf(source, 'Prices'))
  for (const W of WIDTHS) expect(troubles(sourceOf({ money: MONEY, entry }, W), W)).toEqual([])
})

test('the rates put the shares in the money under the plan, for which it is longer, and nowhere else', () => {
  const rates = { claude: { fiveHour: .4, week: .04 }, codex: { fiveHour: 13, week: 2 } }
  const entry = { id: 'BKLG-012', title: 'Orders', isFound: true, cost: '$148', phases: [], next: [{ id: 'BKLG-013', title: 'Export' }] } as unknown as NonNullable<GanttInput['entry']>
  const [plain, drawn] = [gantt(input({ money: MONEY }), 430, LOOK, AT), gantt(input({ money: MONEY, rates }), 430, LOOK, AT)]
  expect(textsOf(drawn.source)).toEqual(expect.arrayContaining(['5h 3% · week 0.3%', '5h 26% · week 4%', '$3.50 · 1.4%', '$1.60 · 20%']))
  expect(drawn.height - plain.height).toBe(40)
  expect(drawn.alt).toContain('Claude 5h 3%, week 0.3% · Codex 5h 26%, week 4%')
  expect(sourceOf({ rates })).toBe(sourceOf())
  expect(textsOf(sourceOf({ money: MONEY, entry, rates }))).toContain('$148')
})

test('with no cost the plan is what it was, whatever is known of the money', () => {
  const nothing: Money = { parts: { orchestrator: 0, firstRound: 0, furtherRounds: 0, stopped: 0, outside: 0 }, families: { claude: 0, codex: 0 }, tasks: [], isOrchestratorKnown: true }
  expect(sourceOf({ money: nothing })).toBe(sourceOf())
  expect(sourceOf({ money: MONEY, cost: undefined })).toBe(sourceOf({ cost: undefined }))
})

test('a flow with tasks nobody has taken, or with none yet, shows what it has cost so far', () => {
  for (const over of [{ runs: [] }, { tasks: [], runs: [] }]) expect(textsOf(sourceOf({ ...over, money: MONEY }))).toContain('Where the money went')
})

for (const lang of ['en', 'it'] as const) for (const W of WIDTHS) test(`${lang} at ${W} px: the money is under every plan with nothing over anything`, () => {
  const plan = longPlan(48)
  const crew = plan.slice(0, 24).map((t, i) => run(`w${i}`, t.title, { ...face(t.figure), startedAt: AT - (60 - i) * MIN, ...(i < 16 ? done(i - 60, i - 40) : {}) }))
  for (const over of [{}, { durations: {} }, { tasks: plan, runs: crew }, { tasks: [], runs: crew }, { tasks: [], runs: [] }]) for (const isOrchestratorKnown of [true, false]) {
    expect(troubles(sourceOf({ ...over, money: { ...MONEY, isOrchestratorKnown } }, W, LOOKS[lang]), W)).toEqual([])
  }
})

test('past the longest source the money stays whole and the last rows of the plan give way', () => {
  const long = gantt(input({ tasks: longPlan(900), runs: [], money: MONEY }), 430, LOOK, AT)
  expect(long.source.length).toBeLessThanOrEqual(SOURCE_LIMIT)
  expect(textsOf(long.source)).toContain('and 860 more')
  expect(textsOf(long.source).slice(-4)).toEqual(['Orders', '$3.50', 'Prices', '$1.60'])
  expect(textsOf(long.source)).toContain('Outside the plan')
})

// ---------------------------------------------------------------------------
// The user's yes.

const VIOLET = '#b79cff'
// Orders asks for a yes and Export waits for it; Prices needs none, so it goes first.
const ASKING = [{ ...task('Orders'), asks: true as const }, task('Export', [1]), task('Prices')]
const DELIVERED = [run('a', 'Orders', done(-20, -10))]
const YES_KEY = { en: 'after your yes', it: 'dopo il tuo sì' }

for (const [lang, atWork, delivered] of [
  // At work until 08:06, Prices 08:11-08:21, Export 08:26-08:36.
  ['en', ['1 · A · then your yes · ends ~08:06', '2 · 30 min after your yes', '3 · in line · ends ~08:21'], ['1 · A · waits for your yes', '2 · 30 min after your yes', '3 · ready to start · ends ~08:15']],
  ['it', ['1 · A · poi serve il tuo sì · fine ~08:06', '2 · 30 min dopo il tuo sì', '3 · in coda · fine ~08:21'], ['1 · A · aspetta il tuo sì', '2 · 30 min dopo il tuo sì', '3 · pronto a partire · fine ~08:15']],
] as const) test(`${lang}: a row says that its task needs a yes, and one after it how long after`, () => {
  expect(rowsOf(sourceOf({ tasks: ASKING, runs: [run('a', 'Orders')] }, 900, LOOKS[lang]))).toEqual([...atWork])
  // Now can be the yes: Prices 08:05-08:15, Export 08:20-08:30.
  expect(rowsOf(sourceOf({ tasks: ASKING, runs: DELIVERED }, 900, LOOKS[lang]))).toEqual([...delivered])
})

test('what waits for the user is violet, the bar of what comes after a yes too, and nothing else is', () => {
  const source = sourceOf({ tasks: ASKING, runs: [run('a', 'Orders')] }, 900)
  expect(labelsOf(source).filter(l => l.fill === VIOLET).map(l => l.text)).toEqual(['1 · A · then your yes · ends ~08:06', '2 · 30 min after your yes'])
  // Its bar, and the key's.
  expect(source.match(new RegExp(`fill="${VIOLET}"[^>]*stroke-dasharray`, 'g'))).toHaveLength(2)
  expect(sourceOf()).not.toContain(VIOLET)
})

test('a task between two yeses says both, and only what it asks where there is no room', () => {
  const tasks = [ASKING[0]!, { ...task('Export', [1]), asks: true as const }, task('Guide', [2])]
  // Export 08:05-08:15, Guide 08:20-08:30, which counts from the yes on Export.
  const over = { tasks, runs: DELIVERED }
  expect(rowsOf(sourceOf(over, 900))).toEqual(['1 · A · waits for your yes', '2 · then your yes · 15 min after your yes', '3 · 15 min after your yes'])
  expect(rowsOf(sourceOf(over, 240))).toEqual(['1 · A · waits for your yes', '2 · then your yes', '3 · yes + 15 min'])
})

test('a task to do again after a yes still says so', () => {
  const tasks = [...ASKING.slice(0, 2), task('Guide', [2])]
  const runs = [...DELIVERED, run('b', 'Guide', { ...done(-9, -5), state: 'failed' })]
  expect(rowsOf(sourceOf({ tasks, runs }, 900))[2]).toBe('3 · B · to do again · 30 min after your yes')
})

test('once a task that waits for the yes has begun, no row speaks of it', () => {
  const source = sourceOf({ tasks: ASKING, runs: [...DELIVERED, run('b', 'Export')] }, 900)
  expect(rowsOf(source)).toEqual(['1 · A · delivered', '2 · B · at work · ends ~08:06', '3 · in line · ends ~08:21'])
  expect(source).not.toContain(VIOLET)
})

for (const [lang, said] of [['en', '~7 h after your yes'], ['it', '~7 h dopo il tuo sì']] as const) for (const W of [340, 430, 900]) test(`${lang} at ${W} px: a plan that ends after a yes says about how long after`, () => {
  // Five minutes and 412: 6 h 57 min, to the half hour.
  const over = { tasks: ASKING.slice(0, 2), runs: DELIVERED, durations: { careful: [412 * MIN] } }
  expect(textsOf(sourceOf(over, W, LOOKS[lang]))).toContain(said)
  expect(textsOf(sourceOf(over, W, LOOKS[lang])).some(t => t.startsWith('2 · 6 h 57 min'))).toBe(true)
})

for (const [lang, said, row] of [['en', '~yes + 7h', '2 · yes + 6 h 57 min'], ['it', '~sì + 7h', '2 · sì + 6 h 57 min']] as const) test(`${lang}: a narrow panel says it in short, whole and with the number of the task`, () => {
  const texts = textsOf(sourceOf({ tasks: ASKING.slice(0, 2), runs: DELIVERED, durations: { careful: [412 * MIN] } }, 240, LOOKS[lang]))
  expect(texts).toContain(said)
  expect(texts).toContain(row)
})

for (const [lang, said] of [['en', '~2 h 10 min after your yes'], ['it', '~2 h 10 min dopo il tuo sì']] as const) test(`${lang}: a panel 340 wide has the whole of a longer one too`, () => {
  expect(textsOf(sourceOf({ tasks: ASKING.slice(0, 2), runs: DELIVERED, durations: { careful: [125 * MIN] } }, 340, LOOKS[lang]))).toContain(said)
})

/** The times on the axis, and where its lines are. */
const axisOf = (source: string) => ({ times: textsOf(source).filter(t => /^\d\d:\d\d$/.test(t)),
  lines: [...source.matchAll(/<path d="M([\d.]+) [^"]*" stroke="#fff" opacity="\.07"/g)].map(m => Number(m[1])) })

for (const lang of ['en', 'it'] as const) for (const W of [240, 430, 900]) test(`${lang} at ${W} px: past what needs no yes the axis has lines and no times`, () => {
  // Orders ends at 08:56 and Export, five minutes later and an hour long, at 10:01, had the yes come at once.
  const over = { tasks: ASKING.slice(0, 2), runs: [run('a', 'Orders')], durations: { careful: [60 * MIN] } }
  const source = sourceOf(over, W, LOOKS[lang])
  const { times, lines } = axisOf(source)
  expect(times[0]).toBe('07:56')
  expect(times.filter(t => t > '08:56')).toEqual([])
  const yes = dashedOf(source).filter(b => b.x > 45).at(-1)!
  expect(lines.some(x => isNear(x, yes.x + yes.w))).toBe(true)
  expect(troubles(source, W)).toEqual([])
})

test('once the task that asks is delivered the times stop at the present', () => {
  // Orders was at work from 07:40 to 07:50; Export would go from 08:05 to 09:05.
  const { times } = axisOf(sourceOf({ tasks: ASKING.slice(0, 2), runs: DELIVERED, durations: { careful: [60 * MIN] } }, 900))
  expect(times.length).toBeGreaterThan(1)
  expect(times.filter(t => t > '08:00')).toEqual([])
})

test('the axis has the time of the end when what ends last needs no yes', () => {
  const tasks = [ASKING[0]!, task('Export', [1], 'light'), task('Prices', [], 'heavy')]
  const runs = [run('a', 'Orders'), run('b', 'Prices', { figure: 'heavy' })]
  expect(axisOf(sourceOf({ tasks, runs, durations: { careful: [10 * MIN], light: [2 * MIN], heavy: [60 * MIN] } }, 900)).times).toContain('08:56')
})

test('a plan whose last task needs no yes keeps its range', () => {
  // Export ends at 08:13, five minutes after Orders and two long; Prices, at work beside them, 56 minutes from now.
  const tasks = [ASKING[0]!, task('Export', [1], 'light'), task('Prices', [], 'heavy')]
  const runs = [run('a', 'Orders'), run('b', 'Prices', { figure: 'heavy' })]
  const texts = textsOf(sourceOf({ tasks, runs, durations: { careful: [10 * MIN], light: [2 * MIN], heavy: [60 * MIN] } }))
  expect(texts).toContain('08:40–09:40')
  expect(texts).toContain('2 · 7 min after your yes')
})

for (const lang of ['en', 'it'] as const) test(`${lang}: the key of the violet bars is there only with one of them`, () => {
  const keyOf = (over: Partial<GanttInput>) => textsOf(sourceOf(over, 430, LOOKS[lang])).includes(YES_KEY[lang])
  expect(keyOf({ tasks: ASKING, runs: DELIVERED })).toBe(true)
  // Nothing waits for the yes; a plan with none; and no times.
  expect([keyOf({ tasks: [ASKING[0]!, ASKING[2]!], runs: DELIVERED }), keyOf({}), keyOf({ tasks: ASKING, runs: [], durations: {} })]).toEqual([false, false, false])
})

for (const [lang, said] of [
  ['en', 'Plan ends ~20 min after your yes, Cost 9.40 $ · 3 → 2 · then your yes: 4 · waits for your yes: 1 · after your yes: 2 (21 min)'],
  ['it', 'Fine del piano ~20 min dopo il tuo sì, Costo 9.40 $ · 3 → 2 · poi serve il tuo sì: 4 · aspetta il tuo sì: 1 · dopo il tuo sì: 2 (21 min)'],
] as const) test(`${lang}: the alternative text says what needs a yes and what comes after one`, () => {
  // Prices and Guide are at work until 08:06; Export has the place that Prices leaves, 08:11-08:21.
  const tasks = [...ASKING, { ...task('Guide'), asks: true as const }]
  expect(gantt(input({ tasks, runs: [...DELIVERED, run('b', 'Prices'), run('c', 'Guide')] }), 430, LOOKS[lang], AT).alt).toContain(said)
})

for (const lang of ['en', 'it'] as const) for (const W of [240, 340, 430]) test(`${lang} at ${W} px: what is said of a yes stays inside and over nothing`, () => {
  const long = longPlan(12).map((t, i) => ({ ...t, ...(i % 3 ? {} : { asks: true as const }), ...(i % 2 ? { size: 'XL' as const } : {}) }))
  const crew = long.slice(0, 2).map((t, i) => run(`w${i}`, t.title, i ? {} : done(-60, -40)))
  const entry = { id: 'BKLG-012', title: 'Orders', isFound: true, cost: '$148', current: 'P1', phases: [{ name: 'P1', label: 'Forms', state: 'active' }], next: [] } as unknown as NonNullable<GanttInput['entry']>
  for (const plan of [{ tasks: ASKING, runs: DELIVERED }, { tasks: ASKING, runs: [run('a', 'Orders')] }, { tasks: ASKING, runs: [] }, { tasks: long, runs: crew }]) {
    for (const minutes of [10, 125, 700]) for (const over of [{}, { entry }]) {
      const source = sourceOf({ ...plan, ...over, durations: { careful: [minutes * MIN] } }, W, LOOKS[lang])
      expect(labelsOf(source).some(l => l.fill === VIOLET)).toBe(true)
      expect(troubles(source, W)).toEqual([])
      // The bars begin where the texts of the rows end.
      const rows = labelsOf(source).filter(l => /^\d+ .*·/.test(l.text))
      expect(Math.max(...rows.map(l => l.r))).toBeLessThan(Math.min(...dashedOf(source).filter(b => b.x > 45).map(b => b.x), nowOf(source)))
    }
    expect(troubles(sourceOf({ ...plan, durations: {} }, W, LOOKS[lang]), W)).toEqual([])
  }
})

for (const W of WIDTHS) {
  test(`a still worker's words are whole and amber on its row at ${W}, with no stub of its number before them`, () => {
    const note = 'nessun segno da 59 min'
    const source = sourceOf({ tasks: [task('Orders')], runs: [run('a', 'Orders', { note, isStill: true })] }, W, LOOKS.it)
    const [said] = labelsOf(source).filter(l => l.text.includes(note))
    expect(said?.fill).toBe('#f0b849')
    expect(said?.text).not.toContain('…')
    expect(troubles(source, W)).toEqual([])
  })
}
