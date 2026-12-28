import { expect, test } from 'claude-code/testing'

import { boardOf, circuit, isDrawable, layoutOf, SOURCE_LIMIT } from './circuit'
import type { CircuitLook, CircuitRun, CircuitTask, CircuitWords } from './circuit'
import { DRESSES } from './themes'
import { figureCss, figureSvg } from './register'
import { textWidth } from './text'

const WORDS: CircuitWords = {
  lead: 'Orchestrator', messages: 'Messages', outside: 'Outside the plan', ready: 'ready to start', round: 'round',
  waitsFor: tasks => `waits for ${tasks}`, folded: n => `${n} finished`, tally: (done, all, workers, reuses) => `${done}/${all} delivered · ${workers} workers · ${reuses} reuses`,
  task: 'new task', again: 'another round', delivered: 'delivered', failed: 'failed',
}
const LOOK: CircuitLook = { lead: 'Opus 5.5 · high', words: WORDS, css: figureCss(null), figure: (name, isWalking) => figureSvg(name, null, isWalking, 1) }
const FACE = { tag: 'careful', color: '#BA7517', model: 'Opus 5.5 · high', figure: 'careful' }

const task = (title: string, after: number[] = [], over: Partial<CircuitTask> = {}): CircuitTask => ({ ...FACE, key: title.toLowerCase(), title, after, ...over })
const run = (worker: string, title: string, over: Partial<CircuitRun> = {}): CircuitRun => ({
  ...FACE, key: title.toLowerCase(), title, worker, isLive: true, state: 'running', startedAt: 1000, round: 1, note: '', count: '', progress: null, ...over })
const DONE = { state: 'done', startedAt: 1000, endedAt: 5000, note: 'delivered', progress: 1 } as const

const PLAN = [task('Orders'), task('Export', [1]), task('Guide', [1, 2])]
const chipsOf = (tasks: CircuitTask[], runs: CircuitRun[]) => boardOf(tasks, runs, WORDS).chips

test('a planned task names the tasks it still waits for, and is ready once they are delivered', () => {
  expect(chipsOf(PLAN, []).map(c => [c.state, c.note])).toEqual([['planned', 'ready to start'], ['planned', 'waits for 1'], ['planned', 'waits for 1, 2']])
  expect(chipsOf(PLAN, [run('w', 'Orders', DONE)]).map(c => c.note)).toEqual(['delivered', 'ready to start', 'waits for 2'])
})

test('a task one worker delivered while another is still on it is not delivered, for its chip and for those it frees', () => {
  const chips = chipsOf(PLAN, [run('w', 'Orders'), run('v', 'Orders', { ...DONE, startedAt: 2000 })])
  expect(chips.map(c => [c.state, c.note])).toEqual([['running', ''], ['planned', 'waits for 1'], ['planned', 'waits for 1, 2']])
})

test('a reused worker keeps its letter: its finished task stays delivered, and it sits on the new one', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', { ...DONE, isLive: false }), run('w', 'Export', { startedAt: 6000 })], WORDS)
  expect(board.chips.map(c => [c.state, c.worker, c.isSeated])).toEqual([['done', 'A', false], ['running', 'A', true], ['planned', undefined, false]])
  expect([board.workers, board.reuses]).toEqual([1, 1])
})

test('letters follow the first launch, and go on after Z', () => {
  const crew = Array.from({ length: 28 }, (_, i) => run(`w${i}`, `Task ${i}`, { startedAt: 1000 + i }))
  const letters = chipsOf([], [...crew].reverse()).map(c => c.worker)
  expect([letters[0], letters[25], letters[26], letters[27]]).toEqual(['A', 'Z', 'AA', 'AB'])
})

test('a further round of a task is the same chip, one round up', () => {
  const chips = chipsOf(PLAN, [run('w', 'Orders', { ...DONE, isLive: false }), run('w', 'Orders', { startedAt: 6000, round: 1 })])
  expect(chips).toHaveLength(3)
  expect([chips[0]?.state, chips[0]?.round]).toEqual(['running', 2])
})

test('dependencies that point nowhere, at themselves, twice or in a loop are dropped, and the drawing still comes', () => {
  const chips = chipsOf([task('A', [2, 9]), task('B', [1, 2]), task('C', [1, 1, 3])], [])
  const wires = chips.flatMap(c => c.after.map(d => `${d}>${c.id}`))
  expect(wires).toHaveLength(2)
  expect(wires).toContain('task:1>task:3')
  expect(circuit(boardOf([task('A', [1])], [], WORDS), 430, LOOK)).not.toBeNull()
})

test('tasks that share a title share its rows, and the worker sits on the first alone', () => {
  const chips = chipsOf([task('Review'), task('Review', [1])], [run('w', 'Review')])
  expect(chips.map(c => [c.state, c.isSeated])).toEqual([['running', true], ['running', false]])
})

test('outside the plan there is a chip per worker, for its latest work, and one per task a new plan dropped', () => {
  const chips = chipsOf([task('Orders')], [
    run('x', 'Look around', { ...DONE, isLive: false }), run('x', 'Look again', { startedAt: 7000 }),
    run('y', 'Try it', { ...DONE, isLive: false, startedAt: 2000 }), run('y', 'Orders', { startedAt: 8000 }),
    run('z', 'Dropped', { ...DONE, isLive: false, isTask: true, startedAt: 3000 }), run('z', 'Orders', { startedAt: 9000 }),
  ])
  expect(chips.filter(c => c.isOutside).map(c => c.title)).toEqual(['Look again', 'Try it', 'Dropped'])
})

test('the messages are the last four starts and deliveries, newest first, a delivery before the task it frees', () => {
  const { mail } = boardOf(PLAN, [
    run('w', 'Orders', { ...DONE, isLive: false }), run('w', 'Export', { startedAt: 5000, endedAt: 7000, state: 'failed' }),
    run('v', 'Guide', { startedAt: 8000 }),
  ], WORDS)
  expect(mail.map(m => [m.worker, m.isReply, m.text])).toEqual([
    ['B', false, 'new task: Guide'], ['A', true, 'failed: Export'], ['A', false, 'new task: Export'], ['A', true, 'delivered: Orders']])
})

const LONG = 'MIGRATE THE WHOLE WAREHOUSE MODEL AND ITS WIDGETS, THEN CHECK'
const flowTasks = (n: number, title = 'Move the orders to the new model') =>
  Array.from({ length: n }, (_, i) => task(`${i % 3 ? title : LONG} ${i}`, i < 3 ? [] : [i - 2, ...(i % 4 ? [] : [1])], { model: 'Sonnet 5.6 · medium' }))
const flowOf = (n: number, title?: string) => {
  const tasks = flowTasks(n, title)
  const runs = tasks.slice(0, Math.ceil(n / 2)).map((t, i) => run(`w${i}`, t.title, { model: t.model, startedAt: i * 10, note: 'READING EVERY MODULE THAT MAKES A MOVEMENT', count: '3/12', progress: .25,
    ...(i < n / 3 ? { ...DONE, startedAt: i * 10 } : {}) }))
  return boardOf(tasks, runs, WORDS)
}

for (const n of [0, 1, 16, 48]) for (const W of [240, 340, 430, 900]) {
  test(`${n} tasks at ${W} px: no chip over another, no text outside its chip, a source the panel takes`, () => {
    const board = flowOf(n)
    const { boxes, height } = layoutOf(board, W, false)
    const all = [...boxes.values()]
    expect(all).toHaveLength(n)
    for (const [i, a] of all.entries()) {
      expect(a.x >= 0 && a.x + a.w <= W && a.y + a.h <= height).toBe(true)
      for (const b of all.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true)
    }
    const drawn = circuit(board, W, LOOK)
    expect(drawn).not.toBeNull()
    expect(drawn!.source.length).toBeLessThan(SOURCE_LIMIT)
    const chips = [...drawn!.source.matchAll(/<g class="chip" data-w="([\d.]+)"[^>]*>(.*?)<!--chip-->/g)]
    expect(chips).toHaveLength(n)
    for (const [, w, body] of chips) for (const [, x, size, bold, end, text] of body!.matchAll(/<text x="([\d.]+)" y="[\d.]+" font-size="(\d+)"( font-weight="700")?( text-anchor="end")?[^>]*>([^<]*)</g)) {
      const width = textWidth(text!.replace(/&\w+;/g, '&'), Number(size)) * (bold ? 1.06 : 1)
      expect(end ? Number(x) <= Number(w) : Number(x) + width <= Number(w) + 1).toBe(true)
    }
  })
}

test('every model is whole on its chip, at the narrowest chip there is', () => {
  for (const model of ['Sonnet 5.6 · medium', 'Opus 5.5 · xhigh', 'Terra 5.5 · medium']) {
    expect(circuit(boardOf([task('Orders', [], { model })], [], WORDS), 240, LOOK)!.source).toContain(`>${model}<`)
    expect(circuit(flowOfModel(model), 408, LOOK)!.source).toContain(`>${model}<`)
  }
})
const flowOfModel = (model: string) => boardOf([task('A', [], { model }), task('B', [], { model })], [run('w', 'A', { model })], WORDS)

test('past nine chips the levels where nothing runs are one line high, and the running one is open', () => {
  const tasks = Array.from({ length: 12 }, (_, i) => task(`Task ${i + 1}`, i ? [i] : []))
  const { boxes } = layoutOf(boardOf(tasks, [run('w', 'Task 2')], WORDS), 430, false)
  expect(boxes.get('task:1')!.h).toBeLessThan(boxes.get('task:2')!.h)
  expect(boxes.get('task:3')!.h).toBe(boxes.get('task:1')!.h)
})

test('folded, the finished levels become one line and their chips and wires go', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', DONE)], WORDS)
  const { boxes, folded } = layoutOf(board, 430, true)
  expect([...boxes.keys()]).toEqual(['task:2', 'task:3'])
  expect(folded).toBe(1)
})

// Plans whose wires crowd: many into one task, many out of one, long ones side by side, and a tangle.
const CROWDED: [string, CircuitTask[]][] = [
  ['twelve into one', [...Array.from({ length: 12 }, (_, i) => task(`Part ${i}`)), task('All', Array.from({ length: 12 }, (_, i) => i + 1)), task('End', [1, 13])]],
  ['one into twelve', [task('Base'), ...Array.from({ length: 12 }, (_, i) => task(`Branch ${i}`, [1])), task('End', [2, 5, 9, 13])]],
  ['a chain with shortcuts', Array.from({ length: 10 }, (_, i) => task(`Step ${i}`, i ? [i, 1, Math.max(1, i - 2)] : []))],
  ['a tangle', Array.from({ length: 30 }, (_, i) => task(`Knot ${i}`, i ? [1 + (i * 7) % i, 1 + (i * 11 + 3) % i, 1 + (i * 5 + 1) % i] : []))],
]
const stretchesOf = (tasks: CircuitTask[], W: number) => {
  const { boxes, wires } = layoutOf(boardOf(tasks, [], WORDS), W, false)
  const stretches = wires.flatMap(({ from, points }) => points.slice(1).map(([x, y], i) => {
    const [px, py] = points[i]!
    return { from, x: Math.min(x, px), y: Math.min(y, py), r: Math.max(x, px), b: Math.max(y, py) }
  }))
  return { boxes: [...boxes.values()], stretches }
}

for (const [name, tasks] of CROWDED) for (const W of [240, 340, 430, 900]) {
  test(`${name} at ${W} px: no wire runs along another task's wire, nor through a chip`, () => {
    const { boxes, stretches } = stretchesOf(tasks, W)
    expect(stretches.length).toBeGreaterThan(0)
    const along = stretches.flatMap((a, i) => stretches.slice(0, i).filter(b => a.from !== b.from
      && ((a.x === a.r && b.x === b.r && Math.abs(a.x - b.x) < 1 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1)
        || (a.y === a.b && b.y === b.b && Math.abs(a.y - b.y) < 1 && Math.min(a.r, b.r) - Math.max(a.x, b.x) > 1))).map(b => [a, b]))
    expect(along).toEqual([])
    expect(stretches.filter(s => boxes.some(c => s.r > c.x && s.x < c.x + c.w && s.b > c.y && s.y < c.y + c.h))).toEqual([])
  })
}

test('what a costume hangs above its crab stops under the title, and inside a slim chip', () => {
  const ceilingOf = (board: ReturnType<typeof boardOf>): number => {
    const { source } = circuit(board, 430, LOOK)!
    const [, id] = source.match(/<g class="chip".*?<g clip-path="url\(#([\w-]+)\)"><use /)!
    return Number(source.match(new RegExp(`<clipPath id="${id}"><rect x="0" y="([\\d.]+)"`))![1])
  }
  expect(ceilingOf(boardOf([], [run('w', LONG)], WORDS))).toBeGreaterThan(49)
  expect(ceilingOf(boardOf([], [run('w', 'Short')], WORDS))).toBeGreaterThan(17)
  expect(ceilingOf(boardOf([], Array.from({ length: 12 }, (_, i) => run(`w${i}`, `Task ${i}`, DONE)), WORDS))).toBeGreaterThanOrEqual(0)
})

test('a flow too long to draw answers null, so the panel can show the list', () => {
  expect(circuit(flowOf(900), 430, LOOK)).toBeNull()
})

// Each task waits for all the ones before it: 69 of them make 2,346 links, 70 make 2,415.
const denseOf = (n: number) => Array.from({ length: n }, (_, i) => task(`Task ${i}`, Array.from({ length: i }, (_, k) => k + 1)))

test('a plan with too many links to fit is told from its links alone', () => {
  expect([denseOf(69), denseOf(70), flowTasks(900)].map(isDrawable)).toEqual([true, false, true])
})

test('links that are drawn as no wire do not count', () => {
  const nowhere = Array.from({ length: 3000 }, (_, i) => i + 100)
  expect(isDrawable([task('A', [...nowhere, ...nowhere.map(() => 1)]), task('B', nowhere.map(() => 1))])).toBe(true)
})

test('a dense plan within the bound is still drawn once its delivered levels fold', () => {
  const tasks = denseOf(69)
  expect(circuit(boardOf(tasks, tasks.map((t, i) => run(`w${i}`, t.title, DONE)), WORDS), 430, LOOK)).not.toBeNull()
})

const FIGURES = ['fable', 'heavy', 'careful', 'medium', 'light', 'tools', 'explore', 'other', 'codex-luna', 'codex-terra', 'codex-sol', 'codex-astra']

test('every theme and every figure, walking and idle, stays within what the panel takes', () => {
  for (const dress of [null, ...Object.values(DRESSES)]) {
    const tasks = Array.from({ length: 48 }, (_, i) => task(`Task number ${i}`, i < 4 ? [] : [i - 3], { figure: FIGURES[i % 12]! }))
    const runs = tasks.map((t, i) => run(`w${i}`, t.title, { figure: t.figure, ...(i % 24 < 12 ? DONE : {}) }))
    const drawn = circuit(boardOf(tasks, runs, WORDS), 430, { ...LOOK, css: figureCss(dress), figure: (name, isWalking) => figureSvg(name, dress, isWalking, 1) })
    expect(drawn?.source.length ?? Infinity).toBeLessThan(SOURCE_LIMIT)
  }
})

// What the board keeps of a figure's markup: an empty flow draws the orchestrator's alone.
const keptOf = (markup: string): string =>
  circuit(boardOf([], [], WORDS), 430, { ...LOOK, figure: () => markup })!.source.match(/<g id="sv-other">(.*)<\/g><\/defs>/)![1]!

test('neighbours of one paint become one path, and those side by side one strip of it', () => {
  expect(keptOf('<rect x="3" y="4" width="1" height="1" fill="#fff"/><rect x="4" y="4" width="2" height="1" fill="#fff"/><rect x="-1" y="5" width="1" height="2" fill="#fff"/>'))
    .toBe('<path d="M3 4h3v1h-3zM-1 5h1v2h-1z" fill="#fff"/>')
  expect(keptOf('<rect x="3" y="4" width="1" height="1" class="hn"/><rect x="3" y="5" width="1" height="1" class="hn"/>'))
    .toBe('<path d="M3 4h1v1h-1zM3 5h1v1h-1z" class="hn"/>')
})

test('nothing joins across another paint or the border of a group', () => {
  const dot = (x: number, paint: string) => `<rect x="${x}" y="0" width="1" height="1" ${paint}/>`
  const [red, blue] = ['fill="#f00"', 'fill="#00f"']
  expect(keptOf(dot(0, red) + dot(0, blue) + dot(0, red)).match(/<path/g)).toHaveLength(3)
  expect(keptOf(`<g class="bd">${dot(0, red)}<g class="it">${dot(1, red)}</g></g><g class="la">${dot(2, red)}</g>`))
    .toBe(`<g class="bd"><path d="M0 0h1v1h-1z" ${red}/><g class="it"><path d="M1 0h1v1h-1z" ${red}/></g></g><g class="la"><path d="M2 0h1v1h-1z" ${red}/></g>`)
})

test('see-through pixels, which add up where they overlap, and any other markup are kept as they are', () => {
  const glass = '<rect x="0" y="0" width="2" height="2" fill="rgba(169,214,245,.45)"/><rect x="1" y="1" width="2" height="2" fill="rgba(169,214,245,.45)"/>'
  const round = '<rect x="0" y="0" width="4" height="4" fill="#fff" rx="2"/><circle r="3" fill="#fff"/>'
  expect(keptOf(glass + round)).toBe(glass + round)
})

// The unit pixels a figure paints, stretch by stretch between the borders of its groups: a solid paint hides what is
// under it, a see-through one adds to it.
const paintedBy = (markup: string) => {
  const groups: string[] = []
  const pixels = new Map<string, string>()
  for (const [tag] of markup.matchAll(/<[^>]*>/g)) {
    if (/^<\/?g\b/.test(tag)) { groups.push(tag); continue }
    const paint = tag.match(/(?:fill|class)="[^"]*"/)![0]
    const boxes = tag.startsWith('<rect') ? tag.matchAll(/x="(-?\d+)" y="(-?\d+)" width="(\d+)" height="(\d+)"/g) : tag.matchAll(/M(-?\d+) (-?\d+)h(\d+)v(\d+)h-\3z/g)
    // An element paints a pixel once, however many of its boxes cover it.
    const covered = new Set<string>()
    for (const [, x, y, w, h] of boxes) for (let i = 0; i < Number(w) * Number(h); i++) covered.add(`${groups.length}: ${Number(x) + i % Number(w)},${Number(y) + Math.floor(i / Number(w))}`)
    for (const at of covered) pixels.set(at, paint.includes('rgba') ? `${pixels.get(at) ?? ''} ${paint}` : paint)
  }
  return { groups, pixels: [...pixels].map(p => p.join(' ')).sort() }
}

test('every figure in every theme keeps its groups and each of its pixels', () => {
  for (const dress of [null, ...Object.values(DRESSES)]) for (const name of FIGURES) {
    const markup = figureSvg(name, dress, true, 1)
    const kept = keptOf(markup)
    expect(kept).not.toMatch(/<rect [^>]*fill="#/)
    const drawn = paintedBy(markup)
    expect(drawn.pixels.length).toBeGreaterThan(100)
    expect({ name, theme: dress?.prefix, ...paintedBy(kept) }).toEqual({ name, theme: dress?.prefix, ...drawn })
  }
})

// XML 1.0 has no way to write these, escaped or not: one of them and the whole image fails to load.
test('characters an SVG cannot hold are dropped from its text, and every other one stays', () => {
  const { source } = circuit(boardOf([task('Or\u0007de\u0000rs \uD83D \uFFFE\u{1F680} è\u007F')], [], WORDS), 900, LOOK)!
  expect(source).toContain('>Orders  \u{1F680} è\u007F<')
  // A title of pairs is cut by half of one, over two lines and at the end of the second.
  const long = circuit(boardOf([task('\u{1F680}'.repeat(80))], [], WORDS), 240, LOOK)!
  expect(long.source).toContain('\u{1F680}')
  expect(long.source).not.toMatch(/[\uD800-\uDFFF]/u)
})

test('titles are text, never markup', () => {
  const { source } = circuit(boardOf([task('<b>&"x"')], [run('w', '</svg><script>')], WORDS), 900, LOOK)!
  expect(source).not.toContain('<b>')
  expect(source).not.toContain('<script>')
})
