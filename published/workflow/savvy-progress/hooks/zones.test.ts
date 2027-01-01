import { expect, test } from 'claude-code/testing'

import { laidOut } from './drawings.fixture'
import { blank, gridOf, zonesUnder } from './zones'
import type { Zone } from './zones'

const zone = (key: string, x: number, y: number, w: number, h: number): Zone => ({ key, opens: 'gantt', label: key, x, y, w, h })

test('zones side by side share a row, in the order they stand', () => {
  const zones = [zone('b', 220, 80, 170, 94), zone('a', 24, 80, 170, 94)]
  expect(gridOf(zones)).toHaveLength(1)
  expect(laidOut(zones)).toEqual({ a: [24, 80, 170, 94], b: [220, 80, 170, 94] })
})

test('rows one under the other keep the space between them', () => {
  expect(laidOut([zone('lead', 4, 8, 332, 52), zone('a', 24, 90, 296, 94), zone('b', 24, 208, 296, 36)]))
    .toEqual({ lead: [4, 8, 332, 52], a: [24, 90, 296, 94], b: [24, 208, 296, 36] })
})

test('zones of different heights in one row each keep their own place, and the next row starts under the tallest', () => {
  expect(laidOut([zone('tall', 0, 10, 50, 90), zone('low', 60, 40, 50, 20), zone('under', 0, 100, 50, 10)]))
    .toEqual({ tall: [0, 10, 50, 90], low: [60, 40, 50, 20], under: [0, 100, 50, 10] })
})

test('zones that touch the edges and each other need no space', () => {
  const rows = gridOf([zone('a', 0, 0, 100, 38), zone('b', 100, 0, 100, 38), zone('c', 0, 38, 200, 38)])
  expect(rows.map(r => [r.before, r.cells.map(c => [c.zone.key, c.before, c.above])])).toEqual([[0, [['a', 0, 0], ['b', 0, 0]]], [0, [['c', 0, 0]]]])
})

test('a zone that hangs from another starts a row of its own, beside nothing, and a whole neighbour keeps its place', () => {
  const zones = [zone('chip', 24, 78, 170, 94), zone('tile', 60, 172, 134, 68), zone('whole', 220, 78, 170, 94), zone('under', 24, 270, 170, 36)]
  const places = { chip: [24, 78, 170, 94], tile: [60, 172, 134, 68], whole: [220, 78, 170, 94], under: [24, 270, 170, 36] }
  expect(laidOut(zones)).toEqual(places)
  expect(laidOut(zones.toReversed())).toEqual(places)
})

test('with no zones there is nothing to lay', () => {
  expect(gridOf([])).toEqual([])
})

test('parts of a pixel are rounded at the edges, so that they never add up along a row', () => {
  const third = 200 / 3
  expect(laidOut([0, 1, 2].map(i => zone(`z${i}`, i * third, 0, third, 10.4)))).toEqual({ z0: [0, 0, 67, 10], z1: [67, 0, 66, 10], z2: [133, 0, 67, 10] })
})

test('under a box a zone keeps what shows of it from 14 pixels up, and one below it is whole', () => {
  const zones = [zone('covered', 0, 10, 50, 40), zone('sliver', 0, 60, 50, 53), zone('part', 60, 60, 50, 54), zone('below', 0, 120, 50, 10)]
  expect(zonesUnder(zones, 100)).toEqual([zone('part', 60, 100, 50, 14), zone('below', 0, 120, 50, 10)])
})

test('a blank is a transparent image of exactly its size', () => {
  expect(blank(24, 90)).toBe('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="90" viewBox="0 0 24 90"><rect width="24" height="90" fill-opacity="0"/></svg>')
})
