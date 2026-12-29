// What a flow on a backlog entry shows around the Gantt: the entry's card, its phases as stops on a line, the frame of
// the phase under way and what comes next. Pure pieces, each drawn from the height it is given; the Gantt puts them together.
import type { EntryBoard, EntryPhase } from '../types'
import { COLOR, cut, HEADING, LABEL, layStats, num, rect, STAT_H, text, widthOf, wrapped } from './sketch'
import type { Stat, TextLook } from './sketch'

export type FoundEntry = Extract<EntryBoard, { isFound: true }>
type NextEntry = FoundEntry['next'][number]

export type EntryWords = {
  entryPhases: string
  phases: string
  phaseEnds: string
  entryCost: string
  toVerify: (count: number) => string
  nextUp: string
  priority: Record<NonNullable<NextEntry['priority']>, string>
  notFound: (id: string) => string
}

export const ENTRY_WORDS: Readonly<Record<'en' | 'it', EntryWords>> = {
  en: {
    entryPhases: 'Entry phases', phases: 'Phases', phaseEnds: 'Phase ends', entryCost: 'Entry cost', toVerify: n => `${n} to verify`,
    nextUp: 'Next, in the backlog', priority: { high: 'high', medium: 'medium', low: 'low' }, notFound: id => `${id} is not in the backlog`,
  },
  it: {
    entryPhases: 'Fasi della voce', phases: 'Fasi', phaseEnds: 'Fine fase', entryCost: 'Costo voce', toVerify: n => `${n} da verificare`,
    nextUp: 'Poi, nel backlog', priority: { high: 'alta', medium: 'media', low: 'bassa' }, notFound: id => `${id} non è nel backlog`,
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

type Stopping = EntryPhase & { state: Exclude<EntryPhase['state'], 'dropped'> }
/** The phases that have a stop, all but the dropped ones, and which of them is under way. */
export type EntryPath = { stops: Stopping[]; current?: number; done: number; toVerify: number }

/** The marks never say which phase is under way, only the flow does: several can be started at once. */
export const pathOf = ({ phases, current }: FoundEntry): EntryPath => {
  const stops = phases.filter((p): p is Stopping => p.state !== 'dropped')
  const named = phases.find(p => p.name === current) ?? phases.find(p => p.name.toLowerCase() === current?.toLowerCase())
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
const RING = `stroke="${COLOR.model}" stroke-width="2"`
const STOPS: Readonly<Record<Stopping['state'], Stop>> = {
  done: { look: { ...STOP_NAME, fill: COLOR.done }, mark: (x, y) => circle(x, y, 10, COLOR.delivered, '')
    + `<path d="M${num(x - 4.5)} ${num(y)}l3.200 3.400 6-6.600" fill="none" stroke="#06231a" stroke-width="2"/>` },
  verify: { look: { ...STOP_NAME, fill: COLOR.verify }, mark: (x, y) => circle(x, y, 9.5, COLOR.board, `stroke="${COLOR.verify}" stroke-width="1.800"`)
    + text(x, y + 4.5, '?', { size: 13, isBold: true, fill: COLOR.verify, end: 'middle' }) },
  active: { look: { ...STOP_NAME, fill: PALE }, mark: (x, y) => circle(x, y, DISC_R, DEEP, RING) },
  planned: { look: { ...STOP_NAME, fill: COLOR.planned }, mark: (x, y) => circle(x, y, 9, COLOR.board, `stroke="${COLOR.dashed}" stroke-width="1.500" stroke-dasharray="3 3"`) },
}

const FOLD = { size: 10, isBold: true }
const foldPill = (x: number, y: number, count: number): string => {
  const label = `+${count}`
  const w = widthOf(label, FOLD) + 12
  return rect(x - w / 2, y - 8, w, 16, COLOR.panel, ` rx="8" stroke="${COLOR.dashed}"`) + text(x, y + 3.5, label, { ...FOLD, fill: COLOR.soft, end: 'middle' })
}

// A name alone below this gap: a word or two of the label would say nothing.
const LABELLED_GAP = 110
const NAME_GAP = 5

const HALO_CSS = '.gt-halo{animation:gt-halo 3.2s ease-in-out infinite}@keyframes gt-halo{50%{opacity:.65}}'

export type PhaseLine = {
  markup: string
  /** The halo, for the layer of what moves, and the CSS that moves it. */
  actors: string
  css: string
  /** The line of the names, the lowest thing drawn. */
  bottom: number
  /** Where the stop under way is. */
  currentX?: number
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
  stops.slice(from, to).forEach((phase, i) => {
    const stop = from + i
    const x = xOf(stop)
    const name = nameIn(stop, roomOf(stop))
    const half = widthOf(name, nameLook(stop)) / 2
    markup += (stop === current ? STOPS.active.mark(x, lineY) + pie(x, lineY, share) : STOPS[phase.state].mark(x, lineY))
      + text(Math.max(PAD + half, Math.min(W - PAD - half, x)), bottom, name, { ...nameLook(stop), end: 'middle' })
  })
  const currentX = current === undefined ? undefined : xOf(current)
  return { markup, bottom, ...(currentX === undefined ? { actors: '', css: '' } : {
    // Around the disc and not over it: this layer lies above.
    currentX, css: HALO_CSS, actors: circle(currentX, lineY, 14, 'none', `stroke="${SKY}" stroke-width="4" opacity=".25" class="gt-halo"`) }) }
}

// ---------------------------------------------------------------------------
// The card, the frame, the list.

const CARD_X = 62
const TITLE = { size: 13, isBold: true }
const ID = { size: 10.5 }

/** The entry in the place of the orchestrator. `note` is what is still to verify: beside the first of the stats where it fits, else under them. */
export const entryCard = ({ id, title }: FoundEntry, stats: readonly Stat[], note: string, W: number): { markup: string; height: number } => {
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
  const shownId = cut(id, (right - CARD_X) / 2, ID)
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
// Below this much of a title its priority goes.
const TITLE_ROOM = 120
const widest = (labels: readonly string[], face: TextLook): number => labels.reduce((most, label) => Math.max(most, widthOf(label, face)), 0)

/** What comes next, its divider at `y`. */
export const nextList = (entries: readonly NextEntry[], W: number, y: number, words: EntryWords): { markup: string; bottom: number } => {
  const rows = entries.slice(0, NEXT_SHOWN).map(({ id, title, priority }) => ({ title, id: cut(id, W * .35, ID), priority: priority ? words.priority[priority] : '' }))
  const right = W - PAD
  const titleX = 34 + widest(rows.map(r => r.id), ID) + 10
  const priorityW = widest(rows.map(r => r.priority), PRIORITY) + 10
  const hasPriority = right - titleX - priorityW >= TITLE_ROOM
  const firstY = y + 43
  return { bottom: firstY + (rows.length - 1) * 20,
    markup: `<path d="M${PAD} ${num(y)}H${right}" stroke="#fff" opacity=".1"/>` + text(PAD, y + 22, cut(words.nextUp, W - 2 * PAD, HEADING), HEADING)
      + rows.map(({ id, title, priority }, i) => {
        const rowY = firstY + i * 20
        return circle(22, rowY - 4, 3, COLOR.gold, '') + text(34, rowY, id, { ...ID, fill: COLOR.model })
          + text(titleX, rowY, cut(title, right - titleX - (hasPriority ? priorityW : 0), NEXT_TITLE), NEXT_TITLE)
          + (hasPriority ? text(right, rowY, priority, { ...PRIORITY, end: 'end' }) : '')
      }).join('') }
}
