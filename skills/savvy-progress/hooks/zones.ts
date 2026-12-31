// The parts of a drawing that open something when pressed, and the grid that lays a button over each. A cell of the
// desktop app has no known size in pixels, so no button can be placed by its offsets: images of an exact size, one
// after the other, take each button to its place.

import type { CardRun, PhasePress } from '../types'

/** What a press does: it opens the plan over time, or a worker's card, or it opens or closes a line of the flow or the popup of a phase. */
export type ZonePress = { opens: 'gantt' } | CardRun & { opens: 'worker' } | { opens: 'line'; line: string; isOpen: boolean }
  | { opens: 'phase'; press: PhasePress; isOpen: boolean }

/** `key` is the zone's own address: two zones can open the same worker. */
export type Zone = ZonePress & { key: string; label: string; x: number; y: number; w: number; h: number }

/** What the button of the Gantt is called; the word is the same in every language. */
export const GANTT_LABEL = 'Gantt'

/** `above` is the space over it in its column. */
export type GridCell = { above: number; w: number; h: number; zone: Zone }
/** Zones of one width, one under the other. `before` is the space on its left. */
export type GridColumn = { before: number; cells: GridCell[] }
/** `before` is the space between it and the row over it. */
export type GridRow = { before: number; columns: GridColumn[] }

type Placed = { zone: Zone; x: number; y: number; right: number; bottom: number }

/** The zones as rows of columns, in whole pixels. Zones that share some height make one row, and those of a row between the
 * same two edges one column: a chip in two parts beside a whole one. No two may overlap. */
export const gridOf = (zones: readonly Zone[]): GridRow[] => {
  // The edges are rounded, not the sizes, which would add up.
  const placed = zones.map((zone): Placed => ({ zone, x: Math.round(zone.x), y: Math.round(zone.y), right: Math.round(zone.x + zone.w), bottom: Math.round(zone.y + zone.h) }))
    .sort((a, b) => a.y - b.y)
  const rows: { top: number; bottom: number; columns: Placed[][] }[] = []
  for (const p of placed) {
    const row = rows.at(-1)
    if (row && p.y < row.bottom) {
      const column = row.columns.find(([first]) => first?.x === p.x && first.right === p.right)
      if (column) column.push(p)
      else row.columns.push([p])
      row.bottom = Math.max(row.bottom, p.bottom)
    } else rows.push({ top: p.y, bottom: p.bottom, columns: [[p]] })
  }
  return rows.map(({ top, columns }, i) => {
    let left = 0
    return { before: top - (rows[i - 1]?.bottom ?? 0),
      columns: columns.sort(([a], [b]) => (a?.x ?? 0) - (b?.x ?? 0)).map(column => {
        const before = (column[0]?.x ?? 0) - left
        left = column[0]?.right ?? left
        return { before, cells: column.map(({ zone, x, y, right, bottom }, k) => ({ zone, above: y - (column[k - 1]?.bottom ?? top), w: right - x, h: bottom - y })) }
      }) }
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
