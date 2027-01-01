// The drawing kit the worker's card and the Gantt share: shapes and text as SVG, the colors, the time as they show
// it, and the entrance that plays once. Everything that comes from outside is escaped here.
import type { EntrySize } from '../types'
import type { CircuitRun } from './circuit'
import type { Slot } from './forecast'
import { fitText, textWidth, xml } from './text'

export const COLOR = {
  board: '#08201c', panel: '#0c1220', screen: '#05080f', screenBar: '#161e33', frame: '#2b3550', tile: '#101829', track: '#26304a',
  strong: '#ffffff', text: '#e8eaf0', soft: '#b9c3de', quiet: '#8d97b5', model: '#8fc4ff', ink: '#0c1220', letter: '#f2f4f8', dashed: '#6f7f86', planned: '#93a29f',
  done: '#4fd69c', delivered: '#3aa97c', failed: '#ff7d72', redTests: '#ff9f5a', gold: '#f0b849', verify: '#b79cff', read: '#5b9bea', think: '#4a5573',
} as const

/** The colors of the circuit's board, which the lines on it share. */
export const BOARD_COLOR = {
  board: '#07201d', dot: '#164840', bus: '#24594f', idle: '#2f7567', pin: '#d6b25e', chip: '#121b24', plannedChip: '#0f2624', leadChip: '#18222d',
  strong: '#ffffff', text: '#c3ccd8', quiet: '#a5bcb6', model: '#a9d3f5', track: '#29353f', ink: '#121b24', badge: '#f2f4f8',
  planned: '#5f8a80', waiting: '#ffb84d', failed: '#ff7d72', done: '#4fd69c',
} as const

/** The words both drawings use. */
export type TimeWords = {
  now: string; estimate: string; atWork: string; parked: string; cost: string; more: (count: number) => string
  ends: (time: string) => string; overdue: string
  /** How long after the user's yes, for what waits for one. */
  afterYes: (time: string) => string
  /** The same for a narrow panel. */
  afterYesShort: (time: string) => string
  /** The size in full: on the drawings it is its letters alone. */
  sized: (size: EntrySize) => string
}

export const TIME_WORDS: Readonly<Record<'en' | 'it', TimeWords>> = {
  en: { now: 'now', estimate: 'estimate', atWork: 'at work', parked: 'in background', cost: 'Cost', more: n => `and ${n} more`,
    ends: time => `ends ~${time}`, overdue: 'longer than usual', sized: size => `Size ${size}`,
    afterYes: time => `${time} after your yes`, afterYesShort: time => `yes + ${time}` },
  it: { now: 'adesso', estimate: 'stima', atWork: 'al lavoro', parked: 'in background', cost: 'Costo', more: n => `e altri ${n}`,
    ends: time => `fine ~${time}`, overdue: 'più lungo del solito', sized: size => `Taglia ${size}`,
    afterYes: time => `${time} dopo il tuo sì`, afterYesShort: time => `sì + ${time}` },
}

/** The figures with the CSS that moves them, and the time of day in the reader's own form. */
export type SketchLook = { css: string; figure: (name: string, isWalking: boolean) => string; clock: (at: number) => string }

// ---------------------------------------------------------------------------
// Shapes and text.

export const num = (v: number): string => String(Math.round(v * 10) / 10)

export const rect = (x: number, y: number, w: number, h: number, fill: string, more = ''): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(Math.max(0, w))}" height="${num(h)}" fill="${xml(fill)}"${more}/>`

export type PopupBox = { x: number; y: number; w: number; h: number }
export const POPUP_POINTER = 8
const POPUP_CORNER = 8

/** The pointer leans towards its mark when it cannot stand straight beside a corner. */
export const popupFrame = ({ x, y, w, h }: PopupBox, at: number, tone: string): string => {
  const [right, bottom] = [x + w, y + h]
  const foot = Math.max(x + POPUP_CORNER + POPUP_POINTER, Math.min(right - POPUP_CORNER - POPUP_POINTER, at))
  const corner = (dx: number, dy: number): string => `a${POPUP_CORNER} ${POPUP_CORNER} 0 0 1 ${dx} ${dy}`
  return `<path d="M${x + POPUP_CORNER} ${num(y)}H${num(foot - POPUP_POINTER)}L${num(at)} ${num(y - POPUP_POINTER)}L${num(foot + POPUP_POINTER)} ${num(y)}H${right - POPUP_CORNER}${corner(POPUP_CORNER, POPUP_CORNER)}`
    + `V${num(bottom - POPUP_CORNER)}${corner(-POPUP_CORNER, POPUP_CORNER)}H${x + POPUP_CORNER}${corner(-POPUP_CORNER, -POPUP_CORNER)}V${num(y + POPUP_CORNER)}${corner(POPUP_CORNER, -POPUP_CORNER)}z" fill="${COLOR.panel}" stroke="${tone}" stroke-width="1.300"/>`
}

/** A letter of the circuit, around its middle. */
export const envelope = (color: string): string =>
  rect(-9, -6, 18, 12, BOARD_COLOR.strong, ` rx="2" stroke="${color}" style="filter:drop-shadow(0 0 3px ${color})"`)
  + `<path d="M-9-5 0 1 9-5" fill="none" stroke="${BOARD_COLOR.ink}"/>`

/** The dashed box of what has not happened yet. */
export const dashedBar = (x: number, y: number, w: number, h: number, color: string): string =>
  rect(x, y, w, h, color, ` rx="3" fill-opacity=".16" stroke="${xml(color)}" stroke-dasharray="4 3"`)

const MONO = "Consolas,Menlo,'DejaVu Sans Mono',monospace"
// The widest advance of those fonts, in em, and how much wider than the rough measure bold letters run.
const MONO_EM = 0.61
const BOLD = 1.06

type Face = { size?: number; isBold?: boolean; isMono?: boolean }
export type TextLook = Face & { fill?: string; end?: 'middle' | 'end' }
const TEXT_PX = 11

export const widthOf = (s: string, { size = TEXT_PX, isBold = false, isMono = false }: Face = {}): number =>
  isMono ? [...s].length * MONO_EM * size : textWidth(s, size) * (isBold ? BOLD : 1)

/** A width that stays the same as the digits change: each takes that of a wide one. */
export const steadyWidth = (s: string, face: Face = {}): number => widthOf(s.replace(/\d/g, '0'), face)

export const cut = (s: string, room: number, face: Face = {}): string => {
  const short = fitText(s, face.size ?? TEXT_PX, room, t => widthOf(t, face))
  return widthOf(short, face) <= room ? short : ''
}

export const text = (x: number, y: number, s: string, { size = TEXT_PX, fill = COLOR.text, isBold = false, isMono = false, end }: TextLook = {}): string =>
  s && `<text x="${num(x)}" y="${num(y)}" font-size="${size}"${isBold ? ' font-weight="700"' : ''}${isMono ? ` font-family="${MONO}"` : ''}${end ? ` text-anchor="${end}"` : ''} fill="${xml(fill)}">${xml(s)}</text>`

export const HEADING = { size: 12, isBold: true, fill: COLOR.strong }
export const LABEL = { size: 10.5, fill: COLOR.quiet }
const VALUE = { size: 14, isBold: true, fill: COLOR.strong }
const LISTED_VALUE = { ...VALUE, size: 12 }

/** What a header says: a label and its figure. */
export type Stat = [label: string, value: string]
/** Where the stats go: `y` is the line of the labels, `colW` the room of each one side by side. */
export type StatBox = { x: number; right: number; y: number; colW: number }
export type LaidStats = {
  markup: string
  /** One under another, since one of them is wider than a column. */
  isListed: boolean
  hasRoomFor: (value: string) => boolean
}

export const STAT_H = 18
// The likely end, two times of day, still stands beside the other figures in a panel 340 wide.
const COLUMN_GAP = 4
export const layStats = (stats: readonly Stat[], { x, right, y, colW }: StatBox): LaidStats => {
  const isListed = stats.some(([label, value]) => Math.max(widthOf(label, LABEL), steadyWidth(value, VALUE)) + COLUMN_GAP > colW)
  if (!isListed) {
    return { isListed, hasRoomFor: value => steadyWidth(value, VALUE) + COLUMN_GAP <= colW,
      markup: stats.map(([label, value], i) => text(x + i * colW, y, label, LABEL) + text(x + i * colW, y + 19, value, VALUE)).join('') }
  }
  const most = (right + 6 - x) * .6
  const rows = stats.map(([label, value], i) => {
    // A long value takes what a short label leaves it.
    const valueW = Math.min(steadyWidth(value, LISTED_VALUE), Math.max(most, right - x - widthOf(label, LABEL) - 7))
    const rowY = y - 3 + i * STAT_H
    return text(x, rowY, cut(label, right - x - valueW - 6, LABEL), LABEL) + text(right, rowY, cut(value, valueW, LISTED_VALUE), { ...LISTED_VALUE, end: 'end' })
  })
  return { isListed, hasRoomFor: value => steadyWidth(value, LISTED_VALUE) <= most, markup: rows.join('') }
}

/** The first of `sizes`, the largest first, at which `s` has room; the last where it has none. */
export const sizeIn = (s: string, room: number, sizes: readonly number[], face: Face = {}): number => sizes.find(size => widthOf(s, { ...face, size }) <= room) ?? sizes.at(-1) ?? TEXT_PX

/** Words that may have come with breaks of their own. */
export const flat = (s: string): string => s.replace(/\s+/g, ' ').trim()

/** `s` over at most `most` lines, broken at spaces where there are any; the last one is cut. */
export const wrapped = (s: string, room: number, most: number, face: Face = {}): string[] => {
  const fits = (part: string): boolean => widthOf(part, face) <= room
  const lines: string[] = []
  let rest = s.trim()
  while (rest) {
    if (lines.length === most - 1 || fits(rest)) return [...lines, cut(rest, room, face)]
    const parts = rest.split(' ')
    let n = 0
    while (n < parts.length && fits(parts.slice(0, n + 1).join(' '))) n++
    const letters = [...rest]
    let k = 1
    if (!n) while (k < letters.length && fits(letters.slice(0, k + 1).join(''))) k++
    const line = n ? parts.slice(0, n).join(' ') : letters.slice(0, k).join('')
    lines.push(line)
    rest = rest.slice(line.length).trim()
  }
  return lines
}

export const tick = (x: number, y: number): string =>
  `<path d="M${num(x - 4)} ${num(y)}l3 3 5.500-6" fill="none" stroke="${COLOR.done}" stroke-width="1.800"/>`

export const pill = (x: number, y: number, w: number, s: string): string =>
  rect(x, y, w, 15, COLOR.strong, ' rx="7.500"') + text(x + w / 2, y + 11, s, { size: 10, fill: COLOR.ink, isBold: true, end: 'middle' })
export const pillWidth = (s: string): number => widthOf(s, { size: 10, isBold: true }) + 10

// A figure comes as a rect per pixel, up to 21,000 characters of them. Neighbours of one paint become one path: only
// neighbours, since a later pixel covers an earlier one, and only solid paints (a class is a plain fill), since
// see-through ones add up where they overlap.
const PIXEL = '<rect x="[^"]*" y="[^"]*" width="[^"]*" height="[^"]*"'
const SAME_PAINT = new RegExp(`${PIXEL} (fill="#(?:[\\da-fA-F]{3}){1,2}"|class="[^"]*")/>(?:${PIXEL} \\1/>)*`, 'g')
export const joinPixels = (markup: string): string => markup.replace(SAME_PAINT, (pixels: string, paint: string) => {
  const strips: { x: number; y: number; w: number; h: number }[] = []
  for (const [, ...box] of pixels.matchAll(/x="([^"]*)" y="([^"]*)" width="([^"]*)" height="([^"]*)"/g)) {
    const [x = 0, y = 0, w = 0, h = 0] = box.map(Number)
    const last = strips.at(-1)
    if (last && last.y === y && last.h === h && last.x + last.w === x) last.w += w
    else strips.push({ x, y, w, h })
  }
  return `<path d="${strips.map(s => `M${s.x} ${s.y}h${s.w}v${s.h}h-${s.w}z`).join('')}" ${paint}/>`
})

// ---------------------------------------------------------------------------
// Time.

export const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS

/** What is known to have happened: the starts and the ends of the runs. */
export const eventsOf = (runs: readonly CircuitRun[]): number[] => runs.flatMap(r => (r.endedAt === undefined ? [r.startedAt] : [r.startedAt, r.endedAt]))

/** The time a drawing shows. It moves by the minute, by five once the work is over an hour old, so that the source
 * stays the same in between; what happened since the last step moves it too. */
export const shownAt = (at: number, events: readonly number[]): number => {
  const past = events.filter(e => e <= at)
  const [first, last] = past.reduce(([a, b], e) => [Math.min(a, e), Math.max(b, e)], [Infinity, -Infinity])
  const step = at - first < HOUR_MS ? MINUTE_MS : 5 * MINUTE_MS
  return Math.max(Math.floor(at / step) * step, last)
}

/** The same forecast clock for the whole plan and for each worker's card. */
export const forecastAt = (runs: readonly CircuitRun[], at: number): number => shownAt(at, eventsOf(runs))

export const lasted = (ms: number): string => {
  const minutes = Math.floor(Math.max(0, ms) / MINUTE_MS)
  if (minutes < 1) return '< 1 min'
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`
}

/** A drawing under this width says less, or says it in short. */
export const NARROW = 300

/** What waits for the user is in the color a phase has while it waits for them to verify it. */
export const YES_COLOR = COLOR.verify

/** How long after the user's yes a task ends; undefined when it waits for none. */
export const afterYesOf = (slot: Slot | null | undefined): string | undefined => (slot?.yesAt === undefined ? undefined : lasted(slot.to - slot.yesAt))

export const afterYesText = (time: string, W: number, words: TimeWords): string => (W < NARROW ? words.afterYesShort(time) : words.afterYes(time))

/** When a task ends, as an estimate: a time, or how long after the user's yes when it waits for one. */
export const endingOf = (slot: Slot | null | undefined, W: number, { words, clock }: { words: TimeWords; clock: SketchLook['clock'] }): string => {
  if (!slot?.isEstimate) return ''
  const afterYes = afterYesOf(slot)
  return afterYes === undefined ? words.ends(clock(slot.to)) : afterYesText(afterYes, W, words)
}

// ---------------------------------------------------------------------------
// The two layers, and the entrance.

/** What moves, as an image as wide as the drawing under it and no longer than it. */
export type Actors = { source: string; height: number }

/** Two drawings, one over the other. `source` is replaced whenever something it says changes. Over it lies `actorsAt`, all that
 * moves: a drawing that is replaced starts its movements again, so it never follows the clock. `gone` is how much of
 * the entrance was over, in milliseconds, when it was put on the screen. */
export type Layers = { source: string; actorsAt: (gone: number) => Actors; height: number; alt: string }

/** The longest source the panel hands over; the host refuses one over 131,072 characters. */
export const SOURCE_LIMIT = 120_000

/** The entrance is longest at its start. */
export const isWithinLimit = ({ source, actorsAt }: Layers): boolean => source.length <= SOURCE_LIMIT && actorsAt(0).source.length <= SOURCE_LIMIT

const SECOND_MS = 1000
/** After this long since the opening nothing of the entrance is in the source. */
export const ENTRANCE_MS = 2000
// The last piece to come in still ends in time.
const LATEST = 1.4

export type Entrance = { isOn: boolean; attrs: (name: string, delay?: number) => string }

/** Pieces come in once: a drawing put on the screen later goes on from where the last one was. */
export const entranceOf = (gone: number): Entrance => {
  const isOn = gone < ENTRANCE_MS
  return { isOn, attrs: (name, delay = 0) => (isOn ? ` class="${name}" style="animation-delay:${Number((Math.min(delay, LATEST) - gone / SECOND_MS).toFixed(2))}s"` : '') }
}

/** What hides a piece of the layer below, in the color of its ground, until the piece comes in: at once from left to
 * right when `isWipe`, else fading. */
export type Cover = { x: number; y: number; w: number; h: number; fill: string; delay: number; isWipe?: boolean }

/** The covers as shapes; at rest, and with reduced motion, they are not there. `prefix` is the drawing's own. */
export const coversMarkup = (covers: readonly Cover[], entrance: Entrance, prefix: string): string => !entrance.isOn || !covers.length ? ''
  : `<style>.${prefix}wipe{transform:scaleX(0);transform-box:fill-box;transform-origin:right;animation:${prefix}wipe .6s ease-out backwards}@keyframes ${prefix}wipe{from{transform:scaleX(1)}}`
    + `.${prefix}veil{opacity:0;animation:${prefix}veil .35s ease-out backwards}@keyframes ${prefix}veil{from{opacity:1}}</style>`
    + covers.map(c => rect(c.x, c.y, c.w, c.h, c.fill, entrance.attrs(`${prefix}${c.isWipe ? 'wipe' : 'veil'}`, c.delay))).join('')
