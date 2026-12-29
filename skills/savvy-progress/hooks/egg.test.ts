import { expect, test } from 'claude-code/testing'

import { HATCH_SECONDS, rollEasing, rollTimeAt, SHELL_CSS, SHELL_W, shellHalves, shellMarkup, shellTiming } from './egg'
import type { Shell } from './egg'

const [TIER, LIGHT] = ['#BA7517', '#d6ac74']
const SHELLS: Shell[] = ['egg', 'ball']

// Every pixel a half paints, with its color.
const pixelsOf = (markup: string) => [...markup.matchAll(/<path d="([^"]*)" fill="([^"]*)"/g)].flatMap(([, d = '', fill]) =>
  [...d.matchAll(/M(-?\d+) (-?\d+)h(\d+)v(\d+)/g)].flatMap(([, x, y, w, h]) =>
    Array.from({ length: Number(w) * Number(h) }, (_, i) => ({ at: `${Number(x) + i % Number(w)},${Number(y) + Math.floor(i / Number(w))}`, fill }))))

for (const shell of SHELLS) test(`the halves of the ${shell} close with no seam, the tier's color with a lighter spot in a dark outline`, () => {
  const halves = shellHalves(shell, TIER, LIGHT).map(([, markup]) => pixelsOf(markup))
  const all = halves.flat()
  expect(halves.map(h => h.length > 80)).toEqual([true, true])
  // The lower half goes on for one row under the upper one, in the same colors.
  const under = halves[1]!.filter(p => halves[0]!.some(q => q.at === p.at))
  expect(under).toHaveLength(SHELL_W)
  expect(under.every(p => halves[0]!.some(q => q.at === p.at && q.fill === p.fill))).toBe(true)
  const count = (fill: string) => all.filter(p => p.fill === fill).length
  expect(count(TIER)).toBeGreaterThan(count(LIGHT))
  expect(count(LIGHT)).toBeGreaterThan(5)
  expect(count('#1F1E1D')).toBeGreaterThan(30)
  expect(Math.max(...all.map(p => Math.abs(Number(p.at.split(',')[0]) + .5)))).toBeLessThan(SHELL_W / 2)
})

test('only the tree ball has a cap and a ring', () => {
  const [egg, ball] = SHELLS.map(shell => shellHalves(shell, TIER, LIGHT).map(([, markup]) => markup).join(''))
  expect(egg).not.toContain('#E9BE4B')
  expect(ball).toContain('#E9BE4B')
})

test('what a shell uses is what its halves define', () => {
  for (const shell of SHELLS) {
    const used = [...shellMarkup(shell, TIER, 1.2).matchAll(/href="#([^"]+)"/g)].map(([, id]) => id)
    expect(used.sort()).toEqual(shellHalves(shell, TIER, LIGHT).map(([id]) => id).sort())
  }
})

test('the roll covers three quarters of its way in half of its time', () => {
  expect([rollTimeAt(0), rollTimeAt(.75), rollTimeAt(1)]).toEqual([0, .5, 1])
  expect(rollEasing(0, 1)).toBe('cubic-bezier(.3333,0.6667,.6667,1.0000)')
})

test('a shell turns at least once, more on a longer way', () => {
  expect(shellTiming('0s', 5, 1)).toBe('--sv-d:0s;--sv-n:-1turn')
  // Four turns of a shell 16 wide: 4 · 16π ≈ 201.
  expect(shellTiming('-0.5s', 201, 1)).toBe('--sv-d:-0.5s;--sv-n:-4turn')
})

test('every class of a shell has its keyframes, and each plays over the whole hatching', () => {
  const played = [...SHELL_CSS.matchAll(/\.(sv-\w+)\{animation:(sv-\w+) ([\d.]+)s/g)]
  expect(played.map(([, cls]) => cls)).toEqual(['sv-roll', 'sv-rock', 'sv-crack', 'sv-top', 'sv-low', 'sv-born'])
  for (const [, cls, name, seconds] of played) {
    expect(name).toBe(cls)
    expect(Number(seconds)).toBe(HATCH_SECONDS)
    expect(SHELL_CSS).toContain(`@keyframes ${name}{`)
  }
})
