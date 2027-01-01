// The tile that hangs by a cord from a chip whose task has a tester: the tester's figure, what came of its try, the round.
// Where the work did not pass and the orchestrator has decided, the tile says that first and the tester's word after it, in its own color.
// What moves there is here as well, for the drawing of what moves: the letters on the cord, and a tester at work.
import type { CircuitRun } from './circuit'
import { OWES } from './ruling'
import { RULED_WORDS, ruledTag } from './ruling-words'
import type { RuledTag, RuledWords } from './ruling-words'
import { BOARD_COLOR, envelope, num, rect, sizeIn, text, widthOf } from './sketch'
import { standingTest } from './test-rounds'
import { TEST_TAG_COLORS, TESTER_WORDS } from './tester'
import type { TestTagWords } from './tester'
import type { Zone } from './zones'

/** What a tile says, already in words. `worker` is the tester whose card it opens, when that one has a row; `label`, `color` and `round`
 * are of what it said, `ruled` of what was decided where that was no pass. */
export type TileTag = { worker?: string; label: string; color: string; round?: string; isTrying?: true; ruled?: RuledTag }
type Place = { x: number; y: number; w: number; h: number }
/** `top` is the lower edge of its chip, where the cord starts. */
export type Tile = TileTag & Place & { top: number; isSlim: boolean; verdict?: VerdictLine }
/** The tester's word on a tile with a ruling: `round` is in it where it has room, and `isUnder` where it is on a line of its own. */
type VerdictLine = { words: string; size: number; isUnder: boolean }
/** `label`: what the letter says, without the round. */
export type CordLetter = { isReply: boolean; color: string; label: string }

const TILE_W = 139
const CORD_X = 40
const CORD_LOOK = 'stroke-width="2.500" stroke-dasharray="4 4"'
const PIN_R = 3
const END_PAD = 3
// Under a delivered chip all is lower and on one line, so that a long flow grows little.
const FULL = { cord: 32, h: 36, figure: { x: 4, y: 0, scale: 1.15 }, word: { x: 46, y: 16, size: 12 }, round: { size: 11 }, letter: { scale: 1, h: 22, size: 11 } }
const SLIM = { cord: 14, h: 22, figure: { x: 3, y: 0, scale: .7 }, word: { x: 27, y: 15, size: 10.5 }, round: { size: 10 }, letter: { scale: .8, h: 14, size: 10 } }
const ROUND_Y = 30
const ROUND_GAP = 4
const FIGURE_ID = 'sv-tile-figure'

const looksOf = (isSlim: boolean): typeof FULL => (isSlim ? SLIM : FULL)

/** What hangs from the chip of a run; undefined where nobody has tried it. */
export const tileTag = (run: CircuitRun, testers: readonly CircuitRun[], words: TestTagWords, ruling: RuledWords = RULED_WORDS.en): TileTag | undefined => {
  const standing = standingTest(run, testers)
  if (!standing) return undefined
  const { tag, round, tester } = standing
  return { ...(tester ? { worker: tester.worker } : {}), label: words.tag(tag), color: TEST_TAG_COLORS[tag.kind],
    ...(round === undefined ? {} : { round: words.round(round) }), ...(tag.kind === 'trying' && tester && tester.endedAt === undefined ? { isTrying: true } : {}),
    ...(run.ruled && OWES[tag.kind] ? { ruled: ruledTag(run.ruled, false, ruling) } : {}) }
}

/** How much taller a tile makes the row of its chip. */
export const hangOf = (tile: Tile | undefined): number => (tile ? tile.y + tile.h - tile.top : 0)

// The word of a ruling and the tester's take more room than one of them: what the chip leaves beside the wires, as much as they have
// at its narrowest.
const RULED_W = 158
const WIRES_W = 31
const RULED_SLIM_H = 34
const WORD_SIZES = [12, 11, 10.5]

const verdictLine = ({ label, round }: TileTag, ruled: RuledTag, w: number, isSlim: boolean): VerdictLine => {
  const { word, round: { size } } = looksOf(isSlim)
  const sizes = isSlim ? [size] : [size, size - 1]
  const fit = (room: number): { words: string; size: number } | undefined =>
    [round && `${label} · ${round}`, label].flatMap(words => (words ? sizes.map(s => ({ words, size: s })) : [])).find(line => widthOf(line.words, line) <= room)
  const room = w - word.x - END_PAD
  const beside = isSlim ? fit(room - widthOf(ruled.word, { ...word, isBold: true }) - ROUND_GAP) : undefined
  return { ...(beside ?? fit(room) ?? { words: label, size }), isUnder: !beside }
}

export const tileUnder = ({ x, y, w, h, isSlim }: Place & { isSlim: boolean }, tag: TileTag): Tile => {
  const top = y + h
  const tileW = tag.ruled ? Math.max(TILE_W, Math.min(RULED_W, w - WIRES_W)) : TILE_W
  const verdict = tag.ruled && verdictLine(tag, tag.ruled, tileW, isSlim)
  return { ...tag, x: x + w - tileW, y: top + looksOf(isSlim).cord, w: tileW, h: isSlim && verdict?.isUnder ? RULED_SLIM_H : looksOf(isSlim).h, top, isSlim, ...(verdict ? { verdict } : {}) }
}

/** The tile and the cord over it, as wide as the tile. With no tester to open, a press there does what one on `chip` does. */
export const tileZone = ({ worker, label, round, ruled, x, y, w, h, top }: Tile, chip: Zone): Zone => {
  const said = ruled ? [ruled.word, label, round].filter(Boolean).join(', ') : label
  const zone = { ...chip, key: `tester:${chip.key}`, x, y: top, w, h: y + h - top, ...(ruled ? { label: `${chip.label}, ${said}` } : {}) }
  return worker === undefined ? zone : { ...zone, opens: 'worker', worker, label: `${TESTER_WORDS.en.tester}: ${said}` }
}

const toneOf = ({ color, ruled }: TileTag): string => ruled?.color ?? color

const cordOf = (tile: Tile, more = ''): string => `<path${more} d="M${num(tile.x + CORD_X)} ${num(tile.top)}V${num(tile.y)}" fill="none" stroke="${toneOf(tile)}" ${CORD_LOOK}/>`

const placedFigure = ({ x, y, h, isSlim }: Tile, body: string): string => {
  const { figure, h: least } = looksOf(isSlim)
  return `<g transform="translate(${num(x + figure.x)},${num(y + figure.y + (h - least) / 2)}) scale(${figure.scale})">${body}</g>`
}

// What the tester said, and the round.
const verdictMarkup = ({ x, y, w, label, color, round = '', isSlim }: Tile): string => {
  const { word, round: small } = looksOf(isSlim)
  const roundX = isSlim ? word.x + widthOf(label, { ...word, isBold: true }) + ROUND_GAP : word.x
  const hasRound = roundX + widthOf(round, small) + END_PAD <= w
  return text(x + word.x, y + word.y, label, { size: word.size, isBold: true, fill: color })
    + (hasRound ? text(x + roundX, y + (isSlim ? word.y : ROUND_Y), round, { ...small, fill: BOARD_COLOR.quiet }) : '')
}

const SLIM_LINES = { first: 14, second: 27 }

// What was decided, then what the tester said, in the color it has alone: under it, or after it where a slim tile has room for both.
const ruledMarkup = ({ x, y, w, color, isSlim }: Tile, ruled: RuledTag, { words, size, isUnder }: VerdictLine): string => {
  const { word } = looksOf(isSlim)
  const face = { size: isSlim ? word.size : sizeIn(ruled.word, w - word.x - END_PAD, WORD_SIZES, { isBold: true }), isBold: true }
  const [first, second] = !isSlim ? [word.y, ROUND_Y] : isUnder ? [SLIM_LINES.first, SLIM_LINES.second] : [word.y, word.y]
  return text(x + word.x, y + first, ruled.word, { ...face, fill: ruled.color })
    + text(x + word.x + (isUnder ? 0 : widthOf(ruled.word, face) + ROUND_GAP), y + second, words, { size, fill: color })
}

const tileMarkup = (tile: Tile): string => {
  const { x, y, w, h, top, isTrying, ruled, verdict } = tile
  const color = toneOf(tile)
  // The cord and the figure of a tester at work move: the other drawing has them.
  return `<g class="tester-tile">${isTrying ? '' : cordOf(tile)}${rect(x, y, w, h, BOARD_COLOR.chip, ' rx="7"')}${rect(x, y, w, h, color, ` rx="7" fill-opacity=".13" stroke="${color}" stroke-width="1.700"`)}`
    + [top, y].map(end => `<circle cx="${num(x + CORD_X)}" cy="${num(end)}" r="${PIN_R}" fill="${color}"/>`).join('')
    + (isTrying ? '' : placedFigure(tile, `<use href="#${FIGURE_ID}"/>`))
    + (ruled && verdict ? ruledMarkup(tile, ruled, verdict) : verdictMarkup(tile)) + '</g>'
}

/** Every tile of a board; `figure` is the tester's. */
export const tilesMarkup = (tiles: readonly Tile[], figure: () => string): string => !tiles.length ? ''
  : `<defs><g id="${FIGURE_ID}">${figure()}</g></defs>${tiles.map(tileMarkup).join('')}`

// ---------------------------------------------------------------------------
// What moves.

const WAY_SECONDS = 1.5
const WAYS = 2
export const LETTER_SECONDS = WAY_SECONDS * WAYS
const LABEL_GAP = 16
const LABEL_PAD = 7
const EDGE = 2

/** A letter on its way, down with the work or up with the answer, and beside it what it says. Gone at the end. */
export const cordLetter = ({ x, y, top, isSlim }: Tile, { isReply, color, label }: CordLetter, delay: string, W: number): string => {
  const { letter: { scale, h, size } } = looksOf(isSlim)
  const face = { size, isBold: true }
  const [cordX, middle] = [x + CORD_X, (top + y) / 2]
  const w = widthOf(label, face) + 2 * LABEL_PAD
  const labelX = Math.min(cordX + LABEL_GAP, W - EDGE - w)
  const half = (y - top) / 2 * (isReply ? -1 : 1)
  return `<g class="sv-letter" opacity="0" style="--sv-at:${delay};--sv-way:${num(half)}px">`
    + rect(labelX, middle - h / 2, w, h, BOARD_COLOR.badge, ' rx="5"') + text(labelX + w / 2, middle + size * .36, label, { ...face, fill: BOARD_COLOR.ink, end: 'middle' })
    + `<g transform="translate(${num(cordX)},${num(middle)})"><g class="sv-letter-way"><g transform="scale(${scale})">${envelope(color)}</g></g></g></g>`
}

/** The cord and the figure of every tester at work. */
export const tryingMarkup = (tiles: readonly Tile[], figure: () => string): string => tiles.filter(tile => tile.isTrying)
  .map(tile => cordOf(tile, ' class="sv-cord"') + placedFigure(tile, `<g class="sv-trying">${figure()}</g>`)).join('')

export const CORD_CSS = `.sv-letter{animation:sv-letter ${WAY_SECONDS}s linear var(--sv-at) ${WAYS} backwards}.sv-letter-way{animation:sv-letter-way ${WAY_SECONDS}s ease-in-out var(--sv-at) ${WAYS} backwards}`
  + '@keyframes sv-letter{0%,to{opacity:0}12%,88%{opacity:1}}@keyframes sv-letter-way{0%,12%{transform:translateY(calc(var(--sv-way)*-1))}88%,to{transform:translateY(var(--sv-way))}}'
  + '.sv-cord{animation:sv-cord .5s linear infinite}@keyframes sv-cord{to{stroke-dashoffset:-8}}'
  + '.sv-trying{animation:sv-trying .9s ease-in-out infinite}@keyframes sv-trying{0%,to{transform:none}33%{transform:translateX(3px)}66%{transform:translateX(-2px)}}'
/** At rest a letter is not to be seen. */
export const CORD_STILL_CSS = '.sv-letter,.sv-letter-way,.sv-cord,.sv-trying{animation:none}'
