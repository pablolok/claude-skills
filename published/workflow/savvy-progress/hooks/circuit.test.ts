import { expect, test } from 'claude-code/testing'

import { boardOf, circuit, isDrawable, lastMoveAt, layoutOf, SOURCE_LIMIT } from './circuit'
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
const STILL = 20_000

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

test('the last move is the latest start or end anywhere in the rows', () => {
  expect(lastMoveAt([])).toBe(0)
  expect(lastMoveAt([run('w', 'Orders', { ...DONE, isLive: false }), run('v', 'Guide', { startedAt: 4000 })])).toBe(5000)
  expect(lastMoveAt([run('w', 'Orders', DONE), run('v', 'Guide', { startedAt: 6000 })])).toBe(6000)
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
    const { source } = circuit(board, 430, LOOK, STILL)!
    const [, id] = source.match(/<g class="chip".*?<g clip-path="url\(#([\w-]+)\)"><use /)!
    return Number(source.match(new RegExp(`<clipPath id="${id}"><rect x="0" y="([\\d.]+)"`))![1])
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
  }
})

const tripsIn = (source: string) => [...source.matchAll(/<g transform="translate\(([^,]+),([^)]*)\)"><g class="sv-trip"( opacity="0")? style="animation:(sv-t\d+) 2s linear (-?\d+)s backwards">(.*?)<\/g><\/g>/g)]
  .map(([, x, y, hidden, name = '', delay, body = '']) => {
    const [, seatX = '0', seatY = '0'] = /<use [^>]*transform="translate\(([^,]+),([^)]*)\)/.exec(body) ?? []
    const frames = source.split(`@keyframes ${name}{`)[1]?.split('}}')[0] ?? ''
    const corners = [...`${frames}}`.matchAll(/([\d.]+)%\{transform:translate\(([-\d.]+)px,([-\d.]+)px\)(;opacity:1)?\}/g)]
      .map(([, percent, dx, dy, lit]) => ({ percent: Number(percent), lit: Boolean(lit),
        point: [Number((Number(x) + Number(seatX) + Number(dx)).toFixed(1)), Number((Number(y) + Number(seatY) + Number(dy)).toFixed(1))] }))
    return { name, delay: Number(delay), hidden: Boolean(hidden), body, corners }
  })

// A walker is placed by its top left corner, and is centered on its line.
const FIGURE = { w: 42, h: 34 }

const pointsOf = (trip: ReturnType<typeof tripsIn>[number] | undefined) => trip?.corners.map(corner => corner.point)

test('a first launch draws one walking figure with its badge, starting under the orchestrator', () => {
  const { source } = circuit(boardOf(PLAN, [run('w', 'Orders')], WORDS), 430, LOOK, 1000)!
  const [walker] = tripsIn(source)
  expect(tripsIn(source)).toHaveLength(1)
  expect(walker?.hidden).toBe(false)
  expect(walker?.body).toContain('href="#sv-careful-run"')
  expect(walker?.body).toContain('>A</text>')
  expect(pointsOf(walker)?.[0]).toEqual([2, 43])
  expect(source.lastIndexOf('<!--chip-->')).toBeLessThan(source.indexOf('class="sv-trip"'))
})

test('delivery and failure fly back along the bus in their own colors and disappear at rest', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', DONE), run('v', 'Export', { ...DONE, state: 'failed' })], WORDS)
  const [delivery, failure] = tripsIn(circuit(board, 430, LOOK, 5000)!.source)
  expect(delivery?.body).toContain('drop-shadow(0 0 3px #4fd69c)')
  expect(failure?.body).toContain('drop-shadow(0 0 3px #ff7d72)')
  expect(delivery?.body).toContain('width="18" height="12" fill="#ffffff"')
  expect(pointsOf(delivery)).toEqual([[40, 78], [40, 67], [10, 67], [10, 60]])
  expect(pointsOf(failure)?.at(-1)).toEqual([10, 60])
  for (const reply of [delivery, failure]) {
    expect(reply?.hidden).toBe(true)
    expect(reply?.corners.map(c => c.lit)).toEqual([true, true, true, true])
  }
})

for (const { name, tasks, row, seat, end, title } of [
  { name: 'an open chip', tasks: PLAN, row: run('w', 'Orders'), seat: 'translate(6,38) scale(1.2)', end: [30, 116], title: 'Orders' },
  { name: 'a slim chip', tasks: [...PLAN, ...Array.from({ length: 10 }, (_, i) => task(`Task ${i}`))], row: run('w', 'Orders', DONE),
    seat: 'translate(6,4) scale(0.85)', end: [30, 82], title: 'Orders' },
  { name: 'a chip with a long title', tasks: [task(LONG)], row: run('w', LONG), seat: 'translate(6,60) scale(1.2)', end: [30, 138], title: 'MIGRATE' },
]) test(`the seat in ${name} is empty until the walker lands on it`, () => {
  const board = boardOf(tasks, [row], WORDS)
  const moving = circuit(board, 430, LOOK, 1000)!.source
  const landed = circuit(board, 430, LOOK, 3000)!.source
  const chipIn = (source: string) => /<g class="chip".*?<!--chip-->/.exec(source)?.[0] ?? ''
  const [walker] = tripsIn(moving)
  expect(chipIn(moving)).toContain(title)
  expect(chipIn(moving)).not.toMatch(/<use |<circle /)
  expect(chipIn(landed)).toContain(`transform="${seat}"`)
  expect(chipIn(landed)).toContain('>A</text>')
  expect(walker?.body).toContain(`transform="${seat}"`)
  expect(pointsOf(walker)?.at(-1)).toEqual(end)
})

test('a walker going across one row takes the gutter between the chips', () => {
  const board = boardOf([task('Orders'), task('Export')], [run('w', 'Orders', { ...DONE, isLive: false, endedAt: 4000 }), run('w', 'Export', { startedAt: 6000 })], WORDS)
  const [walker, letter] = tripsIn(circuit(board, 430, LOOK, 6000)!.source)
  expect(pointsOf(walker)).toEqual([[30, 116], [19, 61], [19, 50], [224, 50], [224, 61], [235, 116]])
  expect(pointsOf(letter)).toEqual([[10, 60], [10, 67], [245, 67], [245, 78]])
  expect(letter?.body).toContain('drop-shadow(0 0 3px #f2f4f8)')
})

test('a walker takes the wire between the two chips when it exists', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', { ...DONE, isLive: false, endedAt: 4000 }), run('w', 'Export', { startedAt: 6000 })], WORDS)
  const [walker] = tripsIn(circuit(board, 420, LOOK, 6000)!.source)
  const wire = layoutOf(board, 420, false).wires.find(w => w.from === 'task:1' && w.to === 'task:2')
  expect(wire?.points).toHaveLength(4)
  expect(pointsOf(walker)?.slice(1, -1)).toEqual(wire?.points.map(([x, y]) => [Number((x - FIGURE.w / 2).toFixed(1)), Number((y - FIGURE.h / 2).toFixed(1))]))
})

test('a walker changing rows without a wire goes back to the bus between gutters', () => {
  const board = boardOf([task('Orders'), task('Export')], [run('w', 'Orders', { ...DONE, isLive: false, endedAt: 4000 }), run('w', 'Export', { startedAt: 6000 })], WORDS)
  const [walker] = tripsIn(circuit(board, 240, LOOK, 6000)!.source)
  expect(pointsOf(walker)).toEqual([[30, 132], [19, 77], [19, 66], [2, 66], [2, 178], [19, 178], [19, 189], [30, 244]])
})

test('a walker skips its previous seat when it takes two new tasks within two seconds', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', { ...DONE, isLive: false, startedAt: 6000, endedAt: 6300 }), run('w', 'Export', { startedAt: 6500 })], WORDS)
  const trips = tripsIn(circuit(board, 430, LOOK, 6500)!.source)
  expect(trips.map(t => t.hidden)).toEqual([true, false, true])
  expect(trips.map(t => t.name)).toEqual(['sv-t0', 'sv-t1', 'sv-t2'])
})

test('a trip resumes on the whole second and has landed after two, with future events at zero delay', () => {
  const board = boardOf(PLAN, [run('w', 'Orders')], WORDS)
  const sourceAt = (at: number) => circuit(board, 430, LOOK, at)!.source
  const first = sourceAt(1000)
  expect(tripsIn(first).map(t => t.delay)).toEqual([0])
  expect(sourceAt(900)).toBe(first)
  expect(sourceAt(1999)).toBe(first)
  expect(tripsIn(sourceAt(2000)).map(t => t.delay)).toEqual([-1])
  expect(tripsIn(sourceAt(2999)).map(t => t.delay)).toEqual([-1])
  expect(sourceAt(3000)).not.toContain('@keyframes sv-t')
  expect(sourceAt(3000)).toContain('class="chip"')
  expect(sourceAt(4000)).toBe(sourceAt(3000))
})

for (const W of [240, 340, 430, 900]) test(`trip corners stay within a ${W} px board and are timed by distance`, () => {
  const tasks = [task('Orders'), task('Other'), task('Check'), task('Export')]
  const runs = [run('w', 'Orders', { ...DONE, isLive: false, endedAt: 4000 }), run('w', 'Export', { startedAt: 6000 })]
  const { source, height } = circuit(boardOf(tasks, runs, WORDS), W, LOOK, 6000)!
  const trips = tripsIn(source)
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

test('trips that exceed the source limit are dropped before folding any level', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', DONE)], WORDS)
  const bare = circuit(board, 430, padded(0), STILL)!
  const look = padded(SOURCE_LIMIT - bare.source.length)
  const still = circuit(board, 430, look, STILL)!
  expect(still.source.length).toBe(SOURCE_LIMIT)
  expect(still.source.match(/class="chip"/g)).toHaveLength(3)
  expect(tripsIn(circuit(board, 430, LOOK, 5000)!.source)).toHaveLength(1)
  expect(circuit(board, 430, look, 5000)?.source).toBe(still.source)
})

test('a folded source becomes the orchestrator and letters to folded chips are dropped', () => {
  const done = Array.from({ length: 30 }, (_, i) => task(`Part ${i}`))
  const runs = done.map((t, i) => run(`w${i}`, t.title, { ...DONE, isLive: false, endedAt: i === 0 ? 6000 : 3000 }))
  const board = boardOf([...done, task('Export', [1])], [...runs, run('w0', 'Export', { startedAt: 6000 }),
    run('w1', 'Part 1', { ...DONE, startedAt: 6000, endedAt: 6000 })], WORDS)
  const { source } = circuit(board, 430, padded(106_000), 6000)!
  expect(source).toContain('>30 finished<')
  expect(source.match(/class="chip"/g)).toHaveLength(1)
  const trips = tripsIn(source)
  expect(trips.map(t => t.hidden)).toEqual([false, true])
  expect(pointsOf(trips[0])?.[0]).toEqual([2, 43])
})

for (const dress of [null, ...Object.values(DRESSES)]) test(`48 simultaneous launches fit or drop their trips in ${dress?.prefix ?? 'classic'}`, () => {
  const tasks = Array.from({ length: 48 }, (_, i) => task(`Task number ${i}`, i < 4 ? [] : [i - 3], { figure: FIGURES[i % FIGURES.length]! }))
  const board = boardOf(tasks, tasks.map((t, i) => run(`w${i}`, t.title, { figure: t.figure })), WORDS)
  const look = { ...LOOK, css: figureCss(dress), figure: (name: string, isWalking: boolean) => figureSvg(name, dress, isWalking, 1) }
  const drawn = circuit(board, 430, look, 1000)
  expect(drawn?.source.length ?? Infinity).toBeLessThanOrEqual(SOURCE_LIMIT)
  expect(drawn?.source.match(/class="chip"/g)).toHaveLength(48)
  const count = tripsIn(drawn?.source ?? '').length
  expect([0, 48]).toContain(count)
})

test('white dots trace only delivered wires feeding running or waiting work', () => {
  const tasks = [task('Orders'), task('Export', [1]), task('Guide', [1]), task('Planned', [1]), task('Failed'), task('Retry', [5])]
  const board = boardOf(tasks, [run('a', 'Orders', DONE), run('b', 'Export'), run('c', 'Guide', { state: 'waiting' }),
    run('d', 'Failed', { ...DONE, state: 'failed' }), run('e', 'Retry')], WORDS)
  const { source } = circuit(board, 430, LOOK, STILL)!
  const busy = [...source.matchAll(/<path d="([^"]+)" stroke="[^"]+" stroke-width="3.5"\/>/g)].map(([, d]) => d)
  const dotted = [...source.matchAll(/<path class="sv-wire-dots" d="([^"]+)" stroke="#ffffff" stroke-width="[^" ]+" stroke-dasharray="6 18" stroke-linecap="round"\/>/g)].map(([, d]) => d)
  const feeding = layoutOf(board, 430, false).wires.filter(w => w.from === 'task:1' && ['task:2', 'task:3'].includes(w.to))
  expect(dotted).toHaveLength(2)
  expect(dotted).toEqual(feeding.map(w => `M${w.points.map(p => p.map(n => Math.round(n * 10) / 10).join(' ')).join('L')}`))
  expect(dotted).toEqual(busy)
  expect(source).toContain('.sv-wire-dots{animation:sv-dots 1s linear infinite}')
  expect(source).toContain('@keyframes sv-dots{to{stroke-dashoffset:-24}}')
})

test('reduced motion stops trips at rest and hides the moving dots', () => {
  const board = boardOf(PLAN, [run('w', 'Orders', DONE), run('v', 'Export', { startedAt: 6000 })], WORDS)
  const { source } = circuit(board, 430, LOOK, 6000)!
  const styles = [...source.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(([, css]) => css ?? '')
  const motion = styles.filter(css => css.includes('@keyframes sv-t0') || css.includes('@keyframes sv-dots'))
  expect(motion).toHaveLength(1)
  expect(motion[0]).toContain('@media (prefers-reduced-motion: reduce){.sv-trip{animation:none!important}.sv-wire-dots{animation:none;display:none}}')
})

// What the board keeps of a figure's markup: an empty flow draws the orchestrator's alone.
const keptOf = (markup: string): string =>
  circuit(boardOf([], [], WORDS), 430, { ...LOOK, figure: () => markup }, STILL)!.source.match(/<g id="sv-other">(.*)<\/g><\/defs>/)![1]!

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
