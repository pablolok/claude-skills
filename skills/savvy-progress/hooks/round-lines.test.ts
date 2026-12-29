import { expect, test } from 'claude-code/testing'

import type { FlowRound, LinePress } from '../types'
import { boardOf, circuit, layoutOf } from './circuit'
import type { CircuitRun, CircuitTask } from './circuit'
import { AT, CIRCUIT_WORDS, MIN, PLAIN, WIDTHS, labelsOf, run, task } from './drawings.fixture'
import { LINE_WORDS, foldingOf, linesOf, openingsOf, withPress } from './round-lines'
import { roundsOf } from './rounds'
import { SOURCE_LIMIT } from './sketch'
import { gridOf } from './zones'

const WORDS = { ...CIRCUIT_WORDS.en, tally: (done: number, all: number, workers: number, reuses: number) => `${done}/${all} delivered, ${workers} workers, ${reuses} reuses` }
const LOOK = { ...PLAIN, lead: 'Opus 5.6 · high', words: WORDS, shell: 'egg' as const }
// Half a minute after the last event nothing is under way.
const STILL = AT + 60 * MIN

type FlowState = { rounds?: FlowRound[]; tasks?: CircuitTask[]; runs?: CircuitRun[]; finishedAt?: number; presses?: LinePress[]; outsideCost?: string; at?: number; lang?: 'en' | 'it' }
const linesFrom = ({ rounds = [], tasks = [], runs = [], finishedAt, presses = [], outsideCost, at = STILL, lang = 'en' }: FlowState) => {
  const course = { rounds, ...(finishedAt === undefined ? {} : { finishedAt }) }
  return linesOf(roundsOf(course, tasks, runs, at), { course, presses, ...(outsideCost === undefined ? {} : { outsideCost }) }, LINE_WORDS[lang])
}
const boardFrom = (flow: FlowState) => boardOf(flow.tasks ?? [], flow.runs ?? [], WORDS, linesFrom(flow))
const drawnFrom = (flow: FlowState, W = 430, at = flow.at ?? STILL, since = 0) => circuit(boardFrom(flow), W, LOOK, at, since)!

const inRound = (flowRound: number, title: string, after: number[] = []): CircuitTask => ({ ...task(title, after), flowRound })
const opened = (minute: number, name?: string): FlowRound => ({ ...(name === undefined ? {} : { name }), openedAt: AT + minute * MIN })
/** A run of a task from minute `from` to minute `to`, counted from AT. */
const ran = (worker: string, title: string, from: number, to?: number, over: Partial<CircuitRun> = {}): CircuitRun =>
  run(worker, title, { startedAt: AT + from * MIN, ...(to === undefined ? {} : { endedAt: AT + to * MIN, state: 'done', note: 'delivered' }), ...over })
const press = (line: string, isOpen: boolean, minute = 50): LinePress => ({ line, isOpen, at: AT + minute * MIN })

const chipTitles = (source: string): string[] => [...source.matchAll(/<g class="chip"(.*?)<!--chip-->/g)].map(([, g = '']) => /font-size="12"[^>]*>(?:\d+\. )?([^<]*)</.exec(g)?.[1] ?? '')
const lineTexts = (source: string): string[][] => [...source.matchAll(/<g class="line"(.*?)<!--line-->/g)].map(([, g = '']) => [...g.matchAll(/<text [^>]*>([^<]*)</g)].map(([, t = '']) => t))

// ---------------------------------------------------------------------------
// What a line says.

const FORMS_AND_ERRORS: FlowState = {
  rounds: [opened(0, 'Forms'), opened(20, 'Silent errors')],
  tasks: [inRound(1, 'Orders'), inRound(1, 'Export'), inRound(2, 'Prices'), inRound(2, 'Guide'), inRound(2, 'Tests')],
  runs: [ran('a', 'Orders', 0, 10), ran('b', 'Export', 5, 15), ran('a', 'Prices', 20, 30), ran('b', 'Guide', 30)],
}

test('a closed round says its tasks and its time at work, the one under way how many are delivered', () => {
  const { lines, tally } = linesFrom({ ...FORMS_AND_ERRORS, at: AT + 32 * MIN })
  expect(lines.map(l => [l.key, l.title, l.figures, l.mark, l.isUnderWay])).toEqual([
    ['round:1', 'Round 1 · Forms', ['2 tasks', '15m'], 'delivered', false], ['round:2', 'Round 2 · Silent errors', ['1 of 3', '12m'], 'underWay', true]])
  expect(tally).toEqual(['Round 2', '1/3 delivered', '3/5 in all'])
})

test('in Italian the same, with one and many', () => {
  const { lines, tally } = linesFrom({ ...FORMS_AND_ERRORS, at: AT + 32 * MIN, lang: 'it' })
  expect(lines.map(l => [l.title, ...l.figures])).toEqual([['Giro 1 · Forms', '2 compiti', '15m'], ['Giro 2 · Silent errors', '1 di 3', '12m']])
  expect(tally).toEqual(['Giro 2', '1/3 consegnato', '3/5 in tutto'])
  expect(lines[1]?.labels).toEqual({ open: 'Apri il giro 2: Silent errors', close: 'Chiudi il giro 2: Silent errors' })
  const { lines: over, tally: overall } = linesFrom({ rounds: [opened(0)], tasks: [inRound(1, 'Orders')], runs: [ran('a', 'Orders', 0, 10), ran('x', 'Look', 30, 31)], finishedAt: AT + 20 * MIN, lang: 'it' })
  expect(over.map(l => [l.title, ...l.figures])).toEqual([['Giro 1', '1 compito', '10m'], ['Fuori dal flow', '1 agente']])
  expect(over.map(l => l.labels.open)).toEqual(['Apri il giro 1', 'Apri ciò che è fuori dal flow'])
  expect(overall).toEqual(['1 giro', '1/1 consegnato'])
})

test('with the flow finished no round is under way, and the tally counts the rounds', () => {
  const runs = [...FORMS_AND_ERRORS.runs!.slice(0, 3), ran('b', 'Guide', 30, 35), ran('a', 'Tests', 30, 35)]
  const { lines, tally } = linesFrom({ ...FORMS_AND_ERRORS, runs, finishedAt: AT + 40 * MIN })
  expect(lines.map(l => [l.isUnderWay, l.mark, l.figures[0]])).toEqual([[false, 'delivered', '2 tasks'], [false, 'delivered', '3 tasks']])
  expect(tally).toEqual(['2 rounds', '5/5 delivered'])
})

test('a run that is no task of the plan is in the time of its round, never in its count', () => {
  const { lines, tally } = linesFrom({ rounds: [opened(0, 'Forms')], tasks: [inRound(1, 'Orders')], runs: [ran('a', 'Orders', 0, 10), ran('x', 'Look', 10, 14)] })
  expect(lines[0]?.figures).toEqual(['1 of 1', '14m'])
  expect(tally).toEqual(['Round 1', '1/1 delivered', '1/1 in all'])
})

for (const [minutes, said] of [[.9, undefined], [1, '1m'], [59, '59m'], [60, '1h'], [68, '1h 08m'], [130, '2h 10m']] as const) test(`${minutes} minutes at work are ${said ?? 'not said'}`, () => {
  expect(linesFrom({ rounds: [opened(0)], tasks: [inRound(1, 'Orders')], runs: [ran('a', 'Orders', 0, minutes)], at: AT + 200 * MIN }).lines[0]?.figures[1]).toBe(said)
})

const MARKED: Record<string, [CircuitRun[], string | undefined, string]> = {
  'with nothing started has no mark': [[], undefined, '1 task'],
  'with a failed task is failed': [[ran('a', 'Orders', 0, 5, { state: 'failed' })], 'failed', '1 task'],
  'whose task is still at work is under way': [[ran('a', 'Orders', 0)], 'underWay', '0 of 1'],
  'with its task delivered is delivered': [[ran('a', 'Orders', 0, 5)], 'delivered', '1 task'],
}
for (const [name, [runs, mark, count]] of Object.entries(MARKED)) test(`a closed round ${name}`, () => {
  const [line] = linesFrom({ rounds: [opened(0), opened(10, 'Next')], tasks: [inRound(1, 'Orders')], runs }).lines
  expect([line?.mark, line?.figures[0]]).toEqual([mark, count])
})

const LOOK_UPS = [ran('x', 'Where is it', 70, 71), ran('x', 'And that', 72, 73), ran('y', 'Who calls it', 70, 75)]
test('what ran outside the flow is one line at the end: its agents, each once, and its cost when it is known', () => {
  const flow = { ...FORMS_AND_ERRORS, runs: [...FORMS_AND_ERRORS.runs!, ...LOOK_UPS], finishedAt: AT + 60 * MIN }
  const last = linesFrom({ ...flow, outsideCost: '$1.20' }).lines.at(-1)
  expect([last?.key, last?.title, last?.figures, last?.mark, last?.isOpen]).toEqual(['outside', 'Outside the flow', ['2 agents', '$1.20'], undefined, false])
  expect(linesFrom(flow).lines.at(-1)?.figures).toEqual(['2 agents'])
  expect(last?.labels).toEqual({ open: 'Open what ran outside the flow', close: 'Close what ran outside the flow' })
})

// ---------------------------------------------------------------------------
// What is open.

const openIn = (count: number, presses: LinePress[] = [], finishedAt?: number): string[] =>
  linesFrom({ rounds: Array.from({ length: count }, (_, i) => opened(i)), presses, ...(finishedAt === undefined ? {} : { finishedAt }) }).lines.filter(l => l.isOpen).map(l => l.key)

test('the last round is open and the others folded, also once the flow is finished', () => {
  expect(openIn(3)).toEqual(['round:3'])
  expect(openIn(3, [], AT + 30 * MIN)).toEqual(['round:3'])
})

test('a press holds as further rounds open: what was opened by hand stays, what was open by itself folds', () => {
  const presses = [press('round:1', true)]
  expect([openIn(2, presses), openIn(3, presses)]).toEqual([['round:1', 'round:2'], ['round:1', 'round:3']])
  expect([openIn(2, [press('round:2', false)]), openIn(3, [press('round:2', false)])]).toEqual([[], ['round:3']])
})

test('the last press on a line is the one that counts, and makes it the last pressed', () => {
  const presses = withPress([press('round:1', true, 1), press('round:2', true, 2)], press('round:1', false, 3))
  expect(presses).toEqual([press('round:2', true, 2), press('round:1', false, 3)])
})

const openings = (presses: LinePress[], count = 4): string[][] =>
  openingsOf(linesFrom({ rounds: Array.from({ length: count }, (_, i) => opened(i)), presses }).lines).map(set => [...set])

test('too much to draw, the lines pressed longest ago fold first, then the last round, and at last the newest press', () => {
  expect(openings([press('round:2', true, 40), press('round:1', true, 41), press('round:3', true, 42)])).toEqual([
    ['round:2', 'round:1', 'round:4', 'round:3'], ['round:1', 'round:4', 'round:3'], ['round:4', 'round:3'], ['round:3'], []])
})

test('a round that opened after every press is the last to fold', () => {
  expect(openings([press('round:1', true, 1), press('round:2', true, 2)])).toEqual([['round:1', 'round:2', 'round:4'], ['round:2', 'round:4'], ['round:4'], []])
})

// ---------------------------------------------------------------------------
// The drawing.

const SIZES = [7, 8, 6, 9, 5, 5]
const NAMES = ['Layout and forms of the warehouse', 'Every area of the warehouse tried', 'Every area of the warehouse and of the public site tried', 'Defects', 'Silent errors, double sends and lost rows', 'ERRORS THAT NOBODY SEES UNTIL THE MONTH IS CLOSED']
/** Forty tasks in six rounds an hour apart; in the last two workers are at work, unless the flow is finished. */
const forty = (over: FlowState & { isOver?: boolean } = {}): FlowState => {
  const { isOver = false, ...rest } = over
  const starts = SIZES.map((_, r) => SIZES.slice(0, r).reduce((a, b) => a + b, 0))
  const tasks = SIZES.flatMap((size, r) => Array.from({ length: size }, (_, i) => {
    const first = starts[r]! + 1
    return inRound(r + 1, `Move the orders to the new model ${r + 1}.${i + 1}`, i ? [first + Math.floor((i - 1) / 2)] : r ? [first - 1, starts[r - 1]! + 1] : [])
  }))
  const runs = tasks.flatMap((t, i): CircuitRun[] => {
    const [r, k] = [t.flowRound! - 1, i - starts[t.flowRound! - 1]!]
    const from = r * 60 - 360 + k
    if (r < 5 || isOver || k === 0) return [ran(`w${r}-${k % 4}`, t.title, from, from + 9)]
    return k < 3 ? [ran(`w${r}-${k}`, t.title, from, undefined, { note: 'READING EVERY MODULE THAT MAKES A MOVEMENT', count: '3/12', progress: .25 })] : []
  })
  return { rounds: SIZES.map((_, r) => opened(r * 60 - 361, NAMES[r])), tasks, ...rest, runs: [...runs, ran('x', 'Where the loads are written', -290, -285), ...(rest.runs ?? [])] }
}
const ALL_OPEN = SIZES.map((_, r) => press(`round:${r + 1}`, true, r - 40))

type Area = { x: number; y: number; w: number; h: number }
const overlapping = (areas: Area[]): [Area, Area][] => areas.flatMap((a, i) => areas.slice(i + 1).filter(b => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b): [Area, Area] => [a, b]))

for (const [name, flow, chips, lines] of [
  ['the last round open', forty(), 5, 6],
  ['every round open', forty({ presses: ALL_OPEN }), 41, 6],
  ['finished, with what ran outside the flow open', forty({ isOver: true, finishedAt: AT + 60 * MIN, runs: LOOK_UPS, outsideCost: '$1.20', presses: [press('outside', true)] }), 7, 7],
] as const) for (const W of WIDTHS) test(`forty tasks in six rounds at ${W} px, ${name}: nothing outside the board, nothing over anything, a source the panel takes`, () => {
  const { source, actors, height, zones } = drawnFrom(flow, W)
  expect([chipTitles(source).length, lineTexts(source).length]).toEqual([chips, lines])
  expect(Math.max(source.length, actors.length)).toBeLessThan(SOURCE_LIMIT)
  const { boxes, lines: places, wires } = layoutOf(boardFrom(flow), W, false)
  expect(wires.length).toBeGreaterThan(3)
  // Half a wire's width stays inside too.
  expect(wires.flatMap(wire => wire.points).filter(([x, y]) => x < 2 || x > W - 2 || y < 60 || y > height)).toEqual([])
  const drawn = [...boxes.values(), ...[...places.values()].map(({ y }) => ({ x: 24, y, w: W - 44, h: 24 }))]
  expect(drawn).toHaveLength(chips + lines)
  expect(drawn.filter(a => a.x < 0 || a.x + a.w > W || a.y < 60 || a.y + a.h > height)).toEqual([])
  expect(overlapping(drawn)).toEqual([])
  expect(overlapping(zones)).toEqual([])
  // Every zone has its place in the grid that lays the buttons.
  expect(gridOf(zones).flatMap(row => row.cells).filter(cell => cell.before < 0 || cell.above < 0)).toEqual([])
  for (const [, line = ''] of source.matchAll(/<g class="line"[^>]*>(.*?)<!--line-->/g)) {
    const texts = labelsOf(line)
    expect(texts.filter(t => t.x < 0 || t.r > W - 44)).toEqual([])
    if (texts[1]) expect(texts[0]!.r).toBeLessThan(texts[1].x)
  }
})

test('lines that follow one another are thirty pixels apart and joined to the orchestrator', () => {
  const { source } = drawnFrom(forty())
  const tops = [...source.matchAll(/<g class="line" transform="translate\(24,([\d.]+)\)">/g)].map(([, y]) => Number(y))
  expect(tops).toEqual([66, 96, 126, 156, 186, 216])
  for (const y of tops) expect(source).toContain(`M10 ${y + 12}L24 ${y + 12}`)
})

test('the name of a line keeps its room: the time goes first, then the count, and only then it is cut', () => {
  const saidAt = (W: number) => lineTexts(drawnFrom({ ...FORMS_AND_ERRORS, rounds: [opened(0, 'Every area of the warehouse'), opened(20, 'Errors')] }, W).source)[0]
  expect(saidAt(430)).toEqual(['Round 1 · Every area of the warehouse', '2 tasks · 15m'])
  expect(saidAt(390)).toEqual(['Round 1 · Every area of the warehouse', '2 tasks'])
  expect(saidAt(340)).toEqual(['Round 1 · Every area of the warehouse'])
  expect(saidAt(240)?.[0]).toMatch(/^Round 1 · Every .*…$/)
  expect(saidAt(240)).toHaveLength(1)
})

test('where the whole tally does not fit its last part goes whole, never half a number', () => {
  const saidAt = (W: number) => /Round 6 · [^<]*/.exec(drawnFrom(forty(), W).source.replace(/<g class="line".*?<!--line-->/g, ''))?.[0]
  expect(saidAt(430)).toBe('Round 6 · 1/5 delivered · 36/40 in all')
  expect(saidAt(240)).toBe('Round 6 · 1/5 delivered')
})

const lineIn = (source: string, title: string): string => [...source.matchAll(/<g class="line".*?<!--line-->/g)].map(([g]) => g).find(g => g.includes(title)) ?? ''
test('a round with a failed task has a red edge and a cross, the one under way its name in gold and a ring, a delivered one a tick', () => {
  const failed = FORMS_AND_ERRORS.runs!.map(r => (r.title === 'Export' ? { ...r, state: 'failed' as const } : r))
  const { source } = drawnFrom({ ...FORMS_AND_ERRORS, runs: failed })
  expect(lineIn(source, 'Forms')).toMatch(/<rect [^>]*stroke="#ff7d72"\/>.*l8 8M[^>]*stroke="#ff7d72"/)
  expect(lineIn(source, 'Silent')).toMatch(/<circle [^>]*stroke="#d6b25e".*fill="#d6b25e">Round 2 · Silent errors</)
  expect(lineIn(drawnFrom(FORMS_AND_ERRORS).source, 'Forms')).toMatch(/l3 3 5\.500-6"[^>]*stroke="#4fd69c"/)
})

test('an open round shows its own tasks, each with its number in the whole plan, then what ran outside the plan', () => {
  const flow = { ...FORMS_AND_ERRORS, runs: [...FORMS_AND_ERRORS.runs!, ran('x', 'Look around', 2, 3), ran('y', 'Read the logs', 21, 22)] }
  const { source } = drawnFrom(flow)
  expect(chipTitles(source)).toEqual(['Prices', 'Guide', 'Tests', 'Read the logs'])
  expect(source).toContain('>3 · careful<')
  expect(source.match(/>Outside the plan</g)).toHaveLength(1)
  expect(chipTitles(drawnFrom({ ...flow, presses: [press('round:1', true), press('round:2', false)] }).source)).toEqual(['Orders', 'Export', 'Look around'])
})

test('a worker outside the plan in two rounds has a chip in each, with one letter', () => {
  const board = boardFrom({ rounds: [opened(0), opened(10, 'Next')], runs: [ran('x', 'Look', 1, 2, { isLive: false }), ran('x', 'Look again', 11)] })
  expect(board.chips.map(c => [c.line, c.title, c.worker, c.isSeated])).toEqual([['round:1', 'Look', 'A', false], ['round:2', 'Look again', 'A', true]])
})

test('levels count the links inside a round alone, and a link is a wire only between chips that are drawn', () => {
  const tasks = [inRound(1, 'Orders'), inRound(1, 'Export', [1]), inRound(2, 'Prices'), inRound(3, 'Guide', [2, 3]), inRound(3, 'Tests', [4])]
  const flow = { rounds: [opened(0), opened(10, 'B'), opened(20, 'C')], tasks }
  const layoutWith = (presses: LinePress[]) => layoutOf(boardFrom({ ...flow, presses }), 430, false)
  const alone = layoutWith([])
  expect(alone.wires.map(w => [w.from, w.to])).toEqual([['task:4', 'task:5']])
  expect([alone.boxes.get('task:4')?.row, alone.boxes.get('task:5')?.row]).toEqual([0, 1])
  const both = layoutWith([press('round:1', true)])
  expect(both.wires.map(w => [w.from, w.to]).sort()).toEqual([['task:1', 'task:2'], ['task:2', 'task:4'], ['task:4', 'task:5']])
})

test('the dots of a wire between two open rounds go behind the lines it crosses', () => {
  const tasks = [inRound(1, 'Orders'), inRound(2, 'Prices'), inRound(3, 'Guide', [1])]
  const flow = { rounds: [opened(0), opened(10, 'B'), opened(20, 'C')], tasks, runs: [ran('a', 'Orders', 0, 5), ran('b', 'Guide', 21)] }
  expect(drawnFrom(flow).actors).not.toContain('sv-wire-dots')
  const { actors } = drawnFrom({ ...flow, presses: [press('round:1', true)] })
  expect(actors).toMatch(/<g clip-path="url\(#sv-off-lines\)"><path class="sv-wire-dots"/)
  // The two lines after the chip of round 1 are cut out of where the dots show.
  expect(actors).toMatch(/<clipPath id="sv-off-lines"><path clip-rule="evenodd" d="M0 0H430V[\d.]+H0z(M24 [\d.]+h386v24h-386z){3}"/)
})

test('chips are one line high by how many are drawn, not by how many the folded rounds hold', () => {
  const heightOf = (presses: LinePress[]) => layoutOf(boardFrom(forty({ presses })), 430, false).boxes.get('task:39')?.h
  expect(heightOf([])).toBeGreaterThan(90)
  expect(heightOf([press('round:1', true)])).toBe(36)
})

test('a long title of a folded round makes no open chip taller', () => {
  const tasks = [inRound(1, 'A title that is far too long for one line of a chip, whatever its width'), inRound(2, 'Prices')]
  expect(layoutOf(boardFrom({ rounds: [opened(0), opened(10, 'B')], tasks }), 430, false).isLong).toBe(false)
})

// Three rounds of `size` tasks no two of which fit together.
const huge = (size: number): FlowState => ({ rounds: [opened(0, 'A'), opened(1, 'B'), opened(2, 'C')],
  tasks: Array.from({ length: 3 * size }, (_, i) => inRound(1 + Math.floor(i / size), `Part ${i}`)) })

test('what cannot be drawn all open folds again the rounds pressed longest ago, and each line says what its press will do', () => {
  const drawnWith = (presses: LinePress[]) => {
    const drawn = drawnFrom({ ...huge(120), presses })
    return { chips: chipTitles(drawn.source).length, open: drawn.zones.flatMap(z => (z.opens === 'line' && !z.isOpen ? [z.line] : [])), size: Math.max(drawn.source.length, drawn.actors.length) }
  }
  expect(drawnWith([])).toMatchObject({ chips: 120, open: ['round:3'] })
  const both = drawnWith([press('round:1', true, 10), press('round:2', true, 11)])
  expect(both.open).not.toContain('round:1')
  expect(both.open).toContain('round:2')
  expect(both.size).toBeLessThanOrEqual(SOURCE_LIMIT)
})

test('a round too big to draw by itself is a line, not the end of the drawing', () => {
  const { source, zones } = drawnFrom(huge(900))
  expect(lineTexts(source)).toHaveLength(3)
  expect(chipTitles(source)).toEqual([])
  expect(zones.filter(z => z.opens === 'line').map(z => z.label)).toEqual(['Open round 1: A', 'Open round 2: B', 'Open round 3: C'])
})

test('with no rounds what ran outside the flow leaves the board for its line, and the orchestrator does not count it', () => {
  const flow = { tasks: [task('Orders')], runs: [ran('a', 'Orders', 0, 5), ran('b', 'Look before', 2, 3), ...LOOK_UPS], finishedAt: AT + 60 * MIN }
  const { source } = drawnFrom(flow)
  expect(chipTitles(source)).toEqual(['Orders', 'Look before'])
  expect(lineTexts(source)).toEqual([['Outside the flow', '2 agents']])
  expect(source).toContain('>2/2 delivered, 2 workers, 0 reuses<')
  expect(chipTitles(drawnFrom({ ...flow, presses: [press('outside', true)] }).source)).toEqual(['Orders', 'Look before', 'And that', 'Who calls it'])
})

test('each line is a button over its whole box that says what its press does', () => {
  const { zones } = drawnFrom({ ...FORMS_AND_ERRORS, rounds: [opened(0), opened(20, 'Silent errors')] })
  expect(zones.filter(z => z.opens === 'line')).toEqual([
    { key: 'line:round:1', opens: 'line', line: 'round:1', isOpen: true, label: 'Open round 1', x: 24, y: 66, w: 386, h: 24 },
    { key: 'line:round:2', opens: 'line', line: 'round:2', isOpen: false, label: 'Close round 2: Silent errors', x: 24, y: 96, w: 386, h: 24 }])
})

// ---------------------------------------------------------------------------
// What moves.

/** The points a trip goes through, on the board: its place at rest and the ways off it. */
const waysIn = (actors: string): { isLetter: boolean; points: number[][] }[] =>
  [...actors.matchAll(/<g transform="translate\(([^,]+),([^)]*)\)"><g class="sv-trip"( opacity="0")? style="animation:(sv-t\d+) [^"]*">(.*?)<\/g><\/g>/g)].map(([, x, y, hidden, name = '', body = '']) => {
    const [, sx = '0', sy = '0'] = /<use [^>]*translate\(([^,]+),([^)]*)\)/.exec(body) ?? []
    const frames = actors.split(`@keyframes ${name}{`)[1]?.split('}}')[0] ?? ''
    return { isLetter: hidden !== undefined, points: [...frames.matchAll(/translate\(([-\d.]+)px,([-\d.]+)px\)/g)].map(([, dx, dy]) => [Math.round(Number(x) + Number(sx) + Number(dx)), Math.round(Number(y) + Number(sy) + Number(dy))]) }
  })

test('a letter from a chip of a folded round leaves from the line, and a worker that walks from there does too', () => {
  const next = AT + 20 * MIN
  // The delivery, then the next round and the same worker on its first task, all in one second.
  const flow: FlowState = { rounds: [opened(0, 'A'), { name: 'B', openedAt: next + 100 }], tasks: [inRound(1, 'Orders'), inRound(2, 'Prices')],
    runs: [run('a', 'Orders', { isLive: false, state: 'done', startedAt: AT, endedAt: next }), run('a', 'Prices', { startedAt: next + 200 })] }
  const { actors } = drawnFrom(flow, 430, next + 200)
  // The line of round 1 is at y 66, its middle at 78.
  const [reply, walk, letter] = waysIn(actors).sort((a, b) => a.points.length - b.points.length || a.points[0]![0]! - b.points[0]![0]!)
  const ways = [reply, walk, letter]
  expect(ways.find(w => w?.isLetter && w.points.at(-1)?.[1] === 60)?.points).toEqual([[24, 78], [10, 78], [10, 60]])
  const walker = ways.find(w => !w?.isLetter)
  // By its top left corner, kept within the board: the middle of the line less half the figure's height.
  expect(walker?.points.slice(0, 2)).toEqual([[3, 61], [2, 61]])
})

test('a letter to a chip of a folded round goes to its line, and who walks there is not drawn', () => {
  const flow: FlowState = { rounds: [opened(0, 'A'), opened(1, 'B')], tasks: [inRound(1, 'Orders'), inRound(1, 'Export'), inRound(2, 'Prices')],
    runs: [ran('a', 'Orders', 0, 2, { isLive: false }), ran('a', 'Export', 10)] }
  const { actors } = drawnFrom(flow, 430, AT + 10 * MIN)
  expect(waysIn(actors)).toEqual([{ isLetter: true, points: [[10, 60], [10, 78], [24, 78]] }])
  // The orchestrator alone.
  expect(actors.match(/<use /g)).toHaveLength(1)
})

const FOLD = /<rect x="0" y="0" width="386" height="24" fill="none" rx="6" stroke="#3aa97c" class="sv-fold" opacity="0"/
const twoRounds = (over: FlowState = {}): FlowState => ({ rounds: [opened(0, 'A'), opened(20, 'B')], tasks: [inRound(1, 'Orders'), inRound(2, 'Prices')], runs: [ran('a', 'Orders', 0, 10)], ...over })
const OPENING = AT + 20 * MIN

test('when a round opens the one before shrinks onto its line, once: the source is the same for half a minute, then without it', () => {
  const actorsAt = (at: number) => drawnFrom(twoRounds({ at }), 430, at).actors
  const first = actorsAt(OPENING)
  expect(first).toMatch(FOLD)
  expect(first).toContain('<g transform="translate(24,66)"><rect')
  expect(first).toContain('animation:sv-fold 0.9s ease-out 0s backwards')
  expect(first).toContain('@keyframes sv-fold{from{transform:scaleY(4);opacity:0}')
  for (const later of [900, 5000, 29_999]) expect(actorsAt(OPENING + later)).toBe(first)
  expect(actorsAt(OPENING + 30_000)).not.toContain('sv-fold')
})

test('the fold plays with neither a round closed or opened by hand, a drawing put back on the screen later, nor a first round', () => {
  const actorsOf = (flow: FlowState, since = 0) => drawnFrom(flow, 430, OPENING + 1000, since).actors
  expect(actorsOf(twoRounds())).toContain('sv-fold')
  for (const isOpen of [true, false]) expect(actorsOf(twoRounds({ presses: [press('round:1', isOpen, 5)] }))).not.toContain('sv-fold')
  expect(actorsOf(twoRounds(), OPENING + 500)).not.toContain('sv-fold')
  expect(foldingOf(linesFrom({ rounds: [opened(0)] }).lines)).toBeUndefined()
})

test('a worker that starts while the round folds does not start the fold again, and one that starts after it leaves it out', () => {
  const withStart = (ms: number) => drawnFrom(twoRounds({ runs: [ran('a', 'Orders', 0, 10), run('b', 'Prices', { startedAt: OPENING + ms })] }), 430, OPENING + ms).actors
  expect(withStart(500)).toContain('sv-fold 0.9s ease-out -0.5s backwards')
  expect(withStart(900)).not.toContain('sv-fold')
})

test('with reduced motion nothing folds', () => {
  const { actors } = drawnFrom(twoRounds(), 430, OPENING)
  expect(actors).toContain('@media (prefers-reduced-motion: reduce){.sv-fold{animation:none}}')
  expect(actors).toMatch(FOLD)
})

test('the time and a note change the lines or the chips, never what moves', () => {
  const flow = (minute: number, note: string): FlowState => ({ ...FORMS_AND_ERRORS, at: AT + minute * MIN, runs: FORMS_AND_ERRORS.runs!.map(r => (r.title === 'Guide' ? { ...r, note, count: `${minute}/90` } : r)) })
  const [before, later] = [flow(32, 'reading'), flow(47, 'running the tests')].map(f => drawnFrom(f))
  expect(before!.source).toContain('>1 of 3 · 12m<')
  expect(later!.source).toContain('>1 of 3 · 27m<')
  expect(later!.actors).toBe(before!.actors)
  expect(later!.height).toBe(before!.height)
})
