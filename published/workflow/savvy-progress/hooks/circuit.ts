// The Circuit: the flow drawn as a board. A task is a chip, a dependency a wire, a worker the crab sitting on the
// chip it works on. Pure: the panel hands it rows already put into words, colors and figures. It comes as two drawings,
// one over the other: the board, drawn again whenever a word on it changes, and the actors, all that moves. A drawing
// that is replaced starts its movements again, so the actors change only with the flow's events, never with the time.
import type { RunStep, Size, TesterResult } from '../types'
import { dockMarkup, docksOf } from './circuit-dock'
import type { Dock } from './circuit-dock'
import { HATCH_SECONDS, ROLL_SECONDS, rollEasing, rollTimeAt, SHELL_CSS, SHELL_STILL_CSS, SHELL_W, shellHalves, shellMarkup, shellTiming } from './egg'
import type { Shell } from './egg'
import { currentOf, inOrder } from './run-order'
import type { RunState } from './run-order'
import { fitting, FOLD_SECONDS, FOLD_STILL_CSS, foldingOf, foldMarkup, LINE_H, lineMarkup, lineZone, NO_LINES, openingsOf, OUTSIDE } from './round-lines'
import type { FlowLines } from './round-lines'
import { BOARD_COLOR as COLOR, cut, joinPixels, num, rect, SOURCE_LIMIT, text as write, widthOf } from './sketch'
import type { TextLook } from './sketch'
import { FONT } from './text'
import { TEST_TAG_COLORS, TEST_TAG_WORDS, TESTER_WORDS } from './tester'
import type { TestTag, TestTagWords, TrialTag } from './tester'
import { GANTT_LABEL } from './zones'
import type { Zone } from './zones'

/** What a task or a run shows of who does it, in the list's own words. */
type Face = { tag: string; color: string; model: string; figure: string }

/** A task of the plan; `key` is what a run's title is matched by, `after` the 1-based tasks it waits for. */
export type CircuitTask = Face & {
  key: string
  title: string
  after: number[]
  size?: Size
  /** As in `PlannedTask`. */
  asks?: true
  /** The number of the flow's round it is in, as in `PlannedTask`. */
  flowRound?: number
}

export type { RunState } from './run-order'

/** One row of the panel, live or past. */
export type CircuitRun = Face & {
  key: string
  title: string
  worker: string
  /** The worker's row now; a past one is what it did before. */
  isLive: boolean
  /** A past row whose title was a task of the plan. */
  isTask?: boolean
  /** For a tester's run, the key of the task it tries. */
  testOf?: string
  testWorker?: string
  testRound?: number
  testResult?: TesterResult
  trialTag?: TrialTag
  previousTest?: TrialTag
  state: RunState
  startedAt: number
  endedAt?: number
  /** The attempt at its task, from 1; the flow's rounds are in `rounds.ts`. */
  round: number
  note: string
  /** At work, and silent for too long: `note` says for how long, and is drawn as a warning. */
  isStill?: true
  count: string
  /** Optional detail for the worker's card. */
  stepLog?: readonly RunStep[]
  /** How many steps the worker left undone; `count` never holds them. */
  stepSkipped?: number
  /** 0 to 1, null when the worker reports no steps. */
  progress: number | null
}

export type CircuitWords = {
  lead: string
  messages: string
  outside: string
  ready: string
  attempt: string
  waitsFor: (tasks: string) => string
  folded: (count: number) => string
  tally: (delivered: number, all: number, workers: number, reuses: number) => string
  task: string
  again: string
  delivered: string
  failed: string
  tester?: TestTagWords
}

/** How the board is dressed: the orchestrator's model, the words, and the figures with the CSS that moves them. */
export type CircuitLook = {
  lead: string
  words: CircuitWords
  css: string
  figure: (name: string, isWalking: boolean) => string
  /** What a new worker arrives in. */
  shell: Shell
}

export type Chip = Face & {
  id: string
  n?: number
  title: string
  state: RunState | 'planned'
  note: string
  /** As in `CircuitRun`. */
  isStill?: true
  count: string
  progress: number | null
  /** As in `CircuitRun`. */
  round: number
  /** The chips it waits for. */
  after: string[]
  /** The worker's letter, and who it is, as in `CircuitRun`. */
  worker?: string
  workerId?: string
  /** The worker is on this chip now. */
  isSeated: boolean
  /** Outside the plan. */
  isOutside: boolean
  tester?: { worker?: string; label: string; color: string }
  /** The key of the line it is under; none in a flow with no rounds. */
  line?: string
}

type TestLetter = { tester: string; color: string }
export type Mail = { worker: string; isReply: boolean; text: string; test?: TestLetter }
export type Trip = { kind: 'letter' | 'walk'; worker: string; from: string | null; to: string | null; at: number; state?: 'done' | 'failed';
  dock?: { isReply: boolean; color: string } }
/** `workers` and `reuses` are the flow's own; `tally` is what its rounds make the orchestrator say. */
export type Board = { chips: Chip[]; mail: Mail[]; trips: Trip[]; workers: number; reuses: number; words: CircuitWords } & FlowLines

const SECOND_MS = 1000
// A letter and a walker take as long, however far they go.
const MOVE_SECONDS = 2
// How long after the last event its trips are still drawn: a panel opened later than that does not play them again.
const TRIPS_KEPT_MS = 30_000

const MAIL_SHOWN = 4

// A, B… Z, AA, AB…
const letterOf = (i: number): string => (i >= 26 ? letterOf(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))

// The tasks each one asks to wait for, less those that are not there, itself and repeats.
const linksOf = (tasks: CircuitTask[]): number[][] =>
  tasks.map((t, i) => [...new Set(t.after)].filter(n => n >= 1 && n <= tasks.length && n !== i + 1))

// What each task really waits for: a plan can also close a loop, which is dropped at the wire that closes it.
const dependencies = (tasks: CircuitTask[]): number[][] => {
  const asked = linksOf(tasks)
  const kept: number[][] = tasks.map(() => [])
  const reaches = (from: number, to: number, seen = new Set<number>()): boolean =>
    from === to || (kept[from - 1] ?? []).some(n => !seen.has(n) && reaches(n, to, seen.add(n)))
  asked.forEach((list, i) => list.forEach(n => { if (!reaches(n, i + 1)) kept[i]?.push(n) }))
  return kept
}

const dockTag = (run: CircuitRun, attempts: readonly CircuitRun[], words: TestTagWords): Chip['tester'] => {
  const last = attempts.at(-1)
  const isTrying = last?.state === 'running' || last?.state === 'waiting'
  const tag: TestTag | undefined = run.trialTag?.tag ?? (last && (last.testResult ?? { kind: isTrying ? 'trying' : 'noVerdict' }))
  if (!tag) return undefined
  const testerId = run.trialTag?.testerId
  const isLastRound = last?.testRound === undefined || run.trialTag?.round === undefined || last.testRound === run.trialTag.round
  const tester = testerId !== undefined ? attempts.find(t => t.worker === testerId)
    : isLastRound && (tag.kind !== 'trying' || isTrying) ? last : undefined
  return { worker: tester?.worker, label: words.tag(tag), color: TEST_TAG_COLORS[tag.kind] }
}

/** `flow` holds the lines the chips are under, made of these same tasks and runs: a row is told by what it is, not by its title. */
export const boardOf = (tasks: CircuitTask[], runs: CircuitRun[], words: CircuitWords, flow: FlowLines = NO_LINES): Board => {
  const rows = inOrder(runs.filter(r => r.testOf === undefined))
  const tests = new Map<CircuitRun, CircuitRun[]>()
  for (const tester of inOrder(runs.filter(r => r.testOf !== undefined))) {
    const developer = rows.findLast(r => r.worker === tester.testWorker && r.key === tester.testOf && r.startedAt <= tester.startedAt
      && (r.endedAt === undefined || r.endedAt >= tester.startedAt))
    if (developer) tests.set(developer, [...(tests.get(developer) ?? []), tester])
  }
  const letters = new Map<string, string>()
  for (const r of rows) if (!letters.has(r.worker)) letters.set(r.worker, letterOf(letters.size))
  const letter = (r: CircuitRun): string => letters.get(r.worker) ?? ''
  const lineOf = new Map(flow.lines.flatMap(l => [...l.tasks, ...l.runs].map((row): [CircuitTask | CircuitRun, string] => [row, l.key])))
  const under = (row: CircuitTask | CircuitRun): Pick<Chip, 'line'> => {
    const line = lineOf.get(row)
    return line === undefined ? {} : { line }
  }

  const seated = new Set<string>()
  const shownOn = new Map<CircuitRun, string>()
  const testWords = words.tester ?? TEST_TAG_WORDS.en
  const started = (id: string, own: CircuitRun[], rest: Pick<Chip, 'after' | 'isOutside' | 'line'> & { n?: number }): Chip => {
    const r = currentOf(own)!
    shownOn.set(r, id)
    const isSeated = r.isLive && !seated.has(r.worker)
    if (isSeated) seated.add(r.worker)
    const tester = dockTag(r, tests.get(r) ?? [], testWords)
    return { id, ...rest, tag: r.tag, color: r.color, model: r.model, figure: r.figure, title: r.title, state: r.state, note: r.note, ...(r.isStill ? { isStill: true } : {}), count: r.count,
      progress: r.progress, round: Math.max(r.round, own.length), worker: letter(r), workerId: r.worker, isSeated,
      ...(tester ? { tester } : {}) }
  }

  const after = dependencies(tasks)
  const rowsOf = tasks.map(t => rows.filter(r => r.key === t.key))
  const isDelivered = (n: number): boolean => currentOf(rowsOf[n - 1] ?? [])?.state === 'done'
  const planned = tasks.map((t, i): Chip => {
    const own = rowsOf[i] ?? []
    const place = { n: i + 1, after: (after[i] ?? []).map(n => `task:${n}`), isOutside: false, ...under(t) }
    if (own.length) return { ...started(`task:${i + 1}`, own, place), title: t.title }
    const waits = (after[i] ?? []).filter(n => !isDelivered(n))
    return { id: `task:${i + 1}`, ...place, tag: t.tag, color: t.color, model: t.model, figure: t.figure, title: t.title, state: 'planned',
      note: waits.length ? words.waitsFor(waits.join(', ')) : words.ready, count: '', progress: null, round: 1, isSeated: false }
  })

  // Outside the plan, line by line: a worker's latest work there, and each task a new plan dropped.
  const inPlan = new Map<string, string>()
  tasks.forEach((t, i) => { if (!inPlan.has(t.key)) inPlan.set(t.key, `task:${i + 1}`) })
  const prefix = (r: CircuitRun): string => { const line = lineOf.get(r); return line === undefined ? '' : `${line} ` }
  const workerChip = (r: CircuitRun): string => `${prefix(r)}worker:${r.worker}`
  const goneChip = (r: CircuitRun): string => `${prefix(r)}gone:${r.key}`
  const loose = new Map<string, CircuitRun[]>()
  const latest = new Map<string, CircuitRun>()
  for (const r of rows) if (!inPlan.has(r.key)) latest.set(workerChip(r), r)
  const shownAsLatest = new Set([...latest.values()].map(goneChip))
  for (const r of rows) {
    if (inPlan.has(r.key)) continue
    // From the worker's first work there, so that its chip keeps its place when the work changes.
    loose.set(workerChip(r), [latest.get(workerChip(r))!])
    if (r.isTask && !shownAsLatest.has(goneChip(r))) loose.set(goneChip(r), [...(loose.get(goneChip(r)) ?? []), r])
  }
  const outside = [...loose].map(([id, own]) => started(id, own, { after: [], isOutside: true, ...under(own[0]!) }))

  // Every start is a letter from the orchestrator, every end one back; a delivery comes before the task it frees.
  const seen = new Set<string>()
  const previous = new Map<string, string>()
  const trips: Trip[] = []
  const mail: (Mail & { at: number })[] = rows.flatMap(r => {
    const worker = letter(r)
    const to = inPlan.get(r.key) ?? (r.isTask && loose.has(goneChip(r)) ? goneChip(r) : workerChip(r))
    const from = previous.get(r.worker) ?? null
    if (from !== to) trips.push({ kind: 'walk', worker, from, to, at: r.startedAt })
    previous.set(r.worker, to)
    if (from !== null) trips.push({ kind: 'letter', worker, from: null, to, at: r.startedAt })

    const isAgain = r.round > 1 || seen.has(`${r.worker} ${r.key}`)
    seen.add(`${r.worker} ${r.key}`)
    const sent = { at: r.startedAt, worker, isReply: false, text: `${isAgain ? words.again : words.task}: ${r.title}` }
    if (r.state !== 'done' && r.state !== 'failed') return [sent]
    const at = r.endedAt ?? r.startedAt
    trips.push({ kind: 'letter', worker, from: to, to: null, at, state: r.state })
    return [sent, { at, worker, isReply: true, text: `${r.state === 'done' ? words.delivered : words.failed}: ${r.title}` }]
  })

  for (const [developer, attempts] of tests) {
    const id = shownOn.get(developer)
    if (!id) continue
    const worker = letter(developer)
    const current = developer.trialTag?.tag.kind === 'trying' ? developer.previousTest : developer.trialTag
    for (const [i, tester] of attempts.entries()) {
      const round = tester.testRound ?? (tester.worker === developer.trialTag?.testerId ? developer.trialTag.round : undefined) ?? i + 1
      const send = (at: number, tag: TestTag, isReply: boolean): void => {
        const color = TEST_TAG_COLORS[tag.kind]
        mail.push({ at, worker, isReply, text: testWords.letter(tag, round), test: { tester: TESTER_WORDS.en.tester, color } })
        trips.push({ kind: 'letter', worker, from: id, to: id, at, dock: { isReply, color } })
      }
      send(tester.startedAt, { kind: 'trying' }, false)
      if (tester.endedAt === undefined) continue
      const tag = current?.round === round && !attempts.slice(i + 1).some(later => later.testRound === round) ? current.tag : undefined
      const saved = tester.testResult
      const result = saved?.kind === 'defects' && saved.highCount === undefined && tag?.kind === 'defects' ? tag
        : saved ?? (tag?.kind === 'disputed' ? { kind: 'defects' } : tag)
      send(tester.endedAt, result ?? { kind: 'noVerdict' }, true)
    }
  }
  mail.sort((a, b) => a.at - b.at || Number(b.isReply) - Number(a.isReply))

  const inFlow = rows.filter(r => lineOf.get(r) !== OUTSIDE)
  const workers = new Set(inFlow.map(r => r.worker)).size
  const lines = flow.lines.filter(line => !line.isOutside || !line.runs.length || line.runs.some(run => run.testOf === undefined))
  return { ...flow, lines, chips: [...planned, ...outside], trips, workers, reuses: inFlow.length - workers, words,
    mail: mail.slice(-MAIL_SHOWN).reverse().map(({ at: _, ...m }) => m) }
}

// ---------------------------------------------------------------------------
// Layout: a band per dependency level, broken into rows of as many chips as fit. Wires run in the gutters between
// rows and in the gaps between columns, each source in a lane of its own.

type Box = { x: number; y: number; w: number; h: number; row: number; col: number; isSlim: boolean }
type Point = readonly [number, number]
type LinePlace = { y: number; isOpen: boolean }
export type Layout = {
  boxes: Map<string, Box>
  docks: Map<string, Dock>
  /** `halo` is the width of the dark edge that cuts what a wire crosses, 0 where the wires are too close for one. */
  wires: { from: string; to: string; points: Point[]; halo: number }[]
  /** Where the orchestrator's line leaves the gutter above each row. */
  gutters: number[]
  /** The foot of each "outside the plan" label. */
  labels: number[]
  /** The top of each "so many finished", in the place of the delivered levels it stands for. */
  folds: { y: number; count: number }[]
  /** The delivered chips those stand for, in all. */
  folded: number
  /** The top of each line of the flow, by its key. */
  lines: Map<string, LinePlace>
  /** The line each chip is folded in, by the chip's id: what goes there goes to the line. */
  homes: Map<string, LinePlace>
  isLong: boolean
  height: number
}

const LEFT = 24
const RIGHT = 20
const GAP = 24
const CHIP_MIN = 170
const COLS_MAX = 4
const OPEN_H = 94
const LONG_H = 110
const SLIM_H = 36
const SLIM_OVER = 9
const LANE = 6
// The room for the wires that go down beside a column, and the widest halo of a wire.
const TRACKS_W = 12
const HALO = 7
const WIRE = 2.5
const WIRE_BUSY = 3.5
const LEAD_TOP = 8
const BUS_X = 10
const BUS_GUTTER = 7
const FOLD_H = 22
const LABEL_H = 20
// A line has this much over it, and a bit more under a row of chips.
const LINE_GAP = 6
const LINE_GAP_CHIPS = 6
const TITLE_PX = 12
const TITLE = { size: TITLE_PX, isBold: true }
const BOLD = { isBold: true }
const SIDE_X = 50
const PAD = 8

const leadHeight = (W: number): number => (W < 340 ? 68 : 52)
const isOpen = (c: Chip): boolean => c.state === 'running' || c.state === 'waiting'
// What was delivered feeds work under way.
const isBusyWire = (from?: Chip, to?: Chip): boolean => from?.state === 'done' && to !== undefined && isOpen(to)

const lineWidth = (W: number): number => W - LEFT - RIGHT

// The orchestrator's line down the board, then the short one to `line`.
const busToLine = ({ y }: LinePlace): [Point, Point] => [[BUS_X, y + LINE_H / 2], [LEFT, y + LINE_H / 2]]

const busTo = (layout: Pick<Layout, 'gutters'>, b: Box): [Point, Point, Point] => {
  const x = b.x + 16
  const y = (layout.gutters[b.row] ?? 0) + BUS_GUTTER
  return [[BUS_X, y], [x, y], [x, b.y]]
}

type Seat = { x: number; y: number; scale: number; ceiling: number }
const seatOf = (layout: Layout, b: Box): Seat => b.isSlim ? { x: 6, y: 4, scale: .85, ceiling: 1 }
  : { x: 6, y: layout.isLong ? 60 : 38, scale: 1.2, ceiling: layout.isLong ? 53 : 20 }
const seatPoint = (layout: Layout, b: Box): Point => {
  const { x, y } = seatOf(layout, b)
  return [b.x + x, b.y + y]
}

// The middle of the crab on that seat, in the crab's own pixels.
const CRAB_MIDDLE = { x: 15, y: 17 }
const CRAB_FEET = { x: 15, y: 26 }
const shellPoint = (layout: Layout, b: Box): Point => {
  const [x, y] = seatPoint(layout, b)
  const { scale } = seatOf(layout, b)
  return [x + CRAB_MIDDLE.x * scale, y + CRAB_MIDDLE.y * scale]
}

const levelsOf = (chips: Chip[]): Chip[][] => {
  const byId = new Map(chips.map(c => [c.id, c]))
  const depth = new Map<string, number>()
  const depthOf = (c: Chip): number => {
    const known = depth.get(c.id)
    if (known !== undefined) return known
    const d = c.after.length ? 1 + Math.max(...c.after.map(id => { const from = byId.get(id); return from ? depthOf(from) : -1 })) : 0
    depth.set(c.id, d)
    return d
  }
  const levels: Chip[][] = []
  for (const c of chips) (levels[depthOf(c)] ??= []).push(c)
  return levels.filter(l => l?.length)
}

// What the board is made of from the orchestrator down: lines, what stands for folded levels, labels, groups of chips.
type Band = { kind: 'line'; line: string } | { kind: 'fold'; count: number } | { kind: 'label' } | { kind: 'chips'; chips: Chip[] }

// The chips of one round, or of a flow with none: only its own links make its levels.
const bandsOf = (chips: Chip[], isFolded: boolean, isLabelled: (inPlan: Chip[]) => boolean): Band[] => {
  const inPlan = chips.filter(c => !c.isOutside)
  const outside = chips.filter(c => c.isOutside)
  const levels = levelsOf(inPlan)
  const kept = isFolded ? levels.filter(l => l.some(c => c.state !== 'done')) : levels
  const count = inPlan.length - kept.flat().length
  return [...(count ? [{ kind: 'fold', count } as const] : []), ...kept.map(l => ({ kind: 'chips', chips: l } as const)),
    ...(outside.length ? [...(isLabelled(inPlan) ? [{ kind: 'label' } as const] : []), { kind: 'chips', chips: outside } as const] : [])]
}

/** `isFolded` folds the delivered levels of what is open; `open` are the lines that are. */
export const layoutOf = (board: Board, W: number, isFolded: boolean, open: ReadonlySet<string> = new Set(board.lines.filter(l => l.isOpen).map(l => l.key))): Layout => {
  const cols = Math.max(1, Math.min(COLS_MAX, Math.floor((W - LEFT - RIGHT + GAP) / (CHIP_MIN + GAP))))
  const w = (W - LEFT - RIGHT - GAP * (cols - 1)) / cols
  const bands = [...bandsOf(board.chips.filter(c => c.line === undefined), isFolded, inPlan => inPlan.length > 0),
    ...board.lines.flatMap((l): Band[] => [{ kind: 'line', line: l.key },
      ...(open.has(l.key) ? bandsOf(board.chips.filter(c => c.line === l.key), isFolded, () => !l.isOutside) : [])])]
  const groups = bands.flatMap(b => (b.kind === 'chips' ? [b.chips] : []))

  const shown = board.chips.filter(c => c.line === undefined || open.has(c.line))
  const isDense = shown.length > SLIM_OVER
  const slim = new Set(isDense ? groups.filter(g => !g.some(isOpen)).flat().map(c => c.id) : [])
  const isLong = shown.some(c => !slim.has(c.id) && widthOf(c.title, TITLE) > w - SIDE_X - 6)

  // A chip sits as near as it can under the ones it waits for.
  const col = new Map<string, number>()
  const rows: Chip[][] = []
  const rowsIn = new Map<Chip[], number>()
  for (const group of groups) {
    rowsIn.set(group, Math.ceil(group.length / cols))
    const under = (c: Chip): number => {
      const from = c.after.map(id => col.get(id)).filter(n => n !== undefined)
      return from.length ? from.reduce((a, b) => a + b, 0) / from.length : 0
    }
    const ordered = group.map((c, i) => ({ c, i, at: under(c) })).sort((a, b) => a.at - b.at || a.i - b.i)
    for (let i = 0; i < ordered.length; i += cols) {
      const taken = new Set<number>()
      const row = ordered.slice(i, i + cols)
      for (const { c, at } of row) {
        let k = Math.round(at) % cols
        while (taken.has(k)) k = (k + 1) % cols
        taken.add(k)
        col.set(c.id, k)
      }
      rows.push(row.map(r => r.c))
    }
  }
  const rowOf = new Map(rows.flatMap((r, i) => r.map(c => [c.id, i] as const)))

  // Each source has a lane of its own in every gutter its wires cross: the one under it, and the one over their end.
  const lanes = rows.map(() => new Map<string, number>())
  const take = (gutter: number, source: string): void => {
    const own = lanes[gutter]
    if (own && !own.has(source)) own.set(source, own.size)
  }
  const links = rows.flat().flatMap(c => c.after.filter(id => rowOf.has(id)).map((from, i, all) => ({ from, to: c.id, i, of: all.length })))
  for (const { from, to } of links) {
    take(rowOf.get(from)! + 1, from)
    take(rowOf.get(to)!, from)
  }

  // Over more than one row a wire goes down beside its end's column, each source on a track of its own there.
  const tracks = new Map<string, { col: number; start: number; end: number; track: number }>()
  const trackKey = (from: string, to: string): string => `${col.get(to)} ${from}`
  for (const { from, to } of links) {
    const [start, end] = [rowOf.get(from)! + 1, rowOf.get(to)!]
    if (end > start) tracks.set(trackKey(from, to), { col: col.get(to)!, start, end: Math.max(end, tracks.get(trackKey(from, to))?.end ?? 0), track: 0 })
  }
  const placed: { col: number; start: number; end: number; track: number }[] = []
  for (const t of [...tracks.values()].sort((a, b) => a.start - b.start)) {
    const taken = placed.filter(p => p.col === t.col && p.end >= t.start).map(p => p.track)
    while (taken.includes(t.track)) t.track++
    placed.push(t)
  }
  // The tracks of a column stand as far apart as a lane, closer when there are many.
  const spacingOf = (c: number): number => Math.min(LANE, TRACKS_W / Math.max(1, ...placed.filter(p => p.col === c).map(p => p.track)))

  const boxes = new Map<string, Box>()
  const gutters: number[] = []
  const labels: number[] = []
  const folds: Layout['folds'] = []
  const lines = new Map<string, LinePlace>()
  let y = LEAD_TOP + leadHeight(W)
  const placeRow = (row: Chip[], i: number): void => {
    gutters.push(y)
    y += 18 + (lanes[i]?.size ?? 0) * LANE
    const isSlim = row.every(c => slim.has(c.id))
    const h = isSlim ? SLIM_H : isLong ? LONG_H : OPEN_H
    for (const c of row) {
      const k = col.get(c.id) ?? 0
      boxes.set(c.id, { x: LEFT + k * (w + GAP), y, w, h, row: i, col: k, isSlim })
    }
    y += h
  }
  for (const [i, band] of bands.entries()) {
    if (band.kind === 'line') {
      y += LINE_GAP + (bands[i - 1]?.kind === 'chips' ? LINE_GAP_CHIPS : 0)
      lines.set(band.line, { y, isOpen: open.has(band.line) })
      y += LINE_H
    } else if (band.kind === 'fold') {
      folds.push({ y, count: band.count })
      y += FOLD_H
    } else if (band.kind === 'label') {
      y += LABEL_H
      labels.push(y)
    } else {
      const first = gutters.length
      rows.slice(first, first + (rowsIn.get(band.chips) ?? 0)).forEach((row, k) => placeRow(row, first + k))
    }
  }
  const homes = new Map(board.chips.flatMap(c => {
    const line = c.line === undefined ? undefined : lines.get(c.line)
    return line && !line.isOpen ? [[c.id, line] as const] : []
  }))

  const laneY = (gutter: number, source: string): number => (gutters[gutter] ?? 0) + 14 + (lanes[gutter]?.get(source) ?? 0) * LANE
  const wires = links.map(({ from, to, i, of }) => {
    const [p, q] = [boxes.get(from)!, boxes.get(to)!]
    // Up to six ends stand a tenth of the chip apart; more share its right side, clear of where the wires above leave.
    const [x0, x1] = [p.x + p.w * .55, q.x + q.w * (of > 6 ? .6 + i * .35 / (of - 1) : .4 + i * .1)]
    const y0 = laneY(p.row + 1, from)
    const start: Point[] = [[x0, p.y + p.h], [x0, y0]]
    const way = tracks.get(trackKey(from, to))
    if (!way || q.row === p.row + 1) return { from, to, halo: HALO, points: [...start, [x1, y0], [x1, q.y]] as Point[] }
    const spacing = spacingOf(way.col)
    const [gap, y1] = [q.x + q.w + 4 + way.track * spacing, laneY(q.row, from)]
    // No wider than leaves the wire beside it whole.
    const halo = Math.max(0, Math.min(HALO, 2 * spacing - WIRE_BUSY))
    return { from, to, halo, points: [...start, [gap, y0], [gap, y1], [x1, y1], [x1, q.y]] as Point[] }
  })
  const height = y + 12
  const tags = board.chips.flatMap(c => c.tester ? [[c.id, c.tester] as const] : [])
  const docks = docksOf(tags, boxes, W, height, tags.length ? [
    ...wires,
    ...[...boxes.values()].map(b => ({ points: busTo({ gutters }, b), halo: 0, isBus: true as const })),
  ] : [], [
    ...[...lines.values()].map(line => ({ x: LEFT, y: line.y, w: lineWidth(W), h: LINE_H })),
    ...folds.map(fold => ({ x: LEFT, y: fold.y, w: lineWidth(W), h: FOLD_H })),
    ...labels.map(y => ({ x: LEFT, y: y - LABEL_H, w: lineWidth(W), h: LABEL_H })),
  ])
  return { boxes, docks, wires, gutters, labels, folds, folded: folds.reduce((sum, f) => sum + f.count, 0), lines, homes, isLong, height }
}

// ---------------------------------------------------------------------------
// Drawing.

// A wire takes at least 50 characters of the source: in fact some 280, its path twice and its two ends. The bound is
// that loose for the plans whose delivered levels fold away with their wires.
const WIRE_CHARS = 50

/** False for a plan with too many links to fit, told before the board and the layout, whose cost grows with them. Of its
 * `rounds` those that do not fit are folded, so each one has room for as many. */
export const isDrawable = (tasks: CircuitTask[], rounds = 0): boolean =>
  linksOf(tasks).reduce((sum, links) => sum + links.length, 0) <= Math.max(1, rounds) * SOURCE_LIMIT / WIRE_CHARS

// A tier's color, lightened to read as text and as a line on the dark board.
const lighten = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16)
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v + (255 - v) * .4).toString(16).padStart(2, '0')).join('')}`
}

const text = (x: number, y: number, s: string, { fill = COLOR.text, ...look }: TextLook = {}): string => write(x, y, s, { ...look, fill })
const path = (points: readonly Point[]): string => `M${points.map(([x, y]) => `${num(x)} ${num(y)}`).join('L')}`
const tick = (x: number, y: number): string => `<path d="M${num(x - 6)} ${num(y)}l4.500 4.500 8-9" fill="none" stroke="${COLOR.done}" stroke-width="2.400"/>`

// A title over two lines, broken at a space when there is one.
const twoLines = (s: string, room: number): [string, string] => {
  if (widthOf(s, TITLE) <= room) return [s, '']
  const words = s.split(' ')
  let n = 0
  while (n < words.length && widthOf(words.slice(0, n + 1).join(' '), TITLE) <= room) n++
  if (n) return [words.slice(0, n).join(' '), cut(words.slice(n).join(' '), room, TITLE)]
  let k = 1
  while (widthOf(s.slice(0, k + 1), TITLE) <= room) k++
  return [s.slice(0, k), cut(s.slice(k), room, TITLE)]
}

const badge = (x: number, y: number, letter: string): string =>
  `<circle cx="${num(x)}" cy="${num(y)}" r="8" fill="${COLOR.badge}" stroke="${COLOR.ink}" stroke-width="1.500"/>${text(x, y + 4, letter, { size: letter.length > 1 ? 9 : 11, fill: COLOR.ink, isBold: true, end: 'middle' })}`

// An open chip's figure with its letter.
const WALKER_W = 42
const WALKER_H = 34

// The first trip of a worker, from the orchestrator: it is born at the end of it. One sent again only walks.
const isBirth = (trip: Trip): boolean => trip.kind === 'walk' && trip.from === null

/** `seconds`: how far the trip was when the newest one started. */
type MovingTrip = { trip: Trip; seconds: number }
/** `fold` is the line of a round that closes as the next one opens. */
type Moves = { trips: MovingTrip[]; fold?: { line: string; seconds: number } }
const NO_MOVES: Moves = { trips: [] }

// What was under way when the newest trip, or round, started. The time only tells when all of them are over, and they leave
// together: any one leaving before would start the others again. The trips from before `since` were seen elsewhere.
const movingAt = (board: Board, at: number, since: number): Moves => {
  const trips = board.trips.filter(t => t.at > since)
  const folding = foldingOf(board.lines)
  const fold = folding && folding.at > since ? folding : undefined
  const newest = trips.reduce((last, t) => Math.max(last, t.at), fold?.at ?? 0)
  if (at - newest >= TRIPS_KEPT_MS) return NO_MOVES
  const moving = trips.map(trip => ({ trip, seconds: (newest - trip.at) / SECOND_MS }))
    .filter(({ trip, seconds }) => seconds < (isBirth(trip) ? HATCH_SECONDS : MOVE_SECONDS))
  const seats = new Map(board.chips.filter(c => c.isSeated).map(c => [c.worker, c.id]))
  // Keep one walker when a worker is sent again before it lands.
  const walks = new Map<string, Trip>()
  for (const { trip } of moving) {
    if (trip.kind === 'walk' && seats.get(trip.worker) === trip.to) walks.set(trip.worker, trip)
  }
  const foldSeconds = fold ? (newest - fold.at) / SECOND_MS : FOLD_SECONDS
  return { trips: moving.filter(({ trip }) => trip.kind === 'letter' || walks.get(trip.worker) === trip),
    ...(fold && foldSeconds < FOLD_SECONDS ? { fold: { line: fold.line, seconds: foldSeconds } } : {}) }
}

// From the orchestrator's line to a chip, or to the line it is folded in; nowhere for a chip of a folded level.
const wayTo = (layout: Layout, id: string): Point[] | undefined => {
  const b = layout.boxes.get(id)
  if (b) return busTo(layout, b)
  const home = layout.homes.get(id)
  return home && busToLine(home)
}

const tripWay = (trip: Trip, layout: Layout, W: number): Point[] => {
  const lead: Point = [BUS_X, LEAD_TOP + leadHeight(W)]
  if (trip.kind === 'letter') {
    if (trip.dock && trip.to !== null) {
      const box = layout.boxes.get(trip.to)
      const dock = layout.docks.get(trip.to)
      if (!box || !dock) return []
      const way: Point[] = [shellPoint(layout, box), [dock.x + dock.w / 2, dock.y + dock.h / 2]]
      return trip.dock.isReply ? way.reverse() : way
    }
    const way = wayTo(layout, trip.to ?? trip.from ?? '')
    if (!way) return []
    return trip.to === null ? [lead, ...way].reverse() : [lead, ...way]
  }
  const from = trip.from === null ? undefined : layout.boxes.get(trip.from)
  const to = trip.to === null ? undefined : layout.boxes.get(trip.to)
  if (!to) return []

  const lineWay = (): Point[] => {
    const [out, into] = [trip.from === null ? undefined : wayTo(layout, trip.from), busTo(layout, to)]
    if (!out) return [lead, ...into]
    const wire = layout.wires.find(w => (w.from === trip.from && w.to === trip.to) || (w.to === trip.from && w.from === trip.to))
    if (wire) return wire.from === trip.from ? wire.points : [...wire.points].reverse()
    // In one row there is no need to go all the way back to the bus.
    const skip = from?.row === to.row ? 1 : 0
    return [...out.slice(skip).reverse(), ...into.slice(skip)]
  }
  // On a line what moves is centered, and kept whole within the board.
  const within = (x: number, w: number): number => Math.max(2 + w / 2, Math.min(W - 2 - w / 2, x))
  if (isBirth(trip)) return [...lineWay().map(([x, y]): Point => [within(x, SHELL_W * seatOf(layout, to).scale), y]), shellPoint(layout, to)]
  // A figure is placed by its top left corner.
  const onLine = lineWay().map(([x, y]): Point => [within(x, WALKER_W) - WALKER_W / 2, y - WALKER_H / 2])
  return [...(from ? [seatPoint(layout, from)] : []), ...onLine, seatPoint(layout, to)]
}

type Corner = { point: Point; distance: number }

const cornersOf = (points: Point[]): Corner[] => {
  const corners: Corner[] = []
  for (const point of points) {
    const previous = corners.at(-1)
    const step = previous ? Math.hypot(point[0] - previous.point[0], point[1] - previous.point[1]) : 0
    if (!previous || step) corners.push({ point, distance: (previous?.distance ?? 0) + step })
  }
  return corners
}

// The keyframes that take a trip along its way: at one pace, or as a shell rolls.
const tripFrames = (name: string, corners: Corner[], end: Corner, trip: Trip): string => {
  const times = corners.map(({ distance }) => (isBirth(trip) ? rollTimeAt : Number)(distance / end.distance))
  const frames = corners.map(({ point: [x, y] }, i) => {
    const [time = 0, next] = times.slice(i)
    const easing = isBirth(trip) && next !== undefined ? `;animation-timing-function:${rollEasing(time, next)}` : ''
    return `${Number((100 * time).toFixed(3))}%{transform:translate(${num(x - end.point[0])}px,${num(y - end.point[1])}px)${trip.kind === 'letter' ? ';opacity:1' : ''}${easing}}`
  })
  return `@keyframes ${name}{${frames.join('')}}`
}

const envelope = (color: string): string =>
  rect(-9, -6, 18, 12, COLOR.strong, ` rx="2" stroke="${color}" style="filter:drop-shadow(0 0 3px ${color})"`)
  + `<path d="M-9-5 0 1 9-5" fill="none" stroke="${COLOR.ink}"/>`

const DOT_DASH = 6
const DOT_GAP = 18
const wireEnds = (points: Point[]): string => ([points[0], points.at(-1)] as Point[])
  .map(([x, y]) => `<circle cx="${num(x)}" cy="${num(y)}" r="3.500" fill="${COLOR.pin}" stroke="none"/>`).join('')
const OFF_LINES = 'sv-off-lines'
const WIRE_DOTS_CSS = `.sv-wire-dots{animation:sv-dots 1s linear infinite}@keyframes sv-dots{to{stroke-dashoffset:-${DOT_DASH + DOT_GAP}}}`

const workerBadge = (c: Chip, { x, y, scale }: Seat): string => c.worker ? badge(x + 27 * scale, y + 26 * scale, c.worker) : ''

const boardHeight = (board: Board, layout: Layout): number => layout.height + (board.mail.length ? 32 + board.mail.length * 18 : 0)

const svgOf = (W: number, height: number, body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${num(height)}" viewBox="0 0 ${W} ${num(height)}" font-family="${FONT}">${body}</svg>`

const drawBoard = (board: Board, W: number, look: CircuitLook, layout: Layout): string => {
  const { words } = board
  const toneOf = (c: Chip): string => (c.isStill ? COLOR.waiting : c.state === 'running' ? lighten(c.color) : COLOR[c.state])
  const byId = new Map(board.chips.map(c => [c.id, c]))
  // Cut, these words would lose the time they are there for: where they do not fit they are written a size smaller.
  const stillWords = (note: string, x: number, y: number, room: number): string => {
    const look = widthOf(note) > room ? { size: 10 } : {}
    return text(x, y, cut(note, room, look), { ...look, fill: COLOR.waiting })
  }

  // The place of a figure is left empty: the actors fill it.
  const seat = (c: Chip, b: Box): string => {
    if (c.isSeated) return ''
    const place = seatOf(layout, b)
    const { x, y, scale } = place
    const [cx, cy] = [x + 15 * scale, y + 14 * scale]
    return (c.state === 'done' ? tick(cx, cy)
      : `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(11 * scale)}" fill="none" stroke="${toneOf(c)}" stroke-dasharray="4 4"/>`) + workerBadge(c, place)
  }

  const chip = (c: Chip, b: Box): string => {
    const isPlanned = c.state === 'planned'
    const tone = toneOf(c)
    const strong = isPlanned ? COLOR.quiet : COLOR.strong
    const model = isPlanned ? COLOR.quiet : COLOR.model
    const attempt = c.round > 1 ? `${words.attempt} ${c.round}` : ''
    let g = rect(0, 0, b.w, b.h, isPlanned ? COLOR.plannedChip : COLOR.chip, ` rx="6" stroke="${tone}" stroke-width="${isPlanned ? 1 : 1.7}"${isPlanned ? ' stroke-dasharray="4 3"' : ''}`)
    if (b.isSlim) {
      const isTicked = c.state === 'done' && c.isSeated
      const title = [c.n ? `${c.n}.` : '', c.title].filter(Boolean).join(' ')
      g += seat(c, b) + text(44, 15, cut(title, b.w - 44 - (isTicked ? 26 : 6), { size: TITLE_PX }), { size: TITLE_PX, fill: strong })
        + (c.isStill ? stillWords(c.note, 44, 29, b.w - 50) : text(44, 29, cut([c.model, attempt].filter(Boolean).join(' · '), b.w - 50), { fill: model })) + (isTicked ? tick(b.w - 14, 14) : '')
    } else {
      const down = layout.isLong ? 16 : 0
      const room = b.w - SIDE_X - 6
      const countW = c.count ? widthOf(c.count, BOLD) + 8 : 0
      g += text(PAD, 17, cut([c.n, c.tag].filter(Boolean).join(' · '), b.w - 2 * PAD - countW, BOLD), { fill: isPlanned ? COLOR.quiet : lighten(c.color), isBold: true })
      if (c.count) g += text(b.w - PAD, 17, c.count, { fill: strong, isBold: true, end: 'end' })
      const title = { ...TITLE, fill: strong }
      if (layout.isLong) {
        const [first, second] = twoLines(c.title, b.w - 2 * PAD)
        g += text(PAD, 34, first, title) + (second ? text(PAD, 49, second, title) : '')
      } else g += text(SIDE_X, 35, cut(c.title, room, TITLE), title)
      g += seat(c, b)
      const doing = [attempt, c.note].filter(Boolean).join(' · ')
      // Where only one has room, that the worker is still comes before which attempt it is.
      g += c.isStill ? stillWords(widthOf(doing) > room ? c.note : doing, SIDE_X, 51 + down, room)
        : text(SIDE_X, 51 + down, cut(doing, room), { fill: c.state === 'failed' ? COLOR.failed : isPlanned ? COLOR.quiet : COLOR.text })
      if (!isPlanned) g += rect(SIDE_X, 60 + down, room, 5, COLOR.track, ' rx="2"') + (c.progress ? rect(SIDE_X, 60 + down, room * c.progress, 5, tone, ' rx="2"') : '')
      g += text(SIDE_X, 82 + down, cut(c.model, room), { fill: model })
    }
    return `<g class="chip" data-w="${num(b.w)}" transform="translate(${num(b.x)},${num(b.y)})">${g}<!--chip--></g>`
  }

  // The board: its dots, the orchestrator's lines, the wires, then what sits on them.
  const mailY = layout.height
  const height = boardHeight(board, layout)
  const leadH = leadHeight(W)
  let dots = ''
  for (let i = 0; i < mailY / 9; i++) dots += `M${(i * 73 + 9) % W} ${(i * 47 + 11) % Math.max(1, Math.round(mailY))}h2`
  const lines = board.lines.flatMap(line => {
    const place = layout.lines.get(line.key)
    return place ? [{ line, place }] : []
  })
  const ends = [...layout.gutters.slice(-1).map(y => y + BUS_GUTTER), ...lines.slice(-1).map(({ place }) => busToLine(place)[0][1])]
  const bus = !ends.length ? '' : `M${BUS_X} ${LEAD_TOP + leadH}V${num(Math.max(...ends))}` + [...layout.boxes.values()].map(b => {
    const [[x, y], [turn], [, top]] = busTo(layout, b)
    return `M${x} ${num(y)}H${num(turn)}V${num(top)}`
  }).join('') + lines.map(({ place }) => path(busToLine(place))).join('')
  let wires = ''
  for (const { from, to, points, halo } of layout.wires) {
    const [source, target] = [byId.get(from), byId.get(to)]
    if (!source || !target) continue
    const isReady = source.state === 'done'
    const d = path(points)
    wires += `${halo ? `<path d="${d}" stroke="${COLOR.board}" stroke-width="${num(halo)}"/>` : ''}<path d="${d}" stroke="${isReady ? lighten(source.color) : COLOR.idle}" stroke-width="${isBusyWire(source, target) ? WIRE_BUSY : WIRE}"${isReady ? '' : ' stroke-dasharray="5 5"'}/>`
    wires += wireEnds(points)
  }

  const inFlow = board.chips.filter(c => c.line !== OUTSIDE)
  const delivered = inFlow.filter(c => c.state === 'done').length
  const nameW = widthOf(words.lead, { size: 13, isBold: true })
  const tally = board.tally ? fitting(board.tally, W - 74) : words.tally(delivered, inFlow.length, board.workers, board.reuses)
  let body = rect(4, LEAD_TOP, W - 8, leadH, COLOR.leadChip, ` rx="7" stroke="${COLOR.badge}" stroke-width="1.200"`)
    + text(62, LEAD_TOP + 21, words.lead, { size: 13, fill: COLOR.strong, isBold: true })
  if (W < 340) body += text(62, LEAD_TOP + 38, cut(look.lead, W - 74), { fill: COLOR.model }) + text(62, LEAD_TOP + 55, cut(tally, W - 74))
  else body += text(62 + nameW + 10, LEAD_TOP + 21, cut(look.lead, W - 84 - nameW), { fill: COLOR.model }) + text(62, LEAD_TOP + 39, cut(tally, W - 74))
  for (const { y, count } of layout.folds) body += tick(30, y + 14) + text(44, y + 18, words.folded(count), { fill: COLOR.done })
  for (const y of layout.labels) body += text(LEFT, y - 2, words.outside, { fill: COLOR.quiet, isBold: true })
  for (const { line, place } of lines) body += `<g class="line" transform="translate(${LEFT},${num(place.y)})">${lineMarkup(line, place.isOpen, lineWidth(W))}<!--line--></g>`
  for (const c of board.chips) {
    const b = layout.boxes.get(c.id)
    if (b) body += chip(c, b)
  }
  for (const dock of layout.docks.values()) body += dockMarkup(dock, look.figure)
  if (board.mail.length) {
    body += rect(0, mailY, W, height - mailY, '#0a0e14') + text(12, mailY + 18, words.messages, { fill: COLOR.strong, isBold: true })
    const mailStart = (from: string, to: string): number => 12 + widthOf(`${from} → ${to}`, BOLD) + 10
    const sharedStart = board.mail.some(m => m.test) ? Math.max(...board.mail.map(m =>
      Math.max(mailStart(words.lead, m.worker), m.test ? mailStart(m.worker, m.test.tester) : 0))) : undefined
    board.mail.forEach((m, i) => {
      const [sender, recipient] = m.test ? [m.worker, m.test.tester] : [words.lead, m.worker]
      const [from, to] = m.isReply ? [recipient, sender] : [sender, recipient]
      const [route, y] = [`${from} → ${to}`, mailY + 37 + i * 18]
      const x = sharedStart ?? mailStart(sender, recipient)
      body += text(12, y, route, { fill: m.test?.color ?? (m.isReply ? COLOR.pin : COLOR.model), isBold: true }) + text(x, y, cut(m.text, W - x - 10))
    })
  }
  return svgOf(W, height, `<defs><clipPath id="sv-board"><rect width="${W}" height="${num(height)}" rx="8"/></clipPath></defs><g clip-path="url(#sv-board)">`
    + `${rect(0, 0, W, height, COLOR.board)}<g fill="none" stroke-linejoin="round"><path d="${dots}" stroke="${COLOR.dot}" stroke-width="2"/><path d="${bus}" stroke="${COLOR.bus}" stroke-width="1.500"/>${wires}</g>${body}</g>`)
}

// What moves, on no background: the dots on the busy wires, every figure with its letter, the trips. Nothing here may
// follow a note, a count or the time.
const drawActors = (board: Board, W: number, look: CircuitLook, layout: Layout, { trips, fold }: Moves): string => {
  const defs = new Map<string, string>()
  // A costume is written once, however many wear it.
  const figure = (name: string, isWalking: boolean, x: number, y: number, scale: number): string => {
    const id = `sv-${name}${isWalking ? '-run' : ''}`
    if (!defs.has(id)) defs.set(id, `<g id="${id}">${joinPixels(look.figure(name, isWalking))}</g>`)
    return `<use href="#${id}" transform="translate(${num(x)},${num(y)}) scale(${scale})"/>`
  }
  // What a costume hangs above its crab stops at `ceiling`: under the title, or at the edge of a slim chip.
  const under = (ceiling: number, body: string): string => {
    const id = `sv-under-${ceiling}`
    if (!defs.has(id)) defs.set(id, `<clipPath id="${id}"><rect x="0" y="${ceiling}" width="${W}" height="${LONG_H}"/></clipPath>`)
    return `<g clip-path="url(#${id})">${body}</g>`
  }
  const worker = (c: Chip, b: Box): string => {
    const place = seatOf(layout, b)
    return under(place.ceiling, figure(c.figure, isOpen(c), place.x, place.y, place.scale)) + workerBadge(c, place)
  }
  const shell = (c: Chip, scale: number): string => {
    for (const [id, half] of shellHalves(look.shell, c.color, lighten(c.color))) defs.set(id, half)
    return shellMarkup(look.shell, c.color, scale)
  }
  const placed = ([x, y]: Point, body: string): string => `<g transform="translate(${num(x)},${num(y)})">${body}</g>`

  const byId = new Map(board.chips.map(c => [c.id, c]))
  const busy = layout.wires.filter(({ from, to }) => isBusyWire(byId.get(from), byId.get(to)))
  // A wire between two rounds goes behind the lines it crosses, and so do its dots.
  const isBetweenRounds = ({ from, to }: Layout['wires'][number]): boolean => byId.get(from)?.line !== byId.get(to)?.line
  const dotsOf = (wires: Layout['wires']): string => wires.map(({ points }) =>
    `<path class="sv-wire-dots" d="${path(points)}" fill="none" stroke="${COLOR.strong}" stroke-width="${WIRE}" stroke-dasharray="${DOT_DASH} ${DOT_GAP}" stroke-linecap="round" stroke-linejoin="round"/>${wireEnds(points)}`).join('')
  const crossing = busy.filter(isBetweenRounds)
  if (crossing.length) defs.set(OFF_LINES, `<clipPath id="${OFF_LINES}"><path clip-rule="evenodd" d="M0 0H${W}V${num(boardHeight(board, layout))}H0z${
    [...layout.lines.values()].map(({ y }) => `M${LEFT} ${num(y)}h${lineWidth(W)}v${LINE_H}h-${lineWidth(W)}z`).join('')}"/></clipPath>`)
  const dots = dotsOf(busy.filter(w => !isBetweenRounds(w))) + (crossing.length ? `<g clip-path="url(#${OFF_LINES})">${dotsOf(crossing)}</g>` : '')

  let css = busy.length ? WIRE_DOTS_CSS : ''
  let still = busy.length ? '.sv-wire-dots{animation:none;display:none}' : ''
  const foldLine = fold && board.lines.find(l => l.key === fold.line)
  const foldPlace = fold && layout.lines.get(fold.line)
  let folding = ''
  if (foldLine && foldPlace && !foldPlace.isOpen) {
    const drawn = foldMarkup(foldLine, lineWidth(W), fold.seconds)
    folding = `<g transform="translate(${LEFT},${num(foldPlace.y)})">${drawn.markup}</g>`
    css += drawn.css
    still += FOLD_STILL_CSS
  }
  let travelling = ''
  let hasShell = false
  const away = new Set<string>()
  for (const [i, { trip, seconds }] of trips.entries()) {
    const corners = cornersOf(tripWay(trip, layout, W))
    const end = corners.at(-1)
    if (!end?.distance) continue
    const name = `sv-t${i}`
    // The animation's transform belongs one group inside the position at rest.
    const delay = `${Number((-seconds).toFixed(3)) || 0}s`
    const travels = (body: string, { duration = MOVE_SECONDS, fill = 'both', cls = 'sv-trip', more = '', style = '' } = {}): string =>
      `<g class="${cls}"${more} style="animation:${name} ${duration}s linear ${delay} ${fill}${style}">${body}</g>`
    if (trip.kind === 'letter') {
      // It is gone once it is delivered: no fill after the end.
      travelling += placed(end.point, travels(envelope(trip.dock?.color ?? (trip.state ? COLOR[trip.state] : COLOR.badge)), { fill: 'backwards', more: ' opacity="0"' }))
    } else {
      const b = trip.to === null ? undefined : layout.boxes.get(trip.to)
      const c = trip.to === null ? undefined : byId.get(trip.to)
      if (!b || !c) continue
      away.add(c.id)
      if (isBirth(trip)) {
        hasShell = true
        const { x, y, scale } = seatOf(layout, b)
        const timing = shellTiming(delay, end.distance, scale)
        travelling += placed([b.x, b.y], `<g class="sv-born" style="transform-origin:${num(x + CRAB_FEET.x * scale)}px ${num(y + CRAB_FEET.y * scale)}px;${timing}">${worker(c, b)}</g>`)
          + placed(end.point, travels(shell(c, scale), { duration: ROLL_SECONDS, cls: 'sv-trip sv-shell', style: `;${timing}` }))
      } else travelling += placed([b.x, b.y], travels(worker(c, b)))
    }
    css += tripFrames(name, corners, end, trip)
  }
  if (travelling) still = `.sv-trip{animation:none!important}${hasShell ? SHELL_STILL_CSS : ''}${still}`
  if (hasShell) css += SHELL_CSS

  const lead = figure('other', board.chips.some(isOpen), 14, LEAD_TOP + (leadHeight(W) - 34) / 2, 1.2)
  const seated = board.chips.map(c => {
    const b = layout.boxes.get(c.id)
    return b && c.isSeated && !away.has(c.id) ? placed([b.x, b.y], worker(c, b)) : ''
  }).join('')
  const motionCss = css ? `<style>${css}@media (prefers-reduced-motion: reduce){${still}}</style>` : ''
  return svgOf(W, boardHeight(board, layout), `${look.css}${motionCss}<defs>${[...defs.values()].join('')}</defs>${dots}${folding}${lead}${seated}${travelling}`)
}

// The orchestrator opens the Gantt, each chip somebody took the card of its worker, each line what is under it.
const zonesOf = (board: Board, W: number, layout: Layout, words: CircuitWords): Zone[] => [
  { key: 'lead', opens: 'gantt', label: `${words.lead}: ${GANTT_LABEL}`, x: 4, y: LEAD_TOP, w: W - 8, h: leadHeight(W) },
  ...board.chips.flatMap((c): Zone[] => {
    const b = layout.boxes.get(c.id)
    return b && c.workerId !== undefined ? [{ key: c.id, opens: 'worker', worker: c.workerId, label: `${c.worker}: ${c.title}`, x: b.x, y: b.y, w: b.w, h: b.h }] : []
  }),
  ...[...layout.docks].flatMap(([id, dock]): Zone[] => dock.worker === undefined ? [] : [{
    key: `tester:${id}`, opens: 'worker', worker: dock.worker, label: `${TESTER_WORDS.en.tester}: ${dock.label}`,
    x: dock.x, y: dock.chipBottom, w: dock.w, h: dock.y + dock.h - dock.chipBottom,
  }]),
  ...board.lines.flatMap((line): Zone[] => {
    const place = layout.lines.get(line.key)
    return place ? [lineZone(line, place.isOpen, { x: LEFT, y: place.y, w: lineWidth(W) })] : []
  }),
]

/** Two drawings of one size: the board, and over it all that moves. `zones` are the parts that open something. */
export type CircuitDrawing = { source: string; actors: string; height: number; zones: Zone[] }

/** The flow `W` wide: its finished levels folded when it is too long, then the lines opened by hand, null when it still
 * is. `at` only ends the trips; those that began before `since`, when the drawing was put on the screen again, are over. */
export const circuit = (board: Board, W: number, look: CircuitLook, at: number, since = 0): CircuitDrawing | null => {
  const moves = movingAt(board, at, since)
  for (const open of openingsOf(board.lines)) for (const isFolded of [false, true]) {
    const layout = layoutOf(board, W, isFolded, open)
    const source = drawBoard(board, W, look, layout)
    if (source.length > SOURCE_LIMIT) continue
    for (const moving of moves.trips.length || moves.fold ? [moves, NO_MOVES] : [NO_MOVES]) {
      const actors = drawActors(board, W, look, layout, moving)
      if (actors.length <= SOURCE_LIMIT) return { source, actors, height: boardHeight(board, layout), zones: zonesOf(board, W, layout, look.words) }
    }
  }
  return null
}
