import { expect, test } from 'claude-code/testing'

import { boardOf, circuit, layoutOf } from './circuit'
import type { CircuitLook, CircuitRun, Layout } from './circuit'
import { askedFor, AT, CIRCUIT_WORDS, done, face, labelsOf, laidOut, MIN, run, task, troubles } from './drawings.fixture'
import type { Ruling } from '../types'
import { figureCss, figureSvg } from './register'
import type { Ruled } from './ruling'
import { RULED_WORDS } from './ruling-words'
import { TEST_TAG_WORDS } from './tester'
import type { TrialTag } from './tester'

const wordsIn = (lang: 'en' | 'it') => ({ ...CIRCUIT_WORDS[lang], tester: TEST_TAG_WORDS[lang] })
const lookIn = (lang: 'en' | 'it' = 'en'): CircuitLook => ({ lead: 'Opus 5.6 · high', words: wordsIn(lang), css: figureCss(null), shell: 'egg', figure: (name, isWalking) => figureSvg(name, null, isWalking, 1) })
const S = 1000
// Long after the last event: nothing is under way.
const STILL = AT + 60 * MIN
const DISPUTED = '#ff8a7a'

// Fourteen tasks whose wires cross everywhere, the first eight taken. With the first four at work their row is of full chips and the
// next slim; with all eight every row is full, and `delivered` leaves only slim ones.
const CROSSED = [[], [], [], [], [1], [1, 2, 3], [1, 3, 4], [2, 4], [5, 7], [6, 8, 1], [7, 2], [9, 10, 3], [10, 11, 4], [12, 13, 1, 5]].map((after, i) => task(`Task ${i + 1}`, after))
const TRIED: [number, TrialTag['tag']][] = [[1, { kind: 'passed' }], [3, { kind: 'trying' }], [4, { kind: 'untrusted' }], [5, { kind: 'disputed' }], [6, { kind: 'defects', highCount: 12 }], [7, { kind: 'noVerdict' }], [8, { kind: 'defects' }]]
const testerOf = (n: number, over: Partial<CircuitRun> = {}): CircuitRun => run(`t${n}`, `Tester · Task ${n}`, { ...face('tester'), testOf: `task ${n}`, testWorker: `w${n}`, testRound: 2, ...done(-20, -10), ...over })
const crossed = ({ atWork = 4, lang = 'en' }: { atWork?: number; lang?: 'en' | 'it' } = {}) => boardOf(CROSSED, [
  ...CROSSED.slice(0, 8).map((_, i) => {
    const tag = TRIED.find(([n]) => n === i + 1)?.[1]
    return run(`w${i + 1}`, `Task ${i + 1}`, { ...(i < atWork ? { startedAt: AT - 30 * MIN } : done(-30, -5)),
      ...(tag ? { trialTag: { tag, round: 2, ...(tag.kind === 'trying' ? { testerId: `t${i + 1}` } : {}) } } : {}) })
  }),
  ...TRIED.map(([n, { kind }]) => testerOf(n, kind === 'trying' ? { state: 'running', endedAt: undefined } : {})),
], wordsIn(lang))
const FLOWS = [['full rows over slim ones', 4], ['full rows alone', 8], ['slim rows alone', 0]] as const

type Area = { x: number; y: number; w: number; h: number }
const isOver = (a: Area, b: Area): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
/** The tile with all that is over it, up to the chip. */
const hangingAreas = ({ tiles }: Layout): Area[] => [...tiles.values()].map(({ x, y, w, h, top }) => ({ x, y: top, w, h: y + h - top }))
/** What each stretch of a wire paints, its dark edge and its two pins too. */
const paintOf = ({ points, halo }: Layout['wires'][number]): Area[] => {
  const edge = Math.max(halo / 2, 1.75)
  const pins = [points[0]!, points.at(-1)!].map(([x, y]) => ({ x: x - 3.5, y: y - 3.5, w: 7, h: 7 }))
  return [...pins, ...points.slice(1).map(([x, y], i) => {
    const [u, v] = points[i]!
    return { x: Math.min(x, u) - edge, y: Math.min(y, v) - edge, w: Math.abs(x - u) + 2 * edge, h: Math.abs(y - v) + 2 * edge }
  })]
}
const tilesIn = (source: string): string[] => source.match(/<g class="tester-tile">.*?<\/text><\/g>/g) ?? []

const TAGS = { en: ['passed', 'not trusted', 'trying', 'disputed', '12 defects', 'no verdict', 'defects'], it: ['promosso', 'non affidabile', 'in prova', 'contestato', '12 difetti', 'nessun esito', 'difetti'] }
for (const [rows, atWork] of FLOWS) for (const W of [240, 430, 900]) {
  for (const lang of ['en', 'it'] as const) test(`with ${rows}, every tile says its word whole and its round at ${W} in ${lang}, inside itself`, () => {
    const board = crossed({ atWork, lang })
    const { tiles } = layoutOf(board, W, false)
    const drawn = tilesIn(circuit(board, W, lookIn(lang), STILL)!.source)
    expect(drawn.map(tile => labelsOf(tile).map(l => l.text)).sort()).toEqual(TAGS[lang].map(tag => [tag, lang === 'en' ? 'round 2' : 'giro 2']).sort())
    for (const [i, { x, y, w, h }] of [...tiles.values()].entries()) {
      expect(troubles(drawn[i]!, W)).toEqual([])
      expect(labelsOf(drawn[i]!).filter(l => l.x < x || l.r > x + w || l.top < y || l.bottom > y + h)).toEqual([])
    }
  })

  test(`with ${rows} at ${W}, no wire goes under a tile or its cord, and no tile lies over a chip or another`, () => {
    const layout = layoutOf(crossed({ atWork }), W, false)
    const hanging = hangingAreas(layout)
    expect([hanging.length, layout.wires.length]).toEqual([7, 26])
    expect(layout.wires.filter(wire => paintOf(wire).some(paint => hanging.some(area => isOver(paint, area))))).toEqual([])
    const chips = [...layout.boxes.values()]
    expect(hanging.filter((area, i) => chips.some(chip => isOver(area, chip)) || hanging.slice(i + 1).some(other => isOver(area, other)))).toEqual([])
    // The orchestrator's line to the chips below runs under the tiles as well.
    for (const { y, h, top } of layout.tiles.values()) expect(layout.gutters.filter(gutter => gutter > top && gutter < y + h)).toEqual([])
  })

  test(`with ${rows} at ${W}, a tile and its cord open the tester, the whole chip its developer, and the grid puts each where it is`, () => {
    const board = crossed({ atWork })
    const { zones } = circuit(board, W, lookIn(), STILL)!
    const { boxes, tiles } = layoutOf(board, W, false)
    for (const [n] of TRIED) {
      const [box, tile] = [boxes.get(`task:${n}`)!, tiles.get(`task:${n}`)!]
      expect(zones.find(z => z.key === `task:${n}`)).toMatchObject({ worker: `w${n}`, x: box.x, y: box.y, w: box.w, h: box.h })
      expect(zones.find(z => z.key === `tester:task:${n}`)).toMatchObject({ worker: `t${n}`, x: tile.x, y: box.y + box.h, w: tile.w, h: tile.y + tile.h - box.y - box.h })
    }
    expect(zones.flatMap((a, i) => zones.slice(i + 1).filter(b => isOver(a, b)))).toEqual([])
    expect(laidOut(zones)).toEqual(askedFor(zones))
  })
}

test('a tester makes its row taller and leaves every chip as it is: 68 under a full one, 36 under a slim one', () => {
  const layout = layoutOf(crossed(), 900, false)
  const boxesOf = (...numbers: number[]) => numbers.map(n => layout.boxes.get(`task:${n}`)!)
  expect(boxesOf(1, 2, 3, 4).map(b => b.h)).toEqual([94, 94, 94, 94])
  expect(boxesOf(5, 6, 7, 8).map(b => [b.isSlim, b.h])).toEqual([[true, 36], [true, 36], [true, 36], [true, 36]])
  expect(layout.gutters[1]).toBe(boxesOf(1)[0]!.y + 94 + 68)
  expect(layout.gutters[2]).toBe(boxesOf(5)[0]!.y + 36 + 36)
})

test('a tile is flush with the right edge of its chip, with a pin at both ends of the cord', () => {
  const board = crossed()
  const { boxes, tiles } = layoutOf(board, 430, false)
  const [box, tile] = [boxes.get('task:1')!, tiles.get('task:1')!]
  expect([tile.x + tile.w, tile.top]).toEqual([box.x + box.w, box.y + box.h])
  const pins = [...tilesIn(circuit(board, 430, lookIn(), STILL)!.source)[0]!.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map(([, x, y]) => [Number(x), Number(y)])
  expect(pins).toEqual([[tile.x + 40, box.y + box.h], [tile.x + 40, tile.y]])
})

test('the wires of a chip with no tester leave from where they did', () => {
  const { boxes, wires } = layoutOf(crossed(), 900, false)
  const box = boxes.get('task:2')!
  expect(wires.filter(w => w.from === 'task:2').map(w => w.points[0])).toEqual(Array.from({ length: 3 }, () => [box.x + box.w * .55, box.y + box.h]))
})

const PLAN = [task('Task 1'), task('Export', [1])]

test('with no tester to open, the tile and its cord open the developer', () => {
  const board = boardOf(PLAN, [run('w1', 'Task 1', { trialTag: { tag: { kind: 'noVerdict' }, round: 1 } })], wordsIn('en'))
  const { zones, source } = circuit(board, 430, lookIn(), STILL)!
  expect(source).toContain('>no verdict<')
  expect(zones.slice(1).map(z => [z.key, z.label, z.opens === 'worker' && z.worker])).toEqual([['task:1', 'A: Task 1', 'w1'], ['tester:task:1', 'A: Task 1', 'w1']])
})

test('no word of a tester is amber, the color of a worker at work: tiles and letters agree on another', () => {
  const colors = new Map(crossed().chips.flatMap(c => c.tester ? [[c.tester.label, c.tester.color] as const] : []))
  expect(Object.fromEntries(colors)).toEqual({ passed: '#4fd69c', trying: '#b79bff', disputed: DISPUTED, '12 defects': '#ff8a7a', defects: '#ff8a7a', 'no verdict': '#b3b9c4', 'not trusted': '#b3b9c4' })
  const board = boardOf(PLAN, [run('w1', 'Task 1', { startedAt: AT - 30 * MIN }), testerOf(1, { testRound: 1, testResult: { kind: 'noVerdict' } })], wordsIn('en'))
  expect(board.mail.find(m => m.text === 'no verdict, round 1')?.test?.color).toBe('#b3b9c4')
})

// ---------------------------------------------------------------------------
// The letters, and a tester at work.

type Letter = { delay: number; way: number; label: string; color: string; labelX: number; labelR: number; x: number; y: number }
const lettersIn = (actors: string): Letter[] => [...actors.matchAll(
  /<g class="sv-letter" opacity="0" style="--sv-at:([-\d.]+)s;--sv-way:([-\d.]+)px"><rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)".*?>([^<]+)<\/text><g transform="translate\(([\d.]+),([\d.]+)\)"><g class="sv-letter-way">.*?stroke="(#\w+)"/g)]
  .map(([, delay, way, labelX, w, label = '', x, y, color = '']) => ({ delay: Number(delay), way: Number(way), label, color, labelX: Number(labelX), labelR: Number(labelX) + Number(w), x: Number(x), y: Number(y) }))

const tried = (over: Partial<CircuitRun> = {}, developer: Partial<CircuitRun> = {}, lang: 'en' | 'it' = 'en') =>
  boardOf(PLAN, [run('w1', 'Task 1', { startedAt: AT - 60 * MIN, ...developer }), testerOf(1, { testRound: 1, state: 'running', startedAt: AT, endedAt: undefined, ...over })], wordsIn(lang))
const FAILED = { state: 'done', endedAt: AT + 5 * MIN, testResult: { kind: 'defects', highCount: 2 } } as const

test('the work to try goes down the cord, the answer up, each in its color with its words beside it, without the round', () => {
  const [down] = lettersIn(circuit(tried(), 430, lookIn(), AT + 1)!.actors)
  expect(down).toMatchObject({ delay: 0, way: 16, label: 'to try', color: '#b79bff' })
  expect(lettersIn(circuit(tried(FAILED), 430, lookIn(), FAILED.endedAt + 1)!.actors)).toMatchObject([{ delay: 0, way: -16, label: '2 defects', color: '#ff8a7a' }])
  expect(lettersIn(circuit(tried({ ...FAILED, testResult: { kind: 'passed' } }, {}, 'it'), 430, lookIn('it'), FAILED.endedAt + 1)!.actors)).toMatchObject([{ way: -16, label: 'promosso', color: '#4fd69c' }])
  expect(lettersIn(circuit(tried({}, {}, 'it'), 430, lookIn('it'), AT + 1)!.actors)).toMatchObject([{ label: 'da provare' }])
})

for (const W of [240, 430, 900]) for (const isSlim of [false, true]) test(`at ${W} a letter keeps to the cord of a ${isSlim ? 'slim' : 'full'} chip, its words at the right of it and within the board`, () => {
  const rows = [...CROSSED.slice(0, 8).map((_, i) => run(`w${i + 1}`, `Task ${i + 1}`, isSlim ? done(-60, 0) : { startedAt: AT - 60 * MIN })),
    ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => testerOf(n, { startedAt: AT - 5 * MIN, endedAt: AT, testResult: { kind: 'noVerdict' } }))]
  const board = boardOf(CROSSED, rows, wordsIn('it'))
  const { tiles, boxes } = layoutOf(board, W, false)
  const letters = lettersIn(circuit(board, W, lookIn('it'), AT + 1)!.actors)
  expect(boxes.get('task:1')!.isSlim).toBe(isSlim)
  expect(letters.map(l => l.label)).toEqual(Array(8).fill('nessun esito'))
  for (const [i, { x, y, way, labelX, labelR }] of letters.entries()) {
    const tile = [...tiles.values()][i]!
    expect([x, y - way, y + way]).toEqual([tile.x + 40, tile.y, tile.top])
    expect(labelX).toBeGreaterThan(x + 9)
    expect(labelR).toBeLessThanOrEqual(W)
  }
})

test('a letter takes three seconds, two ways of a second and a half, and the words are there for as long as it is', () => {
  const { actors } = circuit(tried(), 430, lookIn(), AT + 1)!
  expect(actors).toContain('.sv-letter{animation:sv-letter 1.5s linear var(--sv-at) 2 backwards}')
  expect(actors).toContain('.sv-letter-way{animation:sv-letter-way 1.5s ease-in-out var(--sv-at) 2 backwards}')
  // One group fades both, so neither is ever there without the other.
  expect(actors).toMatch(/<g class="sv-letter"[^>]*><rect[^>]*><text[^>]*>to try<\/text><g [^>]*><g class="sv-letter-way">.*?<\/g><\/g><\/g><\/g>/)
})

test('redrawn midway by another event a letter goes on from where it was, and one opened after it does not play it again', () => {
  const board = (at: number) => boardOf(PLAN, [run('w1', 'Task 1', { startedAt: AT - 60 * MIN }), testerOf(1, { testRound: 1, state: 'running', startedAt: AT, endedAt: undefined }), run('x', 'Look around', { startedAt: at })], wordsIn('en'))
  const seenAt = (event: number, since?: number) => lettersIn(circuit(board(event), 430, lookIn(), event + 1, since)!.actors).map(l => l.delay)
  expect(seenAt(AT + 1.2 * S)).toEqual([-1.2])
  expect(seenAt(AT + 2.9 * S)).toEqual([-2.9])
  expect(seenAt(AT + 3 * S)).toEqual([])
  expect(lettersIn(circuit(tried(), 430, lookIn(), AT + 2 * S, AT + S)!.actors)).toEqual([])
  expect(lettersIn(circuit(tried(), 430, lookIn(), AT + 40 * S)!.actors)).toEqual([])
  // With no new event the drawing is the same one, so that nothing starts over.
  expect(circuit(tried(), 430, lookIn(), AT + 2 * S)!.actors).toBe(circuit(tried(), 430, lookIn(), AT + 1)!.actors)
})

test('the answer of a tester set aside and the work sent to the next one, at the same moment, go one after the other', () => {
  const next = testerOf(1, { worker: 'again', testRound: 1, state: 'running', startedAt: FAILED.endedAt, endedAt: undefined })
  const rows = [run('w1', 'Task 1', { startedAt: AT - 60 * MIN }), testerOf(1, { testRound: 1, startedAt: AT, ...FAILED, testResult: { kind: 'untrusted' } }), next]
  const { actors } = circuit(boardOf(PLAN, rows, wordsIn('en')), 430, lookIn(), FAILED.endedAt + 1)!
  expect(lettersIn(actors).map(({ label, delay }) => [label, delay])).toEqual([['not trusted', 0], ['to try', 3]])
})

test('letters of one cord go by their time, whatever the order of the rows: a late end does not send again what was seen', () => {
  // The first tester's end is recorded only after the second has answered.
  const late = FAILED.endedAt + 10 * S
  const rows = [run('w1', 'Task 1', { startedAt: AT - 60 * MIN }), testerOf(1, { testRound: 1, startedAt: AT, endedAt: late, testResult: { kind: 'noVerdict' } }),
    testerOf(1, { worker: 'again', testRound: 1, startedAt: AT + MIN, endedAt: FAILED.endedAt, testResult: FAILED.testResult })]
  const { actors } = circuit(boardOf(PLAN, rows, wordsIn('en')), 430, lookIn(), late + 1)!
  expect(lettersIn(actors).map(({ label, delay }) => [label, delay])).toEqual([['no verdict', 0]])
})

test('a tester that has ended moves no more, and its answer leaves only once it is known what came of it', () => {
  const at = (tag: TrialTag['tag'], over: Partial<CircuitRun> = {}) => {
    const board = tried({ state: 'done', endedAt: FAILED.endedAt, ...over }, { trialTag: { tag, round: 1, testerId: 't1' } })
    return { board, ...circuit(board, 430, lookIn(), FAILED.endedAt + 1)! }
  }
  const waiting = at({ kind: 'trying' })
  expect(waiting.actors).not.toMatch(/sv-cord|sv-trying|class="sv-letter"/)
  // Its tile stands whole on the board, and the list of messages is as it was.
  expect(tilesIn(waiting.source)[0]).toMatch(/stroke-dasharray.*<use .*>trying</)
  expect(waiting.board.mail[0]?.text).toBe('no verdict, round 1')
  expect(lettersIn(at({ kind: 'defects', highCount: 2 }, { testResult: FAILED.testResult }).actors).map(l => l.label)).toEqual(['2 defects'])
  expect(lettersIn(at({ kind: 'noVerdict' }).actors).map(l => l.label)).toEqual(['no verdict'])
})

test('while a tester is at work its cord and its figure move, and nothing of one that has ended', () => {
  const board = crossed()
  const tile = layoutOf(board, 900, false).tiles.get('task:3')!
  const { source, actors } = circuit(board, 900, lookIn(), STILL)!
  expect(actors.match(/<path class="sv-cord"[^>]*>/g)).toEqual([`<path class="sv-cord" d="M${tile.x + 40} ${tile.top}V${tile.y}" fill="none" stroke="#b79bff" stroke-width="2.500" stroke-dasharray="4 4"/>`])
  expect(actors.match(/<g class="sv-trying">/g)).toHaveLength(1)
  // What moves is not on the board under it, where it would show twice.
  expect(tilesIn(source).filter(drawn => !drawn.includes('stroke-dasharray')).map(drawn => labelsOf(drawn)[0]?.text)).toEqual(['trying'])
  expect(source).not.toMatch(/sv-cord|sv-trying|sv-letter/)
  const over = circuit(boardOf(PLAN, [run('w1', 'Task 1', done(-30, -5)), testerOf(1, { testResult: { kind: 'passed' } })], wordsIn('en')), 900, lookIn(), STILL)!
  expect(over.source).toContain('>passed<')
  expect(over.actors).not.toMatch(/sv-cord|sv-trying|sv-letter/)
})

test('with reduced motion nothing of it moves, and no letter is left on the cord', () => {
  const { actors } = circuit(tried(), 430, lookIn(), AT + 1)!
  const [, still = ''] = /@media \(prefers-reduced-motion: reduce\)\{(.*)\}<\/style>/.exec(actors) ?? []
  expect(still).toContain('.sv-letter,.sv-letter-way,.sv-cord,.sv-trying{animation:none}')
  // Its own opacity, which only the movement lifts.
  expect(lettersIn(actors)).toHaveLength(1)
  expect(actors).toContain('<g class="sv-letter" opacity="0"')
})

// ---------------------------------------------------------------------------
// With a ruling: what was decided, then what the tester said.

type Outcome = Ruling['outcome']
const ruledAs = (outcome: Outcome, redoneIn?: number): Ruled => ({ ruling: { title: 't', outcome, why: 'w', at: AT }, ...(redoneIn === undefined ? {} : { redoneIn }) })
const RULED_LOOK = { redone: ['redone in 14', 'rifatto nel 14', '#a5bcb6'], kept: ['kept', 'tenuto', '#8fc4ff'], waits: ['waits for you', 'aspetta te', '#b79cff'], approved: ['approved by you', 'approvato da te', '#4fd69c'] } as const
const ruledWordsIn = (lang: 'en' | 'it') => ({ ...wordsIn(lang), ruling: RULED_WORDS[lang] })
const ruledLook = (lang: 'en' | 'it'): CircuitLook => ({ ...lookIn(lang), words: ruledWordsIn(lang) })
/** The crossed flow with that ruling on every task tried: the one that passed and the one at the tester have it too. */
const ruledCrossed = (ruled: Ruled | undefined, atWork: number, lang: 'en' | 'it' = 'en') => {
  const board = crossed({ atWork, lang })
  const runs = [...CROSSED.slice(0, 8).map((_, i) => {
    const tag = TRIED.find(([n]) => n === i + 1)?.[1]
    return run(`w${i + 1}`, `Task ${i + 1}`, { ...(i < atWork ? { startedAt: AT - 30 * MIN } : done(-30, -5)), ...(ruled ? { ruled } : {}),
      ...(tag ? { trialTag: { tag, round: 2, ...(tag.kind === 'trying' ? { testerId: `t${i + 1}` } : {}) } } : {}) })
  }), ...TRIED.map(([n, { kind }]) => testerOf(n, kind === 'trying' ? { state: 'running', endedAt: undefined } : {}))]
  return ruled ? boardOf(CROSSED, runs, ruledWordsIn(lang)) : board
}
const VERDICTS = { en: ['not trusted', 'disputed', '12 defects', 'no verdict', 'defects'], it: ['non affidabile', 'contestato', '12 difetti', 'nessun esito', 'difetti'] }
const VERDICT_COLOR = { 'not trusted': '#b3b9c4', 'no verdict': '#b3b9c4', 'non affidabile': '#b3b9c4', 'nessun esito': '#b3b9c4' } as Record<string, string>

for (const [rows, atWork] of FLOWS) for (const W of [240, 430, 900]) for (const outcome of Object.keys(RULED_LOOK) as Outcome[]) {
  const [en, it, color] = RULED_LOOK[outcome]
  for (const lang of ['en', 'it'] as const) test(`with ${rows}, a tile ${outcome} says both words whole at ${W} in ${lang}, each in its color, inside itself`, () => {
    const board = ruledCrossed(ruledAs(outcome, outcome === 'redone' ? 14 : undefined), atWork, lang)
    const { tiles } = layoutOf(board, W, false)
    const drawn = tilesIn(circuit(board, W, ruledLook(lang), STILL)!.source)
    const told = [...tiles.values()].flatMap((tile, i) => (tile.ruled ? [{ tile, source: drawn[i]! }] : []))
    const round = lang === 'en' ? 'round 2' : 'giro 2'
    // The verdict, with the round where it has room.
    expect(told.map(({ source }) => labelsOf(source)[1]!.text.replace(` · ${round}`, '')).sort()).toEqual([...VERDICTS[lang]].sort())
    for (const { tile: { x, y, w, h }, source } of told) {
      const labels = labelsOf(source)
      expect(labels).toHaveLength(2)
      expect(labels[0]).toMatchObject({ text: lang === 'en' ? en : it, fill: color })
      expect(labels[1]!.fill).toBe(VERDICT_COLOR[labels[1]!.text.replace(` · ${round}`, '')] ?? DISPUTED)
      expect(source).toContain(`stroke="${color}"`)
      expect(troubles(source, W)).toEqual([])
      expect(labels.filter(l => l.x < x || l.r > x + w || l.top < y || l.bottom > y + h)).toEqual([])
    }
  })

  test(`with ${rows} ${outcome} at ${W}, no wire goes under a tile or its cord, and no tile lies over a chip or another`, () => {
    const layout = layoutOf(ruledCrossed(ruledAs(outcome, 14), atWork, 'it'), W, false)
    const hanging = hangingAreas(layout)
    expect([hanging.length, layout.wires.length]).toEqual([7, 26])
    expect(layout.wires.filter(wire => paintOf(wire).some(paint => hanging.some(area => isOver(paint, area))))).toEqual([])
    const chips = [...layout.boxes.values()]
    expect(hanging.filter((area, i) => chips.some(chip => isOver(area, chip)) || hanging.slice(i + 1).some(other => isOver(area, other)))).toEqual([])
    for (const { y, h, top } of layout.tiles.values()) expect(layout.gutters.filter(gutter => gutter > top && gutter < y + h)).toEqual([])
  })
}

test('a ruling leaves the tile of a pass, and of a tester still at it, as it was', () => {
  for (const W of [240, 430, 900]) for (const atWork of [0, 8]) {
    const tileFor = (ruled: Ruled | undefined, word: string) => tilesIn(circuit(ruledCrossed(ruled, atWork), W, ruledLook('en'), STILL)!.source).find(tile => tile.includes(`>${word}<`))!
      // Where it is depends on the tiles over it.
      .replace(/ y="[\d.]+"/g, '').replace(/translate\([^)]*\)/g, '').replace(/ cy="[\d.]+"/g, '').replace(/ d="[^"]*"/g, '')
    for (const word of ['passed', 'trying']) expect(tileFor(ruledAs('kept'), word)).toBe(tileFor(undefined, word))
  }
})

test('what the tile opens is called by both words, and so is a tile with no tester to open', () => {
  const labelOf = (testerId?: string) => {
    const developer = run('w1', 'Orders', { ...done(-30, -5), ruled: ruledAs('kept'), trialTag: { tag: { kind: 'defects', highCount: 2 }, round: 3, ...(testerId ? { testerId } : {}) } })
    const board = boardOf([task('Orders')], [developer, ...(testerId ? [testerOf(1, { worker: testerId, key: 'tester orders', testOf: 'orders', testRound: 3 })] : [])], ruledWordsIn('en'))
    const { zones } = circuit(board, 430, ruledLook('en'), STILL)!
    return zones.find(z => z.key.startsWith('tester:'))!
  }
  expect(labelOf('t1')).toMatchObject({ label: 'Tester: kept, 2 defects, round 3', opens: 'worker', worker: 't1' })
  expect(labelOf()).toMatchObject({ opens: 'worker', worker: 'w1' })
  expect(labelOf().label).toMatch(/Orders.*, kept, 2 defects, round 3$/)
})
