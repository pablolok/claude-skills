// The orchestrator's word in the worker's card and in the tester's: the last bubble of their conversation, as wide as the section. Pure.
import type { CircuitRun, CircuitWords } from './circuit'
import type { Ruled } from './ruling'
import { RULED_WORDS, ruledTag } from './ruling-words'
import { currentOf, inOrder } from './run-order'
import { COLOR, flat, rect, sizeIn, text, widthOf, wrapped } from './sketch'
import { standingTest, testersOf, testsIn, triedBy } from './test-rounds'
import { norm } from './text'
import type { Zone } from './zones'

/** `isPassed`: its tester passed the work. `redoneBy`: the run that shows how the task that does it again goes, when somebody took it. */
export type RulingFacts = Ruled & { isPassed: boolean; redoneBy?: CircuitRun }

/** What was decided of the work a card is about. A tester's card says what its developer's does, and alone what it knows itself. */
export const rulingFacts = (run: CircuitRun, runs: readonly CircuitRun[]): RulingFacts | undefined => {
  const tests = testsIn(runs)
  const developer = run.testOf === undefined ? run : triedBy(run, tests)?.developer
  const { ruled } = developer ?? run
  if (!ruled) return undefined
  const { by } = ruled.ruling
  const redoneBy = by === undefined ? undefined : currentOf(inOrder(runs.filter(one => one.testOf === undefined && one.key === norm(by))))
  const said = developer ? standingTest(developer, testersOf(developer, tests))?.tag : run.testResult
  return { ...ruled, isPassed: said?.kind === 'passed', ...(redoneBy ? { redoneBy } : {}) }
}

const PAD = 16
const INSIDE = 10
const LINE = { size: 11.5 }
const TITLE_SIZES = [11.5, 11, 10.5]
const LINE_H = 16
const FIRST_LINE = 18
const FOOT = 10
const WHY_LINES = 4
const LEFT_LINES = 3
const OPEN = { h: 18, gap: 6, pad: 8 }

export const drawRuling = (facts: RulingFacts, { W, above: y }: { W: number; above: number }, { ruling: words = RULED_WORDS.en }: Pick<CircuitWords, 'ruling'>): { body: string; bottom: number; zones: Zone[] } => {
  const { ruling: { why, left, pictures = [] }, isPassed, redoneBy } = facts
  const { word, color } = ruledTag(facts, isPassed, words)
  const [w, x] = [W - 2 * PAD, PAD + INSIDE]
  const room = w - 2 * INSIDE
  const said = `${words.by}: ${word}`
  const lines = [...wrapped(flat(why), room, WHY_LINES, LINE).map(line => ({ line, fill: COLOR.text })),
    ...wrapped(left ? `${words.left}: ${flat(left)}` : '', room, LEFT_LINES, LINE).map(line => ({ line, fill: COLOR.quiet }))]
  const shown = pictures.length ? words.pictures(pictures.length) : undefined
  const press = shown ? `${shown} · ${words.open}` : redoneBy ? words.open : ''

  const top = y + FIRST_LINE
  const last = top + LINE_H * lines.length
  const h = last + FOOT - y + (press ? OPEN.gap + OPEN.h - 2 : 0)
  const pressW = widthOf(press, LINE) + 2 * OPEN.pad
  const pressY = y + h - FOOT - OPEN.h + 2
  const place = { key: 'ruling', label: [said, shown].filter(Boolean).join(', '), x: PAD, y, w, h }
  return { bottom: y + h,
    body: rect(PAD, y, w, h, COLOR.tile, ` rx="6" stroke="${color}" stroke-width="2"`)
      + text(x, top, said, { size: sizeIn(said, room, TITLE_SIZES, { isBold: true }), isBold: true, fill: color })
      + lines.map(({ line, fill }, i) => text(x, top + LINE_H * (i + 1), line, { ...LINE, fill })).join('')
      + (press && rect(x, pressY, pressW, OPEN.h, COLOR.track, ' rx="5"') + text(x + pressW / 2, pressY + 13, press, { ...LINE, fill: COLOR.model, end: 'middle' })),
    zones: shown ? [{ ...place, opens: 'pictures' }]
      : redoneBy ? [{ ...place, opens: 'worker', worker: redoneBy.worker, startedAt: redoneBy.startedAt }] : [] }
}
