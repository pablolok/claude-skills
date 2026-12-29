#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, open, readFile, readdir, rename, stat, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const DEFAULT_DAYS = 30
const DAY_MS = 86_400_000
const READ_LIMIT_MS = 20_000
const MIN_CALLS = 200
const MIN_TOOLS = 30
// A server called this little is offered too, when its list is long enough to matter.
const RARE_CALLS = 10
const RARE_TOOLS = 10
const MCP_PREFIX = 'mcp__'
const TOOL_SEPARATOR = '__'
const PLUGIN_PREFIX = 'plugin_'
const WORKTREE_SUFFIX = '--claude-worktrees-'
const TOOL_USE = 'tool_use'
const TOOLS_DELTA = 'deferred_tools_delta'
const INSTRUCTIONS_DELTA = 'mcp_instructions_delta'
const SETTINGS = 'settings.json'
const LOCAL_SETTINGS = 'settings.local.json'
const USAGE = [
  'Usage: node unused-tools.mjs [find] [--project <dir>] [--days <n>]',
  '       node unused-tools.mjs <block|unblock|keep> <server>... [--project <dir>]'
].join('\n')

const list = value => Array.isArray(value) ? value : []
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const validServer = value => typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value)
const isConnector = server => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(server)
const isPlugin = server => server.startsWith(PLUGIN_PREFIX) && server.length > PLUGIN_PREFIX.length
const pathCase = (value, windows) => windows ? value.toLowerCase() : value
const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0
const newestFirst = (a, b) => b.modified - a.modified || compareText(a.path, b.path)

export function projectSlug(project) {
  return project.replace(/[^A-Za-z0-9]/g, '-')
}

export function serverFromTool(name) {
  if (typeof name !== 'string' || !name.startsWith(MCP_PREFIX)) return null
  const end = name.indexOf(TOOL_SEPARATOR, MCP_PREFIX.length)
  if (end < 0 || end + TOOL_SEPARATOR.length === name.length) return null
  const server = name.slice(MCP_PREFIX.length, end)
  return validServer(server) ? server : null
}

export function serverFromUse(item) {
  if (item?.type !== TOOL_USE) return null
  if (item.name === 'Skill' && typeof item.input?.skill === 'string') {
    const end = item.input.skill.indexOf(':')
    const server = end < 0 ? null : item.input.skill.slice(0, end)
    return validServer(server) ? server : null
  }
  if (item.name === 'ReadMcpResourceTool' || item.name === 'ListMcpResourcesTool') {
    return validServer(item.input?.server) ? item.input.server : null
  }
  return serverFromTool(item.name)
}

function parseJson(text) {
  try { return JSON.parse(text) } catch { return null }
}

const hasMarker = (line, marker) => line.includes('"' + marker + '"')

export function transcriptRecord(line, current) {
  if (hasMarker(line, TOOL_USE) || hasMarker(line, INSTRUCTIONS_DELTA) || (current && hasMarker(line, TOOLS_DELTA))) {
    return parseJson(line)
  }
  return null
}

export function applyToolDelta(connected, attachment) {
  if (attachment?.type !== TOOLS_DELTA) return connected
  const { addedNames, readdedNames, removedNames } = attachment
  if (![addedNames, readdedNames, removedNames].some(Array.isArray)) return connected
  const next = new Set(connected)
  for (const name of list(addedNames).concat(list(readdedNames))) {
    if (serverFromTool(name)) next.add(name)
  }
  for (const name of list(removedNames)) next.delete(name)
  return next
}

function readLabels(attachment, labels) {
  if (attachment?.type !== INSTRUCTIONS_DELTA) return
  list(attachment.addedNames).forEach((server, index) => {
    const block = list(attachment.addedBlocks)[index]
    if (!validServer(server) || typeof block !== 'string') return
    const name = /This connector is named "([^"\r\n]+)"/.exec(block)?.[1]
    if (name) labels.set(server, name)
  })
}

export function readableName(server, labels) {
  if (labels.has(server)) return labels.get(server)
  if (isPlugin(server)) {
    const parts = server.slice(PLUGIN_PREFIX.length).split('_')
    if (parts.length === 2 && parts.every(Boolean)) {
      const [plugin, name] = parts
      return name + ' (plugin ' + plugin + ')'
    }
  }
  return server
}

export function proposal({ days, calls, connected, used, registered, excluded, labels, partial }) {
  const status = partial ? { partial: true } : {}
  const empty = reason => ({ servers: [], reason, ...status })
  if (!connected) return empty('no tool list')
  if (calls < MIN_CALLS) return empty('little history')
  const byServer = new Map()
  for (const tool of connected) {
    const server = serverFromTool(tool)
    if (!server || excluded.has(server)) continue
    if (!isConnector(server) && !isPlugin(server) && !registered.has(server)) continue
    byServer.set(server, (byServer.get(server) ?? 0) + 1)
  }
  const servers = Array.from(byServer, ([server, tools]) =>
    ({ server, name: readableName(server, labels), tools, calls: used.get(server) ?? 0 }))
    .filter(({ tools, calls }) => calls === 0 || (calls <= RARE_CALLS && tools >= RARE_TOOLS))
  servers.sort((a, b) => b.tools - a.tools || compareText(a.server, b.server))
  const tools = servers.reduce((total, server) => total + server.tools, 0)
  return tools < MIN_TOOLS ? empty('little to gain') : { days, calls, tools, servers, ...status }
}

async function entries(directory) {
  try { return await readdir(directory, { withFileTypes: true }) } catch { return [] }
}

async function discoverTranscripts({ project, config, sessionId, windows, cutoff, expired }) {
  const slug = pathCase(projectSlug(project), windows)
  const projects = join(config, 'projects')
  const files = []
  let explicit, latest
  async function addFiles(directory, children, primary) {
    for (const entry of children) {
      if (expired()) return
      const name = pathCase(entry.name, windows)
      if (!entry.isFile() || !name.endsWith('.jsonl')) continue
      const path = join(directory, entry.name)
      let info
      try { info = await stat(path) } catch { continue }
      const file = { path, modified: info.mtimeMs }
      if (primary) {
        if (sessionId && name === pathCase(sessionId + '.jsonl', windows)) explicit = file
        if (!latest || newestFirst(file, latest) < 0) latest = file
      }
      if (file.modified >= cutoff) files.push(file)
    }
  }
  const folders = expired() ? [] : await entries(projects)
  for (const folder of folders) {
    if (expired()) break
    const name = pathCase(folder.name, windows)
    const primary = name === slug
    if (!folder.isDirectory() || (!primary && !name.startsWith(slug + WORKTREE_SUFFIX))) continue
    const directory = join(projects, folder.name)
    const children = await entries(directory)
    await addFiles(directory, children, primary)
    for (const child of children) {
      if (expired()) break
      if (!child.isDirectory()) continue
      const subagents = join(directory, child.name, 'subagents')
      await addFiles(subagents, await entries(subagents), false)
    }
  }
  files.sort(newestFirst)
  return { files, current: explicit ?? latest }
}

async function* transcriptLines(path, signal, expired) {
  const stream = createReadStream(path, { encoding: 'utf8', signal })
  let pending = ''
  try {
    for await (const chunk of stream) {
      if (expired()) return
      let start = 0
      for (let end = chunk.indexOf('\n'); end >= 0; end = chunk.indexOf('\n', start)) {
        yield pending + chunk.slice(start, end)
        if (expired()) return
        pending = ''
        start = end + 1
      }
      pending += chunk.slice(start)
    }
    if (pending && !expired()) yield pending
  } finally { stream.destroy() }
}

async function scanTranscripts({ files, current }, signal, expired) {
  const used = new Map(), seen = new Set(), labels = new Map()
  let calls = 0, connected = null
  for (const file of files) {
    if (expired()) break
    const isCurrent = file === current
    const fileLabels = new Map()
    let active = null
    try {
      for await (const line of transcriptLines(file.path, signal, expired)) {
        const record = transcriptRecord(line, isCurrent)
        if (!record) continue
        if (isCurrent) active = applyToolDelta(active, record.attachment)
        readLabels(record.attachment, fileLabels)
        for (const item of list(record.message?.content)) {
          if (item?.type !== TOOL_USE) continue
          const id = typeof item.id === 'string' && item.id ? item.id : null
          if (id && seen.has(id)) continue
          if (id) seen.add(id)
          calls++
          const server = serverFromUse(item)
          if (server) used.set(server, (used.get(server) ?? 0) + 1)
        }
      }
      // Only a completed replay can tell whether a tool was later removed.
      if (isCurrent && !expired()) connected = active
    } catch (error) {
      if (error.code !== 'ABORT_ERR' && error.code !== 'ERR_STRING_TOO_LONG' && !error.syscall) throw error
    }
    for (const [server, name] of fileLabels) if (!labels.has(server)) labels.set(server, name)
  }
  return { calls, connected, used, labels, partial: expired() }
}

async function readJson(file) {
  try { return parseJson(await readFile(file, 'utf8')) } catch { return null }
}

const pathMatches = (key, project, windows) =>
  isAbsolute(key) && pathCase(resolve(key), windows) === pathCase(project, windows)
const projectKeys = (data, project, windows) =>
  isObject(data) ? Object.keys(data).filter(key => pathMatches(key, project, windows)) : []
const serverKeys = config => isObject(config?.mcpServers) ? Object.keys(config.mcpServers) : []
const settingsPath = (project, name) => join(project, '.claude', name)
const keptPath = config => join(config, 'savvy-flow', 'kept-tools.json')

async function readPolicy({ project, config, userSettings, windows }) {
  const [user, local, shared, settings, kept] = await Promise.all([
    readJson(userSettings),
    readJson(join(project, '.mcp.json')),
    readJson(settingsPath(project, SETTINGS)),
    readJson(settingsPath(project, LOCAL_SETTINGS)),
    readJson(keptPath(config))
  ])
  const registered = new Set([...serverKeys(user), ...serverKeys(local)])
  for (const key of projectKeys(user?.projects, project, windows)) {
    for (const server of serverKeys(user.projects[key])) registered.add(server)
  }
  const excluded = new Set()
  for (const key of projectKeys(kept, project, windows)) {
    for (const server of list(kept[key]).filter(validServer)) excluded.add(server)
  }
  for (const config of [shared, settings]) {
    for (const rule of list(config?.permissions?.deny)) {
      if (typeof rule !== 'string' || !rule.startsWith(MCP_PREFIX)) continue
      const value = rule.slice(MCP_PREFIX.length)
      const wildcard = TOOL_SEPARATOR + '*'
      const server = value.endsWith(wildcard) ? value.slice(0, -wildcard.length) : value
      if (validServer(server)) excluded.add(server)
    }
  }
  return { registered, excluded }
}

export async function findUnused({ days, project, config, userSettings, sessionId, windows },
  { now = Date.now, monotonic = () => performance.now() } = {}) {
  const cutoff = now() - days * DAY_MS
  const deadline = monotonic() + READ_LIMIT_MS
  const signal = AbortSignal.timeout(READ_LIMIT_MS)
  const expired = () => signal.aborted || monotonic() >= deadline
  const policy = readPolicy({ project, config, userSettings, windows })
  const discovery = await discoverTranscripts({ project, config, sessionId, windows, cutoff, expired })
  const history = await scanTranscripts(discovery, signal, expired)
  return proposal({ days, ...await policy, ...history })
}

export function updateDeny(settings, servers, blocking) {
  if (!isObject(settings) || (settings.permissions !== undefined && !isObject(settings.permissions))) {
    throw new Error('expected a settings object with an optional permissions object')
  }
  const deny = settings.permissions?.deny
  if (deny !== undefined && (!Array.isArray(deny) || !deny.every(rule => typeof rule === 'string'))) {
    throw new Error('expected permissions.deny to be an array of strings')
  }
  const rules = deny ?? []
  const requested = new Set(servers.map(server => MCP_PREFIX + server))
  const changed = blocking ? [...requested].filter(rule => !rules.includes(rule)) : rules.filter(rule => requested.has(rule))
  if (!changed.length) return { data: settings, changed }
  const next = blocking ? rules.concat(changed) : rules.filter(rule => !requested.has(rule))
  return { data: { ...settings, permissions: { ...settings.permissions, deny: next } }, changed: [...new Set(changed)] }
}

function rememberServers(data, project, windows, servers) {
  if (!isObject(data)) throw new Error('expected an object keyed by project path')
  const key = projectKeys(data, project, windows)[0] ?? project
  const kept = Object.hasOwn(data, key) ? data[key] : []
  if (!Array.isArray(kept) || !kept.every(validServer)) throw new Error('expected an array of server names for this project')
  const changed = [...new Set(servers)].filter(server => !kept.includes(server))
  return { data: { ...data, [key]: kept.concat(changed) }, changed }
}

async function readForUpdate(file) {
  try { return JSON.parse(await readFile(file, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error }
}

async function writeAtomic(file, data, temporaryId) {
  const temporary = file + '.' + temporaryId() + '.tmp'
  const handle = await open(temporary, 'wx')
  try {
    try { await handle.writeFile(JSON.stringify(data, null, 2) + '\n') }
    finally { await handle.close() }
    await rename(temporary, file)
  } finally { await unlink(temporary).catch(() => {}) }
}

async function updateFile(file, update, temporaryId) {
  try {
    const { data, changed } = update(await readForUpdate(file))
    if (changed.length) {
      await mkdir(dirname(file), { recursive: true })
      await writeAtomic(file, data, temporaryId)
    }
    return changed
  } catch (error) { throw new Error(file + ': ' + (error instanceof SyntaxError ? 'invalid JSON' : error.message)) }
}

function ignoredByGit(project, file) {
  const result = spawnSync('git', ['check-ignore', '-q', '--', relative(project, file)], {
    cwd: project, stdio: 'ignore', windowsHide: true
  })
  return result.status === 0 ? true : result.status === 1 ? false : null
}

export function parseCommand(args, cwd) {
  let parsed
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: { project: { type: 'string' }, days: { type: 'string' } } })
  } catch { throw new Error(USAGE) }
  const [command = 'find', ...servers] = parsed.positionals
  const { project, days } = parsed.values
  const count = days === undefined ? DEFAULT_DAYS : Number(days)
  if (!['find', 'block', 'unblock', 'keep'].includes(command) || project === '' ||
      (command === 'find' && (servers.length || days?.trim() === '' || !Number.isFinite(count) || count < 0)) ||
      (command !== 'find' && (!servers.length || days !== undefined))) throw new Error(USAGE)
  if (!servers.every(validServer)) throw new Error('Server names must match [A-Za-z0-9_-]+.')
  return { command, project: resolve(cwd, project ?? '.'), days: count, servers }
}

export async function main(args, { cwd = process.cwd(), env = process.env, home = homedir,
  windows = process.platform === 'win32', temporaryId = randomUUID, gitIgnore = ignoredByGit } = {}) {
  const { command, project, days, servers } = parseCommand(args, cwd)
  const config = env.CLAUDE_CONFIG_DIR ? resolve(cwd, env.CLAUDE_CONFIG_DIR) : join(home(), '.claude')
  if (command === 'find') {
    const userSettings = env.CLAUDE_CONFIG_DIR ? join(config, '.claude.json') : join(home(), '.claude.json')
    return findUnused({ project, config, userSettings, days, sessionId: env.CLAUDE_CODE_SESSION_ID, windows })
  }
  if (command === 'keep') {
    const file = keptPath(config)
    const added = await updateFile(file, data => rememberServers(data, project, windows, servers), temporaryId)
    return { file, added }
  }
  const file = settingsPath(project, LOCAL_SETTINGS)
  const blocking = command === 'block'
  const changed = await updateFile(file, data => updateDeny(data, servers, blocking), temporaryId)
  return { file, [blocking ? 'added' : 'removed']: changed, ignoredByGit: gitIgnore(project, file) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then(result => console.log(JSON.stringify(result)))
    .catch(error => { console.error('unused-tools: ' + error.message); process.exitCode = 1 })
}
