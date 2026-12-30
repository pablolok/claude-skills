import { BOARD_COLOR, num, rect, text, widthOf } from './sketch'
import { TESTER_FIGURE } from './sprite'

type Area = { x: number; y: number; w: number; h: number }
type ChipEdge = Area & { isSlim: boolean }
type Point = readonly [number, number]
type Wire = { points: readonly Point[]; halo: number; isBus?: true }
type Tag = { worker?: string; label: string; color: string }
export type Dock = Area & Tag & { hasLabel: boolean; chipBottom: number }

const BORDER = 1.5
const CLEARANCE = 1
const OVERHANG = 14
const MAX_OVERHANG = 20
const LABEL_X = 28
const LABEL_END_PAD = 5
const LABEL_LOOK = { size: 10.5, isBold: true }
const LABEL_MIN_W = 86
const LABEL_H = 23
const SHORT_LABEL_H = 16
const TIGHT_LABEL_H = 15
const FIGURE_W = 23
const FIGURE_H = 12
const LOW_FIGURE_H = 9

const overlaps = (a: Area, b: Area): boolean =>
  a.x - CLEARANCE < b.x + b.w && a.x + a.w + CLEARANCE > b.x &&
  a.y - CLEARANCE < b.y + b.h && a.y + a.h + CLEARANCE > b.y

const around = ([x, y]: Point, [u, v]: Point, edge: number): Area =>
  ({ x: Math.min(x, u) - edge, y: Math.min(y, v) - edge, w: Math.abs(x - u) + 2 * edge, h: Math.abs(y - v) + 2 * edge })

/** Leave room for both the stroke (including the halo) and the round pin at either end. */
const wireAreas = ({ points, halo, isBus }: Wire): Area[] => {
  const radius = isBus ? .75 : Math.max(halo / 2, 1.75)
  return points.flatMap((p, i) => {
    const q = points[i + 1]
    return [...(q ? [around(p, q, radius)] : []), ...(!isBus && (i === 0 || !q) ? [around(p, p, 3.5)] : [])]
  })
}

const dockOf = (tag: Tag, box: ChipEdge, W: number, bottom: number, occupied: readonly Area[]): Dock | undefined => {
  const chipBottom = box.y + box.h
  const labelW = Math.max(LABEL_MIN_W, Math.ceil(LABEL_X + widthOf(tag.label, LABEL_LOOK) + LABEL_END_PAD))
  const variants = [
    { w: labelW, h: LABEL_H, overlap: box.isSlim ? 2 : 5, hasLabel: true },
    { w: labelW, h: SHORT_LABEL_H, overlap: box.isSlim ? 2 : 5, hasLabel: true },
    ...(!box.isSlim ? [{ w: labelW, h: TIGHT_LABEL_H, overlap: 7, hasLabel: true }] : []),
    { w: FIGURE_W, h: FIGURE_H, overlap: box.isSlim ? 2 : 5, hasLabel: false },
    { w: FIGURE_W, h: box.isSlim ? LOW_FIGURE_H : FIGURE_H, overlap: box.isSlim ? 4 : 7, hasLabel: false },
  ]
  for (const { w, h, overlap, hasLabel } of variants) {
    // The title and model stay above this overlap, even in a slim chip.
    const y = chipBottom - overlap
    if (y + h + CLEARANCE > bottom) continue
    const edge = box.x + box.w
    const ideal = Math.min(edge + OVERHANG, W - CLEARANCE) - w
    const left = box.x + box.w * (hasLabel ? 1 / 3 : .58)
    const first = Math.max(ideal, left)
    const last = Math.min(edge + MAX_OVERHANG, W - CLEARANCE) - w
    const fits = (x: number): Dock | undefined => {
      const dock = { ...tag, x, y, w, h, hasLabel, chipBottom }
      return occupied.some(area => overlaps(dock, area)) ? undefined : dock
    }
    for (let x = first; x <= last; x++) {
      const dock = fits(x)
      if (dock) return dock
    }
    for (let x = ideal - 1; x >= left; x--) {
      const dock = fits(x)
      if (dock) return dock
    }
  }
  return undefined
}

export const docksOf = (tags: readonly (readonly [string, Tag])[], boxes: ReadonlyMap<string, ChipEdge>, W: number,
  bottom: number, wires: readonly Wire[], bands: readonly Area[]): Map<string, Dock> => {
  const docks = new Map<string, Dock>()
  if (!tags.length) return docks
  const traces = wires.flatMap(wireAreas)
  for (const [id, tag] of tags) {
    const box = boxes.get(id)
    if (!box) continue
    const others = [...boxes].flatMap(([other, area]) => other === id ? [] : [area])
    const dock = dockOf(tag, box, W, bottom, [...others, ...traces, ...bands, ...docks.values()])
    if (dock) docks.set(id, dock)
  }
  return docks
}

export const dockMarkup = ({ x, y, w, h, label, color, hasLabel }: Dock, figure: (name: string, walking: boolean) => string): string => {
  const scale = h === LABEL_H ? .74 : h === SHORT_LABEL_H ? .58 : h === TIGHT_LABEL_H ? .55 : h === FIGURE_H ? .46 : .34
  const figureX = hasLabel ? 2 : (w - 34 * scale) / 2
  const figureY = (h - 31 * scale) / 2
  return `<g class="tester-dock" transform="translate(${num(x)},${num(y)})">`
    + rect(0, 0, w, h, BOARD_COLOR.chip, ` rx="6" stroke="${color}" stroke-width="${BORDER}"`)
    + `<g transform="translate(${num(figureX)},${num(figureY)}) scale(${scale})">${figure(TESTER_FIGURE, false)}</g>`
    + (hasLabel ? text(LABEL_X, h / 2 + 4, label, { ...LABEL_LOOK, fill: color }) : '') + '</g>'
}
