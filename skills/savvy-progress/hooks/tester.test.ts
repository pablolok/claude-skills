import { expect, test } from 'claude-code/testing'

import type { AgentRun, OpenWork, TesterAnswer, Trial, TrialOutcome } from '../types'
import type { Judgement } from './tester'
import { answered, defectCount, handedIn, isDisputing, isOwnLaunch, judged, keyFrom, keyPathOf, lostKeyLines, notTried, orphanTesters, outcomeToTell, promptOf, refusalOf, reportLine, roundUnderRepair, roundUnderWay, stepAfter, TESTER_WORDS, testerModeOf, trialKept, trialTagOf } from './tester'

const MINUTE = 60_000
const said = (text: string): TesterAnswer => ({ status: 'completed', text })
const EN = TESTER_WORDS.en
/** So many changes, all of them sure ones. */
const made = (count: number) => ({ possible: count, sure: count })

// ---------------------------------------------------------------------------
// The verdict.

const VERDICTS: [name: string, text: string, kind: string][] = [
  ['as asked', 'VERDICT: PASS\nNothing found.', 'passed'],
  ['a failure as asked', 'VERDICT: FAIL\n1. high', 'failed'],
  ['in small letters', 'verdict: pass', 'passed'],
  ['in bold', '**VERDICT: FAIL**', 'failed'],
  ['with the word alone in bold', '**Verdict:** PASS.', 'passed'],
  ['as a heading, after an opening', 'I tried it all.\n\n## VERDICT: FAIL\n\nDefects', 'failed'],
  ['with a remark after it', 'VERDICT: FAIL (2 defects)', 'failed'],
  ['with Windows line ends', 'VERDICT: PASS\r\nfine\r\n', 'passed'],
  ['twice: the first counts', 'VERDICT: FAIL\nthen\nVERDICT: PASS', 'failed'],
  ['both words in one line are no verdict', 'I cannot say VERDICT: PASS or FAIL', 'noVerdict'],
  ['the two forms copied from the prompt are none either', 'VERDICT: PASS or VERDICT: FAIL', 'noVerdict'],
  ['a pass over a high defect: a high one always fails', 'VERDICT: PASS\n1. low: a gap\n2. high: two rows', 'failed'],
  ['a pass whose high defects are none', 'VERDICT: PASS\n- high: none\n- low: none', 'passed'],
  ['a pass that counts no high defect', 'VERDICT: PASS\n- High: 0\n- Medium: 0', 'passed'],
  ['a pass where high is a doubt', 'VERDICT: PASS\n\nDoubts\nhigh: perhaps two rows', 'passed'],
  ['a pass where high is half a word', 'VERDICT: PASS\n- High-resolution pictures load', 'passed'],
  ['the word in a sentence', 'My verdict is that it should PASS', 'noVerdict'],
  ['an empty answer', '', 'noVerdict'],
]
for (const [name, text, kind] of VERDICTS) test(`the verdict: ${name}`, () => expect(judged(said(text)).kind).toBe(kind))

for (const [name, text, count] of [
  ['only high before Doubts', 'VERDICT: FAIL\r\n**Defects**\r\n1. **High:** a stale title\r\n2. [medium] — a blank row\r\n3. Low: a small gap\r\n**Doubts**\r\n- high: perhaps the rest', 1],
  ['one defect with a continuation', 'VERDICT: FAIL\n- high: a stale title\n  It is visible after reopening.', 1],
  ['an incomplete list', 'VERDICT: FAIL\n1. high: a stale title\n2. an ungraded blank row', undefined],
  ['bare verdict', 'VERDICT: FAIL', undefined],
  ['a failure with medium and low only', 'VERDICT: FAIL\n- medium: a loose label\n- low: a gap', undefined],
  ['a pass over a high one', 'VERDICT: PASS\n1. high: two rows\n2. low: a gap', 1],
  ['a pass with listed defects', 'VERDICT: PASS\n- medium: a loose label\n- low: a gap', undefined],
] as const) test(`defect count: ${name}`, () => expect(defectCount(text)).toBe(count))

test('with a key only explicitly identified new high defects count', () => {
  const header = 'VERDICT: FAIL\np04 FAIL\np12 FAIL\np13 PASS\n'
  expect(defectCount(header + '1. high, p04: the known title\n2. high, p12: a new blank row\n3. medium, p13: a loose label', ['p04'])).toBe(1)
  expect(defectCount(header + '1. high: a blank row', ['p04'])).toBeUndefined()
})

test('the defects are the whole answer, and with no key no piece is a known one', () => {
  expect(judged(said('VERDICT: FAIL\n1. high: two rows\n\nDoubts: none\n'))).toEqual({ kind: 'failed', defects: 'VERDICT: FAIL\n1. high: two rows\n\nDoubts: none', known: [] })
})

test('a pass over a high defect goes back with its defects', () => {
  expect(judged(said('VERDICT: PASS\n1. high: two rows'))).toEqual({ kind: 'failed', defects: 'VERDICT: PASS\n1. high: two rows', known: [] })
})

test('an answer with no verdict line gives its text as the reason', () => {
  expect(judged(said('The server did not start.\n'))).toEqual({ kind: 'noVerdict', why: 'noLine', said: 'The server did not start.' })
})

test('a tester that was stopped or failed has no verdict, whatever it had written', () => {
  expect(judged({ status: 'stopped', text: '' })).toEqual({ kind: 'noVerdict', why: 'stopped' })
  expect(judged({ status: 'failed', text: 'VERDICT: PASS' })).toEqual({ kind: 'noVerdict', why: 'failed', said: 'VERDICT: PASS' })
})

// ---------------------------------------------------------------------------
// The key.

test('the key is beside the brief, under its name', () => {
  expect(keyPathOf('F:/work/poses.md')).toBe('F:/work/poses.key')
  expect(keyPathOf('F:\\work.d\\poses')).toBe('F:\\work.d\\poses.key')
  expect(keyPathOf('/tmp/v1.2/poses.test.md')).toBe('/tmp/v1.2/poses.test.key')
})

test('a key has a line a piece, with comments and empty lines left out', () => {
  expect([...keyFrom('# mixed in\r\n\r\np04 fault\r\n  P13   GOOD  # accepted in June\r\np20 perhaps\r\nbig arm fault')]).toEqual([['p04', 'fault'], ['p13', 'good'], ['big arm', 'fault']])
  expect(keyFrom('').size).toBe(0)
})

test('the lines of a key that name a piece and are not understood are counted, comments and empty lines are not', () => {
  expect(lostKeyLines('# mixed in\r\n\r\np04 fault\r\np20 perhaps\r\np21\r\n  # good\r\np13 good # June')).toBe(2)
})

// ---------------------------------------------------------------------------
// What a pass carries.

const label = { grade: 'medium', text: 'the label is loose' }
for (const [name, text, slight] of [
  ['listed under a pass', 'VERDICT: PASS\n\n**Defects**\n1. **Medium:** the label is loose\n2. low: a gap', [label, { grade: 'low', text: 'a gap' }]],
  ['among prose, one with its own list and one with a table under it', 'VERDICT: PASS\n\nI ran 60 cases.\n\n- **Errors:** all fine.\n\n**Defect**\n- **Low:** half cents:\n  - Did: 10.05\n  - Saw: 13.95\n\n| a | b |\n\n**Doubts**\n- low: perhaps more',
    [{ grade: 'low', text: 'half cents: Did: 10.05 Saw: 13.95' }]],
  ['none', 'VERDICT: PASS\nNothing found.', undefined],
  ['said to be none', 'VERDICT: PASS\n- medium: none\n- low: none found.', undefined],
  ['under a FAIL with none of them high', 'VERDICT: FAIL\n1. medium: the label is loose', [label]],
  ['the same with pieces that all passed', 'VERDICT: FAIL\np01 PASS\np02 PASS\n\nDefects\n1. medium: the label is loose\n\nDoubts\nhigh, perhaps', [label]],
  ['the same with the steps in a list under it', 'VERDICT: FAIL\n\n**Defect**\n\n- **Medium**: the label is loose\n  - Did: opened it', [{ grade: 'medium', text: 'the label is loose Did: opened it' }]],
] as const) test(`the slight defects of a pass: ${name}`, () => expect(judged(said(text))).toEqual({ kind: 'passed', ...(slight ? { slight } : {}) }))

for (const [name, text] of [
  ['one is high', 'VERDICT: FAIL\n1. medium: a loose label\n2. high: two rows'],
  ['one has no grade', 'VERDICT: FAIL\n1. medium: a loose label\n2. two rows for one order'],
  ['prose comes before them', 'VERDICT: FAIL\nThe total is wrong.\n1. low: a gap'],
  ['the verdict has a remark', 'VERDICT: FAIL, the total is wrong\n1. low: a gap'],
  ['a piece failed', 'VERDICT: FAIL\np01 PASS\np02 FAIL\n1. medium: a loose label'],
  ['the only ones are none', 'VERDICT: FAIL\n- medium: none'],
  ['nothing is listed', 'VERDICT: FAIL'],
]) test(`a FAIL stays one when ${name}`, () => expect(judged(said(text ?? '')).kind).toBe('failed'))

test('with a key a pass carries the slight defects of the new pieces alone', () => {
  const answer = said('VERDICT: FAIL\np01 PASS\np04 FAIL\np13 PASS\n\nDefects\n1. high, p04: a wrung arm\n2. medium, p13: a dark floor\n3. low, p01: a loose lace')
  expect(judged(answer, keyFrom('p04 fault\np13 good'))).toEqual({ kind: 'passed', slight: [{ grade: 'low', text: 'p01: a loose lace' }] })
})

const KEY = keyFrom('p04 fault\np13 good')
const pieces = (...lines: string[]): TesterAnswer => said(['VERDICT: FAIL', ...lines, '', '1. high, p04: the arm is wrung'].join('\n'))

const KEYED: [name: string, answer: TesterAnswer, kind: string][] = [
  ['the known ones right and the new ones passed: a pass, though the whole reads FAIL', pieces('p01 PASS', 'p04 FAIL', 'p13 PASS'), 'passed'],
  ['a new one failed', pieces('p01 PASS', 'p02 FAIL', 'p04 FAIL', 'p13 PASS'), 'failed'],
  ['a fault passed', pieces('p01 PASS', 'p04 PASS', 'p13 PASS'), 'untrusted'],
  ['a good one failed', pieces('p01 PASS', 'p04 FAIL', 'p13 FAIL'), 'untrusted'],
  ['a known one not listed', pieces('p01 PASS', 'p04 FAIL'), 'untrusted'],
  ['the key first: a wrong tester is set aside even with a new one failed', pieces('p01 FAIL', 'p04 PASS', 'p13 PASS'), 'untrusted'],
  ['no new one listed', pieces('p04 FAIL', 'p13 PASS'), 'noVerdict'],
  ['no verdict line: something stopped it', said('p01 PASS\np04 FAIL\np13 PASS'), 'noVerdict'],
  ['the whole reads PASS with a new one failed', said('VERDICT: PASS\np01 FAIL\np04 FAIL\np13 PASS'), 'failed'],
  ['written as a list, in bold, with a remark', pieces('- **p01** PASS', '- **p04**: FAIL - wrung arm', '- `P13` — PASS'), 'passed'],
  ['written as a table', pieces('| piece | verdict |', '|---|---|', '| p01 | PASS |', '| p04 | FAIL |', '| p13 | PASS |'), 'passed'],
  ['under a heading, with empty lines between', pieces('', '## Pieces', '', '1. p01 PASS', '', '2. p04 FAIL', '', '3. p13 PASS'), 'passed'],
  ['a name that holds the word of a verdict: the last one counts', pieces('Search PASS filter FAIL', 'p04 FAIL', 'p13 PASS'), 'failed'],
  ['the same the other way round', pieces('Search FAIL notice PASS', 'p04 FAIL', 'p13 PASS'), 'passed'],
  ['a name that ends with the word of a verdict', pieces('Season PASS: FAIL', 'p04 FAIL', 'p13 PASS'), 'failed'],
  ['a remark that holds the word of a verdict', pieces('p02 FAIL: the total should PASS 10', 'p04 FAIL - not PASS', 'p13 PASS.'), 'failed'],
  ['a remark not set off from the verdict', pieces('p02 FAIL as seen', 'p04 FAIL', 'p13 PASS'), 'failed'],
  ['a new one failed under a second heading', pieces('## Known', 'p04 FAIL', 'p13 PASS', '', '## The others', 'p01 PASS', 'p02 FAIL'), 'failed'],
  ['a new one failed after some prose', pieces('p01 PASS', 'p04 FAIL', 'I then opened the rest again.', 'p13 PASS', 'p02 FAIL'), 'failed'],
  ['a piece whose name begins as a grade does', pieces('p04 FAIL', 'Low-poly tree PASS', 'p13 PASS', 'p02 FAIL'), 'failed'],
  ['prose after the list that holds the word', pieces('p01 PASS', 'p04 FAIL', 'p13 PASS', '', 'I opened them all again.', 'Every FAIL was there both times.'), 'passed'],
  ['the pieces after the defects', said('VERDICT: FAIL\nDefects\n1. high, p04: the arm is wrung\n\nPieces\np01 PASS\np04 FAIL\np13 PASS'), 'passed'],
  ['a pass over a high defect of a new one: the pieces decide', said('VERDICT: PASS\np01 PASS\np04 FAIL\np13 PASS\n1. high, p01: the arm is wrung'), 'passed'],
]
for (const [name, answer, kind] of KEYED) test(`with a key: ${name}`, () => expect(judged(answer, KEY).kind).toBe(kind))

test('a defect told in words after the pieces is no piece of its own', () => {
  expect(judged(said('VERDICT: FAIL\np01 PASS\np04 FAIL\np13 PASS\nDefects\nhigh, p04 FAIL as seen'), KEY).kind).toBe('passed')
})

for (const [name, line] of [
  ['a title with the word', '## Defects of the new ones'], ['a graded defect', '1. **High**, p04: seen from behind'], ['doubts', 'Doubts'],
] as const) test(`the pieces end at ${name}`, () => {
  expect(judged(said(`VERDICT: FAIL\np01 PASS\np04 FAIL\np13 PASS\n${line}\nThe far arm reads FAIL`), KEY).kind).toBe('passed')
})

test('a verdict set aside names the known pieces it was wrong on', () => {
  expect(judged(pieces('p01 PASS', 'p04 PASS'), KEY)).toEqual({ kind: 'untrusted', missed: ['p04', 'p13'] })
})

test('the prompt names the brief, never the key, and asks for every piece only where there is a key', () => {
  const brief = 'F:/work/poses.md'
  expect(promptOf(brief, false)).toContain(brief)
  expect(promptOf(brief, false)).not.toContain('every piece')
  expect(promptOf(brief, true)).toContain('every piece the brief names, each on a line of its own')
  expect(promptOf(brief, true)).not.toContain('key')
})

// ---------------------------------------------------------------------------
// What a hand-in does.

const running = (trial: Trial = { rounds: 0 }, at = 1000): Trial => {
  const next = handedIn(trial, made(4), at)
  if (next.kind !== 'due') throw new Error(`no tester is due: ${next.kind}`)
  return next.trial
}
const FAILED: Judgement = { kind: 'failed', defects: 'D', known: [] }

test('the first hand-in starts the first round', () => {
  const run = { round: 1, startedAt: 1000, changesAt: 0, sureAt: 0 }
  expect(handedIn(undefined, made(0), 1000)).toEqual({ kind: 'due', run, trial: { rounds: 0, run } })
})

test('a hand-in while a tester is at it waits for that one', () => {
  expect(handedIn(running(), made(9), 2000)).toMatchObject({ kind: 'open', run: { round: 1, startedAt: 1000 } })
})

test('a pass counts its round, and holds until something changes', () => {
  const { trial } = answered(running(), { kind: 'passed' }, made(4), 2000)
  expect(trial).toEqual({ rounds: 1, outcome: { kind: 'passed', round: 1 }, changesAt: 4, sureAt: 4 })
  expect(handedIn(trial, made(4), 3000)).toMatchObject({ kind: 'settled', outcome: { kind: 'passed', round: 1 } })
  expect(handedIn(trial, made(5), 3000)).toMatchObject({ kind: 'due', run: { round: 2 } })
})

test('defects go back twice, and to the orchestrator the third time', () => {
  const first = answered(running(), FAILED, made(4), 0).trial
  const second = answered(running({ ...first, changesAt: 0 }), FAILED, made(4), 0).trial
  const third = answered(running({ ...second, changesAt: 0 }), FAILED, made(4), 0)
  expect([first, second, third.trial].map(t => t.outcome)).toEqual([
    { kind: 'sentBack', round: 1, defects: 'D' }, { kind: 'sentBack', round: 2, defects: 'D' }, { kind: 'notPassed', round: 3, defects: 'D' }])
  // Whatever changed since, there is no fourth.
  expect(handedIn(third.trial, made(99), 5000)).toMatchObject({ kind: 'settled', outcome: { kind: 'notPassed', round: 3, defects: 'D' } })
})

test('handed in again as it was after defects, the work is disputed', () => {
  const { trial } = answered(running(), FAILED, made(4), 2000)
  expect(handedIn(trial, made(4), 3000)).toMatchObject({ kind: 'settled', outcome: { kind: 'disputed', round: 1, defects: 'D' } })
})

test('work changed after a pass at the last round is not tried again, and is not called passed', () => {
  expect(handedIn({ rounds: 3, outcome: { kind: 'passed', round: 3 }, changesAt: 4, sureAt: 4 }, made(5), 0)).toMatchObject({ kind: 'settled', outcome: { kind: 'noVerdict', why: 'noRounds' } })
})

test('a tester set aside gives its place to one more, in the same round; after that nobody is trusted', () => {
  const second = answered(running(), { kind: 'untrusted', missed: ['p04'] }, made(4), 2000)
  expect(second).toMatchObject({ kind: 'due', run: { round: 1, startedAt: 2000, isSecond: true } })
  expect(answered(second.trial, { kind: 'untrusted', missed: ['p13'] }, made(4), 3000)).toEqual({ kind: 'settled', outcome: { kind: 'untrusted', missed: ['p13'] },
    trial: { rounds: 0, outcome: { kind: 'untrusted', missed: ['p13'] }, changesAt: 4, sureAt: 4 } })
  // The next hand-in has its own two, and the round is still the first.
  expect(handedIn({ rounds: 0, outcome: { kind: 'untrusted', missed: ['p13'] }, changesAt: 4, sureAt: 4 }, made(5), 4000)).toMatchObject({ kind: 'due', run: { round: 1 } })
})

test('no verdict takes no round', () => {
  expect(answered(running(), { kind: 'noVerdict', why: 'noLine', said: 'no server' }, made(4), 0).trial).toEqual({ rounds: 0, outcome: { kind: 'noVerdict', why: 'noLine', said: 'no server' }, changesAt: 4, sureAt: 4 })
  expect(notTried(running(), 'late').trial).toEqual({ rounds: 0, outcome: { kind: 'noVerdict', why: 'late' }, changesAt: 4, sureAt: 4 })
})

test('the end of a tester counts once, however many hand-ins waited for it', () => {
  const trial = running()
  const run = trial.run!
  const step = (open: Trial) => answered(open, FAILED, made(4), 2000)
  const first = stepAfter(trial, run, step)
  expect(stepAfter(first?.trial, run, step)).toEqual({ kind: 'settled', trial: first!.trial, outcome: { kind: 'sentBack', round: 1, defects: 'D' } })
  expect(stepAfter(undefined, run, step)).toBeUndefined()
})

test('the end of a tester set aside does not count for the one that took its place in the same instant', () => {
  const trial = running({ rounds: 0 }, 1000)
  const second = answered(trial, { kind: 'untrusted', missed: ['p04'] }, made(4), 1000).trial
  // Another hand-in that waited for the first one goes on to wait for the second.
  expect(stepAfter(second, trial.run!, open => answered(open, FAILED, made(4), 1000))).toEqual({ kind: 'open', trial: second, run: { round: 1, startedAt: 1000, isSecond: true, changesAt: 4, sureAt: 4 } })
})

test('a report that went through with its tester still open is told as not tried, whatever came of the round before', () => {
  const before: TrialOutcome = { kind: 'sentBack', round: 1, defects: 'D' }
  expect(outcomeToTell({ trial: { rounds: 1, outcome: before, run: { round: 2, startedAt: 0 } } })).toEqual({ kind: 'noVerdict', why: 'lost' })
  expect(outcomeToTell({ trial: { rounds: 1, outcome: before } })).toEqual(before)
  expect(outcomeToTell({})).toBeUndefined()
})

test('a further attempt keeps the verdict its report went through with, and its rounds start from zero', () => {
  for (const outcome of [{ kind: 'passed', round: 2 }, { kind: 'notPassed', round: 3, defects: 'D' }, { kind: 'disputed', round: 1, defects: 'D' }] satisfies TrialOutcome[]) {
    const kept = trialKept({ rounds: 3, outcome, changesAt: 7, sureAt: 5 })
    expect(kept).toEqual({ rounds: 0, outcome, changesAt: 7, sureAt: 5 })
    expect(handedIn(kept, { possible: 7, sure: 5 }, 0)).toMatchObject({ kind: 'settled', outcome })
    expect(handedIn(kept, { possible: 8, sure: 5 }, 0)).toMatchObject({ kind: 'due', run: { round: 1 } })
  }
})

test('a further attempt keeps no trial that gave no verdict, or whose defects the worker still had', () => {
  for (const outcome of [{ kind: 'sentBack', round: 1, defects: 'D' }, { kind: 'untrusted', missed: ['p04'] }, { kind: 'noVerdict', why: 'late' }] satisfies TrialOutcome[]) {
    expect(trialKept({ rounds: 1, outcome, changesAt: 7 })).toBeUndefined()
  }
  expect(trialKept({ rounds: 0, run: { round: 1, startedAt: 0 } })).toBeUndefined()
})

test('a verdict is on the work as it was when its tester started', () => {
  const { trial } = answered(running(), { kind: 'passed' }, made(6), 2000)
  expect(trial.changesAt).toBe(4)
  expect(outcomeToTell({ trial, possibleChanges: 4 })).toEqual({ kind: 'passed', round: 1 })
  expect(outcomeToTell({ trial, possibleChanges: 6 })).toEqual({ kind: 'noVerdict', why: 'changedSince' })
  expect(trialTagOf({ trial, possibleChanges: 6 })).toEqual({ tag: { kind: 'noVerdict' }, round: 1 })
})

// A trial whose tester started with this work of the developer still running.
const SERVER = { id: 'b1', command: 'npm run dev' }
const triedBeside = (work: OpenWork, judgement: Judgement): Trial => {
  const changes = { possible: 1, sure: 0, open: [work] }
  return answered(handedIn(undefined, changes, 1000).trial, judgement, changes, 2000).trial
}

test('a pass beside a command still running stays one, which names the command, in the line and in the tag', () => {
  const row = { trial: triedBeside(SERVER, { kind: 'passed' }), possibleChanges: 1, openWork: [SERVER] }
  expect(outcomeToTell(row)).toEqual({ kind: 'passed', round: 1, running: ['npm run dev'] })
  expect(trialTagOf(row)).toEqual({ tag: { kind: 'passed' }, round: 1 })
})

test('it is a pass no more once the command ends, or once anything else may have changed the work', () => {
  const trial = triedBeside(SERVER, { kind: 'passed' })
  expect(outcomeToTell({ trial, possibleChanges: 2 })).toEqual({ kind: 'noVerdict', why: 'changedSince' })
  expect(outcomeToTell({ trial, possibleChanges: 2, openWork: [SERVER] })).toEqual({ kind: 'noVerdict', why: 'changedSince' })
})

test('a pass beside another agent of the worker still at work is none', () => {
  const agent = { id: 'a1' }
  expect(outcomeToTell({ trial: triedBeside(agent, { kind: 'passed' }), possibleChanges: 1, openWork: [agent] })).toEqual({ kind: 'noVerdict', why: 'changedSince' })
})

test('handed in again beside the same command, a pass stands and defects are tried again', () => {
  const changes = { possible: 1, sure: 0, open: [SERVER] }
  expect(handedIn(triedBeside(SERVER, { kind: 'passed' }), changes, 3000)).toMatchObject({ kind: 'settled', outcome: { kind: 'passed', round: 1 } })
  expect(handedIn(triedBeside(SERVER, FAILED), changes, 3000)).toMatchObject({ kind: 'due', run: { round: 2 } })
})

// ---------------------------------------------------------------------------
// The worker's word that the defects are not real.

const LAST = { rounds: 1, outcome: { kind: 'sentBack', round: 1, defects: 'D' }, changesAt: 4, sureAt: 2 } satisfies Trial

test('disputed by its word, work goes on as disputed though the worker ran something since', () => {
  expect(handedIn(LAST, { possible: 9, sure: 2 }, 0, true)).toMatchObject({ kind: 'settled', outcome: { kind: 'disputed', round: 1, defects: 'D', isClaimed: true } })
  expect(handedIn(LAST, { possible: 9, sure: 2 }, 0)).toMatchObject({ kind: 'due', run: { round: 2 } })
})

test('the word does not cover a sure change, nor work that nobody tried', () => {
  expect(handedIn(LAST, { possible: 9, sure: 3 }, 0, true)).toMatchObject({ kind: 'due', run: { round: 2 } })
  expect(handedIn(undefined, made(0), 0, true)).toMatchObject({ kind: 'due', run: { round: 1 } })
  expect(handedIn({ rounds: 1, outcome: { kind: 'passed', round: 1 }, changesAt: 4, sureAt: 2 }, { possible: 9, sure: 2 }, 0, true)).toMatchObject({ kind: 'due' })
})

for (const [report, isIt] of [
  ['Done.\nDISPUTED: the total rounds as the brief says', true], ['**DISPUTED:** it does not happen', true], ['- DISPUTED: no', true],
  ['DISPUTED:', false], ['The defect is DISPUTED: no', false], ['Disputed: no', false], ['', false],
] as const) test(`${isIt ? 'the' : 'not the'} word of a dispute: ${JSON.stringify(report)}`, () => expect(isDisputing(report)).toBe(isIt))

// ---------------------------------------------------------------------------
// In the panel.

const worker = (trial: Trial, status: AgentRun['status'] = 'running') => ({ status, trial })

test('a worker is with its tester while that one is at it, and no longer than a tester can last', () => {
  const trial: Trial = { rounds: 0, run: { round: 2, startedAt: 0 } }
  expect(roundUnderWay(worker(trial), 15 * MINUTE)).toBe(2)
  expect(roundUnderWay(worker(trial), 16 * MINUTE)).toBeUndefined()
  expect(roundUnderWay(worker(trial, 'failed'), 0)).toBeUndefined()
})

test('defects are under repair from their arrival to the next hand-in, while the worker runs', () => {
  const trial: Trial = { rounds: 1, outcome: { kind: 'sentBack', round: 1, defects: 'D' } }
  expect(roundUnderRepair(worker(trial))).toBe(1)
  expect(roundUnderRepair(worker({ ...trial, run: { round: 2, startedAt: 0 } }))).toBeUndefined()
  expect(roundUnderRepair(worker(trial, 'done'))).toBeUndefined()
  expect(roundUnderRepair(worker({ rounds: 1, outcome: { kind: 'disputed', round: 1, defects: 'D' } }))).toBeUndefined()
})

// ---------------------------------------------------------------------------
// The words.

test('the worker reads the round, the defects in full, what to do with them and how to hand in', () => {
  const refusal = refusalOf({ kind: 'sentBack', round: 1, defects: 'VERDICT: FAIL\n1. high: two rows' }, EN, EN.handBackAgain)
  expect(refusal).toBe('The tester did not pass this work: round 1 of 3. Its answer:\n\nVERDICT: FAIL\n1. high: two rows\n\n'
    + 'Mend what is real. Say in the report which defects are not, and why. If none is, and you mended nothing, put in it a line that '
    + 'starts with `DISPUTED:` and the reason: the work then goes on as disputed, with no new tester. Then call SubagentHandback again.')
  expect(refusalOf({ kind: 'sentBack', round: 2, defects: 'D' }, TESTER_WORDS.it, TESTER_WORDS.it.reportAgain)).toContain('giro 2 di 3')
})

test('with a key one line before the defects says which pieces are known ones, to both readers', () => {
  const line = 'Known pieces, mixed in to try the tester: p04, p13. Leave out what it says of them.\nD'
  const defects = { round: 1, defects: 'D', known: ['p04', 'p13'] }
  expect(refusalOf({ kind: 'sentBack', ...defects }, EN, '')).toContain(line)
  expect(reportLine({ kind: 'notPassed', ...defects }, EN)).toContain(line)
})

test('nothing but defects with rounds left goes back to the worker', () => {
  const others: TrialOutcome[] = [{ kind: 'passed', round: 1 }, { kind: 'notPassed', round: 3, defects: 'D' }, { kind: 'disputed', round: 1, defects: 'D' }, { kind: 'untrusted', missed: ['p04'] }, { kind: 'noVerdict', why: 'late' }]
  expect(others.map(outcome => refusalOf(outcome, EN, ''))).toEqual(others.map(() => undefined))
})

test('the line under the report, for each outcome', () => {
  expect(reportLine({ kind: 'passed', round: 2 }, EN)).toBe('Tester: passed at round 2')
  expect(reportLine({ kind: 'notPassed', round: 3, defects: 'D' }, EN)).toBe('Tester: NOT passed after 3 rounds. Open defects:\nD')
  expect(reportLine({ kind: 'disputed', round: 1, defects: 'D' }, EN)).toBe('Tester: disputed. The worker changed nothing after round 1, whose defects are:\nD')
  expect(reportLine({ kind: 'sentBack', round: 1, defects: 'D' }, EN)).toBe('Tester: NOT passed at round 1, and not tried again since. Open defects:\nD')
  expect(reportLine({ kind: 'untrusted', missed: ['p04', 'p13'] }, EN)).toContain('not trusted')
  expect(reportLine({ kind: 'noVerdict', why: 'late' }, EN)).toBe('Tester: no verdict (it was not over in 15 minutes)')
  expect(reportLine({ kind: 'noVerdict', why: 'noLine', said: 'no server' }, EN)).toBe('Tester: no verdict (its answer has no verdict line)\nno server')
  expect(reportLine({ kind: 'noVerdict', why: 'notStarted', said: 'no such agent' }, EN)).toBe('Tester: no verdict (it was not started: no such agent)')
  expect(reportLine(undefined, EN)).toBe('Tester: no verdict (it was not started)')
})

test('a report that is a pause is told as not tried yet, with what the worker waits on', () => {
  expect(reportLine(undefined, EN, [{ id: 'b1', command: 'npm run build' }, { id: 'a1' }]))
    .toBe('Tester: not tried yet, for the worker still has work running in the background (npm run build; an agent): it is tried when that ends and the worker reports again')
  expect(reportLine({ kind: 'passed', round: 1 }, EN, [{ id: 'b1', command: 'npm run build' }])).toBe('Tester: passed at round 1')
})

test('the line of a pass names the commands still running, before its slight defects', () => {
  const pass = { kind: 'passed', round: 2, slight: [{ grade: 'low', text: 'a gap' }] } as const
  expect(reportLine({ ...pass, slight: [...pass.slight], running: ['npm run dev'] }, EN))
    .toBe('Tester: passed at round 2, with a command of the worker still running (npm run dev): if it writes to the work, try it again\n- low: a gap')
  expect(reportLine({ kind: 'passed', round: 1, running: ['npm run dev', 'node watch.mjs'] }, EN))
    .toBe('Tester: passed at round 1, with 2 commands of the worker still running (npm run dev; node watch.mjs): if one writes to the work, try it again')
  expect(reportLine({ kind: 'passed', round: 1, running: ['npm run dev'] }, TESTER_WORDS.it))
    .toBe('Tester: passato al giro 1, con un comando del worker ancora in corso (npm run dev): se scrive nel lavoro, riprovalo')
})

test('a pass is followed by its slight defects, five at most, each cut short, and by how many more there are', () => {
  const slight = Array.from({ length: 7 }, (_, i) => ({ grade: 'low' as const, text: `gap ${i + 1}` }))
  expect(reportLine({ kind: 'passed', round: 2, slight: [{ grade: 'medium', text: 'a loose label' }] }, EN)).toBe('Tester: passed at round 2\n- medium: a loose label')
  expect(reportLine({ kind: 'passed', round: 2, slight }, EN)).toBe('Tester: passed at round 2\n- low: gap 1\n- low: gap 2\n- low: gap 3\n- low: gap 4\n- low: gap 5\nand 2 more')
  expect(reportLine({ kind: 'passed', round: 2, slight: slight.slice(0, 5) }, EN)).not.toContain('more')
  const cut = reportLine({ kind: 'passed', round: 1, slight: [{ grade: 'low', text: 'x'.repeat(500) }] }, EN).split('\n')[1]
  expect(cut).toBe(`- low: ${'x'.repeat(199)}…`)
})

test('the line says the trouble with a key, and how many of its lines were left out', () => {
  expect(reportLine({ kind: 'noVerdict', why: 'keyUnreadable', said: '/w/a.key' }, EN)).toBe('Tester: no verdict (the key beside the test brief cannot be read: /w/a.key)')
  expect(reportLine({ kind: 'noVerdict', why: 'keyNotUnderstood', said: '/w/a.key' }, EN)).toBe('Tester: no verdict (the key beside the test brief has no line that can be understood: /w/a.key)')
  expect(reportLine({ kind: 'passed', round: 1, lostKeyLines: 1 }, EN)).toBe('Tester: passed at round 1\nKey of the test brief: 1 line was not understood and left out')
  expect(reportLine({ kind: 'untrusted', missed: ['p04'], lostKeyLines: 2 }, EN)).toContain('\nKey of the test brief: 2 lines were not understood and left out')
})

test('the option reads its three values in any case, two of them in Italian too, and nothing else', () => {
  expect(['auto', ' OFF ', 'Always', 'spento', 'sempre'].map(testerModeOf)).toEqual(['auto', 'off', 'always', 'off', 'always'])
  expect(['', 'on', 'toString', 3, undefined].map(testerModeOf)).toEqual([undefined, undefined, undefined, undefined, undefined])
})

// ---------------------------------------------------------------------------
// Whose testers they are.

const TESTER_ROW = { agentId: 't1', status: 'running', startedAt: 0, testOf: { agentId: 'w', title: 'Orders' } } as const
const WAITING = { agentId: 'w', status: 'running', startedAt: 0, trial: { rounds: 0, run: { round: 1, startedAt: 0, testerId: 't1' } } } as const
for (const [name, rows, at, orphans] of [
  ['its worker waits for it', [WAITING, TESTER_ROW], 15 * MINUTE, []],
  ['its worker was stopped', [{ ...WAITING, status: 'failed' }, TESTER_ROW], 0, ['t1']],
  ['its worker is no longer there', [TESTER_ROW], 0, ['t1']],
  ['its worker has reported', [{ ...WAITING, isHandedBack: true }, TESTER_ROW], 0, ['t1']],
  ['its worker waits for another one', [{ ...WAITING, trial: { rounds: 0, run: { round: 1, startedAt: 0, testerId: 't2' } } }, TESTER_ROW], 0, ['t1']],
  ['its time is long over', [WAITING, TESTER_ROW], 16 * MINUTE, ['t1']],
  ['it has answered', [{ ...TESTER_ROW, isHandedBack: true }], 0, []],
  ['it is over', [{ ...TESTER_ROW, status: 'done' }], 0, []],
  ['it is a worker of the flow', [{ ...TESTER_ROW, testOf: undefined }], 0, []],
] as [string, Parameters<typeof orphanTesters>[0], number, string[]][]) {
  test(`a tester at work is ${orphans.length ? 'waited for by nobody' : 'left alone'} when ${name}`, () => expect(orphanTesters(rows, at)).toEqual(orphans))
}

test("only the panel's own launch of a tester is free of the flow's gates", () => {
  expect(isOwnLaunch('savvy-progress', 'savvy-flow:savvy-tester')).toBe(true)
  expect(isOwnLaunch('engine', 'savvy-flow:savvy-tester')).toBe(false)
  expect(isOwnLaunch('savvy-progress', 'savvy-flow:savvy-heavy')).toBe(false)
})
