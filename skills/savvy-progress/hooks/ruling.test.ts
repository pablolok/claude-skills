import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import type { AgentRun, Flow, PastRun, PlannedTask, TaskRuling, TrialOutcome } from '../types'
import { AT, MIN, run as circuitRun, task as boardTask } from './drawings.fixture'
import { lapsedBy, ruledBy, rulingOf } from './ruling'

const NOW = 10_000
const TESTER = 'savvy-flow:savvy-tester'

const planned = (title: string, over: Partial<PlannedTask> = {}): PlannedTask => ({ title, tier: 'careful', after: [], tester: '/work/brief.md', ...over })
const flowOf = (tasks: PlannedTask[], over: Partial<Flow> = {}): Flow => ({ title: 'Shop', total: tasks.length, done: 0, running: 0, phase: 'delegate', isFinished: false, tasks, ...over })
const row = (id: string, description: string, over: Partial<AgentRun> = {}): AgentRun => ({
  id, agentId: id, type: 'savvy-flow:savvy-careful', description, model: 'claude-opus-5-5', status: 'done', startedAt: 1000, endedAt: 5000,
  contextTokens: 0, contextMax: 1_000_000, tokens: 10, costUsd: 1, steps: 1, round: 1, ...over,
})

const DEFECTS = { kind: 'notPassed', round: 3, defects: 'VERDICT: FAIL\n1. high: two rows' } as const
const NO_VERDICT = { kind: 'noVerdict', why: 'late' } as const
/** A worker that has handed in `title`, and what came of its testers. */
const tried = (title: string, outcome: TrialOutcome, over: Partial<AgentRun> = {}): AgentRun =>
  row(`w-${title}`, title, { isHandedBack: true, trial: { rounds: 3, changesAt: 0, outcome }, ...over })
/** The tester of that worker, in a row of its own. */
const testerOf = (title: string, over: Partial<AgentRun> = {}): AgentRun =>
  row(`t-${title}`, `Tester · ${title}`, { type: TESTER, startedAt: 3000, endedAt: 4000, testOf: { agentId: `w-${title}`, title, round: 3 }, ...over })

const sideBytes = (side: number): number[] => [side >>> 24, (side >>> 16) & 255, (side >>> 8) & 255, side & 255]
const PNG = btoa(String.fromCharCode(137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, ...sideBytes(800), ...sideBytes(600)))

type Seeded = { tasks?: PlannedTask[]; agents?: AgentRun[]; past?: PastRun[]; flow?: Partial<Flow>; state?: Record<string, unknown>; files?: Record<string, number> }

// A session at a flow, its state beneath the plugin: nothing was started, so no tick writes meanwhile.
const session = (on: On, { tasks = [planned('Orders'), planned('Export')], agents = [], past = [], flow = {}, state = {}, files = {} }: Seeded = {}) => {
  const values = new Map<string, { value: unknown; version: number }>()
  const seed = (key: string, value: unknown): void => void values.set(key, { value, version: (values.get(key)?.version ?? 0) + 1 })
  on('state.get', (_, e) => ({ value: values.get(e.key) ?? { value: undefined, version: 0 } }))
  on('state.set', (_, e) => {
    const version = values.get(e.key)?.version ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    seed(e.key, e.value)
    written.push(e.key)
    return { value: { isSet: true, version: version + 1 } }
  })
  const written: string[] = []
  const clock = mock.clock(on, { now: NOW })
  mock.env(on, {})
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work/shop' }))
  on('settings.read', () => ({ value: {} }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__savvy-progress__${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('agent.list', () => ({ value: [] }))
  on('agent.spawn', (_, e) => ({ model: 'claude-opus-5-5', agentId: e.resume?.agentId ?? e.description }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.panes', () => ({ value: [] }))
  const sizeOf = (path: string): number | undefined => files[path.replace(/\\/g, '/').replace(/^[A-Z]:(?=\/shots)/i, '')]
  let statted: () => Promise<unknown> = async () => undefined
  on('fs.stat', async (_, e) => {
    await statted()
    const size = sizeOf(e.path)
    return size === undefined ? { deny: 'ENOENT' } : { value: { kind: 'file', isLink: false, size, mtimeMs: 77 } }
  })
  const read: string[] = []
  on('fs.read', (_, e) => (read.push(e.path), sizeOf(e.path) === undefined ? { deny: 'ENOENT' } : { value: { base64: PNG } }))
  seed('flow', flowOf(tasks, flow))
  seed('plan', tasks)
  seed('agents', agents)
  seed('past', past)
  for (const [key, value] of Object.entries(state)) seed(key, value)
  return {
    clock, seed, read,
    onStat: (then: () => Promise<unknown>): void => void (statted = then),
    /** How many times that value was written. */
    writes: (key: string): number => written.filter(one => one === key).length,
    valueOf: (key: string): unknown => values.get(key)?.value,
    rulings: (): TaskRuling[] => (values.get('rulings')?.value ?? []) as TaskRuling[],
    flow: (): Flow => values.get('flow')?.value as Flow,
    whole: (): string => JSON.stringify([...values]),
  }
}

const call = async ($: Engine, input: Record<string, unknown>): Promise<{ refused?: string; lines: string[] }> => {
  const { result, deny } = await $.tool.call({ tool: 'mcp__savvy-progress__progress', ...input })
  return { ...(deny === undefined ? {} : { refused: deny }), lines: String(result ?? '').split('\n') }
}
const start = ($: Engine) => $.session.start({ cwd: '/work/shop', surface: 'terminal', isInteractive: true })
const open = (...titles: string[]) => titles.map(title => ({ title, tier: 'careful', tester: '/work/brief.md' }))
const KEPT = { title: 'Orders', outcome: 'kept', why: 'the two rows are two orders' }
const NOT_PASSED = tried('Orders', DEFECTS)
const SHELL = { id: 'shell-1', command: 'npm run dev' }

// ---------------------------------------------------------------------------
// Each outcome.

const GIVEN: [Record<string, unknown>, Partial<TaskRuling>][] = [
  [{ outcome: 'redone', why: 'the drawing by hand does not hold', by: 'export' }, { outcome: 'redone', why: 'the drawing by hand does not hold', by: 'export' }],
  [{ outcome: 'kept', why: ' the rows are two orders ', left: ' the label ' }, { outcome: 'kept', why: 'the rows are two orders', left: 'the label' }],
  [{ outcome: 'waits', why: 'two looks are possible' }, { outcome: 'waits', why: 'two looks are possible' }],
  [{ outcome: 'approved', why: '“fine like this”' }, { outcome: 'approved', why: '“fine like this”' }],
]
for (const [given, kept] of GIVEN) test(`a task that did not pass closes with the ruling ${given.outcome}`, async ($, on) => {
  const { rulings, flow } = session(on, { agents: [NOT_PASSED] })
  const { refused } = await call($, { tasks: open('Export'), done: 1, total: 2, rulings: [{ title: 'Orders', ...given }] })
  expect(refused).toBeUndefined()
  expect(rulings()).toEqual([{ title: 'Orders', ...kept, at: NOW }])
  expect(flow().tasks.map(({ title }) => title)).toEqual(['Export'])
})

test('a ruling alone is given with the task still open, and nothing else changes', async ($, on) => {
  const { rulings, valueOf } = session(on, { agents: [NOT_PASSED] })
  const before = ['flow', 'plan', 'course'].map(valueOf)
  const { refused, lines } = await call($, { rulings: [KEPT] })
  expect(refused).toBeUndefined()
  expect(lines[0]).toMatch(/^ok: /)
  expect(rulings()).toMatchObject([{ title: 'Orders', outcome: 'kept' }])
  expect(['flow', 'plan', 'course'].map(valueOf)).toEqual(before)
  expect((await call($, { tasks: open('Export') })).refused).toBeUndefined()
})

test('a task its tester passed may be given one', async ($, on) => {
  const { rulings } = session(on, { agents: [tried('Orders', { kind: 'passed', round: 1 })], files: { '/shots/a.png': 900 } })
  await call($, { tasks: open('Export'), rulings: [{ ...KEPT, pictures: [{ file: '/shots/a.png', says: 'the page' }] }] })
  expect(rulings()).toMatchObject([{ outcome: 'kept', pictures: [{ file: '/shots/a.png', says: 'the page', modifiedAt: 77 }] }])
})

// ---------------------------------------------------------------------------
// The refusal.

const OWING: [name: string, rows: { agents?: AgentRun[]; past?: PastRun[] }, says: string][] = [
  ['defects after the last round', { agents: [NOT_PASSED] }, '1 defect, round 3'],
  ['defects left open', { agents: [tried('Orders', { ...DEFECTS, kind: 'sentBack', round: 1 }, { status: 'failed', isHandedBack: undefined })] }, '1 defect, round 1'],
  ['a dispute', { agents: [tried('Orders', { ...DEFECTS, kind: 'disputed', round: 2 })] }, 'disputed, round 2'],
  ['testers not trusted', { agents: [tried('Orders', { kind: 'untrusted', missed: ['p04'] }, { trial: { rounds: 0, outcome: { kind: 'untrusted', missed: ['p04'] } } })] }, 'not trusted, round 1'],
  ['no verdict', { agents: [tried('Orders', NO_VERDICT, { trial: { rounds: 0, outcome: NO_VERDICT } })] }, 'no verdict, round 1'],
  ['a tester that was at it when its worker ended', { agents: [tried('Orders', NO_VERDICT, { trial: { rounds: 0, run: { round: 1, startedAt: 2000, testerId: 't-Orders' } } })] }, 'no verdict, round 1'],
  ['a pass on work changed since', { agents: [tried('Orders', { kind: 'passed', round: 1 }, { possibleChanges: 4, trial: { rounds: 1, changesAt: 2, outcome: { kind: 'passed', round: 1 } } })] }, 'no verdict, round 1'],
  ['a worker whose report is in, its row not ended yet', { agents: [{ ...NOT_PASSED, status: 'running', endedAt: undefined }] }, '1 defect, round 3'],
  ['defects its tester alone still tells, the worker being at another task', { past: [row('w-Orders', 'Orders')],
    agents: [testerOf('Orders', { testResult: { kind: 'defects', highCount: 2 } }), row('w-Orders', 'Export', { status: 'running', startedAt: 6000, endedAt: undefined })] }, '2 defects, round 3'],
  ['a decision kept with the row of before', { past: [row('w-Orders', 'Orders', { testDecision: 'untrusted', testStanding: { round: 2 } })] }, 'not trusted, round 2'],
  ['an attempt after it that no tester tried', { past: [row('w-Orders', 'Orders', { testDecision: 'noVerdict', testStanding: { round: 2 } })],
    agents: [row('w-Orders', 'Orders', { startedAt: 6000, endedAt: 7000, round: 2 })] }, 'no verdict, round 2'],
]
for (const [name, rows, says] of OWING) for (const [how, input] of [['left out of the tasks', { tasks: open('Export') }], ['still in them at the end', { finished: true }]] as const) {
  test(`${name}: the task ${how} is refused with no ruling, and nothing of the call is applied`, async ($, on) => {
    const { whole, rulings } = session(on, rows)
    const before = whole()
    const { refused = '' } = await call($, { ...input, done: 1, total: 9, phase: 'review', round: 'Second', clearFinished: true })
    expect(refused).toContain(`\n- "Orders": ${says}\n`)
    expect(refused).not.toContain('"Export"')
    for (const outcome of ['redone', 'kept', 'waits', 'approved']) expect(refused).toMatch(new RegExp(`^${outcome}: `, 'm'))
    expect(whole()).toBe(before)
    expect((await call($, { ...input, rulings: [KEPT] })).refused).toBeUndefined()
    expect(rulings()).toMatchObject([{ title: 'Orders', outcome: 'kept' }])
  })
}

test('a flow whose bar the user put away still asks at its end', async ($, on) => {
  const { flow, seed } = session(on, { agents: [NOT_PASSED] })
  seed('putAway', flow())
  seed('flow', null)
  expect((await call($, { finished: true })).refused).toContain('- "Orders": 1 defect, round 3')
})

/** The flow's bar put away by the user, with the flow still open. */
const barPutAway = (held: ReturnType<typeof session>): void => {
  held.seed('putAway', held.flow())
  held.seed('flow', null)
}

test('with the bar put away, a call under the same title is of the same flow for the rulings: what is owed is asked, what was given is kept', async ($, on) => {
  const held = session(on, { agents: [NOT_PASSED, tried('Export', DEFECTS)] })
  await call($, { rulings: [KEPT] })
  barPutAway(held)
  const { refused = '' } = await call($, { title: 'Shop ', tasks: open('Invoices') })
  expect(refused.match(/^- .*/gm)).toEqual(['- "Export": 1 defect, round 3'])
  expect((await call($, { title: 'Shop ', tasks: open('Invoices'), rulings: [{ ...KEPT, title: 'Export' }] })).refused).toBeUndefined()
  expect(held.rulings().map(({ title }) => title)).toEqual(['Orders', 'Export'])
  // The rest of it is as for a flow that opens.
  expect([held.valueOf('putAway'), held.valueOf('agents'), held.flow().tasks.map(({ title }) => title)]).toEqual([null, [], ['Invoices']])
})

test('with the bar put away, a call under another title opens another flow: nothing is asked and the rulings go', async ($, on) => {
  const held = session(on, { agents: [NOT_PASSED, tried('Export', DEFECTS)] })
  await call($, { rulings: [KEPT] })
  barPutAway(held)
  expect((await call($, { title: 'Blog', tasks: open('Posts') })).refused).toBeUndefined()
  expect(held.rulings()).toEqual([])
})

const LATE: [name: string, input: Record<string, unknown>][] = [['rulings alone', {}], ['a count too', { done: 1 }]]
for (const [name, input] of LATE) test(`a call with ${name}, overtaken by one that opens another flow while it reads its pictures, writes no ruling there and says so`, async ($, on) => {
  const { rulings, onStat } = session(on, { agents: [NOT_PASSED], files: { '/shots/a.png': 900 } })
  let other: ReturnType<typeof call> | undefined
  onStat(async () => { other ??= call($, { title: 'Blog', tasks: open('Posts') }); await other })
  const { refused, lines } = await call($, { ...input, rulings: [{ ...KEPT, outcome: 'waits', pictures: [{ file: '/shots/a.png' }] }] })
  expect((await other)?.refused).toBeUndefined()
  expect([refused, rulings()]).toEqual([undefined, []])
  expect(lines).toContain('rulings not kept: "Orders". Another flow was opened meanwhile.')
  expect(waitLines(lines)).toEqual([])
})

test('an empty list closes every task: the one that owes a ruling is named, the one that passed is not', async ($, on) => {
  session(on, { agents: [NOT_PASSED, tried('Export', { kind: 'passed', round: 1 })] })
  const { refused = '' } = await call($, { tasks: [] })
  expect(refused.match(/^- .*/gm)).toEqual(['- "Orders": 1 defect, round 3'])
})

test('of two tasks closed at once the one with no ruling is named, and the ruling of the other is not kept', async ($, on) => {
  const { rulings } = session(on, { agents: [NOT_PASSED, tried('Export', DEFECTS)] })
  const { refused = '' } = await call($, { finished: true, rulings: [KEPT] })
  expect(refused.match(/^- .*/gm)).toEqual(['- "Export": 1 defect, round 3'])
  expect(rulings()).toEqual([])
  expect((await call($, { finished: true, rulings: [KEPT, { ...KEPT, title: 'Export' }] })).refused).toBeUndefined()
  expect(rulings().map(({ title }) => title)).toEqual(['Orders', 'Export'])
})

test('the refusal is in the words of the session’s language', { options: { language: 'it' } }, async ($, on) => {
  session(on, { agents: [NOT_PASSED] })
  await start($)
  const { refused = '' } = await call($, { finished: true })
  expect(refused).toContain('Rifiutata: di questa chiamata non è stato applicato nulla.')
  expect(refused).toContain('- "Orders": 1 difetto, giro 3')
})

const FREE: [name: string, rows: Seeded, input: Record<string, unknown>][] = [
  ['a task with no tester', { tasks: [planned('Orders', { tester: undefined })], agents: [row('w', 'Orders')] }, { tasks: [] }],
  ['a task nobody started', {}, { tasks: [] }],
  ['a task stopped before it was handed in', { agents: [row('w', 'Orders', { status: 'failed' })] }, { finished: true }],
  ['a task whose worker is at work, mending', { agents: [tried('Orders', { ...DEFECTS, kind: 'sentBack', round: 1 }, { status: 'running', endedAt: undefined, isHandedBack: undefined })] }, { finished: true }],
  ['a task whose worker waits for its own command', { agents: [tried('Orders', NO_VERDICT, { status: 'running', isWaiting: true, endedAt: undefined, isHandedBack: undefined, openWork: [SHELL] })] }, { tasks: [] }],
  ['a task that passed', { agents: [tried('Orders', { kind: 'passed', round: 2 })] }, { finished: true }],
  ['a task that passed, told by its tester alone', { past: [row('w-Orders', 'Orders')], agents: [testerOf('Orders', { testResult: { kind: 'passed' } })] }, { tasks: [] }],
  ['a call that opens another flow', { agents: [NOT_PASSED] }, { title: 'Blog', tasks: open('Posts') }],
  ['a task sent again under its title', { agents: [NOT_PASSED] }, { tasks: open('Export', 'orders ') }],
  ['a count alone', { agents: [NOT_PASSED] }, { done: 1, phase: 'review' }],
  ['a row from before that is no task of the flow now', { tasks: [planned('Export')], agents: [NOT_PASSED] }, { finished: true }],
  ['a flow closed already', { agents: [NOT_PASSED], flow: { isFinished: true } }, { finished: true }],
]
for (const [name, rows, input] of FREE) test(`not refused: ${name}`, async ($, on) => {
  const { rulings } = session(on, rows)
  const { refused, lines } = await call($, input)
  expect(refused).toBeUndefined()
  expect(lines[0]).toMatch(/^ok: /)
  expect(rulings()).toEqual([])
})

test('a worker’s call is ignored, its rulings with it', async ($, on) => {
  const { whole } = session(on, { agents: [NOT_PASSED] })
  const before = whole()
  const { refused, lines } = await call($, { agentId: 'w-Orders', finished: true, rulings: [KEPT] })
  expect([refused, lines]).toEqual([undefined, ['ignored: only the main session reports the flow']])
  expect(whole()).toBe(before)
})

// ---------------------------------------------------------------------------
// What a ruling must hold.

const FAULTS: [name: string, rulings: unknown, says: string][] = [
  ['no reason', [{ ...KEPT, why: '  ' }], '"Orders": `why` is empty'],
  ['an outcome that is none', [{ ...KEPT, outcome: 'accepted' }], '"Orders": the outcome "accepted" is not known'],
  ['redone by nobody', [{ ...KEPT, outcome: 'redone' }], '"Orders": `by` must be the title of another task of the plan, the one that redoes it'],
  ['redone by a task that is not there', [{ ...KEPT, outcome: 'redone', by: 'Invoices' }], '"Orders": `by` must be the title of another task of the plan, the one that redoes it'],
  ['redone by itself', [{ ...KEPT, outcome: 'redone', by: 'orders' }], '"Orders": `by` must be the title of another task of the plan, the one that redoes it'],
  ['a title no task has', [{ ...KEPT, title: 'Invoices' }], '"Invoices": no task of the board with a tester has this title'],
  ['a task with no tester', [{ ...KEPT, title: 'Read' }], '"Read": no task of the board with a tester has this title'],
  ['no title', [{ outcome: 'kept', why: 'fine' }], 'a ruling has no `title`'],
  ['no list', KEPT, '`rulings` must be a list'],
]
for (const [name, rulings, says] of FAULTS) test(`a ruling with ${name} is refused with the whole call`, async ($, on) => {
  const { whole } = session(on, { tasks: [planned('Orders'), planned('Export'), planned('Read', { tester: undefined })], agents: [NOT_PASSED, row('r', 'Read')] })
  const before = whole()
  const { refused = '' } = await call($, { done: 1, rulings })
  expect(refused).toContain(`\n- ${says}\n`)
  expect(whole()).toBe(before)
})

test('the task that redoes it may come with the same call, or be one of the board', async ($, on) => {
  const { rulings } = session(on, { agents: [NOT_PASSED, row('w', 'Export')], flow: { tasks: [planned('Orders')] } })
  expect((await call($, { tasks: open('Orders by map'), rulings: [{ ...KEPT, outcome: 'redone', by: 'Orders by map' }] })).refused).toBeUndefined()
  expect((await call($, { rulings: [{ ...KEPT, outcome: 'redone', by: 'Export' }] })).refused).toBeUndefined()
  expect(rulings()).toMatchObject([{ by: 'Export' }])
})

test('a picture that cannot be shown is left out with its reason, the ruling counts, and no bytes are kept', async ($, on) => {
  const { rulings, whole } = session(on, { agents: [NOT_PASSED], files: { '/shots/a.png': 1_500_000, '/shots/b.png': 1_500_000 } })
  const { refused, lines } = await call($, { tasks: open('Export'), rulings: [{ ...KEPT, pictures: [{ file: '/shots/a.png' }, { file: '/shots/b.png' }, { file: '/shots/c.png' }] }] })
  expect(refused).toBeUndefined()
  expect(lines.find(line => line.startsWith('pictures left out'))).toContain('/shots/b.png (over 2 MiB with those before it), /shots/c.png (cannot be read). To show them make smaller PNG copies')
  expect(rulings()[0]?.pictures).toEqual([{ file: '/shots/a.png', modifiedAt: 77 }])
  expect(whole()).not.toContain(PNG.slice(0, 16))
})

// ---------------------------------------------------------------------------
// How long it is kept.

const resumedAt = ($: Engine, agentId: string, title: string) => $.agent.spawn({ tool_use_id: 'again', prompt: 'Do the next task.', description: title,
  subagentType: 'savvy-flow:savvy-careful', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false, resume: { agentId } })

test('a ruling outlives the plan sent again, the retired row, the row’s loss, a reload and the end, and goes with its flow', async ($, on) => {
  const { rulings, clock, valueOf, seed } = session(on, { agents: [NOT_PASSED] })
  await call($, { tasks: open('Export'), rulings: [KEPT] })
  const given = [{ ...KEPT, at: NOW }]
  await call($, { tasks: open('Export', 'Invoices'), total: 3, done: 1 })
  expect(rulings()).toEqual(given)
  await clock.set(NOW + 1000)
  await resumedAt($, 'w-Orders', 'Export')
  expect((valueOf('past') as PastRun[]).map(a => a.description)).toEqual(['Orders'])
  expect(rulings()).toEqual(given)
  seed('past', [])
  await call($, { tasks: open('Export') })
  await start($)
  expect(rulings()).toEqual(given)
  seed('agents', [])
  await call($, { finished: true })
  expect(rulings()).toEqual(given)
  await call($, { title: 'Blog', tasks: open('Posts') })
  expect(rulings()).toEqual([])
})

test('a flow saved by an earlier version has no rulings, and closes with them', async ($, on) => {
  const { rulings, valueOf } = session(on, { agents: [NOT_PASSED] })
  expect(valueOf('rulings')).toBeUndefined()
  await start($)
  expect((await call($, { finished: true })).refused).toContain('- "Orders": 1 defect, round 3')
  await call($, { finished: true, rulings: [KEPT] })
  expect(rulings()).toHaveLength(1)
})

test('the panel’s copy has the rulings', async ($, on) => {
  const { valueOf } = session(on, { agents: [NOT_PASSED] })
  await call($, { rulings: [KEPT] })
  expect((valueOf('shown') as { rulings?: TaskRuling[] }).rulings).toEqual([{ ...KEPT, at: NOW }])
})

// ---------------------------------------------------------------------------
// Of which attempt it is, and its pictures.

const WAITS = { title: 'Orders', outcome: 'waits', why: 'two looks are possible', pictures: [{ file: '/shots/a.png', says: 'the page' }] }
const YES = { title: 'orders', outcome: 'approved', why: '“yes”' }
const SHOTS = { '/shots/a.png': 900, '/shots/b.png': 900 }

const PICTURES: [name: string, given: Record<string, unknown>, kept: string[] | undefined][] = [
  ['says nothing of pictures, and those it replaces stay', {}, ['/shots/a.png']],
  ['names others, which take their place', { pictures: [{ file: '/shots/b.png' }] }, ['/shots/b.png']],
  ['takes them off with an empty list', { pictures: [] }, undefined],
  ['names one that cannot be shown, and the old ones do not come back', { pictures: [{ file: '/shots/gone.png' }] }, undefined],
]
for (const [name, given, kept] of PICTURES) test(`a new ruling ${name}`, async ($, on) => {
  const { rulings } = session(on, { agents: [NOT_PASSED], files: SHOTS })
  await call($, { tasks: open('Export'), rulings: [WAITS] })
  await call($, { rulings: [{ ...YES, ...given }] })
  expect(rulings()).toHaveLength(1)
  expect(rulings()[0]).toMatchObject({ outcome: 'approved', why: '“yes”' })
  expect(rulings()[0]?.pictures?.map(({ file }) => file)).toEqual(kept)
})

test('a picture kept from the ruling before keeps its words and the time of its file', async ($, on) => {
  const { rulings } = session(on, { agents: [NOT_PASSED], files: SHOTS })
  await call($, { rulings: [WAITS] })
  await call($, { rulings: [YES] })
  expect(rulings()[0]?.pictures).toEqual([{ file: '/shots/a.png', says: 'the page', modifiedAt: 77 }])
})

const WORKER = { provider: { plugin: 'engine', tier: 'core' } } as const
/** What a worker does: it changes a file, only looks at one, or takes a step of its own. */
const edits = ($: Engine, agentId = 'w-Orders') => $.tool.call({ ...WORKER, tool: 'Write', file_path: '/work/a.ts', content: 'a', agentId })
const looks = ($: Engine, agentId = 'w-Orders') => $.tool.call({ ...WORKER, tool: 'Read', file_path: '/work/a.ts', agentId })
const stepped = async ($: Engine) => { const stream = $.turn.step({ turnId: 'again', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: 'w-Orders' }); for await (const chunk of stream) void chunk; await stream.result }
/** A session where the workers' tools answer and their turns step. */
const atWork = (on: On, seeded: Seeded) => {
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage: { model: e.model, input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } }
  })
  for (const tool of ['Write', 'Read'] as const) on('tool.call', { tool }, () => ({ result: 'done' }))
  const held = session(on, seeded)
  const handedIn = (over: Partial<AgentRun> = {}): void => held.seed('agents', (held.valueOf('agents') as AgentRun[]).map(a => (a.status === 'running'
    ? { ...a, status: 'done', endedAt: NOW + 2000, isHandedBack: true, trial: { rounds: 3, changesAt: a.possibleChanges ?? 0, outcome: DEFECTS }, ...over } : a)))
  return { ...held, handedIn }
}

// How a task is taken up again after its ruling: in the row it has, in a new one, by another worker.
const AGAIN: [name: string, row: Partial<AgentRun>, wake: ($: Engine, seed: (key: string, value: unknown) => void, valueOf: (key: string) => unknown) => Promise<unknown>, worker: string, startedAt: number][] = [
  ['its host wakes after its report', { leftBackground: true }, $ => resumedAt($, 'w-Orders', 'Orders'), 'w-Orders', 1000],
  ['takes another step after its report', {}, stepped, 'w-Orders', 1000],
  ['is given the task again', {}, $ => resumedAt($, 'w-Orders', 'Orders'), 'w-Orders', NOW + 1000],
  ['has another take its place', {}, async (_, seed, valueOf) => seed('agents', [...valueOf('agents') as AgentRun[], row('w-2', 'Orders', { status: 'running', startedAt: NOW + 1000, endedAt: undefined })]), 'w-2', NOW + 1000],
]
for (const [name, over, wake, worker, startedAt] of AGAIN) {
  test(`a worker that ${name} and changes nothing leaves the ruling as it was`, async ($, on) => {
    const { clock, seed, valueOf, rulings, handedIn, writes } = atWork(on, { agents: [{ ...NOT_PASSED, ...over }] })
    await call($, { rulings: [KEPT] })
    const before = writes('rulings')
    await clock.set(NOW + 1000)
    await wake($, seed, valueOf)
    expect((valueOf('agents') as AgentRun[]).find(a => a.status === 'running')).toMatchObject({ agentId: worker, startedAt })
    await looks($, worker)
    handedIn()
    expect(rulings()).toEqual([{ ...KEPT, at: NOW }])
    expect(writes('rulings')).toBe(before)
    expect((await call($, { finished: true })).refused).toBeUndefined()
  })

  test(`a worker that ${name} and changes something ends the ruling for good, its pictures with it`, async ($, on) => {
    const { clock, seed, valueOf, rulings, handedIn, writes } = atWork(on, { agents: [{ ...NOT_PASSED, ...over }], files: SHOTS })
    await call($, { rulings: [WAITS] })
    await clock.set(NOW + 1000)
    await wake($, seed, valueOf)
    await edits($, worker)
    const after = writes('rulings')
    await edits($, worker)
    expect(writes('rulings')).toBe(after)
    expect(rulings()).toMatchObject([{ title: 'Orders', lapsedFrom: startedAt }])
    // Nothing waits for the user any more: it is being done again.
    expect(waitLines((await call($, { rulings: [] })).lines)).toEqual([])
    handedIn()
    expect((await call($, { finished: true })).refused).toContain('- "Orders": 1 defect, round 3')
    // The rows that changed it go, and the one before them alone is left.
    seed('agents', [])
    seed('past', [{ ...NOT_PASSED }])
    await clock.set(NOW + 3000)
    expect((await call($, { finished: true })).refused).toContain('- "Orders": 1 defect, round 3')
    expect((await call($, { finished: true, rulings: [KEPT] })).refused).toBeUndefined()
    expect(rulings()).toEqual([{ ...KEPT, at: NOW + 3000 }])
  })
}

test('a ruling given to a worker still at work ends at its next change, also one under way as it was given', async ($, on) => {
  const { rulings, seed } = atWork(on, { agents: [{ ...NOT_PASSED, status: 'running', endedAt: undefined, isHandedBack: undefined }] })
  on('tool.call', { tool: 'Edit' }, async () => {
    seed('rulings', [{ ...KEPT, at: NOW }])
    return { result: 'done' }
  })
  await $.tool.call({ ...WORKER, tool: 'Edit', file_path: '/work/a.ts', old_string: 'a', new_string: 'b', agentId: 'w-Orders' })
  expect(rulings()).toMatchObject([{ lapsedFrom: 1000 }])
})

test('a change of a task with no ruling costs no write, and another task’s ruling stays', async ($, on) => {
  const { rulings, writes } = atWork(on, { agents: [NOT_PASSED, row('w-Export', 'Export', { status: 'running', endedAt: undefined })] })
  await call($, { rulings: [KEPT] })
  const before = writes('rulings')
  await edits($, 'w-Export')
  expect(writes('rulings')).toBe(before)
  expect(rulings()).toEqual([{ ...KEPT, at: NOW }])
})

test('with no tester the panel follows, a later run ends the ruling whatever it does, and the run it was given on does not', async ($, on) => {
  const own = row('w-Orders', 'Orders', { status: 'running', endedAt: undefined })
  const { rulings, seed } = atWork(on, { tasks: [planned('Orders', { tester: undefined }), planned('Export')], agents: [own], state: { rulings: [{ ...KEPT, at: NOW }] } })
  await edits($)
  expect(rulings()).toEqual([{ ...KEPT, at: NOW }])
  seed('agents', [{ ...own, status: 'done', endedAt: NOW }, row('w-2', 'Orders', { status: 'running', startedAt: NOW + 1000, endedAt: undefined })])
  await looks($, 'w-2')
  expect(rulings()).toMatchObject([{ lapsedFrom: NOW + 1000 }])
})

test('a worker that goes on from a wait on its own work is at the same attempt: the ruling still counts', async ($, on) => {
  const { clock, seed, valueOf } = session(on, { agents: [{ ...NOT_PASSED, status: 'running', isWaiting: true, endedAt: undefined, isHandedBack: undefined }] })
  await call($, { rulings: [KEPT] })
  await clock.set(NOW + 1000)
  await resumedAt($, 'w-Orders', 'Orders')
  const [same] = valueOf('agents') as AgentRun[]
  expect(same).toMatchObject({ status: 'running', startedAt: 1000 })
  seed('agents', [{ ...same!, status: 'done', endedAt: NOW + 2000, isHandedBack: true }])
  expect((await call($, { finished: true })).refused).toBeUndefined()
})

// ---------------------------------------------------------------------------
// What waits for the user.

const waitLines = (lines: string[]): string[] => lines.filter(line => line.startsWith('waits for the user'))

test('what waits is told at each ruling and at the end, until the user has answered', async ($, on) => {
  const { rulings, flow } = session(on, { agents: [NOT_PASSED, tried('Export', NO_VERDICT)] })
  const waits = { ...KEPT, outcome: 'waits', why: 'two looks are possible' }
  const told = 'waits for the user: "Orders", "Export". Ask them, and give their answer with a new ruling.'
  expect(waitLines((await call($, { tasks: [], done: 2, total: 2, rulings: [waits, { ...waits, title: 'Export' }] })).lines)).toEqual([told])
  expect(waitLines((await call($, { phase: 'review' })).lines)).toEqual([])
  expect(waitLines((await call($, { finished: true })).lines)).toEqual([told])
  const closed = flow()
  const { lines } = await call($, { rulings: [{ title: 'orders', outcome: 'approved', why: 'yes, like this' }] })
  expect(waitLines(lines)).toEqual(['waits for the user: "Export". Ask them, and give their answer with a new ruling.'])
  expect(flow()).toEqual(closed)
  expect(rulings()).toMatchObject([{ title: 'Export', outcome: 'waits' }, { title: 'orders', outcome: 'approved', why: 'yes, like this' }])
  expect(waitLines((await call($, { rulings: [{ ...KEPT, title: 'Export' }] })).lines)).toEqual([])
})

// ---------------------------------------------------------------------------
// For the drawings.

test('the ruling of a task is found from its worker’s run and from its tester’s, with the number of the task that redoes it', () => {
  const tasks = [boardTask('Read'), boardTask('Orders'), boardTask('Orders by map')]
  const ruling: TaskRuling = { title: 'Orders', outcome: 'redone', why: 'w', by: 'orders BY map', at: AT }
  const kept = [ruling]
  expect(rulingOf(circuitRun('a', 'Orders'), tasks, kept)).toEqual({ ruling, redoneIn: 3 })
  expect(rulingOf(circuitRun('t', 'Tester · Orders', { testOf: 'orders' }), tasks, kept)).toEqual({ ruling, redoneIn: 3 })
  expect(rulingOf(circuitRun('a', 'Orders'), tasks.slice(0, 2), kept)).toEqual({ ruling })
  expect(rulingOf(circuitRun('b', 'Read'), tasks, kept)).toBeUndefined()
  const waits: TaskRuling = { title: 'Orders', outcome: 'waits', why: 'w', at: AT }
  expect(rulingOf(circuitRun('a', 'Orders'), tasks, [waits])).toEqual({ ruling: waits })
})

test('until it lapses a ruling is on every run of its task; then on those alone that began before the one that changed it', () => {
  const ruling: TaskRuling = { title: 'Orders', outcome: 'kept', why: 'w', at: AT }
  const on = (kept: readonly TaskRuling[]) => [[AT - 3 * MIN], [AT - 2 * MIN, 'orders'], [AT - MIN], [AT - MIN + 1, 'orders'], [AT + MIN]].map(([startedAt, testOf]) =>
    rulingOf({ key: testOf ? 'tester orders' : 'orders', startedAt: Number(startedAt), ...(testOf ? { testOf: String(testOf) } : {}) }, [], kept) !== undefined)
  expect(on([ruling])).toEqual([true, true, true, true, true])
  expect(on(lapsedBy([ruling], { title: 'ORDERS', startedAt: AT - MIN }, true))).toEqual([true, true, false, false, false])
})

test('a ruling lapses once, and a list where none does comes back as it is', () => {
  const kept: TaskRuling[] = [{ title: 'Orders', outcome: 'kept', why: 'w', at: AT }]
  expect(lapsedBy(kept, { title: 'Export', startedAt: AT + 1 }, true)).toBe(kept)
  expect(lapsedBy(kept, { title: 'Orders', startedAt: AT }, false)).toBe(kept)
  const lapsed = lapsedBy(kept, { title: 'Orders', startedAt: AT + 5 }, false)
  expect(lapsed).toEqual([{ ...kept[0], lapsedFrom: AT + 5 }])
  expect(lapsedBy(lapsed, { title: 'Orders', startedAt: AT + 9 }, true)).toBe(lapsed)
})

test('a refusal in Italian names every fault and every task at once', () => {
  const held = { flow: flowOf([planned('Ordini'), planned('Stampa')]), board: [], kept: [], runs: [
    circuitRun('a', 'Stampa', { state: 'done', trialTag: { tag: { kind: 'noVerdict' }, round: 2 } })] }
  const ruled = ruledBy({ isFinished: true, opensFlow: false, rulings: [{ title: 'Ordini', outcome: 'kept', why: '' }] }, held, 'it')
  expect('refused' in ruled && ruled.refused.match(/^- .*/gm)).toEqual(['- "Ordini": `why` è vuoto', '- "Stampa": nessun esito, giro 2'])
})

// ---------------------------------------------------------------------------
// On the desktop: the tile, the card, the pictures.

const PANE = { plugin: 'savvy-progress', component: 'Pane', requestId: 'savvy-agents', surface: 'desktop',
  props: { title: 'Agents', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} } } as const
const paneOf = async ($: Engine) => {
  const ui = await $.ui.mount(PANE)
  const sources = (await ui.findAll({ type: 'Svg' })).map(({ props }) => String(props.source))
  const images = (await ui.findAll({ type: 'Image' })).map(({ props }) => props)
  const buttons = (await ui.findAll({ type: 'Button' })).map(({ key, props }) => ({ key: String(key), label: String(props.label) }))
  await ui.unmount()
  return { whole: sources.join(''), images, buttons }
}
const press = async ($: Engine, label: string): Promise<void> => {
  const found = (await paneOf($)).buttons.find(button => button.label === label)
  if (!found) throw new Error(`no button says ${label}`)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: found.key })
  await ui.unmount()
}
const CIRCUIT = { options: { view: 'circuit' } } as const
const TESTED = [NOT_PASSED, testerOf('Orders', { testResult: { kind: 'defects', highCount: 1 }, testFound: [{ grade: 'high', text: 'two rows' }] })]
const ruledBefore = (over: Partial<TaskRuling>): { rulings: TaskRuling[] } => ({ rulings: [{ title: 'Orders', outcome: 'kept', why: 'the two rows are two orders', at: 9000, ...over }] })

test('a wait that turns into an approval is drawn again on the tile, with the tester’s word still there', CIRCUIT, async ($, on) => {
  session(on, { agents: TESTED, state: ruledBefore({ outcome: 'waits' }) })
  await start($)
  const before = (await paneOf($)).whole
  expect(before).toContain('>waits for you<')
  await call($, { rulings: [{ ...KEPT, outcome: 'approved', why: '“fine”' }] })
  const after = (await paneOf($)).whole
  expect(after).toContain('>approved by you<')
  expect(after).not.toContain('>waits for you<')
  expect(after).toMatch(/>1 defect( · round 3)?</)
})

test('from the card to the pictures, read once and kept out of the state, and Back to the card', CIRCUIT, async ($, on) => {
  const { valueOf, whole, read } = session(on, { agents: TESTED, files: { '/shots/a.png': 400, '/shots/b.png': 400 },
    state: ruledBefore({ left: 'the label', pictures: [{ file: '/shots/a.png', says: 'The page', modifiedAt: 77 }, { file: '/shots/b.png', modifiedAt: 1 }, { file: '/shots/gone.png' }] }) })
  await start($)
  await press($, 'A: Orders')
  await press($, 'Orchestrator: kept, 3 pictures')
  expect(valueOf('opened')).toMatchObject({ kind: 'pictures', card: { kind: 'worker', worker: 'w-Orders' } })
  const shown = await paneOf($)
  for (const text of ['1. Orders', 'kept', 'the two rows are two orders', 'Left: the label', 'The page', 'b.png', 'The file has changed since the decision.', '/shots/gone.png', 'The file is gone, or cannot be read.']) expect(shown.whole).toContain(`>${text}<`)
  expect(shown.images).toMatchObject([{ source: { png: PNG }, alt: 'The page' }, { source: { png: PNG }, alt: 'b.png' }])
  const times = read.length
  expect(times).toBeGreaterThan(0)
  await paneOf($)
  expect(read).toHaveLength(times)
  expect(whole()).not.toContain(PNG)

  await press($, 'Back')
  expect(valueOf('opened')).toMatchObject({ kind: 'worker', worker: 'w-Orders' })
  expect((await paneOf($)).whole).toContain('>Orchestrator: kept<')
  await press($, 'Back')
  expect(valueOf('opened')).toBeNull()
})

test('the pictures’ view follows the ruling while it is open, and gives way to the board when the ruling goes', CIRCUIT, async ($, on) => {
  const { rulings } = session(on, { agents: TESTED, files: { '/shots/a.png': 400 }, flow: { isFinished: true },
    state: { ...ruledBefore({ outcome: 'waits', pictures: [{ file: '/shots/a.png' }] }), opened: { kind: 'pictures', card: { kind: 'worker', worker: 'w-Orders', from: null, at: 0 }, at: 9500 } } })
  await start($)
  expect((await paneOf($)).whole).toContain('>waits for you<')
  await call($, { rulings: [{ ...KEPT, outcome: 'approved', why: '“fine”' }] })
  const after = await paneOf($)
  expect(after.whole).toContain('>approved by you<')
  expect(after.images).toHaveLength(1)
  // Another flow, whose first call takes the rulings away.
  await call($, { title: 'Store', tasks: open('Read') })
  expect(rulings()).toEqual([])
  const gone = await paneOf($)
  expect([gone.images.length, gone.whole.includes('id="sv-board"')]).toEqual([0, true])
})

test('pictures whose ruling has ended give way to the card they were opened from, and Back goes on from there', CIRCUIT, async ($, on) => {
  const { valueOf } = session(on, { agents: TESTED, files: { '/shots/a.png': 400 }, state: {
    ...ruledBefore({ lapsedFrom: 1000, pictures: [{ file: '/shots/a.png' }] }),
    opened: { kind: 'pictures', card: { kind: 'worker', worker: 'w-Orders', from: 'gantt', at: 0 }, at: 9500 } } })
  await start($)
  const shown = await paneOf($)
  expect([shown.images.length, shown.whole.includes('@keyframes wc-now'), shown.whole.includes('Orchestrator:')]).toEqual([0, true, false])
  // A press on the card goes on from the card too.
  await press($, 'Tester, round 3: 1 defect')
  expect(valueOf('opened')).toMatchObject({ kind: 'worker', worker: 't-Orders', via: [{ worker: 'w-Orders' }] })
})

test('with the card gone too the board is shown, as for a card that is gone', CIRCUIT, async ($, on) => {
  session(on, { agents: TESTED, files: { '/shots/a.png': 400 }, state: { ...ruledBefore({ pictures: [{ file: '/shots/a.png' }] }),
    opened: { kind: 'pictures', card: { kind: 'worker', worker: 'w-gone', from: null, at: 0 }, at: 9500 } } })
  await start($)
  const shown = await paneOf($)
  expect([shown.images.length, shown.whole.includes('id="sv-board"')]).toEqual([0, true])
})

test('Back from that card goes where it came from', CIRCUIT, async ($, on) => {
  const { valueOf } = session(on, { agents: TESTED, state: {
    ...ruledBefore({ lapsedFrom: 1000, pictures: [{ file: '/shots/a.png' }] }),
    opened: { kind: 'pictures', card: { kind: 'worker', worker: 'w-Orders', from: 'gantt', at: 0 }, at: 9500 } } })
  await start($)
  await press($, 'Back')
  expect(valueOf('opened')).toMatchObject({ kind: 'gantt' })
})

test('the bubble of a task done again opens the card of the worker that does it', CIRCUIT, async ($, on) => {
  const { valueOf } = session(on, { agents: [...TESTED, row('w-Export', 'Export', { startedAt: 9500, endedAt: undefined, status: 'running' })], state: ruledBefore({ outcome: 'redone', by: 'Export' }) })
  await start($)
  await press($, 'A: Orders')
  await press($, 'Orchestrator: redone in 2')
  expect(valueOf('opened')).toMatchObject({ kind: 'worker', worker: 'w-Export', via: [{ worker: 'w-Orders' }] })
})
