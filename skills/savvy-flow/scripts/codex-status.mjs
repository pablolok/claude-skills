#!/usr/bin/env node
// Consume codex exec --json, pass its JSONL through, and publish a bounded snapshot.
import { mkdir, open, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

export const STATUS_MAX_BYTES = 16 * 1024
export const ROLLOUT_TAIL_BYTES = 512 * 1024
const ACTIONS_MAX = 40, COMMAND_MAX = 300, PATHS_MAX = 10, PATH_MAX = 300
export const validName = name => typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(name)
const finite = value => typeof value === 'number' && Number.isFinite(value) && value >= 0
export const shortAction = value => [...String(value ?? '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/[\x00-\x1f\x7f\s]+/g, ' ').trim()].slice(0, 60).join('')
const bounded = (value, length) => typeof value === 'string' ? [...value].slice(0, length).join('') : null
const zeroUsage = () => ({ input_tokens: 0, cached_input_tokens: 0, output_tokens: 0, reasoning_output_tokens: 0 })

export const initialStatus = model => ({ version: 1, sessionId: null, model: bounded(model, 120), state: 'running',
  action: 'starting Codex', turnStarted: false, totalTokenUsage: zeroUsage(), rateLimits: null, updatedAt: 0 })

export function tokenUsage(value) {
  if (!value || ![value.input_tokens, value.cached_input_tokens, value.output_tokens].every(finite) ||
      value.cached_input_tokens > value.input_tokens) return null
  return { input_tokens: value.input_tokens, cached_input_tokens: value.cached_input_tokens,
    output_tokens: value.output_tokens, reasoning_output_tokens: finite(value.reasoning_output_tokens) ? value.reasoning_output_tokens : null }
}

export function rateLimits(value) {
  const window = (w, minutes) => w && w.window_minutes === minutes && finite(w.used_percent) && finite(w.resets_at)
    ? { used_percent: w.used_percent, window_minutes: minutes, resets_at: w.resets_at } : null
  const primary = window(value?.primary, 300), secondary = window(value?.secondary, 10080)
  return primary || secondary ? { primary, secondary } : null
}

export function addUsage(a, b) {
  return { input_tokens: a.input_tokens + b.input_tokens, cached_input_tokens: a.cached_input_tokens + b.cached_input_tokens,
    output_tokens: a.output_tokens + b.output_tokens,
    reasoning_output_tokens: a.reasoning_output_tokens === null || b.reasoning_output_tokens === null
      ? null : a.reasoning_output_tokens + b.reasoning_output_tokens }
}

// The one shell word `text` is, without its quotes and escapes; any other text as it is.
function unquoted(text) {
  const parts = [...text.matchAll(/'([^']*)'|"([^"\\]*(?:\\[\s\S][^"\\]*)*)"|\\([\s\S])|([^\s'"\\]+)/g)]
  if (!/^['"]/.test(text) || parts.reduce((length, part) => length + part[0].length, 0) !== text.length) return text
  return parts.map(([, single, double, escaped, bare]) =>
    single ?? double?.replace(/\\([\\"$`])/g, '$1') ?? escaped ?? bare).join('')
}

function unwrapCommand(command) {
  let inner = String(command ?? '').trim()
  // Display only: unwrap known shells without evaluating or tokenizing commands.
  for (let depth = 0; depth < 4; depth++) {
    const shell = /^(?:"([^"]+)"|'([^']+)'|([^\s]+))\s+([\s\S]+)$/.exec(inner)
    if (!shell) break
    const name = (shell[1] ?? shell[2] ?? shell[3]).replace(/\\/g, '/').split('/').pop().replace(/\.exe$/i, '').toLowerCase()
    const args = shell[4]
    const match = /^(?:pwsh|powershell)$/.test(name) ? /(?:^|\s)-(?:command|c)\s+([\s\S]+)$/i.exec(args)
      : name === 'cmd' ? /(?:^|\s)\/c\s+([\s\S]+)$/i.exec(args)
      : /^(?:bash|sh|zsh)$/.test(name) ? /(?:^|\s)-(?:lc|cl|c)\s+([\s\S]+)$/.exec(args) : null
    if (!match) break
    inner = unquoted(match[1].trim())
  }
  return inner
}
export function commandAction(command) { return shortAction(unwrapCommand(command)) }

export function rolloutTailFrom(text) {
  let model = null, limits = null
  for (const line of text.split(/\r?\n/)) {
    try {
      const event = JSON.parse(line)
      if (event?.type === 'turn_context' && typeof event.payload?.model === 'string') model = bounded(event.payload.model, 120)
      if (event?.type === 'event_msg' && event.payload?.type === 'token_count') {
        limits = rateLimits(event.payload.rate_limits) ?? limits
      }
    } catch { /* A positioned tail can begin or end in the middle of a JSON line. */ }
  }
  return { model, rateLimits: limits }
}

export async function readRolloutTail(path, openFile = open) {
  const handle = await openFile(path, 'r')
  try {
    const { size } = await handle.stat()
    const position = Math.max(0, size - ROLLOUT_TAIL_BYTES)
    const buffer = Buffer.alloc(Math.min(size, ROLLOUT_TAIL_BYTES))
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, position)
    let text = buffer.toString('utf8', 0, bytesRead)
    if (position > 0) text = text.includes('\n') ? text.slice(text.indexOf('\n') + 1) : ''
    return rolloutTailFrom(text)
  } finally { await handle.close() }
}

export async function findRollout(directory, sessionId) {
  if (sessionId !== undefined && (typeof sessionId !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(sessionId))) return null
  let newest = null, mtime = -Infinity
  const walk = async (dir, depth) => {
    let entries
    try { entries = await readdir(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      const path = join(dir, entry.name)
      if (depth < 3 && entry.isDirectory() && (depth === 0 ? /^\d{4}$/ : /^\d{2}$/).test(entry.name)) await walk(path, depth + 1)
      else if (depth === 3 && entry.isFile() && entry.name.startsWith('rollout-') && entry.name.endsWith('.jsonl') &&
          (sessionId === undefined || entry.name.includes(sessionId))) {
        try { const info = await stat(path); if (info.mtimeMs > mtime) { newest = path; mtime = info.mtimeMs } } catch { /* Rotated during discovery. */ }
      }
    }
  }
  await walk(directory, 0)
  return newest
}

export function rolloutReader({ directory = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'sessions'),
  interval = 30_000, now = Date.now, locate = findRollout, read = readRolloutTail } = {}) {
  let cache
  return (id, force = false) => {
    if (!id) return Promise.resolve({})
    if (cache?.id !== id) cache = { id, path: null, readAt: -Infinity, pending: Promise.resolve({}) }
    const current = cache
    // No new observation: do not replay old rollout metadata over newer stdout events.
    if (!force && now() - current.readAt < interval) return Promise.resolve({})
    current.readAt = now()
    current.pending = current.pending.catch(() => ({})).then(async () => {
      try {
        current.path ??= await locate(directory, id)
        return current.path ? await read(current.path) : {}
      } catch { current.path = null; return {} }
    })
    return current.pending
  }
}

export function actionOf(item) {
  if (!item) return ''
  switch (item.type) {
    case 'command_execution': return commandAction(item.command)
    case 'file_change': return shortAction(`patching ${item.changes?.[0]?.path?.split(/[\\/]/).at(-1) || 'files'}`)
    case 'mcp_tool_call': return shortAction(`calling ${item.server ?? ''}.${item.tool ?? ''}`)
    case 'reasoning': return shortAction(item.text)
    case 'web_search': return shortAction(`searching ${item.query ?? ''}`)
    case 'error':
    case 'warning': return shortAction(item.message)
    default: return ''
  }
}

// What Codex reports it did, as it says it: a command, or the paths of a patch. Who reads the file names and counts them.
function reportedAction(item) {
  if (item?.type === 'command_execution') return { kind: 'cmd', what: bounded(unwrapCommand(item.command), COMMAND_MAX) }
  if (item?.type !== 'file_change') return null
  const paths = (Array.isArray(item.changes) ? item.changes : []).map(change => change?.path).filter(path => typeof path === 'string')
  // The end of a path is the part that names the file.
  return { kind: 'edit', what: paths.slice(0, PATHS_MAX).map(path => [...path].slice(-PATH_MAX).join('')) }
}

// Split only shell operators outside quotes; ambiguous syntax is not classified as a search.
function shellParts(command) {
  const parts = []
  let start = 0, quote = null
  for (let i = 0; i < command.length; i++) {
    const char = command[i]
    if (char === '`' || (char === '\\' && quote !== "'")) { i++; continue }
    if (quote) {
      if (char === quote) {
        if (quote === "'" && command[i + 1] === "'") i++
        else quote = null
      }
    } else if (char === "'" || char === '"') quote = char
    // The `&` of `2>&1` and of `&>` redirects: it ends nothing.
    else if (char === '&' && (command[i - 1] === '>' || command[i + 1] === '>')) continue
    else if (';|&\n'.includes(char)) {
      parts.push(command.slice(start, i).trim(), char)
      if ((char === '|' || char === '&') && command[i + 1] === char) parts[parts.length - 1] += command[++i]
      start = i + 1
    }
  }
  if (quote) return []
  parts.push(command.slice(start).trim())
  return parts
}

// The panel has its own reader. Both are exercised with outcome-cases.fixture.
// Command output is observed at completion. Only the bounded tail is kept in memory here.
const OUTPUT_LIMIT = 200_000
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g
const NO_MATCH = 1

const outputTail = (output) => {
  const tail = output.slice(-OUTPUT_LIMIT)
  // A cut inside a line cannot create a new summary at the start of the tail.
  const start = output.length > OUTPUT_LIMIT && output.charAt(output.length - OUTPUT_LIMIT - 1) !== '\n'
    ? (tail.indexOf('\n') + 1 || tail.length) : 0
  return tail.slice(start).replace(ANSI, '')
}

const READERS = new Set(('cat tail head less grep egrep rg sed awk ls echo printf date wc sort uniq cut tr find sleep ' +
  'get-content select-string select-object get-childitem write-output start-sleep gc type sls select gci dir write').split(' '))
const LOCATIONS = new Set(['cd', 'chdir', 'set-location', 'sl'])
const GIT_READERS = new Set(('blame cat-file describe diff for-each-ref grep log ls-files ls-remote ls-tree ' +
  'name-rev rev-list rev-parse shortlog show show-ref status').split(' '))
const GIT_VALUE_OPTIONS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env', '--super-prefix'])
const SEARCH = new Set(['rg', 'grep', 'findstr', 'select-string'])
const SEARCH_FILTER = new Set(['select-object', 'sort-object', 'head', 'sort'])

// A shell part is already split with quotes accounted for. These words are just for identifying the command and flags.
const wordsOf = (part) =>
  [...part.matchAll(/"([^"]*)"|'([^']*)'|([^\s'"]+)/g)].map(([, double, single, bare]) => double ?? single ?? bare ?? '')

const programOf = (word) =>
  (word?.split(/[\\/]/).at(-1) ?? '').replace(/\.(?:exe|cmd|bat)$/i, '').toLowerCase()

const gitSubcommand = (words) => {
  let i = 1
  for (; i < words.length; i++) {
    const word = words[i] ?? ''
    if (GIT_VALUE_OPTIONS.has(word)) i++
    else if (!word.startsWith('-')) return word
  }
  return ''
}

const ASSIGNMENT = /^[A-Za-z_]\w*\+?=(?:"[^"]*"|'[^']*'|[^\s'"]*)[ \t]*/
const PS_ASSIGNMENT = /^\$[\w:]+[ \t]*\+?=[ \t]*/
const PS_VALUE = /^(?:"[^"]*"|'[^']*'|\d+|\$[\w:]+)$/

const isRead = (part) => {
  let command = part
  for (let prefix = ASSIGNMENT.exec(command); prefix; prefix = ASSIGNMENT.exec(command)) command = command.slice(prefix[0].length)
  const assignment = PS_ASSIGNMENT.exec(command)
  if (assignment) {
    command = command.slice(assignment[0].length)
    if (PS_VALUE.test(command)) return true
  }
  const words = wordsOf(command)
  const name = programOf(words[0])
  if (!name || LOCATIONS.has(name)) return true
  if (name === 'git') return GIT_READERS.has(gitSubcommand(words))
  if (name === 'sed') {
    for (let i = 1; i < words.length; i++) {
      const arg = words[i] ?? ''
      if (arg === '--') break
      if (/^--in-place(?:=|$)/.test(arg)) return false
      const option = /^-[A-Za-z]*?([efi])/.exec(arg)
      if (option?.[1] === 'i') return false
      if ((option && option[0] === arg) || arg === '--expression' || arg === '--file') i++
    }
  }
  return READERS.has(name)
}

// A file written on the way (a heredoc, a PowerShell here-string) is text: its quotes and words are no part of the command.
const HEREDOC = /(?<!<)<<-?[ \t]*(['"]?)(\w+)\1([^\n]*)\n(?:[\s\S]*?\n)?[ \t]*\2[ \t]*(?=\n|$)/g
const HERE_STRING = /@(['"])\n[\s\S]*?\n\1@/g

const commandParts = (command) =>
  shellParts(command.replace(/\r\n/g, '\n').replace(HEREDOC, ' $3').replace(HERE_STRING, ' ').trim().replace(/[;\s]+$/, ''))

/** Exit 1 from a search is empty when its own output reports no error. */
const isNoMatchSearch = (command, output, code) => {
  if (code !== NO_MATCH || /^[ \t]*(?:rg|grep|findstr|select-string|fatal)[ \t]*:/im.test(outputTail(output))) return false
  const parts = commandParts(command)
  let start = 0
  for (let i = 1; i < parts.length; i += 2) if (parts[i] !== '|') start = i + 1
  const words = wordsOf(parts[start] ?? '')
  const name = programOf(words[0])
  if (!SEARCH.has(name) && !(name === 'git' && gitSubcommand(words) === 'grep')) return false
  for (let i = start + 2; i < parts.length; i += 2) {
    if (!SEARCH_FILTER.has(programOf(wordsOf(parts[i] ?? '')[0]))) return false
  }
  return true
}

const positiveCount = (value) => Number.isSafeInteger(value) && value > 0 ? value : undefined

// Each stat is a complete count and label from the summary, so prose does not count.
const RUN_STATS = /^(\d+)[ \t]+(failed|passed|skipped|todo)$/
const PYTEST_STATS = /^(\d+)[ \t]+(failed|passed|skipped|deselected|xfailed|xpassed|warnings?|errors?|reruns?)$/
const UNITTEST_STATS = /^(failures|errors|unexpected successes|skipped|expected failures)=(\d+)$/

const runStats = (stats, separator, pattern) => {
  let red = 0
  for (const stat of stats.split(separator)) {
    const match = pattern.exec(stat.trim())
    if (!match) return undefined
    if (match[2] === 'failed' || match[2] === 'error' || match[2] === 'errors') red += Number(match[1])
  }
  return red
}

const vitestSummary = (line) => {
  const header = /^(Test Files|Tests)[ \t]+/.exec(line)
  if (!header) return undefined
  const stats = line.slice(header[0].length)
  const end = / \(\d+\)$/.exec(stats)
  if (!end) return undefined
  const red = runStats(stats.slice(0, end.index), '|', RUN_STATS)
  return red === undefined ? undefined : { files: header[1] === 'Test Files', red }
}

const unittestCount = (stats) => {
  let red = 0
  for (const stat of stats.split(',')) {
    const match = UNITTEST_STATS.exec(stat.trim())
    if (!match) return 0
    if (match[1] !== 'skipped' && match[1] !== 'expected failures') red += Number(match[2])
  }
  return red
}

const SIMPLE_SUMMARIES = [
  /^(?:ℹ\uFE0F?|#)[ \t]+fail[ \t]+(\d+)$/, // Node and TAP
  /^(\d+)[ \t]+fail$/, // Bun and Claude plugin test
  /^(\d+)[ \t]+failed$/, // Playwright
  /^Failed![ \t]+-[ \t]+Failed:[ \t]+(\d+),[ \t]+Passed:[ \t]+\d+(?:,|$)/, // dotnet
]

const summaryCount = (line) => {
  for (const pattern of SIMPLE_SUMMARIES) {
    const match = pattern.exec(line)
    if (match) return Number(match[1])
  }
  if (line.startsWith('Tests:')) {
    const stats = line.slice('Tests:'.length)
    const end = /,[ \t]+\d+[ \t]+total$/.exec(stats)
    return end ? runStats(stats.slice(0, end.index), ',', RUN_STATS) ?? 0 : 0
  }
  const unittest = /^FAILED \(([^)]+)\)$/.exec(line)
  if (unittest?.[1]) return unittestCount(unittest[1])
  const pytest = /^(.+) in \d+(?:\.\d+)?s(?: \(\d+:\d+(?::\d+)?\))?$/.exec(line.replace(/^=+ | =+$/g, ''))
  return pytest?.[1] ? runStats(pytest[1], ',', PYTEST_STATS) ?? 0 : 0
}

/** Positive test failures and errors from actual runner summaries, if the line did more than read. */
const redTests = (command, output) => {
  if (!output) return undefined
  const parts = commandParts(command)
  if (parts.every((part, i) => i % 2 !== 0 || isRead(part))) return undefined
  let total = 0
  let files = 0
  for (const raw of outputTail(output).split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const vitest = vitestSummary(line)
    if (vitest?.files) {
      total += files
      files = vitest.red
    } else {
      // A file that does not load is red even when every test of the others passed.
      total += vitest ? vitest.red || files : files + summaryCount(line)
      files = 0
    }
  }
  return positiveCount(total + files)
}

function withAction(actions, event, at) {
  const reported = ['item.started', 'item.completed'].includes(event.type) ? reportedAction(event.item) : null
  if (!reported) return actions
  const isSame = action => action.to === undefined && action.kind === reported.kind && JSON.stringify(action.what) === JSON.stringify(reported.what)
  const isStart = event.type === 'item.started'
  // An end whose start was never reported is an action of its own.
  const open = isStart ? undefined : actions.find(isSame)
  const { item } = event
  let mark = {}
  if (!isStart) {
    const failed = ['failed', 'declined'].includes(item.status) || Number.isInteger(item.exit_code) && item.exit_code !== 0
    mark = failed ? { failed } : {}
    if (item.type === 'command_execution' && item.status !== 'declined') {
      const command = unwrapCommand(item.command)
      const output = typeof item.aggregated_output === 'string' ? item.aggregated_output : ''
      const red = redTests(command, output)
      if (red !== undefined) mark = { red }
      else if (failed && isNoMatchSearch(command, output, item.exit_code)) mark = {}
    }
  }
  const action = { ...(open ?? { seq: (actions.at(-1)?.seq ?? 0) + 1, ...reported, from: at }),
    ...(isStart ? {} : { to: at, ...mark }) }
  return open ? actions.map(other => other === open ? action : other) : [...actions, action].slice(-ACTIONS_MAX)
}

export function applyEvent(previous, event, at = Date.now()) {
  if (!event || typeof event !== 'object') return previous
  const next = { ...previous }
  const actions = withAction(previous.actions ?? [], event, at)
  if (actions.length) next.actions = actions
  if (typeof event.model === 'string') next.model = bounded(event.model, 120)
  // exec versions may omit rate_limits altogether. Never infer plan usage.
  const limits = rateLimits(event.rate_limits)
  if (limits) next.rateLimits = limits
  if (event.type === 'thread.started' && typeof event.thread_id === 'string') next.sessionId = bounded(event.thread_id, 120)
  if (event.type === 'turn.started') { next.state = 'running'; next.action = 'starting turn'; next.turnStarted = true }
  if (['item.started', 'item.updated', 'item.completed'].includes(event.type) &&
      (previous.turnStarted || !['error', 'warning'].includes(event.item?.type))) next.action = actionOf(event.item) || next.action
  if (['error', 'warning'].includes(event.type) && previous.turnStarted) next.action = shortAction(event.message) || next.action
  if (event.type === 'turn.completed' && previous.state === 'running') {
    const usage = tokenUsage(event.usage)
    if (usage) next.totalTokenUsage = addUsage(previous.totalTokenUsage, usage)
    next.state = 'done'
    next.turnStarted = false
  }
  if (event.type === 'turn.failed') { next.state = 'failed'; next.turnStarted = false; next.action = shortAction(event.error?.message) || 'Codex failed' }
  return next
}

// A resume's exec usage is per turn. Start with the largest prior session snapshot,
// then add this invocation's turns. The panel counts that cumulative session once.
export async function previousSession(directory, sessionId, ownName) {
  let previous = null
  for (const name of await readdir(directory)) {
    if (!name.endsWith('.json') || name === `${ownName}.json`) continue
    try {
      const path = join(directory, name)
      if ((await stat(path)).size > STATUS_MAX_BYTES) continue
      const status = JSON.parse(await readFile(path, 'utf8'))
      if (status.version !== 1 || status.sessionId !== sessionId || !tokenUsage(status.totalTokenUsage)) continue
      const count = u => u.input_tokens + u.output_tokens
      if (!previous || count(status.totalTokenUsage) > count(previous.totalTokenUsage) ||
          (count(status.totalTokenUsage) === count(previous.totalTokenUsage) && status.updatedAt > previous.updatedAt)) {
        previous = { totalTokenUsage: tokenUsage(status.totalTokenUsage), model: bounded(status.model, 120),
          rateLimits: rateLimits(status.rateLimits), updatedAt: finite(status.updatedAt) ? status.updatedAt : 0 }
      }
    } catch { /* Another writer may still be creating its file. */ }
  }
  return previous
}

export async function atomicStatus(path, status) {
  let text = JSON.stringify(status) + '\n'
  // The oldest actions give way; everything else in a snapshot is small.
  for (let kept = status.actions?.length ?? 0; kept > 0 && Buffer.byteLength(text) > STATUS_MAX_BYTES;) {
    kept--
    text = JSON.stringify({ ...status, actions: status.actions.slice(status.actions.length - kept) }) + '\n'
  }
  if (Buffer.byteLength(text) > STATUS_MAX_BYTES) throw new Error('status snapshot exceeds 16 KiB')
  const temporary = `${path}.${process.pid}.tmp`
  try {
    await writeFile(temporary, text, { mode: 0o600 })
    // Windows readers/virus scanners can briefly deny replacement. Keep the old
    // snapshot intact and retry the rename; never unlink it to make room.
    for (let attempt = 0; ; attempt++) {
      try { await rename(temporary, path); break }
      catch (error) {
        if (attempt >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error
        await delay(10 * (attempt + 1))
      }
    }
  }
  finally { await unlink(temporary).catch(() => {}) }
}

// Read existing history without launching Codex or consuming a JSON stream.
export async function snapshotStatus({ directory = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'savvy-status'),
  sessionsDirectory = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'sessions'),
  now = Date.now, locate = findRollout, read = readRolloutTail } = {}) {
  const path = await locate(sessionsDirectory)
  if (!path) throw new Error('no Codex rollout found for snapshot')
  const metadata = await read(path)
  const limits = rateLimits(metadata.rateLimits)
  if (!limits) throw new Error('newest Codex rollout has no plan rate limits in its tail')
  const status = { rateLimits: limits, model: bounded(metadata.model, 120), updatedAt: now() }
  await mkdir(directory, { recursive: true })
  const target = join(directory, 'snapshot.json')
  const lock = await open(`${target}.lock`, 'wx')
  try { await atomicStatus(target, status) }
  finally { await lock.close(); await unlink(`${target}.lock`).catch(() => {}) }
  return status
}

// Serialized writes coalesce busy event streams; an idle running process still
// publishes a heartbeat each second. EOF forces the final atomic snapshot.
export function statusWriter(write, interval = 1000, now = Date.now) {
  let pending, timer, chain = Promise.resolve(), last = -Infinity
  const flush = () => {
    if (!pending) return chain
    const snapshot = { ...pending, updatedAt: now() }
    pending = undefined
    last = now()
    chain = chain.catch(() => {}).then(() => write(snapshot))
    return chain
  }
  return {
    update(status) {
      pending = status
      if (!timer) timer = setTimeout(() => { timer = undefined; void flush().catch(() => {}) }, Math.max(0, interval - (now() - last)))
    },
    async close(status) { clearTimeout(timer); pending = status; await flush() },
  }
}

export async function runStatus(name, { directory = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'savvy-status'), model,
  input = process.stdin, output = process.stdout, interval = 1000, sessionsDirectory,
  metadata = rolloutReader({ directory: sessionsDirectory }) } = {}) {
  if (!validName(name)) throw new Error('status name must be 1–80 letters, digits, underscores or hyphens')
  await mkdir(directory, { recursive: true })
  const path = join(directory, `${name}.json`)
  const lock = await open(`${path}.lock`, 'wx')
  let heartbeat, interrupted = false, started = false
  let status = initialStatus(model)
  const writer = statusWriter(snapshot => atomicStatus(path, snapshot), interval)
  const stop = () => { interrupted = true; input.destroy() }
  const enrich = async (force = false) => {
    const id = status.sessionId
    if (!id) return
    const info = await metadata(id, force)
    if (status.sessionId === id) status = { ...status,
      ...(info.model ? { model: info.model } : {}), ...(info.rateLimits ? { rateLimits: info.rateLimits } : {}) }
  }
  try {
    try { await stat(path); throw new Error('pick a unique status name for every Codex invocation') }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    started = true
    writer.update(status)
    heartbeat = setInterval(() => {
      if (status.state === 'running') { writer.update(status); void enrich().catch(() => {}) }
    }, interval)
    process.once('SIGINT', stop); process.once('SIGTERM', stop)
    const lines = createInterface({ input, crlfDelay: Infinity })
    for await (const line of lines) {
      if (output && !output.write(line + '\n')) await new Promise(resolve => output.once('drain', resolve))
      let event
      try { event = JSON.parse(line) } catch { continue }
      const beforeId = status.sessionId
      status = applyEvent(status, event)
      if (status.sessionId && status.sessionId !== beforeId) {
        const previous = await previousSession(directory, status.sessionId, name)
        if (previous) status = { ...status, totalTokenUsage: previous.totalTokenUsage,
          rateLimits: status.rateLimits ?? previous.rateLimits, model: status.model ?? previous.model }
        void enrich().catch(() => {})
      }
      writer.update(status)
    }
  } finally {
    clearInterval(heartbeat)
    process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop)
    if (status.state === 'running') status = { ...status, state: 'failed', action: interrupted ? 'Codex interrupted' : 'Codex stream ended before completion' }
    try {
      if (started) { await enrich(true).catch(() => {}); await writer.close(status) }
    } finally { await lock.close(); await unlink(`${path}.lock`).catch(() => {}) }
  }
  return status
}

export function main([name, model], options = {}) {
  return name === '--snapshot' ? snapshotStatus(options) : runStatus(name, { ...options, model: model ?? options.model })
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then(status => { if (status.state === 'failed') process.exitCode = 1 })
    .catch(error => { console.error(`codex-status: ${error.message}`); process.exitCode = 1 })
}
