import { expect, test } from 'claude-code/testing'

import type { TaskRuling } from '../types'
import { AT, done, labelsOf, MIN, run, task, textsOf, troubles } from './drawings.fixture'
import type { SeenPicture } from './ruling-pictures'
import { boxOf, openingOf, pictureShelf, ruledTaskOf, rulingView } from './ruling-view'
import type { RuledTask } from './ruling-view'
import { RULED_WORDS } from './ruling-words'

const ruling = (over: Partial<TaskRuling> = {}): TaskRuling => ({ title: 'Orders', outcome: 'kept', why: 'The chain covered it.', left: 'the elbow', at: AT, ...over })
const taskOf = (over: Partial<TaskRuling> = {}, name = '4. Orders'): RuledTask => ({ name, facts: { ruling: ruling(over), isPassed: false } })
const seen = (over: Partial<Extract<SeenPicture, { png: string }>> = {}): SeenPicture => ({ file: 'C:/shots/with.png', says: 'With the chain', png: 'AAAA', width: 1280, height: 720, isChanged: false, ...over })
const viewOf = (pictures: SeenPicture[], W = 430, lang: 'en' | 'it' = 'en', of = taskOf()) => rulingView(of, pictures, W, RULED_WORDS[lang], lang)

// The height of a row of the app is not known: from 16 to 20 pixels, with a column of 8.
for (const [width, height] of [[1280, 720], [700, 900], [430, 932], [4096, 300]] as const) for (const W of [240, 430, 900]) {
  test(`a picture of ${width} by ${height} takes the width of a panel of ${W}, in a box of its proportions`, () => {
    const { columns, rows } = boxOf({ width, height }, W)
    expect(columns).toBe(Math.min(255, Math.floor(W / 8)))
    for (const row of [16, 18, 20]) {
      const drawnW = Math.min(columns * 8, rows * row * width / height)
      expect(drawnW).toBeGreaterThan(columns * 8 * .8)
    }
  })
}

test('a picture too tall for the rows there can be is narrower, and every box is of 1 to 255 cells', () => {
  const tall = boxOf({ width: 300, height: 4096 }, 900)
  expect(tall.rows).toBe(Math.min(255, tall.rows))
  expect(tall.rows).toBeGreaterThan(240)
  expect(Math.abs(tall.rows * 18 / (tall.columns * 8) / (4096 / 300) - 1)).toBeLessThan(.05)
  expect(boxOf({ width: 4096, height: 1 }, 240)).toEqual({ columns: 30, rows: 1 })
  expect(boxOf({ width: 1, height: 4096 }, 240)).toEqual({ columns: 1, rows: 255 })
})

for (const W of [240, 430, 900]) for (const lang of ['en', 'it'] as const) test(`the view says the task, the word, why and what is left at ${W} in ${lang}, all of it`, () => {
  const why = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ')
  const { head } = viewOf([], W, lang, taskOf({ why }, '4. The whirl: right arm, fist and chain solved again'))
  const words = textsOf(head.source)
  expect(words.join(' ')).toBe(`4. The whirl: right arm, fist and chain solved again ${lang === 'en' ? 'kept' : 'tenuto'} ${why} ${lang === 'en' ? 'Left' : 'Resta'}: the elbow`)
  expect(labelsOf(head.source).find(l => l.text === (lang === 'en' ? 'kept' : 'tenuto'))!.fill).toBe('#8fc4ff')
  expect(troubles(head.source, W)).toEqual([])
  expect(Math.max(...labelsOf(head.source).map(l => l.bottom))).toBeLessThan(head.height)
})

test('the pictures come in order, each with its words under it, or the name of its file', () => {
  const { pictures } = viewOf([seen(), seen({ file: 'C:\\shots\\without.png', says: undefined, png: 'BBBB', width: 700, height: 900 })])
  expect(pictures.map(({ png, alt, caption }) => [png, alt, textsOf(caption.source)])).toEqual([['AAAA', 'With the chain', ['With the chain']], ['BBBB', 'without.png', ['without.png']]])
  expect(pictures.map(({ columns, rows }) => [columns, rows])).toEqual([[53, 13], [53, 30]])
})

const NOTES: [name: string, seen: SeenPicture, en: string[], it: string[]][] = [
  ['changed since', seen({ isChanged: true }), ['With the chain', 'The file has changed since the decision.'], ['With the chain', 'Il file è cambiato dopo la decisione.']],
  ['gone', { file: '/shots/a.png', says: 'The page', fault: 'unreadable' }, ['The page', '/shots/a.png', 'The file is gone, or cannot be read.'], ['The page', '/shots/a.png', 'Il file non c\'è più, o non si legge.']],
  ['gone, with no words', { file: '/shots/a.png', fault: 'unreadable' }, ['/shots/a.png', 'The file is gone, or cannot be read.'], ['/shots/a.png', 'Il file non c\'è più, o non si legge.']],
]
for (const [name, one, en, it] of NOTES) test(`under a picture ${name} a line says so`, () => {
  for (const [lang, said] of [['en', en], ['it', it]] as const) {
    const [shown] = viewOf([one], 430, lang).pictures
    expect(textsOf(shown!.caption.source)).toEqual(said)
    expect(shown!.png).toBe('fault' in one ? undefined : 'AAAA')
  }
})

test('one that is no PNG any more gives its path whole and why, and the pictures after it are shown', () => {
  const path = 'C:/work/a-long-name/of/a/folder/that/does/not/fit/in/one/line/shot-07.png'
  const { pictures: [bad, good] } = viewOf([{ file: path, says: 'The page', fault: 'notPng' }, seen()], 240)
  const words = textsOf(bad!.caption.source)
  expect(words.join('')).toContain(path)
  expect(words.join(' ')).toContain('It can no longer be shown')
  expect(troubles(bad!.caption.source, 240)).toEqual([])
  expect([bad!.png, good!.png]).toEqual([undefined, 'AAAA'])
})

// ---------------------------------------------------------------------------
// Whose ruling, and when its files are read.

test('the view is of the task of the card it came from, with its number on the board', () => {
  const ruled = { ruling: ruling() }
  const runs = [run('dev', 'Orders', { ...done(-60, -5), ruled }), run('t', 'Tester · Orders', { testOf: 'orders', testWorker: 'dev', testRound: 1, ...done(-40, -30), ruled }), run('other', 'Export', done(-60, -5))]
  const tasks = [task('Export'), task('Orders')]
  expect(ruledTaskOf({ worker: 'dev', startedAt: AT - 60 * MIN }, tasks, runs)).toMatchObject({ name: '2. Orders', facts: { ruling: ruling() } })
  expect(ruledTaskOf({ worker: 't' }, tasks, runs)?.name).toBe('2. Orders')
  expect(ruledTaskOf({ worker: 'dev' }, [], runs)?.name).toBe('Orders')
  expect([ruledTaskOf({ worker: 'other' }, tasks, runs), ruledTaskOf({ worker: 'gone' }, tasks, runs), ruledTaskOf({ worker: 'dev', startedAt: 1 }, tasks, runs)]).toEqual([undefined, undefined, undefined])
})

test('the files of an open view are read once; another opening, other pictures or a view closed have them read again', async () => {
  const shelf = pictureShelf()
  let looks = 0
  const look = async (): Promise<SeenPicture[]> => { looks += 1; return [] }
  const [A, B] = [[{ file: '/a.png' }], [{ file: '/b.png' }]]
  await Promise.all([shelf.seenIn(openingOf(1, A), look), shelf.seenIn(openingOf(1, A), look)])
  expect(looks).toBe(1)
  await shelf.seenIn(openingOf(2, A), look)
  await shelf.seenIn(openingOf(2, B), look)
  expect(looks).toBe(3)
  shelf.clear()
  await shelf.seenIn(openingOf(2, B), look)
  expect(looks).toBe(4)
})
