// The Gantt: the whole plan over time, a row per task, what happened solid and what is still to come dashed. Pure, as
// the circuit: the panel hands it rows already put into words, colors and figures, and the time. When the flow works on a
// backlog entry, the entry's own drawings go around it.
import type { BacklogOverview, EntryBoard } from '../types'
import type { CircuitRun, CircuitTask, CircuitWords, RunState } from './circuit'
import { currentOf, inOrder, isOpen, lettersOf, linksOf } from './crew'
import { forecast } from './forecast'
import type { Durations, Forecast, Slot } from './forecast'
import { ENTRY_WORDS, entryCard, FRAME, frameHeading, nameOf, nextList, overviewList, pathOf, phaseFrame, phaseLine } from './phases'
import type { EntryWords } from './phases'
import { COLOR, coversMarkup, cut, dashedBar, endingOf, entranceOf, forecastAt, HEADING, isWithinLimit, joinPixels, LABEL, lasted, layStats, MINUTE_MS, num, pill, pillWidth, rect, STAT_H, text, tick, TIME_WORDS, widthOf, wrapped } from './sketch'
import type { Actors, Cover, Layers, SketchLook, Stat, TimeWords } from './sketch'
import { FONT, xml } from './text'
import type { Zone } from './zones'

export type GanttWords = TimeWords & EntryWords & {
  overTime: string
  deliveredCount: string
  planEnds: string
  ended: string
  redo: string
  finishedKey: string
  busyKey: string
  notStartedKey: string
  decidesKey: string
  /** What a delay of the first task of the chain does. */
  late: (first: string, chain: string) => string
  orderOnly: string
  empty: string
}

/** The Gantt's own words; the rest are the circuit's. */
export const GANTT_WORDS: Readonly<Record<'en' | 'it', GanttWords>> = {
  en: {
    ...TIME_WORDS.en, ...ENTRY_WORDS.en, overTime: 'Plan over time', deliveredCount: 'Delivered', planEnds: 'Plan ends', ended: 'Ended',
    redo: 'to do again', finishedKey: 'done', busyKey: 'under way', notStartedKey: 'not started', decidesKey: 'decides when we finish',
    late: (first, chain) => `If ${first} is late, so is the end${chain ? `: ${chain}` : ''}`,
    orderOnly: 'No times yet, only the order: they come once a task is finished', empty: 'Nothing to show yet',
  },
  it: {
    ...TIME_WORDS.it, ...ENTRY_WORDS.it, overTime: 'Piano nel tempo', deliveredCount: 'Consegnati', planEnds: 'Fine del piano', ended: 'Finito alle',
    redo: 'da rifare', finishedKey: 'fatto', busyKey: 'in corso', notStartedKey: 'da iniziare', decidesKey: 'decide quando finiamo',
    late: (first, chain) => `Se il ${first} tarda, tarda anche la fine${chain ? `: ${chain}` : ''}`,
    orderOnly: 'Ancora nessun tempo, solo l\'ordine: arrivano quando un compito finisce', empty: 'Ancora niente da mostrare',
  },
}

export type GanttInput = {
  tasks: CircuitTask[]
  runs: CircuitRun[]
  durations: Durations
  /** The orchestrator's model, and what the flow has cost so far. */
  lead: string
  cost?: string
  /** The backlog entry the flow works on. */
  entry?: EntryBoard
  overview?: BacklogOverview
}

export type GanttLook = SketchLook & { words: CircuitWords & GanttWords }

/** `zones` are the rows that open their worker's card. */
export type GanttDrawing = Layers & { zones: Zone[] }

type Stretch = { from: number; to: number; state: RunState }
type Row = {
  n?: number
  title: string
  figure: string
  color: string
  state: RunState | 'planned'
  run?: CircuitRun
  letter: string
  waitsFor: number[]
  isKey: boolean
  real: Stretch[]
  next?: Slot
}
/** What is drawn: every row, the delivered ones folded, and the room for the rest. */
type Plan = { rows: Row[]; folded: Row[]; links: number[][]; seen: Forecast; isTimed: boolean; now: number }
type Detail = { hasFigures: boolean; hasWires: boolean; most: number }

// More rows than this and the delivered ones become one.
const ROWS_OPEN = 16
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
const NARROW = 300
const BAR_Y = 6
const BAR_H = 16
const MID_Y = BAR_Y + BAR_H / 2
const TITLE_X = 44
const TITLE = { size: 10.5, isBold: true }
const NOTE = { size: 9.5 }
const TICK_MINUTES = [1, 2, 5, 10, 15, 30, 60, 120, 240, 480, 1440, 2880, 10_080, 43_200]

const planOf = ({ tasks, runs, durations }: GanttInput, at: number): Plan => {
  const now = forecastAt(runs, at)
  const seen = forecast(tasks, runs, durations, now)
  const letters = lettersOf(runs)
  const links = linksOf(tasks)
  const ordered = inOrder(runs)
  const stretches = (own: CircuitRun[]): Stretch[] =>
    own.map(r => ({ from: r.startedAt, to: Math.max(r.startedAt, isOpen(r) ? now : r.endedAt ?? r.startedAt), state: r.state }))
  const isDelivered = (n: number): boolean => seen.slots[n - 1]?.isEstimate === false

  const planned = tasks.map((task, i): Row => {
    const own = ordered.filter(r => r.key === task.key)
    const run = currentOf(own)
    const slot = seen.slots[i]
    return {
      n: i + 1, title: task.title, figure: run?.figure ?? task.figure, color: run?.color ?? task.color, state: run?.state ?? 'planned', run,
      letter: letters.get(run?.worker ?? '') ?? '', waitsFor: (links[i] ?? []).filter(n => !isDelivered(n)), isKey: seen.chain.includes(i + 1), real: stretches(own),
      ...(slot?.isEstimate ? { next: { ...slot, from: run && isOpen(run) ? now : slot.from } } : {}),
    }
  })
  // Work outside the plan is shown as it went: nobody waits for it, so nothing is foreseen.
  const inPlan = new Set(tasks.map(t => t.key))
  const others = new Map<string, CircuitRun[]>()
  for (const r of ordered) if (!inPlan.has(r.key)) others.set(r.key, [...(others.get(r.key) ?? []), r])
  const outside = [...others.values()].flatMap((own): Row[] => {
    const run = currentOf(own)
    return run ? [{ title: run.title, figure: run.figure, color: run.color, state: run.state, run, letter: letters.get(run.worker) ?? '', waitsFor: [], isKey: false, real: stretches(own) }] : []
  })
  const all = [...planned, ...outside]
  const folded = all.length > ROWS_OPEN ? all.filter(r => r.state === 'done') : []
  return { rows: all.filter(r => !folded.includes(r)), folded, links, seen, now, isTimed: seen.slots.every(s => s !== null) }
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
  span: (rows: Row[]) => { x: number; w: number }
  /** Where the present is, when something is still to come. */
  nowX?: number
  /** The first one is the start of it all. */
  marks: Mark[]
  /** The end of it all, unless it is the present. */
  end?: Mark
  /** Where the wires out of a task turn, when each needs a lane of its own. */
  turnOf?: (n: number) => number
}

const extent = (bars: Bars): { x: number; r: number } | undefined => {
  const all = [...bars.solid, ...(bars.dashed ? [bars.dashed] : [])]
  return all.length ? { x: Math.min(...all.map(b => b.x)), r: Math.max(...all.map(b => b.x + b.w)) } : undefined
}
const spanOf = (barsOf: (row: Row) => Bars) => (rows: Row[]): { x: number; w: number } => {
  const all = rows.flatMap(r => extent(barsOf(r)) ?? [])
  const x = all.reduce((least, b) => Math.min(least, b.x), Infinity)
  return { x, w: all.reduce((most, b) => Math.max(most, b.r), -Infinity) - x }
}

const timedChart = ({ rows, folded, now, seen }: Plan, left: number, right: number, markGap: number): Chart => {
  const all = [...rows, ...folded]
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
  const hasEnd = isLive ? last > now && seen.end !== null : true
  return { barsOf, span: spanOf(barsOf), ...(isLive ? { nowX: X(now) } : {}), marks: marks.map(mark), ...(hasEnd ? { end: mark(last) } : {}) }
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
  return { barsOf, span: spanOf(barsOf), marks: [], turnOf }
}

const CHAIN_SHOWN = 6
const chainText = (chain: number[]): string => {
  const names = chain.length > CHAIN_SHOWN ? [...chain.slice(0, 3), '…', ...chain.slice(-2)] : chain
  return chain.length > 1 ? names.join(' → ') : ''
}

const noteOf = (row: Row, words: GanttLook['words']): { note: string; fill: string } => {
  if (row.state === 'done') return { note: words.delivered, fill: COLOR.done }
  if (row.state === 'failed') return { note: row.n ? words.redo : words.failed, fill: COLOR.failed }
  if (row.state === 'planned') return { note: row.waitsFor.length ? words.waitsFor(row.waitsFor.join(', ')) : words.ready, fill: COLOR.quiet }
  return { note: row.state === 'waiting' ? words.parked : words.atWork, fill: COLOR.quiet }
}
const SEPARATOR = ' · '
const joined = (...parts: string[]): string => parts.filter(Boolean).join(SEPARATOR)
// Every clock label gets room for wide digits so it cannot resize the chart as the time changes.
const clockLabelWidth = (label: string): number => widthOf(label.replace(/\d/g, '0'), NOTE)

const subtitleOf = (row: Row, look: GanttLook) => {
  const { note, fill } = noteOf(row, look.words)
  const identity = joined(row.n === undefined ? '' : String(row.n), row.letter)
  const ending = endingOf(row.next, row.n, look)
  const full = joined(identity, note, ending)
  return { identity, note, ending, full, fill }
}

const fitSubtitle = ({ identity, note, ending, full }: ReturnType<typeof subtitleOf>, room: number): string => {
  if (!ending || widthOf(full, NOTE) <= room) return cut(full, room, NOTE)
  const identityRoom = room - widthOf(SEPARATOR + ending, NOTE)
  const fitted = cut(identity, identityRoom, NOTE)
  // A state cut to a stub says nothing, and the figure and the wires show it already.
  const isNoteWhole = widthOf(joined(fitted, note), NOTE) <= identityRoom
  return joined(fitted, isNoteWhole ? note : '', ending)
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
  const { rows, folded, links, seen, isTimed } = plan
  const shown = rows.slice(0, detail.most)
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
  const hasWork = input.tasks.length > 0 || input.runs.length > 0
  const path = entry && pathOf(entry)
  const hasPhases = path !== undefined && path.stops.length > 0
  const inPlan = [...rows, ...folded].filter(r => r.n !== undefined)
  const counted = inPlan.length ? inPlan : folded.concat(rows)
  const delivered = counted.filter(r => r.state === 'done').length
  const isAllDone = seen.end !== null && !seen.chain.length
  const cost = entry ? entry.cost : input.cost
  const stats: Stat[] = [
    hasPhases ? [words.phases, words.of(path.done, path.stops.length)] : [words.deliveredCount, words.of(delivered, counted.length)],
    ...(seen.end === null ? [] : [[isAllDone ? words.ended : hasPhases ? words.phaseEnds : words.planEnds, look.clock(seen.end)] satisfies Stat]),
    ...(cost ? [[entry ? words.entryCost : words.cost, cost] satisfies Stat] : []),
  ]
  const isBusy = rows.some(r => r.state === 'running' || r.state === 'waiting')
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
    const figures = [...stats.map(s => s.join(' ')), toVerify].filter(Boolean).join(', ')
    const phase = current ? nameOf(current) : entry?.current
    return [entry ? `${entry.id} ${entry.title}: ${figures}` : `${words.overTime}: ${figures}`, phase, missing, chainText(seen.chain)].filter(Boolean).join(' · ')
  }
  // `y` is the lowest line written, `room` the space under it when nothing comes next.
  const finish = (upper: string, y: number, room: number, zones: Zone[]): GanttDrawing => {
    const backlog = overview && overviewList(overview, W, y, hasWork, words)
    const below = backlog ?? (entry?.next.length ? nextList(entry.next, W, y + 14, words) : undefined)
    const inner = upper + (below?.markup ?? '')
    const height = below ? below.bottom + 13 : y + room
    const svgOf = (css: string, shared: string, content: string): string =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${num(height)}" viewBox="0 0 ${W} ${num(height)}" font-family="${FONT}">${css}<defs>${shared}</defs>${content}</svg>`
    const source = svgOf(`<style>${PULSE_CSS}${STILL_CSS}</style>`, hatch('gt-hatch', '#fff', .22) + arrow('gt-arrow', 7, COLOR.soft) + arrow('gt-arrow-key', 8, COLOR.gold), rect(0, 0, W, height, COLOR.board, ' rx="8"') + inner)
    const actorsAt = (gone: number): Actors => ({ height, source:
      svgOf(`${look.css}<style>${MOTION_CSS}${line?.css ?? ''}${STILL_CSS}</style>`, hatch('gt-hatch', field.ground, .2) + hatch('gt-hatch-tinted', field.tinted, .2) + [...defs.values()].join(''), actors + coversMarkup(covers, entranceOf(gone), 'gt-')) })
    const alt = backlog ? [hasWork ? altOf() : '', backlog.alt].filter(Boolean).join(' · ') : altOf()
    return { source, actorsAt, height, zones, alt }
  }
  if (overview && !hasWork) return finish('', 0, 0, [])
  let y = frame ? frame.top + 22 : line ? line.bottom + 28 : missing ? underCard + 20 : underCard
  const heading = frame ? frameHeading(frame.phase, W, y) : { markup: text(PAD, y, cut(words.overTime, W - 2 * PAD, HEADING), HEADING), bottom: y }
  if (!counted.length) {
    const none = (x: number, at: number): string => text(x, at, cut(words.empty, W - 2 * x), { fill: COLOR.quiet })
    if (!frame) return finish(body + none(PAD, y), y, 16, [])
    const bottom = heading.bottom + 34
    return finish(body + phaseFrame(frame.top, bottom, frame.pointsAt, W) + heading.markup + none(PAD + 2, heading.bottom + 20), bottom, 14, [])
  }

  const subtitles = shown.map(r => subtitleOf(r, look))
  const clockW = clockLabelWidth(look.clock(plan.now))
  const nowW = pillWidth(words.now)
  const textW = subtitles.reduce((most, note, i) => Math.max(most, widthOf(shown[i]?.title ?? '', TITLE), clockLabelWidth(note.full)), 0)
  const endW = subtitles.reduce((most, { identity, ending }) => ending ? Math.max(most, clockLabelWidth(joined(identity, ending))) : most, 0)
  // Give the row ending room ahead of the optional detail, with room left on the axis for its start and present.
  const titleX = TITLE_X + field.shift
  const labelEdge = Math.min(W - field.textsEnd - nowW - clockW / 2 - LABEL_GAP, titleX + endW + 9)
  const labelShare = endW ? .47 : .43
  const left = Math.round(Math.max(W * .3, Math.min(W * labelShare, titleX + textW + 10), labelEdge))
  const right = W - field.barsEnd
  const room = left - titleX - 8
  const chart = isTimed ? timedChart(plan, left, right, clockW + 14) : orderChart(plan, left, right)

  // The heading, and the times beside it or, when it is in their way or is a phase's, under it.
  y = heading.bottom
  const hasTimes = chart.marks.length > 0
  const isBeside = !frame && PAD + widthOf(words.overTime, HEADING) + 8 <= left - Math.max(clockW, nowW) / 2
  if (hasTimes && !isBeside) y += 20
  const top = y + 18
  const foldH = folded.length ? ROW_H : 0
  const moreH = shown.length < rows.length ? 20 : 0
  const bottom = top + foldH + shown.length * ROW_H
  if (frame) body += phaseFrame(frame.top, bottom + moreH + 6, frame.pointsAt, W)
  body += heading.markup
  // The start and the end keep their times at any width, and the present stands between them; the other times fill in.
  const nowX = chart.nowX
  const slotOf = (mark: Mark): LabelSlot => {
    const x = Math.min(W - field.textsEnd - clockW, mark.x - clockW / 2)
    return { x, r: x + clockW }
  }
  const [start, ...between] = chart.marks
  const first = start && slotOf(start)
  // In a frame, whose sides take room, the end's time gives way to the present: the card says it too.
  const isCovered = (end: LabelSlot): boolean => frame !== undefined && nowX !== undefined && first !== undefined && end.x - first.r < nowW + 2 * LABEL_GAP
  const last = chart.end && first && !isClash(first, slotOf(chart.end)) && !isCovered(slotOf(chart.end)) ? slotOf(chart.end) : undefined
  const pillX = nowX === undefined ? undefined
    : Math.max(first ? first.r + LABEL_GAP : field.edge, Math.min((last ? last.x - LABEL_GAP : W - field.edge) - nowW, nowX - nowW / 2))
  const taken: LabelSlot[] = [first, last, pillX === undefined ? undefined : { x: pillX, r: pillX + nowW }].filter(s => s !== undefined)
  const isFree = (mark: Mark): boolean => slotOf(mark).r <= W - field.textsEnd && !taken.some(s => isClash(s, slotOf(mark)))
  for (const mark of [...(start ? [start] : []), ...between.filter(isFree), ...(last && chart.end ? [chart.end] : [])]) {
    const { x } = slotOf(mark)
    body += `<path d="M${num(mark.x)} ${top - 6}V${bottom - 4}" stroke="#fff" opacity=".07"/>` + text(x + clockW / 2, y, look.clock(mark.at), { ...NOTE, fill: COLOR.quiet, end: 'middle' })
  }

  // The rows' ground first, then the wires, then the bars: a wire never hides what a bar says.
  const topOf = new Map(shown.map((r, i) => [r, top + foldH + i * ROW_H]))
  const zones: Zone[] = []
  const isTintedAt = (i: number): boolean => (i + (folded.length ? 1 : 0)) % 2 === 0
  if (folded.length) {
    const span = chart.span(folded)
    body += rect(field.edge, top - 4, W - 2 * field.edge, ROW_H, '#fff', ' rx="4" opacity=".028"') + tick(25 + field.shift, top + 14) + text(titleX, top + 18, cut(words.folded(folded.length), room, TITLE), { ...TITLE, fill: COLOR.done })
    if (Number.isFinite(span.x)) body += rect(span.x, top + BAR_Y, span.w, BAR_H, COLOR.delivered, ` rx="3" opacity=".6"`)
  }
  shown.forEach((r, i) => {
    const y0 = topOf.get(r) ?? 0
    const isTinted = isTintedAt(i)
    if (isTinted) body += rect(field.edge, y0 - 4, W - 2 * field.edge, ROW_H, '#fff', ' rx="4" opacity=".028"')
    covers.push({ x: left - 2, y: y0 - 4, w: W - field.edge - left + 2, h: ROW_H, fill: isTinted ? field.tinted : field.ground, delay: .1 + i * .07, isWipe: true })
    if (r.run) zones.push({ key: r.n ? `task:${r.n}` : `outside:${r.run.key}`, opens: 'worker', worker: r.run.worker, label: `${r.letter}: ${r.title}`, x: field.edge, y: y0 - 4, w: W - 2 * field.edge, h: ROW_H })
  })
  if (detail.hasWires) {
    const byNumber = new Map(shown.map(r => [r.n, r]))
    const wires: { isKey: boolean; path: string }[] = shown.flatMap(target => (links[(target.n ?? 0) - 1] ?? []).flatMap(n => {
      const source = byNumber.get(n)
      const [out, into] = [source && extent(chart.barsOf(source)), extent(chart.barsOf(target))]
      if (!source || !out || !into) return []
      const [x1, x2, y1, y2] = [out.r, into.x, (topOf.get(source) ?? 0) + MID_Y, topOf.get(target) ?? 0]
      const lane = chart.turnOf?.(n)
      const isSide = lane !== undefined || x2 - x1 > 14
      const turn = lane ?? (isSide ? x1 + 7 : Math.min(right + 8, Math.max(x1 + 5, x2 + 6)))
      const end = isSide ? `${num(y2 + MID_Y)}H${num(x2 - 1)}` : num(y2 > y1 ? y2 + BAR_Y - 1 : y2 + BAR_Y + BAR_H + 1)
      return [{ isKey: seen.chain.some((c, i) => c === n && seen.chain[i + 1] === target.n), path: `M${num(x1)} ${num(y1)}H${num(turn)}V${end}` }]
    }))
    for (const w of [...wires].sort((a, b) => Number(a.isKey) - Number(b.isKey))) {
      body += w.isKey ? `<path d="${w.path}" fill="none" stroke="${COLOR.gold}" stroke-width="1.600" marker-end="url(#gt-arrow-key)"/>`
        : `<path d="${w.path}" fill="none" stroke="${COLOR.soft}" stroke-width="1.100" opacity=".8" marker-end="url(#gt-arrow)"/>`
    }
  }
  shown.forEach((r, i) => {
    const y0 = topOf.get(r) ?? 0
    const isPlanned = r.state === 'planned'
    const bars = chart.barsOf(r)
    const tone = r.state === 'failed' ? COLOR.failed : r.color
    if (isPlanned) body += `<circle cx="${25 + field.shift}" cy="${y0 + 14}" r="8" fill="none" stroke="${COLOR.dashed}" stroke-dasharray="3 3"/>`
    else if (detail.hasFigures) addFigure(r.figure, r.state === 'running', 12 + field.shift, y0 + 2, .72)
    else body += `<circle cx="${25 + field.shift}" cy="${y0 + 14}" r="6" fill="${xml(tone)}"/>`
    const subtitle = subtitles[i]
    body += text(titleX, y0 + 13, cut(r.title, room, TITLE), { ...TITLE, fill: isPlanned ? COLOR.planned : COLOR.strong })
    if (subtitle) body += text(titleX, y0 + 25, fitSubtitle(subtitle, room), { ...NOTE, fill: subtitle.fill })
    if (bars.dashed) body += dashedBar(bars.dashed.x, y0 + BAR_Y, bars.dashed.w, BAR_H, tone)
    for (const b of bars.solid) {
      body += rect(b.x, y0 + BAR_Y, b.w, BAR_H, b.state === 'done' ? COLOR.delivered : b.state === 'failed' ? COLOR.failed : r.color, ' rx="3"')
      if (b.state !== 'running' && b.state !== 'waiting') continue
      body += rect(b.x, y0 + BAR_Y, b.w, BAR_H, 'url(#gt-hatch)', ' rx="3"')
      actors += rect(left, y0 + BAR_Y, right - left, BAR_H, `url(#gt-hatch${isTintedAt(i) ? '-tinted' : ''})`, ' class="gt-live" opacity="0"')
    }
    const [newest, stretch] = [bars.solid.at(-1), r.real.at(-1)]
    if (isTimed && newest && stretch) {
      const label = lasted(stretch.to - stretch.from)
      const face = { ...NOTE, isBold: true }
      if (widthOf(label, face) + 12 <= newest.w) body += text(newest.x + 6, y0 + 18, label, { ...face, fill: '#06231a' })
    }
    const all = extent(bars)
    if (r.isKey && all) body += rect(all.x, y0 + 25, all.r - all.x, 2.5, COLOR.gold, ' rx="1"')
  })
  if (nowX !== undefined && pillX !== undefined) {
    body += `<path class="gt-now" d="M${num(nowX)} ${top - 8}V${bottom - 4}" stroke="#fff" stroke-width="1.500"/>${pill(pillX, y - 11, nowW, words.now)}`
  }
  y = bottom + 10 + moreH
  if (moreH) body += text(titleX, bottom + 10, cut(words.more(rows.length - shown.length), W - titleX - PAD), { fill: COLOR.quiet })

  // What the colors mean, then what the plan hangs on.
  const isDashed = shown.some(r => chart.barsOf(r).dashed)
  const keys: [string, string][] = [
    [rect(0, -8, 18, 9, COLOR.delivered, ' rx="2"'), words.finishedKey],
    [rect(0, -8, 18, 9, '#378ADD', ' rx="2"'), words.busyKey],
    ...(isDashed ? [[dashedBar(.5, -8, 17, 9, '#378ADD'), isTimed ? words.estimate : words.notStartedKey] satisfies [string, string]] : []),
    ...(seen.chain.length ? [[rect(0, -4, 18, 2.5, COLOR.gold), words.decidesKey] satisfies [string, string]] : []),
  ]
  let x = PAD
  y += frame ? 16 : 4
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
  return finish(body, y, 18, zones)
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
