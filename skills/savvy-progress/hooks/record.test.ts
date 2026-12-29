import { expect, test } from 'claude-code/testing'
import { began, ended, commandName, durationsOf, flowDurations, relayActionFrom, relayed, runsFrom, withSample } from './record'
import type { RunSample } from '../types'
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
  expect(d.spans).toEqual([{ kind: 'read', from: 100, to: 300 }, { kind: 'cmd', from: 200, to: 400 }])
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
  expect(b.spans).toEqual([{ kind: 'cmd', from: 10_000, to: 11_000 }, { kind: 'cmd', from: 50_000, to: 60_000 }])
})

const cmd = (seq: number, what: string, over: Partial<RelayAction> = {}): RelayAction => ({ seq, kind: 'cmd', what, paths: [], from: seq * 10_000, ...over })
const live = (...actions: RelayAction[]) => ({ state: 'running', updatedAt: 900_000, actions })

test('a relayed end with red tests closes with the count instead of an error', () => {
  const open = relayed(empty(), 'one', live(cmd(1, 'bun test')))
  const closed = relayed(open, 'one', live(cmd(1, 'bun test', { to: 11_000, failed: true, red: 3 })))
  expect(closed.commands).toEqual([{ name: 'bun test', outcomes: [3] }])
  expect(closed.last).toEqual([{ kind: 'cmd', what: 'bun test', red: 3 }])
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
  // The same object: nothing to write.
  expect(relayed(once, 'one', file)).toBe(once)
  expect(relayed(JSON.parse(JSON.stringify(once)), 'one', file)).toEqual(once)
})

test('an action still going is closed when a later reading holds its end', () => {
  const open = relayed(empty(), 'one', live(cmd(1, 'bun test')))
  expect(open.commands).toEqual([{ name: 'bun test', outcomes: ['open'] }])
  expect(open.spans).toEqual([{ kind: 'cmd', from: 10_000 }])
  const closed = relayed(JSON.parse(JSON.stringify(open)), 'one', live(cmd(1, 'bun test', { to: 15_000, failed: true }), cmd(2, 'git status', { to: 21_000 })))
  expect(closed.commands).toEqual([{ name: 'bun test', outcomes: ['fail'] }, { name: 'git status', outcomes: ['ok'] }])
  expect(closed.spans).toEqual([{ kind: 'cmd', from: 10_000, to: 15_000 }, { kind: 'cmd', from: 20_000, to: 21_000 }])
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
  expect(relayed(open, 'one', live(cmd(30, 'git status', { to: 301_000 }))).spans).toEqual([{ kind: 'cmd', from: 10_000, to: 301_000 }])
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
