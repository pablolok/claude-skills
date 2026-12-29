import { expect, test } from 'claude-code/testing'

import { coversMarkup, cut, entranceOf, joinPixels, lasted, rect, shownAt, text, widthOf, wrapped } from './sketch'

const MIN = 60_000
const T = 1_800_000_000_000

test('the time shown moves by the minute, and by five once the first event is an hour old', () => {
  expect([0, 59_999, 60_000].map(ms => shownAt(T + ms, [T - 5 * MIN]) - T)).toEqual([0, 0, MIN])
  expect([4 * MIN, 5 * MIN].map(ms => shownAt(T + ms, [T - 60 * MIN]) - T)).toEqual([0, 5 * MIN])
})

test('what happened since the last minute moves the time shown, what is still to come does not', () => {
  expect(shownAt(T + 30_000, [T - MIN, T + 20_000, T + 40_000])).toBe(T + 20_000)
  expect(shownAt(T + 30_000, [])).toBe(T)
})

test('a time is written in minutes, then in hours', () => {
  expect([-5, 59_999, MIN, 59.9 * MIN, 60 * MIN, 125 * MIN].map(lasted)).toEqual(['< 1 min', '< 1 min', '1 min', '59 min', '1 h', '2 h 5 min'])
})

test('a piece comes in once: put on the screen later it goes on from there, after two seconds it has no class at all', () => {
  expect(entranceOf(0).attrs('a', .5)).toBe(' class="a" style="animation-delay:0.5s"')
  expect(entranceOf(1000).attrs('a', .5)).toBe(' class="a" style="animation-delay:-0.5s"')
  expect(entranceOf(2000)).toMatchObject({ isOn: false })
  expect(entranceOf(2000).attrs('a', .5)).toBe('')
  expect(entranceOf(0).attrs('a', 9)).toContain('delay:1.4s')
})

test('a cover is not there at rest, and is gone with the entrance', () => {
  const covers = [{ x: 1, y: 2, w: 3, h: 4, fill: '#000', delay: .5, isWipe: true }, { x: 5, y: 6, w: 7, h: 8, fill: '#000', delay: 0 }]
  const drawn = coversMarkup(covers, entranceOf(0), 'x-')
  expect(drawn).toContain('.x-wipe{transform:scaleX(0);')
  expect(drawn).toContain('.x-veil{opacity:0;')
  expect(drawn.match(/<rect /g)).toHaveLength(2)
  expect(coversMarkup(covers, entranceOf(2000), 'x-')).toBe('')
})

test('text is broken at spaces, a word too long for a line inside it, and the last line is cut', () => {
  const lines = wrapped('Move the orders to the new model of the warehouse', 90, 2)
  expect(lines).toHaveLength(2)
  expect(lines[0]).toBe('Move the orders')
  expect(lines[1]!.endsWith('…')).toBe(true)
  const word = wrapped('W'.repeat(30), 60, 9)
  expect(word.join('')).toBe('W'.repeat(30))
  expect(word.every(l => widthOf(l) <= 60)).toBe(true)
  expect(wrapped('  ', 60, 2)).toEqual([])
})

test('a text with no room for even its ellipsis is left out', () => {
  expect(cut('Orders', 3)).toBe('')
  expect(text(0, 0, cut('Orders', 3))).toBe('')
})

test('what comes from outside is escaped, in a text and in an attribute', () => {
  expect(text(0, 0, '<b>&"')).toContain('>&lt;b&gt;&amp;&quot;<')
  expect(rect(0, 0, 1, 1, '"><script>')).not.toContain('<script>')
})

test('neighbour pixels of one paint become one path, and a pixel of another paint keeps its place', () => {
  const pixel = (x: number, fill: string) => `<rect x="${x}" y="0" width="1" height="1" fill="${fill}"/>`
  expect(joinPixels(pixel(0, '#fff') + pixel(1, '#fff') + pixel(1, '#000') + pixel(2, '#fff')))
    .toBe('<path d="M0 0h2v1h-2z" fill="#fff"/><path d="M1 0h1v1h-1z" fill="#000"/><path d="M2 0h1v1h-1z" fill="#fff"/>')
})
