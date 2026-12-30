// The entry's drawings, all through the Gantt that puts them together.
import { expect, test } from 'claude-code/testing'

import type { EntryPhase } from '../types'
import { AT, CIRCUIT_WORDS, dashedOf, done, labelsOf, longPlan, MIN, PLAIN, run, strangers, task, textsOf, troubles, WIDTHS } from './drawings.fixture'
import { gantt, GANTT_WORDS } from './gantt'
import type { GanttInput, GanttLook } from './gantt'
import type { FoundEntry } from './phases'
import { SOURCE_LIMIT } from './sketch'

const LOOK: GanttLook = { ...PLAIN, words: { ...CIRCUIT_WORDS.en, ...GANTT_WORDS.en } }
const LOOKS = { en: LOOK, it: { ...PLAIN, words: { ...CIRCUIT_WORDS.it, ...GANTT_WORDS.it } } }

// Orders is delivered, Check is at work, Export comes after it.
const TASKS = [task('Orders'), task('Check', [1]), task('Export', [2])]
const RUNS = [run('a', 'Orders', { ...done(-20, -10), isLive: false }), run('b', 'Check')]
const PHASES: EntryPhase[] = [
  { name: 'P1', label: 'Read the orders', state: 'done' }, { name: 'P2', label: 'Store them', state: 'verify' }, { name: 'P3', label: 'Check them', state: 'active' },
  { name: 'P4', label: 'Print labels', state: 'dropped' }, { name: 'P5', label: 'Send them', state: 'planned' },
]
const NEXT: FoundEntry['next'] = [{ id: 'BKLG-004', title: 'Count the stock', priority: 'high' }, { id: 'BKLG-003', title: 'Tidy the shelves', priority: 'low' }, { id: 'BKLG-009', title: 'Paint the door' }]
const ENTRY: FoundEntry = { id: 'BKLG-001', isFound: true, title: 'Order desk', current: 'P3', cost: '$148', phases: PHASES, next: NEXT }

const drawn = (over: Partial<FoundEntry> = {}, W = 340, input: Partial<GanttInput> = {}, look = LOOK, at = AT) =>
  gantt({ tasks: TASKS, runs: RUNS, durations: { careful: [10 * MIN] }, lead: 'Opus 5.6 · high', cost: '9.40 $', entry: { ...ENTRY, ...over }, ...input }, W, look, at)
const sourceOf = (...args: Parameters<typeof drawn>) => drawn(...args).source
const without = (W = 340, input: Partial<GanttInput> = {}) => gantt({ tasks: TASKS, runs: RUNS, durations: { careful: [10 * MIN] }, lead: 'Opus 5.6 · high', cost: '9.40 $', ...input }, W, LOOK, AT)

const phases = (n: number, stateOf: (i: number) => EntryPhase['state'] = () => 'planned'): EntryPhase[] =>
  Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, label: `Step ${i + 1}`, state: stateOf(i) }))
const middleOf = (source: string, text: string) => {
  const label = labelsOf(source).find(l => l.text === text)
  return label ? (label.x + label.r) / 2 : NaN
}
/** Where the discs of one kind are. */
const discsOf = (source: string, marks: RegExp) => [...source.matchAll(/<circle cx="([\d.]+)" cy="[\d.]+" (r="[^/]*)\/>/g)].filter(([, , look = '']) => marks.test(look)).map(([, x]) => Number(x))
const DONE = /^r="10" fill="#3aa97c"/
const VERIFY = /stroke="#b79cff"/
const RINGED = /^r="11" .*stroke="#8fc4ff"/
const DASHED = /^r="9" .*stroke-dasharray/
/** How far the line of the stops is solid, and where its dashes end. */
const lineOf = (source: string) => ({
  solidTo: Number(/<path d="M30 [\d.]+H([\d.]+)" stroke="#3aa97c"/.exec(source)?.[1] ?? 30), dashedTo: Number(/H([\d.]+)" stroke="#6f7f86" stroke-width="3"/.exec(source)?.[1] ?? NaN) })
/** The names under the stops and the pills between them, from left to right. */
const stopsOf = (source: string) => {
  const names = labelsOf(source).filter(l => /^P\d+$/.test(l.text))
  const folds = labelsOf(source).filter(l => /^\+\d+$/.test(l.text))
  return [...names, ...folds].sort((a, b) => a.x + a.r - b.x - b.r).map(l => l.text)
}
const frameOf = (source: string) => {
  const [, top, pointsAt, bottom] = /<path d="M9 ([\d.]+)a6 6 0 0 1 6 -6H([\d.]+)l8-8 8 8H.*?V([\d.]+)a/.exec(source) ?? []
  return top ? { top: Number(top) - 6, pointsAt: Number(pointsAt) + 8, bottom: Number(bottom) + 6 } : undefined
}

test('the card says the entry, how many phases are done, when this one ends and what the entry cost', () => {
  const texts = textsOf(sourceOf())
  // Check ends at 08:06 and Export, five minutes later, at 08:21: from 15 to 38 minutes away.
  for (const said of ['Order desk', 'BKLG-001', 'Phases', '1 of 4', 'Phase ends', '08:15–08:40', 'Entry cost', '$148']) expect(texts).toContain(said)
  for (const gone of ['Orchestrator', 'Opus 5.6 · high', 'Delivered', 'Plan ends', '9.40 $']) expect(texts).not.toContain(gone)
})

test('an entry with no cost known has no cost, the flow\'s own neither', () => {
  const texts = textsOf(sourceOf({ cost: undefined }))
  expect(texts).toContain('Phase ends')
  expect(texts).not.toContain('Entry cost')
  expect(texts).not.toContain('9.40 $')
})

test('once every task is delivered the card says when it ended', () => {
  const texts = textsOf(sourceOf({}, 340, { tasks: TASKS.slice(0, 1), runs: RUNS.slice(0, 1) }))
  expect(texts).toContain('Ended')
  expect(texts).toContain('07:50')
  expect(texts).not.toContain('Phase ends')
})

test('what is to verify stands beside the count where there is room, else on its own line, at every width', () => {
  expect(textsOf(sourceOf({}, 900))).toContain('1 of 4 · 1 to verify')
  for (const W of [240, 340, 430]) {
    const texts = textsOf(sourceOf({}, W))
    expect([W, texts.includes('1 of 4'), texts.includes('1 to verify')]).toEqual([W, true, true])
  }
  expect(textsOf(sourceOf({ phases: phases(3) })).join(' ')).not.toContain('to verify')
})

test('each state has a stop of its own look, and a dropped phase has none', () => {
  const source = sourceOf()
  expect(stopsOf(source)).toEqual(['P1', 'P2', 'P3', 'P5'])
  expect(discsOf(source, DONE)).toEqual([30])
  expect(discsOf(source, VERIFY)).toEqual([123.3])
  expect(Math.abs(middleOf(source, '?') - 123.3)).toBeLessThan(.1)
  expect(discsOf(source, RINGED)).toEqual([216.7])
  expect(discsOf(source, DASHED)).toEqual([310])
  expect(lineOf(source)).toEqual({ solidTo: 216.7, dashedTo: 310 })
})

test('the halo moves in the layer above and is not in the source', () => {
  const { source, actorsAt } = drawn()
  expect(actorsAt(5000).source).toContain('<circle cx="216.7"')
  expect(actorsAt(5000).source).toContain('class="gt-halo"')
  expect(actorsAt(5000).source).toContain('@media (prefers-reduced-motion:reduce){*{animation:none!important}}')
  expect(source).not.toContain('gt-halo')
  expect(drawn({ current: undefined }).actorsAt(5000).source).not.toContain('gt-halo')
})

test('the phase under way is the one the flow names, whatever its row says', () => {
  for (const [current, x] of [['P1', 30], ['P2', 123.3], ['p5', 310]] as const) {
    const source = sourceOf({ current })
    expect([current, frameOf(source)?.pointsAt]).toEqual([current, x])
    expect(discsOf(source, RINGED)).toContain(x)
    expect(lineOf(source).solidTo).toBe(x)
  }
  // The count stays the table's.
  expect(textsOf(sourceOf({ current: 'P1' }))).toContain('1 of 4')
})

test('the disc under way fills with the share of its tasks delivered', () => {
  const pie = /<path d="M216\.7 ([\d.]+)V[\d.]+A11 11 0 (\d) 1 ([\d.]+) ([\d.]+)z" fill="#5b93c9"\/>/
  // One of three: 120 degrees from the top, less than half of the disc.
  const [, y, isLarge, x, endY] = pie.exec(sourceOf()) ?? []
  expect([isLarge, x, (Number(endY) - Number(y)).toFixed(1)]).toEqual(['0', '226.2', '5.5'])
  expect(sourceOf({}, 340, { runs: [] })).not.toMatch(/fill="#5b93c9"/)
  expect(sourceOf({}, 340, { tasks: TASKS.slice(0, 1), runs: RUNS.slice(0, 1) })).toContain('r="11" fill="#5b93c9"/>')
})

test('the exact name wins over the one that differs in case', () => {
  const twins: EntryPhase[] = [{ name: 'p1', label: 'low', state: 'planned' }, { name: 'P1', label: 'high', state: 'planned' }]
  expect(frameOf(sourceOf({ phases: twins, current: 'p1' }))?.pointsAt).toBe(30)
  expect(frameOf(sourceOf({ phases: twins, current: 'P1' }))?.pointsAt).toBe(310)
})

test('with no phase named, or one that has no stop, nothing is under way: no pointer, no halo, the Gantt as it is alone', () => {
  for (const current of [undefined, 'P9', 'P4']) {
    const source = sourceOf({ current })
    expect(frameOf(source)).toBeUndefined()
    expect(textsOf(source)).toContain('Plan over time')
    expect(textsOf(source)).not.toContain('P3 Check them')
    // P3 is started, and drawn so; the line is solid up to the last one done or to verify.
    expect(discsOf(source, RINGED)).toEqual([216.7])
    expect(lineOf(source)).toEqual({ solidTo: 123.3, dashedTo: 310 })
  }
})

test('where the stops have room their names say what they are about', () => {
  expect(textsOf(sourceOf({}, 900))).toContain('P2 Store them')
  expect(textsOf(sourceOf({}, 340))).not.toContain('P2 Store them')
})

test('forty-seven phases fold around the one under way, at the narrowest width too', () => {
  const table = phases(47, i => (i < 19 ? 'done' : 'planned'))
  const stops = (current: string | undefined, W: number) => stopsOf(sourceOf({ phases: table, current }, W))
  expect(stops('P20', 240)).toEqual(['+19', 'P20', 'P21', '+26'])
  expect(stops('P20', 340)).toEqual(['+17', 'P18', 'P19', 'P20', 'P21', 'P22', '+25'])
  expect(stops('P1', 240)).toEqual(['P1', 'P2', 'P3', '+44'])
  expect(stops('P47', 240)).toEqual(['+44', 'P45', 'P46', 'P47'])
  // A lone phase keeps its own place instead of a pill.
  expect(stops('P3', 240)).toEqual(['+2', 'P3', 'P4', '+43'])
  // With none under way, around the first one not done.
  expect(stops(undefined, 240)).toEqual(['+19', 'P20', 'P21', '+26'])
  expect(stopsOf(sourceOf({ phases: phases(47, () => 'done'), current: undefined }, 240))).toEqual(['+44', 'P45', 'P46', 'P47'])
  expect(textsOf(sourceOf({ phases: table, current: 'P20' }, 240))).toContain('19 of 47')
})

test('stops fold only when they no longer fit at 46 pixels each', () => {
  expect(stopsOf(sourceOf({ phases: phases(7), current: 'P1' }, 340))).toHaveLength(7)
  expect(stopsOf(sourceOf({ phases: phases(8), current: 'P1' }, 340))).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', '+2'])
})

test('a finished phase folded at the far end keeps the line solid up to its pill', () => {
  const table = phases(12, i => (i === 10 ? 'verify' : 'planned'))
  expect(lineOf(sourceOf({ phases: table, current: undefined }, 240)).solidTo).toBe(210)
})

for (const W of WIDTHS) test(`at ${W} px the frame holds the phase's heading and every row, and points at its stop`, () => {
  const { source, zones: all, height } = drawn({}, W)
  const zones = all.filter(z => z.opens === 'worker')
  const frame = frameOf(source)!
  const stopX = middleOf(source, W < 430 ? 'P3' : 'P3 Check them')
  const held = labelsOf(source).filter(l => l.y > frame.top && l.y < frame.bottom)
  expect(Math.abs(frame.pointsAt - discsOf(source, RINGED)[0]!)).toBeLessThan(.2)
  expect(Math.abs(stopX - frame.pointsAt)).toBeLessThan(.2)
  for (const said of ['P3 Check them', 'now', '08:21', 'Export']) expect(held.map(l => l.text)).toContain(said)
  expect(textsOf(source)).not.toContain('Plan over time')
  for (const l of held) expect([l.text, l.x >= 9 && l.r <= W - 9]).toEqual([l.text, true])
  for (const bar of dashedOf(source)) expect(bar.x + bar.w).toBeLessThanOrEqual(W - 9)
  expect(zones.map(z => z.label)).toEqual(['A: Orders', 'B: Check'])
  for (const [i, z] of zones.entries()) {
    const title = labelsOf(source).find(l => l.text === ['Orders', 'Check'][i])!
    expect(title.top >= z.y && title.bottom <= z.y + z.h && z.x >= 9 && z.x + z.w <= W - 9 && z.y + z.h <= frame.bottom).toBe(true)
  }
  // The key of the colors is under it.
  expect(labelsOf(source).find(l => l.text === 'estimate')!.top).toBeGreaterThan(frame.bottom)
  expect(height).toBeGreaterThan(frame.bottom)
})

for (const lang of ['en', 'it'] as const) for (const W of WIDTHS) test(`${lang} at ${W} px: the mark of the present covers no time of the frame`, () => {
  const late = [RUNS[0]!, run('b', 'Check', { startedAt: AT - 25 * MIN })]
  for (const runs of [RUNS, late, []]) {
    const source = sourceOf({}, W, { runs }, LOOKS[lang])
    const [, x, w] = /<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="15" fill="#ffffff"/.exec(source) ?? []
    const [from, to] = [Number(x), Number(x) + Number(w)]
    const word = LOOKS[lang].words.now
    const line = labelsOf(source).find(l => l.text === word)?.y
    const times = labelsOf(source).filter(l => l.y === line && l.text !== word)
    expect(times.length).toBeGreaterThan(0)
    expect(times.filter(l => l.x < to + 2 && l.r > from - 2).map(l => l.text)).toEqual([])
    expect(from >= 9 && to <= W - 9).toBe(true)
  }
})

test('the entrance covers each row where it is now, in the color of the frame', () => {
  const { zones, actorsAt } = drawn()
  const covers = [...actorsAt(0).source.matchAll(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="38" fill="(#\w+)" class="gt-wipe"/g)]
  expect(covers.map(c => c[2])).toEqual(['#152f3b', '#0e2935', '#152f3b'])
  expect(covers.slice(0, 2).map(c => Number(c[1]))).toEqual(zones.filter(z => z.opens === 'worker').map(z => z.y))
})

test('an entry with no table has its card over the Gantt as it is alone: no line, no phase count', () => {
  for (const none of [[], phases(2, () => 'dropped')]) {
    const source = sourceOf({ phases: none })
    const texts = textsOf(source)
    for (const said of ['Order desk', 'BKLG-001', 'Delivered', '1 of 3', 'Plan ends', 'Entry cost', '$148', 'Plan over time', 'Next, in the backlog']) expect(texts).toContain(said)
    for (const gone of ['Entry phases', 'Phases', 'Phase ends']) expect(texts).not.toContain(gone)
    expect(frameOf(source)).toBeUndefined()
  }
})

test('an entry the backlog does not have leaves the drawing as it was, with one line that says so', () => {
  const entry = { id: 'BKLG-012', isFound: false } as const
  const [plain, missing] = [without(), without(340, { entry })]
  const line = 'BKLG-012 is not in the backlog'
  expect(textsOf(missing.source).filter(t => t !== line)).toEqual(textsOf(plain.source))
  expect(textsOf(missing.source)).toContain(line)
  expect(missing.height - plain.height).toBe(20)
  expect(missing.zones).toEqual(plain.zones.map(z => ({ ...z, y: z.y + 20 })))
  expect(missing.alt).toContain(line)
})

test('what comes next: at most three, with its id, title and priority; the priority goes first when there is no room', () => {
  const texts = textsOf(sourceOf())
  expect(texts.slice(texts.indexOf('Next, in the backlog'))).toEqual(['Next, in the backlog', 'BKLG-004', 'Count the stock', 'high', 'BKLG-003', 'Tidy the shelves', 'low', 'BKLG-009', 'Paint the door'])
  const narrow = textsOf(sourceOf({}, 240))
  expect(narrow.slice(narrow.indexOf('Next, in the backlog'))).toEqual(['Next, in the backlog', 'BKLG-004', 'Count the stock', 'BKLG-003', 'Tidy the shelves', 'BKLG-009', 'Paint the door'])
  expect(textsOf(sourceOf({ next: [...NEXT, { id: 'BKLG-010', title: 'Fourth' }] }))).not.toContain('Fourth')
  expect(textsOf(sourceOf({ next: [] }))).not.toContain('Next, in the backlog')
})

test('an entry with nothing planned yet still shows its phases and what comes next', () => {
  for (const current of ['P3', undefined]) {
    const texts = textsOf(sourceOf({ current }, 340, { tasks: [], runs: [] }))
    for (const said of ['Order desk', 'Entry phases', 'Nothing to show yet', 'Next, in the backlog']) expect(texts).toContain(said)
  }
})

test('in Italian its words are Italian', () => {
  const texts = textsOf(sourceOf({}, 340, {}, LOOKS.it))
  for (const said of ['Fasi della voce', 'Fasi', 'Fine fase', 'Costo voce', '1 da verificare', 'Poi, nel backlog', 'alta', 'bassa']) expect(texts).toContain(said)
  expect(textsOf(gantt({ tasks: TASKS, runs: RUNS, durations: {}, lead: '', entry: { id: 'BKLG-012', isFound: false } }, 340, LOOKS.it, AT).source)).toContain('BKLG-012 non è nel backlog')
})

test('the alternative text names the entry, the count and the phase under way', () => {
  expect(drawn().alt).toBe('BKLG-001 Order desk: Phases 1 of 4, Phase ends 08:15–08:40, Entry cost $148, 1 to verify · P3 Check them · 2 → 3')
})

const LONG = 'MOVE EVERY ORDER OF THE WAREHOUSE TO THE NEW MODEL, THEN CHECK THE WIDGETS AND THE LABELS ONE BY ONE'
for (const lang of ['en', 'it'] as const) for (const W of WIDTHS) test(`${lang} at ${W} px: every text of an entry inside, none over another`, () => {
  const wordy = (n: number) => phases(n, i => (['done', 'verify', 'active', 'planned', 'done'] as const)[i % 5] ?? 'planned').map(p => ({ ...p, label: LONG }))
  const cases: [Partial<FoundEntry>, Partial<GanttInput>?][] = [[{}], [{ current: 'P1' }], [{ current: 'P5' }], [{ current: undefined }], [{ phases: [] }], [{ next: [] }], [{}, { durations: {} }], [{}, { tasks: [], runs: [] }], [{}, { tasks: longPlan(48) }],
    ...[1, 2, 3, 6, 47].map((n): [Partial<FoundEntry>] => [{ phases: wordy(n), current: `P${n}`, title: LONG, cost: '$12.345,67', next: NEXT.map(e => ({ ...e, title: LONG })) }]),
    [{ id: `WAREHOUSE-${'0'.repeat(40)}1`, phases: wordy(9).map(p => ({ ...p, name: `Phase ${p.name}` })), current: undefined }]]
  for (const [over, input] of cases) {
    const source = sourceOf(over, W, input, LOOKS[lang])
    expect(labelsOf(source).length).toBeGreaterThan(5)
    expect(troubles(source, W)).toEqual([])
  }
  for (const id of ['BKLG-012', `WAREHOUSE-${'0'.repeat(80)}1`]) {
    const { source } = gantt({ tasks: TASKS, runs: RUNS, durations: {}, lead: 'Opus 5.6 · high', entry: { id, isFound: false } }, W, LOOKS[lang], AT)
    expect(textsOf(source).some(t => t.startsWith(id.slice(0, 8)))).toBe(true)
    expect(troubles(source, W)).toEqual([])
  }
})

test('what the backlog\'s file writes cannot open a tag', () => {
  const bad = '"><script>&'
  const source = sourceOf({ id: bad, title: bad, cost: bad, current: bad, phases: [{ name: bad, label: bad, state: 'active' }], next: [{ id: bad, title: bad, priority: 'high' }] }, 900)
  expect(source).not.toContain('<script>')
  expect(source).toContain('&lt;script&gt;')
  expect(without(340, { entry: { id: bad, isFound: false } }).source).not.toContain('<script>')
})

test('a long plan drops the same things with an entry, and stays within the limit whole', () => {
  const { source, actorsAt } = drawn({ phases: phases(47), current: 'P20' }, 430, { tasks: longPlan(900), runs: [] })
  expect(Math.max(source.length, actorsAt(0).source.length)).toBeLessThanOrEqual(SOURCE_LIMIT)
  for (const said of ['and 860 more', 'P20 Step 20', 'Next, in the backlog']) expect(textsOf(source)).toContain(said)
  const frame = frameOf(source)!
  expect(labelsOf(source).find(l => l.text === 'and 860 more')!.bottom).toBeLessThan(frame.bottom)
})

test('the source is the same within a minute, and its names are its own', () => {
  const { source, actorsAt } = drawn()
  expect(sourceOf({}, 340, {}, LOOK, AT + 59_999)).toBe(source)
  expect(drawn({}, 340, {}, LOOK, AT + 5 * MIN).actorsAt(5000).source).toBe(actorsAt(5000).source)
  expect([...strangers(source, 'gt-'), ...strangers(actorsAt(0).source, 'gt-')]).toEqual([])
  expect(source.match(/<svg/g)).toHaveLength(1)
})

test('the overview uses the phase colors without picking a phase, and skips strips with no stops', () => {
  const { source, actorsAt, alt } = without(340, { overview: {
    active: [{ id: ENTRY.id, title: ENTRY.title, phases: PHASES }, { id: 'BKLG-002', title: 'No table', phases: [] },
      { id: 'BKLG-006', title: 'Dropped only', phases: PHASES.filter(p => p.state === 'dropped') }],
    moreActive: 2, next: NEXT,
  } })
  const texts = textsOf(source)
  expect(texts.slice(texts.indexOf('This flow is not linked to an entry'))).toEqual([
    'This flow is not linked to an entry', 'Under way, in the backlog', 'BKLG-001', 'Order desk', 'Phases 1 of 4 · 1 to verify',
    'BKLG-002', 'No table', 'BKLG-006', 'Dropped only', '+2 more', 'Next, in the backlog',
    'BKLG-004', 'Count the stock', 'high', 'BKLG-003', 'Tidy the shelves', 'low', 'BKLG-009', 'Paint the door',
  ])
  for (const [i, color] of ['#3aa97c', '#b79cff', '#8fc4ff', '#6f7f86'].entries()) {
    expect(source).toContain(`<path d="M${4 * i} 0h3" stroke="${color}" stroke-width="6"/>`)
  }
  expect(source.match(/M\d+ 0h3/g)).toHaveLength(4)
  expect(frameOf(source)).toBeUndefined()
  expect(actorsAt(0).source).not.toContain('gt-halo')
  expect(alt).toContain('BKLG-001 Order desk · BKLG-002 No table · BKLG-006 Dropped only')
})

for (const W of [240, 340, 860]) test(`at ${W} px many overview blocks leave their full count room`, () => {
  const table = phases(120, i => i < 40 ? 'done' : i < 100 ? 'verify' : 'planned')
  const active = [1, 2, 3].map(n => ({ id: `BKLG-00${n}`, title: 'Move the orders to the new warehouse', phases: table }))
  for (const lang of ['en', 'it'] as const) {
    const look = LOOKS[lang]
    const { source, actorsAt } = gantt({
      tasks: [], runs: [], durations: {}, lead: '', overview: { active, moreActive: 5, next: NEXT },
    }, W, look, AT)
    const count = lang === 'en' ? 'Phases 40 of 120 · 60 to verify' : 'Fasi 40 di 120 · 60 da verificare'
    const labels = labelsOf(source).filter(l => l.text === count)
    expect(labels).toHaveLength(3)
    const strips = [...source.matchAll(/translate\(([\d.]+) [\d.]+\) scale\(([\d.e-]+) 1\)/g)]
    expect(strips).toHaveLength(3)
    for (const [i, [, x, scale]] of strips.entries()) {
      expect(Number(scale)).toBeGreaterThan(0)
      expect(Number(x) + Number(scale) * 4 * table.length).toBeLessThan(labels[i]?.x ?? 0)
    }
    expect(source.match(/M\d+ 0h3/g)).toHaveLength(3 * table.length)
    expect(textsOf(source)).toContain(lang === 'en' ? '+5 more' : '+5 altre')
    expect(troubles(source, W)).toEqual([])
    expect(Math.max(source.length, actorsAt(0).source.length)).toBeLessThanOrEqual(SOURCE_LIMIT)
  }
})

test('entries whose titles start alike can be told apart in a narrow panel, and nothing overlaps', () => {
  const starts = 'orders and stock: '
  const rows = ['the first delivery', 'a second warehouse', 'count what is left'].map((end, i) => ({ id: `BKLG-00${i + 1}`, title: starts + end }))
  const { source } = without(340, { overview: { active: rows.map(r => ({ ...r, phases: PHASES })), moreActive: 0, next: rows } })
  const words = textsOf(source).join(' ')
  for (const { title } of rows) expect(words.split(title.slice(-8))).toHaveLength(3)
  expect(troubles(source, 340)).toEqual([])
})

for (const lang of ['en', 'it'] as const) test(`the entry's size stands beside its id, in full in the alternative text (${lang})`, () => {
  const full = lang === 'en' ? 'Size L' : 'Taglia L'
  for (const W of WIDTHS) {
    const { source, alt, height } = drawn({ size: 'L' }, W, {}, LOOKS[lang])
    expect(textsOf(source)).toContain('BKLG-001 · L')
    expect(alt).toContain(`BKLG-001 Order desk: ${full}, `)
    expect(height).toBe(drawn({}, W, {}, LOOKS[lang]).height)
    expect(troubles(source, W)).toEqual([])
  }
})

test('the phase the flow names with its size is that phase', () => {
  expect(frameOf(sourceOf({ current: 'P5 (M)' }))?.pointsAt).toBe(310)
})
