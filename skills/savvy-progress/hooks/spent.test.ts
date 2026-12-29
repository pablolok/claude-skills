import { expect, test } from 'claude-code/testing'

import { followed, formatSpent, settled, spentFrom, spentLine, spentSince } from './spent'
import type { EntryReading } from './spent'
import type { EntryWork } from '../types'

const MIN = 60_000
const reading = (at: number, over: Partial<EntryReading> = {}): EntryReading => ({ at, claudeUsd: 0, codexUsd: {}, runs: [], ...over })
const work = (over: Partial<EntryWork> = {}): EntryWork => ({ id: 'BKLG-012', project: '/p', before: { ms: 0, usd: 0 }, added: { ms: 0, usd: 0 },
  since: { at: 10 * MIN, claudeUsd: 1, codexUsd: {} }, ...over })

test('workers that overlap count once, and the time between two does not count', () => {
  const runs = [{ startedAt: 10 * MIN, endedAt: 20 * MIN }, { startedAt: 15 * MIN, endedAt: 25 * MIN }, { startedAt: 16 * MIN, endedAt: 17 * MIN }, { startedAt: 40 * MIN, endedAt: 45 * MIN }]
  expect(spentSince(work().since, reading(60 * MIN, { runs })).ms).toBe(20 * MIN)
})

test('a run counts from the point, and one still going up to now', () => {
  expect(spentSince(work().since, reading(30 * MIN, { runs: [{ startedAt: 0, endedAt: 12 * MIN }] })).ms).toBe(2 * MIN)
  expect(spentSince(work().since, reading(30 * MIN, { runs: [{ startedAt: 28 * MIN }] })).ms).toBe(2 * MIN)
  expect(spentSince(work().since, reading(30 * MIN, { runs: [{ startedAt: 0, endedAt: 9 * MIN }] })).ms).toBe(0)
})

test('the cost is what Claude and each Codex session added', () => {
  const since = { at: 0, claudeUsd: 1, codexUsd: { old: 5 } }
  expect(spentSince(since, reading(0, { claudeUsd: 3, codexUsd: { old: 5.5, fresh: 0.25 } })).usd).toBe(2.75)
})

test('a Codex session whose reading is missing for a moment takes nothing away, and is not counted twice after it', () => {
  const before = work({ since: { at: 0, claudeUsd: 0, codexUsd: { old: 5 } } })
  const gap = settled(before, reading(1))
  expect(gap.added.usd).toBe(0)
  expect(settled(gap, reading(2, { codexUsd: { old: 6 } })).added.usd).toBe(1)
})

test('settling twice adds each stretch once', () => {
  const runs = [{ startedAt: 10 * MIN }]
  const first = settled(work(), reading(20 * MIN, { claudeUsd: 2, runs }))
  expect(first.added).toEqual({ ms: 10 * MIN, usd: 1 })
  expect(settled(first, reading(25 * MIN, { claudeUsd: 4, runs })).added).toEqual({ ms: 15 * MIN, usd: 3 })
})

const HERE = { id: 'BKLG-012', project: '/p' }
const OTHER = { id: 'BKLG-013', project: '/p' }
const KNOWN = { ms: 60 * MIN, usd: 10 }
const call = { isNew: false, isFinished: false }

test('an entry left and taken up again goes on from what it had, without the time it was left', () => {
  const runs = [{ startedAt: 0 }]
  const first = followed(null, { ...call, entry: HERE, before: KNOWN }, reading(0))
  const away = followed(first.log, { ...call, entry: OTHER, before: { ms: 0, usd: 0 } }, reading(10 * MIN, { claudeUsd: 1, runs }))
  expect(away.lines).toEqual(['spent: BKLG-012 "1 h 10 min · $11"'])
  const back = followed(away.log, { ...call, entry: HERE }, reading(30 * MIN, { claudeUsd: 5, runs }))
  expect(back.lines).toEqual(['spent: BKLG-013 "20 min · $4.00"'])
  expect(followed(back.log, { ...call, isFinished: true }, reading(35 * MIN, { claudeUsd: 6, runs })))
    .toEqual({ log: null, lines: ['spent: BKLG-012 "1 h 15 min · $12"'], display: { cost: '$12' } })
})

test('a root in another case is the same project', () => {
  const { log } = followed(null, { ...call, entry: { id: 'BKLG-012', project: 'F:/Work' }, before: KNOWN }, reading(0))
  expect(followed(log, { ...call, entry: { id: 'BKLG-012', project: 'f:/work' } }, reading(MIN, { claudeUsd: 1 }))).toEqual({ log, lines: [], display: { cost: '$11' } })
})

test('the line adds what was spent before', () => {
  expect(spentLine(work({ before: { ms: 330 * MIN, usd: 145 }, added: { ms: 10 * MIN, usd: 3 } }))).toBe('spent: BKLG-012 "5 h 40 min · $148"')
})

test('there is no line when nothing was added', () => {
  expect(spentLine(work({ before: { ms: 330 * MIN, usd: 145 } }))).toBeUndefined()
})

test('where the entry\'s own is not known, the line says why, and that it is a total', () => {
  expect(spentLine(work({ before: { unread: 'not in the register' }, added: { ms: 70 * MIN, usd: 12.4 } })))
    .toBe('spent: BKLG-012 "+1 h 10 min · +$12.4" (not in the register, total since the entry was named: add it to the entry\'s own)')
})

for (const [text, ms, usd] of [['5 h 40 min · $148', 340 * MIN, 148], ['45 min · $12.4', 45 * MIN, 12.4], ['2 h · $3.20', 120 * MIN, 3.2],
  ['< 1 min · $0.40', 0, 0.4], ['1 min · $10.00', MIN, 9.999]] as const) {
  test(`written as "${text}"`, () => expect(formatSpent({ ms, usd })).toBe(text))
}

for (const [text, ms, usd] of [['5 h 40 min · $148', 340 * MIN, 148], ['45 min · $12.4', 45 * MIN, 12.4], ['2 h · $3.20', 120 * MIN, 3.2],
  ['< 1 min · $0.40', 0, 0.4], ['1 min · $10.00', MIN, 10], [' 2 h ·  $148.0 ', 120 * MIN, 148]] as const) {
  test(`read from "${text}"`, () => expect(spentFrom(text)).toEqual({ ms, usd }))
}

for (const text of [undefined, '', '—', '-']) test(`nothing written reads as nothing spent: ${text}`, () => expect(spentFrom(text)).toEqual({ ms: 0, usd: 0 }))

for (const text of ['about two days', '2 h', '$148', '2 h · 148', '2 h · $148 so far', '+2 h · +$3.20', '2 h · €148', '1,5 h · $3']) {
  test(`what is no time and cost is not guessed: ${text}`, () => expect(spentFrom(text)).toBeUndefined())
}
