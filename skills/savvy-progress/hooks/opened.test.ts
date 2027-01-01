import { expect, test } from 'claude-code/testing'

import type { Opened } from '../types'
import { backFrom, cardFrom, picturesFrom } from './opened'

const DEV = { worker: 'dev', startedAt: 10 }
const TESTER = { worker: 'tester', startedAt: 20 }
/** A press on a card, which knows the run it is about. */
const press = (here: Opened | null, run: { worker: string; startedAt?: number }): Opened => ({ ...cardFrom(here, run), at: 5000 })
/** Where Back leads, step by step. */
const wayBack = (from: Opened): string[] => {
  const steps: string[] = []
  for (let here = backFrom(from); steps.length < 9; here = backFrom(here)) {
    steps.push(here?.kind === 'worker' ? `${here.worker}@${here.startedAt}` : here?.kind ?? 'board')
    if (!here) break
  }
  return steps
}

test('Back from a tester returns to the developer it was opened from, then to where that one came from', () => {
  expect(wayBack(press(press(null, DEV), TESTER))).toEqual(['dev@10', 'board'])
  expect(wayBack(press(press({ kind: 'gantt', at: 1 }, DEV), TESTER))).toEqual(['dev@10', 'gantt', 'board'])
})

test('Back from a developer opened from its tester returns to the tester first', () => {
  expect(wayBack(press(press(null, TESTER), DEV))).toEqual(['tester@20', 'board'])
})

test('a developer and its tester pressed in turn make no longer a way back', () => {
  let here = press({ kind: 'gantt', at: 1 }, DEV)
  for (const run of [TESTER, DEV, TESTER, DEV, TESTER]) here = press(here, run)
  expect(wayBack(here)).toEqual(['dev@10', 'gantt', 'board'])
  expect(wayBack(press(here, DEV))).toEqual(['gantt', 'board'])
})

test('two runs of one worker are two cards on the way', () => {
  expect(wayBack(press(press(press(null, { worker: 'dev', startedAt: 60 }), TESTER), DEV))).toEqual(['tester@20', 'dev@60', 'board'])
})

test('what is gone back to does not come in again', () => {
  expect(backFrom(press(press(null, DEV), TESTER))).toEqual({ kind: 'worker', ...DEV, from: null, at: 0 })
})

test('a card that an earlier version saved goes back to where it said', () => {
  expect(backFrom({ kind: 'worker', worker: 'dev', from: 'gantt', at: 7 })).toEqual({ kind: 'gantt', at: 0 })
  expect(backFrom({ kind: 'worker', worker: 'dev', from: null, at: 7 })).toBeNull()
})

test('Back from the pictures returns to the card they were opened from, with no flight, then on its way', () => {
  const card = { ...press(press({ kind: 'gantt', at: 1 }, DEV), TESTER), origin: { x: 1, y: 2 } }
  if (card.kind !== 'worker') throw new Error('a press on a card opens a card')
  const here: Opened = { ...picturesFrom(card), at: 9000 }
  const { origin: _, ...still } = card
  expect(backFrom(here)).toEqual({ ...still, at: 0 })
  expect(wayBack(here)).toEqual(['tester@20', 'dev@10', 'gantt', 'board'])
})
