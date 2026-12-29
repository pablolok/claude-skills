// What a flow on a backlog entry shows around the Gantt: the entry's card, its phases as stops on a line, the frame of
// the phase under way and what comes next. Pure pieces, each drawn from the height it is given; the Gantt puts them together.
import type { BacklogOverview, BacklogRow, EntryBoard, EntryPhase, PhasePress } from '../types'
import { sizedText } from './size'
import { COLOR, cut, HEADING, LABEL, layStats, num, rect, STAT_H, text, widthOf, wrapped } from './sketch'
import type { Stat, TextLook } from './sketch'

export type FoundEntry = Extract<EntryBoard, { isFound: true }>

export type EntryWords = {
  entryPhases: string
  phases: string
  of: (done: number, all: number) => string
  phaseEnds: string
  entryCost: string
  toVerify: (count: number) => string
  nextUp: string
  priority: Record<NonNullable<BacklogRow['priority']>, string>
  notFound: (id: string) => string
  unlinked: string
  underWay: string
  noFlow: string
  moreActive: (count: number) => string
}

export const ENTRY_WORDS: Readonly<Record<'en' | 'it', EntryWords>> = {
  en: {
    entryPhases: 'Entry phases', phases: 'Phases', of: (done, all) => `${done} of ${all}`, phaseEnds: 'Phase ends', entryCost: 'Entry cost', toVerify: n => `${n} to verify`,
    nextUp: 'Next, in the backlog', priority: { high: 'high', medium: 'medium', low: 'low' }, notFound: id => `${id} is not in the backlog`,
    unlinked: 'This flow is not linked to an entry', underWay: 'Under way, in the backlog', noFlow: 'No flow under way', moreActive: n => `+${n} more`,
  },
  it: {
    entryPhases: 'Fasi della voce', phases: 'Fasi', of: (done, all) => `${done} di ${all}`, phaseEnds: 'Fine fase', entryCost: 'Costo voce', toVerify: n => `${n} da verificare`,
    nextUp: 'Poi, nel backlog', priority: { high: 'alta', medium: 'media', low: 'bassa' }, notFound: id => `${id} non è nel backlog`,
    unlinked: 'Questo flow non è legato a una voce', underWay: 'In corso, nel backlog', noFlow: 'Nessun flow in corso', moreActive: n => (n === 1 ? '+1 altra' : `+${n} altre`),
  },
}

const EDGE = 8
const PAD = 16
const SKY = '#5b93c9'
const PALE = '#cfe6ff'
const DEEP = '#12304a'
/** The frame's ground, solid so that what covers a row can be painted in it, and that ground under a row's light wash. */
export const FRAME = { ground: '#0e2935', tinted: '#152f3b' } as const

// ---------------------------------------------------------------------------
// The phases.

/** A phase that has a stop. */
export type Stopping = EntryPhase & { state: Exclude<EntryPhase['state'], 'dropped'> }
/** The phases that have a stop, all but the dropped ones, and which of them is under way. */
export type EntryPath = { stops: Stopping[]; current?: number; done: number; toVerify: number }

/** The marks never say which phase is under way, only the flow does: several can be started at once. */
export const pathOf = ({ phases, current }: Pick<FoundEntry, 'phases' | 'current'>): EntryPath => {
  const stops = phases.filter((p): p is Stopping => p.state !== 'dropped')
  // The flow may write the name with its size, as the table does.
  const name = current && sizedText(current).text
  const named = phases.find(p => p.name === name) ?? phases.find(p => p.name.toLowerCase() === name?.toLowerCase())
  const at = stops.findIndex(p => p === named)
  const countOf = (state: Stopping['state']): number => stops.filter(p => p.state === state).length
  return { stops, done: countOf('done'), toVerify: countOf('verify'), ...(at < 0 ? {} : { current: at }) }
}

/** A phase as the flow and the backlog call it: its short name, then what it is about. */
export const nameOf = ({ name, label }: EntryPhase): string => [name, label].filter(Boolean).join(' ')

const STOP_GAP = 46
const FIRST_X = 30
// Anchor, and a pill at each end.
const LEAST_PLACES = 3

/** The run of stops that keep a place, `to` left out: those nearest to `anchor`. What is left at an end takes one place there. */
const openStops = (count: number, anchor: number, places: number): { from: number; to: number } => {
  if (count <= places) return { from: 0, to: count }
  for (let size = places - 1; size > 1; size--) {
    const from = Math.max(0, Math.min(anchor - Math.floor((size - 1) / 2), count - size))
    const to = from + size
    // A pill for a single stop would take the place of that stop.
    if (size + Number(from > 0) + Number(to < count) <= places) return { from: from === 1 ? 0 : from, to: to === count - 1 ? count : to }
  }
  return { from: anchor, to: anchor + 1 }
}

const DISC_R = 11
const pie = (x: number, y: number, share: number): string => {
  if (share <= 0) return ''
  if (share >= 1) return `<circle cx="${num(x)}" cy="${num(y)}" r="${DISC_R}" fill="${SKY}"/>`
  const angle = share * 2 * Math.PI
  return `<path d="M${num(x)} ${num(y)}V${num(y - DISC_R)}A${DISC_R} ${DISC_R} 0 ${share > .5 ? 1 : 0} 1 ${num(x + DISC_R * Math.sin(angle))} ${num(y - DISC_R * Math.cos(angle))}z" fill="${SKY}"/>`
}

const STOP_NAME = { size: 9.5 }
type Stop = { mark: (x: number, y: number) => string; look: TextLook }
const circle = (x: number, y: number, r: number, fill: string, more: string): string => `<circle cx="${num(x)}" cy="${num(y)}" r="${r}" fill="${fill}" ${more}/>`
const PHASE_COLOR = { done: COLOR.delivered, verify: COLOR.verify, active: COLOR.model, planned: COLOR.dashed } as const
const RING = `stroke="${PHASE_COLOR.active}" stroke-width="2"`
const STOPS: Readonly<Record<Stopping['state'], Stop>> = {
  done: { look: { ...STOP_NAME, fill: COLOR.done }, mark: (x, y) => circle(x, y, 10, PHASE_COLOR.done, '')
    + `<path d="M${num(x - 4.5)} ${num(y)}l3.200 3.400 6-6.600" fill="none" stroke="#06231a" stroke-width="2"/>` },
  verify: { look: { ...STOP_NAME, fill: COLOR.verify }, mark: (x, y) => circle(x, y, 9.5, COLOR.board, `stroke="${PHASE_COLOR.verify}" stroke-width="1.800"`)
    + text(x, y + 4.5, '?', { size: 13, isBold: true, fill: COLOR.verify, end: 'middle' }) },
  active: { look: { ...STOP_NAME, fill: PALE }, mark: (x, y) => circle(x, y, DISC_R, DEEP, RING) },
  planned: { look: { ...STOP_NAME, fill: COLOR.planned }, mark: (x, y) => circle(x, y, 9, COLOR.board, `stroke="${PHASE_COLOR.planned}" stroke-width="1.500" stroke-dasharray="3 3"`) },
}

const FOLD = { size: 10, isBold: true }
const pillW = (count: number): number => widthOf(`+${count}`, FOLD) + 12
const foldPill = (x: number, y: number, count: number): string => {
  const label = `+${count}`
  const w = pillW(count)
  return rect(x - w / 2, y - 8, w, 16, COLOR.panel, ` rx="8" stroke="${COLOR.dashed}"`) + text(x, y + 3.5, label, { ...FOLD, fill: COLOR.soft, end: 'middle' })
}

// A name alone below this gap: a word or two of the label would say nothing.
const LABELLED_GAP = 110
const NAME_GAP = 5

const HALO_CSS = '.gt-halo{animation:gt-halo 3.2s ease-in-out infinite}@keyframes gt-halo{50%{opacity:.65}}'

/** A stop on the line, or the pill of an end: what a press on it opens, where its mark is, and how far it and its name reach. */
export type Stand = { press: PhasePress; x: number; left: number; right: number; held: Stopping[]; isUnderWay: boolean }

export type PhaseLine = {
  markup: string
  /** The halo, for the layer of what moves, and the CSS that moves it. */
  actors: string
  css: string
  /** The line of the names, the lowest thing drawn. */
  bottom: number
  /** Where the stop under way is. */
  currentX?: number
  /** The line of the marks. */
  lineY: number
  /** What stands on the line, from left to right. `held` is in its table's order, each phase in the state its stop shows. */
  stands: Stand[]
}

/** The heading at `y` and the stops under it. `share` is how much of the phase under way is delivered, from 0 to 1. */
export const phaseLine = ({ stops, current }: EntryPath, W: number, y: number, share: number, words: EntryWords): PhaseLine => {
  const waiting = stops.findIndex(p => p.state !== 'done')
  const anchor = current ?? (waiting < 0 ? stops.length - 1 : waiting)
  const across = W - 2 * FIRST_X
  const { from, to } = openStops(stops.length, anchor, Math.max(LEAST_PLACES, Math.floor(across / STOP_GAP) + 1))
  const before = from > 0 ? 1 : 0
  const places = before + to - from + (to < stops.length ? 1 : 0)
  const gap = places > 1 ? across / (places - 1) : across
  /** A folded stop stands where its pill is. */
  const xOf = (stop: number): number => FIRST_X + gap * (stop < from ? 0 : before + Math.min(stop, to) - from)

  const lineY = y + 24
  const bottom = lineY + 27
  const reached = current ?? stops.findLastIndex(p => p.state === 'done' || p.state === 'verify')
  const [startX, reachedX, endX] = [FIRST_X, reached < 0 ? FIRST_X : xOf(reached), FIRST_X + gap * (places - 1)]
  let markup = text(PAD, y, cut(words.entryPhases, W - 2 * PAD, HEADING), HEADING)
  if (reachedX > startX) markup += `<path d="M${startX} ${num(lineY)}H${num(reachedX)}" stroke="${COLOR.delivered}" stroke-width="4"/>`
  if (endX > reachedX) markup += `<path d="M${num(reachedX)} ${num(lineY)}H${num(endX)}" stroke="${COLOR.dashed}" stroke-width="3" stroke-dasharray="4 5"/>`
  if (from > 0) markup += foldPill(startX, lineY, from)
  if (to < stops.length) markup += foldPill(endX, lineY, stops.length - to)
  const nameLook = (stop: number): TextLook => (stop === current ? { ...STOP_NAME, isBold: true, fill: PALE } : STOPS[stops[stop]?.state ?? 'planned'].look)
  const nameIn = (stop: number, room: number): string => {
    const phase = stops[stop]
    return phase ? cut(gap < LABELLED_GAP ? phase.name || phase.label : nameOf(phase), room, nameLook(stop)) : ''
  }
  const isFirst = (stop: number): boolean => stop === 0
  const isLast = (stop: number): boolean => stop === stops.length - 1
  // A name at an end leans on the panel's side, and goes on to where its neighbour's begins.
  const roomOf = (stop: number): number => {
    if (places === 1) return W - 2 * PAD
    if (!isFirst(stop) && !isLast(stop)) return gap - NAME_GAP
    const beside = stop + (isFirst(stop) ? 1 : -1)
    const taken = isFirst(beside) || isLast(beside) ? (gap - NAME_GAP) / 2 : widthOf(nameIn(beside, gap - NAME_GAP), nameLook(beside)) / 2
    return FIRST_X - PAD + gap - taken - NAME_GAP
  }
  const held = stops.map((phase, stop): Stopping => (stop === current ? { ...phase, state: 'active' } : phase))
  const foldStand = (fold: 'before' | 'after', x: number, own: Stopping[]): Stand[] =>
    own.length ? [{ press: { fold }, x, left: x - pillW(own.length) / 2, right: x + pillW(own.length) / 2, held: own, isUnderWay: false }] : []
  const stands = foldStand('before', startX, held.slice(0, from))
  stops.slice(from, to).forEach((phase, i) => {
    const stop = from + i
    const x = xOf(stop)
    const name = nameIn(stop, roomOf(stop))
    const half = widthOf(name, nameLook(stop)) / 2
    const nameX = Math.max(PAD + half, Math.min(W - PAD - half, x))
    markup += (stop === current ? STOPS.active.mark(x, lineY) + pie(x, lineY, share) : STOPS[phase.state].mark(x, lineY))
      + text(nameX, bottom, name, { ...nameLook(stop), end: 'middle' })
    stands.push({ press: { phase: phase.name }, x, left: Math.min(x - DISC_R, nameX - half), right: Math.max(x + DISC_R, nameX + half), held: held.slice(stop, stop + 1), isUnderWay: stop === current })
  })
  stands.push(...foldStand('after', endX, held.slice(to)))
  const currentX = current === undefined ? undefined : xOf(current)
  return { markup, bottom, lineY, stands, ...(currentX === undefined ? { actors: '', css: '' } : {
    // Around the disc and not over it: this layer lies above.
    currentX, css: HALO_CSS, actors: circle(currentX, lineY, 14, 'none', `stroke="${SKY}" stroke-width="4" opacity=".25" class="gt-halo"`) }) }
}

const SMALL_GAP = 26
const SMALL_R = 5
const SMALL_STOPS: Readonly<Record<Stopping['state'], Stop['mark']>> = {
  done: (x, y) => circle(x, y, SMALL_R, PHASE_COLOR.done, ''),
  verify: (x, y) => circle(x, y, SMALL_R, COLOR.board, `stroke="${PHASE_COLOR.verify}" stroke-width="1.500"`) + text(x, y + 2.5, '?', { size: 7.5, isBold: true, fill: COLOR.verify, end: 'middle' }),
  active: (x, y) => circle(x, y, SMALL_R, DEEP, `stroke="${PHASE_COLOR.active}"`),
  planned: (x, y) => circle(x, y, SMALL_R, COLOR.board, `stroke="${PHASE_COLOR.planned}" stroke-dasharray="2 2"`),
}
export const PHASE_NAME = { size: 12, isBold: true, fill: PALE }

/** The stops small, in one line of text at `x`, `y`, the phase under way ringed; `right` is where they end. */
export const smallStops = ({ stops, current }: Required<Pick<EntryPath, 'stops' | 'current'>>, x: number, y: number): { markup: string; right: number } => {
  const xOf = (stop: number): number => x + SMALL_R + stop * SMALL_GAP
  const [at, last] = [xOf(current), xOf(stops.length - 1)]
  let markup = ''
  if (current > 0) markup += `<path d="M${num(xOf(0))} ${num(y)}H${num(at)}" stroke="${COLOR.delivered}" stroke-width="3"/>`
  if (last > at) markup += `<path d="M${num(at)} ${num(y)}H${num(last)}" stroke="${COLOR.dashed}" stroke-width="2" stroke-dasharray="3 3"/>`
  stops.forEach(({ state }, i) => { markup += i === current ? circle(at, y, SMALL_R + 1, DEEP, RING) : SMALL_STOPS[state](xOf(i), y) })
  return { markup, right: last + SMALL_R }
}

// ---------------------------------------------------------------------------
// The card, the frame, the list.

const CARD_X = 62
const TITLE = { size: 13, isBold: true }
const ID = { size: 10.5 }

/** The entry in the place of the orchestrator. `note` is what is still to verify: beside the first of the stats where it fits, else under them. */
export const entryCard = ({ id, title, size }: FoundEntry, stats: readonly Stat[], note: string, W: number): { markup: string; height: number } => {
  const right = W - 18
  const box = { x: CARD_X, right, y: EDGE + 48, colW: (W - 12 - CARD_X) / 3 }
  const plain = layStats(stats, box)
  const [first, ...rest] = stats
  const noted = first && note ? `${first[1]} · ${note}` : ''
  const isBeside = noted !== '' && plain.hasRoomFor(noted)
  const laid = first && isBeside ? layStats([[first[0], noted], ...rest], box) : plain
  const isUnder = note !== '' && !isBeside
  const statsH = plain.isListed ? 44 + stats.length * STAT_H : 88
  const height = statsH + (isUnder ? STAT_H : 0)
  const shownSize = size ? ` · ${size}` : ''
  const shownId = cut(id, (right - CARD_X) / 2 - widthOf(shownSize, ID), ID) + shownSize
  return { height, markup: rect(EDGE, EDGE, W - 2 * EDGE, height, COLOR.panel, ` rx="8" stroke="${COLOR.text}" stroke-width="1.200"`)
    + text(CARD_X, 28, cut(title, right - widthOf(shownId, ID) - 10 - CARD_X, TITLE), { ...TITLE, fill: COLOR.strong }) + text(right, 28, shownId, { ...ID, fill: COLOR.model, end: 'end' })
    + laid.markup + (isUnder ? text(CARD_X, plain.isListed ? statsH + 9 : statsH + 6, cut(note, right - CARD_X), { fill: COLOR.verify }) : '') }
}

const CORNER = 6
const POINTER = 8
const FRAME_X = 9
const FRAME_HEADING = { ...HEADING, fill: PALE }

/** The box of the phase under way, its pointer above it at its stop. */
export const phaseFrame = (top: number, bottom: number, pointsAt: number, W: number): string => {
  const [left, right] = [FRAME_X, W - FRAME_X]
  const x = Math.max(left + CORNER + POINTER, Math.min(right - CORNER - POINTER, pointsAt))
  const corner = (dx: number, dy: number): string => `a${CORNER} ${CORNER} 0 0 1 ${dx} ${dy}`
  return `<path d="M${left} ${num(top + CORNER)}${corner(CORNER, -CORNER)}H${num(x - POINTER)}l${POINTER}-${POINTER} ${POINTER} ${POINTER}H${right - CORNER}${corner(CORNER, CORNER)}`
    + `V${num(bottom - CORNER)}${corner(-CORNER, CORNER)}H${left + CORNER}${corner(-CORNER, -CORNER)}z" fill="${FRAME.ground}" stroke="${SKY}"/>`
}

const LINE_H = 16
/** The phase's own heading in the frame, its first line at `y`. */
export const frameHeading = (phase: EntryPhase, W: number, y: number): { markup: string; bottom: number } => {
  const lines = wrapped(nameOf(phase), W - 4 * FRAME_X, 2, FRAME_HEADING)
  return { markup: lines.map((line, i) => text(2 * FRAME_X, y + i * LINE_H, line, FRAME_HEADING)).join(''), bottom: y + Math.max(0, lines.length - 1) * LINE_H }
}

const NEXT_SHOWN = 3
const NEXT_TITLE = { size: 11, fill: COLOR.strong }
const PRIORITY = { size: 10, fill: COLOR.quiet }
const ROW_X = 34
const ROW_GAP = 20
const FIRST_ROW = 43
const TITLE_LINES = 2
const TITLE_LINE = 14
// Below this much of a title its priority goes.
const TITLE_ROOM = 120
const widest = (labels: readonly string[], face: TextLook): number => labels.reduce((most, label) => Math.max(most, widthOf(label, face)), 0)

const listHeading = (heading: string, W: number, y: number): string =>
  `<path d="M${PAD} ${num(y)}H${W - PAD}" stroke="#fff" opacity=".1"/>` + text(PAD, y + 22, cut(heading, W - 2 * PAD, HEADING), HEADING)

const rowDrawings = (entries: readonly BacklogRow[], W: number, words: EntryWords) => {
  const rows = entries.map(({ id, title, priority }) => ({ title, id: cut(id, W * .35, ID), priority: priority ? words.priority[priority] : '' }))
  const right = W - PAD
  const titleX = ROW_X + widest(rows.map(r => r.id), ID) + 10
  const priorityW = widest(rows.map(r => r.priority), PRIORITY) + 10
  const hasPriority = right - titleX - priorityW >= TITLE_ROOM
  return rows.map(({ id, title, priority }) => {
    // Titles of one backlog often start alike: cut to one line they could not be told apart.
    const lines = wrapped(title, right - titleX - (hasPriority ? priorityW : 0), TITLE_LINES, NEXT_TITLE)
    return { extra: Math.max(0, lines.length - 1) * TITLE_LINE,
      draw: (y: number): string => circle(22, y - 4, 3, COLOR.gold, '') + text(ROW_X, y, id, { ...ID, fill: COLOR.model })
        + lines.map((line, i) => text(titleX, y + i * TITLE_LINE, line, NEXT_TITLE)).join('')
        + (hasPriority ? text(right, y, priority, { ...PRIORITY, end: 'end' }) : '') }
  })
}

/** What comes next, its divider at `y`. */
export const nextList = (entries: readonly BacklogRow[], W: number, y: number, words: EntryWords): { markup: string; bottom: number } => {
  let bottom = y + FIRST_ROW - ROW_GAP
  let markup = listHeading(words.nextUp, W, y)
  for (const { draw, extra } of rowDrawings(entries.slice(0, NEXT_SHOWN), W, words)) {
    bottom += ROW_GAP
    markup += draw(bottom)
    bottom += extra
  }
  return { markup, bottom }
}

const STRIP_LINE = 15
const BLOCK_PITCH = 9
const STRIP_GAP = 8
const SECTION_GAP = 14
const quiet = (x: number, y: number, label: string, W: number): string => text(x, y, cut(label, W - PAD - x, LABEL), LABEL)

const phaseStrip = ({ stops, done, toVerify }: EntryPath, W: number, y: number, words: EntryWords): string => {
  const count = `${words.phases} ${words.of(done, stops.length)}` + (toVerify ? ` · ${words.toVerify(toVerify)}` : '')
  const width = Math.min(BLOCK_PITCH * stops.length, W - PAD - ROW_X - STRIP_GAP - widthOf(count, LABEL))
  const paths = new Map<Stopping['state'], string>()
  // Integer positions keep even the narrowest blocks apart when the whole strip is scaled.
  stops.forEach(({ state }, i) => { paths.set(state, (paths.get(state) ?? '') + `M${4 * i} 0h3`) })
  const blocks = [...paths].map(([state, path]) => `<path d="${path}" stroke="${PHASE_COLOR[state]}" stroke-width="6"/>`).join('')
  return `<g transform="translate(${ROW_X} ${num(y - 3)}) scale(${width / (4 * stops.length)} 1)">${blocks}</g>`
    + text(ROW_X + width + STRIP_GAP, y, count, LABEL)
}

export const overviewList = ({ active, moreActive, next }: BacklogOverview, W: number, y: number, hasWork: boolean, words: EntryWords) => {
  const note = hasWork ? words.unlinked : words.noFlow
  let bottom = hasWork ? y + 22 : 22
  let markup = quiet(PAD, bottom, note, W)
  if (active.length) {
    const top = bottom + SECTION_GAP
    markup += listHeading(words.underWay, W, top)
    bottom = top + FIRST_ROW - ROW_GAP
    rowDrawings(active, W, words).forEach(({ draw, extra }, i) => {
      bottom += ROW_GAP
      markup += draw(bottom)
      bottom += extra
      const path = pathOf({ phases: active[i]?.phases ?? [] })
      if (!path.stops.length) return
      bottom += STRIP_LINE
      markup += phaseStrip(path, W, bottom, words)
    })
    if (moreActive) {
      bottom += ROW_GAP
      markup += quiet(ROW_X, bottom, words.moreActive(moreActive), W)
    }
  }
  if (next.length) {
    const list = nextList(next, W, bottom + SECTION_GAP, words)
    markup += list.markup
    bottom = list.bottom
  }
  const alt = [note, ...(active.length ? [words.underWay, ...active.map(({ id, title }) => `${id} ${title}`)] : [])].join(' · ')
  return { markup, bottom, alt }
}
