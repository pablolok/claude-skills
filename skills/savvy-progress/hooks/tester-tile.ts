// The tile that hangs by a cord from a chip whose task has a tester: the tester's figure, what came of its try, the round.
// What moves there is here as well, for the drawing of what moves: the letters on the cord, and a tester at work.
import { BOARD_COLOR, envelope, num, rect, text, widthOf } from './sketch'
import { TESTER_WORDS } from './tester'
import type { Zone } from './zones'

/** What a tile says, already in words. `worker` is the tester whose card it opens, when that one has a row. */
export type TileTag = { worker?: string; label: string; color: string; round?: string; isTrying?: true }
type Place = { x: number; y: number; w: number; h: number }
/** `top` is the lower edge of its chip, where the cord starts. */
export type Tile = TileTag & Place & { top: number; isSlim: boolean }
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

/** How much taller a tester makes the row of its chip. */
export const hangOf = (isSlim: boolean): number => looksOf(isSlim).cord + looksOf(isSlim).h

export const tileUnder = ({ x, y, w, h, isSlim }: Place & { isSlim: boolean }, tag: TileTag): Tile => {
  const top = y + h
  return { ...tag, x: x + w - TILE_W, y: top + looksOf(isSlim).cord, w: TILE_W, h: looksOf(isSlim).h, top, isSlim }
}

/** The tile and the cord over it, as wide as the tile. With no tester to open, a press there does what one on `chip` does. */
export const tileZone = ({ worker, label, x, y, w, h, top }: Tile, chip: Zone): Zone => {
  const zone = { ...chip, key: `tester:${chip.key}`, x, y: top, w, h: y + h - top }
  return worker === undefined ? zone : { ...zone, opens: 'worker', worker, label: `${TESTER_WORDS.en.tester}: ${label}` }
}

const cordOf = ({ x, y, top, color }: Tile, more = ''): string => `<path${more} d="M${num(x + CORD_X)} ${num(top)}V${num(y)}" fill="none" stroke="${color}" ${CORD_LOOK}/>`

const placedFigure = ({ x, y, isSlim }: Tile, body: string): string => {
  const { figure } = looksOf(isSlim)
  return `<g transform="translate(${num(x + figure.x)},${num(y + figure.y)}) scale(${figure.scale})">${body}</g>`
}

const tileMarkup = (tile: Tile): string => {
  const { x, y, w, h, top, label, color, round = '', isTrying, isSlim } = tile
  const { word, round: small } = looksOf(isSlim)
  const roundX = isSlim ? word.x + widthOf(label, { ...word, isBold: true }) + ROUND_GAP : word.x
  const hasRound = roundX + widthOf(round, small) + END_PAD <= w
  // The cord and the figure of a tester at work move: the other drawing has them.
  return `<g class="tester-tile">${isTrying ? '' : cordOf(tile)}${rect(x, y, w, h, BOARD_COLOR.chip, ' rx="7"')}${rect(x, y, w, h, color, ` rx="7" fill-opacity=".13" stroke="${color}" stroke-width="1.700"`)}`
    + [top, y].map(end => `<circle cx="${num(x + CORD_X)}" cy="${num(end)}" r="${PIN_R}" fill="${color}"/>`).join('')
    + (isTrying ? '' : placedFigure(tile, `<use href="#${FIGURE_ID}"/>`))
    + text(x + word.x, y + word.y, label, { size: word.size, isBold: true, fill: color })
    + (hasRound ? text(x + roundX, y + (isSlim ? word.y : ROUND_Y), round, { ...small, fill: BOARD_COLOR.quiet }) : '') + '</g>'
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
