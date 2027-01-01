import { expect, test } from 'claude-code/testing'

import type { TesterAnswer, TesterRun, Trial } from '../types'
import { sharedStarts, triedReport } from './tester-run'
import type { TesterPort } from './tester-run'

const BRIEF = 'F:/work/orders.md'
const MINUTE = 60_000
const PASS: TesterAnswer = { status: 'completed', text: 'VERDICT: PASS' }
const FAIL: TesterAnswer = { status: 'completed', text: 'VERDICT: FAIL\n1. high: two rows' }

/** A session in memory: each tester started gives the next of `answers`; one with none never answers. `slice` is how long a wait lasts at most. */
const session = (answers: (TesterAnswer | undefined)[], over: Partial<TesterPort> = {}, slice = 20_000) => {
  const held: { trial?: Trial; changes: number; now: number } = { changes: 0, now: 0 }
  const started: string[] = []
  const stopped: string[] = []
  const port: TesterPort = {
    now: async () => held.now,
    move: async change => {
      const next = change(held.trial, { possible: held.changes, sure: held.changes })
      if (next) held.trial = next.trial
      return next
    },
    readKey: async () => undefined,
    obstacle: async () => undefined,
    start: async prompt => ({ id: `t${started.push(prompt)}` }),
    wait: async (id, most) => {
      held.now += Math.min(slice, most)
      return answers[Number(id.slice(1)) - 1]
    },
    isAtWork: async () => true,
    stop: async id => void stopped.push(id),
    ...over,
  }
  return { held, started, stopped, port, handIn: () => triedReport(port, BRIEF) }
}

test('a pass lets the report through', async () => {
  const { handIn, started } = session([PASS])
  expect(await handIn()).toEqual({ kind: 'passed', round: 1 })
  expect(started).toHaveLength(1)
  expect(started[0]).toContain(BRIEF)
})

test('a mended work gets a new tester, at the next round', async () => {
  const { handIn, held, started } = session([FAIL, PASS])
  expect(await handIn()).toMatchObject({ kind: 'sentBack', round: 1 })
  held.changes += 2
  expect(await handIn()).toEqual({ kind: 'passed', round: 2 })
  expect(started).toHaveLength(2)
})

test('the same work handed in again gets none: its defects are disputed', async () => {
  const { handIn, started } = session([FAIL, PASS])
  await handIn()
  expect(await handIn()).toMatchObject({ kind: 'disputed', round: 1, defects: FAIL.text })
  expect(started).toHaveLength(1)
})

test('the end of one tester is one round, though two hand-ins waited for it', async () => {
  let answer: (said: TesterAnswer) => void = () => undefined
  const came = new Promise<TesterAnswer>(resolve => { answer = resolve })
  const { handIn, held } = session([], { start: async () => ({ id: 't1' }), wait: () => came })
  const both = [handIn(), handIn()]
  answer(FAIL)
  expect((await Promise.all(both)).map(outcome => outcome?.kind)).toEqual(['sentBack', 'sentBack'])
  expect(held.trial?.rounds).toBe(1)
})

test('a copy of the module that takes over waits for the tester under way and starts none', async () => {
  const { handIn, held, started } = session([PASS])
  held.trial = { rounds: 0, run: { round: 1, startedAt: 0, testerId: 't1' } }
  expect(await handIn()).toEqual({ kind: 'passed', round: 1 })
  expect(started).toHaveLength(0)
})

test('one that takes over before the tester has a name makes the very same call again', async () => {
  const first = session([PASS])
  await first.handIn()
  const second = session([PASS])
  second.held.trial = { rounds: 0, run: { round: 1, startedAt: 0 } }
  await second.handIn()
  expect(second.started).toEqual(first.started)
})

test('a tester at work for 15 minutes is stopped, and the report goes through', async () => {
  const { handIn, held, stopped } = session([undefined], {}, MINUTE)
  expect(await handIn()).toEqual({ kind: 'noVerdict', why: 'late' })
  expect(stopped).toEqual(['t1'])
  expect(held.now).toBe(15 * MINUTE)
})

test('the last wait for a tester ends with its 15 minutes', async () => {
  const { handIn, held, stopped } = session([undefined], {}, 4 * MINUTE)
  expect(await handIn()).toEqual({ kind: 'noVerdict', why: 'late' })
  expect([held.now, stopped]).toEqual([15 * MINUTE, ['t1']])
})

test('an answer given while nobody waited still counts past the 15 minutes', async () => {
  const { handIn, held, stopped } = session([PASS])
  held.now = 16 * MINUTE
  held.trial = { rounds: 0, run: { round: 1, startedAt: 0, testerId: 't1' } }
  expect(await handIn()).toEqual({ kind: 'passed', round: 1 })
  expect([held.now, stopped]).toEqual([16 * MINUTE, []])
})

test('a tester that is gone with no answer is waited for once more, not for ever', async () => {
  const { handIn, held, stopped } = session([undefined], { isAtWork: async () => false })
  expect(await handIn()).toEqual({ kind: 'noVerdict', why: 'lost' })
  expect(held.now).toBe(40_000)
  expect(stopped).toEqual([])
})

test('a wait that fails stops the tester and lets the report through', async () => {
  const { handIn, stopped } = session([], { wait: async () => { throw new Error('no tool') } })
  expect(await handIn()).toEqual({ kind: 'noVerdict', why: 'lost' })
  expect(stopped).toEqual(['t1'])
})

test('no tester starts past an obstacle, and one refused is said with its reason', async () => {
  const held = session([PASS], { obstacle: async () => 'the budget is held' })
  expect(await held.handIn()).toEqual({ kind: 'noVerdict', why: 'notStarted', said: 'the budget is held', isUnstarted: true })
  expect(held.started).toHaveLength(0)
  const refused = session([PASS], { start: async () => ({ refused: 'no such agent' }) })
  expect(await refused.handIn()).toEqual({ kind: 'noVerdict', why: 'notStarted', said: 'no such agent', isUnstarted: true })
})

const KEYED = { readKey: async (path: string) => (path === 'F:/work/orders.key' ? 'p04 fault' : undefined) }
const WRONG: TesterAnswer = { status: 'completed', text: 'VERDICT: PASS\np01 PASS\np04 PASS' }
const FAIL_KEYED: TesterAnswer = { status: 'completed', text: 'VERDICT: FAIL\np01 FAIL\np04 FAIL' }
const RIGHT: TesterAnswer = { status: 'completed', text: 'VERDICT: FAIL\np01 PASS\np04 FAIL' }

test('one set aside by the key is replaced in the same hand-in, and its answer reaches nobody', async () => {
  const { handIn, started, held } = session([WRONG, RIGHT], KEYED)
  expect(await handIn()).toEqual({ kind: 'passed', round: 1 })
  expect(started).toHaveLength(2)
  expect(held.trial?.rounds).toBe(1)
})

test('the second one set aside lets the report through untrusted, with no round taken', async () => {
  const { handIn, started, held } = session([WRONG, WRONG, RIGHT], KEYED)
  const missed = [{ piece: 'p04', known: 'fault' }]
  expect(await handIn()).toEqual({ kind: 'untrusted', missed: ['p04'], wrongOn: [missed, missed] })
  expect(started).toHaveLength(2)
  expect(held.trial?.rounds).toBe(0)
})

test('what the first one set aside said of a new piece is told beside the words of the second', async () => {
  const wrong = (words: string): TesterAnswer => ({ status: 'completed', text: `VERDICT: FAIL\np01 FAIL\np02 ${words === 'no date' ? 'PASS' : 'FAIL'}\np04 PASS\n1. high, p01: ${words}` })
  const { handIn } = session([wrong('the total is cut'), wrong('no date')], KEYED)
  expect(await handIn()).toMatchObject({ kind: 'untrusted', bothFailed: [{ piece: 'p01', said: ['the total is cut', 'no date'] }] })
})

test('the key is read again at each round', async () => {
  let key: string | undefined
  const { handIn, held, started } = session([FAIL, RIGHT], { readKey: async () => key })
  expect(await handIn()).toMatchObject({ kind: 'sentBack', round: 1 })
  held.changes++
  key = 'p04 fault'
  expect(await handIn()).toEqual({ kind: 'passed', round: 2 })
  expect(started[0]).not.toBe(started[1])
})

for (const [name, readKey, why] of [
  ['cannot be read', async () => { throw new Error('EBUSY') }, 'keyUnreadable'],
  ['has no line that can be understood', async () => 'p04: fault?\n', 'keyNotUnderstood'],
] as [string, TesterPort['readKey'], string][]) {
  test(`with a key that ${name} no tester starts, and none is believed`, async () => {
    const { handIn, started } = session([PASS], { readKey })
    expect(await handIn()).toEqual({ kind: 'noVerdict', why, said: 'F:/work/orders.key', isUnstarted: true })
    expect(started).toHaveLength(0)
  })

  test(`a tester already at work when its key ${name} is not believed either`, async () => {
    const { handIn, held } = session([PASS], { readKey })
    held.trial = { rounds: 0, run: { round: 1, startedAt: 0, testerId: 't1' } }
    expect(await handIn()).toEqual({ kind: 'noVerdict', why, said: 'F:/work/orders.key' })
  })
}

test('an empty key file is no key', async () => {
  const { handIn } = session([PASS], { readKey: async () => ' \n' })
  expect(await handIn()).toEqual({ kind: 'passed', round: 1 })
})

test('a key with a broken line goes by the others, and the outcome says how many were left out', async () => {
  const { handIn } = session([RIGHT], { readKey: async () => 'p04 fault\np13 perhaps' })
  expect(await handIn()).toEqual({ kind: 'passed', round: 1, lostKeyLines: 1 })
})

test('a hand-in of a worker that is no longer there starts nothing', async () => {
  const { handIn, started } = session([PASS], { move: async () => undefined })
  expect(await handIn()).toBeUndefined()
  expect(started).toHaveLength(0)
})

test('two hand-ins at once whose first tester is set aside go by the same second one', async () => {
  // As the session does, a run started once gives its tester to whoever asks again.
  const spawned = new Map<string, Promise<{ id: string }>>()
  const answers = [WRONG, FAIL_KEYED]
  const { handIn, held } = session([], { ...KEYED,
    start: async (_, run) => {
      const key = JSON.stringify(run)
      const spawning = spawned.get(key) ?? Promise.resolve({ id: `t${spawned.size + 1}` })
      spawned.set(key, spawning)
      return spawning
    },
    wait: async id => answers[Number(id.slice(1)) - 1],
  })
  expect((await Promise.all([handIn(), handIn()])).map(outcome => outcome?.kind)).toEqual(['sentBack', 'sentBack'])
  expect(spawned.size).toBe(2)
  expect(held.trial?.rounds).toBe(1)
})

// ---------------------------------------------------------------------------
// One start for the hand-ins that wait for the same tester.

const RUN: TesterRun = { round: 1, startedAt: 1000 }

test('a start is shared by the hand-ins of a worker while one of them is under way, and by no other worker', async () => {
  const during = sharedStarts()
  let count = 0
  const start = async () => ({ id: `t${++count}` })
  let end: () => void = () => undefined
  const first = during('w1', async once => {
    const started = await once(RUN, start)
    await new Promise<void>(resolve => { end = resolve })
    return started
  })
  expect(await during('w1', once => once(RUN, start))).toEqual({ id: 't1' })
  // The end of the second leaves it to the first.
  expect(await during('w1', once => once(RUN, start))).toEqual({ id: 't1' })
  expect(await during('w2', once => once(RUN, start))).toEqual({ id: 't2' })
  end()
  expect(await first).toEqual({ id: 't1' })
})

test('nothing is kept of a start once the last hand-in is over, also when that one broke', async () => {
  const during = sharedStarts()
  let count = 0
  const start = async () => ({ id: `t${++count}` })
  await during('w1', once => once(RUN, start))
  await during('w1', async once => { await once(RUN, start); throw new Error('the state broke') }).catch(() => undefined)
  expect(await during('w1', once => once(RUN, start))).toEqual({ id: 't3' })
})
