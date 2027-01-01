// The pictures of a ruling, opened from the orchestrator's word: what was decided and why, then each picture with what it shows. Pure
// but for the shelf, which holds the bytes of the view that is open.
import type { CardRun, RulingPicture } from '../types'
import type { CircuitRun, CircuitTask } from './circuit'
import { taskKeyOf } from './rounds'
import { faultLine } from './ruling-pictures'
import type { SeenPicture } from './ruling-pictures'
import { rulingFacts } from './ruling-section'
import type { RulingFacts } from './ruling-section'
import { ruledTag } from './ruling-words'
import type { RuledWords } from './ruling-words'
import { currentOf, inOrder } from './run-order'
import { COLOR, flat, num, rect, text, widthOf, wrapped } from './sketch'
import type { TextLook } from './sketch'
import { FONT } from './text'

// ---------------------------------------------------------------------------
// The bytes.

/** The pictures of the open view, read once: the panel is drawn again every second, and its state is no place for them. */
export type Shelf = { seenIn: (opening: string, look: () => Promise<SeenPicture[]>) => Promise<SeenPicture[]>; clear: () => void }

export const pictureShelf = (): Shelf => {
  let held: { opening: string; seen: Promise<SeenPicture[]> } | undefined
  return {
    seenIn: (opening, look) => {
      if (held?.opening !== opening) held = { opening, seen: look() }
      return held.seen
    },
    clear: () => { held = undefined },
  }
}

/** Another for each opening, and for other pictures: a new word on the same ones does not have them read again. */
export const openingOf = (at: number, pictures: readonly RulingPicture[]): string => JSON.stringify([at, pictures])

// ---------------------------------------------------------------------------
// How large.

// The app draws a picture whole in the middle of a box of cells, and does not say how large a cell is. The panel takes a column for 8
// pixels, here as for its width. A row is of 16 to 20, so 18 is at most an eighth out: the box is that much higher than the picture, a
// thin band over and under it, or that much lower, and the picture narrower.
const CELL = { w: 8, h: 18 }
const CELLS_MOST = 255

/** The box of a picture as wide as the panel, lower only where its rows would be too many. */
export const boxOf = ({ width, height }: { width: number; height: number }, W: number): { columns: number; rows: number } => {
  const columns = Math.max(1, Math.min(CELLS_MOST, Math.floor(W / CELL.w)))
  const rowsOf = (across: number): number => across * CELL.w * height / width / CELL.h
  const across = Math.max(1, Math.floor(columns * Math.min(1, CELLS_MOST / rowsOf(columns))))
  return { columns: across, rows: Math.max(1, Math.min(CELLS_MOST, Math.round(rowsOf(across)))) }
}

// ---------------------------------------------------------------------------
// The view.

/** A task by its number on the board and its title, and what was decided of it. */
export type RuledTask = { name: string; facts: RulingFacts }

/** The task of the card the view was opened from; undefined when its row, or its ruling, is gone. */
export const ruledTaskOf = ({ worker, startedAt }: CardRun, tasks: readonly CircuitTask[], runs: readonly CircuitRun[]): RuledTask | undefined => {
  const own = inOrder(runs.filter(run => run.worker === worker))
  const run = startedAt === undefined ? currentOf(own) : own.findLast(one => one.startedAt === startedAt)
  const facts = run && rulingFacts(run, runs)
  if (!facts) return undefined
  const at = tasks.findIndex(({ key }) => key === taskKeyOf(run))
  return { facts, name: at < 0 ? facts.ruling.title : `${at + 1}. ${tasks[at]?.title}` }
}

/** An image of the panel's width. */
export type Sheet = { source: string; height: number; alt: string }
/** `png` is missing where the file cannot be shown: `caption` says why. */
export type ViewedPicture = { file: string; alt: string; caption: Sheet; png?: string; columns: number; rows: number }
export type RulingView = { head: Sheet; pictures: ViewedPicture[] }

const PAD = 16
const TITLE = { size: 14, isBold: true }
const LINE = { size: 11.5 }
const TITLE_LINES = 3
const TITLE_H = 19
const LINE_H = 16
const GAP = 8
// Here the words are whole: the card has them cut.
const ALL = 60

type Line = TextLook & { words: string }

const linesOf = (words: string, W: number, look: TextLook): Line[] => wrapped(flat(words), W - 2 * PAD, ALL, look).map(line => ({ ...look, words: line }))

const sheet = (W: number, height: number, body: string, alt: string): Sheet => ({ height, alt,
  source: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${num(height)}" viewBox="0 0 ${W} ${num(height)}" font-family="${FONT}">${rect(0, 0, W, height, COLOR.board, ' rx="8"')}${body}</svg>` })

const written = (lines: readonly Line[], y: number): string => lines.map(({ words, ...look }, i) => text(PAD, y + i * LINE_H, words, look)).join('')

const drawHead = ({ name, facts }: RuledTask, W: number, words: RuledWords): Sheet => {
  const { ruling: { why, left }, isPassed } = facts
  const { word, color } = ruledTag(facts, isPassed, words)
  const titles = wrapped(name, W - 2 * PAD, TITLE_LINES, TITLE)
  const lastW = PAD + widthOf(titles.at(-1) ?? '', TITLE) + GAP
  const isBeside = lastW + widthOf(word, TITLE) <= W - PAD
  let y = 26
  let body = titles.map((line, i) => text(PAD, y + i * TITLE_H, line, { ...TITLE, fill: COLOR.strong })).join('')
  y += (titles.length - (isBeside ? 1 : 0)) * TITLE_H
  body += text(isBeside ? lastW : PAD, y, word, { ...TITLE, fill: color })
  const lines = [...linesOf(why, W, { ...LINE, fill: COLOR.text }), ...linesOf(left ? `${words.left}: ${left}` : '', W, { ...LINE, fill: COLOR.quiet })]
  return sheet(W, y + lines.length * LINE_H + 16, body + written(lines, y + LINE_H + 3), `${name}: ${word}. ${[why, left && `${words.left}: ${left}`].filter(Boolean).join('. ')}`)
}

const nameOf = (file: string): string => file.split(/[\\/]/).at(-1) || file

const viewed = (seen: SeenPicture, W: number, words: RuledWords, lang: 'en' | 'it'): ViewedPicture => {
  const { file, says } = seen
  const alt = says ?? nameOf(file)
  const isGone = 'fault' in seen
  const note = isGone ? faultLine(seen.fault, lang) : seen.isChanged ? words.changedSince : ''
  const lines = [...linesOf(says ?? (isGone ? '' : alt), W, { ...LINE, fill: says ? COLOR.text : COLOR.quiet }),
    ...linesOf(isGone ? file : '', W, { ...LINE, fill: COLOR.soft }), ...linesOf(note, W, { ...LINE, fill: COLOR.gold })]
  const caption = sheet(W, lines.length * LINE_H + 14, written(lines, 20), [alt, isGone ? file : '', note].filter(Boolean).join('. '))
  return { file, alt, caption, ...(isGone ? { columns: 0, rows: 0 } : { png: seen.png, ...boxOf(seen, W) }) }
}

export const rulingView = (task: RuledTask, seen: readonly SeenPicture[], W: number, words: RuledWords, lang: 'en' | 'it'): RulingView =>
  ({ head: drawHead(task, W, words), pictures: seen.map(one => viewed(one, W, words, lang)) })
