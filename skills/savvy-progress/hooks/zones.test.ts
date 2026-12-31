import { expect, test } from 'claude-code/testing'

import { blank, gridOf, zonesUnder } from './zones'
import type { Zone } from './zones'

const zone = (key: string, x: number, y: number, w: number, h: number): Zone => ({ key, opens: 'gantt', label: key, x, y, w, h })
/** Where a surface that stacks the grid's pieces puts each zone, as key: x, y, width, height. */
const placed = (zones: Zone[]): Record<string, number[]> => {
  const out: Record<string, number[]> = {}
  let y = 0
  for (const row of gridOf(zones)) {
    y += row.before
    let x = 0
    let bottom = y
    for (const { before, cells } of row.columns) {
      x += before
      let down = y
      for (const { zone, above, w, h } of cells) {
        out[zone.key] = [x, down + above, w, h]
        down += above + h
      }
      x += cells[0]?.w ?? 0
      bottom = Math.max(bottom, down)
    }
    y = bottom
  }
  return out
}

test('zones side by side share a row, in the order they stand', () => {
  const zones = [zone('b', 220, 80, 170, 94), zone('a', 24, 80, 170, 94)]
  expect(gridOf(zones)).toHaveLength(1)
  expect(placed(zones)).toEqual({ a: [24, 80, 170, 94], b: [220, 80, 170, 94] })
})

test('rows one under the other keep the space between them', () => {
  expect(placed([zone('lead', 4, 8, 332, 52), zone('a', 24, 90, 296, 94), zone('b', 24, 208, 296, 36)]))
    .toEqual({ lead: [4, 8, 332, 52], a: [24, 90, 296, 94], b: [24, 208, 296, 36] })
})

test('zones of different heights in one row each keep their own place, and the next row starts under the tallest', () => {
  expect(placed([zone('tall', 0, 10, 50, 90), zone('low', 60, 40, 50, 20), zone('under', 0, 100, 50, 10)]))
    .toEqual({ tall: [0, 10, 50, 90], low: [60, 40, 50, 20], under: [0, 100, 50, 10] })
})

test('zones that touch the edges and each other need no space', () => {
  const rows = gridOf([zone('a', 0, 0, 100, 38), zone('b', 100, 0, 100, 38), zone('c', 0, 38, 200, 38)])
  expect(rows.map(r => [r.before, r.columns.flatMap(c => c.cells.map(cell => [cell.zone.key, c.before, cell.above]))])).toEqual([[0, [['a', 0, 0], ['b', 0, 0]]], [0, [['c', 0, 0]]]])
})

test('two zones one under the other stand beside a whole one, in either order, and the next row starts under them', () => {
  const tried = [zone('chip', 24, 78, 170, 94), zone('strip', 24, 172, 170, 20)]
  const whole = zone('whole', 220, 78, 170, 94)
  const under = zone('under', 24, 210, 170, 36)
  const places = { chip: [24, 78, 170, 94], strip: [24, 172, 170, 20], whole: [220, 78, 170, 94], under: [24, 210, 170, 36] }
  expect(placed([...tried, whole, under])).toEqual(places)
  expect(placed([under, whole, ...tried.toReversed()])).toEqual(places)
  // The strip begins within the row when the whole one goes further down than its chip.
  expect(placed([zone('chip', 0, 0, 50, 36), zone('strip', 0, 36, 50, 20), zone('tall', 60, 0, 50, 50)]))
    .toEqual({ chip: [0, 0, 50, 36], strip: [0, 36, 50, 20], tall: [60, 0, 50, 50] })
})

test('with no zones there is nothing to lay', () => {
  expect(gridOf([])).toEqual([])
})

test('parts of a pixel are rounded at the edges, so that they never add up along a row', () => {
  const third = 200 / 3
  expect(placed([0, 1, 2].map(i => zone(`z${i}`, i * third, 0, third, 10.4)))).toEqual({ z0: [0, 0, 67, 10], z1: [67, 0, 66, 10], z2: [133, 0, 67, 10] })
})

test('under a box a zone keeps what shows of it from 14 pixels up, and one below it is whole', () => {
  const zones = [zone('covered', 0, 10, 50, 40), zone('sliver', 0, 60, 50, 53), zone('part', 60, 60, 50, 54), zone('below', 0, 120, 50, 10)]
  expect(zonesUnder(zones, 100)).toEqual([zone('part', 60, 100, 50, 14), zone('below', 0, 120, 50, 10)])
})

test('a blank is a transparent image of exactly its size', () => {
  expect(blank(24, 90)).toBe('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="90" viewBox="0 0 24 90"><rect width="24" height="90" fill-opacity="0"/></svg>')
})
