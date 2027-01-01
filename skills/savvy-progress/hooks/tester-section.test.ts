import { expect, test } from 'claude-code/testing'

import { CARD_WORDS, workerCard } from './card'
import type { CardInput, CardLook } from './card'
import { boardOf, circuit } from './circuit'
import type { CircuitRun } from './circuit'
import { askedFor, AT, CIRCUIT_WORDS, done, face, labelsOf, laidOut, MIN, PLAIN, run, strangers, task, textsOf, trail, troubles, WIDTHS } from './drawings.fixture'
import { COLOR } from './sketch'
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
/** The words of each line from the section's title to the times'. */
const linesUnder = (source: string, title: string): string[][] => {
  const labels = labelsOf(source)
  const top = labels.find(l => l.text === title)?.y ?? Infinity
  const end = labels.find(l => l.text === 'Time' || l.text === 'Tempo')?.y ?? 0
  const rows = new Map<number, string[]>()
  for (const l of labels) if (l.y >= top && l.y < end) rows.set(l.y, [...(rows.get(l.y) ?? []), l.text])
  return [...rows.values()]
}
type Bubble = { who: string; color: string; x: number; y: number; w: number; h: number; isMarked: boolean; lines: string[] }
/** Each bubble of the conversation: who says it, its color, its place, its lines. */
const talkIn = (source: string): Bubble[] => {
  const labels = labelsOf(source)
  return [...source.matchAll(/<use href="#wc-(tester|developer)"[^>]*\/><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*\/><rect [^>]*stroke="(#\w+)" stroke-width="([\d.]+)"/g)].map(([, who = '', ...found]) => {
    const [x = 0, y = 0, w = 0, h = 0] = found.slice(0, 4).map(Number)
    const rows = new Map<number, string[]>()
    for (const l of labels) if (l.y > y && l.y < y + h && l.x >= x && l.r <= x + w) rows.set(l.y, [...(rows.get(l.y) ?? []), l.text])
    return { who, color: found[4] ?? '', x, y, w, h, isMarked: Number(found[5]) > 1, lines: [...rows.values()].map(row => row.join(' | ')) }
  })
}
const saidIn = (source: string) => talkIn(source).map(({ who, lines }) => [who, ...lines])
const opens = (card: ReturnType<typeof cardOf>) => card.zones.map(z => [z.label, z.opens === 'worker' && z.worker])

const TWO_ROUNDS = [developer({ trialTag: { tag: { kind: 'passed' }, round: 2 } }), tester('t1', 1, -40, -36, FAILED), tester('t2', 2, -20, -8, PASSED)]

test('a tested task has its conversation after the steps: the worker at the right, its testers at the left, oldest first', () => {
  const card = cardOf('dev', TWO_ROUNDS)
  expect(saidIn(card.source)).toEqual([['developer', 'Done: to try', 'round 1'], ['tester', '2 defects, round 1 | 4 min | open'], ['developer', 'Mended: to try again', 'round 2'], ['tester', 'passed, round 2 | 12 min | open']])
  const [handedIn, failed, mended, passed] = talkIn(card.source)
  expect([handedIn, failed, mended, passed].map(b => b?.color)).toEqual(['#b79bff', '#ff8a7a', '#b79bff', '#4fd69c'])
  expect([handedIn!.x, mended!.x, handedIn!.x + handedIn!.w]).toEqual([16, 16, 378])
  expect([failed!.x, passed!.x, failed!.x + failed!.w]).toEqual([52, 52, 414])
  const labels = labelsOf(card.source)
  expect(labels.find(l => l.text === 'Steps')!.y).toBeLessThan(labels.find(l => l.text === 'Conversation')!.y)
  expect(textsOf(card.source)).not.toContain('Tester')
})

test('it speaks Italian where the panel does', () => {
  const [first, second] = TWO_ROUNDS.slice(1)
  const card = cardOf('dev', [developer({ trialTag: { tag: { kind: 'disputed' }, round: 2 } }), first!, { ...second!, ...FAILED }], { lang: 'it' })
  expect(textsOf(card.source)).toContain('Conversazione')
  expect(saidIn(card.source)).toEqual([['developer', 'Ho finito: da provare', 'giro 1'], ['tester', '2 difetti, giro 1 | 4 min | apri'], ['developer', 'Corretto: da riprovare', 'giro 2'], ['tester', '2 difetti, giro 2 | 12 min | apri'], ['developer', 'Contesta i difetti']])
})

test('the whole bubble of a tester opens its card, and the grid puts each press where the bubble is', () => {
  const card = cardOf('dev', TWO_ROUNDS)
  expect(opens(card)).toEqual([['Tester, round 1: 2 defects', 't1'], ['Tester, round 2: passed', 't2']])
  expect(card.zones.map(({ x, y, w, h }) => [x, y, w, h])).toEqual(talkIn(card.source).filter(b => b.who === 'tester').map(({ x, y, w, h }) => [x, y, w, h]))
  expect(laidOut(card.zones)).toEqual(askedFor(card.zones))
})

test('a task with no tester has no such section, nor anything to press', () => {
  const card = cardOf('dev', [developer()])
  expect(textsOf(card.source)).not.toContain('Conversation')
  expect(card.source).not.toContain('wc-tester')
  expect(card.zones).toEqual([])
})

test('a round whose tester never started is told in grey with the reason, and opens nothing', () => {
  const runs = [developer({ trialTag: { tag: { kind: 'noVerdict' }, round: 2 }, testWhy: 'it was not started: no such agent' }), tester('t1', 1, -40, -36, FAILED)]
  const card = cardOf('dev', runs)
  expect(saidIn(card.source).slice(2)).toEqual([['developer', 'Mended: to try again', 'round 2'], ['tester', 'no verdict, round 2', 'it was not started: no such agent']])
  expect(talkIn(card.source).at(-1)?.color).toBe('#b3b9c4')
  expect(opens(card)).toEqual([['Tester, round 1: 2 defects', 't1']])
})

test('of more than three rounds the last three are told, and how many came before', () => {
  const rounds = Array.from({ length: 5 }, (_, i) => tester(`t${i + 1}`, i + 1, -50 + i * 5, -48 + i * 5, FAILED))
  const card = cardOf('dev', [developer(), ...rounds])
  expect(linesUnder(card.source, 'Conversation')[0]).toEqual(['Conversation', '2 rounds before'])
  expect(saidIn(card.source).flatMap(([who, first]) => (who === 'tester' ? [first] : []))).toEqual(['2 defects, round 3 | 2 min | open', '2 defects, round 4 | 2 min | open', '2 defects, round 5 | 2 min | open'])
  expect(saidIn(card.source)[0]).toEqual(['developer', 'Mended: to try again', 'round 3'])
  expect(card.zones.map(z => z.opens === 'worker' && z.worker)).toEqual(['t3', 't4', 't5'])
  // In the card of an earlier tester its own round is among them.
  const own = cardOf('t1', [developer(), ...rounds])
  expect(saidIn(own.source).slice(0, 2)).toEqual([['developer', 'Done: to try', 'round 1'], ['tester', '2 defects, round 1 | 2 min | here']])
  expect(textsOf(own.source).join('|')).not.toContain('before')
})

test('two testers of one round share a bubble, which opens the later', () => {
  const none = { testResult: { kind: 'noVerdict' } } as const
  const card = cardOf('dev', [developer({ trialTag: { tag: { kind: 'noVerdict' }, round: 1 } }), tester('t1', 1, -40, -36, none), tester('t2', 1, -36, -30, none)])
  expect(opens(card)).toEqual([['Tester, round 1: no verdict', 't2']])
})

test('while a tester is at it its bubble says so in violet, and for how long', () => {
  const card = cardOf('dev', [developer({ state: 'running', endedAt: undefined, trialTag: { tag: { kind: 'trying' }, round: 1, testerId: 't1' } }), tester('t1', 1, -3, undefined)])
  expect(talkIn(card.source).at(-1)).toMatchObject({ who: 'tester', color: '#b79bff', lines: ['trying, round 1 | 3 min | open'] })
})

test('a dispute is the worker’s word after the defects, which stay the tester’s', () => {
  const card = cardOf('dev', [developer({ trialTag: { tag: { kind: 'disputed' }, round: 1 } }), tester('t1', 1, -40, -36, { ...FAILED, testFound: [{ grade: 'high', text: 'two rows for one order' }] })])
  expect(saidIn(card.source)).toEqual([['developer', 'Done: to try', 'round 1'], ['tester', '2 defects, round 1 | 4 min | open', 'high | two rows for one order'], ['developer', 'Disputes the defects']])
  expect(talkIn(card.source).map(b => b.color)).toEqual(['#b79bff', '#ff8a7a', '#ff8a7a'])
  const runs = [developer({ trialTag: { tag: { kind: 'disputed' }, round: 1 } }), tester('t1', 1, -40, -36, FAILED)]
  expect(saidIn(cardOf('t1', runs).source).slice(1)).toEqual([['tester', '2 defects, round 1 | 4 min | here'], ['developer', 'Disputes the defects']])
  // The row of its tester gone, that there were defects is still known.
  expect(saidIn(cardOf('dev', [developer({ trialTag: { tag: { kind: 'disputed' }, round: 1 } })]).source)).toEqual([['developer', 'Done: to try', 'round 1'], ['tester', 'defects, round 1'], ['developer', 'Disputes the defects']])
})

test('only the tester whose defects are disputed has the dispute in its card, not one set aside in the same round', () => {
  const runs = [developer({ trialTag: { tag: { kind: 'disputed' }, round: 1 } }), tester('t1', 1, -40, -36, { testResult: { kind: 'noVerdict' } }), tester('t2', 1, -30, -26, FAILED)]
  expect(saidIn(cardOf('t1', runs).source).slice(1)).toEqual([['tester', 'no verdict, round 1 | 4 min | here']])
  for (const [worker, aside] of [['t2', 'here'], ['dev', 'open']] as const) {
    expect(saidIn(cardOf(worker, runs).source).slice(1)).toEqual([['tester', `2 defects, round 1 | 4 min | ${aside}`], ['developer', 'Disputes the defects']])
  }
})

test('a pass stays what the tester said when the work changed after it, with the reason under it, in both cards', () => {
  const why = 'the work changed after the tester passed it'
  const runs = [developer({ trialTag: { tag: { kind: 'noVerdict' }, round: 1 }, testWhy: why }), tester('t1', 1, -40, -36, PASSED)]
  for (const [worker, aside] of [['dev', 'open'], ['t1', 'here']] as const) {
    const { source } = cardOf(worker, runs)
    expect(talkIn(source).at(-1)).toMatchObject({ who: 'tester', color: '#4fd69c', lines: [`passed, round 1 | 4 min | ${aside}`, why] })
    expect(labelsOf(source).find(l => l.text === why)?.fill).toBe(COLOR.quiet)
  }
  // What holds of the task is another thing, and the tile says it.
  const words = { ...CIRCUIT_WORDS.en, tester: TEST_TAG_WORDS.en }
  expect(boardOf(TASKS, runs, words).chips[0]?.tester?.label).toBe('no verdict')
})

test('why there is no verdict is told in the bubble, in two lines at most, and only where it is known', () => {
  const why = 'not trusted. Two in a row were wrong on known pieces (the last on p04): the test brief is not clear, and so on for longer than two lines of the narrow card can hold'
  const runs = (testWhy?: string) => [developer({ trialTag: { tag: { kind: 'noVerdict' }, round: 1 }, ...(testWhy ? { testWhy } : {}) }), tester('t1', 1, -40, -36, { testResult: { kind: 'noVerdict' } })]
  const [title, ...lines] = talkIn(cardOf('dev', runs(why)).source).at(-1)!.lines
  expect(title).toBe('no verdict, round 1 | 4 min | open')
  expect(lines).toHaveLength(2)
  expect(lines[0]).toMatch(/^not trusted\. Two in a row/)
  expect(lines[1]).toMatch(/…$/)
  expect(talkIn(cardOf('dev', runs()).source).at(-1)?.lines).toEqual([title])
})

const FOUND = [{ grade: 'high', text: 'two rows for one order' }, { grade: 'medium', text: 'a loose label' }, { grade: 'low', text: 'a gap' }] as const
const EIGHT = Array.from({ length: 8 }, (_, i) => ({ grade: i < 2 ? 'high' : 'low', text: `defect ${i + 1}` }) as const)

test('of what a tester found its developer’s card has three, high first, and how many more', () => {
  const lines = (found: CircuitRun['testFound'], lang: 'en' | 'it' = 'en') => talkIn(cardOf('dev', [developer(), tester('t1', 1, -40, -36, { ...FAILED, testFound: found })], { lang }).source).at(-1)!.lines.slice(1)
  expect(lines(FOUND)).toEqual(['high | two rows for one order', 'medium | a loose label', 'low | a gap'])
  expect(lines(EIGHT)).toEqual(['high | defect 1', 'high | defect 2', 'low | defect 3', 'and 5 more'])
  expect(lines(EIGHT.slice(0, 4), 'it')).toEqual(['alto | defect 1', 'alto | defect 2', 'basso | defect 3', 'e un altro'])
})

test('a tester’s card has the work it tries, then the whole conversation: all it found, and of the others the first line', () => {
  const runs = [developer(), tester('t1', 1, -40, -36, { ...FAILED, testFound: FOUND }), tester('t2', 2, -30, -25, { ...FAILED, testFound: EIGHT }), tester('t3', 3, -20, -12, { ...PASSED, testFound: [{ grade: 'low', text: 'a gap' }] })]
  const card = cardOf('t2', runs)
  expect(linesUnder(card.source, 'Tries the work of').slice(0, 3)).toEqual([['Tries the work of'], ['A', 'Orders', 'open'], ['Conversation']])
  const testers = talkIn(card.source).filter(b => b.who === 'tester')
  expect(testers.map(b => b.lines)).toEqual([['2 defects, round 1 | 4 min | open'],
    ['2 defects, round 2 | 5 min | here', 'high | defect 1', 'high | defect 2', ...[3, 4, 5, 6, 7, 8].map(n => `low | defect ${n}`)], ['passed, round 3 | 8 min | open']])
  expect(testers.map(b => b.isMarked)).toEqual([false, true, false])
  expect(opens(card)).toEqual([['A: Orders', 'dev'], ['Tester, round 1: 2 defects', 't1'], ['Tester, round 3: passed', 't3']])
  expect(laidOut(card.zones)).toEqual(askedFor(card.zones))
})

test('a row that an earlier version saved says its verdict, with no list of what it found', () => {
  expect(saidIn(cardOf('t1', [developer(), tester('t1', 1, -40, -36, PASSED)]).source)).toEqual([['developer', 'Done: to try', 'round 1'], ['tester', 'passed, round 1 | 4 min | here']])
  // Neither its round nor its result was kept: the first is by its place, the other in the worker's row.
  const bare = tester('t1', 1, -40, -36, { testRound: undefined })
  expect(saidIn(cardOf('dev', [developer({ trialTag: { tag: { kind: 'defects', highCount: 1 } } }), bare]).source).at(-1)).toEqual(['tester', '1 defect, round 1 | 4 min | open'])
})

// Worker `dev` was on Orders, which `t1` tried, and is on Export now.
const MOVED_ON = [developer({ isLive: false }), run('dev', 'Export', { startedAt: AT - 4 * MIN }), tester('t1', 1, -40, -36, { ...PASSED, testFound: [] })]

test('whose worker has gone on to another task, a tester opens the work it tried, with none of the actions of the other', () => {
  const own = cardOf('t1', MOVED_ON)
  expect(own.zones).toMatchObject([{ label: 'A: Orders', worker: 'dev', startedAt: AT - 60 * MIN }])
  const trailOf = () => trail({ last: [{ kind: 'edit', what: 'export.ts' }] })
  const past = cardOf('dev', MOVED_ON, { startedAt: AT - 60 * MIN, trailOf })
  expect(past.alt).toContain('Orders')
  expect(saidIn(past.source).at(-1)).toEqual(['tester', 'passed, round 1 | 4 min | open'])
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
  expect(saidIn(card.source)).toEqual([['developer', 'Done: to try', 'round 1'], ['tester', 'passed, round 1 | 4 min | here']])
  expect(card.zones).toEqual([])
})

const RESULTS: [string, NonNullable<CircuitRun['testResult']>, TestTag, string, string][] = [
  ['passed', { kind: 'passed' }, { kind: 'passed' }, 'passed', '#4fd69c'],
  ['failed', { kind: 'defects', highCount: 2 }, { kind: 'defects', highCount: 2 }, '2 defects', '#ff8a7a'],
  ['gave no verdict', { kind: 'noVerdict' }, { kind: 'noVerdict' }, 'no verdict', '#b3b9c4'],
  ['was set aside', { kind: 'untrusted' }, { kind: 'untrusted' }, 'not trusted', '#b3b9c4'],
]
for (const [name, testResult, tag, word, color] of RESULTS) {
  test(`the tile, the developer's card and the tester's own agree on a tester that ${name}`, () => {
    const runs = [developer({ trialTag: { tag, round: 1 } }), tester('t1', 1, -40, -36, { testResult, note: 'delivered' })]
    const words = { ...CIRCUIT_WORDS.en, tester: TEST_TAG_WORDS.en }
    const board = circuit(boardOf(TASKS, runs, words), 430, { ...PLAIN, lead: '', words, shell: 'egg' }, AT)!.source
    const own = cardOf('t1', runs)
    expect(labelsOf(board).filter(l => l.text === word).map(l => l.fill)).toContain(color)
    for (const { source } of [cardOf('dev', runs), own]) expect(labelsOf(source).filter(l => l.text === `${word}, round 1`).map(l => l.fill)).toEqual([color])
    // The state and the line on the screen, in the frame's own color.
    expect(labelsOf(own.source).filter(l => l.text.trim() === word).map(l => l.fill)).toEqual([color, color])
    expect(own.source).toContain(`stroke="${color}" stroke-width="1.500"`)
    expect(own.alt).toContain(word)
    expect(textsOf(own.source).join('|')).not.toContain('delivered')
  })
}

test('an ended tester that an earlier version saved with no result says what the tile and its developer’s card say', () => {
  const kinds = [[{ kind: 'passed' }, 'passed'], [{ kind: 'defects', highCount: 3 }, '3 defects'], [undefined, 'no verdict']] as const
  for (const [tag, word] of kinds) {
    const runs = [developer(tag ? { trialTag: { tag, round: 1 } } : {}), tester('t1', 1, -40, -36)]
    expect(saidIn(cardOf('dev', runs).source).at(-1)?.[1]).toBe(`${word}, round 1 | 4 min | open`)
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

test('where the second tester of a round never started, its bubble opens nobody and the one set aside does not say why', () => {
  const trialTag = { tag: { kind: 'noVerdict' }, round: 1, isUnstarted: true } as const
  const runs = [developer({ trialTag, testWhy: 'it was not started: no such agent' }), tester('t1', 1, -40, -36, { testResult: { kind: 'noVerdict' } })]
  const card = cardOf('dev', runs)
  expect(saidIn(card.source).at(-1)).toEqual(['tester', 'no verdict, round 1', 'it was not started: no such agent'])
  expect(card.zones).toEqual([])
  expect(textsOf(cardOf('t1', runs).source).join('|')).not.toContain('not started')
  const words = { ...CIRCUIT_WORDS.en, tester: TEST_TAG_WORDS.en }
  const { zones } = circuit(boardOf(TASKS, runs, words), 430, { ...PLAIN, lead: '', words, shell: 'egg' }, AT)!
  expect(zones.find(z => z.key === 'tester:task:1')).toMatchObject({ worker: 'dev' })
})

test('a tester with no verdict says why on its own card, where the last of the round', () => {
  const none = { testResult: { kind: 'noVerdict' } } as const
  const runs = [developer({ trialTag: { tag: { kind: 'noVerdict' }, round: 1 }, testWhy: 'it was not over in 15 minutes' }), tester('t1', 1, -40, -36, none), tester('t2', 1, -30, -15, none)]
  expect(saidIn(cardOf('t2', runs).source).at(-1)).toEqual(['tester', 'no verdict, round 1 | 15 min | here', 'it was not over in 15 minutes'])
  // The one set aside tells its own part, in the place of the later one's.
  expect(saidIn(cardOf('t1', runs).source).at(-1)).toEqual(['tester', 'no verdict, round 1 | 4 min | here'])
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
      const bubbles = talkIn(card.source)
      expect(bubbles.map(b => b.who)).toEqual(['developer', 'tester', 'developer', 'tester', 'developer', 'tester'])
      // No word of the conversation is out of its bubble, and every one has its first line whole.
      const [top, bottom] = [bubbles[0]!.y, bubbles.at(-1)!.y + bubbles.at(-1)!.h]
      expect(bubbles.flatMap(b => b.lines.flatMap(line => line.split(' | '))).length).toBe(labelsOf(card.source).filter(l => l.y > top && l.y < bottom).length)
      expect(bubbles.filter(b => b.lines[0]!.includes('…'))).toEqual([])
      expect(bubbles.slice(1).filter((b, i) => b.y < bubbles[i]!.y + bubbles[i]!.h)).toEqual([])
      for (const z of card.zones) {
        expect(z.x + z.w).toBeLessThanOrEqual(W)
        expect(z.y + z.h).toBeLessThanOrEqual(card.hover!.top)
      }
    }
  })
}
