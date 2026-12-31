import { expect, test } from 'claude-code/testing'

import { CARD_WORDS, workerCard } from './card'
import type { CardInput, CardLook } from './card'
import { boardOf, circuit } from './circuit'
import type { CircuitRun } from './circuit'
import { AT, CIRCUIT_WORDS, done, face, labelsOf, MIN, PLAIN, run, strangers, task, textsOf, trail, troubles, WIDTHS } from './drawings.fixture'
import { TEST_TAG_WORDS } from './tester'
import type { TestTag } from './tester'

const lookIn = (lang: 'en' | 'it'): CardLook => ({ ...PLAIN, words: { ...CIRCUIT_WORDS[lang], tester: TEST_TAG_WORDS[lang], ...CARD_WORDS[lang] } })
const TASKS = [task('Orders'), task('Export', [1])]
const developer = (over: Partial<CircuitRun> = {}) => run('dev', 'Orders', { ...done(-60, -5), count: '3/3', ...over })
const tester = (worker: string, round: number, from: number, to: number | undefined, over: Partial<CircuitRun> = {}) => run(worker, 'Tester · Orders', {
  ...face('tester'), figure: 'tester', testOf: 'orders', testWorker: 'dev', testRound: round, ...(to === undefined ? { startedAt: AT + from * MIN } : done(from, to)), ...over })
const FAILED = { testResult: { kind: 'defects', highCount: 2 } } as const
const PASSED = { testResult: { kind: 'passed' } } as const

const cardOf = (worker: string, runs: CircuitRun[], { W = 430, lang = 'en', ...over }: { W?: number; lang?: 'en' | 'it' } & Partial<CardInput> = {}) =>
  workerCard({ worker, tasks: TASKS, runs, durations: {}, trailOf: () => undefined, numbers: {}, ...over }, W, lookIn(lang), AT)!
/** The words of each row over which a zone lies, or all from the section's title to the times'. */
const linesUnder = (source: string, title: string): string[][] => {
  const labels = labelsOf(source)
  const top = labels.find(l => l.text === title)?.y ?? Infinity
  const end = labels.find(l => l.text === 'Time' || l.text === 'Tempo')?.y ?? 0
  const rows = new Map<number, string[]>()
  for (const l of labels) if (l.y >= top && l.y < end) rows.set(l.y, [...(rows.get(l.y) ?? []), l.text])
  return [...rows.values()]
}
const opens = (card: ReturnType<typeof cardOf>) => card.zones.map(z => [z.label, z.opens === 'worker' && z.worker])

const TWO_ROUNDS = [developer({ trialTag: { tag: { kind: 'passed' }, round: 2 } }), tester('t1', 1, -40, -36, FAILED), tester('t2', 2, -20, -8, PASSED)]

test('the card of a tested task lists its testers after the steps, oldest first, with what each said and how long it took', () => {
  const card = cardOf('dev', TWO_ROUNDS)
  expect(linesUnder(card.source, 'Tester')).toEqual([['Tester'], ['round 1', '2 defects', '4 min', 'open'], ['round 2', 'passed', '12 min', 'open']])
  const labels = labelsOf(card.source)
  expect(labels.find(l => l.text === 'Steps')!.y).toBeLessThan(labels.find(l => l.text === 'Tester')!.y)
  expect([labels.find(l => l.text === '2 defects')?.fill, labels.find(l => l.text === 'passed')?.fill]).toEqual(['#ff8a7a', '#4fd69c'])
})

test('a whole row opens the card of its tester', () => {
  const card = cardOf('dev', TWO_ROUNDS)
  expect(opens(card)).toEqual([['Tester, round 1: 2 defects', 't1'], ['Tester, round 2: passed', 't2']])
  for (const [i, said] of ['2 defects', 'passed'].entries()) {
    const zone = card.zones[i]!
    expect([zone.x, zone.w]).toEqual([16, 398])
    const words = labelsOf(card.source).filter(l => l.y > zone.y && l.y < zone.y + zone.h)
    expect(words.map(l => l.text)).toContain(said)
    expect(words.every(l => l.top >= zone.y && l.bottom <= zone.y + zone.h)).toBe(true)
  }
})

test('a task with no tester has no such section, nor anything to press', () => {
  const card = cardOf('dev', [developer()])
  expect(textsOf(card.source)).not.toContain('Tester')
  expect(card.source).not.toContain('wc-tester')
  expect(card.zones).toEqual([])
})

test('a round whose tester never started has its row, with no word that opens it', () => {
  const runs = [developer({ trialTag: { tag: { kind: 'noVerdict' }, round: 2 }, testWhy: 'it was not started: no such agent' }), tester('t1', 1, -40, -36, FAILED)]
  const card = cardOf('dev', runs)
  expect(linesUnder(card.source, 'Tester')).toEqual([['Tester'], ['round 1', '2 defects', '4 min', 'open'], ['round 2', 'no verdict'], ['it was not started: no such agent']])
  expect(opens(card)).toEqual([['Tester, round 1: 2 defects', 't1']])
})

test('of more than five rounds the last five are listed, and how many came before', () => {
  const rounds = Array.from({ length: 7 }, (_, i) => tester(`t${i + 1}`, i + 1, -50 + i * 5, -48 + i * 5, FAILED))
  const card = cardOf('dev', [developer(), ...rounds])
  expect(linesUnder(card.source, 'Tester').map(l => l[0] === 'Tester' ? l : l[0])).toEqual([['Tester', '2 rounds before'], 'round 3', 'round 4', 'round 5', 'round 6', 'round 7'])
  expect(card.zones.map(z => z.opens === 'worker' && z.worker)).toEqual(['t3', 't4', 't5', 't6', 't7'])
})

test('two testers of one round share a row, which opens the later', () => {
  const none = { testResult: { kind: 'noVerdict' } } as const
  const card = cardOf('dev', [developer({ trialTag: { tag: { kind: 'noVerdict' }, round: 1 } }), tester('t1', 1, -40, -36, none), tester('t2', 1, -36, -30, none)])
  expect(opens(card)).toEqual([['Tester, round 1: no verdict', 't2']])
})

test('while a tester is at it the row says so, and for how long', () => {
  const card = cardOf('dev', [developer({ state: 'running', endedAt: undefined, trialTag: { tag: { kind: 'trying' }, round: 1, testerId: 't1' } }), tester('t1', 1, -3, undefined)])
  expect(linesUnder(card.source, 'Tester')[1]).toEqual(['round 1', 'trying', '3 min', 'open'])
})

test('why there is no verdict is told under the rows, in two lines at most, and only where it is known', () => {
  const why = 'not trusted. Two in a row were wrong on known pieces (the last on p04): the test brief is not clear, and so on for longer than two lines of the narrow card can hold'
  const runs = (testWhy?: string) => [developer({ trialTag: { tag: { kind: 'noVerdict' }, round: 1 }, ...(testWhy ? { testWhy } : {}) }), tester('t1', 1, -40, -36, { testResult: { kind: 'noVerdict' } })]
  const lines = linesUnder(cardOf('dev', runs(why)).source, 'Tester').slice(2).flat()
  expect(lines).toHaveLength(2)
  expect(lines[0]).toMatch(/^not trusted\. Two in a row/)
  expect(lines[1]).toMatch(/…$/)
  expect(linesUnder(cardOf('dev', runs()).source, 'Tester')).toHaveLength(2)
})

const FOUND = [{ grade: 'high', text: 'two rows for one order' }, { grade: 'medium', text: 'a loose label' }, { grade: 'low', text: 'a gap' }] as const

test('a tester’s card says whose work it tries, opens it, and lists what it found with the grades in front', () => {
  const runs = [developer(), tester('t1', 1, -40, -36, { ...FAILED, testFound: FOUND })]
  const card = cardOf('t1', runs)
  expect(linesUnder(card.source, 'Tries the work of')).toEqual([['Tries the work of'], ['A', 'Orders', 'open'], ['What it found'], ['high', 'two rows for one order'], ['medium', 'a loose label'], ['low', 'a gap']])
  expect(opens(card)).toEqual([['A: Orders', 'dev']])
  expect(linesUnder(cardOf('t1', runs, { lang: 'it' }).source, 'Prova il lavoro di')).toEqual([['Prova il lavoro di'], ['A', 'Orders', 'apri'], ['Cosa ha trovato'], ['alto', 'two rows for one order'], ['medio', 'a loose label'], ['basso', 'a gap']])
})

test('a pass that found nothing says so; a row an earlier version saved has no such part', () => {
  const foundBy = (over: Partial<CircuitRun>, lang: 'en' | 'it' = 'en') => linesUnder(cardOf('t1', [developer(), tester('t1', 1, -40, -36, { ...PASSED, ...over })], { lang }).source, lang === 'en' ? 'What it found' : 'Cosa ha trovato')
  expect(foundBy({ testFound: [] })).toEqual([['What it found'], ['nothing']])
  expect(foundBy({ testFound: [] }, 'it')).toEqual([['Cosa ha trovato'], ['niente']])
  expect(foundBy({})).toEqual([])
})

// Worker `dev` was on Orders, which `t1` tried, and is on Export now.
const MOVED_ON = [developer({ isLive: false }), run('dev', 'Export', { startedAt: AT - 4 * MIN }), tester('t1', 1, -40, -36, { ...PASSED, testFound: [] })]

test('whose worker has gone on to another task, a tester opens the work it tried, with none of the actions of the other', () => {
  const own = cardOf('t1', MOVED_ON)
  expect(own.zones).toMatchObject([{ label: 'A: Orders', worker: 'dev', startedAt: AT - 60 * MIN }])
  const trailOf = () => trail({ last: [{ kind: 'edit', what: 'export.ts' }] })
  const past = cardOf('dev', MOVED_ON, { startedAt: AT - 60 * MIN, trailOf })
  expect(past.alt).toContain('Orders')
  expect(linesUnder(past.source, 'Tester')[1]).toEqual(['round 1', 'passed', '4 min', 'open'])
  expect(textsOf(past.source).join('|')).not.toContain('export.ts')
  const now = cardOf('dev', MOVED_ON, { trailOf })
  expect(now.alt).toContain('Export')
  expect(textsOf(now.source).join('|')).toContain('export.ts')
})

test('a card of a run whose row is gone is none, whatever else its worker does', () => {
  expect(cardOf('dev', MOVED_ON.slice(1), { startedAt: AT - 60 * MIN })).toBeNull()
})

test('a tester whose developer’s row is gone does not open what that worker does now', () => {
  const card = cardOf('t1', MOVED_ON.slice(1))
  expect(linesUnder(card.source, 'Tries the work of')[1]).toEqual(['A', 'Orders'])
  expect(card.zones).toEqual([])
})

test('a tester whose developer has no row any more has nothing to press', () => {
  const card = cardOf('t1', [tester('t1', 1, -40, -36, { ...PASSED, testFound: [] })])
  expect(linesUnder(card.source, 'Tries the work of')[1]).toEqual(['Orders'])
  expect(card.zones).toEqual([])
})

const RESULTS: [string, NonNullable<CircuitRun['testResult']>, TestTag, string, string][] = [
  ['passed', { kind: 'passed' }, { kind: 'passed' }, 'passed', '#4fd69c'],
  ['failed', { kind: 'defects', highCount: 2 }, { kind: 'defects', highCount: 2 }, '2 defects', '#ff8a7a'],
  ['gave no verdict', { kind: 'noVerdict' }, { kind: 'noVerdict' }, 'no verdict', '#b3b9c4'],
]
for (const [name, testResult, tag, word, color] of RESULTS) {
  test(`the strip, the developer's row and the tester's card agree on a tester that ${name}`, () => {
    const runs = [developer({ trialTag: { tag, round: 1 } }), tester('t1', 1, -40, -36, { testResult, note: 'delivered' })]
    const words = { ...CIRCUIT_WORDS.en, tester: TEST_TAG_WORDS.en }
    const board = circuit(boardOf(TASKS, runs, words), 430, { ...PLAIN, lead: '', words, shell: 'egg' }, AT)!.source
    const own = cardOf('t1', runs)
    for (const source of [board, cardOf('dev', runs).source, own.source]) expect(labelsOf(source).filter(l => l.text.trim() === word).map(l => l.fill)).toContain(color)
    // The state and the line on the screen, in the frame's own color.
    expect(labelsOf(own.source).filter(l => l.text.trim() === word).map(l => l.fill)).toEqual([color, color])
    expect(own.source).toContain(`stroke="${color}" stroke-width="1.500"`)
    expect(own.alt).toContain(word)
    expect(textsOf(own.source).join('|')).not.toContain('delivered')
  })
}

test('an ended tester that an earlier version saved with no result says what the strip and the row say', () => {
  const kinds = [[{ kind: 'passed' }, 'passed'], [{ kind: 'defects', highCount: 3 }, '3 defects'], [undefined, 'no verdict']] as const
  for (const [tag, word] of kinds) {
    const runs = [developer(tag ? { trialTag: { tag, round: 1 } } : {}), tester('t1', 1, -40, -36)]
    expect(linesUnder(cardOf('dev', runs).source, 'Tester')[1]).toContain(word)
    const own = cardOf('t1', runs)
    expect(own.alt).toContain(word)
    expect(textsOf(own.source).join('|')).not.toContain('delivered')
  }
})

test('a tester at work, and one that has just ended and is not judged yet, are told as any worker', () => {
  const trying = { endedAt: undefined, state: 'running', trialTag: { tag: { kind: 'trying' }, round: 1, testerId: 't1' } } as const
  expect(textsOf(cardOf('t1', [developer(trying), tester('t1', 1, -4, -1)]).source).map(s => s.trim())).toContain('has delivered')
  const atWork = cardOf('t1', [developer({ endedAt: undefined, state: 'running', trialTag: { tag: { kind: 'trying' }, round: 1, testerId: 't1' } }), tester('t1', 1, -3, undefined)])
  expect(textsOf(atWork.source).map(s => s.trim())).toContain('at work')
})

test('where the second tester of a round never started, its row opens nobody and the one set aside does not say why', () => {
  const trialTag = { tag: { kind: 'noVerdict' }, round: 1, isUnstarted: true } as const
  const runs = [developer({ trialTag, testWhy: 'it was not started: no such agent' }), tester('t1', 1, -40, -36, { testResult: { kind: 'noVerdict' } })]
  const card = cardOf('dev', runs)
  expect(linesUnder(card.source, 'Tester')).toEqual([['Tester'], ['round 1', 'no verdict'], ['it was not started: no such agent']])
  expect(card.zones).toEqual([])
  expect(textsOf(cardOf('t1', runs).source).join('|')).not.toContain('not started')
  const words = { ...CIRCUIT_WORDS.en, tester: TEST_TAG_WORDS.en }
  const { zones } = circuit(boardOf(TASKS, runs, words), 430, { ...PLAIN, lead: '', words, shell: 'egg' }, AT)!
  expect(zones.filter(z => z.key.startsWith('tester:'))).toEqual([])
})

test('a tester with no verdict says why on its own card, where the last of the round', () => {
  const none = { testResult: { kind: 'noVerdict' } } as const
  const runs = [developer({ trialTag: { tag: { kind: 'noVerdict' }, round: 1 }, testWhy: 'it was not over in 15 minutes' }), tester('t1', 1, -40, -36, none), tester('t2', 1, -30, -15, none)]
  expect(linesUnder(cardOf('t2', runs).source, 'What it found')).toEqual([['What it found'], ['it was not over in 15 minutes']])
  expect(linesUnder(cardOf('t1', runs).source, 'What it found')).toEqual([])
})

for (const W of WIDTHS) for (const lang of ['en', 'it'] as const) {
  test(`${lang} at ${W} px: the parts on testers stay in the drawing, over nothing, and above what a pointer shows of the timeline`, () => {
    const runs = [developer({ trialTag: { tag: { kind: 'noVerdict' }, round: 3 }, testWhy: 'it was not over in 15 minutes' }), tester('t1', 1, -50, -46, { ...FAILED, testFound: [...FOUND, { grade: 'high', text: 'a long one that takes all of the width there is, and then some more of it, to be cut' }] }),
      tester('t2', 2, -40, -26, { testResult: { kind: 'defects', highCount: 12 } }), tester('t3', 3, -21, -6, { testResult: { kind: 'noVerdict' } })]
    const trailOf = () => trail({ spans: [{ kind: 'read', from: AT - 60 * MIN, to: AT - 5 * MIN }] })
    for (const worker of ['dev', 't1', 't3']) {
      const card = cardOf(worker, runs, { W, lang, trailOf })
      expect(troubles(card.source, W)).toEqual([])
      expect(strangers(card.source, 'wc-')).toEqual([])
      expect(card.zones.length).toBeGreaterThan(0)
      for (const z of card.zones) {
        expect(z.x + z.w).toBeLessThanOrEqual(W)
        expect(z.y + z.h).toBeLessThanOrEqual(card.hover!.top)
      }
    }
  })
}
