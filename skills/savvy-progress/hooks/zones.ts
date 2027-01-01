// The parts of a drawing that open something when pressed, and the grid that lays a button over each. A cell of the
// desktop app has no known size in pixels, so no button can be placed by its offsets: images of an exact size, one
// after the other, take each button to its place.

import type { CardRun, PhasePress } from '../types'

/** What a press does: it opens the plan over time, or a worker's card, or from a card the pictures of what was decided of its
 * task, or it opens or closes a line of the flow or the popup of a phase. */
export type ZonePress = { opens: 'gantt' } | CardRun & { opens: 'worker' } | { opens: 'pictures' } | { opens: 'line'; line: string; isOpen: boolean }
  | { opens: 'phase'; press: PhasePress; isOpen: boolean }

/** `key` is the zone's own address: two zones can open the same worker. */
export type Zone = ZonePress & { key: string; label: string; x: number; y: number; w: number; h: number }

/** What the button of the Gantt is called; the word is the same in every language. */
export const GANTT_LABEL = 'Gantt'

/** `before` is the space on its left, `above` the one over it in its row. */
export type GridCell = { before: number; above: number; w: number; h: number; zone: Zone }
/** `before` is the space between it and the row over it. */
export type GridRow = { before: number; cells: GridCell[] }

type Placed = { zone: Zone; x: number; y: number; right: number; bottom: number }

/** The zones as rows of cells, in whole pixels. Zones that share some height make one row; no two may overlap. */
export const gridOf = (zones: readonly Zone[]): GridRow[] => {
  // The edges are rounded, not the sizes, which would add up.
  const placed = zones.map((zone): Placed => ({ zone, x: Math.round(zone.x), y: Math.round(zone.y), right: Math.round(zone.x + zone.w), bottom: Math.round(zone.y + zone.h) }))
    .sort((a, b) => a.y - b.y)
  const rows: { top: number; bottom: number; zones: Placed[] }[] = []
  for (const p of placed) {
    const row = rows.at(-1)
    if (row && p.y < row.bottom) {
      row.zones.push(p)
      row.bottom = Math.max(row.bottom, p.bottom)
    } else rows.push({ top: p.y, bottom: p.bottom, zones: [p] })
  }
  return rows.map(({ top, zones: own }, i) => {
    const across = own.sort((a, b) => a.x - b.x)
    return { before: top - (rows[i - 1]?.bottom ?? 0),
      cells: across.map(({ zone, x, y, right, bottom }, k) => ({ zone, before: x - (across[k - 1]?.right ?? 0), above: y - top, w: right - x, h: bottom - y })) }
  })
}

// Less than this of a zone is too little to press.
const LEAST_H = 14

/** The zones under a box that covers them down to `bottom`: a partly covered one keeps what shows of it. */
export const zonesUnder = (zones: readonly Zone[], bottom: number): Zone[] => zones.flatMap(zone => {
  if (zone.y >= bottom) return [zone]
  const h = zone.y + zone.h - bottom
  return h >= LEAST_H ? [{ ...zone, y: bottom, h }] : []
})

/** A transparent image `w` by `h` pixels: the space between the zones, and what a zone's button holds. */
export const blank = (w: number, h: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill-opacity="0"/></svg>`
