// The Circuit: the flow drawn as a board. A task is a chip, a dependency a wire, a worker the crab sitting on the
// chip it works on. Pure: the panel hands it rows already put into words, colors and figures. It comes as two drawings,
// one over the other: the board, drawn again whenever a word on it changes, and the actors, all that moves. A drawing
// that is replaced starts its movements again, so the actors change only with the flow's events, never with the time.
import { HATCH_SECONDS, ROLL_SECONDS, rollEasing, rollTimeAt, SHELL_CSS, SHELL_STILL_CSS, SHELL_W, shellHalves, shellMarkup, shellTiming } from './egg'
import type { Shell } from './egg'
import { cut, joinPixels, num, rect, SOURCE_LIMIT, text as write, widthOf } from './sketch'
import type { TextLook } from './sketch'
import { FONT } from './text'
import { GANTT_LABEL } from './zones'
import type { Zone } from './zones'

/** What a task or a run shows of who does it, in the list's own words. */
type Face = { tag: string; color: string; model: string; figure: string }

/** A task of the plan; `key` is what a run's title is matched by, `after` the 1-based tasks it waits for. */
export type CircuitTask = Face & { key: string; title: string; after: number[] }

export type RunState = 'running' | 'waiting' | 'done' | 'failed'

/** One row of the panel, live or past. */
export type CircuitRun = Face & {
  key: string
  title: string
  worker: string
  /** The worker's row now; a past one is what it did before. */
  isLive: boolean
  /** A past row whose title was a task of the plan. */
  isTask?: boolean
  state: RunState
  startedAt: number
  endedAt?: number
  round: number
  note: string
  count: string
  /** 0 to 1, null when the worker reports no steps. */
  progress: number | null
}

export type CircuitWords = {
  lead: string
  messages: string
  outside: string
  ready: string
  round: string
  waitsFor: (tasks: string) => string
  folded: (count: number) => string
  tally: (delivered: number, all: number, workers: number, reuses: number) => string
  task: string
  again: string
  delivered: string
  failed: string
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
  count: string
  progress: number | null
  round: number
  /** The chips it waits for. */
  after: string[]
  /** The worker's letter, and who it is, as in `CircuitRun`. */
  worker?: string
  workerId?: string
  /** The worker is on this chip now. */
  isSeated: boolean
  isOutside: boolean
}

export type Mail = { worker: string; isReply: boolean; text: string }
export type Trip = { kind: 'letter' | 'walk'; worker: string; from: string | null; to: string | null; at: number; state?: 'done' | 'failed' }
export type Board = { chips: Chip[]; mail: Mail[]; trips: Trip[]; workers: number; reuses: number; words: CircuitWords }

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

// The run a task's chip shows: the one still at work, else the last.
const currentOf = (own: CircuitRun[]): CircuitRun | undefined =>
  own.findLast(a => a.state === 'running' || a.state === 'waiting') ?? own.at(-1)

export const boardOf = (tasks: CircuitTask[], runs: CircuitRun[], words: CircuitWords): Board => {
  const rows = [...runs].sort((a, b) => a.startedAt - b.startedAt || Number(a.isLive) - Number(b.isLive))
  const letters = new Map<string, string>()
  for (const r of rows) if (!letters.has(r.worker)) letters.set(r.worker, letterOf(letters.size))
  const letter = (r: CircuitRun): string => letters.get(r.worker) ?? ''

  const seated = new Set<string>()
  const started = (id: string, own: CircuitRun[], rest: Pick<Chip, 'after' | 'isOutside'> & { n?: number }): Chip => {
    const r = currentOf(own)!
    const isSeated = r.isLive && !seated.has(r.worker)
    if (isSeated) seated.add(r.worker)
    return { id, ...rest, tag: r.tag, color: r.color, model: r.model, figure: r.figure, title: r.title, state: r.state, note: r.note, count: r.count,
      progress: r.progress, round: Math.max(r.round, own.length), worker: letter(r), workerId: r.worker, isSeated }
  }

  const after = dependencies(tasks)
  const rowsOf = tasks.map(t => rows.filter(r => r.key === t.key))
  const isDelivered = (n: number): boolean => currentOf(rowsOf[n - 1] ?? [])?.state === 'done'
  const planned = tasks.map((t, i): Chip => {
    const own = rowsOf[i] ?? []
    const place = { n: i + 1, after: (after[i] ?? []).map(n => `task:${n}`), isOutside: false }
    if (own.length) return { ...started(`task:${i + 1}`, own, place), title: t.title }
    const waits = (after[i] ?? []).filter(n => !isDelivered(n))
    return { id: `task:${i + 1}`, ...place, tag: t.tag, color: t.color, model: t.model, figure: t.figure, title: t.title, state: 'planned',
      note: waits.length ? words.waitsFor(waits.join(', ')) : words.ready, count: '', progress: null, round: 1, isSeated: false }
  })

  // Outside the plan: a worker's latest work there, and each task a new plan dropped.
  const inPlan = new Map<string, string>()
  tasks.forEach((t, i) => { if (!inPlan.has(t.key)) inPlan.set(t.key, `task:${i + 1}`) })
  const loose = new Map<string, CircuitRun[]>()
  const latest = new Map<string, CircuitRun>()
  for (const r of rows) if (!inPlan.has(r.key)) latest.set(r.worker, r)
  const latestKeys = new Set([...latest.values()].map(r => r.key))
  for (const r of rows) {
    if (inPlan.has(r.key)) continue
    // From the worker's first work there, so that its chip keeps its place when the work changes.
    loose.set(`worker:${r.worker}`, [latest.get(r.worker)!])
    if (r.isTask && !latestKeys.has(r.key)) loose.set(`gone:${r.key}`, [...(loose.get(`gone:${r.key}`) ?? []), r])
  }
  const outside = [...loose].map(([id, own]) => started(id, own, { after: [], isOutside: true }))

  // Every start is a letter from the orchestrator, every end one back; a delivery comes before the task it frees.
  const seen = new Set<string>()
  const previous = new Map<string, string>()
  const trips: Trip[] = []
  const mail = rows.flatMap(r => {
    const worker = letter(r)
    const gone = `gone:${r.key}`
    const to = inPlan.get(r.key) ?? (r.isTask && loose.has(gone) ? gone : `worker:${r.worker}`)
    const from = previous.get(r.worker) ?? null
    if (from !== to) trips.push({ kind: 'walk', worker, from, to, at: r.startedAt })
    if (from !== null) trips.push({ kind: 'letter', worker, from: null, to, at: r.startedAt })
    previous.set(r.worker, to)

    const isAgain = r.round > 1 || seen.has(`${r.worker} ${r.key}`)
    seen.add(`${r.worker} ${r.key}`)
    const sent = { at: r.startedAt, worker, isReply: false, text: `${isAgain ? words.again : words.task}: ${r.title}` }
    if (r.state !== 'done' && r.state !== 'failed') return [sent]
    const at = r.endedAt ?? r.startedAt
    trips.push({ kind: 'letter', worker, from: to, to: null, at, state: r.state })
    return [sent, { at, worker, isReply: true, text: `${r.state === 'done' ? words.delivered : words.failed}: ${r.title}` }]
  }).sort((a, b) => a.at - b.at || Number(b.isReply) - Number(a.isReply))

  return { chips: [...planned, ...outside], trips, workers: letters.size, reuses: rows.length - letters.size, words,
    mail: mail.slice(-MAIL_SHOWN).reverse().map(({ at: _, ...m }) => m) }
}

// ---------------------------------------------------------------------------
// Layout: a band per dependency level, broken into rows of as many chips as fit. Wires run in the gutters between
// rows and in the gaps between columns, each source in a lane of its own.

type Box = { x: number; y: number; w: number; h: number; row: number; col: number; isSlim: boolean }
type Point = readonly [number, number]
export type Layout = {
  boxes: Map<string, Box>
  /** `halo` is the width of the dark edge that cuts what a wire crosses, 0 where the wires are too close for one. */
  wires: { from: string; to: string; points: Point[]; halo: number }[]
  /** Where the orchestrator's line leaves the gutter above each row. */
  gutters: number[]
  /** The y of the "outside the plan" label, when that group follows a plan. */
  outsideY?: number
  folded: number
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
const TITLE_PX = 12
const TITLE = { size: TITLE_PX, isBold: true }
const BOLD = { isBold: true }
const SIDE_X = 50
const PAD = 8

const leadHeight = (W: number): number => (W < 340 ? 68 : 52)
const isOpen = (c: Chip): boolean => c.state === 'running' || c.state === 'waiting'
// What was delivered feeds work under way.
const isBusyWire = (from?: Chip, to?: Chip): boolean => from?.state === 'done' && to !== undefined && isOpen(to)

const busTo = (layout: Layout, b: Box): [Point, Point, Point] => {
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

export const layoutOf = (board: Board, W: number, isFolded: boolean): Layout => {
  const cols = Math.max(1, Math.min(COLS_MAX, Math.floor((W - LEFT - RIGHT + GAP) / (CHIP_MIN + GAP))))
  const w = (W - LEFT - RIGHT - GAP * (cols - 1)) / cols
  const inPlan = board.chips.filter(c => !c.isOutside)
  const outside = board.chips.filter(c => c.isOutside)
  const levels = levelsOf(inPlan)
  const kept = isFolded ? levels.filter(l => l.some(c => c.state !== 'done')) : levels
  const folded = inPlan.length - kept.flat().length
  const groups = outside.length ? [...kept, outside] : kept

  const isDense = board.chips.length > SLIM_OVER
  const slim = new Set(isDense ? groups.filter(g => !g.some(isOpen)).flat().map(c => c.id) : [])
  const isLong = board.chips.some(c => !slim.has(c.id) && widthOf(c.title, TITLE) > w - SIDE_X - 6)

  // A chip sits as near as it can under the ones it waits for.
  const col = new Map<string, number>()
  const rows: Chip[][] = []
  for (const group of groups) {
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
  let outsideY: number | undefined
  let y = LEAD_TOP + leadHeight(W) + (folded ? FOLD_H : 0)
  rows.forEach((row, i) => {
    if (row[0]?.isOutside && inPlan.length && outsideY === undefined) {
      outsideY = y + LABEL_H
      y += LABEL_H
    }
    gutters.push(y)
    y += 18 + (lanes[i]?.size ?? 0) * LANE
    const isSlim = row.every(c => slim.has(c.id))
    const h = isSlim ? SLIM_H : isLong ? LONG_H : OPEN_H
    for (const c of row) {
      const k = col.get(c.id) ?? 0
      boxes.set(c.id, { x: LEFT + k * (w + GAP), y, w, h, row: i, col: k, isSlim })
    }
    y += h
  })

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
  return { boxes, wires, gutters, ...(outsideY === undefined ? {} : { outsideY }), folded, isLong, height: y + 12 }
}

// ---------------------------------------------------------------------------
// Drawing.

// A wire takes at least 50 characters of the source: in fact some 280, its path twice and its two ends. The bound is
// that loose for the plans whose delivered levels fold away with their wires.
const WIRE_CHARS = 50

/** False for a plan with too many links to fit, told before the board and the layout, whose cost grows with them. */
export const isDrawable = (tasks: CircuitTask[]): boolean =>
  linksOf(tasks).reduce((sum, links) => sum + links.length, 0) <= SOURCE_LIMIT / WIRE_CHARS

const COLOR = {
  board: '#07201d', dot: '#164840', bus: '#24594f', idle: '#2f7567', pin: '#d6b25e', chip: '#121b24', plannedChip: '#0f2624', leadChip: '#18222d',
  strong: '#ffffff', text: '#c3ccd8', quiet: '#a5bcb6', model: '#a9d3f5', track: '#29353f', ink: '#121b24', badge: '#f2f4f8',
  planned: '#5f8a80', waiting: '#ffb84d', failed: '#ff7d72', done: '#4fd69c',
} as const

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

// What was under way when the newest trip started. The time only tells when all of them are over, and they leave
// together: any one leaving before would start the others again. The trips from before `since` were seen elsewhere.
const movingAt = (board: Board, at: number, since: number): MovingTrip[] => {
  const trips = board.trips.filter(t => t.at > since)
  const newest = trips.reduce((last, t) => Math.max(last, t.at), 0)
  if (at - newest >= TRIPS_KEPT_MS) return []
  const moving = trips.map(trip => ({ trip, seconds: (newest - trip.at) / SECOND_MS }))
    .filter(({ trip, seconds }) => seconds < (isBirth(trip) ? HATCH_SECONDS : MOVE_SECONDS))
  const seats = new Map(board.chips.filter(c => c.isSeated).map(c => [c.worker, c.id]))
  // Keep one walker when a worker is sent again before it lands.
  const walks = new Map<string, Trip>()
  for (const { trip } of moving) {
    if (trip.kind === 'walk' && seats.get(trip.worker) === trip.to) walks.set(trip.worker, trip)
  }
  return moving.filter(({ trip }) => trip.kind === 'letter' || walks.get(trip.worker) === trip)
}

const tripWay = (trip: Trip, layout: Layout, W: number): Point[] => {
  const from = trip.from === null ? undefined : layout.boxes.get(trip.from)
  const to = trip.to === null ? undefined : layout.boxes.get(trip.to)
  const lead: Point = [BUS_X, LEAD_TOP + leadHeight(W)]
  if (!to) return trip.to === null && from ? [lead, ...busTo(layout, from)].reverse() : []
  if (trip.kind === 'letter') return [lead, ...busTo(layout, to)]

  const lineWay = (): Point[] => {
    if (!from) return [lead, ...busTo(layout, to)]
    const wire = layout.wires.find(w => (w.from === trip.from && w.to === trip.to) || (w.to === trip.from && w.from === trip.to))
    if (wire) return wire.from === trip.from ? wire.points : [...wire.points].reverse()
    const [out, into] = [busTo(layout, from), busTo(layout, to)]
    // In one row there is no need to go all the way back to the bus.
    const skip = from.row === to.row ? 1 : 0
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
const WIRE_DOTS_CSS = `.sv-wire-dots{animation:sv-dots 1s linear infinite}@keyframes sv-dots{to{stroke-dashoffset:-${DOT_DASH + DOT_GAP}}}`

const workerBadge = (c: Chip, { x, y, scale }: Seat): string => c.worker ? badge(x + 27 * scale, y + 26 * scale, c.worker) : ''

const boardHeight = (board: Board, layout: Layout): number => layout.height + (board.mail.length ? 32 + board.mail.length * 18 : 0)

const svgOf = (W: number, height: number, body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${num(height)}" viewBox="0 0 ${W} ${num(height)}" font-family="${FONT}">${body}</svg>`

const drawBoard = (board: Board, W: number, look: CircuitLook, layout: Layout): string => {
  const { words } = board
  const toneOf = (c: Chip): string => (c.state === 'running' ? lighten(c.color) : COLOR[c.state])
  const byId = new Map(board.chips.map(c => [c.id, c]))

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
    const round = c.round > 1 ? `${words.round} ${c.round}` : ''
    let g = rect(0, 0, b.w, b.h, isPlanned ? COLOR.plannedChip : COLOR.chip, ` rx="6" stroke="${tone}" stroke-width="${isPlanned ? 1 : 1.7}"${isPlanned ? ' stroke-dasharray="4 3"' : ''}`)
    if (b.isSlim) {
      const isTicked = c.state === 'done' && c.isSeated
      const title = [c.n ? `${c.n}.` : '', c.title].filter(Boolean).join(' ')
      g += seat(c, b) + text(44, 15, cut(title, b.w - 44 - (isTicked ? 26 : 6), { size: TITLE_PX }), { size: TITLE_PX, fill: strong })
        + text(44, 29, cut([c.model, round].filter(Boolean).join(' · '), b.w - 50), { fill: model }) + (isTicked ? tick(b.w - 14, 14) : '')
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
      g += text(SIDE_X, 51 + down, cut([round, c.note].filter(Boolean).join(' · '), room), { fill: c.state === 'failed' ? COLOR.failed : isPlanned ? COLOR.quiet : COLOR.text })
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
  const last = layout.gutters.at(-1)
  const bus = last === undefined ? '' : `M${BUS_X} ${LEAD_TOP + leadH}V${num(last + BUS_GUTTER)}` + [...layout.boxes.values()].map(b => {
    const [[x, y], [turn], [, top]] = busTo(layout, b)
    return `M${x} ${num(y)}H${num(turn)}V${num(top)}`
  }).join('')
  let wires = ''
  for (const { from, to, points, halo } of layout.wires) {
    const [source, target] = [byId.get(from), byId.get(to)]
    if (!source || !target) continue
    const isReady = source.state === 'done'
    const d = path(points)
    wires += `${halo ? `<path d="${d}" stroke="${COLOR.board}" stroke-width="${num(halo)}"/>` : ''}<path d="${d}" stroke="${isReady ? lighten(source.color) : COLOR.idle}" stroke-width="${isBusyWire(source, target) ? WIRE_BUSY : WIRE}"${isReady ? '' : ' stroke-dasharray="5 5"'}/>`
    wires += wireEnds(points)
  }

  const delivered = board.chips.filter(c => c.state === 'done').length
  const nameW = widthOf(words.lead, { size: 13, isBold: true })
  const tally = words.tally(delivered, board.chips.length, board.workers, board.reuses)
  let body = rect(4, LEAD_TOP, W - 8, leadH, COLOR.leadChip, ` rx="7" stroke="${COLOR.badge}" stroke-width="1.200"`)
    + text(62, LEAD_TOP + 21, words.lead, { size: 13, fill: COLOR.strong, isBold: true })
  if (W < 340) body += text(62, LEAD_TOP + 38, cut(look.lead, W - 74), { fill: COLOR.model }) + text(62, LEAD_TOP + 55, cut(tally, W - 74))
  else body += text(62 + nameW + 10, LEAD_TOP + 21, cut(look.lead, W - 84 - nameW), { fill: COLOR.model }) + text(62, LEAD_TOP + 39, cut(tally, W - 74))
  if (layout.folded) body += tick(30, LEAD_TOP + leadH + 14) + text(44, LEAD_TOP + leadH + 18, words.folded(layout.folded), { fill: COLOR.done })
  if (layout.outsideY !== undefined) body += text(LEFT, layout.outsideY - 2, words.outside, { fill: COLOR.quiet, isBold: true })
  for (const c of board.chips) {
    const b = layout.boxes.get(c.id)
    if (b) body += chip(c, b)
  }
  if (board.mail.length) {
    body += rect(0, mailY, W, height - mailY, '#0a0e14') + text(12, mailY + 18, words.messages, { fill: COLOR.strong, isBold: true })
    board.mail.forEach((m, i) => {
      const [from, to] = m.isReply ? [m.worker, words.lead] : [words.lead, m.worker]
      const [route, y] = [`${from} → ${to}`, mailY + 37 + i * 18]
      const x = 12 + widthOf(`${words.lead} → ${m.worker}`, BOLD) + 10
      body += text(12, y, route, { fill: m.isReply ? COLOR.pin : COLOR.model, isBold: true }) + text(x, y, cut(m.text, W - x - 10))
    })
  }
  return svgOf(W, height, `<defs><clipPath id="sv-board"><rect width="${W}" height="${num(height)}" rx="8"/></clipPath></defs><g clip-path="url(#sv-board)">`
    + `${rect(0, 0, W, height, COLOR.board)}<g fill="none" stroke-linejoin="round"><path d="${dots}" stroke="${COLOR.dot}" stroke-width="2"/><path d="${bus}" stroke="${COLOR.bus}" stroke-width="1.500"/>${wires}</g>${body}</g>`)
}

// What moves, on no background: the dots on the busy wires, every figure with its letter, the trips. Nothing here may
// follow a note, a count or the time.
const drawActors = (board: Board, W: number, look: CircuitLook, layout: Layout, moving: MovingTrip[]): string => {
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
  const dots = busy.map(({ points }) =>
    `<path class="sv-wire-dots" d="${path(points)}" fill="none" stroke="${COLOR.strong}" stroke-width="${WIRE}" stroke-dasharray="${DOT_DASH} ${DOT_GAP}" stroke-linecap="round" stroke-linejoin="round"/>${wireEnds(points)}`).join('')

  let css = busy.length ? WIRE_DOTS_CSS : ''
  let still = busy.length ? '.sv-wire-dots{animation:none;display:none}' : ''
  let travelling = ''
  let hasShell = false
  const away = new Set<string>()
  for (const [i, { trip, seconds }] of moving.entries()) {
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
      travelling += placed(end.point, travels(envelope(trip.state ? COLOR[trip.state] : COLOR.badge), { fill: 'backwards', more: ' opacity="0"' }))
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
  return svgOf(W, boardHeight(board, layout), `${look.css}${motionCss}<defs>${[...defs.values()].join('')}</defs>${dots}${lead}${seated}${travelling}`)
}

// The orchestrator opens the Gantt, each chip somebody took the card of its worker.
const zonesOf = (board: Board, W: number, layout: Layout, words: CircuitWords): Zone[] => [
  { key: 'lead', label: `${words.lead}: ${GANTT_LABEL}`, x: 4, y: LEAD_TOP, w: W - 8, h: leadHeight(W) },
  ...board.chips.flatMap((c): Zone[] => {
    const b = layout.boxes.get(c.id)
    return b && c.workerId !== undefined ? [{ key: c.id, worker: c.workerId, label: `${c.worker}: ${c.title}`, x: b.x, y: b.y, w: b.w, h: b.h }] : []
  }),
]

/** Two drawings of one size: the board, and over it all that moves. `zones` are the parts that open something. */
export type CircuitDrawing = { source: string; actors: string; height: number; zones: Zone[] }

/** The flow `W` wide: its finished levels folded when it is too long, null when it still is. `at` only ends the trips;
 * those that began before `since`, when the drawing was put on the screen again, are over. */
export const circuit = (board: Board, W: number, look: CircuitLook, at: number, since = 0): CircuitDrawing | null => {
  const moving = movingAt(board, at, since)
  for (const isFolded of [false, true]) {
    const layout = layoutOf(board, W, isFolded)
    const source = drawBoard(board, W, look, layout)
    if (source.length > SOURCE_LIMIT) continue
    for (const trips of moving.length ? [moving, []] : [[]]) {
      const actors = drawActors(board, W, look, layout, trips)
      if (actors.length <= SOURCE_LIMIT) return { source, actors, height: boardHeight(board, layout), zones: zonesOf(board, W, layout, look.words) }
    }
  }
  return null
}
