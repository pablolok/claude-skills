// The Gantt: the whole plan over time, a row per task, what happened solid and what is still to come dashed. Pure, as
// the circuit: the panel hands it rows already put into words, colors and figures, and the time. When the flow works on a
// backlog entry, the entry's own drawings go around it.
import type { BacklogOverview, EntryBoard, PhasePress, PlanRates, Size } from '../types'
import type { CircuitRun, CircuitTask, CircuitWords, RunState } from './circuit'
import { currentOf, inOrder, isOpen, lettersOf, linksOf } from './crew'
import { endRange, forecast, roundLeft } from './forecast'
import type { Durations, Forecast, SizeDurations, Slot } from './forecast'
import type { Money } from './money'
import { MONEY_WORDS, moneySection } from './money-section'
import type { MoneyWords } from './money-section'
import { ENTRY_WORDS, entryCard, FRAME, frameHeading, nameOf, nextList, overviewList, pathOf, phaseFrame, phaseLine } from './phases'
import type { EntryWords } from './phases'
import { phasePopup, phaseZones, POPUP_WORDS } from './phase-popup'
import type { PopupWords } from './phase-popup'
import { LINE_H, lineMarkup, lineZone, shortTime } from './round-lines'
import type { FlowLine } from './round-lines'
import { afterYesOf, afterYesText, COLOR, coversMarkup, cut, dashedBar, endingOf, entranceOf, forecastAt, HEADING, isWithinLimit, joinPixels, LABEL, lasted, layStats, MINUTE_MS, NARROW, num, pill, pillWidth, rect, STAT_H, steadyWidth, text, TIME_WORDS, widthOf, wrapped, YES_COLOR } from './sketch'
import type { Actors, Cover, Layers, SketchLook, Stat, TimeWords } from './sketch'
import { SIZES } from './size'
import { FONT, xml } from './text'
import { zonesUnder } from './zones'
import type { Zone } from './zones'

export type GanttWords = TimeWords & EntryWords & PopupWords & MoneyWords & {
  overTime: string
  deliveredCount: string
  planEnds: string
  ended: string
  redo: string
  /** Waits for no task, but for a place. */
  inLine: string
  finishedKey: string
  busyKey: string
  notStartedKey: string
  decidesKey: string
  /** What a delay of the first task of the chain does. */
  late: (first: string, chain: string) => string
  orderOnly: string
  empty: string
  afterYesKey: string
  /** Of a task whose result needs a yes: before it is delivered, and after. */
  thenYes: string
  waitsYes: string
}

/** The Gantt's own words; the rest are the circuit's. */
export const GANTT_WORDS: Readonly<Record<'en' | 'it', GanttWords>> = {
  en: {
    ...TIME_WORDS.en, ...ENTRY_WORDS.en, ...POPUP_WORDS.en, ...MONEY_WORDS.en, overTime: 'Plan over time', deliveredCount: 'Delivered', planEnds: 'Plan ends', ended: 'Ended',
    redo: 'to do again', inLine: 'in line', finishedKey: 'done', busyKey: 'under way', notStartedKey: 'not started', decidesKey: 'decides when we finish',
    late: (first, chain) => `If ${first} is late, so is the end${chain ? `: ${chain}` : ''}`,
    orderOnly: 'No times yet, only the order: they come once a task is finished', empty: 'Nothing to show yet',
    afterYesKey: 'after your yes', thenYes: 'then your yes', waitsYes: 'waits for your yes',
  },
  it: {
    ...TIME_WORDS.it, ...ENTRY_WORDS.it, ...POPUP_WORDS.it, ...MONEY_WORDS.it, overTime: 'Piano nel tempo', deliveredCount: 'Consegnati', planEnds: 'Fine del piano', ended: 'Finito alle',
    redo: 'da rifare', inLine: 'in coda', finishedKey: 'fatto', busyKey: 'in corso', notStartedKey: 'da iniziare', decidesKey: 'decide quando finiamo',
    late: (first, chain) => `Se il ${first} tarda, tarda anche la fine${chain ? `: ${chain}` : ''}`,
    orderOnly: 'Ancora nessun tempo, solo l\'ordine: arrivano quando un compito finisce', empty: 'Ancora niente da mostrare',
    afterYesKey: 'dopo il tuo sì', thenYes: 'poi serve il tuo sì', waitsYes: 'aspetta il tuo sì',
  },
}

export type GanttInput = {
  tasks: CircuitTask[]
  runs: CircuitRun[]
  durations: Durations
  /** How long this flow's own tasks took; none of them is in `durations`. */
  ownDurations?: Durations
  /** Of the tasks of both, those that had a size, by size. */
  sizeDurations?: SizeDurations
  /** The orchestrator's model, and what the flow has cost so far. */
  lead: string
  cost?: string
  /** Where that cost went; it is drawn under the plan. */
  money?: Money
  /** How much of each plan a dollar takes, where it is known. */
  rates?: PlanRates
  /** The backlog entry the flow works on. */
  entry?: EntryBoard
  /** The stop of the entry's phases whose popup is open. */
  phasePress?: PhasePress
  overview?: BacklogOverview
  /** The flow's rounds, and what ran outside it, made of these same tasks and runs. */
  lines?: readonly FlowLine[]
}

/** `day` is the day of a time, in a word. */
export type GanttLook = SketchLook & { words: CircuitWords & GanttWords; day: (at: number) => string }

/** `zones` are the rows that open their worker's card, the lines, the stops of the phases and their popup, which is a
 * drawing of its own, over what moves too: that is as it was before the press. */
export type GanttDrawing = Layers & { zones: Zone[]; popup?: { source: string; height: number; alt: string } }

type Stretch = { from: number; to: number; state: RunState }
type Row = {
  id: string
  n?: number
  size?: Size
  title: string
  figure: string
  color: string
  state: RunState | 'planned'
  run?: CircuitRun
  letter: string
  waitsFor: number[]
  isKey: boolean
  /** Its result needs a yes the user has not said. */
  isAsking: boolean
  real: Stretch[]
  next?: Slot
  /** For what ran outside the flow, which has no bars: when it did. */
  took?: Stretch
}
/** The rows drawn under a line, none while it is folded. In a flow with no rounds its rows are under no line. */
type Group = { line?: FlowLine; rows: Row[] }
/** `own` is every row of the flow, `charted` the ones the times are for: those of the open groups.
 * `links` are those between tasks that are drawn, `atWork` how many of the flow's workers have work open. */
type Plan = { groups: Group[]; own: Row[]; charted: Row[]; links: number[][]; seen: Forecast; isTimed: boolean; now: number; atWork: number }
type Detail = { hasFigures: boolean; hasWires: boolean; most: number }

const WHOLE: Detail = { hasFigures: true, hasWires: true, most: Infinity }
// What goes first when the source is too long; the last one is short whatever the plan.
const LESS: Detail[] = [
  { hasFigures: false, hasWires: true, most: Infinity },
  { hasFigures: false, hasWires: false, most: Infinity },
  { hasFigures: false, hasWires: false, most: 40 },
]

const EDGE = 8
const PAD = 16
const ROW_H = 38
// The board under the light wash of every other row.
const TINTED = '#0f2622'
/** How the rows lie across the panel: where their ground begins, how far what is on it moves in, how near the side the
 * bars and the times go, and the colors under them. */
type Field = { edge: number; shift: number; barsEnd: number; textsEnd: number; ground: string; tinted: string }
const OPEN: Field = { edge: EDGE, shift: 0, barsEnd: 14, textsEnd: 2, ground: COLOR.board, tinted: TINTED }
const FRAMED: Field = { edge: 14, shift: 4, barsEnd: 20, textsEnd: 16, ...FRAME }
// The times need these pixels where the panel is narrow.
const FRAMED_NARROW: Field = { ...FRAMED, shift: 0, textsEnd: 12 }
// Under the last line of all.
const CLOSING_ROOM = 18
const BAR_Y = 6
const BAR_H = 16
const MID_Y = BAR_Y + BAR_H / 2
const TITLE_X = 44
const TITLE = { size: 10.5, isBold: true }
const NOTE = { size: 9.5 }
const TICK_MINUTES = [1, 2, 5, 10, 15, 30, 60, 120, 240, 480, 1440, 2880, 10_080, 43_200]

const planOf = ({ tasks, runs, durations, ownDurations, sizeDurations, lines = [] }: GanttInput, at: number): Plan => {
  const outsideLine = lines.find(l => l.isOutside)
  const outside = new Set(outsideLine?.runs)
  const ordered = inOrder(runs.filter(r => !outside.has(r)))
  const now = forecastAt(ordered, at)
  const seen = forecast(tasks, ordered, durations, now, ownDurations, sizeDurations)
  const letters = lettersOf(runs)
  const links = linksOf(tasks)
  const stretch = (r: CircuitRun, until: number): Stretch => ({ from: r.startedAt, to: Math.max(r.startedAt, isOpen(r) ? until : r.endedAt ?? r.startedAt), state: r.state })
  const stretches = (own: CircuitRun[]): Stretch[] => own.map(r => stretch(r, now))
  const isDelivered = (n: number): boolean => seen.slots[n - 1]?.isEstimate === false

  const planned = tasks.map((task, i): Row => {
    const own = ordered.filter(r => r.key === task.key)
    const run = currentOf(own)
    const slot = seen.slots[i]
    return {
      id: `task:${i + 1}`, n: i + 1, size: task.size, title: task.title, figure: run?.figure ?? task.figure, color: run?.color ?? task.color, state: run?.state ?? 'planned', run,
      letter: letters.get(run?.worker ?? '') ?? '', waitsFor: (links[i] ?? []).filter(n => !isDelivered(n)), isKey: seen.chain.includes(i + 1), isAsking: seen.asking.includes(i + 1), real: stretches(own),
      ...(slot?.isEstimate ? { next: { ...slot, from: run && isOpen(run) ? now : slot.from } } : {}),
    }
  })
  // Work outside the plan is shown as it went: nobody waits for it, so nothing is foreseen.
  const inPlan = new Set(tasks.map(t => t.key))
  const othersIn = (rows: readonly CircuitRun[], place: string): Row[] => {
    const others = new Map<string, CircuitRun[]>()
    for (const r of rows) if (!inPlan.has(r.key)) others.set(r.key, [...(others.get(r.key) ?? []), r])
    return [...others.values()].flatMap((own): Row[] => {
      const run = currentOf(own)
      return run ? [{ id: `${place}:${run.key}`, title: run.title, figure: run.figure, color: run.color, state: run.state, run, letter: letters.get(run.worker) ?? '', waitsFor: [], isKey: false, isAsking: false, real: stretches(own) }] : []
    })
  }
  const rowOf = new Map(tasks.map((task, i) => [task, planned[i]]))
  const rounds = lines.filter(l => !l.isOutside)
  const all: Group[] = rounds.length
    ? rounds.map(line => ({ line, rows: [...line.tasks.flatMap(t => rowOf.get(t) ?? []), ...othersIn(line.runs, `outside:${line.key}`)] }))
    : [{ rows: [...planned, ...othersIn(ordered, 'outside')] }]
  const own = all.flatMap(g => g.rows)
  const isDrawn = ({ line }: Group): boolean => !line || line.isOpen
  const charted = all.filter(isDrawn).flatMap(g => g.rows)
  const groups = all.map((g): Group => ({ ...g, rows: isDrawn(g) ? g.rows : [] }))
  if (outsideLine) {
    // Its time goes by its own clock: the flow's is over.
    const until = forecastAt(outsideLine.runs, at)
    groups.push({ line: outsideLine, rows: !outsideLine.isOpen ? [] : othersIn(outsideLine.runs, `outside:${outsideLine.key}`)
      .map(r => ({ ...r, real: [], ...(r.run ? { took: stretch(r.run, until) } : {}) })) })
  }
  const numbers = new Set(charted.map(r => r.n))
  return { groups, own, charted, seen, now, atWork: new Set(ordered.filter(isOpen).map(r => r.worker)).size, isTimed: seen.slots.every(s => s !== null),
    links: links.map((own, i) => (numbers.has(i + 1) ? own.filter(n => numbers.has(n)) : [])) }
}

const LINE_GAP = 6
type Places = {
  /** `y` is what a row's bar and texts are placed from. */
  rows: { row: Row; y: number; isTinted: boolean }[]
  lines: { line: FlowLine; y: number }[]
  /** The rows there was no room for, said at `y`. */
  cuts: { count: number; y: number }[]
  /** Where the rows with a time end, and where everything does. */
  chartEnd: number
  end: number
}
/** The rows of a group there is room for, in the plan's order. Under no line the delivered ones are the first to go. */
const shownOf = ({ line, rows }: Group, most: number): Row[] => {
  if (line || rows.length <= most) return rows.slice(0, most)
  const kept = new Set([...rows].sort((a, b) => Number(a.state === 'done') - Number(b.state === 'done')).slice(0, most))
  return rows.filter(r => kept.has(r))
}

/** Where the lines and the rows go, one under another, their ground from `top` on. The open groups share the `most` rows there can be. */
const placesOf = ({ groups }: Plan, top: number, most: number): Places => {
  const share = Math.floor(most / Math.max(1, groups.filter(g => g.rows.length).length))
  const places: Places = { rows: [], lines: [], cuts: [], chartEnd: top, end: top }
  let y = top
  groups.forEach((group, i) => {
    const { line, rows } = group
    if (line) {
      if (groups[i - 1]?.rows.length) y += LINE_GAP
      places.lines.push({ line, y })
      y += LINE_H + LINE_GAP
    }
    const shown = shownOf(group, share)
    shown.forEach((row, k) => places.rows.push({ row, y: y + 4 + k * ROW_H, isTinted: k % 2 === 0 }))
    y += shown.length * ROW_H
    if (!line?.isOutside && shown.length) places.chartEnd = y
    if (shown.length === rows.length) return
    places.cuts.push({ count: rows.length - shown.length, y: y + 14 })
    y += 20
  })
  return { ...places, end: y }
}

// How many tasks stand before each one in its longest line: its column when there are no times.
const depthsOf = (links: number[][]): number[] => {
  const known = new Map<number, number>()
  const depthOf = (n: number): number => {
    const found = known.get(n)
    if (found !== undefined) return found
    const depth = (links[n - 1] ?? []).reduce((most, link) => Math.max(most, 1 + depthOf(link)), 0)
    known.set(n, depth)
    return depth
  }
  return links.map((_, i) => depthOf(i + 1))
}

type Bars = { solid: { x: number; w: number; state: RunState }[]; dashed?: { x: number; w: number } }
type Mark = { x: number; at: number }
type Chart = {
  barsOf: (row: Row) => Bars
  /** Where the present is, when something is still to come. */
  nowX?: number
  /** The first one is the start of it all. */
  marks: Mark[]
  /** The end of it all, unless it is the present. */
  end?: Mark
  /** Until when a time can be foreseen: after it all waits for the user's yes, and nobody knows when that comes. */
  knownTo: number
  /** Where the wires out of a task turn, when each needs a lane of its own. */
  turnOf?: (n: number) => number
}

const extent = (bars: Bars): { x: number; r: number } | undefined => {
  const all = [...bars.solid, ...(bars.dashed ? [bars.dashed] : [])]
  return all.length ? { x: Math.min(...all.map(b => b.x)), r: Math.max(...all.map(b => b.x + b.w)) } : undefined
}

const timedChart = ({ charted: all, now }: Plan, left: number, right: number, markGap: number): Chart => {
  if (!all.length) return { barsOf: () => ({ solid: [] }), marks: [], knownTo: Infinity }
  const isLive = all.some(r => r.next || r.state === 'running' || r.state === 'waiting')
  const times = [...(isLive ? [now] : []), ...all.flatMap(r => [...r.real, ...(r.next ? [r.next] : [])].flatMap(s => [s.from, s.to]))]
  const [start, last] = times.reduce(([a, b], t) => [Math.min(a, t), Math.max(b, t)], [Infinity, -Infinity])
  const span = Math.max(MINUTE_MS, last - start)
  const X = (time: number): number => left + ((time - start) / span) * (right - left)
  const bar = (from: number, to: number): { x: number; w: number } => {
    const w = Math.max(2, X(to) - X(from))
    return { x: Math.min(X(from), right - w), w }
  }
  const barsOf = (row: Row): Bars => ({
    solid: row.real.map(s => ({ ...bar(s.from, s.to), state: s.state })), ...(row.next ? { dashed: bar(row.next.from, row.next.to) } : {}) })
  const wide = (minutes: number): number => ((minutes * MINUTE_MS) / span) * (right - left)
  const step = TICK_MINUTES.find(m => wide(m) >= markGap)
  const marks = step ? Array.from({ length: Math.floor(span / (step * MINUTE_MS)) + 1 }, (_, i) => start + i * step * MINUTE_MS) : [start]
  const mark = (at: number): Mark => ({ x: X(at), at })
  const hasEnd = !isLive || last > now
  const knownTo = all.reduce((latest, { next }) => (next && next.yesAt === undefined ? Math.max(latest, next.to) : latest), isLive ? now : last)
  return { barsOf, knownTo, ...(isLive ? { nowX: X(now) } : {}), marks: marks.map(mark), ...(hasEnd ? { end: mark(last) } : {}) }
}

const orderChart = ({ links }: Plan, left: number, right: number): Chart => {
  const depths = depthsOf(links)
  const unit = (right - left) / (1 + depths.reduce((most, d) => Math.max(most, d), 0))
  const gap = Math.min(18, unit * .3)
  // Every bar of a column ends at the same place: the wires part in the gap after it.
  const turnOf = (n: number): number => {
    const depth = depths[n - 1] ?? 0
    const sources = [...new Set(links.flat())].filter(k => depths[k - 1] === depth).sort((a, b) => a - b)
    return left + (depth + 1) * unit - gap + (gap * (sources.indexOf(n) + .5)) / sources.length
  }
  const barsOf = (row: Row): Bars => {
    if (row.n === undefined) return { solid: [] }
    const bar = { x: left + (depths[row.n - 1] ?? 0) * unit, w: Math.max(2, unit - gap) }
    return row.state === 'planned' ? { solid: [], dashed: bar } : { solid: [{ ...bar, state: row.state }] }
  }
  return { barsOf, marks: [], knownTo: Infinity, turnOf }
}

/** The end of a plan under way, each day named where it is not the one before; a narrow panel has room for the times alone.
 * When the task that ends last waits for a yes, it is how long after that. */
const endText = ({ slots, chain }: Forecast, end: number, now: number, W: number, { clock, day, words }: GanttLook): string => {
  const yesAt = slots[(chain.at(-1) ?? 0) - 1]?.yesAt
  if (yesAt !== undefined) {
    const left = roundLeft(end - yesAt)
    return `~${afterYesText(W < NARROW ? shortTime(left) : lasted(left), W, words)}`
  }
  const { from, to } = endRange(end, now)
  const at = (time: number, before: number): string => (W < NARROW || day(time) === day(before) ? clock(time) : `${day(time)} ${clock(time)}`)
  return `${at(from, now)}–${at(to, from)}`
}

const CHAIN_SHOWN = 6
const chainText = (chain: number[]): string => {
  const names = chain.length > CHAIN_SHOWN ? [...chain.slice(0, 3), '…', ...chain.slice(-2)] : chain
  return chain.length > 1 ? names.join(' → ') : ''
}

const noteOf = (row: Row, words: GanttLook['words']): { note: string; fill: string } => {
  if (row.run?.isStill) return { note: row.run.note, fill: COLOR.gold }
  if (row.isAsking) return { note: row.state === 'done' ? words.waitsYes : words.thenYes, fill: YES_COLOR }
  if (afterYesOf(row.next) !== undefined) return { note: row.state === 'failed' ? words.redo : '', fill: YES_COLOR }
  if (row.state === 'done') return { note: words.delivered, fill: COLOR.done }
  if (row.state === 'failed') return { note: row.n ? words.redo : words.failed, fill: COLOR.failed }
  if (row.state === 'planned') return { note: row.waitsFor.length ? words.waitsFor(row.waitsFor.join(', ')) : row.next?.isInLine ? words.inLine : words.ready, fill: COLOR.quiet }
  return { note: row.state === 'waiting' ? words.parked : row.next?.isLate ? words.overdue : words.atWork, fill: COLOR.quiet }
}
const SEPARATOR = ' · '
const joined = (...parts: string[]): string => parts.filter(Boolean).join(SEPARATOR)
// Every clock label gets room for wide digits so it cannot resize the chart as the time changes.
const clockLabelWidth = (label: string): number => steadyWidth(label, NOTE)

const subtitleOf = (row: Row, W: number, look: GanttLook) => {
  const { note, fill } = noteOf(row, look.words)
  const identity = joined(row.n === undefined ? '' : String(row.n), row.letter)
  // One with the number, since a worker's letter can be an S, an M or an L as well.
  const sized = row.size ? joined(`${row.n} ${row.size}`, row.letter) : identity
  const ending = endingOf(row.next, W, look)
  // `kept` stays where there is no room for it all: the time, but for what the user has to answer and for a worker that is still.
  return { identity, sized, kept: row.isAsking || row.run?.isStill ? note : ending, full: joined(sized, note, ending), fill, isStill: row.run?.isStill }
}

const fitSubtitle = ({ identity, sized, kept, full, isStill }: ReturnType<typeof subtitleOf>, room: number): string => {
  if (!kept || widthOf(full, NOTE) <= room) return cut(full, room, NOTE)
  // A state cut to a stub says nothing, and the figure and the wires show it already; then the size gives way to the time.
  const identityRoom = room - widthOf(SEPARATOR + kept, NOTE)
  if (widthOf(sized, NOTE) <= identityRoom) return joined(sized, cut(kept, room, NOTE))
  // The words of a still worker take nearly all of a narrow row: a stub of its number before them says nothing.
  return joined(isStill && widthOf(identity, NOTE) > identityRoom ? '' : cut(identity, identityRoom, NOTE), cut(kept, room, NOTE))
}

const PULSE_CSS = '.gt-now{animation:gt-now 2s ease-in-out infinite}@keyframes gt-now{50%{opacity:.7}}'
// How far a running bar goes changes with the clock, and its stripes must not: they lie still on the bar, and all along
// its row the layer above puts them out and back with stripes of the ground's own color, which show on a bar alone.
const MOTION_CSS = '.gt-live{animation:gt-live 1.8s ease-in-out infinite}@keyframes gt-live{50%{opacity:1}}'
const hatch = (id: string, color: string, opacity: number): string =>
  `<pattern id="${id}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.400" height="6" fill="${color}" opacity="${opacity}"/></pattern>`
const STILL_CSS = '@media (prefers-reduced-motion:reduce){*{animation:none!important}}'

const arrow = (id: string, size: number, color: string): string =>
  `<marker id="${id}" viewBox="0 0 6 6" refX="5" refY="3" markerUnits="userSpaceOnUse" markerWidth="${size}" markerHeight="${size}" orient="auto"><path d="M0 0l6 3-6 3z" fill="${color}"/></marker>`

/** Two spaces that would touch, or nearly. */
type LabelSlot = { x: number; r: number }
const isClash = (a: LabelSlot, b: LabelSlot): boolean => a.x < b.r + 3 && b.x < a.r + 3
const LABEL_GAP = 4

/** Outside the flow there are no bars but when each run began and how long it took: where the bars would be, or further on
 * when the names need the room. */
const timesColumn = (rows: readonly Row[], look: GanttLook, { W, titleX, left, right }: { W: number; titleX: number; left: number; right: number }): { x: number; timesOf: (took: Stretch) => string } => {
  const timesOf = ({ from, to }: Stretch): string => joined(look.clock(from), lasted(to - from))
  const outside = rows.flatMap(row => (row.took ? [{ row, took: row.took }] : []))
  const nameW = outside.reduce((most, { row }) => Math.max(most, widthOf(row.title, TITLE), widthOf(subtitleOf(row, W, look).full, NOTE)), 0)
  const timesW = outside.reduce((most, { took }) => Math.max(most, clockLabelWidth(timesOf(took))), 0)
  return { x: Math.min(right - timesW, Math.max(left, titleX + nameW + 10)), timesOf }
}

/** The wires between the tasks drawn, those of the chain over the others. */
const wiresMarkup = (rows: Places['rows'], { links, seen }: Plan, chart: Chart, right: number): string => {
  const byNumber = new Map(rows.map(p => [p.row.n, p]))
  const wires: { isKey: boolean; path: string }[] = rows.flatMap(({ row: target, y: y2 }) => (links[(target.n ?? 0) - 1] ?? []).flatMap(n => {
    const source = byNumber.get(n)
    const [out, into] = [source && extent(chart.barsOf(source.row)), extent(chart.barsOf(target))]
    if (!source || !out || !into) return []
    const [x1, x2, y1] = [out.r, into.x, source.y + MID_Y]
    const lane = chart.turnOf?.(n)
    const isSide = lane !== undefined || x2 - x1 > 14
    const turn = lane ?? (isSide ? x1 + 7 : Math.min(right + 8, Math.max(x1 + 5, x2 + 6)))
    const end = isSide ? `${num(y2 + MID_Y)}H${num(x2 - 1)}` : num(y2 > y1 ? y2 + BAR_Y - 1 : y2 + BAR_Y + BAR_H + 1)
    return [{ isKey: seen.chain.some((c, i) => c === n && seen.chain[i + 1] === target.n), path: `M${num(x1)} ${num(y1)}H${num(turn)}V${end}` }]
  }))
  return wires.sort((a, b) => Number(a.isKey) - Number(b.isKey)).map(w =>
    w.isKey ? `<path d="${w.path}" fill="none" stroke="${COLOR.gold}" stroke-width="1.600" marker-end="url(#gt-arrow-key)"/>`
      : `<path d="${w.path}" fill="none" stroke="${COLOR.soft}" stroke-width="1.100" opacity=".8" marker-end="url(#gt-arrow)"/>`).join('')
}

/** The orchestrator: how far, until when, how much. */
const leadCard = (lead: string, stats: readonly Stat[], W: number, { lead: name }: GanttLook['words']): { markup: string; height: number } => {
  const textX = W < 400 ? 78 : 100
  const nameW = widthOf(name, { size: 15, isBold: true })
  const isModelBeside = textX + nameW + 10 + widthOf(lead) <= W - PAD
  const down = isModelBeside || !lead ? 0 : 16
  const laid = layStats(stats, { x: textX, right: W - PAD - 6, y: 56 + down, colW: Math.min(150, (W - PAD - textX) / 3) })
  const height = laid.isListed ? 44 + down + stats.length * STAT_H : 92 + down
  return { height, markup: rect(EDGE, EDGE, W - 2 * EDGE, height, COLOR.panel, ` rx="8" stroke="${COLOR.text}" stroke-width="1.200"`)
    + text(textX, 32, cut(name, W - PAD - textX, { size: 15, isBold: true }), { size: 15, isBold: true, fill: COLOR.strong })
    + text(isModelBeside ? textX + nameW + 10 : textX, 32 + down, cut(lead, W - PAD - textX), { fill: COLOR.model }) + laid.markup }
}

const draw = (plan: Plan, input: GanttInput, W: number, look: GanttLook, detail: Detail): GanttDrawing => {
  const { words } = look
  const { groups, own, seen, isTimed } = plan
  // All that moves, for the layer above.
  const defs = new Map<string, string>()
  const covers: Cover[] = []
  let actors = ''
  // A costume is written once, however many wear it.
  const addFigure = (name: string, isWalking: boolean, x: number, y: number, scale: number): void => {
    const id = `gt-${xml(name)}${isWalking ? '-run' : ''}`
    if (!defs.has(id)) defs.set(id, `<g id="${id}">${joinPixels(look.figure(name, isWalking))}</g>`)
    actors += `<use href="#${id}" transform="translate(${num(x)},${num(y)}) scale(${scale})"/>`
  }

  const entry = input.entry?.isFound ? input.entry : undefined
  const overview = input.entry ? undefined : input.overview
  const hasLines = groups.some(g => g.line)
  const hasWork = input.tasks.length > 0 || input.runs.length > 0 || hasLines
  const path = entry && pathOf(entry)
  const hasPhases = path !== undefined && path.stops.length > 0
  const inPlan = own.filter(r => r.n !== undefined)
  const counted = inPlan.length ? inPlan : own
  const delivered = counted.filter(r => r.state === 'done').length
  const isAllDone = seen.end !== null && !seen.chain.length
  const cost = entry ? entry.cost : input.cost
  const stats: Stat[] = [
    hasPhases ? [words.phases, words.of(path.done, path.stops.length)] : [words.deliveredCount, words.of(delivered, counted.length)],
    ...(seen.end === null ? [] : [[isAllDone ? words.ended : hasPhases ? words.phaseEnds : words.planEnds, isAllDone ? look.clock(seen.end) : endText(seen, seen.end, plan.now, W, look)] satisfies Stat]),
    ...(cost ? [[entry ? words.entryCost : words.cost, cost] satisfies Stat] : []),
  ]
  const isBusy = input.runs.some(isOpen)
  const toVerify = path?.toVerify ? words.toVerify(path.toVerify) : ''
  const card = entry ? entryCard(entry, stats, toVerify, W) : leadCard(input.lead, stats, W, words)
  if (detail.hasFigures && (!overview || hasWork)) {
    if (entry) addFigure('other', isBusy, 18, EDGE + (card.height - 36) / 2, 1.2)
    else addFigure('other', isBusy, 20, EDGE + (card.height - 40) / 2, 1.5)
  }
  let body = card.markup
  const underCard = EDGE + card.height + 24
  const missing = input.entry && !input.entry.isFound ? words.notFound(input.entry.id) : ''
  if (missing) body += text(PAD, underCard - 4, cut(missing, W - 2 * PAD), { fill: COLOR.quiet })
  const line = hasPhases ? phaseLine(path, W, underCard, counted.length ? delivered / counted.length : 0, words) : undefined
  if (line) {
    body += line.markup
    actors += line.actors
  }
  const current = path?.current === undefined ? undefined : path.stops[path.current]
  const frame = line?.currentX !== undefined && current ? { pointsAt: line.currentX, top: line.bottom + 15, phase: current } : undefined
  const field = !frame ? OPEN : W < NARROW ? FRAMED_NARROW : FRAMED

  const altOf = (): string => {
    const figures = [entry?.size ? words.sized(entry.size) : '', ...stats.map(s => s.join(' ')), toVerify].filter(Boolean).join(', ')
    const phase = current ? nameOf(current) : entry?.current
    const drawnRows = groups.flatMap(g => g.rows)
    const sizes = SIZES.flatMap(size => {
      const numbers = drawnRows.flatMap(r => (r.size === size && r.n !== undefined ? [r.n] : []))
      return numbers.length ? [`${words.sized(size)}: ${numbers.join(', ')}`] : []
    })
    const asking = [words.thenYes, words.waitsYes].flatMap(note => {
      const numbers = drawnRows.flatMap(r => (r.isAsking && noteOf(r, words).note === note ? [r.n] : []))
      return numbers.length ? [`${note}: ${numbers.join(', ')}`] : []
    })
    const after = drawnRows.flatMap(r => {
      const time = afterYesOf(r.next)
      return time === undefined ? [] : [`${r.n} (${time})`]
    })
    const later = after.length ? [`${words.afterYesKey}: ${after.join(', ')}`] : []
    return [entry ? `${entry.id} ${entry.title}: ${figures}` : `${words.overTime}: ${figures}`, phase, missing, chainText(seen.chain), ...sizes, ...asking, ...later].filter(Boolean).join(' · ')
  }
  // `planEnd` is the lowest line of the plan, `planRoom` the space under it when nothing comes next.
  const finish = (upper: string, planEnd: number, planRoom: number, zones: Zone[]): GanttDrawing => {
    // The backlog alone, with no work of a flow over it, has nothing to say of its money.
    const money = input.money && input.cost && (hasWork || !overview) ? moneySection(input.money, input.cost, W, planEnd, words, input.rates) : undefined
    const [y, room] = money ? [money.bottom, CLOSING_ROOM] : [planEnd, planRoom]
    const backlog = overview && overviewList(overview, W, y, hasWork, words)
    const below = backlog ?? (entry?.next.length ? nextList(entry.next, W, y + 14, words) : undefined)
    const inner = upper + (money?.markup ?? '') + (below?.markup ?? '')
    const popup = line && input.phasePress && phasePopup(line, input.phasePress, { atWork: plan.atWork, delivered: inPlan.length ? delivered : 0, tasks: inPlan.length }, W, words)
    const moving = below ? below.bottom + 13 : y + room
    const height = Math.max(moving, popup ? popup.box.y + popup.box.h + PAD : 0)
    const svgOf = (css: string, shared: string, content: string, h = height): string =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${num(h)}" viewBox="0 0 ${W} ${num(h)}" font-family="${FONT}">${css}<defs>${shared}</defs>${content}</svg>`
    const source = svgOf(`<style>${PULSE_CSS}${STILL_CSS}</style>`, hatch('gt-hatch', '#fff', .22) + arrow('gt-arrow', 7, COLOR.soft) + arrow('gt-arrow-key', 8, COLOR.gold), rect(0, 0, W, height, COLOR.board, ' rx="8"') + inner)
    const actorsAt = (gone: number): Actors => ({ height: moving, source:
      svgOf(`${look.css}<style>${MOTION_CSS}${line?.css ?? ''}${STILL_CSS}</style>`, hatch('gt-hatch', field.ground, .2) + hatch('gt-hatch-tinted', field.tinted, .2) + [...defs.values()].join(''), actors + coversMarkup(covers, entranceOf(gone), 'gt-'), moving) })
    const alt = [backlog && !hasWork ? '' : altOf(), money?.alt, backlog?.alt].filter(Boolean).join(' · ')
    return { source, actorsAt, height, alt,
      zones: [...(line ? phaseZones(line, W, words, popup && input.phasePress && { press: input.phasePress, popup }) : []), ...(popup ? zonesUnder(zones, popup.box.y + popup.box.h) : zones)],
      ...(popup ? { popup: { source: svgOf('', '', popup.markup), height, alt: popup.alt } } : {}) }
  }
  if (overview && !hasWork) return finish('', 0, 0, [])
  let y = frame ? frame.top + 22 : line ? line.bottom + 28 : missing ? underCard + 20 : underCard
  const heading = frame ? frameHeading(frame.phase, W, y) : { markup: text(PAD, y, cut(words.overTime, W - 2 * PAD, HEADING), HEADING), bottom: y }
  if (!counted.length && !hasLines) {
    const none = (x: number, at: number): string => text(x, at, cut(words.empty, W - 2 * x), { fill: COLOR.quiet })
    if (!frame) return finish(body + none(PAD, y), y, 16, [])
    const bottom = heading.bottom + 34
    return finish(body + phaseFrame(frame.top, bottom, frame.pointsAt, W) + heading.markup + none(PAD + 2, heading.bottom + 20), bottom, 14, [])
  }

  const shown = placesOf(plan, 0, detail.most).rows.map(p => p.row)
  const barred = shown.filter(r => !r.took).map(r => ({ title: r.title, ...subtitleOf(r, W, look) }))
  const clockW = clockLabelWidth(look.clock(plan.now))
  const nowW = pillWidth(words.now)
  const textW = barred.reduce((most, { title, full }) => Math.max(most, widthOf(title, TITLE), clockLabelWidth(full)), 0)
  const endW = barred.reduce((most, { identity, kept }) => kept ? Math.max(most, clockLabelWidth(joined(identity, kept))) : most, 0)
  // Give the row ending room ahead of the optional detail, with room left on the axis for its start and present.
  const titleX = TITLE_X + field.shift
  const labelEdge = Math.min(W - field.textsEnd - nowW - clockW / 2 - LABEL_GAP, titleX + endW + 9)
  const labelShare = endW ? .47 : .43
  const left = Math.round(Math.max(W * .3, Math.min(W * labelShare, titleX + textW + 10), labelEdge))
  const right = W - field.barsEnd
  const chart = isTimed ? timedChart(plan, left, right, clockW + 14) : orderChart(plan, left, right)

  // The heading, and the times beside it or, when it is in their way or is a phase's, under it.
  y = heading.bottom
  const hasTimes = chart.marks.length > 0
  const isBeside = !frame && PAD + widthOf(words.overTime, HEADING) + 8 <= left - Math.max(clockW, nowW) / 2
  if (hasTimes && !isBeside) y += 20
  const top = y + 18
  const places = placesOf(plan, top - 4, detail.most)
  if (frame) body += phaseFrame(frame.top, places.end + 10, frame.pointsAt, W)
  body += heading.markup
  // The start and the end keep their times at any width, and the present stands between them; the other times fill in.
  const nowX = chart.nowX
  const slotOf = (mark: Mark): LabelSlot => {
    const x = Math.min(W - field.textsEnd - clockW, mark.x - clockW / 2)
    return { x, r: x + clockW }
  }
  const [start, ...between] = chart.marks
  const first = start && slotOf(start)
  // In a frame, whose sides take room, the end's time gives way to the present: the row that ends last says it too. So it does
  // beside the long notes of a yes and of a still worker.
  const isTight = frame !== undefined || shown.some(r => r.isAsking || r.run?.isStill || afterYesOf(r.next) !== undefined)
  const isCovered = (end: LabelSlot): boolean => isTight && nowX !== undefined && first !== undefined && end.x - first.r < nowW + 2 * LABEL_GAP
  const isKnown = ({ at }: Mark): boolean => at <= chart.knownTo
  const last = chart.end && isKnown(chart.end) && first && !isClash(first, slotOf(chart.end)) && !isCovered(slotOf(chart.end)) ? slotOf(chart.end) : undefined
  const pillX = nowX === undefined ? undefined
    : Math.max(first ? first.r + LABEL_GAP : field.edge, Math.min((last ? last.x - LABEL_GAP : W - field.edge) - nowW, nowX - nowW / 2))
  const taken: LabelSlot[] = [first, last, pillX === undefined ? undefined : { x: pillX, r: pillX + nowW }].filter(s => s !== undefined)
  const isFree = (mark: Mark): boolean => slotOf(mark).r <= W - field.textsEnd && !taken.some(s => isClash(s, slotOf(mark)))
  // A mark with no time takes only the room of its line, but not beside the end's.
  const hasPlace = (mark: Mark): boolean => (isKnown(mark) ? isFree(mark) : !chart.end || !isClash(slotOf(mark), slotOf(chart.end)))
  for (const mark of [...(start ? [start] : []), ...between.filter(hasPlace), ...(chart.end && (last || !isKnown(chart.end)) ? [chart.end] : [])]) {
    const { x } = slotOf(mark)
    body += `<path d="M${num(mark.x)} ${top - 6}V${places.chartEnd}" stroke="#fff" opacity=".07"/>`
    if (isKnown(mark)) body += text(x + clockW / 2, y, look.clock(mark.at), { ...NOTE, fill: COLOR.quiet, end: 'middle' })
  }

  // The rows' ground first, then the wires, then the bars: a wire never hides what a bar says.
  const zones: Zone[] = []
  const told = timesColumn(shown, look, { W, titleX, left, right })
  places.rows.forEach(({ row: r, y: y0, isTinted }, i) => {
    const barsX = r.took ? told.x : left
    if (isTinted) body += rect(field.edge, y0 - 4, W - 2 * field.edge, ROW_H, '#fff', ' rx="4" opacity=".028"')
    covers.push({ x: barsX - 2, y: y0 - 4, w: W - field.edge - barsX + 2, h: ROW_H, fill: isTinted ? field.tinted : field.ground, delay: .1 + i * .07, isWipe: true })
    if (r.run) zones.push({ key: r.id, opens: 'worker', worker: r.run.worker, label: `${r.letter}: ${r.title}`, x: field.edge, y: y0 - 4, w: W - 2 * field.edge, h: ROW_H })
  })
  if (detail.hasWires) body += wiresMarkup(places.rows, plan, chart, right)
  for (const { row: r, y: y0, isTinted } of places.rows) {
    const isPlanned = r.state === 'planned'
    const bars = chart.barsOf(r)
    const tone = r.state === 'failed' ? COLOR.failed : r.color
    if (isPlanned) body += `<circle cx="${25 + field.shift}" cy="${y0 + 14}" r="8" fill="none" stroke="${COLOR.dashed}" stroke-dasharray="3 3"/>`
    else if (detail.hasFigures) addFigure(r.figure, r.state === 'running', 12 + field.shift, y0 + 2, .72)
    else body += `<circle cx="${25 + field.shift}" cy="${y0 + 14}" r="6" fill="${xml(tone)}"/>`
    const subtitle = subtitleOf(r, W, look)
    const room = (r.took ? told.x : left) - titleX - 8
    body += text(titleX, y0 + 13, cut(r.title, room, TITLE), { ...TITLE, fill: isPlanned ? COLOR.planned : COLOR.strong })
      + text(titleX, y0 + 25, fitSubtitle(subtitle, room), { ...NOTE, fill: subtitle.fill })
      + text(told.x, y0 + 18, r.took ? told.timesOf(r.took) : '', { ...NOTE, fill: COLOR.soft })
    if (bars.dashed) body += dashedBar(bars.dashed.x, y0 + BAR_Y, bars.dashed.w, BAR_H, afterYesOf(r.next) === undefined ? tone : YES_COLOR)
    for (const b of bars.solid) {
      body += rect(b.x, y0 + BAR_Y, b.w, BAR_H, b.state === 'done' ? COLOR.delivered : b.state === 'failed' ? COLOR.failed : r.color, ' rx="3"')
      if (b.state !== 'running' && b.state !== 'waiting') continue
      body += rect(b.x, y0 + BAR_Y, b.w, BAR_H, 'url(#gt-hatch)', ' rx="3"')
      actors += rect(left, y0 + BAR_Y, right - left, BAR_H, `url(#gt-hatch${isTinted ? '-tinted' : ''})`, ' class="gt-live" opacity="0"')
    }
    const [newest, stretch] = [bars.solid.at(-1), r.real.at(-1)]
    if (isTimed && newest && stretch) {
      const label = lasted(stretch.to - stretch.from)
      const face = { ...NOTE, isBold: true }
      if (widthOf(label, face) + 12 <= newest.w) body += text(newest.x + 6, y0 + 18, label, { ...face, fill: '#06231a' })
    }
    const all = extent(bars)
    if (r.isKey && all) body += rect(all.x, y0 + 25, all.r - all.x, 2.5, COLOR.gold, ' rx="1"')
  }
  if (nowX !== undefined && pillX !== undefined) {
    body += `<path class="gt-now" d="M${num(nowX)} ${top - 8}V${places.chartEnd}" stroke="#fff" stroke-width="1.500"/>${pill(pillX, y - 11, nowW, words.now)}`
  }
  // Over the times and the wires, so that nothing crosses what a line says.
  const lineW = W - 2 * field.edge
  for (const { line, y: lineY } of places.lines) {
    body += `<g class="gt-line" transform="translate(${field.edge},${num(lineY)})">${lineMarkup(line, line.isOpen, lineW)}<!--line--></g>`
    zones.push(lineZone(line, line.isOpen, { x: field.edge, y: lineY, w: lineW }))
  }
  for (const { count, y: cutY } of places.cuts) body += text(titleX, cutY, cut(words.more(count), W - titleX - PAD), { fill: COLOR.quiet })

  // What the colors mean, then what the plan hangs on.
  const isDashed = shown.some(r => chart.barsOf(r).dashed)
  const keys: [string, string][] = !shown.some(r => !r.took) ? [] : [
    [rect(0, -8, 18, 9, COLOR.delivered, ' rx="2"'), words.finishedKey],
    [rect(0, -8, 18, 9, '#378ADD', ' rx="2"'), words.busyKey],
    ...(isDashed ? [[dashedBar(.5, -8, 17, 9, '#378ADD'), isTimed ? words.estimate : words.notStartedKey] satisfies [string, string]] : []),
    ...(shown.some(r => afterYesOf(r.next) !== undefined) ? [[dashedBar(.5, -8, 17, 9, YES_COLOR), words.afterYesKey] satisfies [string, string]] : []),
    ...(seen.chain.length ? [[rect(0, -4, 18, 2.5, COLOR.gold), words.decidesKey] satisfies [string, string]] : []),
  ]
  let x = PAD
  y = places.end + (keys.length ? 14 : -4) + (frame ? 16 : 4)
  for (const [mark, label] of keys) {
    const w = 23 + widthOf(label, LABEL)
    if (x > PAD && x + w > W - PAD) { x = PAD; y += 17 }
    body += `<g transform="translate(${num(x)},${num(y)})">${mark}</g>` + text(x + 23, y, cut(label, W - PAD - x - 23, LABEL), { ...LABEL, fill: COLOR.soft })
    x += w + 14
  }
  const [critical] = seen.chain
  const closing = isTimed ? (critical === undefined ? '' : words.late(String(critical), chainText(seen.chain))) : words.orderOnly
  y += 8
  for (const line of wrapped(closing, W - 2 * PAD, 3, { size: 11.5 })) {
    y += 16
    body += text(PAD, y, line, { size: 11.5, fill: isTimed ? COLOR.gold : COLOR.soft })
  }
  return finish(body, y, CLOSING_ROOM, zones)
}

/** The plan over time, `W` wide, and the rows that open a worker's card. Too long, it drops the figures, the
 * wires and in the end the last rows, never the whole. */
export const gantt = (input: GanttInput, W: number, look: GanttLook, at: number): GanttDrawing => {
  const plan = planOf(input, at)
  let drawn = draw(plan, input, W, look, WHOLE)
  for (const detail of LESS) {
    if (isWithinLimit(drawn)) break
    drawn = draw(plan, input, W, look, detail)
  }
  return drawn
}
