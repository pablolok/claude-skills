import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { applyToolDelta, findUnused, main, projectSlug, proposal, readableName, serverFromTool, serverFromUse,
  transcriptRecord, updateDeny } from './unused-tools.mjs'

const script = fileURLToPath(new URL('./unused-tools.mjs', import.meta.url))
const connector = '01234567-89ab-cdef-0123-456789abcdef'
const day = 86_400_000
const use = (name, input = {}, id) => ({ type: 'tool_use', name, input, id })
const message = (...content) => ({ message: { content } })
const calls = count => ({
  message: { content: Array.from({ length: count }, (_, index) => ({ type: 'tool_use', id: `call-${index}`, name: 'Read' })) }
})
const toolNames = (server, count) => Array.from({ length: count }, (_, index) => `mcp__${server}__tool_${index}`)
const delta = (addedNames, fields = {}) => ({ attachment: { type: 'deferred_tools_delta', addedNames, ...fields } })
const instructions = (addedNames, addedBlocks) => ({ attachment: { type: 'mcp_instructions_delta', addedNames, addedBlocks } })

async function write(path, text) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'unused-tools-'))
  t.after(() => rm(root, { force: true, recursive: true }))
  const project = join(root, 'project')
  const config = join(root, 'config')
  const slug = project.replace(/[^A-Za-z0-9]/g, '-')
  const gitEnv = {
    ...process.env,
    GIT_CONFIG_GLOBAL: join(root, 'gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
    XDG_CONFIG_HOME: root
  }
  delete gitEnv.GIT_DIR
  delete gitEnv.GIT_WORK_TREE
  await mkdir(project)
  await mkdir(config)
  const transcript = async (relative, records, { folder = slug, modified } = {}) => {
    const file = join(config, 'projects', folder, relative)
    await write(file, records.map(record => typeof record === 'string' ? record : JSON.stringify(record)).join('\n') + '\n')
    if (modified !== undefined) await utimes(file, modified, modified)
    return file
  }
  const run = (args = [], { sessionId = '', cwd = project } = {}) => {
    const result = spawnSync(process.execPath, [script, ...args], {
      cwd,
      env: { ...gitEnv, CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_SESSION_ID: sessionId },
      encoding: 'utf8',
      timeout: 25_000,
      windowsHide: true
    })
    if (result.error) throw result.error
    return result
  }
  return { project, config, slug, transcript, run, gitEnv }
}

const settings = project => join(project, '.claude', 'settings.local.json')
const kept = config => join(config, 'savvy-flow', 'kept-tools.json')
const json = value => JSON.stringify(value, null, 2) + '\n'

function output(result) {
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stderr, '')
  return JSON.parse(result.stdout)
}

function failure(result, expected) {
  assert.equal(result.status, 1)
  assert.equal(result.stdout, '')
  assert.ok(result.stderr.includes(expected), result.stderr)
}

test('a project slug keeps only ASCII letters and digits', () => {
  assert.equal(projectSlug('F:\\Dev\\a b'), 'F--Dev-a-b')
  assert.equal(projectSlug('/Work/\u00e0_\u0662'), '-Work----')
})

test('MCP tool names split at the first separator after the prefix', () => {
  assert.equal(serverFromTool('mcp__some_server__tool__detail'), 'some_server')
  assert.equal(serverFromTool('mcp__some_server__'), null)
  assert.equal(serverFromTool('mcp__some_server'), null)
  assert.equal(serverFromTool('some_server__tool'), null)
})

for (const [label, item, expected] of [
  ['direct use', use('mcp__local__fetch'), 'local'],
  ['namespaced skill', use('Skill', { skill: 'local:inspect' }), 'local'],
  ['unqualified skill', use('Skill', { skill: 'local' }), null],
  ['resource read', use('ReadMcpResourceTool', { server: 'local' }), 'local'],
  ['resource list', use('ListMcpResourcesTool', { server: 'local' }), 'local'],
  ['arbitrary input', use('Read', { server: 'local' }), null],
  ['text', { type: 'text', name: 'mcp__local__fetch' }, null]
]) {
  test('server use recognizes ' + label, () => assert.equal(serverFromUse(item), expected))
}

test('transcript lines require a marker and skip malformed JSON', () => {
  const availability = delta(['mcp__local__fetch'])
  assert.deepEqual(transcriptRecord(JSON.stringify(availability), true), availability)
  assert.equal(transcriptRecord(JSON.stringify(availability), false), null)
  assert.equal(transcriptRecord('{"type":"tool_use",', true), null)
  assert.equal(transcriptRecord('{"tool":"mcp__local__fetch"}', true), null)
})

test('tool deltas apply additions, readditions and removals without changing the prior set', () => {
  const before = new Set(['mcp__local__old'])
  const event = delta(['mcp__local__new', 'host_tool', null], {
    readdedNames: ['mcp__local__back', 'mcp__local__back'],
    removedNames: ['mcp__local__old', 'mcp__local__new']
  })
  assert.deepEqual(applyToolDelta(before, event.attachment), new Set(['mcp__local__back']))
  assert.deepEqual(before, new Set(['mcp__local__old']))
  assert.equal(applyToolDelta(null, { type: 'deferred_tools_delta', addedNames: 'bad' }), null)
  assert.deepEqual(applyToolDelta(null, delta([]).attachment), new Set())
})

test('readable names use connector labels and unambiguous plugin components', () => {
  const labels = new Map([[connector, 'Design Library']])
  assert.equal(readableName(connector, labels), 'Design Library')
  assert.equal(readableName('plugin_notes_reader', labels), 'reader (plugin notes)')
  assert.equal(readableName('plugin_team_notes_reader', labels), 'plugin_team_notes_reader')
  assert.equal(readableName('custom', labels), 'custom')
})

for (const [callCount, toolCount, expected] of [
  [199, 30, { servers: [], reason: 'little history' }],
  [200, 29, { servers: [], reason: 'little to gain' }],
  [200, 30, { days: 30, calls: 200, tools: 30, servers: [{ server: connector, name: connector, tools: 30, calls: 0 }] }]
]) {
  test('proposal threshold at ' + callCount + ' calls and ' + toolCount + ' tools', () => {
    assert.deepEqual(proposal({ days: 30, calls: callCount, connected: new Set(toolNames(connector, toolCount)),
      used: new Map(), registered: new Set(), excluded: new Set(), labels: new Map() }), expected)
  })
}

for (const [label, callCount, toolCount, listed] of [
  ['10 calls and 10 tools', 10, 10, true],
  ['11 calls and 10 tools', 11, 10, false],
  ['10 calls and 9 tools', 10, 9, false]
]) {
  test('a server with ' + label + (listed ? ' is offered with its calls' : ' is left out'), () => {
    const result = proposal({ days: 30, calls: 200, connected: new Set([...toolNames(connector, 30), ...toolNames('plugin_rare', toolCount)]),
      used: new Map([['plugin_rare', callCount]]), registered: new Set(), excluded: new Set(), labels: new Map() })
    assert.deepEqual(result.servers.filter(({ server }) => server === 'plugin_rare'),
      listed ? [{ server: 'plugin_rare', name: 'plugin_rare', tools: toolCount, calls: callCount }] : [])
  })
}

test('a scan whose budget expires returns a partial result', async t => {
  const { project, config, transcript } = await fixture(t)
  await transcript('session.jsonl', [delta(toolNames(connector, 30)), calls(200)])
  let time = -20_000
  const result = await findUnused({ days: 30, project, config, userSettings: join(config, '.claude.json'), windows: false },
    { monotonic: () => (time += 20_000) })
  assert.deepEqual(result, { servers: [], reason: 'no tool list', partial: true })
})

test('unblock removes every exact occurrence and leaves wildcard and tool-specific rules', () => {
  const retained = ['mcp__local__*', 'mcp__local__read', 'mcp__other']
  const settings = { permissions: { deny: ['mcp__local', ...retained, 'mcp__local'] } }
  assert.deepEqual(updateDeny(settings, ['local'], false), {
    data: { permissions: { deny: retained } }, changed: ['mcp__local']
  })
  assert.equal(settings.permissions.deny.length, 5)
})

test('find defaults to the current project and counts distinct calls and tools at the thresholds', async t => {
  const { transcript, run } = await fixture(t)
  const names = toolNames(connector, 30)
  await transcript('previous.jsonl', [calls(1)], { modified: new Date(Date.now() - day) })
  await transcript('session.jsonl', [delta(names), calls(200)])
  assert.deepEqual(output(run()), {
    days: 30, calls: 200, tools: 30, servers: [{ server: connector, name: connector, tools: 30, calls: 0 }]
  })
})

test('find refuses a proposal when duplicate and malformed records leave fewer than 200 calls', async t => {
  const { transcript, run } = await fixture(t)
  await transcript('session.jsonl', [delta(toolNames(connector, 30)), calls(199), calls(2), '{"type":"tool_use",'])
  assert.deepEqual(output(run()), { servers: [], reason: 'little history' })
})

test('find uses an explicit session and otherwise falls back to the newest root transcript', async t => {
  const { project, config, transcript, run } = await fixture(t)
  const old = 'plugin_old_storage'
  const next = 'plugin_new_search'
  await transcript('explicit.jsonl', [delta([...toolNames(old, 30), ...toolNames('plugin_gone_docs', 40)]),
    delta([], { removedNames: [...toolNames(old, 1), ...toolNames('plugin_gone_docs', 40)] }),
    delta([], { readdedNames: toolNames(old, 1) })], { modified: new Date(Date.now() - 3 * day) })
  await transcript('latest.jsonl', [delta(toolNames(next, 30)), calls(200)], { modified: new Date(Date.now() - day) })
  await transcript('latest/subagents/worker.jsonl', [delta(toolNames('plugin_newer_worker', 50))])
  const args = ['find', '--project', project, '--days', '7']
  assert.deepEqual(output(run(args, { sessionId: 'explicit', cwd: config })), {
    days: 7, calls: 200, tools: 30, servers: [{ server: old, name: 'storage (plugin old)', tools: 30, calls: 0 }]
  })
  assert.deepEqual(output(run(args, { sessionId: 'missing', cwd: config })), {
    days: 7, calls: 200, tools: 30, servers: [{ server: next, name: 'search (plugin new)', tools: 30, calls: 0 }]
  })
})

test('find counts tool uses from subagents, skills, resources and worktrees and ignores mentions', async t => {
  const { slug, transcript, run } = await fixture(t)
  const listing = 'plugin_mentions_search'
  await transcript('session.jsonl', [
    delta([...toolNames(listing, 30), ...toolNames('plugin_sub_docs', 1), ...toolNames('plugin_work_docs', 1),
      ...toolNames('plugin_skill_tasks', 1), ...toolNames('plugin_read_docs', 1), ...toolNames('plugin_list_docs', 1)]),
    calls(200),
    message({ type: 'text', text: 'mcp__plugin_mentions_search__tool_0' },
      use('ListTools', { names: ['mcp__plugin_mentions_search__tool_0'] }),
      use('Skill', { skill: 'plugin_skill_tasks:review' }),
      use('ReadMcpResourceTool', { server: 'plugin_read_docs' }),
      use('ListMcpResourcesTool', { server: 'plugin_list_docs' }))
  ])
  await transcript('session/subagents/worker.jsonl', [message(use('mcp__plugin_sub_docs__tool_0'))])
  await transcript('branch.jsonl', [message(use('mcp__plugin_work_docs__tool_0'))],
    { folder: slug + '--claude-worktrees-branch' })
  await transcript('unrelated.jsonl', [message(use('mcp__plugin_mentions_search__tool_0'))],
    { folder: slug + '-other' })
  assert.deepEqual(output(run()), {
    days: 30, calls: 206, tools: 30, servers: [{ server: listing, name: 'search (plugin mentions)', tools: 30, calls: 0 }]
  })
})

test('find uses modification time for the window regardless of event timestamps', async t => {
  const { transcript, run } = await fixture(t)
  await transcript('latest.jsonl', [delta(toolNames(connector, 30)), { ...calls(200), timestamp: '2000-01-01' }])
  await transcript('stale.jsonl', [
    { ...message(use('mcp__' + connector + '__tool_0')), timestamp: '2099-01-01' }
  ], { modified: new Date(Date.now() - 3 * day) })
  assert.deepEqual(output(run(['--days', '1'])), {
    days: 1, calls: 200, tools: 30, servers: [{ server: connector, name: connector, tools: 30, calls: 0 }]
  })
  assert.deepEqual(output(run(['--days', '4'])).servers, [{ server: connector, name: connector, tools: 30, calls: 1 }])
  assert.deepEqual(output(run(['--days', '1'], { sessionId: 'stale' })), { servers: [], reason: 'no tool list' })
})

test('find reports no tool list when only a subagent logs a delta', async t => {
  const { transcript, run } = await fixture(t)
  await transcript('session.jsonl', [calls(200), '{"attachment":{"type":"deferred_tools_delta",'])
  await transcript('session/subagents/worker.jsonl', [delta(toolNames(connector, 30))])
  assert.deepEqual(output(run()), { servers: [], reason: 'no tool list' })
})

test('find lists only connected user servers, sorted by tool count with readable names', async t => {
  const { project, config, transcript, run } = await fixture(t)
  await write(join(config, '.claude.json'), json({
    mcpServers: { account: {} },
    projects: { [project.split('\\').join('/')]: { mcpServers: { scoped: {} } }, [config]: { mcpServers: { elsewhere: {} } } }
  }))
  await write(join(project, '.mcp.json'), json({ mcpServers: { local: {} } }))
  await transcript('session.jsonl', [
    delta([...toolNames('account', 8), ...toolNames('scoped', 9), ...toolNames('local', 10), ...toolNames(connector, 11),
      ...toolNames('plugin_notes_reader', 7), ...toolNames('host', 50), ...toolNames('elsewhere', 50)]),
    instructions(['other', connector], ['This connector is named "Other"', 'This connector is named "Design Library"']),
    calls(200)
  ])
  assert.deepEqual(output(run()), {
    days: 30, calls: 200, tools: 45,
    servers: [
      { server: connector, name: 'Design Library', tools: 11, calls: 0 },
      { server: 'local', name: 'local', tools: 10, calls: 0 },
      { server: 'scoped', name: 'scoped', tools: 9, calls: 0 },
      { server: 'account', name: 'account', tools: 8, calls: 0 },
      { server: 'plugin_notes_reader', name: 'reader (plugin notes)', tools: 7, calls: 0 }
    ]
  })
})

test('find excludes local and shared denies and the current project keep choices', async t => {
  const { project, config, transcript, run } = await fixture(t)
  const available = 'plugin_available_docs'
  await transcript('session.jsonl', [delta([
    ...toolNames('plugin_shared_docs', 40), ...toolNames('plugin_local_docs', 40),
    ...toolNames('plugin_kept_docs', 40), ...toolNames(available, 30)
  ]), calls(200)])
  await write(join(project, '.claude', 'settings.json'), json({ permissions: { deny: ['mcp__plugin_shared_docs'] } }))
  await write(settings(project), json({ permissions: { deny: ['mcp__plugin_local_docs__*', 'mcp__' + available + '__tool_1'] } }))
  await write(kept(config), json({ [project]: ['plugin_kept_docs'], [config]: [available] }))
  assert.deepEqual(output(run()), { days: 30, calls: 200, tools: 30,
    servers: [{ server: available, name: 'docs (plugin available)', tools: 30, calls: 0 }] })
})

test('find tolerates bad configuration, malformed records and a final line without a newline', async t => {
  const { project, config, transcript, run } = await fixture(t)
  await write(join(config, '.claude.json'), 'broken')
  await write(kept(config), 'null')
  await write(settings(project), '{"permissions":{"deny":false}}')
  const file = await transcript('session.jsonl', [delta(toolNames(connector, 30)), 'not JSON: "tool_use"'])
  const initial = await readFile(file, 'utf8')
  const text = initial.replaceAll('\n', '\r\n') + JSON.stringify({
    ...calls(200), padding: 'x'.repeat(70_000)
  })
  await writeFile(file, text)
  assert.deepEqual(output(run()), {
    days: 30, calls: 200, tools: 30, servers: [{ server: connector, name: connector, tools: 30, calls: 0 }]
  })
  assert.equal(await readFile(file, 'utf8'), text)
  assert.equal(await readFile(join(config, '.claude.json'), 'utf8'), 'broken')
})

test('find reads the default home configuration through its injected home directory', async t => {
  const { project, config: home, slug } = await fixture(t)
  await write(join(home, '.claude.json'), json({ mcpServers: { custom: {} } }))
  await write(join(home, '.claude', 'projects', slug, 'session.jsonl'),
    [delta(toolNames('custom', 30)), calls(200)].map(record => JSON.stringify(record)).join('\n'))
  assert.deepEqual(await main([], { cwd: project, env: {}, home: () => home }), {
    days: 30, calls: 200, tools: 30, servers: [{ server: 'custom', name: 'custom', tools: 30, calls: 0 }]
  })
})

test('find compares project and worktree folders without case on Windows', async t => {
  const { project, config, slug, transcript } = await fixture(t)
  await transcript('session.jsonl', [delta([...toolNames(connector, 30), ...toolNames('plugin_branch_docs', 1)]), calls(200)],
    { folder: slug.toUpperCase() })
  await transcript('branch/subagents/worker.jsonl', [message(use('mcp__plugin_branch_docs__tool_0'))],
    { folder: slug.toUpperCase() + '--CLAUDE-WORKTREES-branch' })
  assert.deepEqual(await main([], { cwd: project, env: { CLAUDE_CONFIG_DIR: config }, windows: true }), {
    days: 30, calls: 201, tools: 30, servers: [{ server: connector, name: connector, tools: 30, calls: 0 }]
  })
})

test('block creates local settings, reports git status outside a repository and is idempotent', async t => {
  const { project, run } = await fixture(t)
  const file = settings(project)
  const args = ['block', 'sample', 'sample']
  assert.deepEqual(output(run(args)), { file, added: ['mcp__sample'], ignoredByGit: null })
  assert.deepEqual(output(run(args)), { file, added: [], ignoredByGit: null })
  assert.equal(await readFile(file, 'utf8'), json({ permissions: { deny: ['mcp__sample'] } }))
  assert.deepEqual(await readdir(dirname(file)), ['settings.local.json'])
})

test('block reports whether Git ignores the settings in a temporary repository', async t => {
  const { project, run, gitEnv } = await fixture(t)
  const initialized = spawnSync('git', ['init', '--quiet', '--template='], {
    cwd: project, env: gitEnv, encoding: 'utf8', windowsHide: true
  })
  if (initialized.error) throw initialized.error
  assert.equal(initialized.status, 0, initialized.stderr)
  assert.deepEqual(output(run(['block', 'first'])), { file: settings(project), added: ['mcp__first'], ignoredByGit: false })
  await write(join(project, '.gitignore'), '/.claude/settings.local.json\n')
  assert.deepEqual(output(run(['block', 'second'])), { file: settings(project), added: ['mcp__second'], ignoredByGit: true })
})

test('block and unblock preserve the other settings and rules', async t => {
  const { project, run } = await fixture(t)
  const file = settings(project)
  const before = { enabled: true, permissions: { allow: ['Read'], deny: ['mcp__sample__*', 'Bash(external)'] } }
  await write(file, json(before))
  assert.deepEqual(output(run(['block', 'sample', 'extra'])), {
    file, added: ['mcp__sample', 'mcp__extra'], ignoredByGit: null
  })
  assert.equal(await readFile(file, 'utf8'), json({
    enabled: true, permissions: { allow: ['Read'], deny: ['mcp__sample__*', 'Bash(external)', 'mcp__sample', 'mcp__extra'] }
  }))
  assert.deepEqual(output(run(['unblock', 'sample', 'extra', 'absent'])), {
    file, removed: ['mcp__sample', 'mcp__extra'], ignoredByGit: null
  })
  assert.equal(await readFile(file, 'utf8'), json(before))
})

test('unblock on a missing settings file leaves the project empty', async t => {
  const { project, run } = await fixture(t)
  assert.deepEqual(output(run(['unblock', 'sample'])), { file: settings(project), removed: [], ignoredByGit: null })
  assert.deepEqual(await readdir(project), [])
})

for (const [name, before] of [
  ['invalid JSON', '{'],
  ['non-object root', 'null'],
  ['non-object permissions', '{"permissions":[]}'],
  ['non-array deny', '{"permissions":{"deny":"Read"}}'],
  ['non-string deny rule', '{"permissions":{"deny":[42]}}']
]) {
  test('block leaves settings with ' + name + ' untouched', async t => {
    const { project, run } = await fixture(t)
    const file = settings(project)
    await write(file, before)
    failure(run(['block', 'sample']), file)
    assert.equal(await readFile(file, 'utf8'), before)
    assert.deepEqual(await readdir(dirname(file)), ['settings.local.json'])
  })
}

test('keep creates a per-project store and leaves other projects and previous choices intact', async t => {
  const { project, config, run } = await fixture(t)
  const file = kept(config)
  assert.deepEqual(output(run(['keep', 'sample'])), { file, added: ['sample'] })
  assert.equal(await readFile(file, 'utf8'), json({ [project]: ['sample'] }))
  await write(file, json({ [config]: ['other'], [project]: ['sample'] }))
  assert.deepEqual(output(run(['keep', 'sample', 'more', 'more'])), { file, added: ['more'] })
  assert.equal(await readFile(file, 'utf8'), json({ [config]: ['other'], [project]: ['sample', 'more'] }))
  assert.deepEqual(await readdir(dirname(file)), ['kept-tools.json'])
})

test('keep leaves a broken store untouched', async t => {
  const { config, run } = await fixture(t)
  const file = kept(config)
  await write(file, '{')
  failure(run(['keep', 'sample']), file)
  assert.equal(await readFile(file, 'utf8'), '{')
})

for (const [args, expected] of [
  [['unknown'], 'Usage:'],
  [['--unknown'], 'Usage:'],
  [['--project'], 'Usage:'],
  [['find', '--days', 'NaN'], 'Usage:'],
  [['--days=-1'], 'Usage:'],
  [['block'], 'Usage:'],
  [['keep', 'sample', '--days', '7'], 'Usage:'],
  [['block', 'good', 'bad*name'], '[A-Za-z0-9_-]+'],
  [['unblock', 'bad/name'], '[A-Za-z0-9_-]+'],
  [['keep', 'bad:name'], '[A-Za-z0-9_-]+']
]) {
  test('CLI rejects ' + args.join(' '), async t => {
    const { project, config, run } = await fixture(t)
    failure(run(args), expected)
    assert.deepEqual(await readdir(project), [])
    assert.deepEqual(await readdir(config), [])
  })
}
