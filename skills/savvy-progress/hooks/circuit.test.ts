import { expect, test } from 'claude-code/testing'

import { boardOf, circuit, isDrawable, layoutOf } from './circuit'
import type { CircuitLook, CircuitRun, CircuitTask, CircuitWords } from './circuit'
import { labelsOf, troubles } from './drawings.fixture'
import { DRESSES } from './themes'
import { figureCss, figureSvg } from './register'
import { LINE_WORDS, linesOf } from './round-lines'
import { roundsOf } from './rounds'
import { SOURCE_LIMIT } from './sketch'
import { TEST_TAG_WORDS } from './tester'
import type { TrialTag } from './tester'
import { gridOf } from './zones'
import { textWidth } from './text'

const WORDS: CircuitWords = {
  lead: 'Orchestrator', messages: 'Messages', outside: 'Outside the plan', ready: 'ready to start', attempt: 'attempt',
  waitsFor: tasks => `waits for ${tasks}`, folded: n => `${n} finished`, tally: (done, all, workers, reuses) => `${done}/${all} delivered · ${workers} workers · ${reuses} reuses`,
  task: 'new task', again: 'another attempt', delivered: 'delivered', failed: 'failed',
}
const LOOK: CircuitLook = { lead: 'Opus 5.5 · high', words: WORDS, css: figureCss(null), shell: 'egg',
  figure: (name, isWalking) => figureSvg(name, null, isWalking, 1) }
const FACE = { tag: 'careful', color: '#BA7517', model: 'Opus 5.5 · high', figure: 'careful' }

const task = (title: string, after: number[] = [], over: Partial<CircuitTask> = {}): CircuitTask => ({ ...FACE, key: title.toLowerCase(), title, after, ...over })
const run = (worker: string, title: string, over: Partial<CircuitRun> = {}): CircuitRun => ({
  ...FACE, key: title.toLowerCase(), title, worker, isLive: true, state: 'running', startedAt: 1000, round: 1, note: '', count: '', progress: null, ...over })
const DONE = { state: 'done', startedAt: 1000, endedAt: 5000, note: 'delivered', progress: 1 } as const
// Long after the last event: nothing is under way.
const STILL = 60_000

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
  expect(circuit(boardOf([task('A', [1])], [], WORDS), 430, LOOK, STILL)).not.toBeNull()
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

test('a first launch walks from the orchestrator to the first chip for its key', () => {
  const { trips } = boardOf([task('Orders'), task('Orders', [1])], [run('w', 'Orders')], WORDS)
  expect(trips).toEqual([{ kind: 'walk', worker: 'A', from: null, to: 'task:1', at: 1000 }])
})

test('a reused worker walks from its old chip and gets a letter from the orchestrator', () => {
  const { trips } = boardOf(PLAN, [run('w', 'Export', { startedAt: 6000 }), run('w', 'Orders', { ...DONE, isLive: false })], WORDS)
  expect(trips.filter(t => t.at === 6000)).toEqual([
    { kind: 'walk', worker: 'A', from: 'task:1', to: 'task:2', at: 6000 },
    { kind: 'letter', worker: 'A', from: null, to: 'task:2', at: 6000 },
  ])
})

test('another round on the same task gets a letter alone, even at the same start time', () => {
  const { trips } = boardOf(PLAN, [run('w', 'Orders'), run('w', 'Orders', { ...DONE, isLive: false, endedAt: 1000 })], WORDS)
  expect(trips).toEqual([
    { kind: 'walk', worker: 'A', from: null, to: 'task:1', at: 1000 },
    { kind: 'letter', worker: 'A', from: 'task:1', to: null, at: 1000, state: 'done' },
    { kind: 'letter', worker: 'A', from: null, to: 'task:1', at: 1000 },
  ])
})

test('new work outside the plan stays on the worker chip, and a dropped task keeps its own chip', () => {
  const { trips } = boardOf(PLAN, [
    run('w', 'Dropped', { ...DONE, isLive: false, isTask: true }),
    run('w', 'Look around', { ...DONE, isLive: false, startedAt: 6000, endedAt: 8000 }),
    run('w', 'Look again', { startedAt: 9000 }),
  ], WORDS)
  expect(trips.filter(t => t.at === 6000 || t.at === 9000)).toEqual([
    { kind: 'walk', worker: 'A', from: 'gone:dropped', to: 'worker:w', at: 6000 },
    { kind: 'letter', worker: 'A', from: null, to: 'worker:w', at: 6000 },
    { kind: 'letter', worker: 'A', from: null, to: 'worker:w', at: 9000 },
  ])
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
    const drawn = circuit(board, W, LOOK, STILL)
    expect(drawn).not.toBeNull()
    expect(drawn!.source.length).toBeLessThan(SOURCE_LIMIT)
    expect(drawn!.actors.length).toBeLessThan(SOURCE_LIMIT)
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
    expect(circuit(boardOf([task('Orders', [], { model })], [], WORDS), 240, LOOK, STILL)!.source).toContain(`>${model}<`)
    expect(circuit(flowOfModel(model), 408, LOOK, STILL)!.source).toContain(`>${model}<`)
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
    const { actors } = circuit(board, 430, LOOK, STILL)!
    const [, id] = actors.match(/<g clip-path="url\(#([\w-]+)\)"><use /)!
    return Number(actors.match(new RegExp(`<clipPath id="${id}"><rect x="0" y="([\\d.]+)"`))![1])
  }
  expect(ceilingOf(boardOf([], [run('w', LONG)], WORDS))).toBeGreaterThan(49)
  expect(ceilingOf(boardOf([], [run('w', 'Short')], WORDS))).toBeGreaterThan(17)
  expect(ceilingOf(boardOf([], Array.from({ length: 12 }, (_, i) => run(`w${i}`, `Task ${i}`, DONE)), WORDS))).toBeGreaterThanOrEqual(0)
})

test('a flow too long to draw answers null, so the panel can show the list', () => {
  expect(circuit(flowOf(900), 430, LOOK, STILL)).toBeNull()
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
  expect(circuit(boardOf(tasks, tasks.map((t, i) => run(`w${i}`, t.title, DONE)), WORDS), 430, LOOK, STILL)).not.toBeNull()
})

const FIGURES = ['fable', 'heavy', 'careful', 'medium', 'light', 'tools', 'explore', 'other', 'codex-luna', 'codex-terra', 'codex-sol', 'codex-astra']

test('every theme and every figure, walking and idle, stays within what the panel takes', () => {
  for (const dress of [null, ...Object.values(DRESSES)]) {
    const tasks = Array.from({ length: 48 }, (_, i) => task(`Task number ${i}`, i < 4 ? [] : [i - 3], { figure: FIGURES[i % 12]! }))
    const runs = tasks.map((t, i) => run(`w${i}`, t.title, { figure: t.figure, ...(i % 24 < 12 ? DONE : {}) }))
    const drawn = circuit(boardOf(tasks, runs, WORDS), 430, { ...LOOK, css: figureCss(dress), figure: (name, isWalking) => figureSvg(name, dress, isWalking, 1) }, STILL)
    expect(drawn?.source.length ?? Infinity).toBeLessThan(SOURCE_LIMIT)
    expect(drawn?.actors.length ?? Infinity).toBeLessThan(SOURCE_LIMIT)
  }
})

// The corners a trip's keyframes pass through, each a way off the place at rest `x`, `y`.
const cornersIn = (actors: string, name: string, x: number, y: number) =>
  [...`${actors.split(`@keyframes ${name}{`)[1]?.split('}}')[0] ?? ''}}`.matchAll(/([\d.]+)%\{transform:translate\(([-\d.]+)px,([-\d.]+)px\)(;opacity:1)?(?:;animation-timing-function:cubic-bezier\(([^)]*)\))?\}/g)]
    .map(([, percent, dx, dy, lit, easing]) => ({ percent: Number(percent), lit: Boolean(lit), easing: easing?.split(',').map(Number),
      point: [Number((x + Number(dx)).toFixed(1)), Number((y + Number(dy)).toFixed(1))] }))

// The letters and the walkers.
const tripsIn = (actors: string) => [...actors.matchAll(/<g transform="translate\(([^,]+),([^)]*)\)"><g class="sv-trip"( opacity="0")? style="animation:(sv-t\d+) 2s linear (-?[\d.]+)s (backwards|both)">(.*?)<\/g><\/g>/g)]
  .map(([, x, y, hidden, name = '', delay, fill, body = '']) => {
    const [, seatX = '0', seatY = '0'] = /<use [^>]*transform="translate\(([^,]+),([^)]*)\)/.exec(body) ?? []
    return { name, delay: Number(delay), fill, hidden: Boolean(hidden), body, corners: cornersIn(actors, name, Number(x) + Number(seatX), Number(y) + Number(seatY)) }
  })

// The new workers: the figure waiting at its chip, and the shell that rolls there.
const birthsIn = (actors: string) => [...actors.matchAll(/<g transform="translate\([^)]*\)"><g class="sv-born" style="([^"]*)">(.*?)<\/g><\/g><g transform="translate\(([^,]+),([^)]*)\)"><g class="sv-trip sv-shell" style="animation:(sv-t\d+) 1\.6s linear (-?[\d.]+)s both;([^"]*)"><g transform="scale\(([\d.]+)\)">/g)]
  .map(([, style = '', body = '', x, y, name = '', delay, timing = '', scale]) =>
    ({ style, body, delay: Number(delay), timing, scale: Number(scale), corners: cornersIn(actors, name, Number(x), Number(y)) }))

// A walker is placed by its top left corner, and is centered on its line.
const FIGURE = { w: 42, h: 34 }

const pointsOf = (trip: { corners: { point: number[] }[] } | undefined) => trip?.corners.map(corner => corner.point)

test('a new worker comes in a shell that starts under the orchestrator, and its figure with its letter waits at the chip', () => {
  const { actors } = circuit(boardOf(PLAN, [run('w', 'Orders')], WORDS), 430, LOOK, 1000)!
  expect(tripsIn(actors)).toHaveLength(0)
  const births = birthsIn(actors)
  expect(births).toHaveLength(1)
  expect(births[0]?.body).toContain('href="#sv-careful-run"')
  expect(births[0]?.body).toContain('>A</text>')
  // Under the orchestrator, along the line to the chip, up to the middle of the figure.
  expect(pointsOf(births[0])).toEqual([[11.6, 60], [11.6, 67], [40, 67], [40, 78], [48, 136.4]])
})

test('a worker sent again a moment after its birth walks', () => {
  const runs = [run('w', 'Orders', { ...DONE, isLive: false, startedAt: 4000, endedAt: 5000 }), run('w', 'Export', { startedAt: 5500 })]
  const { actors } = circuit(boardOf(PLAN, runs, WORDS), 430, LOOK, 5500)!
  expect(birthsIn(actors)).toHaveLength(0)
  expect(tripsIn(actors).filter(t => !t.hidden)).toHaveLength(1)
})

test('the shell turns whole times on its way, and it, its opening and its figure start together', () => {
  const [near, far] = [240, 900].map(W => {
    const tasks = Array.from({ length: 4 }, (_, i) => task(`Task ${i}`))
    return birthsIn(circuit(boardOf(tasks, [run('w', 'Task 3')], WORDS), W, LOOK, 1000)!.actors)[0]
  })
  for (const birth of [near, far]) {
    expect(birth?.timing).toMatch(/^--sv-d:0s;--sv-n:-[1-9]\d*turn$/)
    expect(birth?.style.endsWith(birth.timing)).toBe(true)
  }
})

test('the roll slows down along the whole way, with no change of pace at a corner', () => {
  const { actors } = circuit(boardOf(PLAN, [run('w', 'Orders')], WORDS), 430, LOOK, 1000)!
  const corners = birthsIn(actors)[0]!.corners
  expect([corners[0]?.percent, corners.at(-1)?.percent, corners.at(-1)?.easing]).toEqual([0, 100, undefined])
  // Pixels in a hundredth of the time, as a stretch starts and as it ends.
  const paces = corners.slice(1).map(({ point: [x = 0, y = 0], percent }, i) => {
    const { point: [px = 0, py = 0], percent: before, easing: [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = [] } = corners[i]!
    const mean = Math.hypot(x - px, y - py) / (percent - before)
    return { start: mean * y1 / x1, end: mean * (1 - y2) / (1 - x2) }
  })
  for (const [i, { start, end }] of paces.entries()) {
    expect(end).toBeLessThan(start)
    if (i) expect(Math.abs(start - paces[i - 1]!.end)).toBeLessThan(.05)
  }
  expect(paces.at(-1)!.end).toBeLessThan(.05)
})

test('delivery and failure fly back along the bus in their own colors and disappear at rest', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', DONE), run('v', 'Export', { ...DONE, state: 'failed' })], WORDS)
  const [delivery, failure] = tripsIn(circuit(board, 430, LOOK, 5000)!.actors)
  expect(delivery?.body).toContain('drop-shadow(0 0 3px #4fd69c)')
  expect(failure?.body).toContain('drop-shadow(0 0 3px #ff7d72)')
  expect(delivery?.body).toContain('width="18" height="12" fill="#ffffff"')
  expect(pointsOf(delivery)).toEqual([[40, 78], [40, 67], [10, 67], [10, 60]])
  expect(pointsOf(failure)?.at(-1)).toEqual([10, 60])
  for (const reply of [delivery, failure]) {
    expect([reply?.hidden, reply?.fill]).toEqual([true, 'backwards'])
    expect(reply?.corners.map(c => c.lit)).toEqual([true, true, true, true])
  }
})

for (const { name, tasks, rows, seat, end, title } of [
  { name: 'an open chip', tasks: PLAN, rows: [run('w', 'Export', { startedAt: 6000 })], seat: 'translate(6,38) scale(1.2)', end: [30, 234], title: 'Export' },
  { name: 'a slim chip', tasks: [...PLAN, ...Array.from({ length: 10 }, (_, i) => task(`Task ${i}`))], rows: [run('w', 'Export', { ...DONE, startedAt: 6000, endedAt: 6000 })],
    seat: 'translate(6,4) scale(0.85)', end: undefined, title: 'Export' },
  { name: 'a chip with a long title', tasks: [task('Orders'), task(LONG)], rows: [run('w', LONG, { startedAt: 6000 })], seat: 'translate(6,60) scale(1.2)', end: undefined, title: 'MIGRATE' },
]) test(`a walker lands on ${name} as the figure that sits there, and the board leaves it the place`, () => {
  const board = boardOf(tasks, [run('w', 'Orders', { ...DONE, isLive: false, endedAt: 3000 }), ...rows], WORDS)
  const [moving, landed] = [6000, STILL].map(at => circuit(board, 430, LOOK, at)!)
  const chip = [...moving!.source.matchAll(/<g class="chip".*?<!--chip-->/g)].map(([g]) => g).find(g => g.includes(title))
  expect(chip).toBeDefined()
  expect(chip).not.toMatch(/<use |<circle /)
  expect(landed!.source).toBe(moving!.source)
  const walker = tripsIn(moving!.actors).find(t => !t.hidden)
  expect(walker?.fill).toBe('both')
  expect(walker?.body).toContain(`transform="${seat}"`)
  expect(walker?.body).toContain('>A</text>')
  expect(walker?.corners.at(-1)?.percent).toBe(100)
  if (end) expect(pointsOf(walker)?.at(-1)).toEqual(end)
  // At rest it is the very same figure at the very same place.
  expect(tripsIn(landed!.actors)).toHaveLength(0)
  expect(landed!.actors).toContain(`">${walker?.body}</g>`)
})

test('a walker going across one row takes the gutter between the chips', () => {
  const board = boardOf([task('Orders'), task('Export')], [run('w', 'Orders', { ...DONE, isLive: false, endedAt: 4000 }), run('w', 'Export', { startedAt: 6000 })], WORDS)
  const [walker, letter] = tripsIn(circuit(board, 430, LOOK, 6000)!.actors)
  expect(pointsOf(walker)).toEqual([[30, 116], [19, 61], [19, 50], [224, 50], [224, 61], [235, 116]])
  expect(pointsOf(letter)).toEqual([[10, 60], [10, 67], [245, 67], [245, 78]])
  expect(letter?.body).toContain('drop-shadow(0 0 3px #f2f4f8)')
})

test('a walker takes the wire between the two chips when it exists', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', { ...DONE, isLive: false, endedAt: 4000 }), run('w', 'Export', { startedAt: 6000 })], WORDS)
  const [walker] = tripsIn(circuit(board, 420, LOOK, 6000)!.actors)
  const wire = layoutOf(board, 420, false).wires.find(w => w.from === 'task:1' && w.to === 'task:2')
  expect(wire?.points).toHaveLength(4)
  expect(pointsOf(walker)?.slice(1, -1)).toEqual(wire?.points.map(([x, y]) => [Number((x - FIGURE.w / 2).toFixed(1)), Number((y - FIGURE.h / 2).toFixed(1))]))
})

test('a walker changing rows without a wire goes back to the bus between gutters', () => {
  const board = boardOf([task('Orders'), task('Export')], [run('w', 'Orders', { ...DONE, isLive: false, endedAt: 4000 }), run('w', 'Export', { startedAt: 6000 })], WORDS)
  const [walker] = tripsIn(circuit(board, 240, LOOK, 6000)!.actors)
  expect(pointsOf(walker)).toEqual([[30, 132], [19, 77], [19, 66], [2, 66], [2, 178], [19, 178], [19, 189], [30, 244]])
})

test('a worker sent on before it is born walks from there, once', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', { ...DONE, isLive: false, startedAt: 6000, endedAt: 6300 }), run('w', 'Export', { startedAt: 6500 })], WORDS)
  const trips = tripsIn(circuit(board, 430, LOOK, 6500)!.actors)
  expect(trips.map(t => t.hidden)).toEqual([true, false, true])
  expect(trips.map(t => t.name)).toEqual(['sv-t0', 'sv-t1', 'sv-t2'])
})

test('the actors stay the same while the clock runs, and a trip leaves them once, thirty seconds after the last event', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', { ...DONE, isLive: false, endedAt: 5500 }), run('w', 'Export', { startedAt: 6000 }), run('v', 'Guide', { startedAt: 4500 })], WORDS)
  const actorsAt = (at: number) => circuit(board, 430, LOOK, at)!.actors
  const first = actorsAt(6000)
  expect(tripsIn(first).length + birthsIn(first).length).toBeGreaterThan(3)
  for (const at of [5900, 6999, 7000, 16_000, 35_999]) expect(actorsAt(at)).toBe(first)
  const after = actorsAt(36_000)
  expect(after).not.toContain('sv-trip')
  expect(after.match(/<use /g)).toHaveLength(3)
  expect(actorsAt(90_000)).toBe(after)
})

test('a note, a count and a progress change the board alone', () => {
  const drawn = (over: Partial<CircuitRun>) => circuit(boardOf(PLAN, [run('w', 'Orders', over)], WORDS), 430, LOOK, 2000)!
  const [before, after] = [drawn({ note: 'reading', count: '1/4', progress: .25 }), drawn({ note: 'running the tests', count: '2/4', progress: .5 })]
  expect(after.source).not.toBe(before.source)
  expect(after.actors).toBe(before.actors)
  expect(after.height).toBe(before.height)
})

test('a worker that waits for work in the background keeps its actors as they were', () => {
  const actorsOf = (state: 'running' | 'waiting') => circuit(boardOf(PLAN, [run('w', 'Orders', { state })], WORDS), 430, LOOK, 2000)!.actors
  expect(actorsOf('waiting')).toBe(actorsOf('running'))
})

test('the newest trip starts from its beginning, and those under way when it starts go on from where they were', () => {
  const board = boardOf([...PLAN, task('Tests')], [run('a', 'Orders', { ...DONE, startedAt: 0, endedAt: 3999 }), run('b', 'Export', { startedAt: 3500 }),
    run('c', 'Guide', { ...DONE, startedAt: 0, endedAt: 4250 }), run('d', 'Tests', { startedAt: 6000 })], WORDS)
  const { actors } = circuit(board, 430, LOOK, 6000)!
  // The letter of 3999 has landed, that of 4250 has not; the egg of 3500 takes 2.8 seconds.
  expect(tripsIn(actors).map(t => t.delay)).toEqual([-1.75])
  expect(birthsIn(actors).map(t => t.delay)).toEqual([-2.5, 0])
})

test('the two drawings have one size, and the board carries no figure, no style and nothing that moves', () => {
  const { source, actors, height } = circuit(flowOf(16), 430, LOOK, 100)!
  const sizeOf = (svg: string) => svg.match(/^<svg [^>]*width="(\d+)" height="([\d.]+)"/)?.slice(1).map(Number)
  expect(sizeOf(source)).toEqual([430, height])
  expect(sizeOf(actors)).toEqual([430, height])
  expect(source).not.toMatch(/<use |<style|class="sv-|animation/)
  expect(actors).toContain('<use href="#sv-other-run"')
  expect(actors).not.toMatch(/class="chip"|id="sv-board"/)
})

test('an empty flow still has its orchestrator among the actors', () => {
  const { actors } = circuit(boardOf([], [], WORDS), 430, LOOK, STILL)!
  expect(actors.match(/<use /g)).toHaveLength(1)
  expect(actors).not.toMatch(/sv-trip|sv-wire-dots/)
})

for (const W of [240, 340, 430, 900]) test(`trip corners stay within a ${W} px board and are timed by distance`, () => {
  const tasks = [task('Orders'), task('Other'), task('Check'), task('Export')]
  const runs = [run('w', 'Orders', { ...DONE, isLive: false, endedAt: 4000 }), run('w', 'Export', { startedAt: 6000 })]
  const { actors, height } = circuit(boardOf(tasks, runs, WORDS), W, LOOK, 6000)!
  const trips = tripsIn(actors)
  expect(trips.map(t => t.hidden)).toEqual([false, true])
  for (const { corners, hidden } of trips) {
    expect(corners.length).toBeGreaterThan(3)
    expect(corners[0]?.percent).toBe(0)
    expect(corners.at(-1)?.percent).toBe(100)
    const lengths = corners.slice(1).map(({ point: [x = 0, y = 0] }, i) => Math.hypot(x - (corners[i]?.point[0] ?? 0), y - (corners[i]?.point[1] ?? 0)))
    const length = lengths.reduce((a, b) => a + b, 0)
    let walked = 0
    for (const [i, { point: [x = -1, y = -1], percent }] of corners.entries()) {
      expect(x >= 0 && x <= (hidden ? W : W - FIGURE.w) && y >= 0 && y <= height).toBe(true)
      walked += lengths[i - 1] ?? 0
      expect(Math.abs(percent - 100 * walked / length)).toBeLessThan(.1)
      if (i) expect(percent).toBeGreaterThanOrEqual(corners[i - 1]?.percent ?? 0)
    }
  }
})

const padded = (chars: number): CircuitLook => ({ ...LOOK, css: `${LOOK.css}<style>/*${' '.repeat(chars)}*/</style>` })

test('trips that exceed the source limit are dropped before folding any level, and their figures are at their chips', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', DONE)], WORDS)
  const bare = circuit(board, 430, padded(0), STILL)!
  const look = padded(SOURCE_LIMIT - bare.actors.length)
  const still = circuit(board, 430, look, STILL)!
  expect(still.actors.length).toBe(SOURCE_LIMIT)
  expect(still.source.match(/class="chip"/g)).toHaveLength(3)
  expect(tripsIn(circuit(board, 430, LOOK, 5000)!.actors)).toHaveLength(1)
  expect(circuit(board, 430, look, 5000)?.actors).toBe(still.actors)
  expect(still.actors).toContain('>A</text>')
})

test('a walker whose chip is folded away comes from the orchestrator on foot, and letters to folded chips are dropped', () => {
  // More chips than one board can hold: the delivered level folds.
  const done = Array.from({ length: 400 }, (_, i) => task(`Part ${i}`))
  const runs = done.map((t, i) => run(`w${i}`, t.title, { ...DONE, isLive: false, endedAt: i === 0 ? 6000 : 3000 }))
  const board = boardOf([...done, task('Export', [1])], [...runs, run('w0', 'Export', { startedAt: 6000 }),
    run('w1', 'Part 1', { ...DONE, startedAt: 6000, endedAt: 6000 })], WORDS)
  const { source, actors } = circuit(board, 430, LOOK, 6000)!
  expect(source).toContain('>400 finished<')
  expect(source.match(/class="chip"/g)).toHaveLength(1)
  const trips = tripsIn(actors)
  expect(trips.map(t => t.hidden)).toEqual([false, true])
  expect(birthsIn(actors)).toHaveLength(0)
  expect(pointsOf(trips[0])?.[0]).toEqual([2, 43])
})

for (const dress of [null, ...Object.values(DRESSES)]) test(`48 simultaneous launches fit or drop their trips in ${dress?.prefix ?? 'classic'}`, () => {
  const tasks = Array.from({ length: 48 }, (_, i) => task(`Task number ${i}`, i < 4 ? [] : [i - 3], { figure: FIGURES[i % FIGURES.length]! }))
  const board = boardOf(tasks, tasks.map((t, i) => run(`w${i}`, t.title, { figure: t.figure })), WORDS)
  const look = { ...LOOK, css: figureCss(dress), figure: (name: string, isWalking: boolean) => figureSvg(name, dress, isWalking, 1) }
  const drawn = circuit(board, 430, look, 1000)
  expect(drawn?.actors.length ?? Infinity).toBeLessThanOrEqual(SOURCE_LIMIT)
  expect(drawn?.source.match(/class="chip"/g)).toHaveLength(48)
  expect([0, 48]).toContain(birthsIn(drawn?.actors ?? '').length)
  // Rolled in or not, each of them is there, and the orchestrator.
  expect(drawn?.actors.match(/<use href="#sv-(?!egg)/g)).toHaveLength(49)
})

test('white dots trace only delivered wires feeding running or waiting work', () => {
  const tasks = [task('Orders'), task('Export', [1]), task('Guide', [1]), task('Planned', [1]), task('Failed'), task('Retry', [5])]
  const board = boardOf(tasks, [run('a', 'Orders', DONE), run('b', 'Export'), run('c', 'Guide', { state: 'waiting' }),
    run('d', 'Failed', { ...DONE, state: 'failed' }), run('e', 'Retry')], WORDS)
  const { source, actors } = circuit(board, 430, LOOK, STILL)!
  const busy = [...source.matchAll(/<path d="([^"]+)" stroke="[^"]+" stroke-width="3.5"\/>/g)].map(([, d]) => d)
  const dotted = [...actors.matchAll(/<path class="sv-wire-dots" d="([^"]+)" fill="none" stroke="#ffffff" stroke-width="[^" ]+" stroke-dasharray="6 18" /g)].map(([, d]) => d)
  const feeding = layoutOf(board, 430, false).wires.filter(w => w.from === 'task:1' && ['task:2', 'task:3'].includes(w.to))
  expect(dotted).toHaveLength(2)
  expect(dotted).toEqual(feeding.map(w => `M${w.points.map(p => p.map(n => Math.round(n * 10) / 10).join(' ')).join('L')}`))
  expect(dotted).toEqual(busy)
  expect(actors).toContain('.sv-wire-dots{animation:sv-dots 1s linear infinite}')
  expect(actors).toContain('@keyframes sv-dots{to{stroke-dashoffset:-24}}')
})

test('with reduced motion every figure is at its chip: no shell, no letter, no moving dots', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', DONE), run('v', 'Export', { startedAt: 6000 })], WORDS)
  const { actors } = circuit(board, 430, LOOK, 6000)!
  expect(birthsIn(actors)).toHaveLength(1)
  expect(actors).toContain('@media (prefers-reduced-motion: reduce){.sv-trip{animation:none!important}.sv-shell{display:none}.sv-born{animation:none!important}.sv-wire-dots{animation:none;display:none}}')
})

// What the actors keep of a figure's markup: an empty flow draws the orchestrator's alone.
const keptOf = (markup: string): string =>
  circuit(boardOf([], [], WORDS), 430, { ...LOOK, figure: () => markup }, STILL)!.actors.match(/<g id="sv-other">(.*)<\/g><\/defs>/)![1]!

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
  const { source } = circuit(boardOf([task('Or\u0007de\u0000rs \uD83D \uFFFE\u{1F680} è\u007F')], [], WORDS), 900, LOOK, STILL)!
  expect(source).toContain('>Orders  \u{1F680} è\u007F<')
  // A title of pairs is cut by half of one, over two lines and at the end of the second.
  const long = circuit(boardOf([task('\u{1F680}'.repeat(80))], [], WORDS), 240, LOOK, STILL)!
  expect(long.source).toContain('\u{1F680}')
  expect(long.source).not.toMatch(/[\uD800-\uDFFF]/u)
})

test('titles are text, never markup', () => {
  const { source } = circuit(boardOf([task('<b>&"x"')], [run('w', '</svg><script>')], WORDS), 900, LOOK, STILL)!
  expect(source).not.toContain('<b>')
  expect(source).not.toContain('<script>')
})

for (const W of [240, 340, 900]) test(`at ${W} px the orchestrator opens the Gantt and each chip somebody took its worker's card`, () => {
  const board = boardOf(PLAN, [run('w', 'Orders', DONE), run('w', 'Export', { startedAt: 6000 }), run('x', 'Look around')], WORDS)
  const { zones, height } = circuit(board, W, LOOK, STILL)!
  expect(zones.map(z => [z.opens === 'worker' ? z.worker : z.opens, z.label])).toEqual([['gantt', 'Orchestrator: Gantt'], ['w', 'A: Orders'], ['w', 'A: Export'], ['x', 'B: Look around']])
  expect(new Set(zones.map(z => z.key)).size).toBe(4)
  const { boxes } = layoutOf(board, W, false)
  for (const z of zones.slice(1)) expect(boxes.get(z.key)).toMatchObject({ x: z.x, y: z.y, w: z.w, h: z.h })
  expect(zones.every(z => z.x >= 0 && z.x + z.w <= W && z.y + z.h <= height)).toBe(true)
})

test('a trip from before the circuit came back on the screen is over, one that began after it is under way', () => {
  const [first, second] = [run('w', 'Orders', { startedAt: 10_000 }), run('x', 'Look around', { startedAt: 14_000 })]
  const actorsAt = (runs: CircuitRun[], since?: number) => circuit(boardOf(PLAN, runs, WORDS), 900, LOOK, 15_000, since)!.actors
  expect(actorsAt([first], 9_000)).toBe(actorsAt([first]))
  expect(actorsAt([first], 12_000)).not.toContain('sv-trip"')
  expect(actorsAt([first], 12_000)).toBe(circuit(boardOf(PLAN, [first], WORDS), 900, LOOK, STILL)!.actors)
  expect(birthsIn(actorsAt([first, second], 12_000))).toHaveLength(1)
})

// 410 makes the narrowest chips there are.
for (const W of [240, 340, 410, 430, 900]) {
  test(`the chip of a still worker says it whole, in amber, at ${W}, in any round`, () => {
    const note = 'nessun segno da 59 min'
    const { source } = circuit(boardOf([task('Orders'), task('Prices')], [run('a', 'Orders', { note, isStill: true, round: 2 }), run('b', 'Prices', { note: 'reading' })], WORDS), W, LOOK, STILL)!
    expect(source).toMatch(new RegExp(`fill="#ffb84d"[^>]*>[^<]*${note}<`))
    expect(source).toMatch(/fill="#(?!ffb84d)\w+"[^>]*>reading</)
  })
}

const testerOf = (title: string, over: Partial<CircuitRun> = {}): CircuitRun => run('t', `Tester · ${title}`, {
  tag: 'tester', testOf: title.toLowerCase(), testWorker: 'w', startedAt: 3000, ...over,
})

test('a tester shares the developer’s chip and sends its own letters', () => {
  const rows = [run('w', 'Orders', { ...DONE, endedAt: 9000 })]
  const board = boardOf(PLAN, [...rows, testerOf('Orders', { state: 'done', endedAt: 8000, testResult: { kind: 'passed' } })], WORDS)
  expect([board.workers, board.reuses]).toEqual([1, 0])
  expect(board.mail.filter(m => !m.test)).toEqual(boardOf(PLAN, rows, WORDS).mail)
  const { source } = circuit(board, 430, LOOK, STILL)!
  expect(source).toContain('1/3 delivered · 1 workers · 0 reuses')
  expect(source).toContain('>Tester → A<')
  expect(board.chips.map(c => c.title)).toEqual(['Orders', 'Export', 'Guide'])
})

test('a tester without its developer has no chip or trip', () => {
  const board = boardOf([task('Orders')], [testerOf('Orders', { state: 'done', endedAt: 8000 })], WORDS)
  expect(board.chips.map(c => c.title)).toEqual(['Orders'])
  expect(board.trips).toEqual([])
})

test('round replies keep their real times, and the newest four messages share one list', () => {
  const orders = run('w', 'Orders', { ...DONE, endedAt: 9000, trialTag: { tag: { kind: 'passed' }, round: 2 } })
  const first = testerOf('Orders', { state: 'done', startedAt: 2000, endedAt: 4000, testRound: 1, testResult: { kind: 'defects', highCount: 2 } })
  const second = testerOf('Orders', { worker: 't2', state: 'done', startedAt: 6000, endedAt: 8000, testRound: 2, testResult: { kind: 'passed' } })
  const board = boardOf(PLAN, [orders, first, second, run('x', 'Export', { startedAt: 9100 })], WORDS)
  expect(board.chips.map(c => c.worker)).toEqual(['A', 'B', undefined])
  expect(board.mail.map(m => m.text)).toEqual(['new task: Export', 'delivered: Orders', 'passed, round 2', 'to try, round 2'])
  expect(board.trips.filter(t => t.test).map(t => [t.at, t.test?.isReply, t.test?.color])).toEqual([
    [2000, false, '#b79bff'], [4000, true, '#ff8a7a'], [6000, false, '#b79bff'], [8000, true, '#4fd69c'],
  ])
})

test('a tester letter travels between the worker and the figure on its strip, and stays still with reduced motion', () => {
  const board = boardOf(PLAN, [run('w', 'Orders'), testerOf('Orders')], WORDS)
  const strip = layoutOf(board, 430, false).strips.get('task:1')!
  const { actors } = circuit(board, 430, LOOK, 3000, 1000)!
  const [, x, y] = /<g transform="translate\(([\d.]+),([\d.]+)\)"><g class="sv-trip" opacity="0"/.exec(actors) ?? []
  expect(Number(x)).toBeGreaterThan(strip.x)
  expect(Number(x)).toBeLessThan(strip.x + 30)
  expect(Number(y)).toBeGreaterThan(strip.y)
  expect(Number(y)).toBeLessThan(strip.y + strip.h)
  expect(actors).toContain('stroke="#b79bff"')
  expect(actors).toContain('@media (prefers-reduced-motion: reduce){.sv-trip{animation:none!important}')
  expect(circuit(board, 430, LOOK, 3000, 3000)!.actors).not.toContain('sv-trip')
})

test('a finished tester alone adds no outside heading, even when the flow has rounds', () => {
  const orphan = testerOf('Removed', { state: 'done', endedAt: 8000 })
  const course = { rounds: [{ openedAt: 1000 }], finishedAt: 2000 }
  const flow = linesOf(roundsOf(course, PLAN, [orphan], 9000), { course, presses: [] }, LINE_WORDS.en)
  const board = boardOf(PLAN, [orphan], WORDS, flow)
  expect(board.lines.map(l => l.key)).toEqual(['round:1'])
  expect(circuit(board, 430, LOOK, STILL)!.source).not.toContain('Outside the flow')
})

test('a later round without a tester does not open the earlier tester’s card', () => {
  const developer = run('w', 'Orders', { trialTag: { tag: { kind: 'noVerdict' }, round: 2 } })
  const first = testerOf('Orders', { state: 'done', endedAt: 4000, testRound: 1, testResult: { kind: 'defects', highCount: 2 } })
  const board = boardOf(PLAN, [developer, first], WORDS)
  const drawing = circuit(board, 430, LOOK, STILL)!
  expect(board.chips[0]?.tester?.label).toBe('no verdict')
  expect(drawing.zones.map(z => z.key)).not.toContain('tester:task:1')
  expect(board.mail.map(m => m.text)).toContain('2 defects, round 1')
})

test('a saved count from the old grading rule needs a high-only count before it can be shown', () => {
  const saved = { kind: 'defects', count: 2 } as const
  const tester = testerOf('Orders', { state: 'done', endedAt: 4000, testRound: 1, testResult: saved })
  const withTrial = run('w', 'Orders', { trialTag: { tag: { kind: 'defects', highCount: 1 }, round: 1 } })
  const withCount = boardOf(PLAN, [withTrial, tester], WORDS)
  expect(withCount.chips[0]?.tester?.label).toBe('1 defect')
  expect(withCount.mail.map(m => m.text)).toContain('1 defect, round 1')
  const withoutTrial = boardOf(PLAN, [run('w', 'Orders'), tester], WORDS)
  expect(withoutTrial.chips[0]?.tester?.label).toBe('defects')
  expect(withoutTrial.mail.map(m => m.text)).toContain('defects, round 1')
})

test('opening an earlier round reveals its tag and folding it leaves its chip and tag hidden', () => {
  const orders = run('w', 'Orders', { ...DONE, trialTag: { tag: { kind: 'disputed' }, round: 1 } })
  const tester = testerOf('Orders', { state: 'done', endedAt: 4000, testRound: 1, testResult: { kind: 'defects', highCount: 2 } })
  const words = { ...WORDS, tester: TEST_TAG_WORDS.it }
  const course = { rounds: [{ openedAt: 1000 }, { openedAt: 6000 }] }
  const tasks = [task('Orders'), task('Export', [1], { flowRound: 2 })]
  const flow = linesOf(roundsOf(course, tasks, [orders], 8000), { course, presses: [] }, LINE_WORDS.it)
  const board = boardOf(tasks, [orders, tester], words, flow)
  expect(layoutOf(board, 430, false).strips.size).toBe(0)
  const opened = new Set(['round:1', 'round:2'])
  expect(layoutOf(board, 430, false, opened).strips.get('task:1')).toMatchObject({ label: 'contestato', color: '#ff8a7a' })
  expect(layoutOf(board, 430, true, opened).strips.size).toBe(0)
  expect(board.mail.map(m => m.text)).toContain('2 difetti, giro 1')
})

// Fourteen tasks whose wires cross everywhere; the first four are at work, so that their row is of full chips and the next slim.
const CROSSED = [[], [], [], [], [1], [1, 2, 3], [1, 3, 4], [2, 4], [5, 7], [6, 8, 1], [7, 2], [9, 10, 3], [10, 11, 4], [12, 13, 1, 5]]
  .map((after, i) => task(`Task ${i + 1}`, after))
const TRIED: [number, TrialTag['tag']][] = [[1, { kind: 'passed' }], [3, { kind: 'trying' }], [5, { kind: 'disputed' }], [6, { kind: 'defects', highCount: 12 }], [7, { kind: 'noVerdict' }], [8, { kind: 'defects' }]]
const crossed = (words = WORDS) => boardOf(CROSSED, [
  ...CROSSED.slice(0, 8).map((_, i) => {
    const tag = TRIED.find(([n]) => n === i + 1)?.[1]
    return run(`w${i + 1}`, `Task ${i + 1}`, { ...(i < 4 ? { state: 'running' } : DONE), endedAt: i < 4 ? undefined : 9000,
      ...(tag ? { trialTag: { tag, round: 2, ...(tag.kind === 'trying' ? { testerId: `t${i + 1}` } : {}) } } : {}) })
  }),
  ...TRIED.map(([n, tag]) => testerOf(`Task ${n}`, { worker: `t${n}`, testWorker: `w${n}`, testRound: 2, ...(tag.kind === 'trying' ? {} : { state: 'done', endedAt: 5000 }) })),
], words)

const TAGS = { en: ['passed', 'trying', 'disputed', '12 defects', 'no verdict', 'defects'], it: ['promosso', 'in prova', 'contestato', '12 difetti', 'nessun esito', 'difetti'] }
for (const W of [240, 430, 900]) for (const lang of ['en', 'it'] as const) {
  test(`every strip says its word and its round at ${W} in ${lang}, however many wires cross, and nothing in a chip lies over another`, () => {
    const board = crossed({ ...WORDS, tester: TEST_TAG_WORDS[lang] })
    const { strips, boxes } = layoutOf(board, W, false)
    const { source } = circuit(board, W, LOOK, STILL)!
    const chips = [...source.matchAll(/<g class="chip" data-w="([^"]+)" transform="translate\(([^,]+),([^)]+)\)">(.*?)<!--chip-->/g)].map(([, w, , y, body = '']) => ({ w: Number(w), y: Number(y), body }))
    const inStrips = chips.filter(({ body }) => body.includes('class="tester-strip"'))
    expect(inStrips.flatMap(({ body }) => labelsOf(body.slice(body.indexOf('tester-strip'))).map(l => l.text)).filter(said => TAGS[lang].includes(said)).sort()).toEqual([...TAGS[lang]].sort())
    expect(inStrips.every(({ body }) => labelsOf(body).at(-1)?.text === (lang === 'en' ? 'round 2' : 'giro 2'))).toBe(true)
    for (const { w, body } of chips) expect(troubles(body, w)).toEqual([])
    // Whole over the wires: the strip is within its chip, which no wire crosses.
    for (const [id, strip] of strips) {
      const box = boxes.get(id)!
      expect([strip.x, strip.w, strip.y + strip.h]).toEqual([box.x, box.w, box.y + box.h])
    }
    expect(source.indexOf('<g class="chip"')).toBeGreaterThan(source.lastIndexOf('stroke-dasharray="5 5"'))
  })
}

test('a chip with a tester is taller by its strip, the others in its row are as they were, and the row below starts under the tallest', () => {
  const layout = layoutOf(crossed(), 900, false)
  const boxesOf = (...numbers: number[]) => numbers.map(n => layout.boxes.get(`task:${n}`)!)
  expect(boxesOf(1, 2, 3, 4).map(b => b.h)).toEqual([114, 94, 114, 94])
  expect(boxesOf(5, 6, 7, 8).map(b => [b.isSlim, b.h])).toEqual([[true, 56], [true, 56], [true, 56], [true, 56]])
  const [first, second] = boxesOf(1, 2)
  expect(first!.y).toBe(second!.y)
  expect(layout.gutters[1]).toBe(first!.y + first!.h)
  for (const { from, points } of layout.wires) expect(points[0]![1]).toBe(layout.boxes.get(from)!.y + layout.boxes.get(from)!.h)
})

for (const W of [240, 430, 900]) test(`at ${W} a strip opens its tester and the rest of its chip the developer, with no zone over another`, () => {
  const board = crossed()
  const { zones } = circuit(board, W, LOOK, STILL)!
  const { boxes } = layoutOf(board, W, false)
  for (const [n] of TRIED) {
    const box = boxes.get(`task:${n}`)!
    const chip = zones.find(z => z.key === `task:${n}`)!
    const strip = zones.find(z => z.key === `tester:task:${n}`)!
    expect([chip, strip].map(z => z.opens === 'worker' && z.worker)).toEqual([`w${n}`, `t${n}`])
    expect([chip.y, chip.h, strip.y, strip.h]).toEqual([box.y, box.h - 20, box.y + box.h - 20, 20])
    expect([strip.x, strip.w]).toEqual([box.x, box.w])
  }
  const over = zones.flatMap((a, i) => zones.slice(i + 1).filter(b => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h))
  expect(over).toEqual([])
  const columns = gridOf(zones).flatMap(row => row.columns)
  expect(columns.flatMap(c => c.cells)).toHaveLength(zones.length)
  expect(columns.filter(c => c.before < 0 || c.cells.some(cell => cell.above < 0))).toEqual([])
})

test('a strip with no tester to open leaves the whole chip to the developer', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', { trialTag: { tag: { kind: 'noVerdict' }, round: 1 } })], WORDS)
  const { zones, source } = circuit(board, 430, LOOK, STILL)!
  expect(source).toContain('>no verdict<')
  const box = layoutOf(board, 430, false).boxes.get('task:1')!
  expect(zones.slice(1)).toEqual([{ key: 'task:1', opens: 'worker', worker: 'w', label: 'A: Orders', x: box.x, y: box.y, w: box.w, h: box.h }])
  expect(box.h).toBe(114)
})

test('a worker asked something after its work passed still shows the tester that passed it, and one tried anew does not', () => {
  const first = run('w', 'Orders', { ...DONE, isLive: false, startedAt: 1000, endedAt: 5000 })
  const tester = testerOf('Orders', { state: 'done', endedAt: 4000, testRound: 1, testResult: { kind: 'passed' } })
  const again = (kind: 'passed' | 'noVerdict') => circuit(boardOf(PLAN, [first, tester, run('w', 'Orders', { startedAt: 6000, trialTag: { tag: { kind }, round: 1 } })], WORDS), 430, LOOK, STILL)!
    .zones.flatMap(z => z.key.startsWith('tester:') && z.opens === 'worker' ? [z.worker] : [])
  expect(again('passed')).toEqual(['t'])
  expect(again('noVerdict')).toEqual([])
})

test('only the strip of a tester at work pulses, in the drawing that moves, and not with reduced motion', () => {
  const { source, actors } = circuit(crossed(), 900, LOOK, STILL)!
  expect(source).not.toContain('sv-trying')
  expect(actors.match(/<path class="sv-trying"[^>]*>/g)).toHaveLength(1)
  expect(actors).toMatch(/<path class="sv-trying"[^>]* stroke="#b79bff"/)
  expect(actors).toMatch(/@media \(prefers-reduced-motion: reduce\)\{[^@]*\.sv-trying\{animation:none;opacity:0\}/)
  expect(circuit(boardOf(PLAN, [run('w', 'Orders', { trialTag: { tag: { kind: 'noVerdict' } } })], WORDS), 900, LOOK, STILL)!.actors).not.toContain('sv-trying')
})

test('no word of a tester is amber, the color of a worker at work: strips and letters agree on another', () => {
  const colors = new Map(crossed().chips.flatMap(c => c.tester ? [[c.tester.label, c.tester.color] as const] : []))
  expect(Object.fromEntries(colors)).toEqual({ passed: '#4fd69c', trying: '#b79bff', disputed: '#ff8a7a', '12 defects': '#ff8a7a', defects: '#ff8a7a', 'no verdict': '#b3b9c4' })
  const board = boardOf(PLAN, [run('w', 'Orders'), testerOf('Orders', { state: 'done', endedAt: 5000, testResult: { kind: 'noVerdict' } })], WORDS)
  expect(board.mail.find(m => m.text === 'no verdict, round 1')?.test?.color).toBe('#b3b9c4')
})

test('a flow with no tester has nothing of one on its board', () => {
  const { source, actors } = circuit(boardOf(CROSSED, CROSSED.slice(0, 8).map((t, i) => run(`w${i}`, t.title)), WORDS), 900, LOOK, STILL)!
  expect(source + actors).not.toMatch(/tester|strip|sv-trying/)
})
