import { expect, test } from 'claude-code/testing'
import { began, ended, commandName, durationsOf, flowDurations, isCounted, recordedAfter, relayActionFrom, relayed, runsFrom, withSample } from './record'
import type { EndedRun } from './record'
import type { RecordedTask, RunSample } from '../types'
import type { RelayAction, Trail } from './trail'

const empty = (): Trail => ({ spans: [], files: [], commands: [], last: [] })

test('command names retain only safe programs and subcommands', () => {
  expect(commandName('cd app && TOKEN=abc bun test src/a.ts')).toBe('bun test')
  expect(commandName('/usr/bin/python x.py')).toBe('python')
  expect(commandName('curl -H "Authorization: x"')).toBe('curl')
  expect(commandName('git status; echo "secret; value"')).toBe('git status')
})

test('overlapping calls close their own spans', () => {
  const a = began(empty(), 'Read', { file_path: '/root/src/a.ts' }, 100)
  const b = began(a.trail, 'Bash', { command: 'bun test a.ts' }, 200)
  const c = ended(b.trail, a.token, 300, false)
  const d = ended(c, b.token, 400, true)
  expect(d.spans).toEqual([
    { kind: 'read', from: 100, to: 300, items: [{ name: 'src/a.ts', count: 1 }] },
    { kind: 'cmd', from: 200, to: 400, items: [{ name: 'bun test', count: 1, outcome: 'fail' }] },
  ])
  expect(d.files).toEqual([{ path: 'src/a.ts', reads: 1, edits: 0 }])
  expect(d.commands).toEqual([{ name: 'bun test', outcomes: ['fail'] }])
})

test('durations preserve the stored order per tier', () => {
  expect(durationsOf({ small: [{ at: 1, ms: 20, usd: 0, model: 'm', rounds: 1, sentBack: 0 }, { at: 2, ms: 30, usd: 0, model: 'm', rounds: 1, sentBack: 0 }] })).toEqual({ small: [20, 30] })
})

test('overlapping identical commands keep their own outcomes in start order', () => {
  const a = began(empty(), 'Bash', { command: 'bun test a' }, 100)
  const b = began(a.trail, 'Bash', { command: 'bun test b' }, 200)
  const c = ended(b.trail, b.token, 300, true)
  const d = ended(c, a.token, 400, false)
  expect(d.commands).toEqual([{ name: 'bun test', outcomes: ['ok', 'fail'] }])
})

test('red tests are recorded on the matching command when two have the same name', () => {
  const a = began(empty(), 'Bash', { command: 'bun test a' }, 100)
  const b = began(a.trail, 'Bash', { command: 'bun test b' }, 200)
  const closed = ended(b.trail, a.token, 300, 3)
  expect(closed.commands).toEqual([{ name: 'bun test', outcomes: [3, 'open'] }])
  expect(closed.last).toEqual([{ kind: 'cmd', what: 'bun test', red: 3 }, { kind: 'cmd', what: 'bun test' }])
})

test('shell syntax inside arguments cannot become a recorded command name', () => {
  expect(commandName('echo one\\; secret')).toBe('echo')
  expect(commandName('echo $(printf hidden; secret)')).toBe('echo')
})

test('comments and shell expansions cannot supply a command name', () => {
  expect(commandName('echo safe # ignored; secret')).toBe('echo')
  expect(commandName('echo ${VALUE:-one;secret}')).toBe('')
})

test('names programs despite quoted or substituted arguments', () => {
  expect(commandName('git commit -m "fix(x): y"')).toBe('git commit')
  expect(commandName('"C:/Program Files/Git/bin/git.exe" status')).toBe('git status')
  expect(commandName('& "C:/x/python.exe" -m pytest')).toBe('python')
  expect(commandName('cd "$(pwd)" && npm test')).toBe('npm test')
  expect(commandName('bun test "a (1).ts"')).toBe('bun test')
  expect(commandName('"C:\\Program Files\\PowerShell\\7\\pwsh.exe" -Command \'git status\'')).toBe('git status')
  expect(commandName('echo $(printf hidden; secret)')).toBe('echo')
})

test('spans read late take their place in time and join only what was close', () => {
  const late = ended(began(empty(), 'Bash', { command: 'codex exec' }, 50_000).trail, { span: { kind: 'cmd', from: 50_000 }, kind: 'cmd', what: 'codex exec' }, 60_000, false)
  const a = began(late, 'Bash', { command: 'bun test' }, 10_000)
  const b = ended(a.trail, a.token, 11_000, false)
  expect(b.spans).toEqual([
    { kind: 'cmd', from: 10_000, to: 11_000, items: [{ name: 'bun test', count: 1, outcome: 'ok' }] },
    { kind: 'cmd', from: 50_000, to: 60_000, items: [{ name: 'codex exec', count: 1, outcome: 'ok' }] },
  ])
})

test('a joined stretch counts the same file and keeps only its first three names', () => {
  const paths = ['C:\\work\\src\\a.ts', '/work/src/b.ts', '/work/src/a.ts', '/work/src/c.ts', '/work/src/d.ts']
  const did = paths.reduce((trail, file_path, i) => {
    const start = began(trail, 'Edit', { file_path }, 100 * i)
    return ended(start.trail, start.token, 100 * i + 50, false)
  }, empty())
  expect(did.spans).toEqual([{ kind: 'edit', from: 0, to: 450, items: [
    { name: 'src/a.ts', count: 2 }, { name: 'src/b.ts', count: 1 }, { name: 'src/c.ts', count: 1 },
  ], otherItems: 1 }])
})

test('a joined command stores its name and how its last call ended, without any arguments', () => {
  const a = began(empty(), 'Bash', { command: 'npm test --filter hidden-one' }, 100)
  const b = began(a.trail, 'PowerShell', { command: 'npm test --filter hidden-two' }, 200)
  const closed = ended(ended(b.trail, b.token, 300, 3), a.token, 400, 2)
  expect(closed.spans).toEqual([{ kind: 'cmd', from: 100, to: 400, items: [{ name: 'npm test', count: 2, outcome: 3 }] }])
  expect(JSON.stringify(closed.spans)).not.toContain('hidden-')
})

test('an overflow merge keeps the names of the kind left on the timeline', () => {
  const a = began(empty(), 'Read', { file_path: '/root/src/a.ts' }, 0)
  const b = began(ended(a.trail, a.token, 10, false), 'Edit', { file_path: '/root/src/b.ts' }, 11)
  const closed = ended(b.trail, b.token, 20, false)
  const old: Trail = { ...closed, spans: [...closed.spans, ...Array.from({ length: 118 }, (_, i) => ({ kind: 'cmd' as const, from: (i + 1) * 10_000, to: (i + 1) * 10_000 + 5 }))] }
  const next = began(old, 'Read', { file_path: 'src/c.ts' }, 1_200_000)
  expect(next.trail.spans).toHaveLength(120)
  expect(next.trail.spans[0]).toEqual({ kind: 'read', from: 0, to: 20, items: [{ name: 'src/a.ts', count: 1 }] })
})

const cmd = (seq: number, what: string, over: Partial<RelayAction> = {}): RelayAction => ({ seq, kind: 'cmd', what, paths: [], from: seq * 10_000, ...over })
const live = (...actions: RelayAction[]) => ({ state: 'running', updatedAt: 900_000, actions })

test('a relayed end with red tests closes with the count instead of an error', () => {
  const open = relayed(empty(), 'one', live(cmd(1, 'bun test')))
  const closed = relayed(open, 'one', live(cmd(1, 'bun test', { to: 11_000, failed: true, red: 3 })))
  expect(closed.commands).toEqual([{ name: 'bun test', outcomes: [3] }])
  expect(closed.last).toEqual([{ kind: 'cmd', what: 'bun test', red: 3 }])
  expect(closed.spans).toEqual([{ kind: 'cmd', from: 10_000, to: 11_000, items: [{ name: 'bun test', count: 1, outcome: 3 }] }])
})

test('a reported red count takes precedence over the old failure field', () => {
  const command = { seq: 1, kind: 'cmd', what: 'bun test', from: 5, to: 9 }
  expect(relayActionFrom({ ...command, failed: true, red: 3 })).toEqual({ ...command, paths: [], red: 3 })
})

for (const red of [0, -1, 1.5, '3', null, Infinity]) {
  test(`an invalid relay count (${red}) leaves the legacy action readable`, () => {
    const command = { seq: 1, kind: 'cmd', what: 'bun test', from: 5, to: 9, failed: true }
    expect(relayActionFrom({ ...command, red })).toEqual({ ...command, paths: [] })
  })
}

test('the actions of a Codex session are counted once, however often its file is read', () => {
  const file = live(cmd(1, 'git status', { to: 11_000 }), { seq: 2, kind: 'edit', what: 'src/a.ts', paths: ['src/a.ts', 'src/b.ts'], from: 20_000, to: 20_000 })
  const once = relayed(empty(), 'one', file)
  expect(once.commands).toEqual([{ name: 'git status', outcomes: ['ok'] }])
  expect(once.files).toEqual([{ path: 'src/a.ts', reads: 0, edits: 1 }, { path: 'src/b.ts', reads: 0, edits: 1 }])
  expect(once.last).toEqual([{ kind: 'cmd', what: 'git status' }, { kind: 'edit', what: 'src/a.ts' }])
  expect(once.spans[1]).toEqual({ kind: 'edit', from: 20_000, to: 20_000, items: [{ name: 'src/a.ts', count: 1 }, { name: 'src/b.ts', count: 1 }] })
  // The same object: nothing to write.
  expect(relayed(once, 'one', file)).toBe(once)
  expect(relayed(JSON.parse(JSON.stringify(once)), 'one', file)).toEqual(once)
})

test('an action still going is closed when a later reading holds its end', () => {
  const open = relayed(empty(), 'one', live(cmd(1, 'bun test')))
  expect(open.commands).toEqual([{ name: 'bun test', outcomes: ['open'] }])
  expect(open.spans).toEqual([{ kind: 'cmd', from: 10_000, items: [{ name: 'bun test', count: 1 }] }])
  const closed = relayed(JSON.parse(JSON.stringify(open)), 'one', live(cmd(1, 'bun test', { to: 15_000, failed: true }), cmd(2, 'git status', { to: 21_000 })))
  expect(closed.commands).toEqual([{ name: 'bun test', outcomes: ['fail'] }, { name: 'git status', outcomes: ['ok'] }])
  expect(closed.spans).toEqual([
    { kind: 'cmd', from: 10_000, to: 15_000, items: [{ name: 'bun test', count: 1, outcome: 'fail' }] },
    { kind: 'cmd', from: 20_000, to: 21_000, items: [{ name: 'git status', count: 1, outcome: 'ok' }] },
  ])
})

test('a second Codex session goes on in the trail, its own count from one', () => {
  const first = relayed(empty(), 'one', live(cmd(1, 'git status', { to: 11_000 }), cmd(2, 'git diff', { to: 21_000 })))
  const second = relayed(first, 'two', live(cmd(1, 'bun test', { from: 90_000, to: 91_000 })))
  expect(second.commands.map(c => c.name)).toEqual(['git status', 'git diff', 'bun test'])
  expect(relayed(second, 'one', live(cmd(2, 'git diff', { to: 21_000 })))).toBe(second)
})

test('an action whose end is lost is closed when its session is over or its file lists it no more', () => {
  const open = relayed(empty(), 'one', live(cmd(1, 'bun test')))
  expect(relayed(open, 'one', { state: 'failed', updatedAt: 70_000, actions: [cmd(1, 'bun test')] })).toMatchObject({ spans: [{ to: 70_000 }], commands: [{ outcomes: ['fail'] }] })
  // Closed where the first one still listed begins, and joined to it.
  expect(relayed(open, 'one', live(cmd(30, 'git status', { to: 301_000 }))).spans).toEqual([{ kind: 'cmd', from: 10_000, to: 301_000,
    items: [{ name: 'bun test', count: 1, outcome: 'ok' }, { name: 'git status', count: 1, outcome: 'ok' }] }])
})

test('a reported action keeps the name of its command and the end of its paths, nothing else', () => {
  expect(relayActionFrom({ seq: 1, kind: 'cmd', what: 'cd /home/me/app && TOKEN=hidden npm test --key hidden', from: 5, to: 9, failed: true, more: 'hidden' }))
    .toEqual({ seq: 1, kind: 'cmd', what: 'npm test', paths: [], from: 5, to: 9, failed: true })
  expect(relayActionFrom({ seq: 2, kind: 'edit', what: ['C:\\hidden\\src\\a.ts', '/hidden/src/a.ts', 'b.ts'], from: 5 }))
    .toEqual({ seq: 2, kind: 'edit', what: 'src/a.ts', paths: ['src/a.ts', 'b.ts'], from: 5 })
})

test('the word a cut command ends with is no name', () => {
  const lead = `echo ${'x'.repeat(282)}; `
  expect(relayActionFrom({ seq: 1, kind: 'cmd', what: `${lead}git stat`, from: 5 })?.what).toBe('git stat')
  expect(relayActionFrom({ seq: 1, kind: 'cmd', what: `${lead}git  status`, from: 5 })?.what).toBe('git')
})

test('an action that cannot be read is none', () => {
  const good = { seq: 1, kind: 'cmd', what: 'npm test', from: 5 }
  for (const over of [{ seq: '1' }, { kind: 'read' }, { what: 3 }, { what: ['a'] }, { from: null }, { to: 4 }, { failed: 'no' }, { kind: 'edit' }, { kind: 'edit', what: [3] }]) {
    expect([over, relayActionFrom({ ...good, ...over })]).toEqual([over, undefined])
  }
  expect([null, 'x', []].map(relayActionFrom)).toEqual([undefined, undefined, undefined])
})

const sample = (over: Partial<RunSample> = {}): RunSample => ({ at: 1, ms: 20, usd: 0, model: 'm', rounds: 1, sentBack: 0, ...over })

test('a further round takes the place of its task\'s sample, also in another tier', () => {
  const other = sample({ at: 9 })
  expect(withSample({ light: [sample(), other] }, 'light', sample({ ms: 50, rounds: 2 }), { tier: 'light', sample: sample() })).toEqual({ light: [other, sample({ ms: 50, rounds: 2 })] })
  expect(withSample({ light: [sample(), other] }, 'heavy', sample({ ms: 50, rounds: 2 }), { tier: 'light', sample: sample() })).toEqual({ light: [other], heavy: [sample({ ms: 50, rounds: 2 })] })
})

test('a tier keeps its last twenty samples', () => {
  const twenty = Array.from({ length: 20 }, (_, at) => sample({ at }))
  expect(withSample({ light: twenty }, 'light', sample({ at: 20 })).light?.map(s => s.at)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20])
})

test('a stored value that is no record of runs gives none', () => {
  expect([undefined, null, 3, []].map(runsFrom)).toEqual([{}, {}, {}, {}])
  expect(runsFrom({ light: [sample(), { at: 'x' }, null], heavy: 'x' })).toEqual({ light: [sample()], heavy: [] })
})

test('samples written before there were sizes are good as they are, and one with an unknown size keeps its time', () => {
  const old = { light: [sample(), sample({ at: 2, size: 'M' })] }
  expect(runsFrom(old)).toEqual(old)
  expect(runsFrom({ light: [{ ...sample(), size: 'huge' }] })).toEqual({ light: [sample()] })
})

test('the tasks that had a size are told by size too, each once: the others\', the recorded ones and those only finished', () => {
  const mine = sample({ at: 50, ms: 100, size: 'L' })
  const others = [sample({ at: 5, ms: 70, size: 'L' }), sample({ at: 6, ms: 80 })]
  const finished = [{ title: 'orders', tier: 'careful', ms: 90, endedAt: 50, size: 'L' as const }, { title: 'export', tier: 'light', ms: 20, endedAt: 60, size: 'S' as const }]
  expect(flowDurations({ careful: [...others, mine] }, { orders: { tier: 'careful', sample: mine, runs: ['w1@0'] } }, finished))
    .toEqual({ durations: { careful: [70, 80] }, ownDurations: { careful: [100], light: [20] }, sizeDurations: { L: [70, 100], S: [20] } })
})

test("this flow's tasks are apart from the others' and count once each: a recorded one as recorded, the rounds of another as one task", () => {
  const [mine, other] = [sample({ at: 50, ms: 100 }), sample({ at: 5, ms: 70 })]
  const recorded = { orders: { tier: 'careful', sample: mine, runs: ['w1@0'] } }
  const finished = [{ title: 'orders', tier: 'careful', ms: 90, endedAt: 50 }, { title: 'export', tier: 'light', ms: 20, endedAt: 60 }, { title: 'export', tier: 'light', ms: 30, endedAt: 80 }]
  expect(flowDurations({ careful: [other, mine] }, recorded, finished)).toEqual({ durations: { careful: [70] }, ownDurations: { careful: [100], light: [50] } })
  expect(flowDurations({}, {}, [])).toEqual({ durations: {}, ownDurations: {} })
})

test("this flow's tasks come in the order they ended, also one done again and one the list no longer has", () => {
  const recorded = { again: { tier: 'light', sample: sample({ at: 10, ms: 1 }), runs: ['w1@0', 'w1@60'] }, cleared: { tier: 'light', sample: sample({ at: 40, ms: 2 }), runs: ['w2@0'] } }
  const finished = [{ title: 'new', tier: 'light', ms: 3, endedAt: 60 }, { title: 'again', tier: 'light', ms: 1, endedAt: 90 }]
  expect(flowDurations({}, recorded, finished).ownDurations).toEqual({ light: [2, 3, 1] })
})

// ---------------------------------------------------------------------------
// What a task's record becomes with each run of it that is over.

const runOver = (over: Partial<EndedRun> = {}): EndedRun => ({ id: 'w1@0', tier: 'careful', model: 'm', endedAt: 100, ms: 40, usd: 2, codexUsd: 0, isPriced: true, isStopped: false, sentBack: 0, ...over })
/** The record after these runs, one after the other. */
const after = (...runs: EndedRun[]): RecordedTask | undefined => runs.reduce<RecordedTask | undefined>((known, run) => recordedAfter(known, run).task, undefined)
const STOP = { at: 100, ms: 0, usd: 0, model: 'm', rounds: 0, sentBack: 0, stopped: 1 }

test('a further round adds its time, cost and returns to those before it, from when the first ended', () => {
  expect(after(runOver({ sentBack: 1, size: 'M' }), runOver({ id: 'w1@200', endedAt: 300, ms: 5, usd: 1, codexUsd: 3 }))?.sample)
    .toEqual({ at: 100, ms: 45, usd: 6, model: 'm', rounds: 2, sentBack: 1, size: 'M', isPriced: true })
})

test('a cost is marked when all of it is known: not with a part that is not, nor over one an earlier version took, nor at zero', () => {
  expect(after(runOver({ isPriced: false }))?.sample.isPriced).toBeUndefined()
  expect(after(runOver({ usd: 0 }))?.sample.isPriced).toBeUndefined()
  const old: RecordedTask = { tier: 'careful', sample: sample({ usd: 9 }), runs: ['w0@0'] }
  expect(recordedAfter(old, runOver()).sample).toEqual(sample({ usd: 11, ms: 60, rounds: 2 }))
})

test('a task only ever stopped counts its stops, and nothing of their time or cost', () => {
  expect(after(runOver({ isStopped: true }), runOver({ id: 'w2@0', isStopped: true, endedAt: 500 }))?.sample).toEqual({ ...STOP, stopped: 2 })
})

test('a stop of a finished task leaves its sample as it was but for the count', () => {
  expect(after(runOver(), runOver({ id: 'w1@200', isStopped: true, endedAt: 900 }))?.sample).toEqual({ at: 100, ms: 40, usd: 2, model: 'm', rounds: 1, sentBack: 0, isPriced: true, stopped: 1 })
})

test('a stop stays with the tier it happened in when another tier finishes the task', () => {
  const { sample: stored, tier, earlier } = recordedAfter(after(runOver({ isStopped: true })), runOver({ id: 'w2@0', tier: 'heavy' }))
  expect([tier, stored.stopped, earlier]).toEqual(['heavy', undefined, undefined])
})

test('a stop in another tier than the one that finished the task is that tier\'s, and the task keeps its sample', () => {
  const { task, tier, sample: stored, earlier } = recordedAfter(after(runOver()), runOver({ id: 'w2@0', tier: 'heavy', isStopped: true }))
  expect([tier, stored, earlier]).toEqual(['heavy', STOP, undefined])
  expect(task).toMatchObject({ tier: 'careful', sample: { ms: 40, rounds: 1 }, runs: ['w1@0', 'w2@0'] })
})

test('a run is counted once, and again only when one counted as stopped has finished', () => {
  const stop = after(runOver({ isStopped: true }))!
  expect([isCounted(stop, runOver({ isStopped: true })), isCounted(stop, runOver()), isCounted(stop, runOver({ id: 'w2@0' }))]).toEqual([true, false, false])
  const finished = recordedAfter(stop, runOver()).task
  expect(finished).toEqual({ tier: 'careful', sample: { at: 100, ms: 40, usd: 2, model: 'm', rounds: 1, sentBack: 0, isPriced: true }, runs: ['w1@0'] })
  expect([isCounted(finished, runOver()), isCounted(finished, runOver({ isStopped: true }))]).toEqual([true, true])
})

test('of two tasks stopped at one moment, the one that then finishes takes the place of its own stop only', () => {
  const twice = { careful: [sample(STOP), sample(STOP)] }
  const { sample: stored, earlier } = recordedAfter(after(runOver({ isStopped: true })), runOver({ id: 'w2@0' }))
  expect(withSample(twice, 'careful', stored, earlier).careful?.map(s => s.rounds)).toEqual([0, 1])
})

test('a task only stopped is in no duration, of its tier, of its size or of this flow', () => {
  const stop = sample({ ...STOP, size: 'M' })
  expect(durationsOf({ careful: [stop, sample({ ms: 7 })] })).toEqual({ careful: [7] })
  const finished = [{ title: 'orders', tier: 'careful', ms: 90, endedAt: 50 }]
  expect(flowDurations({ careful: [stop, sample({ ...STOP, at: 3, size: 'S' })] }, { orders: { tier: 'careful', sample: stop, runs: ['w1@0'] } }, finished))
    .toEqual({ durations: { careful: [] }, ownDurations: { careful: [90] } })
})

test('a version from before these fields reads the samples, and writes them back whole', () => {
  // Its rule for a sample, and what it keeps of one.
  const isTime = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value) && value >= 0
  const isSample = (s: RunSample): boolean => typeof s.model === 'string' && [s.at, s.ms, s.usd, s.rounds, s.sentBack].every(isTime)
  const samples = [after(runOver())!.sample, after(runOver({ isStopped: true }))!.sample]
  expect(samples.filter(isSample)).toEqual(samples)
  expect(samples.map(({ usd }) => usd)).toEqual([2, 0])
  expect(runsFrom(JSON.parse(JSON.stringify({ careful: samples })))).toEqual({ careful: samples })
})

test('a mark or a count of stops that is none is left out, and the sample stays', () => {
  for (const bad of [{ isPriced: 'yes' }, { isPriced: false }, { stopped: 0 }, { stopped: -1 }, { stopped: 1.5 }, { stopped: 'two' }]) {
    expect([bad, runsFrom({ light: [{ ...sample(), ...bad }] })]).toEqual([bad, { light: [sample()] }])
  }
})
