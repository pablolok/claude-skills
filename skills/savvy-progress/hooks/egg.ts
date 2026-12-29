// The shell a new worker arrives in: it rolls to the chip, rocks while a crack grows, then opens on the figure. Pure
// drawing pieces, in the shell's own pixels around its middle; the circuit places them and says when they start.
import { INK } from './sprite'

/** An egg, or the ball of a Christmas tree. */
export type Shell = 'egg' | 'ball'

/** The width of a shell in its own pixels. */
export const SHELL_W = 16

// Since it left the orchestrator: when it stops rolling, when the crack is whole, when the figure stands at its chip.
export const ROLL_SECONDS = 1.6
const CRACK_SECONDS = 2.2
export const HATCH_SECONDS = 2.8

const CAP = '#E9BE4B'

// `half` is half the width of each row, from the row `top` down; `spots` and `cap` are x, y, width and height.
type Pixels = readonly [number, number, number, number]
type Shape = { top: number; half: readonly number[]; spots: readonly Pixels[]; cap: readonly Pixels[] }

const SHAPES: Record<Shell, Shape> = {
  egg: { top: -10, half: [2, 4, 5, 6, 6, 7, 7, 8, 8, 8, 8, 8, 8, 8, 8, 7, 7, 6, 5, 3], spots: [[-4, -7, 3, 1], [-5, -6, 3, 3], [-5, -3, 2, 1], [3, 3, 2, 2], [-4, 5, 2, 1]], cap: [] },
  ball: { top: -8, half: [3, 5, 6, 7, 7, 8, 8, 8, 8, 8, 8, 7, 7, 6, 5, 3], spots: [[-4, -5, 3, 1], [-5, -4, 3, 2], [-6, -2, 2, 2]], cap: [[-3, -10, 6, 2], [-1, -13, 2, 1], [-2, -12, 1, 2], [1, -12, 1, 2]] },
}

// The crack: the row where the lower half starts, column by column.
const STEPS = [-1, 0, 1, 0] as const
const cutAt = (x: number): number => STEPS[(x + SHELL_W / 2) % STEPS.length] ?? 0

type Part = 'top' | 'low'

const halfOf = (shell: Shell, part: Part, color: string, light: string): string => {
  const { top, half, spots, cap } = SHAPES[shell]
  const isInside = (x: number, y: number): boolean => x >= -(half[y - top] ?? 0) && x < (half[y - top] ?? 0)
  const isSpot = (x: number, y: number): boolean => spots.some(([sx, sy, w, h]) => x >= sx && x < sx + w && y >= sy && y < sy + h)
  const paintOf = (x: number, y: number): string =>
    !(isInside(x - 1, y) && isInside(x + 1, y) && isInside(x, y - 1) && isInside(x, y + 1)) ? INK : isSpot(x, y) ? light : color
  // The lower half goes on for a row under the upper one: as they turn, no seam shows before the crack.
  const isOf = (x: number, y: number): boolean => (part === 'top' ? y < cutAt(x) : y >= cutAt(x) - 1)
  const paths = new Map<string, string>([[INK, ''], [color, ''], [light, '']])
  for (let y = top; y < top + half.length; y++) {
    const paints = Array.from({ length: SHELL_W }, (_, i) => i - SHELL_W / 2).map(x => (isInside(x, y) && isOf(x, y) ? paintOf(x, y) : ''))
    // Side by side, pixels of one paint are one strip.
    for (let i = 0, w = 1; i < SHELL_W; i += w) {
      const paint = paints[i] ?? ''
      for (w = 1; i + w < SHELL_W && paints[i + w] === paint; w++);
      if (paint) paths.set(paint, `${paths.get(paint)}M${i - SHELL_W / 2} ${y}h${w}v1h-${w}z`)
    }
  }
  if (part === 'top' && cap.length) paths.set(CAP, cap.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h-${w}z`).join(''))
  return [...paths].filter(([, d]) => d).map(([paint, d]) => `<path d="${d}" fill="${paint}"/>`).join('')
}

const CRACK = `M${-SHELL_W / 2} ${cutAt(-SHELL_W / 2)}` + Array.from({ length: SHELL_W }, (_, i) => i - SHELL_W / 2)
  .map(x => `V${cutAt(x)}H${x + 1}`).join('')

const idOf = (shell: Shell, part: Part, color: string): string => `sv-${shell}-${part}-${color.slice(1)}`

/** The two halves of a shell, to define once per drawing: id and markup. */
export const shellHalves = (shell: Shell, color: string, light: string): [string, string][] =>
  (['top', 'low'] as const).map(part => {
    const id = idOf(shell, part, color)
    return [id, `<g id="${id}" shape-rendering="crispEdges">${halfOf(shell, part, color, light)}</g>`]
  })

/** A shell around the origin, from its first turn to its opening: what holds it gives `shellTiming`. */
export const shellMarkup = (shell: Shell, color: string, scale: number): string => {
  const half = (part: Part, more = ''): string => `<g class="sv-${part}"><use href="#${idOf(shell, part, color)}"/>${more}</g>`
  const crack = `<path class="sv-crack" d="${CRACK}" pathLength="1" fill="none" stroke="${INK}"/>`
  return `<g transform="scale(${scale})"><g class="sv-roll"><g class="sv-rock">${half('low')}${half('top', crack)}</g></g></g>`
}

/** The properties a shell and its figure read: when they started, and the turns that `length` of way takes. */
export const shellTiming = (delay: string, length: number, scale: number): string =>
  `--sv-d:${delay};--sv-n:-${Math.max(1, Math.round(length / (Math.PI * SHELL_W * scale)))}turn`

// The roll slows down evenly to a stop, over the whole way and not at each corner: by the time `t` (0 to 1) it has
// gone 1 - (1 - t)². A stretch of that curve is itself a parabola, which a cubic Bézier draws exactly.
/** When the roll has gone the share `way` of its length, 0 to 1. */
export const rollTimeAt = (way: number): number => 1 - Math.sqrt(1 - Math.min(1, way))
/** The pace of the roll between two of its times. */
export const rollEasing = (from: number, to: number): string => {
  const start = (2 * (1 - from)) / (3 * (2 - from - to))
  return `cubic-bezier(.3333,${start.toFixed(4)},.6667,${(start + 1 / 3).toFixed(4)})`
}

const at = (seconds: number): string => `${((100 * seconds) / HATCH_SECONDS).toFixed(3)}%`
const ROLLED = at(ROLL_SECONDS)
const CRACKED = at(CRACK_SECONDS)
const rocking = [-9, 8, -11, 10].map((angle, i) => `${at(ROLL_SECONDS + ((CRACK_SECONDS - ROLL_SECONDS) * (i + 1)) / 5)}{transform:rotate(${angle}deg)}`).join('')
const opening = (share: number): string => at(CRACK_SECONDS + (HATCH_SECONDS - CRACK_SECONDS) * share)

const plays = (name: string, pace: string): string => `.sv-${name}{animation:sv-${name} ${HATCH_SECONDS}s ${pace} var(--sv-d) both}`

export const SHELL_CSS = plays('roll', 'linear') + plays('rock', 'ease-in-out') + plays('crack', 'linear') + plays('top', 'ease-out') + plays('low', 'ease-out') + plays('born', 'ease-out')
  + `.sv-rock{transform-origin:0 10px}.sv-top{transform-origin:0 -5px}.sv-low{transform-origin:0 5px}.sv-crack{stroke-dasharray:1 2}`
  + `@keyframes sv-roll{0%{transform:rotate(var(--sv-n));animation-timing-function:${rollEasing(0, 1)}}${ROLLED},100%{transform:rotate(0turn)}}`
  + `@keyframes sv-rock{0%,${ROLLED},${CRACKED},100%{transform:rotate(0deg)}${rocking}}`
  + `@keyframes sv-crack{0%,${ROLLED}{stroke-dashoffset:1.1}${CRACKED},100%{stroke-dashoffset:0}}`
  + `@keyframes sv-top{0%,${CRACKED}{transform:translate(0px,0px) rotate(0deg);opacity:1}${opening(.4)}{transform:translate(-7px,-5px) rotate(-40deg);opacity:1}100%{transform:translate(-14px,9px) rotate(-110deg);opacity:0}}`
  + `@keyframes sv-low{0%,${CRACKED}{transform:translate(0px,0px) rotate(0deg);opacity:1}${opening(.4)}{transform:translate(5px,1px) rotate(25deg);opacity:1}100%{transform:translate(12px,4px) rotate(70deg);opacity:0}}`
  + `@keyframes sv-born{0%,${CRACKED}{transform:translate(0px,0px) scale(.4);opacity:0}${opening(.1)}{opacity:1}${opening(.5)}{transform:translate(0px,-5px) scale(1.06);opacity:1}${opening(.8)}{transform:translate(0px,1px) scale(1)}100%{transform:translate(0px,0px) scale(1);opacity:1}}`

/** With reduced motion there is no shell, and the figure is at its chip. */
export const SHELL_STILL_CSS = '.sv-shell{display:none}.sv-born{animation:none!important}'
