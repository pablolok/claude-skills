import { expect, test } from 'claude-code/testing'

import { changesOf, endedIn, mayChange, openedWork, withEnded, withOpen, withPossible } from './changes'

const CHECK = 'npm test'

for (const command of [
  'python tools/render_poses.py', 'node build.mjs', 'npm run build', 'blender -b hero.blend -P pose.py', './make.sh', 'sed -i s/a/b/ file', 'echo a > file',
  'cat a > build.log', 'cat a >> "b"', 'git status > file', 'git diff --output=file', 'git checkout x', 'rg --pre ./run.sh x', 'cat $(node build.mjs)', 'cat `node build.mjs`',
  'cat <(node build.mjs)', 'cat (node build.mjs)', 'git status; node build.mjs', 'ls | node build.mjs', 'ls | xargs rm', 'cat a\nnode build.mjs', 'ls & node build.mjs',
  'cat a | % { node build.mjs }', "cat 'a", 'catalog', 'python tools/fix.py && npm test', 'npm test | tail',
]) test(`may have changed something: ${JSON.stringify(command)}`, () => {
  expect(mayChange('Bash', { command }, CHECK)).toBe(true)
  expect(mayChange('PowerShell', { command }, CHECK)).toBe(true)
})

for (const command of [
  'ls', 'cat a.txt', 'head -5 a', 'tail -n 3 a', 'wc -l a', 'grep -rn "a > b" src', "rg 'x|y' src", 'pwd', 'git status', 'git diff --stat', 'git log -3', 'git show HEAD:a',
  'git --no-pager -C "my repo" diff', 'cd app && git status', 'cat a 2>/dev/null | head -3', 'ls missing 2>&1', 'Get-Content a.txt | Select-String x', 'Get-ChildItem src',
  '# the state\ngit status', 'npm test', 'npm test > out.txt 2>&1', 'cd app && timeout 60 npm test',
]) test(`surely changed nothing: ${JSON.stringify(command)}`, () => expect(mayChange('Bash', { command }, CHECK)).toBe(false))

test('a tool changes something unless it is known to read', () => {
  for (const tool of ['Read', 'Grep', 'Glob', 'ToolSearch', 'Skill', 'WebFetch', 'WebSearch', 'SubagentHandback', 'mcp__savvy-progress__progress']) expect(mayChange(tool, {})).toBe(false)
  for (const tool of ['Edit', 'Write', 'Agent', 'TaskStop', 'mcp__blender__execute_blender_code', 'mcp__other__read']) expect(mayChange(tool, {})).toBe(true)
  expect(mayChange('Bash', {})).toBe(true)
})

test('what a call left running is known by the id in its result, and a command by its words too', () => {
  expect(openedWork({ command: 'node  serve.mjs\n --port 80' }, { stdout: '', backgroundTaskId: 'b1' }, true)).toEqual({ id: 'b1', command: 'node serve.mjs --port 80' })
  expect(openedWork({ command: 'npm test' }, { stdout: '', backgroundTaskId: 'b1' }, false)).toEqual({ id: 'b1', command: 'npm test', isHarmless: true })
  expect(openedWork({ prompt: 'Mend it.' }, { status: 'async_launched', agentId: 'a1' }, true)).toEqual({ id: 'a1' })
  for (const result of [{ stdout: 'ok' }, { status: 'completed', agentId: 'a1' }, 'text', undefined]) expect(openedWork({ command: 'ls' }, result, true)).toBeUndefined()
})

test('a command left running is kept without the change of folder before it', () => {
  for (const command of ['cd F:/a/b && node serve.mjs', 'cd "F:/a b"; node serve.mjs', 'node serve.mjs']) {
    expect(openedWork({ command }, { backgroundTaskId: 'b1' }, true)?.command).toBe('node serve.mjs')
  }
  expect(openedWork({ command: 'cd F:/a/b' }, { backgroundTaskId: 'b1' }, true)?.command).toBe('cd F:/a/b')
})

test('a long command left running is kept cut short', () => {
  expect(openedWork({ command: 'x'.repeat(61) }, { backgroundTaskId: 'b1' }, true)?.command).toBe(`${'x'.repeat(59)}…`)
  expect(openedWork({ command: 'x'.repeat(60) }, { backgroundTaskId: 'b1' }, true)?.command).toBe('x'.repeat(60))
})

const notice = (id: string, status: string) => `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n</task-notification>`

test('a message names the background work that is over, not that which goes on', () => {
  expect(endedIn(`Told by the system.\n${notice('b1', 'completed')}\n${notice('b2', 'running')}\n${notice('b3', 'killed')}`)).toEqual(['b1', 'b3'])
  expect(endedIn('Do the next task.')).toEqual([])
})

test('a change still running is told with the count, and its end is a change too', () => {
  const work = { id: 'b1', command: 'node build.mjs' }
  const open = withOpen(withPossible({ checkChanges: 2 }), work)
  expect(changesOf(open)).toEqual({ possible: 1, sure: 2, open: [work] })
  expect(changesOf(withEnded(open, ['b1']))).toEqual({ possible: 2, sure: 2 })
  // Work it never opened moves nothing.
  expect(withEnded(open, ['b9'])).toBe(open)
  expect(changesOf({})).toEqual({ possible: 0, sure: 0 })
})

test('work left running that changes nothing is no change, neither while it runs nor at its end', () => {
  const open = withOpen(withPossible({}), { id: 'b1', command: 'npm test', isHarmless: true })
  expect(changesOf(open)).toEqual({ possible: 1, sure: 0 })
  expect(withEnded(open, ['b1'])).toEqual({ possibleChanges: 1, openWork: undefined })
})
