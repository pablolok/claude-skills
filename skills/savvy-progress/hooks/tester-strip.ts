// The strip along the lower edge of a chip whose task has a tester: the tester's figure, what came of its try, the round.
import { BOARD_COLOR, num, text, widthOf } from './sketch'

/** What a strip says, already in words. `worker` is the tester whose card it opens, when that one has a row. */
export type StripTag = { worker?: string; label: string; color: string; round?: string; isTrying?: true }
export type Strip = StripTag & { x: number; y: number; w: number; h: number }

export const STRIP_H = 20
/** The board's one drawing of the tester's figure, which every strip uses. */
export const STRIP_FIGURE_ID = 'sv-strip-figure'

// The border of the chip stands half inside it.
const EDGE = 1
const CORNER = 5
const FIGURE = { x: 4, y: -1.5, scale: .7 }
/** The middle of the figure, in its own pixels. */
const FIGURE_MIDDLE = { x: 16, y: 15.5 }
const WORD_X = 31
const WORD_GAP = 8
const END_PAD = 6
const BASELINE = 14
const WORD = { size: 10.5, isBold: true }
const ROUND = { size: 10.5, fill: BOARD_COLOR.quiet }

/** Where the letters between a worker and its tester start and end. */
export const stripFigureAt = ({ x, y }: Pick<Strip, 'x' | 'y'>): readonly [number, number] =>
  [x + FIGURE.x + FIGURE_MIDDLE.x * FIGURE.scale, y + FIGURE.y + FIGURE_MIDDLE.y * FIGURE.scale]

const lineAt = (y: number, w: number): string => `M${EDGE} ${num(y)}H${num(w - EDGE)}`

/** The strip within its chip: `y` is how far down the chip it starts. */
export const stripMarkup = ({ label, color, round, w, h }: Strip, y: number): string => {
  const [right, bottom] = [w - EDGE, y + h - EDGE]
  const roundX = WORD_X + widthOf(label, WORD) + WORD_GAP
  return `<g class="tester-strip"><path d="M${EDGE} ${num(y)}H${num(right)}V${num(bottom - CORNER)}a${CORNER} ${CORNER} 0 0 1-${CORNER} ${CORNER}H${EDGE + CORNER}a${CORNER} ${CORNER} 0 0 1-${CORNER}-${CORNER}z" fill="${color}" fill-opacity=".13"/>`
    + `<path d="${lineAt(y, w)}" stroke="${color}"/>`
    + `<use href="#${STRIP_FIGURE_ID}" transform="translate(${FIGURE.x},${num(y + FIGURE.y)}) scale(${FIGURE.scale})"/>`
    + text(WORD_X, y + BASELINE, label, { ...WORD, fill: color })
    + (round && roundX + widthOf(round, ROUND) + END_PAD <= w ? text(roundX, y + BASELINE, round, ROUND) : '') + '</g>'
}

/** Over the line of a strip whose tester is at work, in the drawing that moves. */
export const stripPulse = ({ x, y, w, color }: Strip): string =>
  `<path class="sv-trying" transform="translate(${num(x)},${num(y)})" d="${lineAt(0, w)}" stroke="${color}" stroke-width="3"/>`
export const STRIP_PULSE_CSS = '.sv-trying{animation:sv-trying 1.8s ease-in-out infinite}@keyframes sv-trying{0%,to{opacity:0}50%{opacity:1}}'
export const STRIP_PULSE_STILL_CSS = '.sv-trying{animation:none;opacity:0}'
