import { expect, test } from 'claude-code/testing'

import type { Ruling, TaskRuling } from '../types'
import { CARD_WORDS, workerCard } from './card'
import type { CardLook } from './card'
import type { CircuitRun } from './circuit'
import { askedFor, AT, CIRCUIT_WORDS, done, face, labelsOf, laidOut, PLAIN, run, task, textsOf, troubles } from './drawings.fixture'
import type { Ruled } from './ruling'
import { RULED_WORDS } from './ruling-words'
import { TEST_TAG_WORDS } from './tester'

type Lang = 'en' | 'it'
const lookIn = (lang: Lang): CardLook => ({ ...PLAIN, words: { ...CIRCUIT_WORDS[lang], tester: TEST_TAG_WORDS[lang], ruling: RULED_WORDS[lang], ...CARD_WORDS[lang] } })
const TASKS = [task('Orders'), task('Export'), task('Orders by map')]
const WHY = 'The two rows are two orders, as the page of the shop shows with its filter on and off.'
const ruled = (outcome: Ruling['outcome'], over: Partial<TaskRuling> = {}, more: Partial<Ruled> = {}): Ruled => ({ ruling: { title: 'Orders', outcome, why: WHY, at: AT, ...over }, ...more })
const SHOTS = { pictures: [{ file: '/shots/a.png' }, { file: '/shots/b.png' }] }

const developer = (over: Partial<CircuitRun>) => run('dev', 'Orders', { ...done(-60, -5), count: '3/3', trialTag: { tag: { kind: 'defects', highCount: 1 }, round: 2 }, ...over })
const tester = (n: number, over: Partial<CircuitRun> = {}) => run(`t${n}`, 'Tester · Orders', {
  ...face('tester'), figure: 'tester', testOf: 'orders', testWorker: 'dev', testRound: n, testResult: { kind: 'defects', highCount: 1 }, ...done(-60 + n * 10, -55 + n * 10), ...over })
const cardOf = (worker: string, runs: CircuitRun[], W = 430, lang: Lang = 'en') =>
  workerCard({ worker, tasks: TASKS, runs, durations: {}, trailOf: () => undefined, numbers: {} }, W, lookIn(lang), AT)!

type Bubble = { color: string; x: number; y: number; w: number; h: number; lines: { text: string; fill: string }[] }
/** The bubble as wide as the section, with a border of 2. */
const bubbleIn = (source: string): Bubble | undefined => {
  const found = source.match(/<rect x="16" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="[^"]*" rx="6" stroke="(#\w+)" stroke-width="2"/)
  if (!found) return undefined
  const [y = 0, w = 0, h = 0] = found.slice(1, 4).map(Number)
  const lines = labelsOf(source).filter(l => l.y > y && l.y < y + h).map(({ text, fill }) => ({ text, fill }))
  return { color: found[4] ?? '', x: 16, y, w, h, lines }
}

const BLUE = '#8fc4ff'
const OUTCOMES: [name: string, ruled: Ruled, runOver: Partial<CircuitRun>, en: string, it: string, color: string][] = [
  ['redone by a numbered task', ruled('redone', { by: 'Orders by map' }, { redoneIn: 3 }), {}, 'redone in 3', 'rifatto nel 3', '#a5bcb6'],
  ['redone by a task of no number', ruled('redone', { by: 'Orders by map' }), {}, 'redone', 'rifatto', '#a5bcb6'],
  ['kept', ruled('kept'), {}, 'kept', 'tenuto', BLUE],
  ['left to the user', ruled('waits'), {}, 'waits for you', 'aspetta te', '#b79cff'],
  ['approved', ruled('approved'), {}, 'approved by you', 'approvato da te', '#4fd69c'],
  ['passed and accepted', ruled('kept'), { trialTag: { tag: { kind: 'passed' }, round: 2 } }, 'accepted', 'accettato', '#4fd69c'],
]
for (const [name, is, over, en, it, color] of OUTCOMES) for (const W of [240, 430, 900]) for (const lang of ['en', 'it'] as const) {
  test(`a task ${name} says it last in its card, whole, at ${W} in ${lang}`, () => {
    const { source } = cardOf('dev', [developer({ ruled: is, ...over }), tester(1), tester(2)], W, lang)
    const bubble = bubbleIn(source)!
    expect(bubble).toMatchObject({ color, w: W - 32 })
    expect(bubble.lines[0]).toEqual({ text: lang === 'en' ? `Orchestrator: ${en}` : `Orchestratore: ${it}`, fill: color })
    expect(troubles(source, W)).toEqual([])
    const last = Math.max(...labelsOf(source).filter(l => /^(1 defect, round 2|1 difetto, giro 2)$/.test(l.text)).map(l => l.y))
    expect(bubble.y).toBeGreaterThan(last)
  })
}

test('under the word come why, what is left in the quiet color, and the pictures there are to open', () => {
  const bubbleOf = (lang: Lang, over: Partial<TaskRuling>) => bubbleIn(cardOf('dev', [developer({ ruled: ruled('kept', { why: 'Two orders.', ...over }) }), tester(1)], 430, lang).source)!.lines.slice(1)
  expect(bubbleOf('en', { left: 'the label', ...SHOTS })).toEqual([{ text: 'Two orders.', fill: '#e8eaf0' }, { text: 'Left: the label', fill: '#8d97b5' }, { text: '2 pictures · open', fill: BLUE }])
  expect(bubbleOf('it', { left: 'la scritta', ...SHOTS }).map(l => l.text)).toEqual(['Two orders.', 'Resta: la scritta', '2 immagini · apri'])
  expect(bubbleOf('en', { pictures: SHOTS.pictures.slice(1) }).map(l => l.text)).toEqual(['Two orders.', '1 picture · open'])
  expect(bubbleOf('it', { pictures: SHOTS.pictures.slice(1) }).map(l => l.text)).toEqual(['Two orders.', '1 immagine · apri'])
  expect(bubbleOf('en', {}).map(l => l.text)).toEqual(['Two orders.'])
})

test('a long reason takes four lines and what is left three, each cut with its mark', () => {
  const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ')
  const card = cardOf('dev', [developer({ ruled: ruled('kept', { why: long, left: long }) }), tester(1)], 240)
  const [, ...lines] = bubbleIn(card.source)!.lines
  expect([lines.filter(l => l.fill === '#e8eaf0').length, lines.filter(l => l.fill === '#8d97b5').length]).toEqual([4, 3])
  expect([lines[3]!.text.at(-1), lines[6]!.text.at(-1)]).toEqual(['…', '…'])
  expect(troubles(card.source, 240)).toEqual([])
})

const LATER = run('map', 'Orders by map', { ...done(-4, -1) })
const pressesOf = (is: Ruled, runs: CircuitRun[] = [LATER]) => {
  const card = cardOf('dev', [developer({ ruled: is }), tester(1), ...runs])
  const zone = card.zones.find(z => z.key === 'ruling')
  const bubble = bubbleIn(card.source)!
  if (zone) expect([zone.x, zone.y, zone.w, zone.h]).toEqual([bubble.x, bubble.y, bubble.w, bubble.h])
  expect(laidOut(card.zones)).toEqual(askedFor(card.zones))
  return zone && { label: zone.label, opens: zone.opens, ...(zone.opens === 'worker' ? { worker: zone.worker, startedAt: zone.startedAt } : {}) }
}

test('a press on the whole bubble opens its pictures, or the worker of the task that redoes it; with neither there is no press', () => {
  const redone = ruled('redone', { by: 'orders BY map' }, { redoneIn: 3 })
  expect(pressesOf(ruled('kept', SHOTS))).toEqual({ label: 'Orchestrator: kept, 2 pictures', opens: 'pictures' })
  expect(pressesOf(redone)).toEqual({ label: 'Orchestrator: redone in 3', opens: 'worker', worker: 'map', startedAt: LATER.startedAt })
  expect(pressesOf(ruled('redone', { by: 'Orders by map', ...SHOTS }, { redoneIn: 3 }))).toEqual({ label: 'Orchestrator: redone in 3, 2 pictures', opens: 'pictures' })
  expect(pressesOf(redone, [])).toBeUndefined()
  expect(pressesOf(ruled('waits'))).toBeUndefined()
})

test('the card of each of its testers says it too, as the developer’s does', () => {
  const runs = [developer({ ruled: ruled('kept', SHOTS) }), tester(1), tester(2)]
  const said = ['dev', 't1', 't2'].map(worker => bubbleIn(cardOf(worker, runs).source)?.lines)
  expect(said[0]?.[0]?.text).toBe('Orchestrator: kept')
  expect(said.slice(1)).toEqual([said[0], said[0]])
  const accepted = cardOf('t1', [developer({ ruled: ruled('kept'), trialTag: { tag: { kind: 'passed' }, round: 2 } }), tester(1)])
  expect(bubbleIn(accepted.source)!.lines[0]!.text).toBe('Orchestrator: accepted')
})

test('a tester whose developer has no row left says what it knows of the ruling itself', () => {
  const card = cardOf('t1', [tester(1, { ruled: ruled('approved'), testWorker: 'gone' })])
  expect(bubbleIn(card.source)!.lines[0]!.text).toBe('Orchestrator: approved by you')
})

test('a task with a ruling and no testers left shows it under the title of the conversation', () => {
  const card = cardOf('dev', [developer({ ruled: ruled('kept'), trialTag: undefined })])
  const title = labelsOf(card.source).find(l => l.text === 'Conversation')!
  expect(bubbleIn(card.source)!.y).toBeGreaterThan(title.bottom)
  expect(troubles(card.source, 430)).toEqual([])
})

test('with no ruling nobody decides anything in the card', () => {
  const card = cardOf('dev', [developer({}), tester(1)])
  expect(bubbleIn(card.source)).toBeUndefined()
  expect(textsOf(card.source).filter(text => text.startsWith('Orchestrator:'))).toEqual([])
})
