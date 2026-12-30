import { expect, test } from 'claude-code/testing'

import type { Flow, Reminders } from '../types'
import { afterMessage, afterProgress, afterRefusal, afterReturn, afterWork, barLine, closedFlowOf, headerLines, isInFolder, isStanding, isUserMessage, isWorkOpen, NOTHING_TOLD, STANDING_WORDS, standingSaid } from './standing'

const flow = (over: Partial<Flow> = {}): Flow => ({ title: 'Backups', total: 0, done: 0, running: 0, phase: 'plan', isFinished: false, tasks: [], ...over })
const OPEN = flow()
const CLOSED = flow({ isFinished: true, phase: 'close' })
// What the safety net of the bar leaves when a worker is launched with no plan.
const NAMELESS = flow({ title: 'savvy-flow', running: 1, phase: 'delegate' })
const held = (over: Partial<Reminders> = {}): Reminders => ({ ...NOTHING_TOLD, ...over })
const clock = (): string => '13:35'

test('a flow is open when it has a name or tasks and is not finished', () => {
  expect([OPEN, flow({ title: 'savvy-flow', tasks: [{ title: 'build', tier: 'light', after: [] }] }), CLOSED, NAMELESS, null].map(isWorkOpen)).toEqual([true, true, false, false, false])
})

test('with no word kept, as in a state of an older version, a flow with a name says that savvy flow is on, closed too', () => {
  const namelessClosed = flow({ title: 'savvy-flow', isFinished: true, phase: 'close' })
  expect([OPEN, CLOSED, NAMELESS, namelessClosed, null].map(f => isStanding(null, f))).toEqual([true, true, false, false, false])
  expect([isStanding(false, OPEN), isStanding(false, CLOSED), isStanding(true, null)]).toEqual([false, false, true])
})

const CALLS: Record<string, { asked?: unknown; before: Flow | null; after: Flow | null; isNew: boolean; said: boolean | undefined }> = {
  'the first flow opened': { before: null, after: OPEN, isNew: true, said: true },
  'another one': { before: CLOSED, after: flow({ title: 'Release' }), isNew: true, said: true },
  'an open flow going on': { before: OPEN, after: OPEN, isNew: false, said: undefined },
  'an open flow closed': { before: OPEN, after: CLOSED, isNew: false, said: undefined },
  'a call that opens nothing': { before: null, after: NAMELESS, isNew: true, said: undefined },
  'a stop, with a flow open': { asked: false, before: OPEN, after: OPEN, isNew: false, said: false },
  'a stop, with the call that opens one': { asked: false, before: CLOSED, after: OPEN, isNew: true, said: false },
  'an ask for it': { asked: true, before: CLOSED, after: CLOSED, isNew: false, said: true },
  'a value that is neither yes nor no': { asked: 'false', before: CLOSED, after: CLOSED, isNew: false, said: undefined },
}
for (const [name, { asked, said, ...change }] of Object.entries(CALLS)) test(`what a call says of savvy flow: ${name}`, () => {
  expect(standingSaid(asked, change)).toBe(said)
})

test('each close is owed one reminder: a flow closed once more owes none, and a new one takes the debt away', () => {
  const closed = afterProgress(held(), { before: OPEN, after: CLOSED, isNew: false })
  expect(closed.isCloseUntold).toBe(true)
  expect(afterProgress(held(), { before: CLOSED, after: CLOSED, isNew: true }).isCloseUntold).toBe(false)
  expect(afterProgress(held(), { before: CLOSED, after: flow({ title: 'Release', isFinished: true }), isNew: true }).isCloseUntold).toBe(true)
  expect(afterProgress(closed, { before: CLOSED, after: flow({ title: 'Release' }), isNew: true }).isCloseUntold).toBe(false)
})

test('the first message after a close brings the reminder, the next one does not', () => {
  const first = afterMessage(held({ isCloseUntold: true, edits: 3 }), true)
  expect(first).toEqual({ isDue: true, reminders: held({ isTold: true }) })
  expect(afterMessage(first.reminders, true)).toEqual({ isDue: false, reminders: held() })
})

test('a message with a flow open, or savvy flow off, leaves the close owed', () => {
  expect(afterMessage(held({ isCloseUntold: true, edits: 2 }), false)).toEqual({ isDue: false, reminders: held({ isCloseUntold: true }) })
})

test('the fourth edit brings the reminder, and the ones after it nothing', () => {
  let reminders = held()
  const due = Array.from({ length: 6 }, () => {
    const step = afterWork(reminders, true, 'edit')
    reminders = step.reminders
    return step.isDue
  })
  expect(due).toEqual([false, false, false, true, false, false])
})

test('the first worker brings it at once, and with a flow open nothing is counted', () => {
  expect(afterWork(held({ edits: 1 }), true, 'worker')).toEqual({ isDue: true, reminders: held({ edits: 1, isTold: true }) })
  const before = held({ edits: 3 })
  for (const work of ['edit', 'worker'] as const) {
    const step = afterWork(before, false, work)
    expect(step.isDue).toBe(false)
    expect(step.reminders).toBe(before)
  }
})

test('after a compaction the message under way has had its reminder, and the next may have its own', () => {
  const { isDue, reminders } = afterReturn(held({ edits: 3 }), true, true)
  expect(isDue).toBe(true)
  expect(afterWork(reminders, true, 'edit').isDue).toBe(false)
  expect(afterWork(afterMessage(reminders, true).reminders, true, 'worker').isDue).toBe(true)
})

test('given between two messages, the reminder counts for the next one alone', () => {
  const { isDue, reminders } = afterReturn(held(), true, false)
  expect(isDue).toBe(true)
  expect(afterWork(reminders, true, 'worker').isDue).toBe(false)
  const next = afterMessage(reminders, true).reminders
  expect(afterWork(next, true, 'worker').isDue).toBe(false)
  expect(afterWork(afterMessage(next, true).reminders, true, 'worker').isDue).toBe(true)
  expect(afterReturn(held(), false, false).isDue).toBe(false)
})

test('a message refused on its way in uses nothing up, and the edits made meanwhile count', () => {
  const before = held({ isCloseUntold: true, edits: 1 })
  expect(afterRefusal(held({ isTold: true, edits: 2 }), before)).toEqual(held({ isCloseUntold: true, edits: 3 }))
})

test('only the user\'s own words are a message of theirs', () => {
  for (const kind of ['composer', 'bridge', 'sdk', 'slack-ping'] as const) expect(isUserMessage({ origin: { kind } })).toBe(true)
  for (const kind of ['task-notification', 'scheduled-trigger', 'peer', 'coordinator', 'auto-continuation', 'unclassified'] as const) expect(isUserMessage({ origin: { kind } })).toBe(false)
  expect(isUserMessage({ origin: { kind: 'plugin', name: 'other', asUser: true } })).toBe(false)
  expect(isUserMessage({ origin: { kind: 'composer' }, isMeta: true })).toBe(false)
  expect(isUserMessage({ origin: { kind: 'composer' }, command: { name: 'backlog', args: '' } })).toBe(false)
})

const PATHS: [folder: string, file: string, isIn: boolean][] = [
  ['/work/shop', '/work/shop/src/a.ts', true],
  ['/work/shop', '/work/shop-old/a.ts', false],
  ['/work/shop', '/work/shop/../notes/a.ts', false],
  ['/work/shop', '/work/Shop/a.ts', false],
  ['/work/shop', 'src/a.ts', true],
  ['/work/shop', '../a.ts', false],
  ['/', '/etc/hosts', true],
  ['C:\\Work\\Shop\\', 'c:/work/shop/src/a.ts', true],
  ['C:\\Work\\Shop', 'D:\\Work\\Shop\\a.ts', false],
  ['C:\\Work\\Shop', 'C:\\Temp\\a.ts', false],
]
for (const [folder, file, isIn] of PATHS) test(`${file} is ${isIn ? '' : 'not '}in ${folder}`, () => {
  expect(isInFolder(folder, file)).toBe(isIn)
})

test('the reminder is one short line in each language', () => {
  expect(STANDING_WORDS.en.reminder).toBe('savvy flow is on in this session and the panel has no flow open: for new work, or work still under way, open one with progress (title and entry now, the tasks once planned) before the next command. Not for a quick question or a mend of a few lines.')
  expect(STANDING_WORDS.it.reminder).toBe('savvy flow è acceso in questa sessione e il pannello non ha nessun flusso aperto: per un lavoro nuovo, o ancora in corso, aprine uno con progress (titolo ed entry subito, i compiti una volta pianificati) prima del prossimo comando. Non per una domanda veloce o un ritocco di poche righe.')
})

test('the bar says that savvy flow is on, and the last flow with its time', () => {
  const closed = closedFlowOf(CLOSED, { rounds: [], finishedAt: 5 })
  expect(barLine(STANDING_WORDS.en, closed, clock)).toBe('Savvy on · closed 13:35: Backups')
  expect(barLine(STANDING_WORDS.it, closed, clock)).toBe('Savvy acceso · chiuso alle 13:35: Backups')
})

test('with no closing time kept the bar gives none, and with no flow closed it names none', () => {
  expect(barLine(STANDING_WORDS.en, closedFlowOf(CLOSED, undefined), clock)).toBe('Savvy on · last: Backups')
  expect(barLine(STANDING_WORDS.it, closedFlowOf(CLOSED, undefined), clock)).toBe('Savvy acceso · ultimo: Backups')
  expect(barLine(STANDING_WORDS.en, closedFlowOf(null, { rounds: [], finishedAt: 5 }), clock)).toBe('Savvy on · no work open')
  expect(barLine(STANDING_WORDS.it, undefined, clock)).toBe('Savvy acceso · nessun lavoro aperto')
})

test('the header takes two lines at most, and a long title is cut before its time', () => {
  const closed = closedFlowOf(CLOSED, { rounds: [], finishedAt: 5 })
  expect(headerLines(STANDING_WORDS.en, closed, clock, () => 'Ba…')).toEqual(['Savvy on · the next work opens a new flow', 'last: Ba…, closed 13:35'])
  expect(headerLines(STANDING_WORDS.it, closed, clock)).toEqual(['Savvy acceso · il prossimo lavoro apre un nuovo flusso', 'ultimo: Backups, chiuso alle 13:35'])
  expect(headerLines(STANDING_WORDS.en, undefined, clock)).toEqual(['Savvy on · the next work opens a new flow'])
})
